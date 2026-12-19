"""Phase 3 verification: extraction, ZIP safety, folders, uploads, processing, APIs.

Run: python -m unittest discover -s tests -v
Real-bucket tests use a small bounded sample and a dedicated test prefix;
original user data is never overwritten or deleted.
"""

from __future__ import annotations

import io
import json
import tempfile
import unittest
import uuid
import zipfile
from dataclasses import replace
from pathlib import Path
from unittest import mock

from fastapi.testclient import TestClient
from google.api_core import exceptions as gcloud_exceptions

from app.core.config import settings
from app.main import app
from app.models import schemas as S
from app.services import extraction_service, gcs_service, processing_service, repository

TEST_PREFIX = "kalika_phase3_test/"


def make_object(path: str, size: int = 1) -> S.GCSObject:
    return S.GCSObject(
        name=path.rsplit("/", 1)[-1],
        path=path,
        gcs_uri=f"gs://kalika_enterprises/{path}",
        extension=gcs_service.extension_of(path),
        size_bytes=size,
        category=gcs_service.category_of(gcs_service.extension_of(path)),
        generation=1,
    )


class ExtractionTests(unittest.TestCase):
    def setUp(self):
        self.dir = tempfile.TemporaryDirectory()
        self.root = Path(self.dir.name)

    def tearDown(self):
        self.dir.cleanup()

    def test_csv_columns_and_field_types(self):
        path = self.root / "sample.csv"
        path.write_text("name,amount,region\nA,10,west\nB,20,east\n", encoding="utf-8")
        result = extraction_service._dispatch(str(path), "csv")
        self.assertEqual(result.extracted_records, 2)
        self.assertEqual(result.columns, ["name", "amount", "region"])
        self.assertEqual(result.numerical_fields, ["amount"])
        self.assertIn("name", result.categorical_fields)

    def test_json_array_and_object(self):
        array = self.root / "a.json"
        array.write_text(json.dumps([{"x": 1}, {"x": 2}]), encoding="utf-8")
        self.assertEqual(extraction_service._dispatch(str(array), "json").extracted_records, 2)
        obj = self.root / "b.json"
        obj.write_text(json.dumps({"rows": [{"x": 1}, {"x": 2}]}), encoding="utf-8")
        self.assertEqual(extraction_service._dispatch(str(obj), "json").extracted_records, 2)

    def test_xlsx_sheets(self):
        import pandas as pd

        path = self.root / "book.xlsx"
        with pd.ExcelWriter(path, engine="openpyxl") as writer:
            pd.DataFrame({"a": [1, 2]}).to_excel(writer, sheet_name="Sheet1", index=False)
            pd.DataFrame({"b": [3]}).to_excel(writer, sheet_name="Sheet2", index=False)
        result = extraction_service._dispatch(str(path), "xlsx")
        self.assertEqual(result.tables, ["Sheet1", "Sheet2"])
        self.assertEqual(result.extracted_records, 3)

    def test_text_and_html(self):
        text = self.root / "note.md"
        text.write_text("# Title\nfirst line\nsecond line\n", encoding="utf-8")
        md = extraction_service._dispatch(str(text), "md")
        self.assertEqual(md.metadata["heading_count"], 1)
        html = self.root / "page.html"
        html.write_text("<html><title>T</title><body><a href='#'>link</a>hello</body></html>", encoding="utf-8")
        result = extraction_service._dispatch(str(html), "html")
        self.assertEqual(result.metadata["title"], "T")
        self.assertEqual(result.metadata["link_count"], 1)

    def test_image_metadata_and_ocr_unavailable(self):
        from PIL import Image

        path = self.root / "img.png"
        Image.new("RGB", (8, 6), (255, 255, 255)).save(path)
        result = extraction_service._dispatch(str(path), "png")
        self.assertEqual(result.metadata["width"], 8)
        self.assertEqual(result.metadata["height"], 6)
        self.assertTrue(any("OCR" in w for w in result.warnings))

    def test_unsupported_format(self):
        with self.assertRaises(extraction_service.UnsupportedFormat):
            extraction_service._dispatch(str(self.root / "x.exe"), "exe")

    def test_zip_path_traversal_rejected(self):
        path = self.root / "bad.zip"
        with zipfile.ZipFile(path, "w") as archive:
            archive.writestr("../evil.csv", "a,b\n1,2\n")
        with self.assertRaises(extraction_service.ExtractionError) as ctx:
            extraction_service._dispatch(str(path), "zip")
        self.assertEqual(ctx.exception.code, "archive_path_traversal")

    def test_zip_bomb_and_entry_limits(self):
        path = self.root / "bomb.zip"
        with zipfile.ZipFile(path, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            archive.writestr("big.txt", "A" * 100000)
        with mock.patch.object(extraction_service, "settings", replace(settings, max_archive_uncompressed_bytes=10)):
            with self.assertRaises(extraction_service.ExtractionError) as ctx:
                extraction_service._dispatch(str(path), "zip")
            self.assertEqual(ctx.exception.code, "archive_bomb")
        with mock.patch.object(extraction_service, "settings", replace(settings, max_archive_entries=1)):
            many = self.root / "many.zip"
            with zipfile.ZipFile(many, "w") as archive:
                archive.writestr("a.csv", "a\n1\n")
                archive.writestr("b.csv", "b\n2\n")
            with self.assertRaises(extraction_service.ExtractionError) as ctx:
                extraction_service._dispatch(str(many), "zip")
            self.assertEqual(ctx.exception.code, "archive_too_many_entries")

    def test_safe_zip_members_are_processed(self):
        path = self.root / "ok.zip"
        with zipfile.ZipFile(path, "w") as archive:
            archive.writestr("nested/data.csv", "a,b\n1,2\n3,4\n")
        result = extraction_service._dispatch(str(path), "zip")
        self.assertEqual(result.metadata["supported_members"], 1)
        self.assertEqual(result.extracted_records, 2)


class FolderAndUploadValidationTests(unittest.TestCase):
    def test_prefix_validation(self):
        self.assertEqual(gcs_service.normalize_prefix("Sales/2026"), "Sales/2026/")
        self.assertEqual(gcs_service.normalize_prefix(""), "")
        for bad in ["../secret", "a//b", "a/./b"]:
            with self.assertRaises(gcs_service.GCSServiceError):
                gcs_service.normalize_prefix(bad)

    def test_name_validation(self):
        self.assertEqual(gcs_service.validate_name("Sales_2026", "folder"), "Sales_2026")
        for bad in ["../x", "a/b", "bad\\name", "..", " bad!"]:
            with self.assertRaises(gcs_service.GCSServiceError):
                gcs_service.validate_name(bad, "folder")
        with self.assertRaises(gcs_service.GCSServiceError):
            gcs_service.validate_name(".hidden", "file")

    def test_upload_size_and_empty_validation(self):
        with mock.patch.object(gcs_service, "settings", replace(settings, max_upload_bytes=4)):
            with self.assertRaises(gcs_service.GCSServiceError) as ctx:
                gcs_service.upload_stream(io.BytesIO(b"1234567890"), "big.csv", TEST_PREFIX)
            self.assertEqual(ctx.exception.code, "file_too_large")
        with self.assertRaises(gcs_service.GCSServiceError) as ctx:
            gcs_service.upload_stream(io.BytesIO(b""), "empty.csv", TEST_PREFIX)
        self.assertEqual(ctx.exception.code, "invalid_upload")

    def test_upload_permission_failure_is_structured(self):
        capability = S.UploadCapabilities(
            enabled=False, max_upload_bytes=100,
            reason=f"ADC identity is missing IAM permission {gcs_service.WRITE_PERMISSION}.",
        )
        with mock.patch.object(gcs_service, "get_upload_capabilities", return_value=capability):
            with self.assertRaises(gcs_service.GCSServiceError) as ctx:
                gcs_service._require_upload()
            self.assertEqual(ctx.exception.code, "upload_permission_denied")
            response = TestClient(app).get("/api/v1/uploads/status")
            self.assertEqual(response.status_code, 200)

    def test_create_folder_permission_failure(self):
        with mock.patch.object(
            gcs_service, "_require_upload", side_effect=gcloud_exceptions.Forbidden("403 forbidden")
        ):
            with self.assertRaises(gcs_service.GCSServiceError) as ctx:
                gcs_service.create_folder(TEST_PREFIX, "should_not_exist")
            self.assertEqual(ctx.exception.code, "permission_denied")


class ProcessingLogicTests(unittest.TestCase):
    def test_idempotency_and_retry(self):
        repo = repository.InMemoryRepository()
        snapshot = gcs_service.Snapshot(
            objects=[make_object("a.csv", 10)], bucket=S.BucketInfo(name="kalika_enterprises", exists=True),
            auth_type="user_adc", project=None, runtime="local", folder_markers=0,
            total_objects=1, scanned_at="2026-12-19T00:00:00+00:00",
        )
        with mock.patch.object(repository, "get_repository", return_value=repo), \
             mock.patch.object(processing_service.gcs_service, "get_snapshot", return_value=snapshot), \
             mock.patch.object(extraction_service, "extract_object", return_value=S.ExtractionResult(
                 file_format="csv", extracted_records=3, columns=["a"], numerical_fields=["a"],
             )):
            first = processing_service.start_run(S.ProcessingRunRequest(limit=1))
            self.assertEqual(first.succeeded, 1)
            self.assertEqual(first.records_extracted, 3)
            second = processing_service.start_run(S.ProcessingRunRequest(limit=1))
            self.assertEqual(second.processed, 0)  # unchanged generation skipped
            self.assertEqual(second.skipped, 1)

            failed = repo.list_processing()[0]
            failed.processing_status = "failed"
            failed.error_message = "simulated"
            repo.upsert_processing(failed)
            retry = processing_service.retry_failed([failed.id])
            self.assertEqual(retry.succeeded, 1)
            self.assertEqual(repo.list_processing()[0].processing_status, "success")

    def test_extraction_failure_is_recorded(self):
        repo = repository.InMemoryRepository()
        snapshot = gcs_service.Snapshot(
            objects=[make_object("b.pdf", 10)], bucket=S.BucketInfo(name="kalika_enterprises", exists=True),
            auth_type="user_adc", project=None, runtime="local", folder_markers=0,
            total_objects=1, scanned_at="2026-12-19T00:00:00+00:00",
        )
        with mock.patch.object(repository, "get_repository", return_value=repo), \
             mock.patch.object(processing_service.gcs_service, "get_snapshot", return_value=snapshot), \
             mock.patch.object(extraction_service, "extract_object", side_effect=extraction_service.ExtractionError("bad_pdf", "broken")):
            run = processing_service.start_run(S.ProcessingRunRequest(limit=1))
            self.assertEqual(run.failed, 1)
            self.assertIn("bad_pdf", repo.list_processing()[0].error_message)


class RealGCSIntegrationTests(unittest.TestCase):
    """Bounded real-bucket checks (metadata, folder creation, one small upload)."""

    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)

    def test_01_folder_browsing(self):
        root = self.client.get("/api/v1/gcs/folders", params={"prefix": "", "page_size": 20})
        self.assertEqual(root.status_code, 200)
        data = root.json()
        self.assertGreater(data["folder_count"], 0)
        self.assertTrue(all(f["prefix"].endswith("/") for f in data["folders"]))
        nested = self.client.get("/api/v1/gcs/folders", params={"prefix": "docs/", "page_size": 20})
        self.assertEqual(nested.status_code, 200)
        self.assertTrue(nested.json()["gcs_uri"].endswith("/docs/"))
        self.assertEqual(len(nested.json()["breadcrumbs"]), 2)
        meta = self.client.get("/api/v1/gcs/folders/metadata", params={"prefix": "docs/"})
        self.assertEqual(meta.status_code, 200)
        self.assertGreaterEqual(meta.json()["file_count"], 0)

    def test_02_upload_capability(self):
        response = self.client.get("/api/v1/uploads/status")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["scope"], "devstorage.read_write")
        self.assertTrue(response.json()["verified"])

    def test_03_create_folder_and_upload(self):
        name = "test_" + uuid.uuid4().hex[:8]
        created = self.client.post("/api/v1/gcs/folders", json={"prefix": TEST_PREFIX, "name": name})
        self.assertEqual(created.status_code, 201, created.text[:300])
        destination = created.json()["prefix"]
        payload = b"phase3 test\ncol_a,col_b\n1,2\n"
        uploaded = self.client.post(
            "/api/v1/uploads",
            files=[("files", ("phase3_test_sample.csv", payload, "text/csv"))],
            data={"destination_prefix": destination},
        )
        self.assertEqual(uploaded.status_code, 201, uploaded.text[:300])
        item = uploaded.json()["items"][0]
        self.assertEqual(item["status"], "success")
        self.assertTrue(item["gcs_uri"].startswith("gs://kalika_enterprises/"))
        listing = self.client.get("/api/v1/gcs/folders", params={"prefix": destination})
        self.assertIn("phase3_test_sample.csv", [f["name"] for f in listing.json()["files"]])
        history = self.client.get("/api/v1/uploads/history")
        self.assertTrue(any(h["filename"] == "phase3_test_sample.csv" for h in history.json()))
        duplicate = self.client.post(
            "/api/v1/uploads",
            files=[("files", ("phase3_test_sample.csv", payload, "text/csv"))],
            data={"destination_prefix": destination},
        )
        self.assertEqual(duplicate.json()["items"][0]["status"], "conflict")

    def test_04_bounded_processing_and_analytics(self):
        run = self.client.post("/api/v1/processing/start", json={"limit": 3})
        self.assertEqual(run.status_code, 200, run.text[:300])
        self.assertLessEqual(run.json()["processed"], settings.max_processing_batch)
        status = self.client.get("/api/v1/processing/status")
        self.assertGreaterEqual(status.json()["successful"], 1)
        self.assertEqual(status.json()["persistence"], "ephemeral")
        analytics = self.client.get("/api/v1/processing/analytics")
        self.assertEqual(analytics.status_code, 200)
        self.assertIn("data_quality", analytics.json())
        self.assertTrue(analytics.json()["format_distribution"] or analytics.json()["total_files_processed"] == 0)
        files = self.client.get("/api/v1/processing/files", params={"limit": 5})
        self.assertEqual(files.status_code, 200)
        if files.json()["items"]:
            record_id = files.json()["items"][0]["id"]
            self.assertEqual(self.client.get(f"/api/v1/processing/files/{record_id}").status_code, 200)
        self.assertEqual(self.client.post("/api/v1/processing/retry", json={}).status_code, 200)

    def test_05_phase2_regression(self):
        for path in [
            "/api/v1/health", "/api/v1/gcs/status", "/api/v1/gcs/bucket",
            "/api/v1/gcs/statistics/files", "/api/v1/gcs/statistics/formats",
            "/api/v1/gcs/statistics/categories", "/api/v1/gcs/statistics/storage",
            "/api/v1/gcs/files?page=1&page_size=10", "/api/v1/gcs/files/recent?limit=3",
            "/api/v1/gcs/dashboard", "/api/v1/overview", "/api/v1/meta/status",
        ]:
            self.assertEqual(self.client.get(path).status_code, 200, path)


if __name__ == "__main__":
    unittest.main()
