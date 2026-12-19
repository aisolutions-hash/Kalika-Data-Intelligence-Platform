"""Phase 6 — report generation and exports from actual backend data.

No fabricated values: every section is derived from GCS inventory, Phase 3
processing records, Phase 4 graph state, Phase 5 RL runs, or computed metrics,
with the provenance recorded on each section.
"""

from __future__ import annotations

import csv
import io
import json
from datetime import datetime, timezone
from typing import Any

from app.core.config import settings
from app.services import gcs_service, graph_service, processing_service, repository, rl_service

CATEGORIES = ("dashboard", "processing", "graph", "rl")


def _utcnow() -> str:
    return datetime.now(timezone.utc).isoformat()


def _section(title: str, columns: list[str], rows: list[list[Any]], source: str, kind: str = "table") -> dict:
    return {
        "title": title,
        "columns": columns,
        "rows": rows[: settings.report_max_rows],
        "total_rows": len(rows),
        "source": source,
        "kind": kind,
    }


def _in_range(value: str | None, date_from: str | None, date_to: str | None) -> bool:
    if value is None:
        return True
    day = value[:10]
    if date_from and day < date_from:
        return False
    if date_to and day > date_to:
        return False
    return True


def build_report(category: str, date_from: str | None = None, date_to: str | None = None) -> dict:
    if category not in CATEGORIES:
        raise ValueError(f"Unknown report category: {category}")
    snapshot = gcs_service.get_snapshot()
    stats = gcs_service.compute_file_stats(snapshot)
    formats = gcs_service.compute_formats(snapshot.objects)
    processing = processing_service.get_analytics()
    graph = graph_service.get_state()
    evaluation = rl_service.get_evaluation()
    history = repository.get_repository().list_rl_runs()
    uploads = repository.get_repository().list_uploads()

    sections: list[dict] = []
    if category == "dashboard":
        sections.append(_section("Inventory summary", ["Metric", "Value"], [
            ["Total files", stats.total_files],
            ["Total storage (bytes)", stats.total_size_bytes],
            ["Objects", stats.total_objects],
            ["Folder markers", stats.folder_markers],
            ["Distinct formats", stats.distinct_extensions],
            ["Distinct prefixes", stats.distinct_prefixes],
        ], "actual_data:gcs_inventory"))
        sections.append(_section("File formats", ["Format", "Files", "Storage bytes", "Storage %"],
                                [[f.label, f.file_count, f.storage_bytes, f.storage_percentage] for f in formats],
                                "computed_metric:gcs_inventory"))
        sections.append(_section("Upload activity", ["File", "Destination", "Size bytes", "Status", "Uploaded"],
                                [[u.filename, u.destination_folder, u.file_size, u.upload_status, u.uploaded_at]
                                 for u in uploads if _in_range(u.uploaded_at, date_from, date_to)],
                                "actual_data:upload_history"))
        sections.append(_section("Daily upload timeline", ["Date", "Uploads"],
                                [[p.date, p.value] for p in _timeline_points(snapshot)
                                 if _in_range(p.date, date_from, date_to)],
                                "computed_metric:gcs_file_metadata"))
        sections.append(_section("Processing success rate", ["Metric", "Value"], [
            ["Success rate %", processing.processing_success_rate],
            ["Processed files", processing.total_files_processed],
            ["Records extracted", processing.total_records_extracted],
        ], "computed_metric:processing"))
    elif category == "processing":
        sections.append(_section("Processing summary", ["Metric", "Value"], [
            ["Processed files", processing.total_files_processed],
            ["Extracted records", processing.total_records_extracted],
            ["Failed files", processing.failed_files],
            ["Skipped files", processing.skipped_files],
            ["Pending files", processing.pending_files],
            ["Success rate %", processing.processing_success_rate],
        ], "computed_metric:processing"))
        records = [r for r in repository.get_repository().list_processing()
                   if _in_range(r.processing_completed_at, date_from, date_to)]
        durations = [
            float((r.extracted_metadata.get("details") or {}).get("processing_duration_ms") or 0)
            for r in records
            if (r.extracted_metadata.get("details") or {}).get("processing_duration_ms") is not None
        ]
        avg_duration_ms = round(sum(durations) / len(durations), 2) if durations else 0.0
        sections[0]["rows"].append(["Average duration (ms)", avg_duration_ms])
        sections.append(_section("Processing history", ["File", "Format", "Status", "Records", "Duration ms", "Size bytes", "Completed"],
                                [[r.filename, r.file_format, r.processing_status, r.extracted_records,
                                  (r.extracted_metadata.get("details") or {}).get("processing_duration_ms"),
                                  r.file_size, r.processing_completed_at]
                                 for r in records], "actual_data:file_processing"))
        sections.append(_section("Format-wise processing", ["Format", "Files", "Storage %"],
                                [[f.extension.upper(), f.file_count, f.storage_percentage] for f in processing.format_distribution],
                                "computed_metric:processing"))
        sections.append(_section("Data quality indicators", ["Indicator", "Value"],
                                [[k, v] for k, v in processing.data_quality.items()],
                                "computed_metric:processing"))
    elif category == "graph":
        gs = graph.statistics
        sections.append(_section("Graph summary", ["Metric", "Value"], [
            ["Total entities", gs.entity_count],
            ["Total relationships", gs.relationship_count],
            ["Connected components", gs.connected_components],
            ["Graph density", gs.graph_density],
            ["Average degree", gs.average_degree],
        ], "computed_metric:graph"))
        sections.append(_section("Entity distribution", ["Type", "Count"],
                                [[k, v] for k, v in gs.entity_types.items()], "computed_metric:graph"))
        sections.append(_section("Relationship distribution", ["Type", "Count"],
                                [[k, v] for k, v in gs.relationship_types.items()], "computed_metric:graph"))
        sections.append(_section("Centrality (PageRank)", ["Entity", "Value"],
                                [[c["name"], c["value"]] for c in gs.centrality.get("pagerank", [])],
                                "computed_metric:graph"))
        sections.append(_section("Communities", ["Community", "Size", "Dominant type"],
                                [[c.id + 1, c.size, c.dominant_type] for c in graph.communities],
                                "computed_metric:graph"))
        sections.append(_section("Temporal coverage", ["Metric", "Value"],
                                [[k, v] for k, v in gs.temporal_coverage.items()], "actual_data:gcs_file_metadata"))
    else:  # rl
        sections.append(_section("RL performance", ["Metric", "Value"], [
            ["Algorithm", evaluation.algorithm],
            ["Model version", evaluation.model_version],
            ["Training runs", len(history)],
            ["Episodes", evaluation.episodes],
            ["Mean reward", evaluation.average_reward],
            ["Best reward", evaluation.best_reward],
            ["Deterministic", evaluation.evaluation.get("deterministic")],
        ], "simulated_rl:evaluation"))
        sections.append(_section("Training history", ["Version", "Status", "Timesteps", "Seed", "Mean reward", "Started"],
                                [[r.model_version, r.status, r.timesteps, r.seed, r.average_reward, r.started_at]
                                 for r in history if _in_range(r.started_at, date_from, date_to)],
                                "simulated_rl:training_runs"))
        sections.append(_section("Action distribution", ["Action", "Count"],
                                [[k, v] for k, v in evaluation.action_distribution.items()],
                                "simulated_rl:evaluation"))
        sections.append(_section("Evaluation metrics", ["Metric", "Value"],
                                [[k, v] for k, v in evaluation.evaluation.items()],
                                "simulated_rl:evaluation"))

    return {
        "category": category,
        "generated_at": _utcnow(),
        "filters": {"date_from": date_from, "date_to": date_to},
        "sections": sections,
        "metadata": {
            "bucket": settings.gcs_bucket,
            "persistence": repository.get_repository().persistence,
            "advisory_only": True,
            "sources": sorted({s["source"] for s in sections}),
        },
        "limitations": [
            "RL results are simulated decision-environment evaluations, not business outcomes.",
            "Graph timestamps are GCS file metadata timestamps.",
            "Only real derived metrics and actual source data are reported.",
        ],
    }


