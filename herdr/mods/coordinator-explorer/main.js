import { View, div, svg } from "gpui-kit";
import { readdir } from "fs/promises";
import { v_flex, h_flex } from "gpui-base";
import { readTextFile, writeTextFile, pickFolder, appHome, theme, run, window, checking, focused, layout, spaces } from "herdr";

const findNode = (node, id) => {
  if (node?.id === id) return node;
  for (const child of node?.children ?? []) {
    const hit = findNode(child, id);
    if (hit) return hit;
  }
  return null;
};
const narrow = () => (findNode(layout(), "sidebar")?.size?.px ?? Infinity) < 160;
const EMPTY = { active: null, projects: [], chats: [], collapsed: [] };
const norm = (p) => String(p ?? "").replace(/\\/g, "/").replace(/\/+$/, "").toLowerCase();
const projectsPath = () => `${appHome().replace(/\\/g, "/")}/data/coordinator-projects.json`;
const approvalsPath = () => `${appHome().replace(/\\/g, "/")}/data/approvals`;
const STATUS_COLOR = (t, status) => {
  if (status === "working") return t.working;
  if (status === "blocked") return t.blocked;
  if (status === "done") return t.done;
  return t.dim;
};

export default class CoordinatorExplorer extends View {
  init(_props, cx) {
    this.data = EMPTY;
    this.raw = "";
    this.error = null;
    this.approvals = [];
    this.collapsed = new Set();
    this.collapsedReady = false;
    if (checking()) return;
    this.refresh(cx);
    cx.timer.every(1500, (cx) => {
      const w = window();
      if (!this.writing && (!w || w.visible !== false)) this.refresh(cx);
    });
  }

  refresh(cx) {
    cx.spawn(async (cx) => {
      try {
        const text = await readTextFile(projectsPath());
        const parsed = JSON.parse(text || "{}");
        this.raw = text || "";
        this.data = { ...EMPTY, ...parsed, projects: Array.isArray(parsed.projects) ? parsed.projects : [] };
        const saved = Array.isArray(parsed.collapsed) ? parsed.collapsed : null;
        this.collapsed = saved ? new Set(saved) : new Set(this.data.projects.filter((p) => p.id !== this.data.active).map((p) => p.id));
        this.collapsedReady = true;
        try {
          const names = await readdir(approvalsPath());
          const items = [];
          for (const name of names) {
            if (!name.endsWith(".json")) continue;
            try {
              const raw = await readTextFile(`${approvalsPath()}/${name}`);
              const item = JSON.parse(raw || "null");
              if (item && item.request_id) items.push(item);
            } catch (_e) {}
          }
          this.approvals = items;
        } catch (_e) {
          this.approvals = [];
        }
        this.error = null;
      } catch (e) {
        this.error = String(e?.message ?? e);
      }
      cx.notify();
    });
  }

  persist(cx) {
    const payload = { ...this.data, collapsed: Array.from(this.collapsed) };
    this.data = payload;
    const text = JSON.stringify(payload, null, 2);
    this.writing = true;
    cx.spawn(async (cx) => {
      try {
        try {
          await writeTextFile(projectsPath(), text, this.raw);
          this.raw = text;
        } catch (_stale) {
          const currentText = (await readTextFile(projectsPath())) ?? "";
          let current = {};
          try { current = JSON.parse(currentText || "{}"); } catch (_e) { current = {}; }
          const merged = { ...current, active: payload.active, projects: payload.projects, chats: payload.chats, collapsed: payload.collapsed };
          const next = JSON.stringify(merged, null, 2);
          await writeTextFile(projectsPath(), next, currentText || null);
          this.raw = next;
          this.data = { ...EMPTY, ...merged, projects: Array.isArray(merged.projects) ? merged.projects : [], chats: Array.isArray(merged.chats) ? merged.chats : [] };
        }
      } catch (e) {
        this.error = String(e?.message ?? e);
      } finally {
        this.writing = false;
        cx.notify();
      }
    });
  }

