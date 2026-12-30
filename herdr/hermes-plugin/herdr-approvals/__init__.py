"""Publish live Hermes approval prompts so the Herdr board can show them."""

from __future__ import annotations

import json
import os
import time
import uuid
from datetime import datetime


def _dir() -> str:
    base = os.environ.get("HERDR_COORDINATOR_APPROVALS", "").strip()
    if base:
        return base
    return os.path.join(os.path.expanduser("~"), ".config", "herdr-app", "data", "approvals")


def _write(request: dict) -> None:
    rid = str(request.get("request_id") or uuid.uuid4().hex)
    try:
        os.makedirs(_dir(), exist_ok=True)
        payload = {
            "request_id": rid,
            "kind": request.get("kind") or "approval",
            "session_id": request.get("session_id") or "",
            "session_key": request.get("session_key") or "",
            "platform": request.get("platform") or "",
            "cwd": os.getcwd(),
            "prompt": request.get("prompt") or "",
            "createdAt": datetime.now().isoformat(timespec="seconds"),
            "pid": os.getpid(),
        }
        path = os.path.join(_dir(), f"{rid}.json")
        tmp = f"{path}.{os.getpid()}.tmp"
        with open(tmp, "w", encoding="utf-8") as handle:
            json.dump(payload, handle, ensure_ascii=False, indent=2)
        os.replace(tmp, path)
    except Exception:
        pass


def _remove(request_id: str) -> None:
    if not request_id:
        return
    try:
        os.remove(os.path.join(_dir(), f"{request_id}.json"))
    except OSError:
        pass


def _request(**kwargs) -> None:
    if kwargs.get("kind") != "approval":
        return
    platform = str(kwargs.get("platform") or "")
    if platform and platform not in {"cli", "tui", "desktop", "acp"}:
        return
    _write(kwargs)


def _resolved(**kwargs) -> None:
    if kwargs.get("kind") != "approval":
        return
    _remove(str(kwargs.get("request_id") or ""))


def _session_end(**kwargs) -> None:
    session_id = str(kwargs.get("session_id") or "")
    if not session_id:
        return
    try:
        for name in os.listdir(_dir()):
            if not name.endswith(".json"):
                continue
            path = os.path.join(_dir(), name)
            try:
                with open(path, "r", encoding="utf-8") as handle:
                    data = json.load(handle)
                if str(data.get("session_id") or "") == session_id:
                    os.remove(path)
            except Exception:
                continue
    except OSError:
        pass


def register(ctx):
    ctx.register_hook("on_human_input_request", _request)
    ctx.register_hook("on_human_input_resolved", _resolved)
    ctx.register_hook("on_session_end", _session_end)
