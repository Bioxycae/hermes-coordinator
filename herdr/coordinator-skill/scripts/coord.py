#!/usr/bin/env python3
"""State helper for the Herdr coordinator skill."""
import argparse
import json
import os
import sys
from datetime import datetime
from pathlib import Path

DATA = Path(os.environ.get("HERDR_COORD_DATA", str(Path.home() / ".config" / "herdr-app" / "data")))
PROJECTS = DATA / "coordinator-projects.json"
BOARDS = DATA / "coordinator-boards"
BOARD = DATA / "coordinator-board.json"
MAX_WORKERS = 20


def board_path(project_id):
    return BOARDS / f"{project_id}.json"


def load(path, default):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return default


def save(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")


def now():
    return datetime.now().isoformat(timespec="seconds")


def find_project(projects, pid):
    for project in projects.get("projects", []):
        if project.get("id") == pid:
            return project
    return None


def sync_board(projects):
    board = load(BOARD, {})
    total = sum(len(p.get("workers", [])) for p in projects.get("projects", []))
    board["project"] = "Semua Project"
    board["workers"] = {"active": total, "max": MAX_WORKERS}
    board["updatedAt"] = now()
    save(BOARD, board)


def main():
    parser = argparse.ArgumentParser()
    sub = parser.add_subparsers(dest="cmd", required=True)
    sub.add_parser("state")
    p = sub.add_parser("add-project")
    p.add_argument("id")
    p.add_argument("name")
    p.add_argument("folder")
    p = sub.add_parser("select")
    p.add_argument("id")
    p = sub.add_parser("add-worker")
    p.add_argument("project")
    p.add_argument("name")
    p.add_argument("session")
    p.add_argument("--tab", default="")
    p.add_argument("--terminal", default="")
    p.add_argument("--folder", default="")
    p.add_argument("--status", default="working")
    p.add_argument("--note", default="")
    p.add_argument("--session-id", default="")
    p = sub.add_parser("update-worker")
    p.add_argument("project")
    p.add_argument("name")
    p.add_argument("--status", default=None)
    p.add_argument("--tab", default=None)
    p.add_argument("--terminal", default=None)
    p.add_argument("--folder", default=None)
    p.add_argument("--note", default=None)
    p.add_argument("--session-id", default=None)
    p = sub.add_parser("remove-worker")
    p.add_argument("project")
    p.add_argument("name")
    p = sub.add_parser("add-chat")
    p.add_argument("name")
    p.add_argument("--session", default="")
    p.add_argument("--tab", default="")
    p.add_argument("--terminal", default="")
    p.add_argument("--folder", default="")
    p.add_argument("--status", default="idle")
    p.add_argument("--note", default="")
    p = sub.add_parser("update-chat")
    p.add_argument("name")
    p.add_argument("--status", default=None)
    p.add_argument("--tab", default=None)
    p.add_argument("--terminal", default=None)
    p.add_argument("--folder", default=None)
    p.add_argument("--note", default=None)
    p = sub.add_parser("remove-chat")
    p.add_argument("name")
    args = parser.parse_args()

    projects = load(PROJECTS, {"active": None, "projects": []})
    if args.cmd == "state":
        print(json.dumps({"projects": projects, "board": load(BOARD, {})}, ensure_ascii=False, indent=2))
        return

    if args.cmd == "add-project":
        project = find_project(projects, args.id)
        if not project:
            project = {"id": args.id, "name": args.name, "folder": args.folder, "workers": []}
            projects.setdefault("projects", []).append(project)
        else:
            project.update({"name": args.name, "folder": args.folder})
        if not projects.get("active"):
            projects["active"] = args.id
        save(PROJECTS, projects)
        sync_board(projects)
        print(json.dumps(project, ensure_ascii=False))
        return

    if args.cmd == "select":
        if not find_project(projects, args.id):
            print(f"unknown project: {args.id}", file=sys.stderr)
            sys.exit(1)
        projects["active"] = args.id
        save(PROJECTS, projects)
        sync_board(projects)
        print(args.id)
        return

    if args.cmd in {"add-chat", "update-chat", "remove-chat"}:
        chats = projects.setdefault("chats", [])
        if args.cmd == "remove-chat":
            projects["chats"] = [c for c in chats if c.get("name") != args.name]
            save(PROJECTS, projects)
            print(args.name)
            return
        entry = next((c for c in chats if c.get("name") == args.name), None)
        if args.cmd == "update-chat" and not entry:
            print(f"unknown chat: {args.name}", file=sys.stderr)
            sys.exit(1)
        if entry is None:
            entry = {"name": args.name}
            chats.append(entry)
        fields = ("session", "tab", "terminal", "folder", "status", "note") if args.cmd == "add-chat" else ("status", "tab", "terminal", "folder", "note")
        for key in fields:
            value = getattr(args, key)
            if value is not None:
                entry[key] = value
        entry["updatedAt"] = now()
        save(PROJECTS, projects)
        print(json.dumps(entry, ensure_ascii=False))
        return

    project = find_project(projects, args.project)
    if not project:
        print(f"unknown project: {args.project}", file=sys.stderr)
        sys.exit(1)
    workers = project.setdefault("workers", [])

    if args.cmd == "add-worker":
        if len(workers) >= MAX_WORKERS:
            print(f"worker cap reached for {args.project}: {len(workers)}/{MAX_WORKERS}", file=sys.stderr)
            sys.exit(2)
        entry = next((w for w in workers if w.get("name") == args.name), None)
        if entry is None:
            entry = {"name": args.name}
            workers.append(entry)
        entry.update({"session": args.session, "status": args.status, "tab": args.tab, "terminal": args.terminal, "folder": args.folder or project.get("folder", ""), "note": args.note, "updatedAt": now()})
        if args.session_id:
            entry["sessionId"] = args.session_id
        save(PROJECTS, projects)
        sync_board(projects)
        print(json.dumps(entry, ensure_ascii=False))
        return

    if args.cmd == "update-worker":
        entry = next((w for w in workers if w.get("name") == args.name), None)
        if not entry:
            print(f"unknown worker: {args.name}", file=sys.stderr)
            sys.exit(1)
        for key in ("status", "tab", "terminal", "folder", "note", "session_id"):
            value = getattr(args, key)
            if value is not None:
                entry["sessionId" if key == "session_id" else key] = value
        entry["updatedAt"] = now()
        save(PROJECTS, projects)
        sync_board(projects)
        print(json.dumps(entry, ensure_ascii=False))
        return

    if args.cmd == "remove-worker":
        project["workers"] = [w for w in workers if w.get("name") != args.name]
        save(PROJECTS, projects)
        sync_board(projects)
        print(args.name)


if __name__ == "__main__":
    main()
