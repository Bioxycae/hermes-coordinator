import { View, div } from "gpui-kit";
import { v_flex, h_flex } from "gpui-base";
import { readTextFile, appHome, theme, run, window, checking } from "herdr";

const EMPTY = {
  project: "-",
  workers: { active: 0, max: 20 },
  inbox: [],
  prs: { review: 0, items: [] },
  issues: { open: 0, items: [] },
  kanban: [],
  summaries: [],
  updatedAt: "",
};

const TABS = [
  ["inbox", "Inbox"],
  ["summaries", "Ringkasan"],
  ["prs", "PR"],
  ["issues", "Issue"],
  ["kanban", "Kanban"],
];

const boardPath = () => `${appHome().replace(/\\/g, "/")}/data/coordinator-board.json`;

export default class CoordinatorBoard extends View {
  init(_props, cx) {
    this.data = EMPTY;
    this.tab = "inbox";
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
        const text = await readTextFile(boardPath());
        const parsed = JSON.parse(text);
        this.data = {
          ...EMPTY,
          ...parsed,
          workers: { ...EMPTY.workers, ...(parsed.workers ?? {}) },
          prs: { ...EMPTY.prs, ...(parsed.prs ?? {}) },
          issues: { ...EMPTY.issues, ...(parsed.issues ?? {}) },
        };
        this.error = null;
      } catch (e) {
        this.error = String(e?.message ?? e);
      }
      cx.notify();
    });
  }

  tabButton(t, name, label) {
    const on = this.tab === name;
    return h_flex()
      .id(`board-tab-${name}`)
      .px(8)
      .py(4)
      .rounded(5)
      .text_size(11.5)
      .text_color(on ? t.foreground : t.muted)
      .bg(on ? t.selected : t.chrome)
      .on_click((_e, cx) => {
        this.tab = name;
        cx.notify();
      })
      .child(label);
  }

  row(t, key, title, detail, address) {
    const clickable = Boolean(address);
    const el = v_flex()
      .id(`board-row-${key}`)
      .flex_none()
      .gap(2)
      .p(7)
      .rounded(6)
      .bg(t.surface)
      .border(1)
      .border_color(t.border)
      .when(clickable, (el) => el.hover((s) => s.bg(t.hover)).on_click(() => run("pane.focus", { terminal: address })))
      .child(div().text_size(12).text_color(t.foreground).child(title))
      .when(detail, (el) => el.child(div().text_size(11.5).text_color(t.muted).child(detail)));
    return el;
  }

  render(cx) {
    const t = theme();
    const d = this.data;
    const active = d.workers?.active ?? 0;
    const max = d.workers?.max ?? 20;
    const inbox = Array.isArray(d.inbox) ? d.inbox : [];
    const summaries = Array.isArray(d.summaries) ? d.summaries : [];
    const prs = d.prs ?? EMPTY.prs;
    const issues = d.issues ?? EMPTY.issues;
    const kanban = Array.isArray(d.kanban) ? d.kanban : [];
    const count = (name) => {
      if (name === "inbox") return inbox.length;
      if (name === "summaries") return summaries.length;
      if (name === "prs") return prs.review ?? (prs.items?.length ?? 0);
      if (name === "issues") return issues.open ?? (issues.items?.length ?? 0);
      if (name === "kanban") return kanban.length;
      return 0;
    };

    let body;
    if (this.tab === "inbox") {
      body = inbox.length
        ? inbox.map((item, i) => this.row(t, `inbox-${i}`, item.worker ? `${item.worker}${item.kind ? ` · ${item.kind}` : ""}` : (item.title ?? "Inbox"), item.text ?? item.detail ?? "", item.address))
        : [div().p(8).text_size(12).text_color(t.muted).child("Tidak ada yang perlu dijawab.")];
    } else if (this.tab === "summaries") {
      body = summaries.length
        ? summaries.map((item, i) => this.row(t, `sum-${i}`, item.worker ?? item.title ?? "Worker", item.text ?? item.summary ?? "", item.address))
        : [div().p(8).text_size(12).text_color(t.muted).child("Belum ada ringkasan worker.")];
    } else if (this.tab === "prs") {
      body = (prs.items ?? []).length
        ? prs.items.map((item, i) => this.row(t, `pr-${i}`, item.title ?? item.id ?? "PR", item.state ?? item.detail ?? "", item.address))
        : [div().p(8).text_size(12).text_color(t.muted).child(prs.review ? `${prs.review} PR perlu review.` : "Belum ada PR untuk project ini.")];
    } else if (this.tab === "issues") {
      body = (issues.items ?? []).length
        ? issues.items.map((item, i) => this.row(t, `issue-${i}`, item.title ?? item.id ?? "Issue", item.state ?? item.detail ?? "", item.address))
        : [div().p(8).text_size(12).text_color(t.muted).child(issues.open ? `${issues.open} issue terbuka.` : "Belum ada issue untuk project ini.")];
    } else {
      body = kanban.length
        ? kanban.map((item, i) => this.row(t, `kanban-${i}`, item.title ?? item.column ?? "Kanban", item.detail ?? item.text ?? "", item.address))
        : [div().p(8).text_size(12).text_color(t.muted).child("Belum ada data kanban.")];
    }

    return v_flex()
      .size_full()
      .bg(t.chrome)
      .border_l(1)
      .border_color(t.border)
      .p(10)
      .gap(8)
      .child(
        h_flex().flex_none().items_center().gap(8)
          .child(div().text_size(11.5).font_semibold().text_color(t.dim).child("BOARD"))
          .child(div().flex_1())
          .child(div().text_size(11.5).text_color(t.muted).child(`${active}/${max} worker`))
      )
      .child(
        h_flex().flex_none().items_center().gap(8)
          .child(div().text_size(13).font_semibold().text_color(t.foreground).child(d.project ?? "-"))
          .child(div().flex_1())
          .when(Boolean(d.updatedAt), (el) => el.child(div().text_size(10.5).text_color(t.dim).child(String(d.updatedAt).slice(11, 16))))
      )
      .child(h_flex().flex_none().gap(4).children(TABS.map(([name, label]) => this.tabButton(t, name, `${label}${count(name) ? ` ${count(name)}` : ""}`))))
      .when(Boolean(this.error), (el) => el.child(div().text_size(10.5).text_color(t.dim).child("State belum ada / belum valid.")))
      .child(v_flex().flex_1().gap(6).overflow_y_scrollbar().children(body));
  }
}
