"""Reinforcement learning engine (phase 5).

A Gymnasium environment models *decision quality* over REAL graph/processing
metrics (never business data). PPO from Stable-Baselines3 is trained in a
background thread, isolated from the API request lifecycle. Everything the
engine produces is advisory: no GCS writes, merges, deletions or automatic
processing are performed by the RL layer.
"""

from __future__ import annotations

import hashlib
import importlib.util
import logging
import os
import threading
from collections import Counter
from dataclasses import dataclass, field
from typing import Any

import numpy as np

from app.core.config import settings
from app.models import schemas as S
from app.services import graph_service, processing_service, repository

logger = logging.getLogger("kalika.rl")

OBS_DIM = 12
EVAL_EPISODES = 5


class RLError(Exception):
    def __init__(self, code: str, message: str, status: int = 503):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status


_LIB_STATUS: tuple[bool, bool] | None = None


def libraries_available() -> tuple[bool, bool]:
    """Check actual importability, not just installed file presence (torch DLLs etc.)."""
    global _LIB_STATUS
    if _LIB_STATUS is not None:
        return _LIB_STATUS

    def can_import(name: str) -> bool:
        if importlib.util.find_spec(name) is None:
            return False
        try:
            importlib.import_module(name)
            return True
        except Exception:  # noqa: BLE001 - e.g. torch DLL load failure
            return False

    _LIB_STATUS = (can_import("gymnasium"), can_import("stable_baselines3"))
    return _LIB_STATUS


def _clip(value: float) -> float:
    return float(min(1.0, max(0.0, value)))


def build_state_summary(state: graph_service.GraphState | None = None) -> S.RLStateSummary:
    """Normalized observation features from the real cached graph + repository."""
    graph = state or graph_service.get_state()
    stats = graph.statistics
    repo = repository.get_repository()
    processed = [r for r in repo.list_processing() if r.processing_status == "success"]
    total_files = stats.entity_types.get("File", 0)
    processed_ratio = len(processed) / total_files if total_files else 0.0
    duplicate_ratio = len(graph.duplicates) / stats.entity_count if stats.entity_count else 0.0
    quality_gap = 1.0 - processed_ratio  # metadata coverage gap (real, derived)
    top_pagerank = max((item["value"] for item in stats.centrality.get("pagerank", [])), default=0.0)
    timeline_periods = len(graph.timeline)

    features = [
        _clip(stats.entity_count / settings.graph_max_entities),
        _clip(stats.relationship_count / settings.graph_max_relationships),
        _clip(stats.graph_density * 10),
        _clip(stats.connected_components / 50),
        _clip(stats.average_degree / 20),
        _clip(top_pagerank * 10),
        _clip(len(graph.communities) / 50),
        _clip(processed_ratio),
        _clip(duplicate_ratio * 10),
        _clip(quality_gap),
        _clip(timeline_periods / 365),
        1.0,  # action availability flag
    ]
    return S.RLStateSummary(
        entity_count=stats.entity_count,
        relationship_count=stats.relationship_count,
        graph_density=stats.graph_density,
        connected_components=stats.connected_components,
        average_degree=stats.average_degree,
        top_pagerank=round(top_pagerank, 6),
        community_count=len(graph.communities),
        processed_ratio=round(processed_ratio, 6),
        duplicate_ratio=round(duplicate_ratio, 6),
        quality_gap=round(quality_gap, 6),
        timeline_periods=timeline_periods,
        features=[round(value, 6) for value in features],
    )


def action_utility(summary: S.RLStateSummary) -> dict[str, float]:
    """Deterministic decision utility derived from real metrics — not a business conclusion."""
    return {
        "explore_neighborhood": round(_clip(summary.top_pagerank * 8 + summary.graph_density * 5 + 0.1), 4),
        "prioritize_processing": round(_clip((1 - summary.processed_ratio) * 0.9), 4),
        "investigate_duplicates": round(_clip(summary.duplicate_ratio * 10), 4),
        "recommend_processing_action": round(_clip(0.2 + (1 - summary.processed_ratio) * 0.5), 4),
        "inspect_missing_metadata": round(_clip(summary.quality_gap * 0.9), 4),
    }