  selectProject(project, cx) {
    this.data = { ...this.data, active: project.id };
    this.collapsed.delete(project.id);
    this.persist(cx);
    cx.notify();
  }

  toggleProject(project, cx) {
    if (this.collapsed.has(project.id)) this.collapsed.delete(project.id);
    else this.collapsed.add(project.id);
    this.persist(cx);
    cx.notify();
  }

  toggleChats(cx) {
    if (this.collapsed.has("__chats__")) this.collapsed.delete("__chats__");
    else this.collapsed.add("__chats__");
    this.persist(cx);
    cx.notify();
  }

  closeTab(tab) {
    if (!tab) return;
    const live = spaces().flatMap((s) => s.tabs ?? []).some((t) => t.id === tab);
    if (!live) return;
    try {
      const pending = run("tab.close", { id: tab, confirmed: true });
      if (pending?.catch) pending.catch(() => {});
    } catch (_e) {
      // The session may already be gone; registry cleanup still proceeds.
    }
  }

  closeWorker(project, worker, cx) {
    this.closeTab(worker.tab);
    const projects = (this.data.projects ?? []).map((p) => p.id === project.id
      ? { ...p, workers: (p.workers ?? []).filter((w) => w.name !== worker.name) }
      : p);
    this.data = { ...this.data, projects };
    this.persist(cx);
    cx.notify();
  }

  closeChat(chat, cx) {
    this.closeTab(chat.tab);
    const chats = (this.data.chats ?? []).filter((c) => c.name !== chat.name);
    this.data = { ...this.data, chats };
    this.persist(cx);
    cx.notify();
  }

  closeButton(t, id, onClose) {
    return h_flex().id(id).size(18).flex_none().items_center().justify_center().rounded(4).hover((s) => s.bg(t.hover)).cursor_pointer().tooltip("Tutup sesi")
      .on_click((e, cx) => { cx.stop_propagation(); onClose(cx); })
      .child(svg("mods/workspace-chrome/x.svg").size(9).text_color(t.dim));
  }

  pickProject(cx) {
    cx.spawn(async (cx) => {
      try {
        const picked = await pickFolder({ prompt: "Pilih folder project" });
        if (!picked) return;
        const folder = String(picked).replace(/\\/g, "/").replace(/\/+$/, "");
        const name = folder.split("/").filter(Boolean).pop() || "project";
        let id = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "project";
        let projects = Array.isArray(this.data.projects) ? [...this.data.projects] : [];
        let existing = projects.find((p) => norm(p.folder) === norm(folder));
        if (!existing) {
          const base = id;
          let n = 2;
          while (projects.some((p) => p.id === id)) id = `${base}-${n++}`;
          existing = { id, name, folder, workers: [] };
          projects.push(existing);
        }
        this.data = { ...this.data, active: existing.id, projects };
        this.collapsed.delete(existing.id);
        this.persist(cx);
        cx.notify();
      } catch (_e) {
        // Picker cancelled or write failed; leave the current project alone.
      }
    });
  }

  pendingFor(project, worker) {
    const sessionId = String(worker.sessionId ?? worker.session_id ?? "");
    return this.approvals.some((a) => {
      if (a.kind && a.kind !== "approval") return false;
      if (sessionId && a.session_id && String(a.session_id) !== sessionId) return false;
      return norm(a.cwd) === norm(project.folder) || (worker.folder && norm(a.cwd) === norm(worker.folder));
    });
  }

