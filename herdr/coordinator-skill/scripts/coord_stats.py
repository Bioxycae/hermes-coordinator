#!/usr/bin/env python3
"""Live summary stats for the Herdr coordinator board."""
import base64
import json
import os
import sqlite3
import subprocess
import sys
from datetime import datetime, timedelta
from pathlib import Path

HERMES_DB = Path(os.environ.get("HERMES_STATE_DB", r"D:\Main\Apps\hermes\state.db"))
REMOTE = r"""
import sqlite3, json
c=sqlite3.connect('/home/caeadmin/.9router/db/data.sqlite')
rows=c.execute('select dateKey,data from usageDaily order by dateKey desc limit 7').fetchall()
out=[]
for d,data in rows:
    try: j=json.loads(data)
    except Exception: continue
    top=''
    bym=j.get('byModel') or {}
    if bym:
        best=max(bym.values(), key=lambda v: v.get('requests',0) or 0)
        top=best.get('rawModel','')
    out.append({'date':d,'requests':j.get('requests',0),'promptTokens':j.get('promptTokens',0),'completionTokens':j.get('completionTokens',0),'cachedTokens':j.get('cachedTokens',0),'cost':j.get('cost',0),'topModel':top})
print(json.dumps({'rows':out}))
"""


def hermes_stats():
    try:
        con = sqlite3.connect(f"file:{HERMES_DB}?mode=ro", uri=True)
        sessions = con.execute("select count(*) from sessions").fetchone()[0]
        messages = con.execute("select count(*) from messages").fetchone()[0]
        midnight = datetime.now().replace(hour=0, minute=0, second=0, microsecond=0).timestamp()
        today_messages = con.execute("select count(*) from messages where timestamp >= ?", (midnight,)).fetchone()[0]
        today_sessions = con.execute("select count(distinct session_id) from messages where timestamp >= ?", (midnight,)).fetchone()[0]
        con.close()
        return {"sessions": sessions, "messages": messages, "todayMessages": today_messages, "todaySessions": today_sessions, "error": None}
    except Exception as e:
        return {"sessions": 0, "messages": 0, "todayMessages": 0, "todaySessions": 0, "error": str(e)}


def router_stats():
    try:
        code = base64.b64encode(REMOTE.strip().encode()).decode()
        proc = subprocess.run(
            ["ssh", "-o", "ConnectTimeout=6", "-o", "BatchMode=yes", "caeserver", f"echo {code} | base64 -d | python3"],
            capture_output=True, text=True, timeout=15,
        )
        if proc.returncode != 0:
            return {"error": (proc.stderr or proc.stdout or "ssh failed").strip()[-300:]}
        data = json.loads(proc.stdout)
        rows = data.get("rows") or []
        today = rows[0] if rows else {}
        week_requests = sum(r.get("requests", 0) for r in rows)
        week_cost = sum(r.get("cost", 0) for r in rows)
        week_prompt = sum(r.get("promptTokens", 0) for r in rows)
        week_completion = sum(r.get("completionTokens", 0) for r in rows)
        return {
            "date": today.get("date", ""),
            "requests": today.get("requests", 0),
            "promptTokens": today.get("promptTokens", 0),
            "completionTokens": today.get("completionTokens", 0),
            "cachedTokens": today.get("cachedTokens", 0),
            "cost": today.get("cost", 0),
            "topModel": today.get("topModel", ""),
            "week": {"requests": week_requests, "cost": week_cost, "promptTokens": week_prompt, "completionTokens": week_completion},
            "error": None,
        }
    except Exception as e:
        return {"error": str(e)}


def main():
    print(json.dumps({"hermes": hermes_stats(), "router": router_stats()}, ensure_ascii=False))


if __name__ == "__main__":
    main()