# ---------------------------------------------------------------------------
# Gymnasium environment (imported lazily so the API works without ML libs)
# ---------------------------------------------------------------------------


def make_env_class():
    import gymnasium as gym

    class GraphDecisionEnv(gym.Env):
        """Episodic advisory decisions over a fixed real-metric state snapshot."""

        metadata = {"render_modes": []}

        def __init__(self, summary: S.RLStateSummary, max_steps: int | None = None, seed: int = 42):
            super().__init__()
            self.summary = summary
            self.observation_space = gym.spaces.Box(low=0.0, high=1.0, shape=(OBS_DIM,), dtype=np.float32)
            self.action_space = gym.spaces.Discrete(len(S.RL_ACTIONS))
            self.utilities = action_utility(summary)
            self.max_steps = max_steps or settings.rl_max_episode_steps
            self.seed = seed
            self.base = np.array(summary.features, dtype=np.float32)
            self._state = self.base.copy()
            self._steps = 0
            self._visited: set[int] = set()
            self._last_action: int | None = None
            self.np_random, _ = gym.utils.seeding.np_random(seed)

        def _obs(self) -> np.ndarray:
            obs = self._state.copy()
            obs[10] = _clip(self._steps / self.max_steps)
            obs[11] = _clip(len(self._visited) / len(S.RL_ACTIONS))
            return obs.astype(np.float32)

        def reset(self, *, seed: int | None = None, options: dict[str, Any] | None = None):
            if seed is not None:
                self.np_random, _ = gym.utils.seeding.np_random(seed)
            self._state = self.base.copy()
            self._steps = 0
            self._visited = set()
            self._last_action = None
            return self._obs(), {"summary": self.summary.model_dump()}

        def step(self, action: int):
            if not self.action_space.contains(action):
                return self._obs(), -1.0, True, False, {"error": "invalid_action"}
            action = int(action)
            name = S.RL_ACTIONS[action]
            utility = float(self.utilities[name])
            novelty = 0.15 if action not in self._visited else 0.0
            redundancy = 0.35 if action == self._last_action else 0.0
            repeat = 0.2 if action in self._visited else 0.0
            step_cost = 0.02
            # Unsupported conclusions: only utility derived from actual metrics counts.
            reward = utility + novelty - redundancy - repeat - step_cost
            self._visited.add(action)
            self._last_action = action
            self._steps += 1
            terminated = self._steps >= self.max_steps
            # Quality-gap feature shrinks only for metadata/processing decisions.
            if name in ("prioritize_processing", "inspect_missing_metadata", "recommend_processing_action"):
                self._state[9] = _clip(float(self._state[9]) - utility * 0.02)
            info = {
                "action": name,
                "utility": utility,
                "novelty": novelty,
                "redundancy_penalty": redundancy + repeat,
                "steps": self._steps,
                "advisory": True,
            }
            return self._obs(), round(float(reward), 6), terminated, False, info

    return GraphDecisionEnv


# ---------------------------------------------------------------------------
# Training manager — background thread, seeded, bounded, checkpointed
# ---------------------------------------------------------------------------


@dataclass
class RLManagerState:
    thread: threading.Thread | None = None
    current_run: str | None = None
    model: Any = None
    model_version: str | None = None
    lock: threading.Lock = field(default_factory=threading.Lock)


_MANAGER = RLManagerState()


