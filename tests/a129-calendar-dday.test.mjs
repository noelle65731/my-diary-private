/**
 * A129: 캘린더 디데이 배지 통일 — 할 일 D-N / D-day / D+N / 마감, 일정(dday:1) D-N / D-day / D+N
 *       + 모바일 하단 5탭 글씨 확대(13.5px)·오른쪽 버튼 축소·겹침 0 — 단위 테스트
 *
 *  - lib/dday.ts: ddayLabel · ddayTone · taskDdayBadge · eventDdayBadge 공통 규칙
 *      할 일  : `할 일` 종류 + 마감일 칸(dayRoleOf === "due") 에서만. 미완료/미취소 → D-N·D-day·D+N,
 *               완료·취소 → 고정 `마감`(긴급 색 없음). 시작일 칸·하루짜리(only)·프로젝트는 배지 없음.
 *      일정  : `dday:1`(D-day로 표시)을 직접 켠 일정만, 기준 날짜(기간이면 endDate) 칸에만.
 *               dday:1 없는 일반 일정(요가 등)·완료·취소·삭제 일정은 배지 없음(A112 규칙 보존).
 *      (A134: 당일 표기는 할 일·일정·좁은 칸 구분 없이 `D-day` 하나로 통일)
 *  - 화면 연결: WeekBoard(PC·모바일 narrow·시간표 Timeline·연결 막대) · MonthView(월간 칸·일정 칩·막대)
 *               · DayListPanel(종일·시간·할 일) · DayView(종일·할 일·Timeline) · DdayPill
 *               · MonthSidePanel/WeekPanel 공통 글자·색 톤(A112 dday:1 필터 유지) · YearView 는 점만(변경 없음)
 *  - 하단 탭(AppShell): 13.5px·배지 11.5px·px 3px·예약 폭 7.5rem·오른쪽 버튼 모바일 h-8 w-8(30px)
 *               · 389px 이하 미세 조정 · sm/md 데스크톱 클래스 유지
 *
 * 실행:
 *   npx tsc src/lib/date.ts src/lib/dday.ts \
 *     --outDir .test-build --rootDir src --target es2022 --module commonjs --moduleResolution node --skipLibCheck --esModuleInterop
 *   node tests/a129-calendar-dday.test.mjs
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

/* ───────────────────────── 공통 규칙: 글자·색 톤 ───────────────────────── */
test("ddayLabel: 당일은 할 일·일정·좁은 칸 모두 D-day 하나로 통일 — D-N / D+N 공통", () => {
  same(dday.ddayLabel(3, "task"), "D-3");
  same(dday.ddayLabel(0, "task"), "D-day");
  same(dday.ddayLabel(0, "task", { compact: true }), "D-day");
  same(dday.ddayLabel(-2, "task"), "D+2");
  same(dday.ddayLabel(3, "event"), "D-3");
  same(dday.ddayLabel(0, "event"), "D-day");
  same(dday.ddayLabel(0, "event", { compact: true }), "D-day");
  same(dday.ddayLabel(-5, "event"), "D+5");
});

test("ddayTone: 오늘·지남 = 빨강, 3일 이내 = 노랑, 여유 = 중립, 완료 = 고정 마감", () => {
  same(dday.ddayTone(0), "today");
  same(dday.ddayTone(-1), "overdue");
  same(dday.ddayTone(1), "soon");
  same(dday.ddayTone(3), "soon");
  same(dday.ddayTone(4), "later");
  ok(dday.DDAY_BADGE_CLASS.today.includes("bg-rose-100") && dday.DDAY_BADGE_CLASS.today.includes("text-rose-700"), "오늘 = rose-100/rose-700");
  ok(dday.DDAY_BADGE_CLASS.overdue.includes("bg-rose-100") && dday.DDAY_BADGE_CLASS.overdue.includes("text-rose-700"), "지남 = rose");
  /* A136(B): 미완료는 D-3 이내든 여유 있든 전부 같은 붉은 톤 */
  ok(dday.DDAY_BADGE_CLASS.soon.includes("bg-rose-100") && dday.DDAY_BADGE_CLASS.soon.includes("text-rose-700"), "D-3 이내 = rose-100/rose-700");
  ok(dday.DDAY_BADGE_CLASS.later.includes("bg-rose-100") && dday.DDAY_BADGE_CLASS.later.includes("text-rose-700"), "여유 = rose-100/rose-700");
  ok(dday.DDAY_BADGE_CLASS.done.includes("bg-ink-900/[0.08]") && dday.DDAY_BADGE_CLASS.done.includes("text-ink-500"), "완료·취소 = 회색");
});

