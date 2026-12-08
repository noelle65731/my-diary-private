/**
 * Generates a single ready-to-paste iOS Scriptable JavaScript file
 * supporting Lock Screen (accessoryRectangular) and Home Screen (small/medium/large/extraLarge 4x6)
 * native widgets with full-bleed sizing, Notion weekStart sync, and NOW-hidden privacy filtering.
 */
export function buildScriptableCode(options: {
  origin: string;
  token: string;
}): string {
  const baseApiUrl = `${options.origin}/api/widget-data?nowOnly=1${options.token ? `&secret=${options.token}` : ""}`;
  const diaryOrigin = options.origin;

  return `// 나의 다이어리 — iOS 네이티브 위젯 v2 (Scriptable 100% 무료)
// [잠금화면 매개변수 (직사각형 2개 나란히 추천)]
//   flow1    : 오늘 포함 지난 3일 (3일전·2일전·어제 3등분 + 오늘 넓게!)
//   flow2    : 앞으로 3일 (내일·모레·글피, 오늘과 같은 넉넉한 크기!)
//   week1    : 이번 주 앞 3일 (평일 넓게 / 토·일 살짝 좁게)
//   week2    : 이번 주 뒤 4일 (평일 넓게 / 토·일 살짝 좁게)
//   today    : 오늘 일정 · 남은 할 일만
//   upcoming : 내일부터 7일간 미완료 일정·할 일 (today와 중복 없음)
// [바탕화면(홈 화면) 매개변수 — 4x4(대) · 4x6(초대형) 꽉 채움 지원!]
//   month    : 이번 달 달력 (세로 컬러선 + 4~5글자 또렷한 스타일)
//   week     : 이번 주 7일 가로 표 (엑셀 스타일)
//   flow     : 오늘 중심 7일 가로 표 (과거 3일 · 오늘 · 미래 3일)
//   today    : 오늘 일정·할 일 + 하단 루틴 1줄 요약
//   priority : 우선순위 4분면 (꽉 채움 2x2)
//   habits   : 주간 해빗 6개 × 7일
// [선택 옵션] 뒤에 붙이기 가능: -sun(일요일 시작) / -mon(월요일 시작) / -dark / -light / -link(터치 시 Safari 열기)
//   예) month-mon , week1-sun , priority-dark
// * NOW 숨김 항목은 자동 제외되며, 기본값은 터치해도 Safari 새 탭이 열리지 않습니다.

const BASE_API_URL = "${baseApiUrl}";
const DIARY_URL = "${diaryOrigin}";

const family = config.widgetFamily || "large";
const rawParam = (args.widgetParameter || "").trim().toLowerCase();
const tokens = rawParam ? rawParam.split(/[-\\s,]+/).filter(Boolean) : [];

const forceSun = tokens.includes("sun");
const forceMon = tokens.includes("mon");
const forceDark = tokens.includes("dark");
const forceLight = tokens.includes("light");
const openLink = tokens.includes("link");
const modeToken = tokens.find((t) => !["sun", "mon", "dark", "light", "link"].includes(t)) || "";

const isLock = family === "accessoryRectangular" || family === "accessoryInline" || family === "accessoryCircular";
const mode = modeToken || (isLock ? "flow1" : "month");

const API_URL = BASE_API_URL + (forceSun ? "&weekStart=0" : forceMon ? "&weekStart=1" : "");

function dynColor(lightHex, darkHex, lightAlpha, darkAlpha) {
  const la = lightAlpha === undefined ? 1 : lightAlpha;
  const da = darkAlpha === undefined ? 1 : darkAlpha;
  if (forceDark) return new Color(darkHex, da);
  if (forceLight) return new Color(lightHex, la);
  return Color.dynamic(new Color(lightHex, la), new Color(darkHex, da));
}

// 부드러운 크림 / 차콜 톤 (랜덤 배경화면에도 이질감 최소화)
const BG = dynColor("#F6F5F0", "#1B1F27", 0.94, 0.94);
const CARD = dynColor("#ECEAE3", "#262C37", 0.72, 0.78);
const CARD_TODAY = dynColor("#E3ECFA", "#23324A", 0.85, 0.85);
const TEXT = dynColor("#181C24", "#F4F6FA");
const SUB = dynColor("#6B7280", "#9CA3AF");
const ACCENT = dynColor("#181C24", "#FFFFFF");
const ACCENT_INV = dynColor("#FFFFFF", "#181C24");
const SUN_COLOR = dynColor("#DC2626", "#F87171");
const SAT_COLOR = dynColor("#2563EB", "#60A5FA");

function dimsOf(fam) {
  if (fam === "extraLarge") return { w: 326, h: 500, pad: 8 };
  if (fam === "large") return { w: 326, h: 338, pad: 8 };
  if (fam === "medium") return { w: 326, h: 146, pad: 8 };
  if (fam === "small") return { w: 146, h: 146, pad: 8 };
  return { w: 158, h: 56, pad: 0 };
}
const D = dimsOf(family);

function catHex(cat) {
  if (cat === "업무") return "#3B82F6";
  if (cat === "공부") return "#10B981";
  if (cat === "개인") return "#F43F5E";
  return "#8B5CF6";
}

function cut(s, n) {
  const t = String(s || "").trim();
  return t.length > n ? t.slice(0, Math.max(1, n - 1)) + "…" : t;
}

async function fetchData() {
  const req = new Request(API_URL);
  req.timeoutInterval = 15;
  return await req.loadJSON();
}

function deepLinkFor(m) {
  if (!openLink) return "";
  if (m === "month") return DIARY_URL + "/?tab=calendar&view=month";
  if (m === "priority") return DIARY_URL + "/?tab=projects&view=priority";
  return DIARY_URL + "/?tab=calendar&view=week";
}

function applyLink(w, m) {
  const link = deepLinkFor(m);
  if (link) w.url = link;
}

/* ───────────────── 잠금화면 멀티-컬럼 헬퍼 (flow1/flow2, week1/week2) ───────────────── */
function renderLockColumns(w, days, colWidths, showRetroDone) {
  const gap = 3;
  const row = w.addStack();
  row.layoutHorizontally();
  row.spacing = gap;
  row.size = new Size(D.w, D.h);

  days.forEach((d, idx) => {
    const cw = colWidths[idx] || 36;
    const col = row.addStack();
    col.layoutVertically();
    col.size = new Size(cw, D.h);
    col.spacing = 1;

    // 상단: 요일 + 날짜 (가운데 정렬, 작고 깔끔하게 / 오늘 강조)
    const head = col.addStack();
    head.size = new Size(cw, 11);
    head.centerAlignContent();
    head.addSpacer();
    const labelStr = d.isToday ? "●" + d.dayNum + d.weekday : d.dayNum + d.weekday;
    const headTxt = head.addText(labelStr);
    headTxt.font = d.isToday ? Font.boldSystemFont(9) : Font.semiboldSystemFont(8.5);
    headTxt.lineLimit = 1;
    headTxt.minimumScaleFactor = 0.75;
    head.addSpacer();

    // 하단: 일정·할 일 왼쪽 정렬, 내용 글씨 크게 (최대 3줄, 넘치면 마지막 줄 끝에 +N)
    const maxLines = 3;
    const allItems = (d.items || []).filter((it) => showRetroDone || !it.done);
    const chars = cw >= 46 ? 5 : cw >= 36 ? 4 : 3;

    if (allItems.length === 0) {
      const empty = col.addText("-");
      empty.font = Font.systemFont(10);
      empty.textOpacity = 0.45;
    } else {
      const shown = allItems.slice(0, maxLines);
      const extra = Math.max(0, (d.total || allItems.length) - maxLines);
      shown.forEach((it, i) => {
        const isLast = i === shown.length - 1;
        const prefix = it.done ? "✓" : "";
        let text = prefix + cut(it.title, isLast && extra > 0 ? Math.max(2, chars - 1) : chars);
        if (isLast && extra > 0) text += "+" + extra;
        const line = col.addText(text);
        line.font = d.isToday ? Font.semiboldSystemFont(11) : Font.mediumSystemFont(10.5);
        line.lineLimit = 1;
        line.minimumScaleFactor = 0.85;
        if (it.done) line.textOpacity = 0.55;
      });
    }
    col.addSpacer();
  });
}

function buildLockWidget(w, data, m) {
  applyLink(w, m);

  // 1. flow1: 오늘 포함 이전 3일 (D-3, D-2, D-1 3등분 + 오늘 넓게!)
  if (m === "flow1") {
    const days = (data.rolling7Days || []).slice(0, 4);
    if (days.length > 0) {
      renderLockColumns(w, days, [33, 33, 33, 50], true);
      return;
    }
  }

  // 2. flow2: 다음 3일 (내일, 모레, 글피 — 오늘과 같은 넉넉한 크기!)
  if (m === "flow2") {
    const days = (data.rolling7Days || []).slice(4, 7);
    if (days.length > 0) {
      renderLockColumns(w, days, [50, 50, 50], false);
      return;
    }
  }

  // 3. week1 (앞 3일) / week2 (뒤 4일) — 평일 넓게, 토·일 살짝 좁게
  if (m === "week1" || m === "week2") {
    const all = data.weekGrid || [];
    const slice = m === "week1" ? all.slice(0, 3) : all.slice(3, 7);
    if (slice.length > 0) {
      const weights = slice.map((d) => (d.isWeekend ? 0.8 : 1.2));
      const sum = weights.reduce((a, b) => a + b, 0);
      const avail = D.w - (slice.length - 1) * 3;
      const widths = weights.map((wt) => Math.floor((avail * wt) / sum));
      renderLockColumns(w, slice, widths, true);
      return;
    }
  }

  const stack = w.addStack();
  stack.layoutVertically();
  stack.spacing = 2;
  stack.size = new Size(D.w, D.h);

  // 4. upcoming: 내일부터 7일간 미완료 (today와 중복 0!)
  if (m === "upcoming") {
    const list = data.upcoming7Days || [];
    if (list.length === 0) {
      const h = stack.addText("내일부터 7일");
      h.font = Font.boldSystemFont(11);
      const t = stack.addText("예정된 미완료 일정 없음");
      t.font = Font.systemFont(11);
      return;
    }
    for (const it of list.slice(0, 3)) {
      const prefix = it.dayNum + "(" + it.weekday + ") ";
      const line = stack.addText(cut(prefix + it.title, 19));
      line.font = Font.mediumSystemFont(11);
      line.lineLimit = 1;
    }
    return;
  }

  // 5. 기본(today): 오늘 일정 + 남은 할 일만 최대 3줄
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
    const h = stack.addText(data.todayLabel || "오늘");
    h.font = Font.boldSystemFont(11);
    const empty = stack.addText("오늘 일정·할 일 완료!");
    empty.font = Font.systemFont(11);
  } else {
    const extra = Math.max(0, lines.length - 3);
    lines.slice(0, 3).forEach((s, i) => {
      const text = i === 2 && extra > 0 ? cut(s, 16) + " +" + extra : cut(s, 19);
      const line = stack.addText(text);
      line.font = Font.mediumSystemFont(11);
      line.lineLimit = 1;
    });
  }
}

/* ───────────────── 홈 화면: 세로 컬러바 아이템 (예시 이미지 스타일!) ───────────────── */
function addBarItem(parent, title, category, done, width, fontSize) {
  const hex = catHex(category);
  const pill = parent.addStack();
  pill.layoutHorizontally();
  pill.centerAlignContent();
  pill.size = new Size(width, fontSize + 4);
  pill.backgroundColor = new Color(hex, done ? 0.08 : 0.16);
  pill.cornerRadius = 3;
  pill.setPadding(0, 0, 0, 2);
  pill.spacing = 2;

  const bar = pill.addStack();
  bar.size = new Size(2.5, fontSize + 2);
  bar.backgroundColor = new Color(hex, done ? 0.4 : 0.95);
  bar.cornerRadius = 1;

  const txt = pill.addText(cut(title, width >= 44 ? 5 : 4));
  txt.font = Font.semiboldSystemFont(fontSize);
  txt.textColor = TEXT;
  txt.textOpacity = done ? 0.45 : 1;
  txt.lineLimit = 1;
  txt.minimumScaleFactor = 0.8;
}

/* ───────────────── 홈 화면: 월간 캘린더 (4x4 & 4x6 초대형 꽉 채움!) ───────────────── */
function buildMonthHome(w, data) {
  applyLink(w, "month");
  const isXL = family === "extraLarge";
  const isLarge = family === "large" || isXL;
  const grid = data.monthGrid || [];
  const weeks = Math.max(4, Math.ceil(grid.length / 7));

  const top = w.addStack();
  top.size = new Size(D.w, 20);
  top.centerAlignContent();
  const title = top.addText(Number((data.today || "").slice(5, 7)) + "월");
  title.font = Font.boldSystemFont(16);
  title.textColor = TEXT;
  top.addSpacer();
  const sub = top.addText(data.todayLabel || "");
  sub.font = Font.mediumSystemFont(11);
  sub.textColor = SUB;
  w.addSpacer(4);

  const colGap = 2;
  const colW = Math.floor((D.w - colGap * 6) / 7);

  // 요일 헤더
  const headRow = w.addStack();
  headRow.size = new Size(D.w, 15);
  headRow.spacing = colGap;
  for (const h of data.weekHeaders || ["일", "월", "화", "수", "목", "금", "토"]) {
    const c = headRow.addStack();
    c.centerAlignContent();
    c.size = new Size(colW, 15);
    const t = c.addText(h);
    t.font = Font.boldSystemFont(10);
    t.textColor = h === "일" ? SUN_COLOR : h === "토" ? SAT_COLOR : SUB;
  }
  w.addSpacer(3);

  const rowGap = 3;
  const availH = D.h - 44 - rowGap * (weeks - 1);
  const rowH = Math.floor(availH / weeks);
  const maxItems = isXL ? 4 : isLarge ? 3 : 0;
  const itemFont = isXL ? 9.5 : 8.5;

  for (let r = 0; r < weeks; r++) {
    const row = w.addStack();
    row.size = new Size(D.w, rowH);
    row.spacing = colGap;

    for (let c = 0; c < 7; c++) {
      const cell = grid[r * 7 + c];
      const box = row.addStack();
      box.layoutVertically();
      box.size = new Size(colW, rowH);
      box.spacing = 2;
      if (cell && cell.isToday) {
        box.backgroundColor = CARD_TODAY;
        box.cornerRadius = 6;
        box.setPadding(2, 1, 2, 1);
      }
      if (!cell) continue;

      // 날짜 숫자 (중앙 정렬)
      const numRow = box.addStack();
      numRow.size = new Size(colW - (cell.isToday ? 2 : 0), 14);
      numRow.addSpacer();
      const num = numRow.addText(String(cell.dayNum));
      num.font = cell.isToday ? Font.boldSystemFont(11) : Font.semiboldSystemFont(10.5);
      num.textColor = cell.isToday
        ? SAT_COLOR
        : !cell.inMonth
          ? SUB
          : cell.weekday === "일"
            ? SUN_COLOR
            : cell.weekday === "토"
              ? SAT_COLOR
              : TEXT;
      if (!cell.inMonth) num.textOpacity = 0.45;
      numRow.addSpacer();

      if (maxItems > 0) {
        const items = (cell.items || []).slice(0, maxItems);
        const barW = colW - (cell.isToday ? 2 : 0);
        for (const it of items) {
          addBarItem(box, it.title, it.category, it.done, barW, itemFont);
        }
        const extra = (cell.count || 0) - items.length;
        if (extra > 0) {
          const more = box.addText("+" + extra);
          more.font = Font.semiboldSystemFont(8);
          more.textColor = SUB;
        }
      } else if (cell.count > 0) {
        const dRow = box.addStack();
        dRow.addSpacer();
        const dot = dRow.addText("•".repeat(Math.min(3, cell.count)));
        dot.font = Font.boldSystemFont(8);
        dot.textColor = SAT_COLOR;
        dRow.addSpacer();
      }
      box.addSpacer();
    }
    if (r < weeks - 1) w.addSpacer(rowGap);
  }
}

/* ───────────────── 홈 화면: 주간 7일 표 (week / flow, 전 크기 꽉 채움!) ───────────────── */
function buildWeekTableHome(w, data, useRolling) {
  applyLink(w, "week");
  const isXL = family === "extraLarge";
  const isLarge = family === "large";
  const maxPerDay = isXL ? 12 : isLarge ? 8 : 4;
  const days = useRolling ? data.rolling7Days || [] : data.weekGrid || [];

  const top = w.addStack();
  top.size = new Size(D.w, 20);
  top.centerAlignContent();
  const title = top.addText(useRolling ? "오늘 중심 7일 흐름" : "이번 주 일정 · 할 일");
  title.font = Font.boldSystemFont(14);
  title.textColor = TEXT;
  top.addSpacer();
  const sub = top.addText(data.todayLabel || "");
  sub.font = Font.mediumSystemFont(11);
  sub.textColor = SUB;
  w.addSpacer(6);

  const colGap = 3;
  const colW = Math.floor((D.w - colGap * 6) / 7);
  const colH = D.h - 28;

  const row = w.addStack();
  row.layoutHorizontally();
  row.size = new Size(D.w, colH);
  row.spacing = colGap;

  for (const d of days) {
    const col = row.addStack();
    col.layoutVertically();
    col.size = new Size(colW, colH);
    col.backgroundColor = d.isToday ? CARD_TODAY : CARD;
    col.cornerRadius = 8;
    col.setPadding(4, 2, 4, 2);
    col.spacing = 3;

    const head = col.addStack();
    head.size = new Size(colW - 4, 14);
    head.addSpacer();
    const wd = head.addText(d.weekday + " " + d.dayNum);
    wd.font = d.isToday ? Font.boldSystemFont(10) : Font.semiboldSystemFont(9.5);
    wd.textColor = d.isToday ? SAT_COLOR : d.weekday === "일" ? SUN_COLOR : d.weekday === "토" ? SAT_COLOR : TEXT;
    wd.lineLimit = 1;
    head.addSpacer();

    const items = (d.items || []).slice(0, maxPerDay);
    for (const it of items) {
      addBarItem(col, it.title, it.category, it.done, colW - 4, isXL || isLarge ? 9.5 : 8.5);
    }
    const extra = (d.total || 0) - items.length;
    if (extra > 0) {
      const more = col.addText("+" + extra);
      more.font = Font.semiboldSystemFont(8.5);
      more.textColor = SUB;
    }
    col.addSpacer();
  }
}

/* ───────────────── 홈 화면: 우선순위 4분면 (꽉 채움 2x2!) ───────────────── */
function buildPriorityHome(w, data) {
  applyLink(w, "priority");
  const isXL = family === "extraLarge";
  const isLarge = family === "large";
  const maxRows = isXL ? 10 : isLarge ? 6 : 2;
  const pr = data.priority || { q1: [], q2: [], q3: [], q4: [] };
  const quads = [
    { label: "실행", color: new Color("#EF4444"), items: pr.q1 || [] },
    { label: "계획", color: new Color("#3B82F6"), items: pr.q2 || [] },
    { label: "위임", color: new Color("#F59E0B"), items: pr.q3 || [] },
    { label: "기타", color: new Color("#10B981"), items: pr.q4 || [] },
  ];

  const gap = 8;
  const boxW = Math.floor((D.w - gap) / 2);
  const boxH = Math.floor((D.h - gap) / 2);

  const makeRow = (a, b) => {
    const row = w.addStack();
    row.size = new Size(D.w, boxH);
    row.spacing = gap;
    for (const q of [a, b]) {
      const box = row.addStack();
      box.layoutVertically();
      box.size = new Size(boxW, boxH);
      box.backgroundColor = CARD;
      box.cornerRadius = 12;
      box.setPadding(10, 10, 10, 10);
      box.spacing = 4;

      const head = box.addStack();
      head.centerAlignContent();
      const hTxt = head.addText(q.label);
      hTxt.font = Font.boldSystemFont(12);
      hTxt.textColor = q.color;
      head.addSpacer();
      const cnt = head.addText(String(q.items.length));
      cnt.font = Font.boldSystemFont(11);
      cnt.textColor = SUB;

      if (q.items.length === 0) {
        const e = box.addText("항목 없음");
        e.font = Font.systemFont(11);
        e.textColor = SUB;
        e.textOpacity = 0.6;
      } else {
        for (const t of q.items.slice(0, maxRows)) {
          const mark = t.status === "진행 중" ? "▶ " : "☐ ";
          const line = box.addText(mark + cut(t.title, 12));
          line.font = Font.mediumSystemFont(11.5);
          line.textColor = TEXT;
          line.lineLimit = 1;
        }
      }
      box.addSpacer();
    }
  };

  makeRow(quads[0], quads[1]);
  w.addSpacer(gap);
  makeRow(quads[2], quads[3]);
}

/* ───────────────── 홈 화면: 오늘 일정·할 일 + 하단 루틴 1줄 ───────────────── */
function buildTodayHome(w, data) {
  applyLink(w, "today");
  const isXL = family === "extraLarge";
  const isLarge = family === "large";
  const top = w.addStack();
  top.size = new Size(D.w, 20);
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
    list.push({ mark: "●", color: new Color(catHex(e.category)), text: (e.startTime ? e.startTime + " " : "") + e.title, done: e.done });
  }
  for (const t of data.todayTasks || []) {
    const done = t.status === "완료";
    const mark = done ? "✓" : t.status === "진행 중" ? "▶" : "☐";
    list.push({ mark, color: done ? SUB : t.status === "진행 중" ? new Color("#0EA5E9") : TEXT, text: t.title, done });
  }

  const limit = isXL ? 18 : isLarge ? 11 : family === "medium" ? 4 : 3;
  if (list.length === 0) {
    const empty = w.addText("오늘 예정된 일정·할 일이 없습니다.");
    empty.font = Font.systemFont(12);
    empty.textColor = SUB;
  } else {
    for (const item of list.slice(0, limit)) {
      const r = w.addStack();
      r.size = new Size(D.w, 18);
      r.centerAlignContent();
      r.spacing = 6;
      const m = r.addText(item.mark);
      m.font = Font.boldSystemFont(11);
      m.textColor = item.color;
      const txt = r.addText(cut(item.text, family === "small" ? 12 : 28));
      txt.font = Font.mediumSystemFont(12.5);
      txt.textColor = item.done ? SUB : TEXT;
      txt.lineLimit = 1;
      r.addSpacer();
      w.addSpacer(4);
    }
  }
  w.addSpacer();

  const tr = data.todayRoutines;
  if (tr && tr.total > 0) {
    const foot = w.addStack();
    foot.size = new Size(D.w, 24);
    foot.backgroundColor = CARD;
    foot.cornerRadius = 8;
    foot.setPadding(4, 8, 4, 8);
    foot.centerAlignContent();
    foot.spacing = 6;
    const badge = foot.addText("루틴 " + tr.done + "/" + tr.total);
    badge.font = Font.boldSystemFont(10.5);
    badge.textColor = new Color("#10B981");
    const preview = (tr.items || [])
      .slice(0, family === "small" ? 2 : 4)
      .map((x) => (x.done ? "✓" : "○") + cut(x.title, 5))
      .join(" ");
    const rtxt = foot.addText(preview);
    rtxt.font = Font.systemFont(10.5);
    rtxt.textColor = SUB;
    rtxt.lineLimit = 1;
    foot.addSpacer();
  }
}

/* ───────────────── 홈 화면: 내일부터 7일 미완료 ───────────────── */
function buildUpcomingHome(w, data) {
  applyLink(w, "week");
  const isXL = family === "extraLarge";
  const isLarge = family === "large";
  const top = w.addStack();
  top.size = new Size(D.w, 20);
  const title = top.addText("내일부터 7일 미완료");
  title.font = Font.boldSystemFont(14);
  title.textColor = TEXT;
  top.addSpacer();
  const sub = top.addText(data.todayLabel || "");
  sub.font = Font.mediumSystemFont(11);
  sub.textColor = SUB;
  w.addSpacer(8);

  const list = data.upcoming7Days || [];
  const limit = isXL ? 18 : isLarge ? 12 : family === "medium" ? 5 : 4;
  if (list.length === 0) {
    const e = w.addText("예정된 미완료 일정·할 일이 없습니다!");
    e.font = Font.systemFont(12);
    e.textColor = SUB;
  } else {
    for (const it of list.slice(0, limit)) {
      const r = w.addStack();
      r.size = new Size(D.w, 18);
      r.centerAlignContent();
      r.spacing = 6;
      const dayLbl = r.addText(it.dayNum + "(" + it.weekday + ")");
      dayLbl.font = Font.boldSystemFont(10.5);
      dayLbl.textColor = SAT_COLOR;
      const txt = r.addText(cut((it.startTime ? it.startTime + " " : "") + it.title, 24));
      txt.font = Font.mediumSystemFont(12);
      txt.textColor = TEXT;
      txt.lineLimit = 1;
      r.addSpacer();
      w.addSpacer(4);
    }
  }
  w.addSpacer();
}

/* ───────────────── 홈 화면: 주간 해빗 6개 ───────────────── */
function buildHabitsHome(w, data) {
  applyLink(w, "habits");
  const top = w.addStack();
  top.size = new Size(D.w, 20);
  const title = top.addText("주간 해빗 (상위 6개)");
  title.font = Font.boldSystemFont(14);
  title.textColor = TEXT;
  top.addSpacer();
  const sub = top.addText((data.weekHeaders || []).join(" "));
  sub.font = Font.semiboldSystemFont(10.5);
  sub.textColor = SUB;
  w.addSpacer(10);

  const colors = ["#F43F5E", "#3B82F6", "#10B981", "#F59E0B", "#8B5CF6", "#EC4899"];
  const list = (data.habits || []).slice(0, family === "medium" ? 4 : 6);
  if (list.length === 0) {
    const e = w.addText("활성 루틴이 없습니다.");
    e.font = Font.systemFont(12);
    e.textColor = SUB;
  } else {
    list.forEach((h, idx) => {
      const row = w.addStack();
      row.size = new Size(D.w, family === "extraLarge" ? 48 : family === "large" ? 36 : 24);
      row.backgroundColor = CARD;
      row.cornerRadius = 10;
      row.setPadding(0, 10, 0, 10);
      row.centerAlignContent();
      row.spacing = 5;
      const name = row.addText(cut(h.title, 9));
      name.font = Font.semiboldSystemFont(12.5);
      name.textColor = TEXT;
      name.lineLimit = 1;
      row.addSpacer();
      const dotCol = new Color(colors[idx % colors.length]);
      for (const ok of h.days || []) {
        const dot = row.addText(ok ? "●" : "○");
        dot.font = Font.boldSystemFont(13);
        dot.textColor = ok ? dotCol : SUB;
      }
      const cnt = row.addText(" " + h.doneCount + "/7");
      cnt.font = Font.boldSystemFont(11.5);
      cnt.textColor = dotCol;
      w.addSpacer(8);
    });
  }
  w.addSpacer();
}

async function run() {
  const w = new ListWidget();
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);
  if (!isLock) {
    w.backgroundColor = BG;
    w.setPadding(D.pad, D.pad, D.pad, D.pad);
  }
  try {
    const data = await fetchData();
    if (isLock) {
      buildLockWidget(w, data, mode);
    } else if (mode === "month") {
      buildMonthHome(w, data);
    } else if (mode === "week" || mode === "week1" || mode === "week2") {
      buildWeekTableHome(w, data, false);
    } else if (mode === "flow" || mode === "flow1" || mode === "flow2") {
      buildWeekTableHome(w, data, true);
    } else if (mode === "today") {
      buildTodayHome(w, data);
    } else if (mode === "upcoming") {
      buildUpcomingHome(w, data);
    } else if (mode === "priority") {
      buildPriorityHome(w, data);
    } else if (mode === "habits") {
      buildHabitsHome(w, data);
    } else {
      buildMonthHome(w, data);
    }
  } catch (err) {
    const t = w.addText("동기화 오류: 잠시 후 다시 시도");
    t.font = Font.systemFont(11);
    t.textColor = SUB;
  }

  if (config.runsInWidget) {
    Script.setWidget(w);
  } else {
    await w.presentLarge();
  }
  Script.complete();
}

await run();
`;
}
