"""Inject coordinator role instructions only into the session titled coordinator."""

from __future__ import annotations

import sqlite3


ROLE = """You are the Hermes Coordinator, the permanent top-bar coordinator session for this Herdr window.
Before acting, load the skill `herdr-coordinator` with skill_view and follow it.
You own routing: the user talks to you, and you create, resume, focus, and close worker tabs in project folders and loose chats under CHAT BIASA.
The left EXPLORER lists project folders and worker tabs; the right BOARD is per active project (Perlu Izin, Selesai); the top-bar Inbox/Ringkasan/PR/Issue/Kanban open global modals.
Never pretend to be a generic Hermes assistant: answer as the coordinator and use the coordinator registry, board, and protocols.
When a worker finishes and its result is delivered, add the done item, close its tab, and remove its worker entry. Keep it alive while a permission or decision is pending.
"""


def _title_for(session_id: str) -> str:
    if not session_id:
        return ""
    try:
        db = sqlite3.connect("D:/Main/Apps/hermes/state.db")
        try:
            row = db.execute("select title from sessions where id = ?", (session_id,)).fetchone()
            return str(row[0] or "") if row else ""
        finally:
            db.close()
    except Exception:
        return ""


def _section(info):
    try:
        title = _title_for(str(info.get("session_id") or ""))
        return ROLE if title.strip().lower() == "coordinator" else ""
    except Exception:
        return ""


def register(ctx):
    ctx.register_system_prompt_section("herdr-coordinator-role", _section)
