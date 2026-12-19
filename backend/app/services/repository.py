"""Processing/upload history repository interface.

PostgreSQL is the intended store (models in `app/models/db_models.py`) and is
activated ONLY via DATABASE_URL. When PostgreSQL is not configured, an explicitly
labelled `InMemoryRepository` keeps *real runtime results* for this process —
it is NOT persistence and is reported as `ephemeral` in API responses.
"""

from __future__ import annotations

import logging
import threading
import uuid
from datetime import datetime, timezone
from typing import Protocol

from app.core.config import settings
from app.models import schemas as S

logger = logging.getLogger("kalika.repository")


class ProcessingRepository(Protocol):
    persistence: str

    def upsert_processing(self, record: S.FileProcessing) -> None: ...
    def get_processing(self, path: str, generation: int | None) -> S.FileProcessing | None: ...
    def get_processing_by_id(self, record_id: str) -> S.FileProcessing | None: ...
    def list_processing(self, status: str | None = None) -> list[S.FileProcessing]: ...
    def record_upload(self, item: S.UploadHistoryItem) -> None: ...
    def list_uploads(self) -> list[S.UploadHistoryItem]: ...
    def record_rl_run(self, run: S.RLTrainingRun) -> None: ...
    def list_rl_runs(self) -> list[S.RLTrainingRun]: ...
    def record_rl_action(self, action: S.RLActionRecord) -> None: ...
    def list_rl_actions(self) -> list[S.RLActionRecord]: ...
    def record_rl_feedback(self, feedback: S.RLFeedback) -> None: ...
    def list_rl_feedback(self) -> list[S.RLFeedback]: ...
    def get_user_by_email(self, email: str) -> dict | None: ...
    def get_user_by_id(self, user_id: str) -> dict | None: ...
    def list_users(self) -> list[dict]: ...
    def create_user(self, user: dict) -> dict: ...
    def update_user(self, user_id: str, changes: dict) -> dict | None: ...
    def store_refresh_token(self, jti: str, user_id: str, token_hash: str, expires_at: datetime) -> None: ...
    def is_refresh_token_revoked(self, jti: str) -> bool: ...
    def revoke_refresh_token(self, jti: str) -> None: ...
    def record_graph_generation(
        self,
        generation: dict,
        entities: list[S.GraphEntity],
        relationships: list[S.GraphRelationship],
    ) -> None: ...
    def list_graph_generations(self) -> list[dict]: ...
    def clear(self) -> None: ...


