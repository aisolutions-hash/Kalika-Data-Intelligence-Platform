"""Phase 6 + 7 verification: database pooling/migrations, auth/RBAC, reports/exports,
extraction capabilities, system health, and API security.
"""

from __future__ import annotations

import contextlib
import io
import json
import os
import tempfile
import unittest
import zipfile
from dataclasses import replace
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest import mock

import jwt
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from PIL import Image

from app.core import security
from app.core.config import settings
from app.db import database
from app.main import app
from app.models import schemas as S
from app.services import (
    extraction_service,
    gcs_service,
    graph_service,
    processing_service,
    report_service,
    repository,
)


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
            name="report.pdf",
            path="docs/report.pdf",
            gcs_uri="gs://kalika_enterprises/docs/report.pdf",
            extension="pdf",
            size_bytes=4800,
            last_modified="2026-12-12T10:00:00+00:00",
            created="2026-12-12T10:00:00+00:00",
            storage_class="STANDARD",
            prefix="docs",
            category="Documents",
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


class DatabaseAndMigrationTests(unittest.TestCase):
    def test_database_never_falls_back_to_sqlite(self):
        with mock.patch.object(database, "settings", replace(settings, database_url="sqlite:///tmp/nope.db")):
            database.reset_engine()
            self.assertIsNone(database.get_engine())
            health = database.database_health()
            self.assertEqual(health["status"], "unavailable")
            self.assertIn("PostgreSQL", health["error"])
            database.reset_engine()

    def test_database_unconfigured_reports_honestly(self):
        with mock.patch.object(database, "settings", replace(settings, database_url=None)):
            database.reset_engine()
            health = database.database_health()
            self.assertFalse(health["configured"])
            self.assertEqual(health["status"], "unavailable")
            database.reset_engine()

    def test_alembic_offline_migration_generates_all_tables(self):
        buf = io.StringIO()
        cfg_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "alembic.ini"))
        cfg = Config(cfg_path, stdout=buf)
        cfg.set_main_option(
            "script_location",
            os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "migrations")),
        )
        with contextlib.redirect_stdout(buf):
            command.upgrade(cfg, "head", sql=True)
        ddl = buf.getvalue()
        for table in (
            "file_processing",
            "upload_history",
            "rl_training_runs",
            "graph_generations",
            "graph_entities",
            "graph_relationships",
            "rl_actions",
            "rl_feedback",
            "users",
            "refresh_tokens",
        ):
            self.assertIn(f"CREATE TABLE {table}", ddl)