def _timeline_points(snapshot) -> list:
    objects = snapshot.objects
    counts: dict[str, int] = {}
    for obj in objects:
        stamp = obj.created or obj.last_modified
        if stamp:
            counts[stamp[:10]] = counts.get(stamp[:10], 0) + 1
    from app.models.schemas import TimePoint
    return [TimePoint(date=day, value=counts[day]) for day in sorted(counts)]


def export_report(report: dict, fmt: str) -> tuple[bytes, str, str]:
    fmt = fmt.lower()
    name = f"kalika_{report['category']}_report"
    if fmt == "json":
        return json.dumps(report, indent=2, default=str).encode(), "application/json", f"{name}.json"
    if fmt == "csv":
        buffer = io.StringIO()
        writer = csv.writer(buffer)
        for section in report["sections"]:
            writer.writerow([section["title"]])
            writer.writerow(section["columns"])
            writer.writerows(section["rows"])
            writer.writerow([])
        return buffer.getvalue().encode("utf-8-sig"), "text/csv", f"{name}.csv"
    if fmt == "xlsx":
        import openpyxl

        workbook = openpyxl.Workbook()
        workbook.remove(workbook.active)
        for index, section in enumerate(report["sections"]):
            sheet = workbook.create_sheet(f"{index + 1}_{section['title'][:24].replace('/', '-')}")
            sheet.append(section["columns"])
            for row in section["rows"]:
                sheet.append([str(value) if isinstance(value, (dict, list)) else value for value in row])
        output = io.BytesIO()
        workbook.save(output)
        return output.getvalue(), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", f"{name}.xlsx"
    if fmt == "pdf":
        from reportlab.lib import colors
        from reportlab.lib.pagesizes import A4
        from reportlab.lib.styles import getSampleStyleSheet
        from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

        output = io.BytesIO()
        doc = SimpleDocTemplate(output, pagesize=A4, title=f"Kalika {report['category']} report")
        styles = getSampleStyleSheet()
        story: list[Any] = [Paragraph(f"Kalika AI — {report['category'].title()} Report", styles["Title"]),
                            Paragraph(f"Generated: {report['generated_at']} | Bucket: {report['metadata']['bucket']}", styles["Normal"]),
                            Spacer(1, 12)]
        for section in report["sections"]:
            story.append(Paragraph(section["title"], styles["Heading2"]))
            body_rows = section["rows"][:40]
            if not body_rows:
                body_rows = [["No records"] + [""] * max(0, len(section["columns"]) - 1)]
            rows = [section["columns"]] + [[str(cell) for cell in row[:40]] for row in body_rows]
            table = Table(rows, repeatRows=1, hAlign="LEFT")
            table.setStyle(TableStyle([
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#111A2E")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTSIZE", (0, 0), (-1, -1), 7),
                ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#E9EDF4")),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
            ]))
            story.extend([table, Spacer(1, 10)])
        story.append(Paragraph("Sources: " + ", ".join(report["metadata"]["sources"]), styles["Normal"]))
        doc.build(story)
        return output.getvalue(), "application/pdf", f"{name}.pdf"
    raise ValueError(f"Unsupported export format: {fmt}")