  projectRow(t, project, cx) {
    const active = this.data.active === project.id;
    const expanded = !this.collapsed.has(project.id);
    const count = Array.isArray(project.workers) ? project.workers.length : 0;
    const pending = this.approvals.some((a) => norm(a.cwd) === norm(project.folder));
    return h_flex()
      .id(`project-${project.id}`)
      .flex_none()
      .h(30)
      .gap(5)
      .px(5)
      .rounded(6)
      .items_center()
      .bg(active ? t.selected : t.chrome)
      .hover((s) => s.bg(active ? t.selected : t.hover))
      .cursor_pointer()
      .on_click((_e, cx) => this.selectProject(project, cx))
      .child(h_flex().id(`project-toggle-${project.id}`).size(18).items_center().justify_center().rounded(4).hover((s) => s.bg(t.hover)).cursor_pointer().on_click((e, cx) => { cx.stop_propagation(); this.toggleProject(project, cx); }).child(svg(`mods/workspace-chrome/chevron-${expanded ? "down" : "right"}.svg`).size(10).text_color(active ? t.foreground : t.dim)))
      .child(svg("mods/workspace-chrome/folder.svg").size(14).text_color(active ? t.foreground : t.muted))
      .child(div().flex_1().text_size(13).text_color(active ? t.foreground : t.muted).truncate().child(project.name ?? project.id))
      .when(pending, (el) => el.child(div().size(6).rounded(3).bg(t.blocked)))
      .when(count > 0, (el) => el.child(div().text_size(10.5).text_color(t.dim).child(String(count))));
  }

  workerRow(t, project, worker, index) {
    const address = worker.terminal ?? worker.address ?? null;
    const clickable = Boolean(address);
    const active = address && focused()?.terminal === address;
    const status = this.pendingFor(project, worker) ? "blocked" : (worker.status ?? "idle");
    const iconColor = status === "blocked" ? t.blocked : status === "working" ? t.working : status === "done" ? t.done : (active ? t.foreground : t.muted);
    return h_flex()
      .id(`worker-${project.id}-${index}`)
      .flex_none()
      .h(26)
      .ml(24)
      .gap(6)
      .px(8)
      .rounded(5)
      .items_center()
      .when(active, (el) => el.bg(t.selected))
      .when(clickable, (el) => el.hover((s) => s.bg(active ? t.selected : t.hover)).cursor_pointer().on_click((_e, cx) => { run("pane.focus", { terminal: address }); cx.notify(); }))
      .child(svg("mods/workspace-chrome/terminal.svg").size(12).text_color(iconColor))
      .child(div().flex_1().text_size(12).text_color(active ? t.foreground : clickable ? t.muted : t.dim).truncate().child(worker.name ?? "worker"))
      .child(this.closeButton(t, `worker-close-${project.id}-${index}`, (cx) => this.closeWorker(project, worker, cx)));
  }

  renderRail(t, cx) {
    const projects = this.data.projects ?? [];
    return v_flex().size_full().bg(t.chrome).items_center().gap(2).overflow_hidden()
      .child(h_flex().flex_none().h(35).items_center().justify_center()
        .child(h_flex().id("explorer-add").size(26).items_center().justify_center().rounded(5).hover((s) => s.bg(t.hover)).cursor_pointer().tooltip("Tambah folder project").on_click((_e, cx) => this.pickProject(cx)).child(svg("mods/workspace-chrome/plus.svg").size(13).text_color(t.muted))))
      .child(v_flex().flex_1().gap(4).items_center().overflow_y_scrollbar().children(
        projects.map((project) => {
          const active = this.data.active === project.id;
          const pending = this.approvals.some((a) => norm(a.cwd) === norm(project.folder));
          const count = Array.isArray(project.workers) ? project.workers.length : 0;
          return h_flex().id(`project-rail-${project.id}`).flex_none().relative().size(30).items_center().justify_center().rounded(6)
            .bg(active ? t.selected : t.chrome)
            .hover((s) => s.bg(active ? t.selected : t.hover))
            .cursor_pointer()
            .tooltip(`${project.name ?? project.id}${count ? ` · ${count} worker` : ""}`)
            .on_click((_e, cx) => this.selectProject(project, cx))
            .child(svg("mods/workspace-chrome/folder.svg").size(15).text_color(active ? t.foreground : t.muted))
            .when(pending, (el) => el.child(div().absolute().top(3).right(3).size(5).rounded(3).bg(t.blocked)));
        })
      ));
  }

