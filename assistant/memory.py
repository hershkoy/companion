"""SQLite conversation memory for the voice assistant."""

from __future__ import annotations

import sqlite3
import uuid
from datetime import datetime
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parent / "data"
DB_PATH = DATA_DIR / "kokoro.db"


def connect() -> sqlite3.Connection:
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db() -> None:
    with connect() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS sessions (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                audio_path TEXT,
                created_at TEXT NOT NULL
            );
            """
        )


def ensure_session(session_id: str, title: str = "New conversation") -> None:
    now = _now()
    with connect() as conn:
        row = conn.execute("SELECT id FROM sessions WHERE id = ?", (session_id,)).fetchone()
        if row is None:
            conn.execute(
                "INSERT INTO sessions (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)",
                (session_id, title, now, now),
            )


def create_session(title: str = "New conversation") -> dict:
    session_id = uuid.uuid4().hex
    ensure_session(session_id, title.strip() or "New conversation")
    session = get_session(session_id)
    if session is None:
        raise RuntimeError("Could not create the conversation.")
    return session


def get_session(session_id: str) -> dict | None:
    with connect() as conn:
        row = conn.execute(
            """
            SELECT s.id, s.title, s.created_at, s.updated_at, COUNT(m.id) AS message_count
            FROM sessions s
            LEFT JOIN messages m ON m.session_id = s.id
            WHERE s.id = ?
            GROUP BY s.id
            """,
            (session_id,),
        ).fetchone()
    return dict(row) if row else None


def rename_session(session_id: str, title: str) -> dict | None:
    cleaned = " ".join(title.split()).strip()[:80]
    if not cleaned:
        raise ValueError("Give the conversation a name.")
    with connect() as conn:
        cursor = conn.execute(
            "UPDATE sessions SET title = ?, updated_at = ? WHERE id = ?",
            (cleaned, _now(), session_id),
        )
        if cursor.rowcount == 0:
            return None
    return get_session(session_id)


def delete_session(session_id: str) -> list[str] | None:
    with connect() as conn:
        row = conn.execute("SELECT id FROM sessions WHERE id = ?", (session_id,)).fetchone()
        if row is None:
            return None
        audio_paths = [
            item["audio_path"]
            for item in conn.execute(
                "SELECT audio_path FROM messages WHERE session_id = ? AND audio_path IS NOT NULL",
                (session_id,),
            ).fetchall()
            if item["audio_path"]
        ]
        conn.execute("DELETE FROM sessions WHERE id = ?", (session_id,))
    return audio_paths


def add_message(session_id: str, role: str, content: str, audio_path: str | None = None) -> int:
    ensure_session(session_id)
    now = _now()
    with connect() as conn:
        cursor = conn.execute(
            "INSERT INTO messages (session_id, role, content, audio_path, created_at) VALUES (?, ?, ?, ?, ?)",
            (session_id, role, content, audio_path, now),
        )
        conn.execute("UPDATE sessions SET updated_at = ? WHERE id = ?", (now, session_id))
        if role == "user":
            count = conn.execute(
                "SELECT COUNT(*) AS n FROM messages WHERE session_id = ? AND role = 'user'",
                (session_id,),
            ).fetchone()["n"]
            if count == 1:
                title = content.strip().replace("\n", " ")[:60] or "New conversation"
                conn.execute("UPDATE sessions SET title = ? WHERE id = ?", (title, session_id))
        return int(cursor.lastrowid)


def history(session_id: str, limit: int = 200) -> list[dict]:
    with connect() as conn:
        rows = conn.execute(
            """
            SELECT role, content FROM messages
            WHERE session_id = ?
            ORDER BY id DESC
            LIMIT ?
            """,
            (session_id, limit),
        ).fetchall()
    return [{"role": row["role"], "content": row["content"]} for row in reversed(rows)]


def list_sessions() -> list[dict]:
    with connect() as conn:
        rows = conn.execute(
            """
            SELECT s.id, s.title, s.created_at, s.updated_at, COUNT(m.id) AS message_count
            FROM sessions s
            LEFT JOIN messages m ON m.session_id = s.id
            GROUP BY s.id
            ORDER BY s.updated_at DESC
            """
        ).fetchall()
    return [dict(row) for row in rows]


def session_messages(session_id: str) -> list[dict]:
    with connect() as conn:
        rows = conn.execute(
            """
            SELECT id, role, content, audio_path, created_at
            FROM messages WHERE session_id = ? ORDER BY id
            """,
            (session_id,),
        ).fetchall()
    return [dict(row) for row in rows]


def _now() -> str:
    return datetime.now().astimezone().isoformat(timespec="seconds")
