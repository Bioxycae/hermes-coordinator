import { View, div, svg } from "gpui-kit";
import { readdir } from "fs/promises";
import { h_flex } from "gpui-base";
import { spaces, theme, focused, window, run, readTextFile, appHome, openOverlay, checking } from "herdr";

const boardFile = () => `${appHome().replace(/\\/g, "/")}/data/coordinator-board.json`;
const approvalsDir = () => `${appHome().replace(/\\/g, "/")}/data/approvals`;

export default class CoordinatorTabBar extends View {
  init(_props, cx) {
    this.counts = {};
    if (checking()) return;
    this.refreshCounts(cx);
    cx.timer.every(2000, (cx) => this.refreshCounts(cx));
  }

  refreshCounts(cx) {
    cx.spawn(async (cx) => {
      try {
        const b = JSON.parse(await readTextFile(boardFile()));
        let approvals = 0;
        try { approvals = (await readdir(approvalsDir())).filter((n) => n.endsWith(".json")).length; } catch (_e) {}
        this.counts = {
          inbox: (b.inbox ?? []).length + approvals,
          prs: b.prs?.review ?? (b.prs?.items?.length ?? 0),
          issues: b.issues?.open ?? (b.issues?.items?.length ?? 0),
          kanban: (b.kanban ?? []).length,
        };
      } catch (_e) {
        this.counts = {};
      }
      cx.notify();
    });
  }

  globalButton(t, id, label, tab, count) {
    return h_flex().id(id).px(8).h(26).items_center().rounded(5).hover((s) => s.bg(t.hover))
      .cursor_pointer()
      .tooltip(`Buka ${label} global`)
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(() => openOverlay({
        mod: "coordinator-board",
        kind: "dialog",
        width: 920,
        height: 700,
        props: { full: true, tab },
      }))
      .child(div().text_size(11.5).text_color(count ? t.foreground : t.muted).child(count ? `${label} ${count}` : label));
  }

  shellButton(t, id, icon, action) {
    return h_flex().id(id).size(28).items_center().justify_center().rounded(5).hover((s) => s.bg(t.hover))
      .cursor_pointer()
      .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
      .on_click(action)
      .child(svg(`mods/workspace-chrome/${icon}.svg`).size(13).text_color(t.muted));
  }

  render() {
    const t = theme();
    const allTabs = spaces().flatMap((s) => s.tabs ?? []);
    const coordTab = allTabs.find((x) => x.name === "coordinator") ?? null;
    const dot = coordTab?.status === "blocked" ? t.blocked : coordTab?.status === "working" ? t.working : t.done;
    const isMac = window()?.platform === "macos";
    const c = this.counts ?? {};
    return h_flex()
      .size_full()
      .px(12)
      .gap(8)
      .items_center()
      .bg(t.chrome)
      .border_b(1)
      .border_color(t.border)
      .child(div().text_size(11).text_color(t.dim).child(">_"))
      .child(h_flex().id("top-coordinator").flex_none().gap(6).items_center().px(10).h(27).rounded(6).bg(t.selected)
        .hover((s) => s.bg(t.hover))
        .cursor_pointer()
        .tooltip("Kembali ke sesi coordinator")
        .on_mouse_down("left", (_e, cx) => cx.stop_propagation())
        .on_click(() => { if (coordTab) run("tab.select", { id: coordTab.id }); })
        .child(div().size(6).rounded(3).bg(dot))
        .child(div().text_size(12.5).text_color(t.foreground).child("coordinator")))
      .child(div().flex_1())
      .child(this.globalButton(t, "top-inbox", "Inbox", "inbox", c.inbox))
      .child(this.globalButton(t, "top-ringkasan", "Ringkasan", "summaries", 0))
      .child(this.globalButton(t, "top-pr", "PR", "prs", c.prs))
      .child(this.globalButton(t, "top-issue", "Issue", "issues", c.issues))
      .child(this.globalButton(t, "top-kanban", "Kanban", "kanban", c.kanban))
      .child(div().size(1).h(18).bg(t.border))
      .when(!isMac, (el) => el
        .child(this.shellButton(t, "win-min", "minus", () => run("window.minimize")))
        .child(this.shellButton(t, "win-max", "square", () => run("window.maximize")))
        .child(this.shellButton(t, "win-close", "x", () => run("window.close"))));
  }
}
