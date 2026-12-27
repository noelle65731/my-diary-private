/**
 * A137: 고정 높이 · clip · 1줄 막대 UI 계약
 *
 *  - 기존 칸 프레임 높이는 그대로 두고 `…`(line-clamp·truncate·text-ellipsis) 없이
 *    `break-all` + `max-height` + `overflow-hidden`(clip)으로 글자를 2줄까지 채운 뒤 넘친 부분만 자릅니다.
 *  - 주간 프로젝트 칸 제목(WeekBoard): max-h-[2.4em] · leading-[1.2] · overflow-hidden · break-all
 *  - 월간 칸 일정·할 일 제목(MonthView): 안쪽 span 에만 CELL_TITLE_CLIP(block · max-h-[2.4em] · leading-[1.2] · overflow-hidden · break-all)
 *  - 다일 막대(월간·주간): 다시 1줄 고정(18px) · overflow-hidden · 제목 whitespace-nowrap(clip, `…` 없음) · D-day 배지 flex-none
 *  - 월간 grid 행 예약: LANE_PITCH(20px)/lane (A136 의 36px 2줄 예약 제거)
 *  - 좁은 화면 하루짜리 종일 일정 칩 규칙 유지 · 상세 서랍/모달(MonthSidePanel·WeekPanel·DdayView)은 임의 잘림 없음
 *
 * 실행: node tests/a137-clip.test.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");

let passed = 0;
const failures = [];
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  ok  ${name}`);
  } catch (err) {
    failures.push({ name, err });
    console.error(`  FAIL ${name}:`, err instanceof Error ? err.message : err);
  }
}
const ok = (v, msg) => assert.equal(Boolean(v), true, msg);
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const monthView = read("src/components/calendar/MonthView.tsx");
const weekBoard = read("src/components/calendar/WeekBoard.tsx");
const timeline = read("src/components/calendar/Timeline.tsx");
const sidePanel = read("src/components/calendar/MonthSidePanel.tsx");
const weekPanel = read("src/components/calendar/WeekPanel.tsx");
const ddayView = read("src/components/projects/DdayView.tsx");
const pill = read("src/components/calendar/DdayPill.tsx");

const monthCode = stripComments(monthView);
const weekCode = stripComments(weekBoard);

/* ───────────────────────── 1. 월간 칸: 안쪽 span 2줄 고정 clip ───────────────────────── */
test("MonthView: CELL_TITLE_CLIP — block · max-h-[2.4em] · leading-[1.2] · overflow-hidden · break-all", () => {
  ok(
    monthView.includes('const CELL_TITLE_CLIP = "block max-h-[2.4em] leading-[1.2] overflow-hidden break-all";'),
    "CELL_TITLE_CLIP 상수(2줄 고정 · clip)",
  );
  ok(
    monthView.includes('cn("min-w-0 text-ink-900", CELL_TITLE_CLIP, narrow && "flex-1 basis-[calc(100%-0.9rem)]")'),
    "일정 칩 제목 span 에 CELL_TITLE_CLIP(좁은 칸 한 줄 폭 유지)",
  );
  ok(monthView.includes('cn("min-w-0 px-0.5", CELL_TITLE_CLIP)'), "할 일 제목 span 에 CELL_TITLE_CLIP");
  ok(!monthCode.includes("line-clamp"), "MonthView 에 line-clamp 0건(-webkit-line-clamp 는 `…`를 그림)");
  ok(!monthCode.includes("truncate") && !monthCode.includes("text-ellipsis"), "MonthView 에 truncate/ellipsis 0건");
  ok(!monthCode.includes("›") && !/opacity-70">></.test(monthCode), "MonthView 에 › / > 잘림 화살표 0건");
});

/* ───────────────────────── 2. 월간 다일 막대: 1줄 고정(안 A) ───────────────────────── */
test("MonthView 다일 막대: 1줄 고정 18px · overflow-hidden · 제목 whitespace-nowrap(clip) · 배지 flex-none", () => {
  ok(
    monthView.includes(
      '"relative z-[5] flex h-[18px] items-center gap-1 overflow-hidden border pl-1.5 pr-2 text-left text-[calc(12.5px*var(--fs))] font-medium leading-[16px] transition"',
    ),
    "막대 클래스: h-[18px] · overflow-hidden · leading-[16px] · pr-2",
  );
  ok(monthView.includes("const BAR_FULL_HEIGHT = BAR_HEIGHT;"), "막대 높이 = BAR_HEIGHT(18)");
  ok(monthView.includes("height: BAR_FULL_HEIGHT") && monthView.includes('alignSelf: "start"'), "막대 style height 18px");
  ok(
    monthView.includes('<span className="min-w-0 flex-1 overflow-hidden whitespace-nowrap">'),
    "막대 제목 span: whitespace-nowrap + overflow-hidden(clip, `…` 없음)",
  );
  ok(!monthCode.includes("BAR_TALL_PITCH") && !monthCode.includes("barsFloor"), "A136 2줄 예약(BAR_TALL_PITCH 36 · barsFloor) 제거");
  ok(
    monthView.includes("gridTemplateRows: lanes > 0 ? `repeat(${lanes}, ${LANE_PITCH}px) minmax(0, 1fr)` : \"minmax(0, 1fr)\""),
    "grid 행: 막대 lane = LANE_PITCH(20px) 고정",
  );
  ok(monthView.includes("style={{ minHeight: cellMinHeight + barsHeight }}"), "행 최소 높이 = 셀 + lanes × 20px");
  ok(
    monthView.includes("spanSegments(activeEvents, cells, { includeAllDaySingles: !narrow })") &&
      monthView.includes("(item.event.allDay && !narrow) || isSpanned(item.event)"),
    "좁은 화면 하루짜리 종일 일정은 칩으로(유지)",
  );
  ok(pill.includes('"flex-none whitespace-nowrap rounded font-semibold leading-[1.4]"'), "DdayPill flex-none · nowrap(배지가 막대 밖으로 밀리지 않음)");
});

/* ───────────────────────── 3. 주간 칸: 2줄 고정 clip ───────────────────────── */
test("WeekBoard 프로젝트 행 할 일 제목: 2줄 고정 clip(max-h-[2.4em] · overflow-hidden) + break-all", () => {
  const start = weekCode.indexOf("data-week-task={task.id}");
  const cell = weekCode.slice(start, weekCode.indexOf('data-week-section="routines"'));
  ok(cell.includes('"min-w-0 max-h-[2.4em] overflow-hidden text-ink-800"'), "제목 span: max-h-[2.4em] · overflow-hidden");
  ok(cell.includes('"break-all text-[calc(14px*var(--fs))] leading-[1.2]"'), "제목 break-all · leading-[1.2]");
  ok(!cell.includes("line-clamp"), "프로젝트 칸에 line-clamp 0건");
  ok(!cell.includes("truncate") && !cell.includes("text-ellipsis"), "프로젝트 칸에 truncate/ellipsis 0건");
});

test("WeekBoard 프로젝트 이름 · 일정 목록 · 기록 · 루틴 · 메모 한 줄: 모두 고정 높이 clip", () => {
  ok(
    weekBoard.includes(
      "min-w-0 flex-1 break-all text-left text-[calc(14px*var(--fs))] font-semibold leading-[1.2] text-ink-900 hover:text-ink-900 max-h-[2.4em] overflow-hidden",
    ),
    "프로젝트 이름: line-clamp-2 → max-h-[2.4em] clip",
  );
  ok(
    weekBoard.includes('"min-w-0 flex-1 max-h-[2.6em] overflow-hidden break-all text-[calc(12.5px*var(--fs))] leading-[1.3] text-ink-900"'),
    "일정 목록 제목: 2줄(max-h-[2.6em] · leading 1.3) clip",
  );
  ok(
    weekBoard.includes('className="min-w-0 break-all max-h-[2.5em] leading-[1.25] overflow-hidden">{rec.title || "기록"}'),
    "기록 칩 제목: 2줄 clip",
  );
  ok(
    weekBoard.includes('className="min-w-0 break-all max-h-[2.5em] leading-tight text-[calc(14px*var(--fs))] text-ink-800 overflow-hidden"'),
    "루틴 행 이름: 2줄 clip",
  );
  ok(
    weekBoard.includes(
      'className="mt-0.5 block max-h-[1.25em] overflow-hidden break-all text-[calc(13px*var(--fs))] leading-tight text-ink-400"',
    ),
    "메모 한 줄: max-h-[1.25em] clip",
  );
  ok(!weekCode.includes("line-clamp"), "WeekBoard 에 line-clamp 0건");
});

test("WeekBoard 다일 막대(시간표·목록 모드): 1줄 고정 유지 + 제목 whitespace-nowrap clip", () => {
  const bars = weekCode.match(/overflow-hidden border pl-1\.5 pr-2 text-left text-\[calc\(12(?:\.5)?px\*var\(--fs\)\)\] font-medium leading-\[17px\]/g) ?? [];
  ok(bars.length === 2, "연결 막대 2곳 모두 overflow-hidden · leading-[17px] 유지");
  ok(weekBoard.includes('<span className="min-w-0 flex-1 overflow-hidden whitespace-nowrap">{event.title}</span>'), "시간표 모드 막대 제목 nowrap clip");
  ok(
    weekBoard.includes('cn("min-w-0 flex-1 overflow-hidden whitespace-nowrap", onResizeSpan && "pl-1.5", !cutEnd && onResizeSpan && "pr-1.5")'),
    "목록 모드 막대 제목 nowrap clip",
  );
  ok(!weekBoard.includes("min-w-0 flex-1 break-all\">{event.title}"), "막대 제목 break-all 제거");
  ok(!weekBoard.includes("›"), "WeekBoard 에 › 화살표 0건");
});

/* ───────────────────────── 4. 시간표(Timeline) 카드 ───────────────────────── */
test("Timeline: `…` 말줄임 대신 clip — truncate/line-clamp 0건", () => {
  const code = stripComments(timeline);
  ok(!code.includes("truncate") && !code.includes("line-clamp"), "Timeline truncate/line-clamp 0건");
  ok(code.includes('"block min-w-0 overflow-hidden whitespace-nowrap text-[calc(12px*var(--fs))] font-medium leading-[1.1]"'), "좁은 카드 제목 nowrap clip");
  ok(timeline.includes('<span className="min-w-0 overflow-hidden whitespace-nowrap">{event.title}</span>'), "compact 제목 nowrap clip");
  ok(
    timeline.includes('<span className="min-w-0 break-all max-h-[2.4em] leading-[1.2] overflow-hidden">{event.title}</span>'),
    "일반 카드 제목 2줄 고정 clip",
  );
});

/* ───────────────────────── 5. 상세 서랍·모달은 그대로 ───────────────────────── */
test("상세 본문(MonthSidePanel·WeekPanel·DdayView)은 임의로 잘라지지 않음(기존 동작 보존)", () => {
  for (const [name, src] of [["MonthSidePanel", sidePanel], ["WeekPanel", weekPanel], ["DdayView", ddayView]]) {
    ok(!src.includes("max-h-[2.4em]"), `${name}: 2줄 고정 clip 미적용(읽기용 본문 보존)`);
    ok(!src.includes("max-h-[2.6em]"), `${name}: 2줄 고정 clip 미적용(읽기용 본문 보존)`);
  }
});

/* ───────────────────────── 6. 회귀 가드 ───────────────────────── */
test("회귀 가드: A136 기능(하단 5탭 cqw · 알약 탭 · 프로젝트 7개) 무회귀 · 고정 text-[Npx] 0건", () => {
  const shell = read("src/components/AppShell.tsx");
  ok(shell.includes("text-[clamp(10.5px,calc((100cqw_-_68px)/16.7),14.5px)]"), "하단 5탭 cqw clamp 유지(A138 안 B)");
  ok(sidePanel.includes('data-month-drawer-tabs="true"') && weekPanel.includes('data-week-tabs="true"'), "서랍 B안 알약 탭 유지");
  ok(read("src/components/projects/ProjectsTab.tsx").includes("const CARD_OPEN_PREVIEW = 7;"), "프로젝트 기본 7개 설정 유지");
  for (const [name, src] of [["MonthView", monthView], ["WeekBoard", weekBoard], ["Timeline", timeline]]) {
    const code = stripComments(src);
    ok(!/text-\[\d+(?:\.\d+)?px\]/.test(code), `${name}: 고정 text-[Npx] 0건`);
    ok(!code.includes("border-[3px]"), `${name}: 새 3px 테두리 없음`);
  }
});

console.log(`\nA137 clip tests: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