def status() -> S.RLEngineStatus:
    gym_ok, sb3_ok = libraries_available()
    repo = repository.get_repository()
    runs = repo.list_rl_runs()
    with _MANAGER.lock:
        training = _MANAGER.thread is not None and _MANAGER.thread.is_alive()
        loaded = _MANAGER.model is not None
    limitations: list[str] = []
    if not settings.rl_training_enabled:
        limitations.append("Training disabled by RL_TRAINING_ENABLED=false.")
    if not (gym_ok and sb3_ok):
        limitations.append("Gymnasium/Stable-Baselines3 unavailable; training cannot run until requirements-ml.txt is installed.")
    if repo.persistence == "ephemeral":
        limitations.append("DATABASE_URL is not configured; training history is ephemeral runtime state.")
    limitations.append("RL output is advisory only; no automatic GCS, merge or processing actions.")
    return S.RLEngineStatus(
        available=gym_ok and sb3_ok and settings.rl_training_enabled,
        gymnasium_available=gym_ok,
        sb3_available=sb3_ok,
        model_loaded=loaded,
        training_status="training" if training else ("ready" if loaded else "idle"),
        training_runs=len(runs),
        episodes_completed=sum(run.episodes for run in runs),
        observation_dim=OBS_DIM,
        persistence=repo.persistence,
        database_configured=bool(settings.database_url),
        limitations=limitations,
    )


def start_training(config: S.RLTrainingConfig) -> S.RLTrainingRun:
    gym_ok, sb3_ok = libraries_available()
    if not settings.rl_training_enabled or not (gym_ok and sb3_ok):
        raise RLError(
            "rl_unavailable",
            "Gymnasium / Stable-Baselines3 not available or training disabled; install requirements-ml.txt and enable RL_TRAINING_ENABLED.",
        )
    with _MANAGER.lock:
        if _MANAGER.thread is not None and _MANAGER.thread.is_alive():
            raise RLError("training_in_progress", "A training run is already in progress.", 409)
        run = S.RLTrainingRun(
            id=repository.new_id(),
            model_version=f"ppo-v{len(repository.get_repository().list_rl_runs()) + 1}-seed{config.seed}",
            config=config.model_dump(),
            status="queued",
            timesteps=min(config.timesteps, settings.rl_max_timesteps),
            seed=config.seed,
        )
        repository.get_repository().record_rl_run(run)
        thread = threading.Thread(
            target=_train, args=(run, config), daemon=True, name=f"kalika-rl-{run.id[:8]}"
        )
        _MANAGER.thread = thread
        _MANAGER.current_run = run.id
        thread.start()
    return run


def _train(run: S.RLTrainingRun, config: S.RLTrainingConfig) -> None:
    from stable_baselines3 import PPO

    repo = repository.get_repository()
    run.status = "running"
    repo.record_rl_run(run)
    try:
        summary = build_state_summary()
        env_cls = make_env_class()
        env = env_cls(summary, seed=config.seed)
        model = PPO(
            "MlpPolicy",
            env,
            learning_rate=config.learning_rate,
            n_steps=min(config.n_steps, run.timesteps),
            batch_size=min(config.batch_size, config.n_steps),
            seed=config.seed,
            verbose=0,
            device="cpu",
            policy_kwargs={"net_arch": [32, 32]},
        )
        model.learn(total_timesteps=run.timesteps, progress_bar=False)

        # Deterministic, reproducible evaluation on a fresh environment.
        eval_env = env_cls(summary, seed=config.seed)
        episode_rewards: list[float] = []
        distribution: Counter[str] = Counter()
        for episode in range(EVAL_EPISODES):
            observation, _ = eval_env.reset(seed=config.seed + episode)
            total = 0.0
            done = False
            while not done:
                action, _ = model.predict(observation, deterministic=True)
                observation, reward, terminated, truncated, info = eval_env.step(int(action))
                done = terminated or truncated
                total += float(reward)
                name = str(info.get("action", S.RL_ACTIONS[int(action)]))
                distribution[name] += 1
                repo.record_rl_action(S.RLActionRecord(
                    id=repository.new_id(),
                    run_id=run.id,
                    action=name,
                    reward=round(float(reward), 6),
                    source="evaluation",
                    episode=episode,
                ))
            episode_rewards.append(round(total, 4))
        mean_reward = float(np.mean(episode_rewards)) if episode_rewards else 0.0

        os.makedirs(settings.rl_checkpoint_dir, exist_ok=True)
        checkpoint = os.path.join(settings.rl_checkpoint_dir, f"{run.model_version}.zip")
        model.save(checkpoint)
        run.checkpoint_path = checkpoint
        run.episodes = len(episode_rewards)
        run.episode_rewards = episode_rewards
        run.average_reward = round(mean_reward, 4)
        run.best_reward = max(episode_rewards, default=0.0)
        run.action_distribution = dict(distribution)
        run.evaluation = {
            "mean_episode_reward": round(mean_reward, 4),
            "reward_std": round(float(np.std(episode_rewards)), 4),
            "evaluation_episodes": len(episode_rewards),
            "deterministic": 1.0,
            "seed": float(config.seed),
        }
        run.status = "completed"
        run.completed_at = _utcnow()
        with _MANAGER.lock:
            _MANAGER.model = model
            _MANAGER.model_version = run.model_version
        logger.info("RL training completed: %s, mean reward %.4f", run.model_version, mean_reward)
    except Exception as exc:  # noqa: BLE001
        run.status = "failed"
        run.error_message = f"{type(exc).__name__}: {str(exc)[:180]}"
        run.completed_at = _utcnow()
        logger.warning("RL training failed: %s", type(exc).__name__)
    finally:
        repo.record_rl_run(run)
        with _MANAGER.lock:
            _MANAGER.current_run = None


