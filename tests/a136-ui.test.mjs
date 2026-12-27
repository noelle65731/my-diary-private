/**
 * A136: UI 계약 · 회귀 가드
 *
 *  - #1 AppShell 하단 5탭: 모바일 클러스터 보통 flex · 탭 스크롤러 100cqw clamp 글자 · px-[2px] · 예약 폭 7.5rem 제거(md 유지)
 *  - #2 WeekBoard: 프로젝트 행 할 일 카드 제목 line-clamp/말줄임 제거 · break-all 유지 · 배지 메타 줄 유지 (A137: max-h 2줄 고정 clip)
 *  - #3 MonthView: 다일 막대 1줄 고정 18px · overflow-hidden(clip) · grid 행 LANE_PITCH 고정 · 날짜 칸은 dayLanes+1 행부터 (A137에서 A136 2줄 auto 되돌림)
 *  - B: 배지 소비처(DdayPill·DdayView·WeekBoard·MonthView·WeekPanel·MonthSidePanel)가 공통 DDAY_BADGE_CLASS/drawerDoneBadge 만 사용 · `마감`/`완료` 글자 배지 0
 *  - C: 월간 알약 탭 진행|완료(기본 진행) · 완료 최근 4건 · 프로젝트 탭 링크 · 주간 알약 탭 이번 주 꼭|밀림|완료 · 안내 문구/구분선 제거
 *  - 회귀 가드: 비-MiniWindow 고정 text-[Npx] 0 · SYNCED_KV_KEYS 25 · 3px/2px 테두리 규칙
 *
 * 실행: node tests/a136-ui.test.mjs (bash work/a136-tests.sh 가 lib 컴파일 포함)
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const B = (name) => require(path.resolve(".test-build/lib", `${name}.js`));
const kv = B("synced-kv");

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
const same = (a, b, msg) => assert.deepEqual(a, b, msg);
const ok = (v, msg) => assert.equal(Boolean(v), true, msg);

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".next" || entry.name === ".test-build") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}
const srcFiles = walk(path.join(root, "src")).filter((f) => /\.(ts|tsx)$/.test(f));
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

const shell = read("src/components/AppShell.tsx");
const weekBoard = read("src/components/calendar/WeekBoard.tsx");
const monthView = read("src/components/calendar/MonthView.tsx");
const sidePanel = read("src/components/calendar/MonthSidePanel.tsx");
const weekPanel = read("src/components/calendar/WeekPanel.tsx");
const calendarTab = read("src/components/calendar/CalendarTab.tsx");
const ddayView = read("src/components/projects/DdayView.tsx");
const miniWindow = read("src/components/MiniWindow.tsx");
const pill = read("src/components/calendar/DdayPill.tsx");
const drawerLib = read("src/lib/dday-drawer.ts");
const ddayLib = read("src/lib/dday.ts");

/* ───────────────────────── #1 하단 5탭 ───────────────────────── */
test("#1 AppShell: 모바일은 클러스터가 보통 flex 칸 · 탭 스크롤러가 남은 폭 전부를 받아 5탭이 잘리지 않음 (A138 안 B)", () => {
  ok(shell.includes("px-2 pr-2 sm:gap-1.5 md:h-[3.4rem] md:px-6 md:pr-[15.2rem] lg:px-8"), "A138 안 B: px-2 pr-2 대칭 · 모바일 예약 폭 0 · md 예약 폭 유지");
  ok(!shell.includes("pr-[7.5rem]") && !shell.includes("pr-[7.15rem]") && !shell.includes("sm:pr-[10.2rem]"), "모바일 하드코딩 예약 폭 제거");
  ok(shell.includes("relative flex flex-none items-center gap-1 max-[389px]:gap-0.5 md:absolute md:right-6 md:top-1/2 md:-translate-y-1/2 md:gap-1.5"), "클러스터 모바일 flex · md 절대 위치");
  ok(shell.includes("[container-type:inline-size] md:flex-none md:[container-type:normal]"), "탭 래퍼 inline-size 컨테이너");
  ok(shell.includes("nav-pill tap-highlight-none flex-none whitespace-nowrap py-[6px] text-[clamp(10.5px,calc((100cqw_-_68px)/16.7),14.5px)] sm:px-3 sm:text-[calc(15px*var(--fs))] md:px-3 md:py-2"), "A138 안 B: 탭 글씨 clamp(10.5~14.5px · 폭 비례) · py 6px");
  ok(shell.includes('active ? "px-[11px] nav-pill-active" : "px-[4px]"'), "A138 안 B: 선택 탭 px 11px · 비선택 탭 px 4px");
  ok(shell.includes("gap-0.5 overflow-x-auto pr-0 sm:gap-1 md:flex-none md:gap-0.5 md:overflow-visible md:pr-0"), "스크롤러 pr-0");
  ok(shell.includes("text-[0.8em] font-semibold sm:text-[calc(12.5px*var(--fs))] md:text-[calc(14.5px*var(--fs))]"), "프로젝트 수 배지는 탭 글씨(em) 비례");
  ok(shell.includes('data-focus-timer-open="true"') && shell.includes('data-quick-add="true"'), "오른쪽 클러스터 요소 유지");
  const navBlock = shell.slice(shell.indexOf("<nav"), shell.indexOf("</nav>"));
  const tabBlock = navBlock.slice(0, navBlock.indexOf("ref={quickRef}"));
  same(tabBlock.match(/text-\[(?!calc\(|clamp\()[0-9.]+px\]/g) ?? [], [], "하단 탭 고정 text-[Npx] 0");
});

/* ───────────────────────── #2 주간 프로젝트 칸 말줄임 ───────────────────────── */
test("#2 WeekBoard: 프로젝트 행 할 일 제목 말줄임(line-clamp·truncate·text-ellipsis) 제거 + break-all", () => {
  const start = weekBoard.indexOf("data-week-task={task.id}");
  const cell = weekBoard.slice(start, weekBoard.indexOf('data-week-section="routines"'));
  ok(cell.includes('"break-all text-[calc(14px*var(--fs))] leading-[1.2]"'), "제목 break-all · leading-[1.2]");
  ok(cell.includes('"min-w-0 max-h-[2.4em] overflow-hidden text-ink-800"'), "A137: 제목 2줄 고정 높이(max-h 2.4em · overflow-hidden · clip)");
  ok(!/line-clamp-2 break-all/.test(cell), "제목 line-clamp-2 제거");
  ok(!meaningful(cell).includes("line-clamp"), "프로젝트 행 할 일 칸에 line-clamp 없음");
  ok(!meaningful(cell).includes("text-ellipsis") && !meaningful(cell).includes("truncate"), "truncate/ellipsis 없음");
  ok(cell.includes("data-week-badge-meta"), "배지 메타 줄(768 stackBadge) 유지");
  ok(weekBoard.includes('narrow ? "px-[3px] pr-1" : "px-1 pr-6"'), "칸 여백 유지");
  ok(weekBoard.includes('const showCancelChip = canceled && dueBadge?.text !== "취소";'), "A136(B): 취소 배지가 뜨는 칸은 상태 칩 `취소` 중복 생략");
});
function meaningful(s) {
  return stripComments(s);
}

/* ───────────────────────── #3 월간 다일 막대 ───────────────────────── */
test("#3 MonthView: 다일 막대 1줄 고정(18px)·overflow-hidden(clip) — grid 행 20px 고정 + 날짜 칸 dayLanes+1 (A137)", () => {
  ok(monthView.includes('"relative z-[5] flex h-[18px] items-center gap-1 overflow-hidden border pl-1.5 pr-2 text-left text-[calc(12.5px*var(--fs))] font-medium leading-[16px] transition"'), "A137(안 A): 막대 1줄 고정 18px + overflow-hidden + leading-[16px]");
  ok(monthView.includes("const BAR_FULL_HEIGHT = BAR_HEIGHT;"), "막대 높이 = BAR_HEIGHT(18)");
  ok(monthView.includes("height: BAR_FULL_HEIGHT") && monthView.includes('alignSelf: "start"'), "막대 style height 18px · 행 위쪽 정렬");
  ok(monthView.includes("gridTemplateRows: lanes > 0 ? `repeat(${lanes}, ${LANE_PITCH}px) minmax(0, 1fr)` : \"minmax(0, 1fr)\""), "grid 행: 막대 lane 20px 고정 + 날짜 칸 1fr");
  ok(monthView.includes("gridColumn: `${segment.startIdx + 1} / span ${segment.span}`") && monthView.includes("gridRow: `${segment.lane + 1}`"), "막대는 grid-column span · grid-row lane+1");
  ok(monthView.includes("gridRow: `${(dayLanes[dayIndex] ?? 0) + 1} / ${lanes + 2}`"), "날짜 칸은 지나가는 막대 수 아래 행에서 시작");
  ok(!monthView.includes("paddingTop: (dayLanes[dayIndex] ?? 0) * LANE_PITCH"), "예전 paddingTop 방식 제거");
  ok(!monthView.includes("BAR_TALL_PITCH") && !monthView.includes("barsFloor"), "A136 2줄 막대 높이 예약(36px/lane) 제거");
  ok(monthView.includes("style={{ minHeight: cellMinHeight + barsHeight }}"), "행 최소 높이 = 셀 + 막대(lane×20)");
  ok(monthView.includes('<span className="min-w-0 flex-1 overflow-hidden whitespace-nowrap">'), "막대 제목 1줄 nowrap + overflow-hidden(clip)");
  ok(!meaningful(monthView).includes("line-clamp"), "MonthView line-clamp 0건");
  ok(monthView.includes("spanSegments(activeEvents, cells, { includeAllDaySingles: !narrow })"), "좁은 화면에서는 하루짜리 종일 일정을 막대로 그리지 않음");
  ok(monthView.includes("(item.event.allDay && !narrow) || isSpanned(item.event)"), "좁은 화면 하루짜리 종일 일정은 날짜 칸 항목으로");
});

/* ───────────────────────── B: 배지 통일 소비처 ───────────────────────── */
test("B 배지 소비처: 공통 DDAY_BADGE_CLASS 만 사용 · `마감`/`완료` 고정 글자 배지 0건", () => {
  ok(pill.includes("DDAY_BADGE_CLASS[badge.tone]"), "DdayPill 공통 톤");
  ok(ddayView.includes("DDAY_BADGE_CLASS[tone]") && ddayView.includes("const tone = ddayTone(daysLeft);"), "DdayView 공통 톤(미완료만 — 완료·취소 제외)");
  ok(miniWindow.includes("DDAY_BADGE_CLASS[ddayTone(0)]") && miniWindow.includes("ddayLabel(0, \"task\")"), "MiniWindow 공통");
  ok(weekBoard.includes("DDAY_BADGE_CLASS, ddayLabel, ddayTone, eventDdayTarget, taskDdayTarget") || weekBoard.includes("taskDdayBadge"), "WeekBoard 공통 헬퍼");
  ok(sidePanel.includes("DDAY_BADGE_CLASS[tone]") && sidePanel.includes("DDAY_BADGE_CLASS[badge.tone]"), "MonthSidePanel 진행=톤 · 완료=배지 톤");
  ok(weekPanel.includes("DDAY_BADGE_CLASS[ddayToneKey]") && weekPanel.includes("DDAY_BADGE_CLASS[badge.tone]"), "WeekPanel 이번 주 꼭=톤 · 완료=배지 톤");
  for (const [name, src] of [["dday.ts", ddayLib], ["dday-drawer.ts", drawerLib], ["MonthSidePanel", sidePanel], ["WeekPanel", weekPanel], ["DdayView", ddayView], ["WeekBoard", weekBoard]]) {
    ok(!/text: "마감"/.test(src), `${name}: 고정 마감 글자 없음`);
    ok(!/DRAWER_DONE_BADGE/.test(src), `${name}: DRAWER_DONE_BADGE 잔존 없음`);
  }
  ok(!ddayLib.includes("bg-amber-100") && !ddayLib.includes("text-amber-800"), "미완료 배지 amber 제거");
  ok((stripComments(ddayLib).match(/bg-rose-100 text-rose-700/g) ?? []).length === 4, "today·overdue·soon·later 4개 모두 rose");
  ok(ddayLib.includes('if (task.status === "취소") return { text: "취소", tone: "done" };'), "취소 → 취소 회색");
  ok(ddayLib.includes('if (task.status === "완료") return { text: ddayLabel(delta, "task", options), tone: "done" };'), "완료 → D±N 회색");
});

/* ───────────────────────── C: B안 알약 탭 ───────────────────────── */
test("C MonthSidePanel: 헤더 알약 탭 진행 N | 완료 M(기본 진행) · 진행 12건 제한+외 N건 더 보기 · 완료 최근 4건+프로젝트 탭 링크", () => {
  ok(sidePanel.includes('data-month-drawer-tabs="true"') && sidePanel.includes('role="tablist"'), "알약 탭 그룹");
  ok(sidePanel.includes('tabButton("progress", "진행", progressCount)') && sidePanel.includes('tabButton("done", "완료", doneCount)'), "진행 | 완료 라벨 + 건수");
  ok(sidePanel.includes('const [tab, setTab] = useState<MonthDrawerTab>("progress");'), "기본 선택 = 진행");
  ok(sidePanel.includes("data-month-drawer-tab={key}") && sidePanel.includes("aria-pressed={active}"), "탭 접근성·확인 속성");
  ok(sidePanel.includes("const DDAY_DRAWER_LIMIT = 12;") && sidePanel.includes("const shownProgress = progressItems.slice(0, DDAY_DRAWER_LIMIT);"), "진행 12건 제한");
  ok(sidePanel.includes("{hiddenProgress}건 더 보기") && sidePanel.includes("onViewAllDday"), "외 N건 더 보기 링크");
  ok(sidePanel.includes("const DDAY_DONE_PREVIEW = 4;") && sidePanel.includes("const shownDone = doneItems.slice(0, DDAY_DONE_PREVIEW);"), "완료 최근 4건");
  ok(sidePanel.includes('data-month-view-all-projects="true"') && sidePanel.includes("전체는 프로젝트 탭에서 보기 ›") && sidePanel.includes("onClick={onViewAllProjects}"), "프로젝트 탭 링크 + 콜백");
  ok(sidePanel.includes("drawerDoneBadge(item)"), "완료·취소 배지 헬퍼");
  ok(sidePanel.includes("text-ink-400 line-through"), "완료·취소 제목 취소선");
  ok(sidePanel.includes('aria-label="취소한 항목"'), "취소 행 정적 표시");
  ok(sidePanel.includes("min-w-[2.85rem]") && sidePanel.includes("whitespace-nowrap"), "D-day 알약 최소 폭 유지");
});

test("C WeekPanel: 알약 탭 3개 이번 주 꼭|밀림|완료 · 한 줄 nowrap · 밀림 빨간 점 · 완료 최근 4건 · 안내 문구·구분선 제거", () => {
  ok(weekPanel.includes('data-week-tabs="true"') && weekPanel.includes('role="tablist"'), "알약 탭 그룹");
  ok(weekPanel.includes('{ key: "must", label: "이번 주 꼭", count: favorites.length }') && weekPanel.includes('{ key: "overdue", label: "밀림", count: overdueTasks.length }') && weekPanel.includes('{ key: "done", label: "완료", count: doneThisWeek.length }'), "3탭 라벨·건수");
  ok(weekPanel.includes('data-week-must-tab=') && weekPanel.includes('data-week-overdue-tab=') && weekPanel.includes('data-week-done-tab=') && weekPanel.includes('data-week-focus-tab={tabItem.key}'), "탭 확인 속성");
  ok(weekPanel.includes("inline-flex max-w-full flex-none items-center gap-0.5 rounded-full bg-paper-200 p-0.5"), "탭 줄 한 줄 컨테이너");
  ok(weekPanel.includes('"relative inline-flex flex-none items-center gap-0.5 whitespace-nowrap rounded-full px-2 py-[2px] text-[calc(12.5px*var(--fs))] font-semibold leading-[1.5] transition"'), "탭 알약 nowrap · px-2 · 컴팩트 글자");
  ok(weekPanel.includes('tabItem.key === "overdue" && overdueTasks.length > 0 ? (') && weekPanel.includes('rounded-full bg-rose-500" aria-hidden="true"'), "밀림 빨간 점");
  ok(weekPanel.includes("const DONE_PREVIEW_LIMIT = 4;") && weekPanel.includes("const shownDoneThisWeek = doneThisWeek.slice(0, DONE_PREVIEW_LIMIT);"), "완료 최근 4건");
  ok(!weekPanel.includes('data-week-done-divider="true"'), "완료 구분선 제거");
  ok(!weekPanel.includes("긴급·중요’ 할 일과 이번 주 마감"), "안내 문구 제거");
  ok(weekPanel.includes('data-week-view-all-projects="true"') && weekPanel.includes("전체는 프로젝트 탭에서 보기 ›") && weekPanel.includes("onClick={onViewAllProjects}"), "프로젝트 탭 링크");
  ok(weekPanel.includes("data-week-favorites") && weekPanel.includes("drawerDoneBadge(entry)"), "이번 주 꼭 목록 · 완료 행 배지");
  ok(weekPanel.includes('data-week-memo-section="true"') && weekPanel.includes('data-week-goals-section="true"'), "주간 메모·이번 주 목표 유지");
  /* 이번 주 꼭 목록에는 완료·취소 항목이 섞이지 않습니다(진행만). */
  ok(weekPanel.includes('const isOpen = task.status !== "완료" && task.status !== "취소";'), "이번 주 꼭 = 미완료만");
});

test("C CalendarTab: MonthSidePanel·WeekPanel 에 onViewAllProjects 연결(프로젝트 탭 이동)", () => {
  ok(calendarTab.includes("const goProjectsTab = () => {") && calendarTab.includes('setTab("projects");'), "goProjectsTab");
  ok((calendarTab.match(/onViewAllProjects=\{goProjectsTab\}/g) ?? []).length >= 4, "MonthSidePanel 3곳 + WeekPanel 1곳 연결");
  ok(calendarTab.includes("onViewAllProjects={goProjectsTab}\n    />"), "renderWeekPanel 연결");
});

/* ───────────────────────── 회귀 가드 ───────────────────────── */
test("회귀 가드: 비-MiniWindow 고정 text-[Npx] 0건 · SYNCED_KV_KEYS 25개 유지 · 3px/2px 테두리 규칙", () => {
  const hits = [];
  for (const file of srcFiles) {
    if (file.endsWith("MiniWindow.tsx")) continue;
    const code = stripComments(fs.readFileSync(file, "utf8"));
    if (/text-\[\d+(?:\.\d+)?px\]/.test(code)) hits.push(path.relative(root, file));
  }
  same(hits, [], "고정 text-[Npx] 0건");
  same(kv.SYNCED_KV_KEYS.length, 25, "SYNCED_KV_KEYS 25개");
  const found = new Set();
  for (const file of srcFiles) {
    const code = stripComments(fs.readFileSync(file, "utf8"));
    for (const m of code.matchAll(/["'`](my-diary:[A-Za-z0-9:_.*-]+)["'`]/g)) found.add(m[1]);
  }
  const keys = [...found].filter((key) => key !== "my-diary:*").sort();
  same(kv.unregisteredStorageKeys(keys), [], "미등록 my-diary:* 키 없음");
  for (const [name, src] of [["MonthSidePanel", sidePanel], ["WeekPanel", weekPanel], ["AppShell", shell], ["MonthView", monthView], ["DdayView", ddayView]]) {
    ok(!stripComments(src).includes("border-[3px]"), `${name}: 새 3px 테두리 없음`);
  }
  ok(!stripComments(sidePanel).includes("border-2"), "MonthSidePanel 2px 테두리 없음");
  ok(monthView.includes('rounded-2xl border border-line p-2"'), "월간 루틴 미니 달력 1px 유지");
  ok(weekBoard.includes("border-2 border-ink-700 bg-white"), "주간 틀 2px 토큰 유지");
});

console.log(`\nA136 UI tests: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
