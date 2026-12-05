from __future__ import annotations

import json
from pathlib import Path

from fastapi.testclient import TestClient

from app.core.config import Settings
from app.core.database import Database
from app.main import create_app


class PassiveRunner:
    can_accept = True

    async def start(self) -> None:
        pass

    async def stop(self) -> None:
        pass

    async def enqueue(self, job_id: str) -> None:
        pass


def build_settings(tmp_path: Path, **overrides: object) -> Settings:
    values = {
        "data_dir": tmp_path / "data",
        "storage_dir": tmp_path / "jobs",
        "processing_enabled": False,
        "cleanup_enabled": False,
    }
    values.update(overrides)
    return Settings(**values)


def create_database_job(
    database: Database,
    storage_dir: Path,
    job_id: str,
    *,
    created_at: str,
) -> None:
    job_dir = storage_dir / job_id
    job_dir.mkdir(parents=True)
    video_path = job_dir / "input.mp4"
    video_path.write_bytes(b"video")
    database.create_job(
        job_id=job_id,
        original_video_name="song.mp4",
        video_size_bytes=5,
        video_sha256="sha",
        video_path=video_path,
        lyrics_source="text",
        lyrics_path=None,
    )
    with database.connect() as connection:
        connection.execute(
            "UPDATE jobs SET created_at = ? WHERE id = ?",
            (created_at, job_id),
        )


def fake_mp4(payload: bytes = b"video-data") -> bytes:
    return b"\x00\x00\x00\x18ftypisom\x00\x00\x02\x00isom" + payload


def test_job_queue_ahead_lists_processing_then_waiting_tasks(tmp_path: Path) -> None:
    settings = build_settings(tmp_path)
    with TestClient(create_app(settings, runner=PassiveRunner())) as client:
        database = client.app.state.database
        completed_id = "00000000-0000-0000-0000-000000000100"
        waiting_id = "00000000-0000-0000-0000-000000000101"
        processing_id = "00000000-0000-0000-0000-000000000102"
        later_id = "00000000-0000-0000-0000-000000000103"
        user_id = "00000000-0000-0000-0000-000000000104"
        create_database_job(
            database,
            settings.storage_dir,
            completed_id,
            created_at="2025-12-31T00:00:00+00:00",
        )
        database.update_job_state(
            completed_id,
            status="COMPLETED",
            stage="VIDEO_RENDERING_COMPLETE",
            progress=100,
        )
        create_database_job(
            database,
            settings.storage_dir,
            waiting_id,
            created_at="2026-01-01T00:00:01+00:00",
        )
        create_database_job(
            database,
            settings.storage_dir,
            processing_id,
            created_at="2026-01-01T00:00:02+00:00",
        )
        database.update_job_state(
            processing_id,
            status="PROCESSING",
            stage="ALIGNING",
            progress=64,
        )
        create_database_job(
            database,
            settings.storage_dir,
            later_id,
            created_at="2026-01-01T00:00:06+00:00",
        )
        create_database_job(
            database,
            settings.storage_dir,
            user_id,
            created_at="2026-01-01T00:00:05+00:00",
        )

        response = client.get(f"/api/v1/jobs/{user_id}")

    assert response.status_code == 200
    entries = response.json()["queue_ahead"]
    assert entries == [
        {
            "position": 1,
            "status": "PROCESSING",
            "stage": "ALIGNING",
            "progress": 64,
        },
        {
            "position": 2,
            "status": "UPLOADED",
            "stage": "UPLOAD_COMPLETE",
            "progress": 0,
        },
    ]
    for entry in entries:
        assert set(entry) == {"position", "status", "stage", "progress"}


def test_upload_ticket_queue_ahead_reports_active_upload_progress(
    tmp_path: Path,
) -> None:
    settings = build_settings(
        tmp_path,
        max_upload_slots=1,
        max_active_jobs_per_client=10,
    )
    content = fake_mp4(b"0123456789ab")
    chunk_size = len(content) // 2

    with TestClient(create_app(settings, runner=PassiveRunner())) as client:
        first = client.post(
            "/api/v1/upload-tickets",
            json={"video_name": "first.mp4", "video_size_bytes": len(content)},
        ).json()
        second = client.post(
            "/api/v1/upload-tickets",
            json={"video_name": "song-b.mp4", "video_size_bytes": len(content)},
        ).json()
        assert first["status"] == "READY"
        assert second["status"] == "WAITING"

        waiting = client.get(f"/api/v1/upload-tickets/{second['id']}").json()
        self_view = client.get(f"/api/v1/upload-tickets/{first['id']}").json()

        started = client.post(
            f"/api/v1/upload-tickets/{first['id']}/chunks/start",
            json={
                "video_name": first["video_name"],
                "video_size_bytes": len(content),
                "chunk_size_bytes": chunk_size,
                "total_chunks": 2,
            },
        )
        uploaded = client.post(
            f"/api/v1/upload-tickets/{first['id']}/chunks/part/0",
            files={
                "chunk": (
                    "chunk-0.part",
                    content[:chunk_size],
                    "application/octet-stream",
                )
            },
        )
        uploading = client.get(f"/api/v1/upload-tickets/{second['id']}").json()

    assert waiting["queue_ahead"] == [
        {"position": 1, "status": "READY", "stage": None, "progress": 0}
    ]
    assert self_view["queue_ahead"] == []
    assert started.status_code == 200
    assert uploaded.status_code == 200
    entries = uploading["queue_ahead"]
    assert entries == [
        {"position": 1, "status": "UPLOADING", "stage": None, "progress": 50}
    ]
    entry = entries[0]
    assert set(entry) == {"position", "status", "stage", "progress"}
    serialized = json.dumps(entry)
    assert first["id"] not in serialized
    assert "first.mp4" not in serialized
    assert second["video_name"] not in serialized


def test_queue_ahead_is_empty_when_the_task_is_not_queued(tmp_path: Path) -> None:
    settings = build_settings(tmp_path)
    with TestClient(create_app(settings, runner=PassiveRunner())) as client:
        database = client.app.state.database
        create_database_job(
            database,
            settings.storage_dir,
            "00000000-0000-0000-0000-000000000201",
            created_at="2026-01-01T00:00:00+00:00",
        )
        database.update_job_state(
            "00000000-0000-0000-0000-000000000201",
            status="PROCESSING",
            stage="ALIGNING",
            progress=30,
        )

        processing = client.get(
            "/api/v1/jobs/00000000-0000-0000-0000-000000000201"
        )
        ticket = client.post(
            "/api/v1/upload-tickets",
            json={"video_name": "song.mp4", "video_size_bytes": 32},
        )
        ready_ticket = client.get(
            f"/api/v1/upload-tickets/{ticket.json()['id']}"
        )

    assert processing.status_code == 200
    assert processing.json()["status"] == "PROCESSING"
    assert processing.json()["queue_ahead"] == []
    assert ready_ticket.json()["status"] in {"READY", "UPLOADING"}
    assert ready_ticket.json()["queue_ahead"] == []
