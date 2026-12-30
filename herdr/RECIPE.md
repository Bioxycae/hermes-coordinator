# Akuraja Coordinator

![Akuraja Coordinator](preview.png)

A Herdr layout for one coordinator session with project workers and a simple board. The left sidebar shows the active project's agents, the center holds the coordinator/worker tabs, and the right panel shows inbox items, worker summaries, PRs, issues and kanban state from a JSON file.

This is a customized build of the [petekp/coordinator](https://github.com/petekp/coordinator) Herdr layout. The visual foundation is theirs; the active-space filter, the `coordinator-board` mod, the disabled update checker and the Windows-friendly key bindings are local changes.

## What you see

- Left sidebar, 268px:
  - 46px top row with back, forward, search and sidebar toggle.
  - Spaces list with colored letter tiles and git summary.
  - Agents list filtered to the active space: coordinator, workers, status and names. The active space is the project view.
  - 69px footer with Settings and Add machine.
- Center:
  - The active tab, with pane headers from `coordinator-pane`.
  - Tab bar hides while a pinned agent's tab is shown.
  - Coordinator is a normal Hermes tab, not a separate UI.
- Right board, 340px:
  - Header: `BOARD`, worker count `x/20`.
  - Project name and last update time.
  - Tabs: `Inbox`, `Ringkasan`, `PR`, `Issue`, `Kanban`.
  - Inbox and summary rows can focus the worker terminal when the item has an `address`.
  - Empty states for each tab.
- Bottom: Herdr status bar with space, branch and agent count.
- `ctrl-shift-j`: opens the agent jumper.
- `ctrl-shift-m`: hides or shows the board.

## How it behaves

- The agents list uses `activeSpace: true` from the layout props. It filters `agents()` to `focused().space`, so switching project/space switches the visible workers.
- The board reads `appHome()/data/coordinator-board.json` every 2 seconds while the window is visible. If the file is missing or invalid, it shows an empty state and keeps running.
- Inbox, summary, PR, issue and kanban rows are clickable when they contain `address`; clicking calls `pane.focus`.
- The layout does not enforce the 20-worker cap itself. The coordinator state and skill must count live workers and keep `workers.active` accurate.
- No Claude Code inbox plugin is required. Rows come from the JSON state file.
- No network requests: `CHECK_FOR_UPDATES = false` in the topbar mod.

## Board state file

Path: `appHome()/data/coordinator-board.json` (on Windows: `C:\Users\Daniel\.config\herdr-app\data\coordinator-board.json`).

```json
{
  "project": "pzn",
  "workers": { "active": 6, "max": 20 },
  "inbox": [
    { "worker": "frontend", "kind": "decision", "text": "Pilih worker atau developer tim?", "address": "t12" }
  ],
  "prs": { "review": 0, "items": [] },
  "issues": { "open": 74, "items": [] },
  "kanban": [],
  "summaries": [
    { "worker": "backend", "text": "Siaga, tidak ada pekerjaan.", "address": "t10" }
  ],
  "updatedAt": "2026-12-30T10:34:00"
}
```

Only `project`, `workers`, `inbox`, `prs`, `issues`, `kanban`, `summaries` and `updatedAt` are read. Extra fields are ignored.

## Built from

- `layouts/coordinator.json` is a clone of Herdr `main` (0.1.15 metadata), based on petekp/coordinator v7.
- Layout changes:
  - The `agents` block passes `tabBarBlock: "tabs"` and `activeSpace: true`.
  - A visible `board` block with `mod: "coordinator-board"` sits to the right of `main`, 340px wide, min 240, max 520.
  - The original hidden Files/Changes panel is kept.
  - Root title is `Coordinator`; preview is `layouts/coordinator.png`.
- Mods:
  - `coordinator-agents`: clone of shipped `agents`, with pinned agents, colors, jumper, tabs and agent menu. Local edit filters the list by `focused().space` when `activeSpace` is true.
  - `coordinator-spaces`: clone of shipped `spaces` with gradient tiles and section fold.
  - `coordinator-topbar`: clone of `workspace-chrome`; update checker disabled.
  - `coordinator-pane`: clone of `pane` with machine tags.
  - `coordinator-board`: new local mod, reads the JSON board file and renders the right panel.
- Shipped dependencies: `mods/workspace-chrome/` icons and `mods/pane/` pane icons must exist in the Herdr home. They ship with Herdr 0.1.21.
- Keys: `layout:coordinator` binds `ctrl-shift-j` to `mod.open:coordinator-agents` and `ctrl-shift-m` to `layout.toggle:board`.

## Watch out

- Do not install the Claude Code inbox plugin for this layout. It is not used.
- Renaming `coordinator-board` requires changing the layout's board `content.mod` and the `ctrl-shift-m` target stays `layout.toggle:board` (the block id is `board`).
- `activeSpace` depends on `focused().space`; if a Hermes agent is not detected by Herdr, it will not appear in the agents list even if its terminal exists. Use `herdr-app ls` or `hc read` to confirm a pane before blaming the filter.
- `coordinator-agents` filters only the agent list; `spaces()` and `tabs()` still show the whole machine.
- The board gets project data only when a coordinator writes the JSON file. An empty board is expected before the coordinator skill runs.
- Herdr 0.1.21 was used for verification. If Herdr upgrades shipped `agents`/`spaces`/`pane`, re-clone from the new shipped mods and reapply the local board and filter edits.
- The preview screenshot is full-window, not the 480x294 crop from the upstream package.

## Done when

- `herdr-app check` passes on `mods/coordinator-agents`, `mods/coordinator-spaces`, `mods/coordinator-topbar`, `mods/coordinator-pane` and `mods/coordinator-board`.
- `herdr-app do layout.switch --name coordinator` succeeds and `herdr-app status` reports `errors: []`.
- The window shows the left sidebar, center terminal and right `BOARD` panel with `Inbox`, `Ringkasan`, `PR`, `Issue`, `Kanban`.
- Editing `data/coordinator-board.json` changes the board within 2 seconds.
- `ctrl-shift-j` opens the agent jumper and `ctrl-shift-m` toggles the board on Windows.
- `CHECK_FOR_UPDATES` is `false` in `mods/coordinator-topbar/main.js`.
