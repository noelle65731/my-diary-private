/**
 * Generates a single ready-to-paste iOS Scriptable JavaScript file (v3 final)
 * supporting Lock Screen (focus1/2, flow1/2, week1/2, today, upcoming)
 * and Home Screen (month, priority, week, flow, today, habits) across all sizes
 * including 4x6 extraLarge, with offline local cache, safe App.close(), and NOW-hidden filter.
 */
export function buildScriptableCode(options: {
  origin: string;
  token: string;
}): string {
  const baseApiUrl = `${options.origin}/api/widget-data?nowOnly=1${options.token ? `&secret=${options.token}` : ""}`;
  const diaryOrigin = options.origin;

  return `// 나의 다이어리 — iOS 네이티브 위젯 v3 최종본 (Scriptable 100% 무료)
// [추천 핵심 매개변수]
//   focus1 / focus2 : 잠금화면 4일 집중 (어제·오늘 / 내일·모레, 13pt 굵게 · 딱 3개면 3줄, 4개+면 +N)
//   month           : 바탕화면 월간 달력 (4x4 · 4x6 초대형 꽉 채움, 주간 가로선 + 세로 컬러 바)
//   priority        : 바탕화면 우선순위 4분면 (화이트 + 아이보리 굵은 테두리 2px)
//   week            : 바탕화면 이번 주 7일 가로 표 (엑셀 스타일)
// [보조 매개변수]
//   flow1 / flow2   : 잠금화면 오늘 중심 7일 롤링 (과거 3일+오늘 / 미래 3일)
//   week1 / week2   : 잠금화면 이번 주 7일 고정 분할 (앞 3일 / 뒤 4일)
//   today / upcoming: 잠금·바탕화면 오늘만 / 내일부터 7일 미완료 (중복 없음)
//   flow / habits   : 바탕화면 오늘 중심 7일 표 / 주간 해빗 6개
// [선택 옵션] 뒤에 붙이기: -sun / -mon / -dark / -light / -link
// * 위젯 편집 -> When Interacting = Run Script 로 두면 터치 시 새로고침 후 바로 홈 화면 복귀!
// * 지하철 등 오프라인 상태에서도 마지막 동기화 일정을 자동 유지합니다.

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
const mode = modeToken || (isLock ? "focus1" : "month");

const API_URL = BASE_API_URL + (forceSun ? "&weekStart=0" : forceMon ? "&weekStart=1" : "");

function dynColor(lightHex, darkHex, lightAlpha, darkAlpha) {
  const la = lightAlpha === undefined ? 1 : lightAlpha;
  const da = darkAlpha === undefined ? 1 : darkAlpha;
  if (forceDark) return new Color(darkHex, da);
  if (forceLight) return new Color(lightHex, la);
  return Color.dynamic(new Color(lightHex, la), new Color(darkHex, da));
}

// 깔끔한 화이트 <-> 시스템 다크모드 자동 전환
const BG = dynColor("#FFFFFF", "#1C2028");
const CARD = dynColor("#FAF9F6", "#232833");
const CARD_TODAY = dynColor("#EEF4FF", "#23324A");
const IVORY_BORDER = dynColor("#E5DFD3", "#3B3831");
const LINE = dynColor("#ECEAE4", "#2C313D");
const TEXT = dynColor("#181C24", "#F4F6FA");
const SUB = dynColor("#6B7280", "#9CA3AF");
const SUN_COLOR = dynColor("#DC2626", "#F87171");
const SAT_COLOR = dynColor("#2563EB", "#60A5FA");

function dimsOf(fam) {
  if (fam === "extraLarge") return { w: 326, h: 476, pad: 8 };
  if (fam === "large") return { w: 326, h: 334, pad: 8 };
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

/* ───────────────── 오프라인 캐시 포함 데이터 로더 ───────────────── */
async function fetchData() {
  const fm = FileManager.local();
  const cacheKey = "my-diary-widget-cache" + (forceSun ? "-sun" : forceMon ? "-mon" : "") + ".json";
  const cachePath = fm.joinPath(fm.cacheDirectory(), cacheKey);
  try {
    const req = new Request(API_URL);
    req.timeoutInterval = 12;
    const json = await req.loadJSON();
    if (json && json.ok) {
      try { fm.writeString(cachePath, JSON.stringify(json)); } catch (_) {}
      return json;
    }
    throw new Error("bad_payload");
  } catch (err) {
    if (fm.fileExists(cachePath)) {
      return JSON.parse(fm.readString(cachePath));
    }
    throw err;
  }
}

function applyLink(w, m) {
  if (!openLink) return;
  if (m === "month") w.url = DIARY_URL + "/?tab=calendar&view=month";
  else if (m === "priority") w.url = DIARY_URL + "/?tab=projects&view=priority";
  else w.url = DIARY_URL + "/?tab=calendar&view=week";
}

/* ───────────────── 잠금화면 멀티-컬럼 (날짜 가운데 정렬 + 스마트 3줄 / 별도 +N 줄) ───────────────── */
function renderLockColumns(w, days, colWidths, showDone, opts) {
  const gap = opts && opts.gap ? opts.gap : 3;
  const contentFont = opts && opts.font ? opts.font : 12.5;
  const headerFont = opts && opts.headerFont ? opts.headerFont : 9.5;
  const headerH = opts && opts.headerH ? opts.headerH : 12;
  const longHeader = Boolean(opts && opts.longHeader);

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

    // 상단: 날짜 + 요일 (가운데 정렬 / 오늘 강조)
    const head = col.addStack();
    head.size = new Size(cw, headerH);
    head.centerAlignContent();
    head.addSpacer();
    const baseLbl = longHeader ? d.dayNum + "(" + d.weekday + ")" : d.dayNum + d.weekday;
    const labelStr = d.isToday ? "●" + baseLbl : baseLbl;
    const headTxt = head.addText(labelStr);
    headTxt.font = d.isToday ? Font.boldSystemFont(headerFont) : Font.semiboldSystemFont(headerFont - 0.5);
    headTxt.lineLimit = 1;
    headTxt.minimumScaleFactor = 0.78;
    head.addSpacer();

    // 하단: 왼쪽 정렬 — 1~2개 크게, 딱 3개면 3개 전부 표시, 4개 이상이면 2개 + 별도 3번째 줄에 +N
    const allItems = (d.items || []).filter((it) => showDone || !it.done);
    const totalCount = Math.max(allItems.length, showDone ? d.total || allItems.length : allItems.length);
    const chars = cw >= 70 ? 7 : cw >= 46 ? 4 : 3;

    if (allItems.length === 0) {
      const empty = col.addText("-");
      empty.font = Font.systemFont(contentFont);
      empty.textOpacity = 0.45;
    } else if (totalCount === 3 && allItems.length === 3) {
      const f3 = Math.min(11.5, contentFont - 1.5);
      for (const it of allItems) {
        const prefix = it.done ? "✓" : "";
        const line = col.addText(prefix + cut(it.title, chars));
        line.font = d.isToday ? Font.boldSystemFont(f3) : Font.semiboldSystemFont(f3 - 0.5);
        line.lineLimit = 1;
        line.minimumScaleFactor = 0.8;
        if (it.done) line.textOpacity = 0.58;
      }
    } else {
      const shown = allItems.slice(0, 2);
      const extra = Math.max(0, totalCount - 2);
      for (const it of shown) {
        const prefix = it.done ? "✓" : "";
        const line = col.addText(prefix + cut(it.title, chars));
        line.font = d.isToday ? Font.boldSystemFont(contentFont) : Font.semiboldSystemFont(contentFont - 0.5);
        line.lineLimit = 1;
        line.minimumScaleFactor = 0.8;
        if (it.done) line.textOpacity = 0.58;
      }
      if (extra > 0) {
        const more = col.addText("+" + extra);
        more.font = Font.boldSystemFont(9);
        more.textOpacity = 0.78;
        more.lineLimit = 1;
      }
    }
    col.addSpacer();
  });
}

function buildLockWidget(w, data, m) {
  applyLink(w, m);

  // 1. 4일 집중: focus1 (어제 + 오늘, 완료 포함 ✓ 표시, 상단 11.5pt + 내용 13pt!)
  if (m === "focus1") {
    const days = (data.rolling7Days || []).slice(2, 4);
    if (days.length > 0) {
      renderLockColumns(w, days, [72, 80], true, { gap: 6, font: 13, headerFont: 11.5, headerH: 14, longHeader: true });
      return;
    }
  }

  // 2. 4일 집중: focus2 (내일 + 모레, 상단 11.5pt + 내용 13pt!)
  if (m === "focus2") {
    const days = (data.rolling7Days || []).slice(4, 6);
    if (days.length > 0) {
      renderLockColumns(w, days, [76, 76], false, { gap: 6, font: 13, headerFont: 11.5, headerH: 14, longHeader: true });
      return;
    }
  }

  // 3. 7일 롤링: flow1 (D-3, D-2, D-1 3등분 + 오늘 넓게)
  if (m === "flow1") {
    const days = (data.rolling7Days || []).slice(0, 4);
    if (days.length > 0) {
      renderLockColumns(w, days, [33, 33, 33, 50], true, { gap: 3, font: 12.5, headerFont: 9.5, headerH: 12 });
      return;
    }
  }

  // 4. 7일 롤링: flow2 (내일, 모레, 글피)
  if (m === "flow2") {
    const days = (data.rolling7Days || []).slice(4, 7);
    if (days.length > 0) {
      renderLockColumns(w, days, [50, 50, 50], false, { gap: 3, font: 12.5, headerFont: 9.5, headerH: 12 });
      return;
    }
  }

  // 5. week1 (앞 3일) / week2 (뒤 4일) — 평일 넓게, 토·일 좁게
  if (m === "week1" || m === "week2") {
    const all = data.weekGrid || [];
    const slice = m === "week1" ? all.slice(0, 3) : all.slice(3, 7);
    if (slice.length > 0) {
      const weights = slice.map((d) => (d.isWeekend ? 0.8 : 1.2));
      const sum = weights.reduce((a, b) => a + b, 0);
      const avail = D.w - (slice.length - 1) * 3;
      const widths = weights.map((wt) => Math.floor((avail * wt) / sum));
      renderLockColumns(w, slice, widths, true, { gap: 3, font: 12.5, headerFont: 9.5, headerH: 12 });
      return;
    }
  }

  const stack = w.addStack();
  stack.layoutVertically();
  stack.spacing = 2;
  stack.size = new Size(D.w, D.h);

  // 6. upcoming: 내일부터 7일 미완료 (today와 중복 없음)
  if (m === "upcoming") {
    const list = data.upcoming7Days || [];
    if (list.length === 0) {
      const h = stack.addText("내일부터 7일");
      h.font = Font.boldSystemFont(12);
      const t = stack.addText("예정된 미완료 일정 없음");
      t.font = Font.systemFont(12);
      return;
    }
    for (const it of list.slice(0, 3)) {
      const line = stack.addText(cut(it.dayNum + "(" + it.weekday + ") " + it.title, 18));
      line.font = Font.semiboldSystemFont(12);
      line.lineLimit = 1;
    }
    return;
  }

  // 7. today: 오늘 일정 + 남은 할 일만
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
    h.font = Font.boldSystemFont(12);
    const empty = stack.addText("오늘 일정·할 일 완료!");
    empty.font = Font.systemFont(12);
  } else {
    const extra = Math.max(0, lines.length - 3);
    lines.slice(0, 3).forEach((s, i) => {
      const text = i === 2 && extra > 0 ? cut(s, 15) + " +" + extra : cut(s, 18);
      const line = stack.addText(text);
      line.font = Font.semiboldSystemFont(12);
      line.lineLimit = 1;
    });
  }
}

/* ───────────────── 홈 화면: 세로 컬러바 아이템 ───────────────── */
function addBarItem(parent, title, category, done, width, fontSize) {
  const hex = catHex(category);
  const pill = parent.addStack();
  pill.layoutHorizontally();
  pill.centerAlignContent();
  pill.size = new Size(width, fontSize + 4);
  pill.backgroundColor = new Color(hex, done ? 0.08 : 0.15);
  pill.cornerRadius = 3;
  pill.setPadding(0, 0, 0, 2);
  pill.spacing = 2;

  const bar = pill.addStack();
  bar.size = new Size(2.5, fontSize + 2);
  bar.backgroundColor = new Color(hex, done ? 0.35 : 0.95);
  bar.cornerRadius = 1;

  const txt = pill.addText(cut(title, width >= 44 ? 5 : 4));
  txt.font = Font.semiboldSystemFont(fontSize);
  txt.textColor = TEXT;
  txt.textOpacity = done ? 0.45 : 1;
  txt.lineLimit = 1;
  txt.minimumScaleFactor = 0.8;
}

/* ───────────────── 홈 화면: 월간 캘린더 (주간 가로 구분선 + 4x6 안전 높이) ───────────────── */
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

  const headRow = w.addStack();
  headRow.size = new Size(D.w, 14);
  headRow.spacing = colGap;
  for (const h of data.weekHeaders || ["일", "월", "화", "수", "목", "금", "토"]) {
    const c = headRow.addStack();
    c.centerAlignContent();
    c.size = new Size(colW, 14);
    const t = c.addText(h);
    t.font = Font.boldSystemFont(10);
    t.textColor = h === "일" ? SUN_COLOR : h === "토" ? SAT_COLOR : SUB;
  }
  w.addSpacer(3);

  const sepH = 1;
  const availH = D.h - 42 - weeks * (sepH + 3);
  const rowH = Math.floor(availH / weeks);
  const maxItems = isXL ? 4 : isLarge ? 3 : 0;
  const itemFont = isXL ? 9.5 : 8.5;

  for (let r = 0; r < weeks; r++) {
    const sep = w.addStack();
    sep.size = new Size(D.w, sepH);
    sep.backgroundColor = LINE;
    w.addSpacer(3);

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
        box.setPadding(1, 1, 1, 1);
      }
      if (!cell) continue;

      const numRow = box.addStack();
      numRow.size = new Size(colW - (cell.isToday ? 2 : 0), 14);
      numRow.addSpacer();
      const num = numRow.addText(String(cell.dayNum));
      num.font = cell.isToday ? Font.boldSystemFont(11) : Font.semiboldSystemFont(10.5);
      num.textColor = cell.isToday
        ? SAT_COLOR
        : !cell.inMonth
          ? SUB
          : cell.isHoliday || cell.weekday === "일"
            ? SUN_COLOR
            : cell.weekday === "토"
              ? SAT_COLOR
              : TEXT;
      if (!cell.inMonth) num.textOpacity = 0.42;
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
  }
}

/* ───────────────── 홈 화면: 우선순위 4분면 (화이트 + 아이보리 굵은 선 2px!) ───────────────── */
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
      box.backgroundColor = BG;
      box.borderColor = IVORY_BORDER;
      box.borderWidth = 2;
      box.cornerRadius = 14;
      box.setPadding(10, 10, 10, 10);
      box.spacing = 4;

      const head = box.addStack();
      head.centerAlignContent();
      head.spacing = 4;
      const dot = head.addText("●");
      dot.font = Font.boldSystemFont(9);
      dot.textColor = q.color;
      const hTxt = head.addText(q.label);
      hTxt.font = Font.boldSystemFont(12.5);
      hTxt.textColor = TEXT;
      head.addSpacer();
      const cnt = head.addText(String(q.items.length));
      cnt.font = Font.boldSystemFont(11.5);
      cnt.textColor = SUB;

      if (q.items.length === 0) {
        const e = box.addText("항목 없음");
        e.font = Font.systemFont(11);
        e.textColor = SUB;
        e.textOpacity = 0.55;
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

/* ───────────────── 홈 화면: 주간 7일 표 (week / flow, 엑셀 스타일) ───────────────── */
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
    col.borderColor = d.isToday ? new Color("#3B82F6", 0.35) : LINE;
    col.borderWidth = 1;
    col.cornerRadius = 8;
    col.setPadding(4, 2, 4, 2);
    col.spacing = 3;

    const head = col.addStack();
    head.size = new Size(colW - 4, 14);
    head.addSpacer();
    const wd = head.addText(d.weekday + " " + d.dayNum);
    wd.font = d.isToday ? Font.boldSystemFont(10) : Font.semiboldSystemFont(9.5);
    wd.textColor = d.isToday ? SAT_COLOR : d.isHoliday || d.weekday === "일" ? SUN_COLOR : d.weekday === "토" ? SAT_COLOR : TEXT;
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
    foot.borderColor = LINE;
    foot.borderWidth = 1;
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
      row.size = new Size(D.w, family === "extraLarge" ? 46 : family === "large" ? 36 : 24);
      row.backgroundColor = CARD;
      row.borderColor = LINE;
      row.borderWidth = 1;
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
    } else if (mode === "flow" || mode === "flow1" || mode === "flow2" || mode === "focus1" || mode === "focus2") {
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

  Script.setWidget(w);
  // 위젯에서 Run Script로 눌러 실행된 경우에만 즉시 홈으로 복귀 (앱 안에서 직접 ▶ 테스트 시엔 미리보기)
  if (!config.runsInWidget) {
    if (rawParam) {
      App.close();
    } else {
      await w.presentLarge();
    }
  }
  Script.complete();
}

await run();
`;
}
