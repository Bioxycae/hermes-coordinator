import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { spaces, theme, focused, window, run, readTextFile, appHome, openOverlay, checking } from "herdr";

const boardFile = () => `${appHome().replace(/\\/g, "/")}/data/coordinator-board.json`;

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
        this.counts = {
          inbox: (b.inbox ?? []).length,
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
    const space = spaces().find((s) => s.active) ?? spaces().find((s) => s.id === focused()?.space);
    const tab = space?.tabs?.find((x) => x.active) ?? space?.tabs?.[0];
    const name = tab?.name || "coordinator";
    const status = tab?.status;
    const dot = status === "working" ? t.working : status === "blocked" ? t.blocked : status === "done" ? t.done : t.dim;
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
      .child(h_flex().flex_none().gap(6).items_center().px(10).h(27).rounded(6).bg(t.selected)
        .child(div().size(6).rounded(3).bg(dot))
        .child(div().text_size(12.5).text_color(t.foreground).child(name)))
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
