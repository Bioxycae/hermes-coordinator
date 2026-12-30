# Hermes Coordinator

![Hermes Coordinator](preview.png)

A Herdr layout for one coordinator Hermes session, a project-folder explorer on the left, a per-project approvals board on the right, and global navigation tabs at the top. The top-bar coordinator pill is permanent; workers are separate Hermes tabs opened by clicking them in the explorer or board. The explorer has a `+` folder picker and per-folder expand/collapse, and the top bar keeps window minimize, maximize and close controls.

This is a customized build of the [petekp/coordinator](https://github.com/petekp/coordinator) Herdr layout. The visual foundation is theirs; the explorer, single-tab bar, board, live summary, Windows key bindings and disabled update checker are local changes.

## What you see

- Left sidebar, 268px:
  - 46px top row with back, forward, search and sidebar toggle.
  - `EXPLORER` header with a `+` button (system folder picker, adds the folder as a project) and project count.
  - Project folders from `data/coordinator-projects.json`. The active folder is highlighted and expands to workers; each worker has a status dot and opens its terminal on click.
  - 69px footer with Settings and Add machine.
  - No Spaces list and no agent list. One Herdr space holds the coordinator and hidden worker tabs.
- Center:
  - `coordinator-tabbar`: 42px bar with permanent clickable `coordinator` pill (click returns to coordinator tab), status dot, plus global `Inbox`, `Ringkasan`, `PR`, `Issue`, `Kanban` buttons and window minimize/maximize/close on Windows.
  - The active tab, with pane headers from `coordinator-pane`. Workers are created with `focus: false`; clicking a worker in the explorer or board focuses its tab with `pane.focus`, while the top-bar coordinator pill stays fixed.
  - Coordinator is a normal Hermes tab named `coordinator`.
- Right board, 340px:
  - Per active project only: header `BOARD`, `x/20 worker` for that project, project name.
  - Tabs: `Perlu Izin` and `Selesai`, filtered to items whose `project` matches the active project. Live approvals come from the Hermes `herdr-approvals` plugin files in `data/approvals/`; there is no hand-written fake permission state.
  - Clicking an item focuses the worker tab with `pane.focus`; top-bar coordinator returns in one click.
  - Global `Inbox`, `Ringkasan`, `PR`, `Issue`, `Kanban` open the 920x700 modal from the top bar; the modal also has `Selesai` and `Tutup`.
- Bottom: Herdr status bar with machine, branch and agent count.
- `ctrl-shift-j`: opens the agent jumper.
- `ctrl-shift-m`: hides or shows the board.
- `ctrl-shift-h`: returns to the `main` layout.

## How it behaves

- Explorer reads `data/coordinator-projects.json` every 1.5 seconds. Clicking a chevron toggles that folder's `collapsed` state (persisted in the same file); clicking a project writes `active`; clicking a worker focuses its tab with `pane.focus`; every expanded folder lists its worker tabs. `+` calls `pickFolder` and appends the chosen folder. Writes pass the required third `expected` argument (`writeTextFile(path, text, null)`).
- Loose chats live under `chats` and render in a separate `CHAT BIASA` section (collapsed key `__chats__`) below a divider; clicking opens the tab with `pane.focus`. Every worker row and chat row has an X button that runs `tab.close --confirmed true` and removes the registry entry. The coordinator auto-closes a finished worker or chat the same way after delivering the final answer and recording done.
- Top bar buttons open the global `coordinator-board` modal at the requested tab. `tabbar` reads `coordinator-board.json` every 2 seconds for badge counts.
- Board sidebar reads global `data/coordinator-board.json` every 2 seconds plus `coordinator-projects.json`, filters Inbox/Selesai by the active project, and shows that project's worker count. Global tabs stay global; the sidebar only shows the current project.
- `Ringkasan` combines live Herdr state (spaces, tabs, agents, active space), Hermes stats (sessions/messages/today from `state.db`), 9Router usage (today plus 7-day from `usageDaily` via SSH to caeserver) and project totals. The helper is `coordinator-skill/scripts/coord_stats.py`; the board runs it every 30 seconds.
- The 20-worker cap is enforced by `coordinator-skill/scripts/coord.py` (exit 2 for worker 21), not by the layout.
- No Claude Code inbox plugin is required. No network requests from the topbar: `CHECK_FOR_UPDATES = false`.

## Data files

Under `appHome()/data/` (Windows: `C:\Users\Daniel\.config\herdr-app\data\`).

`coordinator-projects.json`:

```json
{
  "active": "hermes",
  "projects": [
    {
      "id": "hermes",
      "name": "Hermes",
      "folder": "D:\\Main\\Documents\\Agent\\Hermes",
      "workers": [
        { "name": "worker-hermes-smoke", "session": "worker-hermes-smoke", "status": "idle", "tab": "tb...", "terminal": "t...", "folder": "D:\\...", "note": "task" }
      ]
    }
  ]
}
```

`coordinator-boards/<project-id>.json`:

```json
{
  "project": "demo-izin",
  "workers": { "active": 1, "max": 20 },
  "inbox": [
    { "worker": "worker-demo-izin", "kind": "permission", "text": "Minta izin menjalankan skrip demo." }
  ],
  "prs": { "review": 0, "items": [] },
  "issues": { "open": 0, "items": [] },
  "kanban": [],
  "summaries": [],
  "updatedAt": "2026-12-30T11:44:05"
}
```

`coordinator-board.json` is the global board. `coordinator-boards/<project-id>.json` is legacy only and not read by the board.

## Coordinator session

Create the one coordinator tab once:

```bash
APP="D:/Main/Apps/Herdr/herdr-app/herdr-app.exe"
__COMPAT_LAYER=RunAsInvoker "$APP" do tab.new --name coordinator --folder "D:/Main/Documents/Agent/Hermes" --argv '["hermes","chat","-c","coordinator","--create-if-missing"]'
```

Workers are separate Hermes sessions in their own tabs. Start or resume one with:

```bash
__COMPAT_LAYER=RunAsInvoker "$APP" do tab.new --name "worker-<project>-<slug>" --folder "D:/path" --focus false --argv '["hermes","chat","-c","worker-<project>-<slug>","--create-if-missing","-q","<brief>"]'
```

Herdr's `tab.new --task` appends the task to argv for this launcher and makes Hermes exit with `unrecognized arguments`. Do not use `--task`; use `-q` or `--query-file`. Do not add `--skills` when resuming; Hermes rejects it with `Resume retains gateway session policy`.

## Coordinator skill

`coordinator-skill/` holds the Hermes skill and scripts:

- `SKILL.md`: routing rules, 20-worker cap, project/board flow.
- `scripts/coord.py`: project registry, active project, worker add/update/remove, global board sync, 20-worker cap.
- `scripts/coord_stats.py`: live Hermes and 9Router stats for `Ringkasan`.

Install by copying `coordinator-skill/` to the Hermes skills directory as `herdr-coordinator/`, and copy `scripts/coord_stats.py` path into `mods/coordinator-board/main.js` if the Hermes path differs.

## Built from

- `layouts/coordinator.json`: clone of Herdr `main` (0.1.15 metadata), based on petekp/coordinator v7.
- Layout changes:
  - Sidebar `sidebar-lists` is a single `coordinator-explorer` block.
  - The 42px `tabs` block uses `coordinator-tabbar`.
  - A visible `board` block (`coordinator-board`) sits right of `main`, 340px, min 240, max 520.
  - Original hidden Files/Changes panel is kept.
  - Root title is `Coordinator`; preview is `layouts/coordinator.png`.
- Mods:
  - `coordinator-explorer`: project folders, worker tree, `+` folder picker.
  - `coordinator-tabbar`: active tab only, window controls.
  - `coordinator-board`: global board, full-modal icon, Selesai tab, live Ringkasan.
  - `coordinator-agents`: clone of shipped `agents`; kept for the `ctrl-shift-j` jumper. Its local `activeSpace` filter exists but the layout no longer mounts it in the sidebar.
  - `coordinator-spaces`, `coordinator-topbar`, `coordinator-pane`: cloned shipped mods; topbar update checker disabled.
- Shipped dependencies: `mods/workspace-chrome/` and `mods/files/` icons and `mods/pane/` pane icons must exist in the Herdr home. They ship with Herdr 0.1.21.
- Keys: `layout:coordinator` binds `ctrl-shift-j`, `ctrl-shift-m`, `ctrl-shift-h`.

## Watch out

- Do not add `--skills` when resuming a Hermes session.
- `herdr-app.exe` has a RUNASADMIN compatibility flag on this machine; prefix CLI calls with `__COMPAT_LAYER=RunAsInvoker`.
- `coordinator-tabbar` hides other tabs by design; use the explorer or jumper to reach them.
- Do not install the Claude Code inbox plugin for this layout.
- The board is global by design: `coordinator-board.json` holds Inbox, Selesai, Ringkasan, PR, Issue and Kanban across projects; each item names its project. Explorer still tracks the active project for the coordinator.
- The board full-modal icon opens a dialog copy; closing it uses `overlay.close` and the sidebar board stays in sync.
- Herdr 0.1.21 was used for verification. If Herdr upgrades shipped mods, re-clone `agents`/`spaces`/`pane` and reapply local mods.
- The preview screenshot is full-window, not the upstream 480x294 crop.

## Done when

- `herdr-app check` passes on `coordinator-explorer`, `coordinator-tabbar`, `coordinator-board`, `coordinator-agents`, `coordinator-spaces`, `coordinator-topbar`, `coordinator-pane`.
- `herdr-app do layout.switch --name coordinator` succeeds and `herdr-app status` reports `errors: []`.
- Left shows `EXPLORER` with `+` and project folders; center has one tab label (coordinator) with window controls; top bar has global `Inbox`, `Ringkasan`, `PR`, `Issue`, `Kanban`; right board shows the active project with `Perlu Izin` and `Selesai`.
- Clicking `+` adds a folder; switching projects changes the right board to that project while top bar globals stay global.
- A permission item for project demo-izin appears in Demo Izin's `Perlu Izin` and in the global Inbox modal; clicking it peeks at worker-demo-izin without replacing the coordinator tab.
- `Ringkasan` shows Herdr, Hermes and 9Router numbers.
- `ctrl-shift-j` opens the jumper, `ctrl-shift-m` toggles the board, `ctrl-shift-h` returns to `main`.