class InMemoryRepository:
    """Ephemeral runtime state — real results, no persistence across restarts."""

    persistence = "ephemeral"

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._records: dict[str, S.FileProcessing] = {}
        self._uploads: list[S.UploadHistoryItem] = []
        self._rl_runs: dict[str, S.RLTrainingRun] = {}
        self._rl_actions: list[S.RLActionRecord] = []
        self._rl_feedback: list[S.RLFeedback] = []
        self._users: dict[str, dict] = {}
        self._refresh_tokens: dict[str, dict] = {}
        self._graph_generations: list[dict] = []

    def upsert_processing(self, record: S.FileProcessing) -> None:
        with self._lock:
            self._records[record.id] = record

    def get_processing(self, path: str, generation: int | None) -> S.FileProcessing | None:
        with self._lock:
            return next(
                (
                    record
                    for record in self._records.values()
                    if record.gcs_object_path == path and record.object_generation == generation
                ),
                None,
            )

    def get_processing_by_id(self, record_id: str) -> S.FileProcessing | None:
        with self._lock:
            return self._records.get(record_id)

    def list_processing(self, status: str | None = None) -> list[S.FileProcessing]:
        with self._lock:
            records = list(self._records.values())
        if status:
            records = [record for record in records if record.processing_status == status]
        return sorted(records, key=lambda record: record.processing_completed_at or "", reverse=True)

    def record_upload(self, item: S.UploadHistoryItem) -> None:
        with self._lock:
            self._uploads.append(item)

    def list_uploads(self) -> list[S.UploadHistoryItem]:
        with self._lock:
            return list(reversed(self._uploads))

    def record_rl_run(self, run: S.RLTrainingRun) -> None:
        with self._lock:
            self._rl_runs[run.id] = run

    def list_rl_runs(self) -> list[S.RLTrainingRun]:
        with self._lock:
            return sorted(self._rl_runs.values(), key=lambda run: run.started_at, reverse=True)

    def record_rl_action(self, action: S.RLActionRecord) -> None:
        with self._lock:
            self._rl_actions.append(action)

    def list_rl_actions(self) -> list[S.RLActionRecord]:
        with self._lock:
            return list(reversed(self._rl_actions))

    def record_rl_feedback(self, feedback: S.RLFeedback) -> None:
        with self._lock:
            self._rl_feedback.append(feedback)

    def list_rl_feedback(self) -> list[S.RLFeedback]:
        with self._lock:
            return list(reversed(self._rl_feedback))

    def get_user_by_email(self, email: str) -> dict | None:
        with self._lock:
            return next((dict(u) for u in self._users.values() if u["email"] == email.lower()), None)

    def get_user_by_id(self, user_id: str) -> dict | None:
        with self._lock:
            user = self._users.get(user_id)
            return dict(user) if user else None

    def list_users(self) -> list[dict]:
        with self._lock:
            return [dict(u) for u in self._users.values()]

    def create_user(self, user: dict) -> dict:
        stored = dict(user)
        stored.setdefault("id", uuid.uuid4().hex)
        stored.setdefault("created_at", datetime.now(timezone.utc).isoformat())
        stored["email"] = stored["email"].lower()
        with self._lock:
            self._users[stored["id"]] = stored
        return dict(stored)

    def update_user(self, user_id: str, changes: dict) -> dict | None:
        with self._lock:
            user = self._users.get(user_id)
            if user is None:
                return None
            user.update(changes)
            return dict(user)

    def store_refresh_token(self, jti: str, user_id: str, token_hash: str, expires_at: datetime) -> None:
        with self._lock:
            self._refresh_tokens[jti] = {
                "id": jti,
                "user_id": user_id,
                "token_hash": token_hash,
                "expires_at": expires_at,
                "revoked": False,
            }

    def is_refresh_token_revoked(self, jti: str) -> bool:
        with self._lock:
            entry = self._refresh_tokens.get(jti)
            return bool(entry and entry.get("revoked"))

    def revoke_refresh_token(self, jti: str) -> None:
        with self._lock:
            if jti in self._refresh_tokens:
                self._refresh_tokens[jti]["revoked"] = True
            else:
                self._refresh_tokens[jti] = {"id": jti, "revoked": True}

    def record_graph_generation(
        self,
        generation: dict,
        entities: list[S.GraphEntity],
        relationships: list[S.GraphRelationship],
    ) -> None:
        with self._lock:
            if any(g.get("signature") == generation.get("signature") for g in self._graph_generations):
                return
            self._graph_generations.insert(0, dict(generation))
            self._graph_generations = self._graph_generations[:50]

    def list_graph_generations(self) -> list[dict]:
        with self._lock:
            return [dict(g) for g in self._graph_generations]

    def clear(self) -> None:
        with self._lock:
            self._records.clear()
            self._uploads.clear()
            self._rl_runs.clear()
            self._rl_actions.clear()
            self._rl_feedback.clear()
            self._users.clear()
            self._refresh_tokens.clear()
            self._graph_generations.clear()


