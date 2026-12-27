/**
 * A134: D-day 표기 통일 · 월간 우측 서랍(다가오는 위 / 지난 아래) · 태블릿(768) 깨짐 수정 — 단위 테스트
 *
 *  - lib/dday.ts: ddayLabel — delta === 0 이면 할 일·일정·좁은 칸(compact) 구분 없이 `D-day` 하나로 통일
 *      (delta > 0 → D-N, delta < 0 → D+N). taskDdayBadge·eventDdayBadge 도 같은 글자.
 *  - DdayView: 자체 하드코딩 `오늘 마감` + rose-50 톤 제거 → ddayLabel·ddayTone·DDAY_BADGE_CLASS 로 통일
 *  - MiniWindow: 하드코딩 `오늘 마감` 배지 → `D-day` + DDAY_BADGE_CLASS
 *  - MonthSidePanel: 다가오는 디데이(daysLeft >= 0, D-day→D-1→D-2…)가 위, 지난 디데이(daysLeft < 0,
 *      D+1→D+2…)는 구분선(`지난 디데이`) 아래 흐린 색으로. 12건 제한은 다가오는 것 우선, 전체 개수는 정확히.
 *  - WeekPanel: 알약 최소 폭 min-w-[2.85rem]
 *  - WeekBoard: 칸 폭 150px 미만(768·1024 태블릿)이면 디데이 배지를 제목 아래 줄로(stackBadge)
 *  - CalendarTab: 1024px 미만 상단 바 flex-wrap + 태블릿용 간격/여백, 모바일 뷰 전환 `루틴` 두 글자
 *  - MonthView·WeekBoard 기간 막대: 오른쪽 끝 배지 여백(pr-2)
 *
 * 실행:
 *   npx tsc src/lib/date.ts src/lib/dday.ts \
 *     --outDir .test-build --rootDir src --target es2022 --module commonjs --moduleResolution node --skipLibCheck --esModuleInterop
 *   node tests/a134-dday-drawer-tablet.test.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const B = (name) => require(path.resolve(".test-build/lib", `${name}.js`));

const dday = B("dday");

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

const TODAY = "2026-12-27";

/* ───────────────────────── lib/dday.ts: D-day 통일 ───────────────────────── */
test("ddayLabel: delta 0 은 할 일·일정·compact 구분 없이 `D-day`", () => {
  same(dday.ddayLabel(0, "task"), "D-day");
  same(dday.ddayLabel(0, "task", { compact: true }), "D-day");
  same(dday.ddayLabel(0, "event"), "D-day");
  same(dday.ddayLabel(0, "event", { compact: true }), "D-day");
  same(dday.ddayLabel(1, "task"), "D-1");
  same(dday.ddayLabel(12, "event"), "D-12");
  same(dday.ddayLabel(-1, "task"), "D+1");
  same(dday.ddayLabel(-7, "event"), "D+7");
});

test("taskDdayBadge·eventDdayBadge: 당일은 `D-day` + today 톤, 완료는 D-day 회색·취소는 취소 회색(A136 B)", () => {
  const dueToday = { kind: "할 일", status: "미완료", date: "2026-12-20", due: TODAY };
  same(dday.taskDdayBadge(dueToday, TODAY, TODAY), { text: "D-day", tone: "today" });
  same(dday.taskDdayBadge(dueToday, TODAY, TODAY, { compact: true }), { text: "D-day", tone: "today" });
  same(dday.taskDdayBadge({ ...dueToday, status: "완료" }, TODAY, TODAY), { text: "D-day", tone: "done" });
  same(dday.taskDdayBadge({ ...dueToday, status: "취소" }, TODAY, TODAY), { text: "취소", tone: "done" });
  const evToday = { kind: "일정", date: TODAY, endDate: null, memo: "dday:1", done: false, canceled: false, trash: false };
  same(dday.eventDdayBadge(evToday, TODAY, TODAY), { text: "D-day", tone: "today" });
  same(dday.eventDdayBadge(evToday, TODAY, TODAY, { compact: true }), { text: "D-day", tone: "today" });
});

