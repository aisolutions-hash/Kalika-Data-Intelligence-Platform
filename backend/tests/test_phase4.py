"""Phase 4 verification: entity/relationship extraction, temporal model,
NetworkX analytics, API integration, and Phase 2/3 regression.

Synthetic fixtures are used for unit/edge cases; the integration test uses a
small bounded sample of actual processed GCS data.
"""

from __future__ import annotations

import unittest
from unittest import mock

from fastapi.testclient import TestClient

from app.main import app
from app.models import schemas as S
from app.services import gcs_service, graph_service, repository


def obj(path: str, created: str | None = "2026-10-01T10:00:00+00:00", generation: int = 1) -> S.GCSObject:
    return S.GCSObject(
        name=path.rsplit("/", 1)[-1],
        path=path,
        gcs_uri=f"gs://kalika_enterprises/{path}",
        extension=gcs_service.extension_of(path),
        size_bytes=100,
        last_modified=created,
        created=created,
        storage_class="STANDARD",
        prefix=path.rsplit("/", 1)[0] if "/" in path else "",
        category=gcs_service.category_of(gcs_service.extension_of(path)),
        generation=generation,
    )


def record(
    path: str,
    fmt: str,
    columns: list[str] | None = None,
    tables: list[str] | None = None,
    generation: int = 1,
) -> S.FileProcessing:
    return S.FileProcessing(
        id=f"rec-{path}",
        gcs_object_path=path,
        object_generation=generation,
        filename=path.rsplit("/", 1)[-1],
        file_format=fmt,
        file_size=100,
        processing_status="success",
        extracted_records=3,
        extracted_metadata={
            "columns": columns or [],
            "tables": tables or [],
            "numerical_fields": ["amount"] if columns and "amount" in columns else [],
            "categorical_fields": [c for c in (columns or []) if c != "amount"],
            "details": {"source_size_bytes": 100},
        },
        processing_completed_at="2026-12-19T12:00:00+00:00",
    )


def snapshot(objects: list[S.GCSObject]) -> gcs_service.Snapshot:
    return gcs_service.Snapshot(
        objects=objects,
        bucket=S.BucketInfo(name="kalika_enterprises", exists=True),
        auth_type="user_adc",
        project=None,
        runtime="local",
        folder_markers=0,
        total_objects=len(objects),
        scanned_at="2026-12-19T00:00:00+00:00",
    )


def fixture_state() -> graph_service.GraphState:
    return graph_service.build_graph(
        snapshot([
            obj("Sales/2026/orders.csv", "2026-10-01T10:00:00+00:00"),
            obj("Sales/2026/contacts.xlsx", "2026-10-05T10:00:00+00:00"),
            obj("Archive/backup.zip", "2026-10-10T10:00:00+00:00"),
            obj("notes.txt", None),  # missing timestamp case
        ]),
        [
            record("Sales/2026/orders.csv", "csv", ["order_id", "amount", "company"]),
            record("Sales/2026/contacts.xlsx", "xlsx", ["email", "phone"], ["Sheet1"]),
            record("Archive/backup.zip", "zip", [], ["readme.txt"]),
        ],
    )


class NormalizationTests(unittest.TestCase):
    def test_normalizers(self):
        self.assertEqual(graph_service.normalize_company("Kalika Enterprises Pvt Ltd"), "kalika enterprises")
        self.assertEqual(graph_service.normalize_email("  A@B.COM "), "a@b.com")
        self.assertEqual(graph_service.normalize_phone("+91 95798 95453"), "+919579895453")
        self.assertEqual(graph_service.normalize_key("Order_ID"), "order id")
        self.assertEqual(graph_service.stable_id("a", "b"), graph_service.stable_id("a", "b"))
        self.assertNotEqual(graph_service.stable_id("a", "b"), graph_service.stable_id("a", "c"))