class PostgresRepository:
    """SQLAlchemy-backed persistence, used only when DATABASE_URL is set."""

    persistence = "postgresql"

    def __init__(self, session_factory) -> None:
        self._session_factory = session_factory

    @staticmethod
    def _to_model(record: S.FileProcessing):
        import json as _json
        from datetime import datetime as _datetime

        from app.models.db_models import FileProcessingRow

        def parse(value: str | None):
            return _datetime.fromisoformat(value) if value else None

        return FileProcessingRow(
            id=record.id,
            gcs_object_path=record.gcs_object_path,
            object_generation=record.object_generation,
            filename=record.filename,
            file_format=record.file_format,
            file_size=record.file_size,
            last_modified=record.last_modified,
            processing_status=record.processing_status,
            extracted_records=record.extracted_records,
            extracted_metadata=_json.dumps(record.extracted_metadata),
            processing_started_at=parse(record.processing_started_at),
            processing_completed_at=parse(record.processing_completed_at),
            error_message=record.error_message,
        )

    @staticmethod
    def _from_model(row) -> S.FileProcessing:
        import json as _json

        return S.FileProcessing(
            id=row.id,
            gcs_object_path=row.gcs_object_path,
            object_generation=row.object_generation,
            filename=row.filename,
            file_format=row.file_format,
            file_size=row.file_size or 0,
            last_modified=row.last_modified,
            processing_status=row.processing_status,
            extracted_records=row.extracted_records or 0,
            extracted_metadata=_json.loads(row.extracted_metadata or "{}"),
            processing_started_at=row.processing_started_at.isoformat() if row.processing_started_at else None,
            processing_completed_at=row.processing_completed_at.isoformat() if row.processing_completed_at else None,
            error_message=row.error_message,
        )

    def upsert_processing(self, record: S.FileProcessing) -> None:
        from sqlalchemy import select

        with self._session_factory() as session:
            existing = session.execute(
                select(self._model()).where(self._model().id == record.id)
            ).scalar_one_or_none()
            values = self._to_model(record)
            if existing:
                for key, value in vars(values).items():
                    if not key.startswith("_") and key != "id":
                        setattr(existing, key, value)
            else:
                session.add(values)
            session.commit()

    @staticmethod
    def _model():
        from app.models.db_models import FileProcessingRow

        return FileProcessingRow

    def get_processing(self, path: str, generation: int | None) -> S.FileProcessing | None:
        from sqlalchemy import select

        model = self._model()
        with self._session_factory() as session:
            row = session.execute(
                select(model).where(
                    model.gcs_object_path == path, model.object_generation == generation
                )
            ).scalar_one_or_none()
            return self._from_model(row) if row else None

    def get_processing_by_id(self, record_id: str) -> S.FileProcessing | None:
        with self._session_factory() as session:
            row = session.get(self._model(), record_id)
            return self._from_model(row) if row else None

    def list_processing(self, status: str | None = None) -> list[S.FileProcessing]:
        from sqlalchemy import select

        model = self._model()
        with self._session_factory() as session:
            query = select(model)
            if status:
                query = query.where(model.processing_status == status)
            rows = session.execute(query).scalars().all()
            return [self._from_model(row) for row in rows]

    def record_upload(self, item: S.UploadHistoryItem) -> None:
        from datetime import datetime as _datetime

        from app.models.db_models import UploadHistoryRow

        with self._session_factory() as session:
            session.add(
                UploadHistoryRow(
                    id=item.id,
                    bucket_name=item.bucket_name,
                    destination_folder=item.destination_folder,
                    filename=item.filename,
                    file_size=item.file_size,
                    upload_status=item.upload_status,
                    uploaded_at=_datetime.fromisoformat(item.uploaded_at),
                    error_message=item.error_message,
                )
            )
            session.commit()

    def list_uploads(self) -> list[S.UploadHistoryItem]:
        from sqlalchemy import select

        from app.models.db_models import UploadHistoryRow

        with self._session_factory() as session:
            rows = session.execute(
                select(UploadHistoryRow).order_by(UploadHistoryRow.uploaded_at.desc())
            ).scalars().all()
            return [
                S.UploadHistoryItem(
                    id=row.id,
                    bucket_name=row.bucket_name,
                    destination_folder=row.destination_folder,
                    filename=row.filename,
                    file_size=row.file_size or 0,
                    upload_status=row.upload_status,
                    uploaded_at=row.uploaded_at.isoformat() if row.uploaded_at else datetime.now(timezone.utc).isoformat(),
                    error_message=row.error_message,
                )
                for row in rows
            ]

    def _rl_to_model(self, run: S.RLTrainingRun):
        import json as _json
        from datetime import datetime as _datetime

        from app.models.db_models import RLTrainingRunRow

        def parse(value: str | None):
            return _datetime.fromisoformat(value) if value else None

        return RLTrainingRunRow(
            id=run.id,
            model_version=run.model_version,
            algorithm=run.algorithm,
            config=_json.dumps(run.config),
            status=run.status,
            started_at=parse(run.started_at),
            completed_at=parse(run.completed_at),
            timesteps=run.timesteps,
            episodes=run.episodes,
            average_reward=run.average_reward,
            best_reward=run.best_reward,
            episode_rewards=_json.dumps(run.episode_rewards),
            action_distribution=_json.dumps(run.action_distribution),
            evaluation=_json.dumps(run.evaluation),
            checkpoint_path=run.checkpoint_path,
            error_message=run.error_message,
            seed=run.seed,
        )

    @staticmethod
    def _rl_from_model(row) -> S.RLTrainingRun:
        import json as _json

        return S.RLTrainingRun(
            id=row.id,
            model_version=row.model_version,
            algorithm=row.algorithm,
            config=_json.loads(row.config or "{}"),
            status=row.status,
            started_at=row.started_at.isoformat() if row.started_at else datetime.now(timezone.utc).isoformat(),
            completed_at=row.completed_at.isoformat() if row.completed_at else None,
            timesteps=row.timesteps or 0,
            episodes=row.episodes or 0,
            average_reward=row.average_reward or 0,
            best_reward=row.best_reward or 0,
            episode_rewards=_json.loads(row.episode_rewards or "[]"),
            action_distribution=_json.loads(row.action_distribution or "{}"),
            evaluation=_json.loads(row.evaluation or "{}"),
            checkpoint_path=row.checkpoint_path,
            error_message=row.error_message,
            seed=row.seed or 42,
        )

    def record_rl_run(self, run: S.RLTrainingRun) -> None:
        from sqlalchemy import select

        from app.models.db_models import RLTrainingRunRow

        with self._session_factory() as session:
            existing = session.execute(
                select(RLTrainingRunRow).where(RLTrainingRunRow.id == run.id)
            ).scalar_one_or_none()
            values = self._rl_to_model(run)
            if existing:
                for key, value in vars(values).items():
                    if not key.startswith("_") and key != "id":
                        setattr(existing, key, value)
            else:
                session.add(values)
            session.commit()

    def list_rl_runs(self) -> list[S.RLTrainingRun]:
        from sqlalchemy import select

        from app.models.db_models import RLTrainingRunRow

        with self._session_factory() as session:
            rows = session.execute(
                select(RLTrainingRunRow).order_by(RLTrainingRunRow.started_at.desc())
            ).scalars().all()
            return [self._rl_from_model(row) for row in rows]

    def record_rl_action(self, action: S.RLActionRecord) -> None:
        from datetime import datetime as _datetime

        from app.models.db_models import RLActionRow

        with self._session_factory() as session:
            session.add(
                RLActionRow(
                    id=action.id,
                    run_id=action.run_id,
                    action=action.action,
                    reward=action.reward,
                    source=action.source,
                    episode=action.episode,
                    timestamp=_datetime.fromisoformat(action.timestamp),
                )
            )
            session.commit()

    def list_rl_actions(self) -> list[S.RLActionRecord]:
        from sqlalchemy import select

        from app.models.db_models import RLActionRow

        with self._session_factory() as session:
            rows = session.execute(
                select(RLActionRow).order_by(RLActionRow.timestamp.desc())
            ).scalars().all()
            return [
                S.RLActionRecord(
                    id=row.id,
                    run_id=row.run_id,
                    action=row.action,
                    reward=row.reward or 0.0,
                    source=row.source,
                    episode=row.episode or 0,
                    timestamp=row.timestamp.isoformat() if row.timestamp else datetime.now(timezone.utc).isoformat(),
                    advisory=True,
                )
                for row in rows
            ]

    def record_rl_feedback(self, feedback: S.RLFeedback) -> None:
        from datetime import datetime as _datetime

        from app.models.db_models import RLFeedbackRow

        with self._session_factory() as session:
            session.add(
                RLFeedbackRow(
                    id=feedback.id,
                    recommendation_id=feedback.recommendation_id,
                    rating=feedback.rating,
                    note=feedback.note,
                    created_at=_datetime.fromisoformat(feedback.created_at),
                )
            )
            session.commit()

    def list_rl_feedback(self) -> list[S.RLFeedback]:
        from sqlalchemy import select

        from app.models.db_models import RLFeedbackRow

        with self._session_factory() as session:
            rows = session.execute(
                select(RLFeedbackRow).order_by(RLFeedbackRow.created_at.desc())
            ).scalars().all()
            return [
                S.RLFeedback(
                    id=row.id,
                    recommendation_id=row.recommendation_id,
                    rating=row.rating,
                    note=row.note,
                    created_at=row.created_at.isoformat() if row.created_at else datetime.now(timezone.utc).isoformat(),
                )
                for row in rows
            ]

    @staticmethod
    def _user_from_row(row) -> dict:
        return {
            "id": row.id,
            "email": row.email,
            "full_name": row.full_name,
            "password_hash": row.password_hash,
            "role": row.role,
            "is_active": bool(row.is_active),
            "created_at": row.created_at.isoformat() if row.created_at else None,
            "last_login_at": row.last_login_at.isoformat() if row.last_login_at else None,
        }

    def get_user_by_email(self, email: str) -> dict | None:
        from sqlalchemy import select

        from app.models.db_models import UserRow

        with self._session_factory() as session:
            row = session.execute(select(UserRow).where(UserRow.email == email.lower())).scalar_one_or_none()
            return self._user_from_row(row) if row else None

    def get_user_by_id(self, user_id: str) -> dict | None:
        from app.models.db_models import UserRow

        with self._session_factory() as session:
            row = session.get(UserRow, user_id)
            return self._user_from_row(row) if row else None

    def list_users(self) -> list[dict]:
        from sqlalchemy import select

        from app.models.db_models import UserRow

        with self._session_factory() as session:
            return [self._user_from_row(row) for row in session.execute(select(UserRow)).scalars().all()]

    def create_user(self, user: dict) -> dict:
        import uuid as _uuid

        from app.models.db_models import UserRow

        with self._session_factory() as session:
            row = UserRow(
                id=user.get("id") or _uuid.uuid4().hex,
                email=user["email"].lower(),
                full_name=user.get("full_name"),
                password_hash=user["password_hash"],
                role=user.get("role", "viewer"),
                is_active=user.get("is_active", True),
            )
            session.add(row)
            session.commit()
            session.refresh(row)
            return self._user_from_row(row)

    def update_user(self, user_id: str, changes: dict) -> dict | None:
        from datetime import datetime as _datetime

        from app.models.db_models import UserRow

        with self._session_factory() as session:
            row = session.get(UserRow, user_id)
            if row is None:
                return None
            for key, value in changes.items():
                if key in ("full_name", "password_hash", "role", "is_active"):
                    setattr(row, key, value)
                elif key == "last_login_at" and value is not None:
                    setattr(row, key, _datetime.fromisoformat(value) if isinstance(value, str) else value)
            session.commit()
            session.refresh(row)
            return self._user_from_row(row)

    def store_refresh_token(self, jti: str, user_id: str, token_hash: str, expires_at: datetime) -> None:
        from app.models.db_models import RefreshTokenRow

        with self._session_factory() as session:
            session.add(
                RefreshTokenRow(
                    id=jti,
                    user_id=user_id,
                    token_hash=token_hash,
                    expires_at=expires_at,
                    revoked=False,
                )
            )
            session.commit()

    def is_refresh_token_revoked(self, jti: str) -> bool:
        from app.models.db_models import RefreshTokenRow

        with self._session_factory() as session:
            row = session.get(RefreshTokenRow, jti)
            return bool(row and row.revoked)

    def revoke_refresh_token(self, jti: str) -> None:
        from app.models.db_models import RefreshTokenRow

        with self._session_factory() as session:
            row = session.get(RefreshTokenRow, jti)
            if row:
                row.revoked = True
                session.commit()

    def record_graph_generation(
        self,
        generation: dict,
        entities: list[S.GraphEntity],
        relationships: list[S.GraphRelationship],
    ) -> None:
        import json as _json

        from sqlalchemy import select

        from app.models.db_models import GraphEntityRow, GraphGenerationRow, GraphRelationshipRow

        with self._session_factory() as session:
            existing = session.execute(
                select(GraphGenerationRow).where(GraphGenerationRow.signature == generation["signature"])
            ).scalar_one_or_none()
            if existing is not None:
                return
            gen_id = generation["id"]
            session.add(
                GraphGenerationRow(
                    id=gen_id,
                    signature=generation["signature"],
                    entity_count=generation.get("entity_count", 0),
                    relationship_count=generation.get("relationship_count", 0),
                    component_count=generation.get("component_count", 0),
                    source_files=generation.get("source_files", 0),
                )
            )
            for ent in entities[: settings.graph_max_entities]:
                session.add(
                    GraphEntityRow(
                        id=f"{gen_id[:16]}:{ent.id[:70]}",
                        generation_id=gen_id,
                        entity_id=ent.id[:512],
                        entity_type=ent.entity_type[:40],
                        name=ent.name[:512],
                        attributes=_json.dumps(ent.attributes),
                        metrics=_json.dumps(ent.metrics),
                        source_refs=_json.dumps(ent.source_refs),
                        first_seen=ent.first_seen,
                        last_seen=ent.last_seen,
                    )
                )
            for rel in relationships[: settings.graph_max_relationships]:
                session.add(
                    GraphRelationshipRow(
                        id=f"{gen_id[:16]}:{rel.id[:70]}",
                        generation_id=gen_id,
                        relationship_id=rel.id[:64],
                        source=rel.source[:512],
                        target=rel.target[:512],
                        relationship_type=rel.relationship_type[:40],
                        confidence=rel.confidence,
                        source_file=rel.source_file[:1024] if rel.source_file else None,
                        extraction_method=rel.extraction_method[:64] if rel.extraction_method else None,
                        event_timestamp=rel.event_timestamp,
                    )
                )
            session.commit()

    def list_graph_generations(self) -> list[dict]:
        from sqlalchemy import select

        from app.models.db_models import GraphGenerationRow

        with self._session_factory() as session:
            rows = session.execute(
                select(GraphGenerationRow).order_by(GraphGenerationRow.generated_at.desc()).limit(50)
            ).scalars().all()
            return [
                {
                    "id": row.id,
                    "signature": row.signature,
                    "entity_count": row.entity_count,
                    "relationship_count": row.relationship_count,
                    "component_count": row.component_count,
                    "source_files": row.source_files,
                    "generated_at": row.generated_at.isoformat() if row.generated_at else None,
                }
                for row in rows
            ]

    def clear(self) -> None:
        raise RuntimeError("Clearing PostgreSQL records is not supported.")


