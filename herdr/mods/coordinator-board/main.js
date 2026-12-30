import { View, div, svg } from "gpui-kit";
import { readdir } from "fs/promises";
import { v_flex, h_flex } from "gpui-base";
import { readTextFile, appHome, theme, run, window, checking, props, openOverlay, closeOverlay, exec, spaces, agents } from "herdr";

const EMPTY = {
  project: "-",
  workers: { active: 0, max: 20 },
  inbox: [],
  prs: { review: 0, items: [] },
  issues: { open: 0, items: [] },
  kanban: [],
  done: [],
  summaries: [],
  updatedAt: "",
};

const TABS = [
  ["inbox", "Inbox"],
  ["done", "Selesai"],
  ["summaries", "Ringkasan"],
  ["prs", "PR"],
  ["issues", "Issue"],
  ["kanban", "Kanban"],
];

const STATS_SCRIPT = "D:/Main/Apps/hermes/skills/autonomous-ai-agents/herdr-coordinator/scripts/coord_stats.py";
const dataDir = () => appHome().replace(/\\/g, "/") + "/data";
const boardPath = (id) => `${dataDir()}/coordinator-boards/${id}.json`;
const legacyBoardPath = () => `${dataDir()}/coordinator-board.json`;
const projectsPath = () => `${dataDir()}/coordinator-projects.json`;
const approvalsPath = () => `${dataDir()}/approvals`;
const norm = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();

const readApprovals = async () => {
  try {
    const names = await readdir(approvalsPath());
    const items = [];
    for (const name of names) {
      if (!name.endsWith(".json")) continue;
      try {
        const raw = await readTextFile(`${approvalsPath()}/${name}`);
        const item = JSON.parse(raw || "null");
        if (!item || !item.request_id) continue;
        if (item.kind && item.kind !== "approval") continue;
        const at = Date.parse(item.createdAt || "");
        if (Number.isFinite(at) && Date.now() - at > 15 * 60 * 1000) continue;
        items.push(item);
      } catch (_e) {}
    }
    return items;
  } catch (_e) {
    return [];
  }
};

