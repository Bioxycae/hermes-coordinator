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
The enabled plugin `herdr-coordinator-prompt` injects this role only into the
session whose Hermes title is `coordinator`; generic Hermes sessions stay generic.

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
- The top-bar `coordinator` pill is permanent: click it to return to the
  coordinator tab; never rename, close, or replace that tab. Workers are separate
  Hermes tabs created with `focus: false`. Clicking a worker in EXPLORER or an
  approval in BOARD focuses that worker tab with `pane.focus`; the coordinator
  pill stays visible so the user can return with one click.

## Files

All paths are under `C:\Users\Daniel\.config\herdr-app\data`:

- `coordinator-projects.json`: `{"active":"<id>","projects":[{"id","name","folder","workers":[...]}]}`
- `coordinator-board.json`: global board data for all projects (inbox, done, summaries, PR, issue, kanban).
- `coordinator-boards/<project-id>.json`: legacy per-project files only; do not write new state there.

Project worker entry:

```json
{"name":"worker-<project>-<slug>","session":"worker-<project>-<slug>","sessionId":"local-...","status":"working","tab":"tb...","terminal":"t...","folder":"D:\\path","note":"short task"}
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
under `active`; each folder has its own chevron and `collapsed` list so folders
open/close independently, and every expanded folder lists its worker tabs.
Clicking a folder selects it; clicking a worker focuses its tab; the top-bar
`coordinator` pill returns to the coordinator tab. Read `coordinator-projects.json`
at the start of each request so clicking a folder in the UI switches the working
project. The right board shows only the active project's `Perlu Izin` and
`Selesai`; those two are inline per-project lists, not modals. Top-bar Inbox,
Ringkasan, PR, Issue and Kanban open the global modals. A new approval does not
auto-open a dialog: it adds an item to the active project's `Perlu Izin` (and the
global Inbox count) until answered. Clicking that item focuses the worker tab;
the real session tab lives under its folder in the left explorer.

Permissions are live from Hermes, not hand-written state. The enabled plugin
`herdr-approvals` listens to `on_human_input_request` / `on_human_input_resolved`
and writes one file per pending approval to `data/approvals/<request_id>.json`
(session_id, cwd, redacted prompt). The board merges those files into Inbox,
marks the project/worker dot only while one is pending, and clicking the item
focuses the worker tab. Do not add fake `blocked` worker status or fake
`kind: permission` inbox items to test the UI. Decisions that need the user but
are not tool approvals can still use the global `coordinator-board.json` inbox.

Worker entries should include `terminal` plus `sessionId` (Hermes `local-...` id)
so approvals map to the right worker; mapping falls back to the project folder.

## Loose chats and closing sessions

- Plain chats with no project live in `coordinator-projects.json` under `chats`
  (name, session, tab, terminal, folder, status, note). Use the explorer's
  `CHAT BIASA` section; never put them under a project folder. The default
  workspace is the Hermes folder `D:/Main/Documents/Agent/Hermes` unless the user
  names another folder. Manage them with `coord.py add-chat`, `update-chat`,
  `remove-chat`. When the user asks the coordinator to open a loose chat or
  resume `main-config`, create/resume its Herdr tab with `focus: false`, then
  `add-chat` (or `update-chat` with the new tab/terminal).
- Manual close: every worker row and loose-chat row in EXPLORER has an X button.
  It runs `tab.close --id <tab> --confirmed true` and removes that entry from
  `coordinator-projects.json`. Clicking a row still focuses the tab with
  `pane.focus`; the top-bar `coordinator` pill returns to the coordinator.
- Auto-close on completion: when a worker finishes and its result is delivered,
  append the done item to `coordinator-board.json` (omit `address` once closed),
  close its tab with `tab.close --id <tab> --confirmed true`, then run
  `coord.py remove-worker <project> <name>`. For a loose chat whose task is
  finished, close its tab and run `coord.py remove-chat <name>`. Keep the session
  alive while a permission or decision is still pending; auto-close only after
  the final answer is delivered. The folder list stays clean without deleting
  project folders or done history.

Mod-level causes of UI symptoms (folder click reverting to the old project, collapsed sidebar showing clipped labels, missing file APIs) are documented in the related `herdr-harness` skill under mod authoring. In short: `writeTextFile(path, text, null)` needs the third argument, `readdir` comes from `fs/promises`, and sidebars at width < 160 render a compact icon rail.

Keep `updatedAt` in local ISO time. Keep `workers.max` at 20.

## Related

- Public layout package: `https://github.com/Bioxycae/hermes-coordinator` (layout title `Hermes Coordinator`, folder `herdr/`).
- `herdr-harness` for Herdr CLI/API details, pitfalls, and the mod-authoring reference.
- `hermes-agent` for Hermes CLI flags and session behavior.