def _utcnow() -> str:
    from datetime import datetime, timezone

    return datetime.now(timezone.utc).isoformat()


def get_history(limit: int = 50, offset: int = 0) -> S.RLHistoryPage:
    runs = repository.get_repository().list_rl_runs()
    return S.RLHistoryPage(items=runs[offset : offset + limit], total=len(runs), limit=limit, offset=offset)


def get_actions(limit: int = 50, offset: int = 0) -> S.RLActionsPage:
    actions = repository.get_repository().list_rl_actions()
    return S.RLActionsPage(items=actions[offset : offset + limit], total=len(actions), limit=limit, offset=offset)


def get_evaluation(version: str | None = None) -> S.RLEvaluation:
    runs = repository.get_repository().list_rl_runs()
    if version:
        runs = [run for run in runs if run.model_version == version]
    completed = [run for run in runs if run.status == "completed"]
    latest = completed[0] if completed else None
    if latest is None:
        return S.RLEvaluation()
    return S.RLEvaluation(
        model_version=latest.model_version,
        algorithm=latest.algorithm,
        episodes=latest.episodes,
        average_reward=latest.average_reward,
        best_reward=latest.best_reward,
        action_distribution=latest.action_distribution,
        evaluation=latest.evaluation,
        checkpoint_path=latest.checkpoint_path,
    )


def submit_feedback(request: S.RLFeedbackRequest) -> S.RLFeedback:
    feedback = S.RLFeedback(
        id=repository.new_id(),
        recommendation_id=request.recommendation_id,
        rating=request.rating,
        note=request.note,
    )
    repository.get_repository().record_rl_feedback(feedback)
    return feedback


def policy_scores() -> dict[str, float] | None:
    """Advisory action scores from the trained policy, if available."""
    with _MANAGER.lock:
        model = _MANAGER.model
    if model is None:
        return None
    try:
        summary = build_state_summary()
        observation = np.array(summary.features, dtype=np.float32)
        # Deterministic action probabilities as advisory preference weights.
        import torch

        obs_tensor = torch.as_tensor(observation, dtype=torch.float32).unsqueeze(0)
        with torch.no_grad():
            distribution = model.policy.get_distribution(obs_tensor)
            probabilities = distribution.distribution.probs[0].tolist()
        return {
            S.RL_ACTIONS[index]: round(float(probabilities[index]), 4)
            for index in range(min(len(S.RL_ACTIONS), len(probabilities)))
        }
    except Exception:  # noqa: BLE001
        return None
