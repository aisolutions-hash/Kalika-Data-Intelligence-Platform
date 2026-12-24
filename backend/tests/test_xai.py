"""Explainability (XAI) unit and API integration tests."""

from __future__ import annotations

import unittest
from dataclasses import replace
from unittest import mock

from fastapi.testclient import TestClient

from app.core import security
from app.core.config import settings
from app.main import app
from app.models import schemas as S
from app.services import gcs_service, graph_service, repository, rl_service, xai_service


def _sample_snapshot() -> gcs_service.Snapshot:
    objects = [
        S.GCSObject(
            name="sales.csv",
            path="finance/sales.csv",
            gcs_uri="gs://kalika_enterprises/finance/sales.csv",
            extension="csv",
            size_bytes=1200,
            last_modified="2026-12-10T10:00:00+00:00",
            created="2026-12-10T10:00:00+00:00",
            storage_class="STANDARD",
            prefix="finance",
            category="Structured Data",
            generation=101,
        ),
        S.GCSObject(
            name="orders.xlsx",
            path="ops/orders.xlsx",
            gcs_uri="gs://kalika_enterprises/ops/orders.xlsx",
            extension="xlsx",
            size_bytes=3400,
            last_modified="2026-12-12T10:00:00+00:00",
            created="2026-12-12T10:00:00+00:00",
            storage_class="STANDARD",
            prefix="ops",
            category="Spreadsheets",
            generation=102,
        ),
    ]
    return gcs_service.Snapshot(
        objects=objects,
        bucket=S.BucketInfo(name="kalika_enterprises", exists=True),
        auth_type="user_adc",
        project="kalika-test",
        runtime="local",
        folder_markers=0,
        total_objects=2,
        scanned_at="2026-12-19T00:00:00+00:00",
    )


class XAITests(unittest.TestCase):
    def setUp(self):
        self.repo = repository.InMemoryRepository()
        self.repo.upsert_processing(S.FileProcessing(
            id="p1",
            gcs_object_path="finance/sales.csv",
            object_generation=101,
            filename="sales.csv",
            file_format="csv",
            file_size=1200,
            processing_status="success",
            extracted_records=10,
            extracted_metadata={"columns": ["date", "amount"], "numerical_fields": ["amount"]},
            processing_completed_at="2026-12-10T10:01:00+00:00",
        ))
        self.client = TestClient(app)

    def test_utility_decomposition_matches_action_utility(self):
        summary = S.RLStateSummary(
            entity_count=10,
            relationship_count=14,
            graph_density=0.05,
            connected_components=1,
            average_degree=2.8,
            top_pagerank=0.08,
            community_count=2,
            processed_ratio=0.5,
            duplicate_ratio=0.02,
            quality_gap=0.5,
            timeline_periods=5,
            features=[0.1] * 12,
        )
        utilities = rl_service.action_utility(summary)
        decomp = xai_service._utility_decomposition(summary)
        for action, score in utilities.items():
            total_contrib = sum(f["contribution"] for f in decomp[action]["factors"])
            self.assertAlmostEqual(min(1.0, max(0.0, total_contrib)), score, places=4)

    def test_xai_overview_with_checkpoint_and_shap_unavailable(self):
        snap = _sample_snapshot()
        with mock.patch.object(repository, "get_repository", return_value=self.repo), \
             mock.patch.object(gcs_service, "get_snapshot", return_value=snap):
            graph_service._STATE = None
            res = self.client.get("/api/v1/xai/overview")
            self.assertEqual(res.status_code, 200, res.text)
            body = res.json()
            self.assertEqual(len(body["features"]), 12)
            self.assertEqual(len(body["action_explanations"]), len(S.RL_ACTIONS))
            self.assertTrue(body["recommendation_explanations"])
            self.assertTrue(body["model"]["advisory_only"])

            # Verify SHAP is explicitly marked unavailable rather than fabricated
            unavailable_names = [u["method"] for u in body["methods"]["unavailable"]]
            self.assertTrue(any("SHAP" in name for name in unavailable_names))

            # Verify traceability fields exist on recommendations
            first_rec = body["recommendation_explanations"][0]
            self.assertEqual(first_rec["traceability"]["bucket"], settings.gcs_bucket)
            self.assertEqual(first_rec["traceability"]["timestamp_kind"], S.FILE_TIMESTAMP_KIND)

            # When PPO checkpoint is available on disk, probabilities & sensitivity must be populated
            if body["model"]["ppo_available"]:
                self.assertIsNotNone(body["model"]["policy_entropy"])
                self.assertIsNotNone(body["model"]["state_value"])
                probs = [a["ppo_probability"] for a in body["action_explanations"]]
                self.assertTrue(all(p is not None for p in probs))
                self.assertAlmostEqual(sum(probs), 1.0, places=3)
                self.assertTrue(body["action_explanations"][0]["ppo_factors"])

    def test_business_kpis_degrades_honestly_when_gcs_disconnected(self):
        xai_service._KPI_CACHE = None
        with mock.patch.object(gcs_service, "get_connection_status", return_value=S.ConnectionStatus(
            connected=False, authenticated=False, auth_type="unknown",
            bucket="kalika_enterprises", error_code="adc_missing", error_message="ADC missing",
        )):
            res = self.client.get("/api/v1/xai/business-kpis?refresh=true")
            self.assertEqual(res.status_code, 200)
            body = res.json()
            self.assertEqual(body["status"], "unavailable")
            self.assertEqual(body["kpis"], [])

    def test_xai_requires_auth_when_enabled(self):
        auth_settings = replace(settings, auth_enabled=True, jwt_secret="xai-test-secret-at-least-32-chars!!")
        with mock.patch.object(security, "settings", auth_settings):
            self.assertEqual(self.client.get("/api/v1/xai/overview").status_code, 401)
            self.assertEqual(self.client.get("/api/v1/xai/business-kpis").status_code, 401)


if __name__ == "__main__":
    unittest.main()
