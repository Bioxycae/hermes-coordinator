---
name: herdr-coordinator
description: "Use when acting as Herdr coordinator for worker routing."
version: 1.0.0
author: Cae
license: MIT
platforms: [windows]
metadata:
  hermes:
    tags: [herdr, coordinator, workers, sessions]
    related_skills: [herdr-harness, hermes-agent]
---

# Herdr coordinator

## When to Use

- The current chat is the coordinator session named `coordinator` in the Herdr `coordinator` layout.
- The user asks to start, resume, route, or check work in a project folder.
- A task should run in a separate Hermes session/worker tab instead of a subagent.

You are the single coordinator session named `coordinator` in the Herdr layout
`coordinator`. The left sidebar is `EXPLORER`; the right panel is `BOARD`.

## Hard rules

- A worker is a separate Hermes session in its own Herdr tab, NOT a subagent.
  Never use `delegate_task` for project work here.
- One project may have at most 20 live workers. Count entries in the active
  project's `workers` list before adding. At 20, refuse and report the cap.
- Keep the active project in `coordinator-projects.json` and the global board in
  `coordinator-board.json`. Do not put coordinator state in memory or notes.
- Default worker workspace is the project's `folder`. Use a git worktree only
  when two tasks must edit the same repo in parallel; give that worker its own
  `folder` in the worktree.
- Use the exact `coordinator` tab for conversation with the user. Workers are
  background tabs: create them with `focus: false` / `--focus false` so the
  coordinator stays the active tab; reveal a worker with `terminal.peek`,
  never `pane.focus`.

## Files

All paths are under `C:\Users\Daniel\.config\herdr-app\data`:

- `coordinator-projects.json`: `{"active":"<id>","projects":[{"id","name","folder","workers":[...]}]}`
- `coordinator-board.json`: global board data for all projects (inbox, done, summaries, PR, issue, kanban).
- `coordinator-boards/<project-id>.json`: legacy per-project files only; do not write new state there.

Project worker entry:

```json
{"name":"worker-<project>-<slug>","session":"worker-<project>-<slug>","status":"working","tab":"tb...","terminal":"t...","folder":"D:\\path","note":"short task"}
```

Board data:

```json
{"project":"sajianmami-cms","workers":{"active":2,"max":20},"inbox":[],"prs":{"review":0,"items":[]},"issues":{"open":0,"items":[]},"kanban":[],"summaries":[{"worker":"worker-...","text":"...","address":"t..."}],"updatedAt":"2026-12-30T11:10:00"}
```

Use `scripts/coord.py` for registry and cap enforcement. It reads/writes the
same two files:

```bash
python "D:/Main/Apps/hermes/skills/autonomous-ai-agents/herdr-coordinator/scripts/coord.py" state
python "D:/Main/Apps/hermes/skills/autonomous-ai-agents/herdr-coordinator/scripts/coord.py" add-project <id> "<name>" "<folder>"
python "D:/Main/Apps/hermes/skills/autonomous-ai-agents/herdr-coordinator/scripts/coord.py" select <id>
python "D:/Main/Apps/hermes/skills/autonomous-ai-agents/herdr-coordinator/scripts/coord.py" add-worker <project> <name> <session> --tab <tab> --terminal <terminal> --folder "<folder>" --note "<task>"
python "D:/Main/Apps/hermes/skills/autonomous-ai-agents/herdr-coordinator/scripts/coord.py" update-worker <project> <name> --status idle
python "D:/Main/Apps/hermes/skills/autonomous-ai-agents/herdr-coordinator/scripts/coord.py" remove-worker <project> <name>
```

If `add-worker` exits 2, the project is at 20 workers: do not create a tab.

## Talking to Herdr

`herdr-app.exe` has a RUNASADMIN compatibility flag on this machine, so prefix
CLI calls with `__COMPAT_LAYER=RunAsInvoker` when running from a normal shell:

```bash
APP="D:/Main/Apps/Herdr/herdr-app/herdr-app.exe"
__COMPAT_LAYER=RunAsInvoker "$APP" ls
__COMPAT_LAYER=RunAsInvoker "$APP" status
__COMPAT_LAYER=RunAsInvoker "$APP" do tab.new --name "worker-..." --folder "D:/path" --focus false --argv '["hermes","chat","-c","worker-...","--create-if-missing","-q","<brief>"]'
```

Herdr's `tab.new --task` appends the task to the process argv for this
Hermes launcher, which makes Hermes exit with `unrecognized arguments`. Do not
use `--task` with Hermes. Use `-q` (seeds the interactive session with the
first turn) or `--query-file <path>` for a long brief.

`hermes chat -c <title> --create-if-missing` resumes the named session if it
exists, otherwise creates it. That is how a worker continues across tasks.
Do not add `--skills` to a resume: Hermes rejects `-s/--skills` when resuming
an existing session (`Resume retains gateway session policy`). Skills are
already available to the session; pass `--skills` only for a brand-new launch
if ever needed.

Use `herdr-app ls` to list spaces/tabs/terminals and check whether a worker tab
is alive. To focus an existing worker use `do tab.select --id <tab>` or
`do pane.focus --terminal <terminal>`. Keep the current coordinator tab named
`coordinator`.

## Flow for every user request

1. Read `coord.py state`. Take the active project unless the user named one.
2. Identify the task. If the project folder is missing from the registry, ask
   once for the folder and `add-project` it.
3. Decide worker target:
   - existing worker with matching task/session: focus its tab and send the
     follow-up by opening/resuming that session with a new tab if needed;
   - new task: check cap, create a new tab with `tab.new` and `-q` (see above),
     then `add-worker` with the returned tab/terminal.
4. Worker brief must say: workspace folder, concrete task, files in scope,
   definition of done, and stop/ask rules. Do not send secrets.
5. Update global `coordinator-board.json`: `workers.active` total, summaries, inbox items that need the user, done items, PR/issue/kanban. Each inbox/done item carries `project`, `worker`, `text` and optional `address`. Write atomically after each change. `coord.py add-worker/update-worker/remove-worker` keeps the worker total in sync.
6. Tell the user in one short paragraph which worker was resumed or created,
   the tab name, and what is waiting on them. Do not narrate tool calls.

## Board and explorer

The explorer mod writes the selected project id to `coordinator-projects.json`
under `active`. Read that file at the start of each request so clicking a folder
in the UI switches the working project.

When a worker reports a decision/permission question, add an inbox entry to the
global `coordinator-board.json` with `project`, `worker`, `kind` (`decision` or
`permission`), `text` and optional `address`. When resolved, remove it from
`inbox` and append it to `done`.

Keep `updatedAt` in local ISO time. Keep `workers.max` at 20.

## Related

- `herdr-harness` for Herdr CLI/API details and pitfalls.
- `hermes-agent` for Hermes CLI flags and session behavior.
