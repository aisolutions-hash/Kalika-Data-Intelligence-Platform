"""Phase 5 verification: RL environment, reproducibility, recommendations,
GCS upload/folder flows, API integration and Phase 1-4 regression.
"""

from __future__ import annotations

import os
import time
import unittest
import uuid
from unittest import mock

from fastapi.testclient import TestClient

from app.core.config import settings
from app.main import app
from app.models import schemas as S
from app.services import graph_service, recommendation_service, repository, rl_service


def synthetic_summary(**overrides) -> S.RLStateSummary:
    values = {
        "entity_count": 100, "relationship_count": 180, "graph_density": 0.01,
        "connected_components": 2, "average_degree": 3.6, "top_pagerank": 0.07,
        "community_count": 4, "processed_ratio": 0.1, "duplicate_ratio": 0.02,
        "quality_gap": 0.9, "timeline_periods": 10,
    }
    values.update(overrides)
    features = [
        100 / 6000, 180 / 30000, 0.1, 2 / 50, 3.6 / 20, 0.7, 4 / 50,
        values["processed_ratio"], 0.2, values["quality_gap"], values["timeline_periods"] / 365, 1.0,
    ]
    return S.RLStateSummary(**values, features=[min(1.0, max(0.0, v)) for v in features])


class EnvironmentTests(unittest.TestCase):
    def setUp(self):
        if not rl_service.libraries_available()[0]:
            self.skipTest("Gymnasium not importable")
        self.Env = rl_service.make_env_class()
        self.summary = synthetic_summary()

    def test_spaces_and_state(self):
        env = self.Env(self.summary, seed=42)
        self.assertEqual(env.observation_space.shape, (rl_service.OBS_DIM,))
        self.assertEqual(env.action_space.n, len(S.RL_ACTIONS))
        obs, info = env.reset(seed=42)
        self.assertEqual(obs.shape, (rl_service.OBS_DIM,))
        self.assertIn("summary", info)
        self.assertEqual(len(self.summary.features), rl_service.OBS_DIM)

    def test_reward_breakdown_and_penalties(self):
        env = self.Env(self.summary, seed=42, max_steps=5)
        env.reset(seed=42)
        _, first, *_ = env.step(1)
        _, repeated, _, _, info = env.step(1)
        self.assertLess(repeated, first)
        self.assertGreater(info["redundancy_penalty"], 0)
        _, invalid, terminated, _, bad = env.step(99)
        self.assertLess(invalid, 0)
        self.assertTrue(terminated)
        self.assertEqual(bad["error"], "invalid_action")

    def test_deterministic_reward_sequence(self):
        sequence = [0, 1, 3, 3, 4, 2, 1, 0]
        def run():
            env = self.Env(self.summary, seed=7, max_steps=20)
            env.reset(seed=7)
            return [round(env.step(action)[1], 6) for action in sequence]
        self.assertEqual(run(), run())

    def test_utility_is_derived_from_real_metrics(self):
        high_gap = synthetic_summary(processed_ratio=0.01, quality_gap=0.99)
        low_gap = synthetic_summary(processed_ratio=0.99, quality_gap=0.01)
        self.assertGreater(
            rl_service.action_utility(high_gap)["prioritize_processing"],
            rl_service.action_utility(low_gap)["prioritize_processing"],
        )
        self.assertEqual(rl_service.action_utility(low_gap)["inspect_missing_metadata"], 0.009)

    def test_missing_temporal_data_is_not_invented(self):
        summary = synthetic_summary(timeline_periods=0)
        self.assertEqual(summary.features[10], 0)
        env = self.Env(summary, seed=1)
        obs, _ = env.reset(seed=1)
        self.assertEqual(float(obs[10]), 0)

    def test_real_state_summary(self):
        summary = rl_service.build_state_summary()
        self.assertGreater(summary.entity_count, 0)
        self.assertEqual(len(summary.features), rl_service.OBS_DIM)
        self.assertTrue(all(0 <= value <= 1 for value in summary.features))


