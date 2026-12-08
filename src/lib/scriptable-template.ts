/**
 * Generates a single ready-to-paste iOS Scriptable JavaScript file
 * supporting Lock Screen (accessoryRectangular) and Home Screen (small/medium/large)
 * native widgets with automatic Notion sync and NOW-hidden privacy filtering.
 */
export function buildScriptableCode(options: {
  origin: string;
  token: string;
}): string {
  const apiUrl = `${options.origin}/api/widget-data?nowOnly=1${options.token ? `&secret=${options.token}` : ""}`;
  const diaryOrigin = options.origin;

  return `// 나의 다이어리 — iOS 네이티브 위젯 (Scriptable 100% 무료)
// [잠금화면 매개변수]
//   today     : 오늘 일정 · 남은 할 일 1~3번 (잠금화면 기본값)
//   upcoming  : 앞으로 7일간 미완료 일정·할 일 1~3번 (날짜+제목)
//   upcoming2 : 앞으로 7일간 미완료 일정·할 일 4~6번 (오른쪽 칸에 나란히 배치해 총 6개 표시!)
//   week      : 이번 주 7일 미니 표 (월/일 시작 다이어리 자동 동기화)
// [홈 화면(바탕화면) 매개변수 3종 + 보너스]
//   today    : 오늘 일정 · 할 일 + 하단 루틴 컴팩트 요약
//   week     : 이번 주 7일 가로 표 (일자별 최대 5개 컬러 칩, 홈 화면 기본값)
//   month    : 이번 달 캘린더 표 (4~5주 자동 조절)
//   (보너스) priority : 우선순위 4분면 / habits : 주간 해빗 6개
// * NOW 숨김 항목은 자동 제외되어 회사에서도 안전하게 사용할 수 있습니다.

const API_URL = "${apiUrl}";
const DIARY_URL = "${diaryOrigin}";

const family = config.widgetFamily || "medium";
const rawParam = (args.widgetParameter || "").trim().toLowerCase();
const isLock = family === "accessoryRectangular" || family === "accessoryInline" || family === "accessoryCircular";
const mode = rawParam || (isLock ? "today" : "week");

const BG = Color.dynamic(new Color("#FFFFFF"), new Color("#111622"));
const CARD = Color.dynamic(new Color("#F4F6FA"), new Color("#1B2335"));
const TEXT = Color.dynamic(new Color("#111827"), new Color("#F8FAFC"));
const SUB = Color.dynamic(new Color("#64748B"), new Color("#94A3B8"));
const ACCENT = Color.dynamic(new Color("#0F172A"), new Color("#FFFFFF"));
const ACCENT_INV = Color.dynamic(new Color("#FFFFFF"), new Color("#0F172A"));

function chipColor(cat) {
  if (cat === "업무") return new Color("#3B82F6");
  if (cat === "공부") return new Color("#10B981");
  if (cat === "개인") return new Color("#F43F5E");
  return new Color("#8B5CF6");
}

function cut(s, n) {
  const t = String(s || "").trim();
  return t.length > n ? t.slice(0, n - 1) + "…" : t;
}

async function fetchData() {
  const req = new Request(API_URL);
  req.timeoutInterval = 15;
  return await req.loadJSON();
}

function deepLinkFor(m) {
  if (m === "month") return DIARY_URL + "/?tab=calendar&view=month";
  if (m === "priority") return DIARY_URL + "/?tab=projects&view=priority";
  if (m === "habits") return DIARY_URL + "/?tab=calendar&view=week";
  return DIARY_URL + "/?tab=calendar&view=week";
}

function buildLockWidget(w, data, m) {
  w.url = deepLinkFor(m);
  const stack = w.addStack();
  stack.layoutVertically();
  stack.spacing = 2;

  // 2. upcoming / upcoming2: 앞으로 7일간 미완료 일정·할 일 (1~3번 / 4~6번)
  if (m === "upcoming" || m === "upcoming2") {
    const list = data.upcoming7Days || [];
    const slice = m === "upcoming2" ? list.slice(3, 6) : list.slice(0, 3);
    if (slice.length === 0) {
      const h = stack.addText(m === "upcoming2" ? "앞으로 7일 (계속)" : "앞으로 7일");
      h.font = Font.boldSystemFont(11);
      const t = stack.addText(m === "upcoming2" ? "추가 예정 없음" : "남은 일정·할 일 모두 완료!");
      t.font = Font.systemFont(11);
      return;
    }
    for (const it of slice) {
      const prefix = it.date === data.today ? "오늘 " : it.dayNum + "(" + it.weekday + ") ";
      const mark = it.type === "task" && it.status === "진행 중" ? "▶" : "";
      const line = stack.addText(cut(prefix + mark + it.title, 19));
      line.font = Font.mediumSystemFont(11);
      line.lineLimit = 1;
    }
    return;
  }

  // 3. week: 이번 주 7일(일~토/월~일 동기화) 미니 표
  if (m === "week") {
    const row = stack.addStack();
    row.layoutHorizontally();
    row.spacing = 3;
    for (const d of data.weekGrid || []) {
      const col = row.addStack();
      col.layoutVertically();
      col.centerAlignContent();
      col.spacing = 1;
      const wd = col.addText(d.weekday);
      wd.font = Font.systemFont(9);
      const num = col.addText(d.isToday ? "[" + d.dayNum + "]" : String(d.dayNum));
      num.font = d.isToday ? Font.boldSystemFont(10) : Font.mediumSystemFont(10);
      const cnt = d.total > 0 ? "•".repeat(Math.min(3, d.total)) : "-";
      const dot = col.addText(cnt);
      dot.font = Font.boldSystemFont(9);
    }
    return;
  }

  // 1. 기본(today): 오늘 일정 + 남은 할 일만 최대 3줄
  const lines = [];
  for (const e of data.todayEvents || []) {
    if (e.done) continue;
    lines.push((e.startTime ? e.startTime + " " : "") + e.title);
  }
  for (const t of data.todayTasks || []) {
    if (t.status === "완료") continue;
    const mark = t.status === "진행 중" ? "▶ " : "☐ ";
    lines.push(mark + t.title);
  }
  if (lines.length === 0) {
    const h = stack.addText(data.todayLabel);
    h.font = Font.boldSystemFont(11);
    const empty = stack.addText("오늘 일정·할 일 완료!");
    empty.font = Font.systemFont(11);
  } else {
    for (const s of lines.slice(0, 3)) {
      const line = stack.addText(cut(s, 19));
      line.font = Font.mediumSystemFont(11);
      line.lineLimit = 1;
    }
  }
}

function buildWeekStripHome(w, data) {
  w.url = deepLinkFor("week");
  const isLarge = family === "large";
  const maxPerDay = isLarge ? 5 : 4;

  const top = w.addStack();
  top.centerAlignContent();
  const title = top.addText("이번 주 일정 · 할 일");
  title.font = Font.boldSystemFont(13);
  title.textColor = TEXT;
  top.addSpacer();
  const sub = top.addText(data.todayLabel || "");
  sub.font = Font.mediumSystemFont(11);
  sub.textColor = SUB;
  w.addSpacer(8);

  const row = w.addStack();
  row.layoutHorizontally();
  row.spacing = 4;

  for (const d of data.weekGrid || []) {
    const col = row.addStack();
    col.layoutVertically();
    col.centerAlignContent();
    col.spacing = 3;
    col.size = new Size(0, 0);

    const wd = col.addText(d.weekday);
    wd.font = Font.semiboldSystemFont(10);
    wd.textColor = d.isToday ? new Color("#3B82F6") : SUB;

    const badge = col.addStack();
    badge.size = new Size(22, 22);
    badge.cornerRadius = 11;
    badge.centerAlignContent();
    if (d.isToday) badge.backgroundColor = ACCENT;
    const num = badge.addText(String(d.dayNum));
    num.font = Font.boldSystemFont(11);
    num.textColor = d.isToday ? ACCENT_INV : TEXT;

    col.addSpacer(2);

    const items = (d.items || []).slice(0, maxPerDay);
    for (const it of items) {
      const chip = col.addStack();
      chip.backgroundColor = chipColor(it.category);
      chip.cornerRadius = 4;
      chip.setPadding(2, 3, 2, 3);
      chip.size = new Size(42, 0);
      const txt = chip.addText(cut(it.title, 4));
      txt.font = Font.boldSystemFont(9);
      txt.textColor = new Color("#FFFFFF");
      txt.lineLimit = 1;
    }
    if ((d.total || 0) > maxPerDay) {
      const more = col.addText("+" + (d.total - maxPerDay));
      more.font = Font.mediumSystemFont(9);
      more.textColor = SUB;
    }
    col.addSpacer();
  }
}

function buildTodayHome(w, data) {
  w.url = deepLinkFor("today");
  const isLarge = family === "large";
  const top = w.addStack();
  const title = top.addText("오늘 일정 · 할 일");
  title.font = Font.boldSystemFont(14);
  title.textColor = TEXT;
  top.addSpacer();
  const sub = top.addText(data.todayLabel || "");
  sub.font = Font.mediumSystemFont(11);
  sub.textColor = SUB;
  w.addSpacer(8);

  const list = [];
  for (const e of data.todayEvents || []) {
    list.push({ mark: "●", color: chipColor(e.category), text: (e.startTime ? e.startTime + " " : "") + e.title, done: e.done });
  }
  for (const t of data.todayTasks || []) {
    const done = t.status === "완료";
    const mark = done ? "✓" : t.status === "진행 중" ? "▶" : "☐";
    list.push({ mark, color: done ? SUB : t.status === "진행 중" ? new Color("#0EA5E9") : TEXT, text: t.title, done });
  }

  const limit = isLarge ? 10 : family === "medium" ? 4 : 3;
  if (list.length === 0) {
    const empty = w.addText("오늘 예정된 일정·할 일이 없습니다.");
    empty.font = Font.systemFont(12);
    empty.textColor = SUB;
  } else {
    for (const item of list.slice(0, limit)) {
      const r = w.addStack();
      r.centerAlignContent();
      r.spacing = 6;
      const m = r.addText(item.mark);
      m.font = Font.boldSystemFont(11);
      m.textColor = item.color;
      const txt = r.addText(cut(item.text, family === "small" ? 13 : 28));
      txt.font = Font.mediumSystemFont(12);
      txt.textColor = item.done ? SUB : TEXT;
      txt.lineLimit = 1;
      w.addSpacer(4);
    }
  }
  w.addSpacer();

  // 하단 컴팩트 루틴 요약 (비중 작게 1줄)
  const tr = data.todayRoutines;
  if (tr && tr.total > 0) {
    const foot = w.addStack();
    foot.backgroundColor = CARD;
    foot.cornerRadius = 8;
    foot.setPadding(4, 8, 4, 8);
    foot.centerAlignContent();
    foot.spacing = 6;
    const badge = foot.addText("루틴 " + tr.done + "/" + tr.total);
    badge.font = Font.boldSystemFont(10);
    badge.textColor = new Color("#10B981");
    const preview = (tr.items || [])
      .slice(0, family === "small" ? 2 : 4)
      .map((x) => (x.done ? "✓" : "○") + cut(x.title, 5))
      .join(" ");
    const rtxt = foot.addText(preview);
    rtxt.font = Font.systemFont(10);
    rtxt.textColor = SUB;
    rtxt.lineLimit = 1;
  }
}

function buildUpcomingHome(w, data) {
  w.url = deepLinkFor("week");
  const isLarge = family === "large";
  const top = w.addStack();
  const title = top.addText("앞으로 7일 미완료");
  title.font = Font.boldSystemFont(14);
  title.textColor = TEXT;
  top.addSpacer();
  const sub = top.addText(data.todayLabel || "");
  sub.font = Font.mediumSystemFont(11);
  sub.textColor = SUB;
  w.addSpacer(8);

  const list = data.upcoming7Days || [];
  const limit = isLarge ? 12 : family === "medium" ? 5 : 4;
  if (list.length === 0) {
    const e = w.addText("앞으로 7일간 남은 일정·할 일이 없습니다!");
    e.font = Font.systemFont(12);
    e.textColor = SUB;
  } else {
    for (const it of list.slice(0, limit)) {
      const r = w.addStack();
      r.centerAlignContent();
      r.spacing = 6;
      const dayLbl = r.addText(it.date === data.today ? "오늘" : it.dayNum + "(" + it.weekday + ")");
      dayLbl.font = Font.boldSystemFont(10);
      dayLbl.textColor = it.date === data.today ? new Color("#3B82F6") : SUB;
      const txt = r.addText(cut((it.startTime ? it.startTime + " " : "") + it.title, 24));
      txt.font = Font.mediumSystemFont(12);
      txt.textColor = TEXT;
      txt.lineLimit = 1;
      w.addSpacer(4);
    }
  }
  w.addSpacer();
}

function buildPriorityHome(w, data) {
  w.url = deepLinkFor("priority");
  const isLarge = family === "large";
  const maxRows = isLarge ? 5 : 2;
  const pr = data.priority || { q1: [], q2: [], q3: [], q4: [] };
  const quads = [
    { label: "실행", color: new Color("#EF4444"), items: pr.q1 || [] },
    { label: "계획", color: new Color("#3B82F6"), items: pr.q2 || [] },
    { label: "위임", color: new Color("#F59E0B"), items: pr.q3 || [] },
    { label: "기타", color: new Color("#10B981"), items: pr.q4 || [] },
  ];

  const makeRow = (a, b) => {
    const row = w.addStack();
    row.spacing = 8;
    for (const q of [a, b]) {
      const box = row.addStack();
      box.layoutVertically();
      box.backgroundColor = CARD;
      box.cornerRadius = 10;
      box.setPadding(8, 8, 8, 8);
      box.spacing = 3;
      const head = box.addText(q.label + " " + q.items.length);
      head.font = Font.boldSystemFont(11);
      head.textColor = q.color;
      if (q.items.length === 0) {
        const e = box.addText("-");
        e.font = Font.systemFont(10);
        e.textColor = SUB;
      } else {
        for (const t of q.items.slice(0, maxRows)) {
          const mark = t.status === "진행 중" ? "▶ " : "☐ ";
          const line = box.addText(mark + cut(t.title, 11));
          line.font = Font.mediumSystemFont(11);
          line.textColor = TEXT;
          line.lineLimit = 1;
        }
      }
      box.addSpacer();
    }
  };

  makeRow(quads[0], quads[1]);
  w.addSpacer(8);
  makeRow(quads[2], quads[3]);
}

function buildMonthHome(w, data) {
  w.url = deepLinkFor("month");
  const top = w.addStack();
  const title = top.addText((data.today || "").slice(0, 7).replace("-", "년 ") + "월");
  title.font = Font.boldSystemFont(14);
  title.textColor = TEXT;
  top.addSpacer();
  const sub = top.addText(data.todayLabel || "");
  sub.font = Font.mediumSystemFont(11);
  sub.textColor = SUB;
  w.addSpacer(6);

  const headRow = w.addStack();
  for (const h of data.weekHeaders || ["월", "화", "수", "목", "금", "토", "일"]) {
    const c = headRow.addStack();
    c.centerAlignContent();
    c.size = new Size(44, 14);
    const t = c.addText(h);
    t.font = Font.boldSystemFont(10);
    t.textColor = SUB;
  }
  w.addSpacer(4);

  const grid = data.monthGrid || [];
  const weeks = Math.ceil(grid.length / 7);
  for (let r = 0; r < weeks; r++) {
    const row = w.addStack();
    row.spacing = 2;
    for (let c = 0; c < 7; c++) {
      const cell = grid[r * 7 + c];
      const box = row.addStack();
      box.layoutVertically();
      box.centerAlignContent();
      box.size = new Size(42, family === "large" ? 44 : 20);
      box.spacing = 2;
      if (!cell) continue;
      const num = box.addText(String(cell.dayNum));
      num.font = cell.isToday ? Font.boldSystemFont(11) : Font.mediumSystemFont(10);
      num.textColor = cell.isToday ? new Color("#3B82F6") : cell.inMonth ? TEXT : SUB;
      if (family === "large") {
        for (const it of (cell.items || []).slice(0, 2)) {
          const dot = box.addStack();
          dot.backgroundColor = chipColor(it.category);
          dot.cornerRadius = 3;
          dot.setPadding(1, 2, 1, 2);
          const lbl = dot.addText(cut(it.title, 3));
          lbl.font = Font.boldSystemFont(8);
          lbl.textColor = new Color("#FFFFFF");
          lbl.lineLimit = 1;
        }
      } else if (cell.count > 0) {
        const d = box.addText("•");
        d.font = Font.boldSystemFont(9);
        d.textColor = new Color("#3B82F6");
      }
    }
    w.addSpacer(3);
  }
}

function buildHabitsHome(w, data) {
  w.url = deepLinkFor("habits");
  const top = w.addStack();
  const title = top.addText("주간 해빗 (상위 6개)");
  title.font = Font.boldSystemFont(13);
  title.textColor = TEXT;
  top.addSpacer();
  const sub = top.addText((data.weekHeaders || []).join(" "));
  sub.font = Font.mediumSystemFont(10);
  sub.textColor = SUB;
  w.addSpacer(8);

  const colors = ["#F43F5E", "#3B82F6", "#10B981", "#F59E0B", "#8B5CF6", "#EC4899"];
  const list = (data.habits || []).slice(0, family === "large" ? 6 : 4);
  if (list.length === 0) {
    const e = w.addText("활성 루틴이 없습니다.");
    e.font = Font.systemFont(12);
    e.textColor = SUB;
  } else {
    list.forEach((h, idx) => {
      const row = w.addStack();
      row.centerAlignContent();
      row.spacing = 4;
      const name = row.addText(cut(h.title, 8));
      name.font = Font.semiboldSystemFont(12);
      name.textColor = TEXT;
      name.lineLimit = 1;
      row.addSpacer();
      const dotCol = new Color(colors[idx % colors.length]);
      for (const ok of h.days || []) {
        const dot = row.addText(ok ? "●" : "○");
        dot.font = Font.boldSystemFont(12);
        dot.textColor = ok ? dotCol : SUB;
      }
      const cnt = row.addText(" " + h.doneCount + "/7");
      cnt.font = Font.boldSystemFont(11);
      cnt.textColor = dotCol;
      w.addSpacer(family === "large" ? 10 : 5);
    });
  }
  w.addSpacer();
}

async function run() {
  const w = new ListWidget();
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
  if (!isLock) {
    w.backgroundColor = BG;
    w.setPadding(12, 12, 12, 12);
  }
  try {
    const data = await fetchData();
    if (isLock) {
      buildLockWidget(w, data, mode);
    } else if (mode === "today") {
      buildTodayHome(w, data);
    } else if (mode === "upcoming") {
      buildUpcomingHome(w, data);
    } else if (mode === "priority") {
      buildPriorityHome(w, data);
    } else if (mode === "month") {
      buildMonthHome(w, data);
    } else if (mode === "habits") {
      buildHabitsHome(w, data);
    } else {
      buildWeekStripHome(w, data);
    }
  } catch (err) {
    const t = w.addText("동기화 오류: 잠시 후 다시 시도");
    t.font = Font.systemFont(11);
    t.textColor = SUB;
  }

  if (config.runsInWidget) {
    Script.setWidget(w);
  } else {
    await w.presentMedium();
  }
  Script.complete();
}

await run();
`;
}