test("A112 규칙 보존: dday:1 없는 일반 일정·완료·취소는 배지 없음, 마감일 칸의 할 일만", () => {
  const plain = { kind: "일정", date: TODAY, endDate: null, memo: "", done: false, canceled: false, trash: false };
  same(dday.eventDdayBadge(plain, TODAY, TODAY), null);
  same(dday.eventDdayBadge({ ...plain, memo: "dday:1", canceled: true }, TODAY, TODAY), null);
  same(dday.eventDdayBadge({ ...plain, memo: "dday:1", done: true }, TODAY, TODAY), null);
  same(dday.taskDdayBadge({ kind: "할 일", status: "미완료", date: "2026-12-20", due: TODAY }, "2026-12-20", TODAY), null, "시작일 칸");
  same(dday.taskDdayBadge({ kind: "프로젝트", status: "미완료", date: "2026-12-20", due: TODAY }, TODAY, TODAY), null, "프로젝트");
});

/* ───────────────────────── DdayView · MiniWindow 통일 ───────────────────────── */
test("DdayView: 하드코딩 `오늘 마감`·rose-50 제거 → ddayLabel·DDAY_BADGE_CLASS 공통", () => {
  const src = read("src/components/projects/DdayView.tsx");
  ok(!src.includes("오늘 마감"), "하드코딩 `오늘 마감` 제거");
  ok(!src.includes("bg-rose-50"), "예전 rose-50 톤 제거");
  ok(src.includes("DDAY_BADGE_CLASS, ddayLabel, ddayTone"), "공통 헬퍼 import");
  ok(src.includes('ddayLabel(daysLeft, "task")'), "badgeOf 가 ddayLabel 사용");
  ok(src.includes("DDAY_BADGE_CLASS[tone]"), "badgeOf 가 공통 색 톤 사용");
  ok(src.includes("data-dday-text={badge.text}") && src.includes("data-dday-tone={badge.tone}"), "확인용 속성");
  ok(src.includes("min-w-[3.4rem]") && src.includes("whitespace-nowrap"), "`D-day` 알약이 줄바꿈 없이 들어갈 최소 폭");
});

test("MiniWindow: 하드코딩 `오늘 마감` 배지 → `D-day` + DDAY_BADGE_CLASS, 임박 D-day 도 ddayLabel", () => {
  const src = read("src/components/MiniWindow.tsx");
  ok(!src.includes("오늘 마감"), "하드코딩 `오늘 마감` 제거");
  ok(src.includes("DDAY_BADGE_CLASS, ddayLabel, ddayTone"), "공통 헬퍼 import");
  ok(src.includes('ddayLabel(0, "task")'), "당일 배지 글자");
  ok(src.includes("DDAY_BADGE_CLASS[ddayTone(0)]"), "당일 배지 색 톤");
  ok(src.includes('ddayLabel(urgentDday.daysLeft, "task")'), "임박 D-day 한 줄도 같은 헬퍼");
  ok(src.includes("data-dday-text={ddayLabel(0, \"task\")}"), "확인용 속성");
});

/* ───────────────────────── MonthSidePanel: 다가오는 위 / 지난 아래 ───────────────────────── */
const sidePanel = read("src/components/calendar/MonthSidePanel.tsx");
const weekPanel = read("src/components/calendar/WeekPanel.tsx");
const weekBoard = read("src/components/calendar/WeekBoard.tsx");
const monthView = read("src/components/calendar/MonthView.tsx");
const calendarTab = read("src/components/calendar/CalendarTab.tsx");

test("MonthSidePanel: 다가오는(daysLeft>=0)은 위, 지난(daysLeft<0)은 아래 — 정렬 방향 (A135: 공용 buildDdayDrawer)", () => {
  const drawer = read("src/lib/dday-drawer.ts");
  ok(drawer.includes("(entry.daysLeft >= 0 ? upcoming : past).push("), "daysLeft 부호로 두 묶음 분리");
  ok(/return a\.daysLeft - b\.daysLeft/.test(drawer), "다가오는 것: D-day → D-1 → D-2 오름차순");
  ok(/return b\.daysLeft - a\.daysLeft/.test(drawer), "지난 것: D+1 → D+2 (최근 지난 순)");
  ok(drawer.includes("all: [...upcoming, ...past, ...completed]"), "표시 순서 = 다가오는 것 먼저, 완료는 맨 아래");
  ok(sidePanel.includes("buildDdayDrawer(tasks, events"), "MonthSidePanel 이 공용 기준 사용");
  ok(sidePanel.includes("const progressItems = [...ddayItems.upcoming, ...ddayItems.past];"), "진행 = 다가오는 것 → 지난 것");
  ok(sidePanel.includes("const doneItems = ddayItems.completed;"), "완료 탭 = completed(완료·취소)");
  ok(sidePanel.includes("const shownProgress = progressItems.slice(0, DDAY_DRAWER_LIMIT);"), "진행 목록 12건 제한");
});