class EntityAndRelationshipTests(unittest.TestCase):
    def setUp(self):
        self.state = fixture_state()

    def test_entity_types_supported_by_extracted_data(self):
        types = set(self.state.statistics.entity_types)
        self.assertEqual(types, {"File", "Folder", "Format", "Field", "Table", "ArchiveMember"})
        self.assertNotIn("Company", types)
        self.assertNotIn("Customer", types)

    def test_relationship_types_and_evidence(self):
        types = set(self.state.statistics.relationship_types)
        expected = {"contained_in", "child_of", "of_format", "has_field", "has_table", "contains_member"}
        self.assertTrue(expected.issubset(types), types)
        for rel in self.state.relationships.values():
            self.assertIn(rel.extraction_method, {
                "gcs_object_path", "gcs_object_extension", "gcs_prefix_hierarchy",
                "phase3_extracted_columns", "phase3_extracted_sheets", "phase3_archive_members",
            })
            self.assertGreater(rel.confidence, 0)
            self.assertTrue(rel.evidence)
            if rel.extraction_method.startswith("phase3"):
                self.assertIsNotNone(rel.source_file)
                self.assertIsNotNone(rel.object_generation)

    def test_no_duplicate_entities_or_relationships(self):
        self.assertEqual(len(self.state.entities), self.state.statistics.entity_count)
        self.assertEqual(len(self.state.relationships), self.state.statistics.relationship_count)
        self.assertEqual(len(self.state.relationships), len({r.id for r in self.state.relationships.values()}))

    def test_idempotent_rebuild_and_changed_generation(self):
        first = fixture_state()
        second = fixture_state()
        self.assertEqual(first.signature, second.signature)
        self.assertEqual(set(first.entities), set(second.entities))
        self.assertEqual(set(first.relationships), set(second.relationships))
        changed = graph_service.build_graph(
            snapshot([obj("Sales/2026/orders.csv", generation=2)]),
            [record("Sales/2026/orders.csv", "csv", ["order_id", "amount", "company"], generation=2)],
        )
        self.assertNotEqual(first.signature, changed.signature)
        rel = next(r for r in changed.relationships.values() if r.relationship_type == "of_format")
        self.assertEqual(rel.object_generation, 2)

    def test_temporal_timestamps_are_labelled_and_never_invented(self):
        timestamped = [r for r in self.state.relationships.values() if r.event_timestamp]
        static = [r for r in self.state.relationships.values() if r.event_timestamp is None]
        self.assertTrue(timestamped)
        self.assertTrue(all(r.timestamp_kind == S.FILE_TIMESTAMP_KIND for r in timestamped))
        self.assertTrue(all(r.timestamp_kind is None for r in static))
        self.assertTrue(any(r.extraction_method == "gcs_prefix_hierarchy" for r in static))
        self.assertTrue(all(r.extraction_method.startswith(("gcs_", "phase3_")) for r in static))
        self.assertTrue(all(e.timestamp_kind == S.FILE_TIMESTAMP_KIND or e.timestamp_kind is None for e in self.state.entities.values()))
        self.assertEqual(self.state.statistics.temporal_coverage["first"], "2026-10-01")
        self.assertEqual(self.state.statistics.temporal_coverage["last"], "2026-10-10")

    def test_missing_timestamps(self):
        missing = [e for e in self.state.entities.values() if e.name == "notes.txt"]
        self.assertEqual(len(missing), 1)
        self.assertIsNone(missing[0].first_seen)
        self.assertIsNone(missing[0].last_seen)
        no_time = [r for r in self.state.relationships.values() if r.source == "file:notes.txt"]
        self.assertTrue(no_time)
        self.assertTrue(all(r.event_timestamp is None for r in no_time))

    def test_source_references(self):
        field = next(e for e in self.state.entities.values() if e.entity_type == "Field" and e.name == "amount")
        self.assertIn("Sales/2026/orders.csv", field.source_refs)
        self.assertEqual(field.attributes["semantic_types"], ["numerical"])


