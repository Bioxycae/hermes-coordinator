import { View, div, svg } from "gpui-kit";
import { h_flex } from "gpui-base";
import { spaces, theme, focused, window, run } from "herdr";

export default class CoordinatorTabBar extends View {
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
      .when(!isMac, (el) => el
        .child(this.shellButton(t, "win-min", "minus", () => run("window.minimize")))
        .child(this.shellButton(t, "win-max", "square", () => run("window.maximize")))
        .child(this.shellButton(t, "win-close", "x", () => run("window.close"))));
  }
}