test("MonthSidePanel(A136 C · B안): 알약 탭 진행|완료 · 완료는 최근 4건 · 전체는 프로젝트 탭 링크", () => {
  ok(sidePanel.includes("data-month-drawer-tabs=\"true\""), "알약 탭 그룹");
  ok(sidePanel.includes("tabButton(\"progress\", \"진행\", progressCount)") && sidePanel.includes("tabButton(\"done\", \"완료\", doneCount)"), "진행 N | 완료 M");
  ok(sidePanel.includes("const [tab, setTab] = useState<MonthDrawerTab>(\"progress\");"), "기본 선택 = 진행");
  ok(sidePanel.includes("const DDAY_DONE_PREVIEW = 4;") && sidePanel.includes("doneItems.slice(0, DDAY_DONE_PREVIEW)"), "완료는 최근 4건만");
  ok(sidePanel.includes("data-month-view-all-projects=\"true\"") && sidePanel.includes("전체는 프로젝트 탭에서 보기 ›"), "프로젝트 탭 링크");
  ok(sidePanel.includes("drawerDoneBadge(item)") && sidePanel.includes("DDAY_BADGE_CLASS[badge.tone]"), "완료·취소 배지 = 공통 헬퍼(회색)");
  ok(sidePanel.includes("<CheckIcon size={9} />"), "완료 체크 표시");
  ok(sidePanel.includes('data-dday-state={isCanceled ? "canceled" : "completed"}'), "행 상태 속성(completed/canceled)");
  ok(!/text-\[\d+(?:\.\d+)?px\]/.test(sidePanel), "MonthSidePanel 고정 text-[Npx] 없음");
});

test("MonthSidePanel: 12건 제한은 진행(다가오는 것 우선) · 전체 개수는 정확히 · dday:1 필터 유지 (A136: 완료·취소는 완료 탭)", () => {
  const drawer = read("src/lib/dday-drawer.ts");
  ok(sidePanel.includes("const DDAY_DRAWER_LIMIT = 12;"), "12건 상수");
  ok(sidePanel.includes("const shownProgress = progressItems.slice(0, DDAY_DRAWER_LIMIT);"), "진행 목록 12건 제한");
  ok(sidePanel.includes("const hiddenProgress = Math.max(0, progressCount - shownProgress.length);"), "외 N건 더 보기 개수");
  ok(sidePanel.includes("{hiddenProgress}건 더 보기"), "더 보기 링크");
  ok(sidePanel.includes("progressCount") && sidePanel.includes("doneCount"), "헤더 개수 = 진행 · 완료");
  ok(drawer.includes("const target = taskDdayTarget(task);") && drawer.includes("const target = eventDdayTarget(event);"), "dday:1·마감 대상 필터 유지");
  ok(drawer.includes('const canceled = task.status === "취소";') && drawer.includes("if (done || canceled) {"), "A136(B): 완료·취소는 completed 로, 진행 목록에 취소 안 섞임");
  ok(drawer.includes("if (event.trash || event.canceled || event.done) continue;"), "완료·취소·삭제 일정 제외 유지");
  ok(sidePanel.includes("ddayLabel(item.daysLeft, item.kind, { compact: true })"), "당일 글자도 공통 D-day");
  ok(sidePanel.includes("min-w-[2.85rem]") && sidePanel.includes("whitespace-nowrap"), "`D-day` 알약 최소 폭 · 줄바꿈 금지");
});

test("WeekPanel: 알약 최소 폭 min-w-[2.85rem] + 공통 D-day 글자", () => {
  ok(weekPanel.includes("ddayLabel(ddayDelta, kind, { compact: true })"), "공통 글자");
  ok(weekPanel.includes("min-w-[2.85rem]") && weekPanel.includes("whitespace-nowrap"), "`D-day` 알약 최소 폭");
  ok(weekPanel.includes("DDAY_BADGE_CLASS[ddayToneKey]"), "공통 색 톤 유지");
});