class AuthAndRBACTests(unittest.TestCase):
    def setUp(self):
        self.repo = repository.InMemoryRepository()
        self.secret = "test-only-jwt-secret-key-at-least-32-chars!"
        self.auth_settings = replace(
            settings,
            auth_enabled=True,
            jwt_secret=self.secret,
            access_token_minutes=15,
            refresh_token_days=7,
        )
        self.admin = self.repo.create_user({
            "email": "admin@kalika.example.com",
            "full_name": "Admin User",
            "password_hash": security.hash_password("StrongAdminPass123!"),
            "role": "admin",
            "is_active": True,
        })
        self.analyst = self.repo.create_user({
            "email": "analyst@kalika.example.com",
            "full_name": "Analyst User",
            "password_hash": security.hash_password("StrongAnalystPass123!"),
            "role": "analyst",
            "is_active": True,
        })
        self.viewer = self.repo.create_user({
            "email": "viewer@kalika.example.com",
            "full_name": "Viewer User",
            "password_hash": security.hash_password("StrongViewerPass123!"),
            "role": "viewer",
            "is_active": True,
        })
        self.client = TestClient(app)

    def _login(self, email: str, password: str) -> dict:
        res = self.client.post("/api/v1/auth/login", json={"email": email, "password": password})
        self.assertEqual(res.status_code, 200, res.text)
        return res.json()

    def test_password_hashing_and_jwt_lifecycle(self):
        with mock.patch.object(repository, "get_repository", return_value=self.repo), \
             mock.patch.object(security, "settings", self.auth_settings), \
             mock.patch("app.api.endpoints.auth.settings", self.auth_settings):
            # Unauthenticated access rejected
            self.assertEqual(self.client.get("/api/v1/auth/me").status_code, 401)
            self.assertEqual(self.client.get("/api/v1/health/system").status_code, 401)

            # Invalid password rejected
            bad = self.client.post("/api/v1/auth/login", json={"email": "admin@kalika.example.com", "password": "wrong"})
            self.assertEqual(bad.status_code, 401)

            # Login, refresh, logout
            tokens = self._login("admin@kalika.example.com", "StrongAdminPass123!")
            headers = {"Authorization": f"Bearer {tokens['access_token']}"}
            me = self.client.get("/api/v1/auth/me", headers=headers)
            self.assertEqual(me.status_code, 200)
            self.assertEqual(me.json()["role"], "admin")

            refreshed = self.client.post("/api/v1/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
            self.assertEqual(refreshed.status_code, 200)
            self.assertIn("access_token", refreshed.json())

            logout = self.client.post("/api/v1/auth/logout", json={"refresh_token": tokens["refresh_token"]})
            self.assertEqual(logout.status_code, 200)
            after_logout = self.client.post("/api/v1/auth/refresh", json={"refresh_token": tokens["refresh_token"]})
            self.assertEqual(after_logout.status_code, 401)

            # Expired token rejected
            expired = jwt.encode(
                {
                    "sub": self.admin["id"],
                    "email": self.admin["email"],
                    "role": "admin",
                    "type": "access",
                    "exp": datetime.now(timezone.utc) - timedelta(minutes=1),
                },
                self.secret,
                algorithm="HS256",
            )
            self.assertEqual(
                self.client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {expired}"}).status_code,
                401,
            )

    def test_role_permissions_viewer_analyst_admin(self):
        snap = _sample_snapshot()
        with mock.patch.object(repository, "get_repository", return_value=self.repo), \
             mock.patch.object(security, "settings", self.auth_settings), \
             mock.patch("app.api.endpoints.auth.settings", self.auth_settings), \
             mock.patch.object(gcs_service, "get_snapshot", return_value=snap), \
             mock.patch.object(gcs_service, "get_connection_status", return_value=S.ConnectionStatus(
                 connected=True, authenticated=True, auth_type="user_adc", bucket="kalika_enterprises",
                 bucket_exists=True, list_permission=True,
             )):
            viewer_tok = self._login("viewer@kalika.example.com", "StrongViewerPass123!")["access_token"]
            analyst_tok = self._login("analyst@kalika.example.com", "StrongAnalystPass123!")["access_token"]
            admin_tok = self._login("admin@kalika.example.com", "StrongAdminPass123!")["access_token"]

            v_hdr = {"Authorization": f"Bearer {viewer_tok}"}
            a_hdr = {"Authorization": f"Bearer {analyst_tok}"}
            ad_hdr = {"Authorization": f"Bearer {admin_tok}"}

            # Viewer: read allowed, export/feedback/admin/processing/training denied
            self.assertEqual(self.client.get("/api/v1/reports/dashboard", headers=v_hdr).status_code, 200)
            self.assertEqual(self.client.get("/api/v1/reports/dashboard/export?format=csv", headers=v_hdr).status_code, 403)
            self.assertEqual(self.client.post("/api/v1/rl/feedback", json={"recommendation_id": "r1", "rating": "helpful"}, headers=v_hdr).status_code, 403)
            self.assertEqual(self.client.post("/api/v1/processing/start", json={"limit": 1}, headers=v_hdr).status_code, 403)
            self.assertEqual(self.client.get("/api/v1/auth/users", headers=v_hdr).status_code, 403)

            # Analyst: reports + export + feedback allowed, admin/processing/rl-train/folder-create denied
            self.assertEqual(self.client.get("/api/v1/reports/dashboard/export?format=csv", headers=a_hdr).status_code, 200)
            self.assertEqual(self.client.post("/api/v1/rl/feedback", json={"recommendation_id": "r1", "rating": "helpful"}, headers=a_hdr).status_code, 201)
            self.assertEqual(self.client.post("/api/v1/processing/start", json={"limit": 1}, headers=a_hdr).status_code, 403)
            self.assertEqual(self.client.post("/api/v1/rl/train", json={}, headers=a_hdr).status_code, 403)
            self.assertEqual(self.client.get("/api/v1/auth/users", headers=a_hdr).status_code, 403)

            # Admin: user CRUD allowed
            users = self.client.get("/api/v1/auth/users", headers=ad_hdr)
            self.assertEqual(users.status_code, 200)
            self.assertEqual(len(users.json()), 3)
            created = self.client.post("/api/v1/auth/users", json={
                "email": "new.analyst@kalika.example.com",
                "password": "AnotherStrongPass123!",
                "full_name": "New Analyst",
                "role": "analyst",
            }, headers=ad_hdr)
            self.assertEqual(created.status_code, 201)
            patched = self.client.patch(f"/api/v1/auth/users/{created.json()['id']}", json={"is_active": False}, headers=ad_hdr)
            self.assertEqual(patched.status_code, 200)
            self.assertFalse(patched.json()["is_active"])


class ReportsAndExportsTests(unittest.TestCase):
    def setUp(self):
        self.repo = repository.InMemoryRepository()
        self.repo.record_upload(S.UploadHistoryItem(
            id="u1", bucket_name="kalika_enterprises", destination_folder="finance/",
            filename="sales.csv", file_size=1200, upload_status="success",
            uploaded_at="2026-12-10T10:00:00+00:00",
        ))
        self.repo.upsert_processing(S.FileProcessing(
            id="p1", gcs_object_path="finance/sales.csv", object_generation=101,
            filename="sales.csv", file_format="csv", file_size=1200,
            processing_status="success", extracted_records=25,
            extracted_metadata={"columns": ["date", "amount"], "numerical_fields": ["amount"], "details": {"processing_duration_ms": 14.5}},
            processing_started_at="2026-12-10T10:01:00+00:00",
            processing_completed_at="2026-12-10T10:01:01+00:00",
        ))
        self.client = TestClient(app)

    def test_all_report_categories_and_exports(self):
        snap = _sample_snapshot()
        with mock.patch.object(repository, "get_repository", return_value=self.repo), \
             mock.patch.object(gcs_service, "get_snapshot", return_value=snap), \
             mock.patch.object(gcs_service, "get_connection_status", return_value=S.ConnectionStatus(
                 connected=True, authenticated=True, auth_type="user_adc", bucket="kalika_enterprises",
                 bucket_exists=True, list_permission=True,
             )):
            graph_service._STATE = None
            for category in ("dashboard", "processing", "graph", "rl"):
                resp = self.client.get(f"/api/v1/reports/{category}?date_from=2026-12-01&date_to=2026-12-31")
                self.assertEqual(resp.status_code, 200, resp.text)
                payload = resp.json()
                self.assertEqual(payload["category"], category)
                self.assertTrue(payload["generated_at"])
                self.assertTrue(payload["metadata"]["advisory_only"])
                self.assertTrue(len(payload["sections"]) >= 3)

            # CSV export
            csv_res = self.client.get("/api/v1/reports/processing/export?format=csv")
            self.assertEqual(csv_res.status_code, 200)
            self.assertIn("text/csv", csv_res.headers["content-type"])
            self.assertIn("sales.csv", csv_res.text)

            # XLSX export
            xlsx_res = self.client.get("/api/v1/reports/dashboard/export?format=xlsx")
            self.assertEqual(xlsx_res.status_code, 200)
            self.assertTrue(xlsx_res.content[:2] == b"PK")

            # PDF export
            pdf_res = self.client.post("/api/v1/reports/export", json={"category": "graph", "format": "pdf"})
            self.assertEqual(pdf_res.status_code, 200)
            self.assertTrue(pdf_res.content.startswith(b"%PDF"))

            # JSON export
            json_res = self.client.get("/api/v1/reports/rl/export?format=json")
            self.assertEqual(json_res.status_code, 200)
            self.assertEqual(json.loads(json_res.text)["category"], "rl")

            # Unknown category -> 404
            self.assertEqual(self.client.get("/api/v1/reports/unknown").status_code, 404)


class ExtractionCapabilitiesAndHealthTests(unittest.TestCase):
    def test_capabilities_and_image_metadata(self):
        caps = extraction_service.capabilities()
        self.assertIn("ocr", caps)
        self.assertIn("transcription", caps)
        self.assertIn("video", caps)
        self.assertFalse(caps["transcription"]["requires_paid_api"])

        with tempfile.TemporaryDirectory() as tmp:
            img_path = Path(tmp) / "test.png"
            Image.new("RGB", (20, 10), (255, 255, 255)).save(img_path)
            res = extraction_service._dispatch(str(img_path), "png")
            self.assertEqual(res.metadata["width"], 20)
            self.assertEqual(res.metadata["page_count"], 1)

    def test_system_health_exposes_no_secrets(self):
        client = TestClient(app)
        with mock.patch.object(gcs_service, "get_connection_status", return_value=S.ConnectionStatus(
            connected=False, authenticated=False, auth_type="unknown", bucket="kalika_enterprises",
            error_code="adc_missing", error_message="ADC missing",
        )), mock.patch.object(gcs_service, "get_upload_capabilities", return_value=S.UploadCapabilities(
            enabled=True, max_upload_bytes=1024, verified=False, reason="ADC missing",
        )):
            res = client.get("/api/v1/health/system")
            self.assertEqual(res.status_code, 200)
            body = res.json()
            self.assertIn(body["status"], ("healthy", "warning", "unavailable"))
            names = {c["name"] for c in body["components"]}
            for expected in (
                "Backend API",
                "GCS Connection",
                "Bucket Permissions",
                "PostgreSQL Database",
                "Processing Pipeline",
                "Graph Engine",
                "RL Library Availability",
                "Model Checkpoints",
                "Background Jobs",
            ):
                self.assertIn(expected, names)
            serialized = json.dumps(body).lower()
            self.assertNotIn("jwt_secret", serialized)
            self.assertNotIn("password_hash", serialized)


if __name__ == "__main__":
    unittest.main()