/* ───────────────────────── 할 일 배지 ───────────────────────── */
const taskBase = { kind: "할 일", status: "미완료", date: "2026-12-24", due: "2026-12-30" };

test("taskDdayBadge: 마감일 칸의 미완료 할 일 — D-3(노랑) / D-day(빨강) / D+2(빨강)", () => {
  same(dday.taskDdayBadge(taskBase, "2026-12-30", TODAY), { text: "D-3", tone: "soon" });
  same(dday.taskDdayBadge({ ...taskBase, date: "2026-12-20", due: "2026-12-27" }, "2026-12-27", TODAY), { text: "D-day", tone: "today" });
  same(dday.taskDdayBadge({ ...taskBase, date: "2026-12-20", due: "2026-12-25" }, "2026-12-25", TODAY), { text: "D+2", tone: "overdue" });
  same(dday.taskDdayBadge({ ...taskBase, date: "2026-12-20", due: "2027-01-10" }, "2027-01-10", TODAY), { text: "D-14", tone: "later" });
  /* 진행 중·대기 중도 미완료라 배지 표시 */
  same(dday.taskDdayBadge({ ...taskBase, status: "진행 중" }, "2026-12-30", TODAY).text, "D-3");
  same(dday.taskDdayBadge({ ...taskBase, status: "대기 중" }, "2026-12-30", TODAY).text, "D-3");
});

test("taskDdayBadge: 시작일 칸·마감일 없는 할 일은 배지 없음 — 하루짜리(only)는 A135(#2)에서 복구", () => {
  same(dday.taskDdayBadge(taskBase, "2026-12-24", TODAY), null, "시작일 칸");
  same(dday.taskDdayBadge(taskBase, "2026-12-27", TODAY), null, "중간 날");
  /* A135 #2 (W-02): 날짜 === 마감일이면 마감일 칸과 같은 배지 */
  same(dday.taskDdayBadge({ ...taskBase, date: "2026-12-27", due: "2026-12-27" }, "2026-12-27", TODAY), { text: "D-day", tone: "today" }, "하루짜리(only)");
  same(dday.taskDdayBadge({ kind: "할 일", status: "미완료", date: "2026-12-27", due: null }, "2026-12-27", TODAY), null, "due 없음(플래그 없음)");
});

test("taskDdayBadge: 완료는 기준일 대비 D+N 회색 · 취소는 `취소` 회색(A136 B), 프로젝트는 배지 없음", () => {
  same(dday.taskDdayBadge({ ...taskBase, date: "2026-12-18", status: "완료", due: "2026-12-20" }, "2026-12-20", TODAY), { text: "D+7", tone: "done" });
  same(dday.taskDdayBadge({ ...taskBase, status: "취소", due: "2026-12-30" }, "2026-12-30", TODAY), { text: "취소", tone: "done" });
  same(dday.taskDdayBadge({ ...taskBase, kind: "프로젝트" }, "2026-12-30", TODAY), null);
});

test("taskDdayBadge: 좁은 칸(compact)도 `D-day` — 오늘 외 글자는 그대로", () => {
  const todayTask = { ...taskBase, date: "2026-12-20", due: "2026-12-27" };
  same(dday.taskDdayBadge(todayTask, "2026-12-27", TODAY, { compact: true }).text, "D-day");
  same(dday.taskDdayBadge(taskBase, "2026-12-30", TODAY, { compact: true }).text, "D-3");
  same(dday.taskDdayBadge({ ...taskBase, status: "완료" }, "2026-12-30", TODAY, { compact: true }).text, "D-3");
});

/* ───────────────────────── 일정 배지 ───────────────────────── */
const evBase = { kind: "일정", date: "2026-12-29", endDate: null, memo: "메모\ndday:1", done: false, canceled: false, trash: false };

test("eventDdayBadge: dday:1 을 켠 일정 — 기준 날짜 칸에만 D-2 / D-day / D+N", () => {
  same(dday.eventDdayBadge(evBase, "2026-12-29", TODAY), { text: "D-2", tone: "soon" });
  same(dday.eventDdayBadge({ ...evBase, date: "2026-12-27" }, "2026-12-27", TODAY), { text: "D-day", tone: "today" });
  same(dday.eventDdayBadge({ ...evBase, date: "2026-12-25" }, "2026-12-25", TODAY), { text: "D+2", tone: "overdue" });
  same(dday.eventDdayBadge(evBase, "2026-12-28", TODAY), null, "기준 날짜가 아닌 칸");
  same(dday.eventDdayBadge({ ...evBase, date: "2027-01-20" }, "2027-01-20", TODAY), { text: "D-24", tone: "later" });
});