const fmt = (n) => {
  const v = Number(n) || 0;
  if (v >= 1e9) return `${(v / 1e9).toFixed(2)}B`;
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(1)}k`;
  return String(v);
};
const money = (n) => `$${(Number(n) || 0).toFixed(4)}`;

const readJson = async (path, fallback) => {
  try { return JSON.parse(await readTextFile(path)); } catch (_e) { return fallback; }
};

export default class CoordinatorBoard extends View {
  init(_props, cx) {
    this.data = EMPTY;
    this.projects = { active: null, projects: [] };
    this.hasBoard = true;
    this.tab = props()?.tab ?? "inbox";
    this.sideTab = "inbox";
    this.active = null;
    this.activeWorkers = 0;
    this.stats = null;
    this.error = null;
    this.statsError = null;
    if (checking()) return;
    this.refresh(cx);
    cx.timer.every(2000, (cx) => {
      const w = window();
      if (!w || w.visible !== false) this.refresh(cx);
    });
    this.refreshStats(cx);
    cx.timer.every(30000, (cx) => this.refreshStats(cx));
  }

  refresh(cx) {
    cx.spawn(async (cx) => {
      try {
        const projects = await readJson(projectsPath(), { active: null, projects: [] });
        this.projects = projects;
        const board = await readJson(legacyBoardPath(), {});
        this.hasBoard = Boolean(board && (board.project || board.inbox || board.done || board.summaries));
        const list = Array.isArray(projects.projects) ? projects.projects : [];
        const active = list.find((p) => p.id === projects.active) || list.find((p) => p.name === projects.active) || null;
        this.active = active;
        this.activeWorkers = Array.isArray(active?.workers) ? active.workers.length : 0;
        const totalWorkers = list.reduce((n, p) => n + (Array.isArray(p.workers) ? p.workers.length : 0), 0);
        const approvals = await readApprovals();
        const approvalItems = approvals.map((a) => {
          const project = list.find((p) => norm(p.folder) === norm(a.cwd)) ?? null;
          const sessionId = String(a.session_id ?? "");
          const worker = project?.workers?.find((w) => {
            const wid = String(w.sessionId ?? w.session_id ?? "");
            if (wid && sessionId) return wid === sessionId;
            return norm(w.folder ?? project.folder) === norm(a.cwd);
          }) ?? null;
          const fallback = String(a.cwd ?? "").replace(/\\/g, "/").split("/").filter(Boolean).pop() || "Hermes";
          return {
            project: project?.id ?? fallback,
            worker: worker?.name ?? (sessionId ? sessionId.slice(0, 14) : "Hermes"),
            kind: "permission",
            text: a.prompt || "Menunggu izin Hermes",
            address: worker?.terminal ?? null,
            requestId: a.request_id,
          };
        });
        const manualInbox = Array.isArray(board.inbox) ? board.inbox : [];
        this.data = {
          ...EMPTY,
          ...board,
          inbox: [...approvalItems, ...manualInbox],
          done: Array.isArray(board.done) ? board.done : [],
          project: board.project ?? "Semua Project",
          workers: {
            ...EMPTY.workers,
            ...(board.workers ?? {}),
            active: totalWorkers,
            max: 20,
          },
          prs: { ...EMPTY.prs, ...(board.prs ?? {}) },
          issues: { ...EMPTY.issues, ...(board.issues ?? {}) },
        };
        this.error = null;
      } catch (e) {
        this.error = String(e?.message ?? e);
      }
      cx.notify();
    });
  }

  refreshStats(cx) {
    cx.spawn(async (cx) => {
      try {
        const r = await exec("python", [STATS_SCRIPT], { timeout: 30000 });
        this.stats = JSON.parse(r.stdout);
        this.statsError = null;
      } catch (e) {
        this.statsError = String(e?.message ?? e);
      }
      cx.notify();
    });
  }

  openFull(_e, cx) {
    openOverlay({
      mod: "coordinator-board",
      kind: "dialog",
      width: 920,
      height: 700,
      props: { full: true, tab: this.tab },
    });
  }

  tabButton(t, name, label, full) {
    const on = this.tab === name;
    return h_flex()
      .id(`board-tab-${full ? "full" : "side"}-${name}`)
      .px(full ? 11 : 8)
      .py(full ? 6 : 4)
      .rounded(5)
      .text_size(full ? 13 : 11.5)
      .text_color(on ? t.foreground : t.muted)
      .bg(on ? t.selected : t.chrome)
      .hover((s) => s.bg(on ? t.selected : t.hover))
      .cursor_pointer()
      .on_click((_e, cx) => {
        this.tab = name;
        cx.notify();
      })
      .child(label);
  }

  row(t, key, title, detail, address, full) {
    const clickable = Boolean(address);
    return v_flex()
      .id(`board-row-${full ? "f" : "s"}-${key}`)
      .flex_none()
      .gap(2)
      .p(full ? 10 : 7)
      .rounded(6)
      .bg(t.surface)
      .border(1)
      .border_color(t.border)
      .when(clickable, (el) => el.hover((s) => s.bg(t.hover)).cursor_pointer().on_click((_e, cx) => { run("pane.focus", { terminal: address }); cx.notify(); }))
      .child(div().text_size(full ? 13.5 : 12).text_color(t.foreground).child(title))
      .when(detail, (el) => el.child(div().text_size(full ? 12.5 : 11.5).text_color(t.muted).child(detail)));
  }

  card(t, title, lines, full) {
    return v_flex()
      .flex_none()
      .gap(3)
      .p(full ? 11 : 8)
      .rounded(6)
      .bg(t.surface)
      .border(1)
      .border_color(t.border)
      .child(div().text_size(full ? 12 : 11.5).font_semibold().text_color(t.dim).child(title))
      .children((lines ?? []).map((line) => div().text_size(full ? 12.5 : 11.5).text_color(t.muted).child(line)));
  }

  ringkasan(t, full) {
    const sp = spaces();
    const ag = agents();
    const tabs = sp.reduce((n, s) => n + (s.tabs?.length ?? 0), 0);
    const count = (status) => ag.filter((a) => a.status === status).length;
    const activeSpace = sp.find((s) => s.active)?.name ?? "-";
    const nodes = [
      this.card(t, "HERDR", [
        `${sp.length} spaces · ${tabs} tabs · ${ag.length} agents`,
        `${count("working")} working · ${count("blocked")} blocked · ${count("idle")} idle`,
        `space aktif: ${activeSpace}`,
      ], full),
    ];
    if (this.stats?.hermes && !this.stats.hermes.error) {
      const h = this.stats.hermes;
      nodes.push(this.card(t, "HERMES", [
        `${h.sessions} sessions · ${fmt(h.messages)} messages`,
        `hari ini: ${h.todayMessages} messages · ${h.todaySessions} sessions`,
      ], full));
    } else if (this.stats?.hermes?.error) {
      nodes.push(this.card(t, "HERMES", [`error: ${this.stats.hermes.error}`], full));
    }
    if (this.stats?.router && !this.stats.router.error) {
      const r = this.stats.router;
      const w = r.week ?? {};
      nodes.push(this.card(t, `9ROUTER · ${r.date || "hari ini"}`, [
        `${r.requests} requests · ${fmt(r.promptTokens)} in · ${fmt(r.completionTokens)} out · cached ${fmt(r.cachedTokens)}`,
        `cost ${money(r.cost)} · model teratas: ${r.topModel || "-"}`,
        `7 hari: ${w.requests ?? 0} requests · ${fmt(w.promptTokens ?? 0)} in · ${money(w.cost ?? 0)}`,
      ], full));
    } else if (this.stats?.router?.error) {
      nodes.push(this.card(t, "9ROUTER", [`error: ${this.stats.router.error}`], full));
    } else {
      nodes.push(this.card(t, "9ROUTER", ["memuat..."], full));
    }
    nodes.push(this.card(t, "PROJECT", [
      `${(this.projects.projects ?? []).length} projects · ${this.data.workers?.active ?? 0} worker total`,
      `project aktif: ${this.projects.active ?? "-"} · max 20 worker/project`,
      `inbox ${Array.isArray(this.data.inbox) ? this.data.inbox.length : 0} · selesai ${Array.isArray(this.data.done) ? this.data.done.length : 0}`,
    ], full));
    return nodes;
  }

  matchesActive(item) {
    const id = String(this.active?.id ?? this.projects?.active ?? "").toLowerCase();
    const name = String(this.active?.name ?? "").toLowerCase();
    const project = String(item?.project ?? "").toLowerCase();
    return Boolean(project) && (project === id || project === name);
  }

  content(t, full, tabName = this.tab) {
    const d = this.data;
    const inboxAll = Array.isArray(d.inbox) ? d.inbox : [];
    const doneAll = Array.isArray(d.done) ? d.done : [];
    const inbox = full ? inboxAll : inboxAll.filter((item) => this.matchesActive(item));
    const done = full ? doneAll : doneAll.filter((item) => this.matchesActive(item));
    const summaries = Array.isArray(d.summaries) ? d.summaries : [];
    const prs = d.prs ?? EMPTY.prs;
    const issues = d.issues ?? EMPTY.issues;
    const kanban = Array.isArray(d.kanban) ? d.kanban : [];
    if (tabName === "inbox") {
      return inbox.length
        ? inbox.map((item, i) => this.row(
          t,
          `inbox-${i}`,
          `${item.project ? `${item.project} · ` : ""}${item.worker ? `${item.worker}${item.kind ? ` · ${item.kind}` : ""}` : (item.title ?? "Inbox")}`,
          item.text ?? item.detail ?? "",
          item.address,
          full,
        ))
        : [div().p(full ? 12 : 8).text_size(full ? 13 : 12).text_color(t.muted).child("Tidak ada yang perlu dijawab.")];
    }
    if (tabName === "done") {
      return done.length
        ? done.map((item, i) => this.row(
          t,
          `done-${i}`,
          `${item.project ? `${item.project} · ` : ""}${item.worker ?? item.title ?? "Selesai"}`,
          item.text ?? item.detail ?? "",
          item.address,
          full,
        ))
        : [div().p(full ? 12 : 8).text_size(full ? 13 : 12).text_color(t.muted).child("Belum ada pekerjaan selesai.")];
    }
    if (tabName === "summaries") {
      return this.ringkasan(t, full);
    }
    if (tabName === "prs") {
      return (prs.items ?? []).length
        ? prs.items.map((item, i) => this.row(t, `pr-${i}`, item.title ?? item.id ?? "PR", item.state ?? item.detail ?? "", item.address, full))
        : [div().p(full ? 12 : 8).text_size(full ? 13 : 12).text_color(t.muted).child(prs.review ? `${prs.review} PR perlu review.` : "Belum ada PR untuk project ini.")];
    }
    if (tabName === "issues") {
      return (issues.items ?? []).length
        ? issues.items.map((item, i) => this.row(t, `issue-${i}`, item.title ?? item.id ?? "Issue", item.state ?? item.detail ?? "", item.address, full))
        : [div().p(full ? 12 : 8).text_size(full ? 13 : 12).text_color(t.muted).child(issues.open ? `${issues.open} issue terbuka.` : "Belum ada issue untuk project ini.")];
    }
    return kanban.length
      ? kanban.map((item, i) => this.row(t, `kanban-${i}`, item.title ?? item.column ?? "Kanban", item.detail ?? item.text ?? "", item.address, full))
      : [div().p(full ? 12 : 8).text_size(full ? 13 : 12).text_color(t.muted).child("Belum ada data kanban.")];
  }

  count(name) {
    const d = this.data;
    if (name === "inbox") return (d.inbox ?? []).length;
    if (name === "done") return (d.done ?? []).length;
    if (name === "summaries") return 0;
    if (name === "prs") return d.prs?.review ?? (d.prs?.items?.length ?? 0);
    if (name === "issues") return d.issues?.open ?? (d.issues?.items?.length ?? 0);
    if (name === "kanban") return (d.kanban ?? []).length;
    return 0;
  }

  sideTabButton(t, name, label) {
    const on = this.sideTab === name;
    return h_flex()
      .id(`board-side-tab-${name}`)
      .px(8)
      .py(4)
      .rounded(5)
      .text_size(11.5)
      .text_color(on ? t.foreground : t.muted)
      .bg(on ? t.selected : t.chrome)
      .hover((s) => s.bg(on ? t.selected : t.hover))
      .cursor_pointer()
      .on_click((_e, cx) => {
        this.sideTab = name;
        cx.notify();
      })
      .child(label);
  }

  render(cx) {
    const t = theme();
    const full = Boolean(props()?.full) || Boolean(props()?.overlay);
    const d = this.data;
    const activeTotal = d.workers?.active ?? 0;
    const tabs = TABS.map(([name, label]) => this.tabButton(t, name, `${label}${this.count(name) ? ` ${this.count(name)}` : ""}`, full));

    if (full) {
      return v_flex().size_full().bg(t.popover).p(18).gap(10)
        .child(h_flex().flex_none().gap(8).items_center()
          .child(div().text_size(14).font_semibold().text_color(t.foreground).child(`BOARD · ${d.project ?? "-"}`))
          .child(div().text_size(11.5).text_color(t.muted).child(`${activeTotal} worker`))
          .child(div().flex_1())
          .child(h_flex().id("board-close").px(10).py(5).rounded(6).bg(t.surface).border(1).border_color(t.border).hover((s) => s.bg(t.hover)).cursor_pointer().on_click(() => closeOverlay(props().overlay)).child(div().text_size(12).text_color(t.foreground).child("Tutup"))))
        .child(h_flex().flex_none().gap(6).children(tabs))
        .child(v_flex().flex_1().gap(8).overflow_y_scrollbar().children(this.content(t, true)));
    }

    const inboxCount = (d.inbox ?? []).filter((item) => this.matchesActive(item)).length;
    const doneCount = (d.done ?? []).filter((item) => this.matchesActive(item)).length;
    const sideTabs = [
      this.sideTabButton(t, "inbox", `Perlu Izin${inboxCount ? ` ${inboxCount}` : ""}`),
      this.sideTabButton(t, "done", `Selesai${doneCount ? ` ${doneCount}` : ""}`),
    ];
    return v_flex().size_full().bg(t.chrome).border_l(1).border_color(t.border).p(10).gap(8)
      .child(h_flex().flex_none().items_center().gap(8)
        .child(div().text_size(11.5).font_semibold().text_color(t.dim).child("BOARD"))
        .child(div().flex_1())
        .child(div().text_size(11.5).text_color(t.muted).child(`${this.activeWorkers}/20 worker`)))
      .child(h_flex().flex_none().items_center().gap(8)
        .child(div().text_size(13).font_semibold().text_color(t.foreground).child(this.active?.name ?? this.active?.id ?? "-"))
        .child(div().flex_1())
        .when(Boolean(d.updatedAt), (el) => el.child(div().text_size(10.5).text_color(t.dim).child(String(d.updatedAt).slice(11, 16)))))
      .child(h_flex().flex_none().gap(4).children(sideTabs))
      .when(Boolean(this.error), (el) => el.child(div().text_size(10.5).text_color(t.dim).child("State belum ada / belum valid.")))
      .child(v_flex().flex_1().gap(6).overflow_y_scrollbar().children(this.content(t, false, this.sideTab)));
  }
}