class RecommendationTests(unittest.TestCase):
    def test_sources_and_advisory_flags(self):
        rec = recommendation_service.build_recommendations(limit=4)
        groups = [
            rec.next_actions, rec.recommended_entities, rec.processing_priorities,
            rec.incomplete_metadata, rec.structural_anomalies, rec.quality_insights,
        ]
        for group in groups:
            for item in group:
                self.assertIn(item.source, S.RL_SOURCES)
                self.assertTrue(item.advisory)
                self.assertIn(item.action, S.RL_ACTIONS)
                self.assertTrue(item.id)
        self.assertEqual(len(rec.next_actions), len(S.RL_ACTIONS))
        self.assertTrue(any("advisory" in line.lower() for line in rec.limitations))
        self.assertTrue(any("business" in line.lower() for line in rec.limitations))

    def test_no_unsupported_business_entities(self):
        rec = recommendation_service.build_recommendations(limit=3)
        for item in rec.recommended_entities + rec.processing_priorities:
            self.assertNotIn("company", item.title.lower())
            self.assertNotIn("customer", item.title.lower())

    def test_graph_integration(self):
        state = graph_service.get_state()
        rec = recommendation_service.build_recommendations(limit=5)
        self.assertEqual(state.statistics.entity_count, rl_service.build_state_summary(state).entity_count)
        self.assertTrue(rec.incomplete_metadata)
        self.assertGreaterEqual(rec.incomplete_metadata[0].evidence["unprocessed_files"], 0)
        self.assertLessEqual(len(rec.recommended_entities), 5)


class RLStatusAndHistoryTests(unittest.TestCase):
    def test_status_reflects_availability(self):
        status = rl_service.status()
        self.assertEqual(status.algorithm, "PPO")
        self.assertEqual(status.observation_dim, rl_service.OBS_DIM)
        self.assertEqual(status.action_space, list(S.RL_ACTIONS))
        self.assertTrue(status.advisory_only)
        self.assertEqual(status.persistence, repository.get_repository().persistence)

    def test_feedback_recorded(self):
        result = rl_service.submit_feedback(S.RLFeedbackRequest(recommendation_id="rec-test", rating="helpful"))
        self.assertEqual(result.rating, "helpful")
        self.assertTrue(any(item.recommendation_id == "rec-test" for item in repository.get_repository().list_rl_feedback()))


class RLTrainingIntegrationTests(unittest.TestCase):
    """Real bounded PPO training, if the ML stack is importable."""

    def test_start_training_and_wait(self):
        if not all(rl_service.libraries_available()):
            self.skipTest("Gymnasium/Stable-Baselines3 not importable")
        config = S.RLTrainingConfig(timesteps=128, seed=17, n_steps=32, batch_size=16)
        run = rl_service.start_training(config)
        self.assertEqual(run.status in ("queued", "running"), True)
        deadline = time.time() + 180
        current = None
        while time.time() < deadline:
            current = next((r for r in repository.get_repository().list_rl_runs() if r.id == run.id), None)
            if current and current.status in ("completed", "failed"):
                break
            time.sleep(0.5)
        self.assertIsNotNone(current)
        self.assertEqual(current.status, "completed", current.error_message)
        self.assertEqual(current.seed, 17)
        self.assertEqual(len(current.episode_rewards), rl_service.EVAL_EPISODES)
        self.assertTrue(current.checkpoint_path and os.path.exists(current.checkpoint_path))
        self.assertEqual(current.evaluation["deterministic"], 1.0)
        self.assertTrue(rl_service.status().model_loaded)
        self.assertEqual(rl_service.get_evaluation().model_version, current.model_version)


class APIIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)

    def test_rl_endpoints(self):
        paths = [
            "/api/v1/rl/status", "/api/v1/rl/config", "/api/v1/rl/evaluation",
            "/api/v1/rl/recommendations", "/api/v1/rl/history", "/api/v1/rl/actions",
            "/api/v1/rl/state",
        ]
        for path in paths:
            self.assertEqual(self.client.get(path).status_code, 200, path)
        config = self.client.post("/api/v1/rl/config", json={"timesteps": 128, "learning_rate": 0.0003, "seed": 7, "n_steps": 32, "batch_size": 16})
        self.assertEqual(config.status_code, 200)
        self.assertEqual(config.json()["seed"], 7)
        feedback = self.client.post("/api/v1/rl/feedback", json={"recommendation_id": "api-test", "rating": "applied"})
        self.assertEqual(feedback.status_code, 201)
        self.assertEqual(self.client.post("/api/v1/rl/feedback", json={"recommendation_id": "x", "rating": "wrong"}).status_code, 422)
        state = self.client.get("/api/v1/rl/state").json()
        self.assertEqual(len(state["features"]), rl_service.OBS_DIM)

    def test_phase1_4_regression(self):
        for path in [
            "/api/v1/health", "/api/v1/gcs/status", "/api/v1/gcs/dashboard",
            "/api/v1/gcs/folders", "/api/v1/gcs/folders/metadata?prefix=docs/",
            "/api/v1/uploads/status", "/api/v1/uploads/history",
            "/api/v1/processing/status", "/api/v1/processing/analytics",
            "/api/v1/graph/status", "/api/v1/graph/statistics", "/api/v1/graph/analytics",
            "/api/v1/graph/network?limit_nodes=10", "/api/v1/graph/communities",
            "/api/v1/overview", "/api/v1/meta/status",
        ]:
            self.assertEqual(self.client.get(path).status_code, 200, path)
        self.assertGreaterEqual(self.client.get("/api/v1/meta/status").json()["phase"], 5)


class GCSUploadAndFolderTests(unittest.TestCase):
    """Real-bucket folder/upload checks using a dedicated test prefix."""

    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)
        cls.folder = "phase5_" + uuid.uuid4().hex[:8]

    def test_01_folder_browsing_and_creation(self):
        root = self.client.get("/api/v1/gcs/folders", params={"prefix": "", "page_size": 50})
        self.assertEqual(root.status_code, 200)
        self.assertGreater(root.json()["folder_count"], 0)
        created = self.client.post("/api/v1/gcs/folders", json={"prefix": "", "name": self.folder})
        self.assertEqual(created.status_code, 201, created.text[:300])
        self.folder = created.json()["prefix"].rstrip("/")
        nested = self.client.get("/api/v1/gcs/folders", params={"prefix": self.folder + "/"})
        self.assertEqual(nested.status_code, 200)
        self.assertEqual(nested.json()["file_count"], 0)
        duplicate = self.client.post("/api/v1/gcs/folders", json={"prefix": "", "name": self.folder})
        self.assertEqual(duplicate.status_code, 409)
        invalid = self.client.post("/api/v1/gcs/folders", json={"prefix": "", "name": "../bad"})
        self.assertEqual(invalid.status_code, 400)

    def test_02_upload_and_explicit_processing_trigger(self):
        destination = self.folder + "/"
        payload = b"phase5 check\na,b\n1,2\n"
        uploaded = self.client.post(
            "/api/v1/uploads",
            files=[("files", ("phase5_check.csv", payload, "text/csv"))],
            data={"destination_prefix": destination, "trigger_processing": "true", "processing_limit": "3"},
        )
        self.assertEqual(uploaded.status_code, 201, uploaded.text[:300])
        job = uploaded.json()
        self.assertEqual(job["items"][0]["status"], "success")
        self.assertIsNotNone(job["processing"])
        self.assertTrue(job["processing"]["requested"])
        self.assertLessEqual(job["processing"]["processed"], 3)
        listing = self.client.get("/api/v1/gcs/folders", params={"prefix": destination}).json()
        self.assertIn("phase5_check.csv", [f["name"] for f in listing["files"]])
        conflict = self.client.post(
            "/api/v1/uploads",
            files=[("files", ("phase5_check.csv", payload, "text/csv"))],
            data={"destination_prefix": destination},
        )
        self.assertEqual(conflict.json()["items"][0]["status"], "conflict")
        bad_name = self.client.post(
            "/api/v1/uploads",
            files=[("files", ("../bad.csv", payload, "text/csv"))],
            data={"destination_prefix": destination},
        )
        self.assertEqual(bad_name.json()["items"][0]["status"], "failed")
        self.assertIsNone(bad_name.json()["processing"])

    def test_03_upload_status_and_history(self):
        self.assertEqual(self.client.get("/api/v1/uploads/status").status_code, 200)
        history = self.client.get("/api/v1/uploads/history").json()
        self.assertTrue(any(item["filename"] == "phase5_check.csv" for item in history))
        self.assertEqual(self.client.get("/api/v1/graph/status").status_code, 200)


if __name__ == "__main__":
    unittest.main()