test("eventDdayBadge: 기간 일정은 끝일(endDate) 칸에만 — 시작일·중간 날은 배지 없음", () => {
  const multi = { ...evBase, date: "2026-12-24", endDate: "2026-12-26" };
  same(dday.eventDdayBadge(multi, "2026-12-24", TODAY), null, "시작일");
  same(dday.eventDdayBadge(multi, "2026-12-25", TODAY), null, "중간 날");
  same(dday.eventDdayBadge(multi, "2026-12-26", TODAY), { text: "D+1", tone: "overdue" }, "끝일");
});

test("eventDdayBadge: dday:1 없는 일반 일정(요가)·완료·취소·삭제·일정 외 종류는 배지 없음(A112 보존)", () => {
  same(dday.eventDdayBadge({ ...evBase, memo: "" }, "2026-12-29", TODAY), null, "일반 일정");
  same(dday.eventDdayBadge({ ...evBase, memo: "그냥 메모" }, "2026-12-29", TODAY), null, "dday 표시 없음");
  same(dday.eventDdayBadge({ ...evBase, memo: "dday:0" }, "2026-12-29", TODAY), null, "명시적 꺼짐");
  same(dday.eventDdayBadge({ ...evBase, done: true }, "2026-12-29", TODAY), null, "완료된 일정");
  same(dday.eventDdayBadge({ ...evBase, canceled: true }, "2026-12-29", TODAY), null, "취소된 일정");
  same(dday.eventDdayBadge({ ...evBase, trash: true }, "2026-12-29", TODAY), null, "휴지통 일정");
  same(dday.eventDdayBadge({ ...evBase, kind: "주간 목표" }, "2026-12-29", TODAY), null, "일정 외 종류");
});

/* ───────────────────────── 화면 연결 (소스 계약) ───────────────────────── */
const pill = read("src/components/calendar/DdayPill.tsx");
const weekBoard = read("src/components/calendar/WeekBoard.tsx");
const monthView = read("src/components/calendar/MonthView.tsx");
const dayList = read("src/components/calendar/DayListPanel.tsx");
const dayView = read("src/components/calendar/DayView.tsx");
const timeline = read("src/components/calendar/Timeline.tsx");
const sidePanel = read("src/components/calendar/MonthSidePanel.tsx");
const weekPanel = read("src/components/calendar/WeekPanel.tsx");
const yearView = read("src/components/calendar/YearView.tsx");
const shell = read("src/components/AppShell.tsx");

test("DdayPill: data-due-badge(할 일)·data-event-dday-badge(일정)·data-dday-tone·data-dday-text 를 남긴다", () => {
  ok(pill.includes('data-due-badge={kind === "task" ? "true" : undefined}'), "할 일 속성");
  ok(pill.includes('data-event-dday-badge={kind === "event" ? "true" : undefined}'), "일정 속성");
  ok(pill.includes("data-dday-tone={badge.tone}") && pill.includes("data-dday-text={badge.text}"), "톤·글자 속성");
  ok(pill.includes("DDAY_BADGE_CLASS[badge.tone]"), "공통 색 톤 사용");
});