_REPOSITORY: ProcessingRepository | None = None
_REPOSITORY_LOCK = threading.Lock()
_INIT_ERROR: str | None = None


def _postgres_repository() -> PostgresRepository:
    from app.db.database import get_engine, get_session_factory, initialization_error
    from app.models.db_models import create_schema

    engine = get_engine()
    if engine is None:
        raise RuntimeError(initialization_error() or "PostgreSQL engine unavailable.")
    create_schema(engine)
    return PostgresRepository(get_session_factory())


def reset_repository() -> None:
    global _REPOSITORY, _INIT_ERROR
    with _REPOSITORY_LOCK:
        _REPOSITORY = None
        _INIT_ERROR = None


def get_repository() -> ProcessingRepository:
    global _REPOSITORY, _INIT_ERROR
    with _REPOSITORY_LOCK:
        if _REPOSITORY is not None:
            return _REPOSITORY
        if settings.database_url:
            try:
                _REPOSITORY = _postgres_repository()
                logger.info("PostgreSQL persistence enabled")
                return _REPOSITORY
            except Exception as exc:  # noqa: BLE001
                _INIT_ERROR = f"{type(exc).__name__}: {str(exc)[:160]}"
                logger.warning("PostgreSQL unavailable (%s); using ephemeral runtime store", type(exc).__name__)
        _REPOSITORY = InMemoryRepository()
        return _REPOSITORY


def persistence_error() -> str | None:
    return _INIT_ERROR


def new_id() -> str:
    return uuid.uuid4().hex