/* ───────────────────────── 768 태블릿: 주간 제목 뭉개짐 ───────────────────────── */
test("WeekBoard: 칸 폭 150px 미만이면 배지를 제목 아래 줄로(stackBadge) — 768·1024 태블릿", () => {
  ok(weekBoard.includes("const [stackBadge, setStackBadge] = useState(false);"), "stackBadge 상태");
  ok(weekBoard.includes("new ResizeObserver(sync)"), "보드 폭 변화 감지");
  ok(weekBoard.includes("colW < 150"), "실제 칸 폭 기준(150px)");
  ok(weekBoard.includes("setStackBadge(narrow || colW < 150)"), "narrow 는 항상 아래 줄");
  ok(weekBoard.includes("!narrow && !stackBadge && dueBadge ? ("), "넓은 칸에서만 제목 옆 배지");
  ok(weekBoard.includes('data-week-badge-meta="true"'), "아래 줄 메타 배지");
  ok(/!narrow && stackBadge && \(canceled \|\| waiting \|\| !!dueBadge\)/.test(weekBoard), "아래 줄 조건");
  ok(weekBoard.includes("!narrow && !stackBadge && waiting ? ("), "대기 배지도 넓은 칸에서만 제목 옆");
  /* 배지 메타 줄은 제목 줄 다음에 나와야 합니다(제목 폭을 줄이지 않음). */
  const titleBlock = weekBoard.slice(weekBoard.indexOf("line-clamp-2 break-keep"), weekBoard.indexOf("data-week-badge-meta"));
  ok(!titleBlock.includes("DdayPill\n") || titleBlock.indexOf("!narrow && !stackBadge && dueBadge") >= 0, "메타 배지 이전 제목 줄에는 넓은 칸 배지만");
});

/* ───────────────────────── 768 태블릿: 월간 상단 바 ───────────────────────── */
test("CalendarTab 상단 바: 1024px 미만 flex-wrap + 태블릿 간격 조정", () => {
  ok(calendarTab.includes('className="flex flex-none flex-wrap items-center gap-1 pb-1 lg:flex-nowrap lg:gap-1.5 lg:overflow-visible"'), "lg 미만 줄바꿈 허용");
  ok(calendarTab.includes('px-1 py-1 text-[calc(13px*var(--fs))] font-medium leading-none transition sm:px-2 sm:text-[calc(13.5px*var(--fs))] lg:px-2.5'), "뷰 전환 버튼 여백(모바일 4px·sm 8px·lg 10px)");
  ok(calendarTab.includes('<span>루틴</span>'), "모바일 뷰 전환 `루틴` 두 글자");
  ok(!calendarTab.includes('<span className="sm:hidden">루</span>'), "한 글자 `루` 제거");
  ok(calendarTab.includes('className="ml-auto flex flex-none items-center gap-1 lg:gap-1.5"'), "오른쪽 버튼 묶음 간격");
  ok((calendarTab.match(/transition xl:hidden|transition xl:px-2\.5/g) ?? []).length >= 3, "월간 보조 버튼·할 일 토글 여백(px-2 → xl px-2.5)");
});

/* ───────────────────────── 기간 막대 끝 배지 여백 ───────────────────────── */
test("기간 막대(월간·주간) 오른쪽 끝 여백 pr-2 — D-day/D+N 배지가 둥근 모서리에 붙지 않게 (A136 #3: 고정 높이·overflow-hidden 제거)", () => {
  ok(monthView.includes('relative z-[5] flex min-h-[18px] items-center gap-1 border py-[1px] pl-1.5 pr-2 text-left text-[calc(12.5px*var(--fs))] font-medium leading-tight transition'), "월간 기간 막대");
  ok(!monthView.includes('overflow-hidden border pl-1.5 pr-2 text-left'), "월간 막대 overflow-hidden 제거");
  const weekBars = weekBoard.match(/overflow-hidden border pl-1\.5 pr-2 text-left/g) ?? [];
  same(weekBars.length, 2, "주간 연결 막대(시간표·목록 모드) 2곳");
});

/* ───────────────────────── 무회귀: 테두리 규칙 ───────────────────────── */
test("A121 테두리 규칙 무회귀 — 이번 배치 파일에 새 3px/2px 테두리 없음", () => {
  for (const [name, src] of [
    ["MonthSidePanel", sidePanel],
    ["DdayView", read("src/components/projects/DdayView.tsx")],
    ["WeekBoard", weekBoard],
    ["CalendarTab", calendarTab],
  ]) {
    ok(!src.includes("border-[3px]"), `${name}: 3px 테두리 삽입 없음`);
  }
  ok(!sidePanel.includes("border-2"), "MonthSidePanel: 2px 테두리 없음");
});

console.log(`\nA134 tests: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