class GraphAnalyticsTests(unittest.TestCase):
    def setUp(self):
        self.state = fixture_state()

    def test_centrality_and_components(self):
        stats = self.state.statistics
        self.assertGreater(stats.connected_components, 0)
        self.assertGreater(stats.graph_density, 0)
        self.assertIn("degree", stats.centrality)
        self.assertIn("betweenness", stats.centrality)
        self.assertIn("pagerank", stats.centrality)
        for entity in self.state.entities.values():
            self.assertIn("degree_centrality", entity.metrics)
            self.assertIn("pagerank", entity.metrics)
        self.assertEqual(len(stats.top_entities), min(8, len(self.state.entities)))

    def test_timeline(self):
        self.assertGreater(len(self.state.timeline), 0)
        self.assertTrue(all(p.timestamp_kind == S.FILE_TIMESTAMP_KIND for p in self.state.timeline))
        self.assertEqual(self.state.timeline[-1].relationship_count,
                         self.state.statistics.temporal_coverage["timestamped_relationships"])
        self.assertEqual(len(graph_service.get_timeline.__name__), len("get_timeline"))

    def test_timeline_and_date_range_queries(self):
        with mock.patch.object(graph_service, "get_state", return_value=self.state):
            all_points = graph_service.get_timeline()
            filtered = graph_service.get_timeline(date_from="2026-10-05", date_to="2026-10-10")
            self.assertTrue(all(p.date >= "2026-10-05" and p.date <= "2026-10-10" for p in filtered))
            self.assertLess(len(filtered), len(all_points))
            early = graph_service.get_network(date_from="2026-10-01", date_to="2026-10-02")
            self.assertLessEqual(early.total_edges, self.state.statistics.relationship_count)
            self.assertTrue(all(
                r.event_timestamp is None or (r.event_timestamp[:10] >= "2026-10-01" and r.event_timestamp[:10] <= "2026-10-02")
                for r in early.edges
            ))
            self.assertEqual(graph_service._in_range(
                next(r for r in self.state.relationships.values() if r.extraction_method == "gcs_prefix_hierarchy"),
                "2026-01-01", "2026-01-02"), True)

    def test_network_and_entity_pagination(self):
        with mock.patch.object(graph_service, "get_state", return_value=self.state):
            limited = graph_service.get_network(limit_nodes=5, limit_edges=8)
            self.assertLessEqual(len(limited.nodes), 5)
            self.assertLessEqual(len(limited.edges), 8)
            self.assertTrue(limited.truncated)
            self.assertTrue(all(e.source in {n.id for n in limited.nodes} and e.target in {n.id for n in limited.nodes} for e in limited.edges))
            entity = next(iter(self.state.entities))
            ego = graph_service.get_entity_network(entity, depth=1)
            self.assertLessEqual(len(ego.nodes), graph_service.settings.graph_default_node_limit)
            page = graph_service.list_entities(limit=3, offset=3)
            self.assertEqual(len(page.items), 3)
            self.assertGreater(page.total, 3)

    def test_duplicate_candidates_are_suggestions_only(self):
        with mock.patch.object(graph_service, "get_state", return_value=self.state):
            candidates = graph_service.get_duplicate_candidates()
            self.assertTrue(all("no automatic" in c.suggestion.lower() or "manual" in c.suggestion.lower() for c in candidates))
            self.assertTrue(all(c.match_confidence > 0 for c in candidates))

    def test_snapshot_and_communities(self):
        with mock.patch.object(graph_service, "get_state", return_value=self.state):
            snap = graph_service.get_snapshot("2026-10-05")
            self.assertEqual(snap.as_of, "2026-10-05")
            self.assertEqual(snap.timestamp_kind, S.FILE_TIMESTAMP_KIND)
            self.assertTrue(snap.limitation)
            self.assertLessEqual(snap.network.total_edges, self.state.statistics.relationship_count)
            groups, reason = graph_service.get_communities()
            self.assertTrue(groups or reason)

    def test_empty_graph(self):
        empty = graph_service.build_graph(snapshot([]), [])
        self.assertEqual(empty.statistics.entity_count, 0)
        self.assertEqual(empty.statistics.relationship_count, 0)
        self.assertEqual(empty.timeline, [])
        self.assertEqual(empty.duplicates, [])
        self.assertIsNotNone(empty.community_reason)
        with mock.patch.object(graph_service, "get_state", return_value=empty):
            self.assertEqual(graph_service.get_network().nodes, [])
            self.assertEqual(graph_service.get_snapshot().event_count, 0)
            self.assertTrue(graph_service.get_snapshot().limitation)

    def test_large_graph_is_bounded(self):
        objects = [obj(f"bulk/f{i}.csv", generation=i) for i in range(160)]
        state = graph_service.build_graph(snapshot(objects), [])
        self.assertGreaterEqual(state.statistics.entity_count, 160)
        with mock.patch.object(graph_service, "get_state", return_value=state):
            small = graph_service.get_network(limit_nodes=10, limit_edges=20)
            self.assertEqual(len(small.nodes), 10)
            self.assertTrue(small.truncated)
            page = graph_service.list_entities(limit=20, offset=40)
            self.assertEqual(len(page.items), 20)


class GraphAPIIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.client = TestClient(app)
        # bounded real processing sample so Phase 3 extracted data feeds the graph
        cls.client.post("/api/v1/processing/start", json={"limit": 3})

    def test_all_graph_endpoints(self):
        paths = [
            "/api/v1/graph/status", "/api/v1/graph/statistics",
            "/api/v1/graph/entities?limit=5", "/api/v1/graph/network?limit_nodes=10&limit_edges=20",
            "/api/v1/graph/relationships?limit=5", "/api/v1/graph/analytics",
            "/api/v1/graph/timeline", "/api/v1/graph/snapshot?limit_nodes=10",
            "/api/v1/graph/communities", "/api/v1/graph/quality/duplicates",
            "/api/v1/graph/entities/file:notes.txt/relationships",
        ]
        for path in paths:
            self.assertEqual(self.client.get(path).status_code, 200, path)

    def test_status_and_real_data(self):
        status = self.client.get("/api/v1/graph/status").json()
        self.assertTrue(status["built"])
        self.assertGreater(status["entity_count"], 0)
        self.assertEqual(status["timestamp_kind"], S.FILE_TIMESTAMP_KIND)
        self.assertTrue(any("file metadata" in line.lower() for line in status["limitations"]))
        self.assertEqual(status["persistence"], repository.get_repository().persistence)
        stats = self.client.get("/api/v1/graph/statistics").json()
        self.assertEqual(stats["entity_count"], status["entity_count"])
        self.assertIn("File", stats["entity_types"])
        self.assertIn("pagerank", stats["centrality"])
        entities = self.client.get("/api/v1/graph/entities?limit=3").json()
        self.assertLessEqual(len(entities["items"]), 3)
        if entities["items"]:
            entity_id = entities["items"][0]["id"]
            self.assertEqual(self.client.get(f"/api/v1/graph/entities/{entity_id}").status_code, 200)
            self.assertEqual(self.client.get(f"/api/v1/graph/network/{entity_id}").status_code, 200)

    def test_entity_centric_and_snapshot(self):
        network = self.client.get("/api/v1/graph/network?limit_nodes=12&limit_edges=30").json()
        self.assertLessEqual(len(network["nodes"]), 12)
        self.assertTrue(network["truncated"])
        if network["nodes"]:
            entity_id = network["nodes"][0]["id"]
            ego = self.client.get(f"/api/v1/graph/network/{entity_id}?depth=1").json()
            self.assertLessEqual(len(ego["nodes"]), 80)
        snapshot = self.client.get("/api/v1/graph/snapshot?date=2026-12-19&limit_nodes=12").json()
        self.assertEqual(snapshot["as_of"], "2026-12-19")
        self.assertLessEqual(len(snapshot["network"]["nodes"]), 12)

    def test_validation_and_error_codes(self):
        self.assertEqual(self.client.get("/api/v1/graph/entities/does-not-exist").status_code, 404)
        self.assertEqual(self.client.get("/api/v1/graph/timeline?date_from=oops").status_code, 422)
        self.assertEqual(self.client.get("/api/v1/graph/network?limit_nodes=9999").status_code, 422)

    def test_phase2_phase3_regression(self):
        for path in [
            "/api/v1/health", "/api/v1/gcs/status", "/api/v1/gcs/dashboard",
            "/api/v1/gcs/folders", "/api/v1/uploads/status", "/api/v1/uploads/history",
            "/api/v1/processing/status", "/api/v1/processing/analytics",
            "/api/v1/overview", "/api/v1/meta/status",
        ]:
            self.assertEqual(self.client.get(path).status_code, 200, path)
        meta = self.client.get("/api/v1/meta/status").json()
        self.assertGreaterEqual(meta["phase"], 4)


if __name__ == "__main__":
    unittest.main()