test("WeekBoard: PC·모바일 narrow 모두 taskDdayBadge/eventDdayBadge 공통 배지 — 예전 diffDays 배지 계산 제거", () => {
  ok(weekBoard.includes('from "@/lib/dday"') && weekBoard.includes("taskDdayBadge") && weekBoard.includes("eventDdayBadge"), "공통 헬퍼 import");
  ok(!weekBoard.includes("diffDays(task.due"), "예전 PC 주간 dLeft 배지 계산 제거");
  ok(!weekBoard.includes("dayRoleOf"), "dayRoleOf 직접 호출 제거(공통 헬퍼로)");
  const taskBlock = weekBoard.slice(weekBoard.indexOf("const dueBadge = taskDdayBadge(task, day, today)"), weekBoard.indexOf("data-week-task={task.id}"));
  ok(taskBlock.length > 0, "할 일 배지 — 칸마다 taskDdayBadge(task, day, today)");
  ok(weekBoard.includes("!narrow && !stackBadge && dueBadge ? ("), "PC 넓은 화면 배지");
  /* A135(#4): 좁은 칸은 항상 아래 메타 줄(리마인더 벨 포함) — 조건은 `narrow ?` */
  ok(weekBoard.includes("!narrow && !stackBadge && dueBadge ? (") && /\{narrow \? \(\s*<span className="mt-0\.5 flex flex-wrap items-center gap-1">\s*<ReminderBell/.test(weekBoard), "모바일 narrow 메타 줄 배지 조건");
  ok(/renderDayEvent[\s\S]{0,400}eventDdayBadge\(event, day, today\)/.test(weekBoard), "일정 목록 줄 배지");
  ok((weekBoard.match(/const barBadge = eventDdayBadge\(event, days\[startIdx \+ span - 1\] \?\? "", today\)/g) ?? []).length === 2, "연결 막대(시간표·목록 모드) 끝날 기준 배지");
});

test("MonthView: 월간 칸 — taskDdayBadge(compact: narrow)·일정 칩·기간 막대 배지", () => {
  ok(monthView.includes("taskDdayBadge(item.task, day, today, { compact: narrow })"), "월간 할 일 배지(좁은 칸 compact)");
  ok(monthView.includes("eventDdayBadge(item.event, day, today, { compact: narrow })"), "월간 일정 칩 배지");
  ok(monthView.includes("eventDdayBadge(segment.event, cells[segment.startIdx + segment.span - 1] ?? \"\", today, { compact: narrow })"), "월간 기간 막대 끝날 배지");
  ok(!monthView.includes("dayRoleOf"), "예전 dayRoleOf 직접 호출 제거");
  ok(monthView.includes("DdayPillIf"), "공통 알약 컴포넌트 사용");
  /* 390px 월간 제목이 심하게 깨지지 않도록 오늘은 compact `오늘` — 전체 문구는 넓은 화면(>=1024)에만 */
  ok(monthView.includes("md:text-[calc(11.5px*var(--fs))]"), "월간 배지 글자 크기(모바일 10.5 → md 11.5)");
});

test("DayListPanel: 종일 일정·시간 일정·(시간 있는) 할 일·(시간 없는) 할 일 모두 공통 배지", () => {
  ok(dayList.includes("eventDdayBadge(event, day, today)"), "일정 배지");
  const taskCalls = dayList.match(/taskDdayBadge\(task, day, today\)/g) ?? [];
  ok(taskCalls.length === 2, "할 일 배지 2곳(시간 있음·없음)");
  ok(!dayList.includes("dayRoleOf"), "예전 dayRoleOf 마감 배지 제거");
  ok(dayList.includes("data-due-badge") || dayList.includes("DdayPillIf"), "공통 알약 사용");
});

test("DayView·Timeline: 종일 일정·오늘 할 일·시간표 카드 배지 — 완료/일반 일정은 eventDdayBadge 가 거른다", () => {
  ok(dayView.includes("eventDdayBadge(event, day, today)"), "DayView 종일 일정 배지");
  ok(dayView.includes("taskDdayBadge(task, day, today)"), "DayView 오늘 할 일 배지");
  ok(timeline.includes("eventDdayBadge(event, day, today)"), "Timeline 시간표 카드 배지");
  ok(timeline.includes("compactBadgeTime"), "좁은 2줄 카드에서 시간·배지·제목이 함께 보이도록 시작 시각만 표시");
});

test("MonthSidePanel·WeekPanel: 공통 ddayLabel/ddayTone/DDAY_BADGE_CLASS 로 글자·색 통일 — dday:1 필터 유지", () => {
  ok(sidePanel.includes("ddayLabel(item.daysLeft, item.kind, { compact: true })"), "사이드 패널 글자");
  ok(sidePanel.includes("DDAY_BADGE_CLASS[tone]"), "사이드 패널 색 톤");
  /* A135(#1): 기준은 공용 lib/dday-drawer.ts 로 옮겨졌고, 취소 제외·dday:1/마감 필터는 그대로 */
  const drawerLib = read("src/lib/dday-drawer.ts");
  ok(sidePanel.includes("buildDdayDrawer(tasks, events"), "MonthSidePanel 이 공용 buildDdayDrawer 사용");
  ok(drawerLib.includes("const target = taskDdayTarget(task);") && drawerLib.includes("const target = eventDdayTarget(event);"), "dday:1/마감 대상 필터 유지");
  ok(drawerLib.includes('const canceled = task.status === "취소";') && drawerLib.includes('if (done || canceled) {'), "A136(B): 취소·완료는 completed 로 분리(진행 목록에 안 섞임)");
  ok(drawerLib.includes("if (event.trash || event.canceled || event.done) continue;"), "완료·취소·삭제 일정 제외 유지");
  ok(weekPanel.includes("ddayLabel(ddayDelta, kind, { compact: true })") && weekPanel.includes("DDAY_BADGE_CLASS[ddayToneKey]"), "주간 패널 글자·색 톤");
  ok(/kind === "event"\s*\?\s*done\s*\?\s*""\s*:\s*eventDdayTarget/.test(weekPanel), "완료된 일정은 주간 패널 D-day 배지 숨김");
});

test("YearView: 연간 보기는 점 표시만 — D-day 글자 배지 없음(변경 없음)", () => {
  ok(!yearView.includes("D-"), "연간 보기에 D-day 문자열 없음");
  ok(yearView.includes("rounded-full bg-sky-500"), "점 표시 유지");
});

/* ───────────────────────── A129 추가: 모바일 하단 5탭 글씨 확대 ───────────────────────── */
test("AppShell 하단 탭: A138 안 B clamp 글자·px 11/4·py 6px·px-2 pr-2 대칭, 데스크톱(sm/md) 유지", () => {
  ok(shell.includes("px-2 pr-2 sm:gap-1.5 md:h-[3.4rem] md:px-6 md:pr-[15.2rem] lg:px-8"), "모바일 예약 폭 제거(flex 클러스터) · 데스크톱 유지");
  ok(shell.includes("nav-pill tap-highlight-none flex-none whitespace-nowrap py-[6px] text-[clamp(10.5px,calc((100cqw_-_68px)/16.7),14.5px)] sm:px-3 sm:text-[calc(15px*var(--fs))] md:px-3 md:py-2"), "탭 글씨 clamp(10.5~14.5px) · py 6px");
  ok(shell.includes('active ? "px-[11px] nav-pill-active" : "px-[4px]"'), "A138 안 B: 선택 px 11px · 비선택 px 4px");
  ok(shell.includes("text-[0.8em] font-semibold sm:text-[calc(12.5px*var(--fs))] md:text-[calc(14.5px*var(--fs))]"), "프로젝트 수 배지");
  ok(shell.includes("items-center gap-1 max-[389px]:gap-0.5 md:absolute md:right-6 md:top-1/2 md:-translate-y-1/2 md:gap-1.5"), "오른쪽 클러스터: 모바일 보통 flex · md 절대 위치");
});

test("AppShell 하단 탭: 오른쪽 플로팅 버튼 모바일 h-8 w-8(30px) · md 복원", () => {
  ok(shell.includes('inline-flex h-8 w-8 items-center justify-center gap-1.5 rounded-full border text-[calc(14px*var(--fs))] font-semibold shadow-soft transition active:scale-95 md:h-9 md:w-auto md:px-3.5'), "집중 타이머 버튼");
  ok(shell.includes('relative inline-flex h-8 w-8 items-center justify-center gap-1.5 rounded-full border border-paper-300 bg-white text-ink-700 shadow-soft transition hover:border-ink-400 hover:bg-paper-100 hover:text-ink-900 active:scale-95 md:h-9 md:w-auto md:px-3.5'), "알림 버튼");
  /* 5개 탭 라벨은 그대로 — 줄이거나 숨기지 않음 */
  for (const label of ["캘린더", "프로젝트", "바인더", "아카이브", "회고"]) ok(shell.includes(label), `탭 라벨 ${label}`);
});

test("AppShell 하단 탭: 하단 탭 영역에 새 고정 text-[Npx] 없음", () => {
  const navBlock = shell.slice(shell.indexOf("<nav"), shell.indexOf("</nav>"));
  const tabBlock = navBlock.slice(0, navBlock.indexOf("ref={quickRef}"));
  const fixed = tabBlock.match(/text-\[(?!calc\()[0-9.]+px\]/g) ?? [];
  same(fixed, [], "하단 탭에 고정 px 글자 크기 없음");
});

/* ───────────────────────── 무회귀: A121 테두리 규칙·A112 dday:1 규칙 ───────────────────────── */
test("A121 테두리 규칙 무회귀 — 캘린더 루틴 카드(월간 미니 달력) 1px, 두꺼운 테두리 삽입 없음", () => {
  ok(monthView.includes('rounded-2xl border border-line p-2"'), "루틴 미니 달력 1px 유지(A135: border-line 토큰)");
  same(monthView.includes("border-2 border-line"), false, "월간에 2px 날짜 테두리 없음");
  ok(!pill.includes("border-2") && !pill.includes("border-[3px]"), "DdayPill 은 테두리를 바꾸지 않음");
});

test("A112 규칙 무회귀 — 일정 배지는 eventDdayTarget(dday:1)에만 의존한다", () => {
  const src = read("src/lib/dday.ts");
  ok(/if \(event\.kind !== "일정"\) return null;[\s\S]{0,160}const target = eventDdayTarget\(event\);/.test(src), "eventDdayTarget 사용");
});

console.log(`\nA129 tests: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
