"""Phase 2 verification: pure inventory logic + real-bucket integration.

Run:  python -m unittest discover -s tests -v
No credentials are stored; integration uses existing ADC with read-only scope.
"""

from __future__ import annotations

import unittest

from google.api_core import exceptions as gcloud_exceptions
from google.auth import exceptions as auth_exceptions

from app.services import gcs_service as g
from app.models import schemas as S


def obj(path: str, size: int, created: str = "2026-12-01T10:00:00+00:00") -> S.GCSObject:
    ext = g.extension_of(path)
    prefix = path.rsplit("/", 1)[0] if "/" in path else ""
    return S.GCSObject(
        name=path.rsplit("/", 1)[-1],
        path=path,
        gcs_uri=f"gs://kalika_enterprises/{path}",
        extension=ext,
        mime_type=None,
        size_bytes=size,
        last_modified=created,
        created=created,
        storage_class="STANDARD",
        prefix=prefix,
        category=g.category_of(ext),
    )


def snapshot(objects: list[S.GCSObject], markers: int = 0) -> g.Snapshot:
    return g.Snapshot(
        objects=objects,
        bucket=S.BucketInfo(name="kalika_enterprises", exists=True),
        auth_type="user_adc",
        project=None,
        runtime="local",
        folder_markers=markers,
        total_objects=len(objects) + markers,
        scanned_at="2026-12-19T00:00:00+00:00",
    )


class CategorizationTests(unittest.TestCase):
    def test_known_extensions(self):
        expected = {
            "csv": "Structured Data", "json": "Structured Data", "xls": "Spreadsheets",
            "xlsx": "Spreadsheets", "pdf": "Documents", "docx": "Documents",
            "txt": "Documents", "md": "Documents", "mp3": "Audio", "mp4": "Videos",
            "jpg": "Images", "jpeg": "Images", "png": "Images", "zip": "Archives",
        }
        for ext, category in expected.items():
            self.assertEqual(g.category_of(ext), category)

    def test_unknown_extensions_are_other_files(self):
        self.assertEqual(g.category_of(""), "Other Files")
        self.assertEqual(g.category_of("vcf-unknown"), "Other Files")
        self.assertEqual(g.extension_of("folder/file.tar.gz"), "gz")
        self.assertEqual(g.extension_of("folder/README"), "")


class StatisticsTests(unittest.TestCase):
    def setUp(self):
        self.objects = [
            obj("docs/a.pdf", 100), obj("docs/b.csv", 200),
            obj("images/c.jpeg", 300), obj("archive/d.zip", 400),
        ]
        self.snap = snapshot(self.objects, markers=1)

    def test_format_and_category_totals_avoid_duplicate_counting(self):
        stats = g.compute_file_stats(self.snap)
        formats = g.compute_formats(self.objects)
        categories = g.compute_categories(self.objects)
        storage = g.compute_storage(self.objects)
        self.assertEqual(stats.total_files, 4)
        self.assertEqual(stats.total_objects, 5)
        self.assertEqual(stats.folder_markers, 1)
        self.assertEqual(stats.total_size_bytes, 1000)
        self.assertEqual(sum(f.file_count for f in formats), 4)
        self.assertEqual(sum(f.storage_bytes for f in formats), 1000)
        self.assertEqual(sum(c.file_count for c in categories), 4)
        self.assertEqual(sum(c.storage_bytes for c in categories), 1000)
        self.assertAlmostEqual(sum(c.storage_percentage for c in categories), 100, delta=0.05)
        self.assertEqual(storage.total_bytes, 1000)
        self.assertEqual(storage.by_storage_class[0].storage_class, "STANDARD")

    def test_pagination_and_filters(self):
        page1 = g.paginate(self.objects, 1, 2)
        self.assertEqual(page1.total_items, 4)
        self.assertEqual(page1.total_pages, 2)
        self.assertEqual(len(page1.items), 2)
        self.assertTrue(page1.has_next)
        self.assertFalse(page1.has_previous)
        page2 = g.paginate(self.objects, 2, 2)
        self.assertFalse(page2.has_next)
        self.assertTrue(page2.has_previous)
        self.assertEqual([i.path for i in page1.items] + [i.path for i in page2.items],
                         sorted(o.path for o in self.objects))
        self.assertEqual(g.paginate(self.objects, 1, 50, extension="zip").total_items, 1)
        self.assertEqual(g.paginate(self.objects, 1, 50, category="Documents").total_items, 1)
        self.assertEqual(g.paginate(self.objects, 1, 50, prefix="images").total_items, 1)
        self.assertEqual(g.paginate(self.objects, 1, 50, search="b.csv").total_items, 1)

    def test_trends_and_recent(self):
        daily, cumulative = g.compute_trends(self.objects)
        self.assertEqual(daily[0].value, 4)
        self.assertEqual(cumulative[0].value, 4)
        recent = g.compute_recent(self.objects, 2)
        self.assertEqual(len(recent), 2)
        self.assertTrue(all(r.timestamp for r in recent))

    def test_empty_bucket(self):
        empty = snapshot([])
        stats = g.compute_file_stats(empty)
        self.assertEqual(stats.total_files, 0)
        self.assertEqual(stats.total_size_bytes, 0)
        self.assertEqual(stats.average_file_size_bytes, 0)
        self.assertEqual(g.compute_formats([]), [])
        self.assertEqual(g.compute_categories([]), [])
        self.assertEqual(g.compute_storage([]).total_bytes, 0)
        self.assertEqual(g.compute_recent([], 8), [])
        self.assertEqual(g.compute_trends([]), ([], []))
        page = g.paginate([], 1, 50)
        self.assertEqual(page.total_pages, 0)
        self.assertFalse(page.has_next)


class ErrorHandlingTests(unittest.TestCase):
    def test_permission_error_is_typed(self):
        error = g._classify(gcloud_exceptions.Forbidden("403 GET ...: caller does not have storage.objects.list"))
        self.assertEqual(error.code, "permission_denied")
        self.assertEqual(error.status, 403)
        self.assertIn("storage.objects.list", error.message)

    def test_missing_bucket(self):
        self.assertEqual(g._classify(gcloud_exceptions.NotFound("404")).code, "bucket_not_found")

    def test_missing_adc(self):
        error = g._classify(auth_exceptions.DefaultCredentialsError("no ADC"))
        self.assertEqual(error.code, "adc_missing")
        self.assertNotIn("token", error.message.lower())


class RealBucketIntegrationTests(unittest.TestCase):
    """Uses the actual ADC credentials and gs://kalika_enterprises (read-only)."""

    def test_inventory_from_real_bucket(self):
        snap = g._ensure_snapshot(True)
        stats = g.compute_file_stats(snap)
        self.assertGreater(stats.total_files, 0)
        self.assertGreater(stats.total_size_bytes, 0)
        self.assertEqual(stats.total_objects, stats.total_files + stats.folder_markers)
        self.assertEqual(sum(f.file_count for f in g.compute_formats(snap.objects)), stats.total_files)
        self.assertEqual(sum(c.storage_bytes for c in g.compute_categories(snap.objects)), stats.total_size_bytes)
        status = g.get_connection_status()
        self.assertTrue(status.connected)
        self.assertEqual(status.scope, "devstorage.read_only")
        page = g.paginate(snap.objects, 1, 10)
        self.assertGreater(page.total_pages, 0)
        self.assertEqual(len(page.items), 10)
        self.assertTrue(all(item.gcs_uri.startswith("gs://kalika_enterprises/") for item in page.items))


if __name__ == "__main__":
    unittest.main()
