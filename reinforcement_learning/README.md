# reinforcement_learning (phase 5 — implemented)

The RL engine lives inside the existing FastAPI architecture, not in a parallel service:

- `backend/app/services/rl_service.py` — Gymnasium `GraphDecisionEnv` over real
  graph/processing metrics, PPO training in a background thread, seeded
  reproducible runs, bounded timesteps, checkpoints, evaluation, action history
  and feedback.
- `backend/app/services/recommendation_service.py` — advisory intelligence layer
  combining computed metrics, actual source data and RL policy scores.
- `backend/app/api/endpoints/rl.py` — `/api/v1/rl/*` endpoints.
- `frontend/src/context/RLContext.tsx`, `src/pages/RLEnginePage.tsx`,
  `src/pages/RecommendationsPage.tsx`, and the existing
  `ReinforcementLearningWidget` on the Overview.

**Actions:** explore_neighborhood, prioritize_processing,
investigate_duplicates, recommend_processing_action, inspect_missing_metadata.
**Observation:** 12 normalized features from actual graph/processing state.
**Reward:** deterministic decision utility derived from real metrics, with
novelty bonus and penalties for repeated/invalid/unnecessary operations.

All output is **advisory**: no automatic GCS writes, entity merges, deletions or
processing runs. Training/checkpoint state uses the existing repository
abstraction; when `DATABASE_URL` is unset it is reported as `ephemeral`.
