import { View, div, svg } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { readTextFile, writeTextFile, pickFolder, appHome, theme, run, window, checking } from "herdr";

const EMPTY = { active: null, projects: [] };
const projectsPath = () => `${appHome().replace(/\\/g, "/")}/data/coordinator-projects.json`;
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
    if (checking()) return;
    this.refresh(cx);
    cx.timer.every(2000, (cx) => {
      const w = window();
      if (!w || w.visible !== false) this.refresh(cx);
    });
  }

  refresh(cx) {
    cx.spawn(async (cx) => {
      try {
        const text = await readTextFile(projectsPath());
        const parsed = JSON.parse(text);
        this.raw = text;
        this.data = { ...EMPTY, ...parsed, projects: Array.isArray(parsed.projects) ? parsed.projects : [] };
        this.error = null;
      } catch (e) {
        this.error = String(e?.message ?? e);
      }
      cx.notify();
    });
  }

  selectProject(project, cx) {
    this.data = { ...this.data, active: project.id };
    cx.notify();
    const next = JSON.stringify(this.data, null, 2);
    cx.spawn(async () => {
      try {
        await writeTextFile(projectsPath(), next);
      } catch (_e) {
        // Keep the click responsive; the next poll will report a write problem.
      }
    });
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
        let existing = projects.find((p) => String(p.folder ?? "").replace(/\\/g, "/").replace(/\/+$/, "") === folder);
        if (!existing) {
          const base = id;
          let n = 2;
          while (projects.some((p) => p.id === id)) id = `${base}-${n++}`;
          existing = { id, name, folder, workers: [] };
          projects.push(existing);
        }
        this.data = { ...this.data, active: existing.id, projects };
        await writeTextFile(projectsPath(), JSON.stringify(this.data, null, 2));
        cx.notify();
      } catch (_e) {
        // Picker cancelled or write failed; leave the current project alone.
      }
    });
  }

  projectRow(t, project, cx) {
    const active = this.data.active === project.id;
    const count = Array.isArray(project.workers) ? project.workers.length : 0;
    return h_flex()
      .id(`project-${project.id}`)
      .flex_none()
      .h(30)
      .gap(7)
      .px(8)
      .rounded(6)
      .items_center()
      .bg(active ? t.selected : t.chrome)
      .hover((s) => s.bg(active ? t.selected : t.hover))
      .cursor_pointer()
      .on_click((_e, cx) => this.selectProject(project, cx))
      .child(svg("mods/workspace-chrome/folder.svg").size(14).text_color(active ? t.foreground : t.muted))
      .child(div().flex_1().text_size(13).text_color(active ? t.foreground : t.muted).truncate().child(project.name ?? project.id))
      .when(count > 0, (el) => el.child(div().text_size(10.5).text_color(t.dim).child(String(count))));
  }

  workerRow(t, project, worker, index) {
    const address = worker.address ?? null;
    const clickable = Boolean(address);
    return h_flex()
      .id(`worker-${project.id}-${index}`)
      .flex_none()
      .h(26)
      .ml(20)
      .gap(6)
      .px(8)
      .rounded(5)
      .items_center()
      .when(clickable, (el) => el.hover((s) => s.bg(t.hover)).cursor_pointer().on_click(() => run("terminal.peek", { terminal: address })))
      .child(div().size(6).rounded(3).bg(STATUS_COLOR(t, worker.status)))
      .child(div().flex_1().text_size(12).text_color(clickable ? t.muted : t.dim).truncate().child(worker.name ?? "worker"));
  }

  render(cx) {
    const t = theme();
    const projects = this.data.projects ?? [];
    const rows = [];
    for (const project of projects) {
      rows.push(this.projectRow(t, project, cx));
      if (this.data.active === project.id) {
        const workers = Array.isArray(project.workers) ? project.workers : [];
        if (workers.length) {
          workers.forEach((worker, i) => rows.push(this.workerRow(t, project, worker, i)));
        } else {
          rows.push(h_flex().flex_none().h(24).ml(24).items_center().child(div().text_size(11.5).text_color(t.dim).child("Belum ada worker")));
        }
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