  chatRow(t, chat, index) {
    const address = chat.terminal ?? chat.address ?? null;
    const clickable = Boolean(address);
    const active = address && focused()?.terminal === address;
    const status = chat.status ?? "idle";
    const iconColor = status === "blocked" ? t.blocked : status === "working" ? t.working : status === "done" ? t.done : (active ? t.foreground : t.muted);
    return h_flex()
      .id(`chat-${index}`)
      .flex_none()
      .h(26)
      .gap(6)
      .px(8)
      .rounded(5)
      .items_center()
      .when(active, (el) => el.bg(t.selected))
      .when(clickable, (el) => el.hover((s) => s.bg(active ? t.selected : t.hover)).cursor_pointer().on_click((_e, cx) => { run("pane.focus", { terminal: address }); cx.notify(); }))
      .child(svg("mods/workspace-chrome/terminal.svg").size(12).text_color(iconColor))
      .child(div().flex_1().text_size(12).text_color(active ? t.foreground : clickable ? t.muted : t.dim).truncate().child(chat.name ?? "chat"))
      .child(this.closeButton(t, `chat-close-${index}`, (cx) => this.closeChat(chat, cx)));
  }

  render(cx) {
    const t = theme();
    if (narrow()) return this.renderRail(t, cx);
    const projects = this.data.projects ?? [];
    const chats = Array.isArray(this.data.chats) ? this.data.chats : [];
    const chatsOpen = !this.collapsed.has("__chats__");
    const rows = [];
    for (const project of projects) {
      rows.push(this.projectRow(t, project, cx));
      if (!this.collapsed.has(project.id)) {
        const workers = Array.isArray(project.workers) ? project.workers : [];
        if (workers.length) {
          workers.forEach((worker, i) => rows.push(this.workerRow(t, project, worker, i)));
        } else {
          rows.push(h_flex().flex_none().h(24).ml(24).items_center().child(div().text_size(11.5).text_color(t.dim).child("Belum ada worker")));
        }
      }
    }
    rows.push(h_flex().flex_none().px(6).py(3).child(div().flex_1().h(1).bg(t.border)));
    rows.push(h_flex().id("chats-header").flex_none().h(28).px(6).gap(5).items_center().rounded(6)
      .hover((s) => s.bg(t.hover))
      .cursor_pointer()
      .on_click((_e, cx) => this.toggleChats(cx))
      .child(h_flex().id("chats-toggle").size(18).items_center().justify_center().rounded(4).child(svg(`mods/workspace-chrome/chevron-${chatsOpen ? "down" : "right"}.svg`).size(10).text_color(t.dim)))
      .child(div().flex_1().text_size(11).font_semibold().text_color(t.dim).child("CHAT BIASA"))
      .when(chats.length > 0, (el) => el.child(div().text_size(10.5).text_color(t.dim).child(String(chats.length)))));
    if (chatsOpen) {
      if (chats.length) {
        chats.forEach((chat, i) => rows.push(this.chatRow(t, chat, i)));
      } else {
        rows.push(h_flex().flex_none().h(24).ml(24).items_center().child(div().text_size(11.5).text_color(t.dim).child("Belum ada chat")));
      }
    }
    return v_flex()
      .size_full()
      .bg(t.chrome)
      .gap(2)
      .child(
        h_flex().flex_none().h(35).px(10).items_center().gap(6)
          .child(div().text_size(11.5).font_semibold().text_color(t.dim).child("EXPLORER"))
          .child(div().flex_1())
          .child(h_flex().id("explorer-add").size(24).items_center().justify_center().rounded(5).hover((s) => s.bg(t.hover)).cursor_pointer().tooltip("Tambah folder project").on_click((_e, cx) => this.pickProject(cx)).child(svg("mods/workspace-chrome/plus.svg").size(13).text_color(t.muted)))
          .child(div().text_size(10.5).text_color(t.dim).child(`${projects.length}`))
      )
      .child(
        v_flex().flex_1().gap(2).px(6).overflow_y_scrollbar().children(
          rows.length ? rows : [div().p(8).text_size(12).text_color(t.muted).child("Belum ada project.")]
        )
      );
  }
}
