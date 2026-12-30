# Akuraja Coordinator

![Akuraja Coordinator](preview.png)

A Herdr layout for one coordinator Hermes session, a project-folder explorer on the left, and a board on the right. The center shows a single active tab label with no close button; workers are separate Hermes sessions and only appear in the center when the coordinator focuses them.

This is a customized build of the [petekp/coordinator](https://github.com/petekp/coordinator) Herdr layout. The visual foundation is theirs; the explorer, single-tab bar, board, Windows key bindings and disabled update checker are local changes.

## What you see

- Left sidebar, 268px:
  - 46px top row with back, forward, search and sidebar toggle.
  - `EXPLORER` header with project count.
  - Project folders from `data/coordinator-projects.json`. The active folder is highlighted and expands to show its workers; each worker has a status dot and opens its terminal on click.
  - 69px footer with Settings and Add machine.
  - No Spaces list and no agent list. One Herdr space holds the coordinator session and hidden worker tabs.
- Center:
  - `coordinator-tabbar`: 42px bar showing only the active tab name and a status dot. No close button, no other tab buttons.
  - The active tab, with pane headers from `coordinator-pane`.
  - Coordinator is a normal Hermes tab named `coordinator`.
- Right board, 340px:
  - Header `BOARD`, worker count `x/20`.
  - Project name and last update time.
  - Tabs: `Inbox`, `Ringkasan`, `PR`, `Issue`, `Kanban`.
  - Inbox and summary rows focus the worker terminal when the item has an `address`.
  - Empty states for each tab.
- Bottom: Herdr status bar with machine, branch and agent count.
- `ctrl-shift-j`: opens the agent jumper.
- `ctrl-shift-m`: hides or shows the board.
- `ctrl-shift-h`: returns to the `main` layout.

## How it behaves

- Explorer reads `data/coordinator-projects.json` every 2 seconds. Clicking a project writes its id to `active`; clicking a worker calls `pane.focus`.
- Board reads `data/coordinator-board.json` every 2 seconds while the window is visible. Missing or invalid JSON shows an empty state.
- Tab bar follows `spaces()[active].tabs[active]`; other tabs stay alive but are not listed.
- The 20-worker cap is not enforced by the layout. The coordinator skill's `scripts/coord.py` enforces it in `coordinator-projects.json` and returns exit 2 when a project already has 20 workers.
- No Claude Code inbox plugin is required. No network requests: `CHECK_FOR_UPDATES = false` in the topbar mod.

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

`coordinator-board.json`:

```json
{
  "project": "hermes",
  "workers": { "active": 1, "max": 20 },
  "inbox": [],
  "prs": { "review": 0, "items": [] },
  "issues": { "open": 0, "items": [] },
  "kanban": [],
  "summaries": [],
  "updatedAt": "2026-12-30T11:29:45"
}
```

## Built from

- `layouts/coordinator.json`: clone of Herdr `main` (0.1.15 metadata), based on petekp/coordinator v7.
- Layout changes:
  - Sidebar `sidebar-lists` is a single `coordinator-explorer` block.
  - The 42px `tabs` block uses `coordinator-tabbar`.
  - A visible `board` block (`coordinator-board`) sits right of `main`, 340px, min 240, max 520.
  - The original hidden Files/Changes panel is kept.
  - Root title is `Coordinator`; preview is `layouts/coordinator.png`.
- Mods:
  - `coordinator-explorer`: new local mod; project folders and workers from JSON.
  - `coordinator-tabbar`: new local mod; active tab name only, no close.
  - `coordinator-board`: new local mod; right board with tabs and clickable rows.
  - `coordinator-agents`: clone of shipped `agents`; kept for the `ctrl-shift-j` jumper and optional use. Its local `activeSpace` filter exists but the layout no longer mounts it in the sidebar.
  - `coordinator-spaces`, `coordinator-topbar`, `coordinator-pane`: cloned shipped mods; topbar update checker disabled.
- Shipped dependencies: `mods/workspace-chrome/` and `mods/files/` icons and `mods/pane/` pane icons must exist in the Herdr home. They ship with Herdr 0.1.21.
- Keys: `layout:coordinator` binds `ctrl-shift-j`, `ctrl-shift-m`, `ctrl-shift-h`.

## Coordinator session

Create the one coordinator tab once:

```bash
APP="D:/Main/Apps/Herdr/herdr-app/herdr-app.exe"
__COMPAT_LAYER=RunAsInvoker "$APP" do tab.new --name coordinator --folder "D:/Main/Documents/Agent/Hermes" --argv '["hermes","chat","-c","coordinator","--create-if-missing"]'
```

Workers are separate Hermes sessions in their own tabs. Start or resume one with:

```bash
__COMPAT_LAYER=RunAsInvoker "$APP" do tab.new --name "worker-<project>-<slug>" --folder "D:/path" --argv '["hermes","chat","-c","worker-<project>-<slug>","--create-if-missing","-q","<brief>"]'
```

Herdr's `tab.new --task` appends the task to argv for this launcher and makes Hermes exit with `unrecognized arguments`. Do not use `--task`; use `-q` or `--query-file`.

## Watch out

- Do not add `--skills` when resuming a Hermes session; Hermes rejects it with `Resume retains gateway session policy`.
- `herdr-app.exe` has a RUNASADMIN compatibility flag on this machine; prefix CLI calls with `__COMPAT_LAYER=RunAsInvoker`.
- `coordinator-tabbar` hides other tabs by design; use the explorer workers or the jumper to reach them.
- Do not install the Claude Code inbox plugin for this layout.
- Renaming `coordinator-board` requires changing the layout's board `content.mod`; the `ctrl-shift-m` target stays `layout.toggle:board` (block id `board`).
- `active` in `coordinator-projects.json` is the source of truth for the selected project; the coordinator skill reads it at the start of every request.
- Herdr 0.1.21 was used for verification. If Herdr upgrades shipped mods, re-clone `agents`/`spaces`/`pane` and reapply the local board, explorer and tabbar mods.
- The preview screenshot is full-window, not the upstream 480x294 crop.

## Done when

- `herdr-app check` passes on `coordinator-explorer`, `coordinator-tabbar`, `coordinator-board`, `coordinator-agents`, `coordinator-spaces`, `coordinator-topbar`, `coordinator-pane`.
- `herdr-app do layout.switch --name coordinator` succeeds and `herdr-app status` reports `errors: []`.
- The window shows `EXPLORER` on the left, one active tab label with no close button in the center, and `BOARD` on the right.
- Clicking a project folder changes `active` in `coordinator-projects.json`; clicking a worker focuses its terminal.
- Editing `data/coordinator-board.json` changes the board within 2 seconds.
- `ctrl-shift-j` opens the jumper, `ctrl-shift-m` toggles the board, `ctrl-shift-h` returns to `main`.
- A worker started with `tab.new ... -q "Reply with exactly READY and stop."` answers READY.
