/**
 * A122: 마감 시간(dueTime) · 탭 진입/재탭 규칙 · 태블릿 격자(메이슨리) · 설정 탭 통합 ·
 *       오늘 중앙 스크롤/반짝임 · 자정 갱신 · 되돌리기 토스트 · 밀린 할 일 원탭 미루기 ·
 *       진동/체크 애니메이션 · 하단 + 문맥 채우기 단위 테스트
 *
 * 실행:
 *   npx tsc src/lib/tab-rules.ts src/lib/notion-map.ts src/lib/richtext.ts src/lib/types.ts src/lib/date.ts \
 *     src/lib/reminders.ts src/lib/push-schedule.ts src/lib/quick-create.ts src/lib/backup.ts \
 *     src/lib/scroll-today.ts src/lib/use-today.ts src/lib/haptics.ts \
 *     --outDir .test-build --rootDir src --target es2022 --module commonjs --moduleResolution node --skipLibCheck --esModuleInterop
 *   node tests/a122-features.test.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const B = (name) => require(path.resolve(".test-build/lib", `${name}.js`));

const tabRules = B("tab-rules");
const notionMap = B("notion-map");
const dateLib = B("date");
const reminders = B("reminders");
const quickCreate = B("quick-create");
const backup = B("backup");
const scrollToday = B("scroll-today");
const useToday = B("use-today");
const haptics = B("haptics");

/** SettingsDialog 안에서 한 섹션 블록(다음 `{section === "…"` 전까지)만 잘라냅니다. */
function sectionBlock(src, key) {
  const marker = `{section === "${key}" ? (`;
  const start = src.indexOf(marker);
  if (start < 0) return "";
  const rest = src.slice(start + marker.length);
  const next = rest.search(/\n\s*\{section === "/);
  return next < 0 ? rest : rest.slice(0, next);
}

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

/* ───────────────────────── 1. 탭 진입/재탭 규칙 ───────────────────────── */
test("TAB_DEFAULT_VIEW: 5개 탭 기본 보기 — 주간/진행/주간/전체/주간", () => {
  assert.deepEqual(tabRules.TAB_DEFAULT_VIEW, {
    calendar: "week",
    projects: "tracks",
    binder: "weekly",
    archive: "",
    review: "weekly",
  });
  assert.equal(tabRules.defaultViewForTab("calendar"), "week");
  assert.equal(tabRules.defaultViewForTab("projects"), "tracks");
});

test("재탭: 캘린더 주간 ↔ 월간 토글(그 외 보기에선 주간)", () => {
  assert.equal(tabRules.nextRetapView("calendar", "week"), "month");
  assert.equal(tabRules.nextRetapView("calendar", "month"), "week");
  assert.equal(tabRules.nextRetapView("calendar", "day"), "week");
  assert.equal(tabRules.nextRetapView("calendar", "year"), "week");
  assert.equal(tabRules.nextRetapView("calendar", null), "week");
});

test("재탭: 프로젝트 진행 ↔ D-day 토글(그 외 보기에선 진행)", () => {
  assert.equal(tabRules.nextRetapView("projects", "tracks"), "dday");
  assert.equal(tabRules.nextRetapView("projects", "dday"), "tracks");
  assert.equal(tabRules.nextRetapView("projects", "priority"), "tracks");
  assert.equal(tabRules.nextRetapView("projects", "history"), "tracks");
});

test("재탭: 바인더·아카이브·회고는 기본 화면으로 리셋", () => {
  assert.equal(tabRules.nextRetapView("binder", "daily"), "weekly");
  assert.equal(tabRules.nextRetapView("binder", "notes"), "weekly");
  assert.equal(tabRules.nextRetapView("archive", "책"), "");
  assert.equal(tabRules.nextRetapView("review", "monthly"), "weekly");
});

test("탭 전환: 다른 탭이면 기본 화면으로 리셋, keepView(focus 점프)는 유지", () => {
  assert.equal(tabRules.shouldResetOnTabEnter("calendar", "projects"), true);
  assert.equal(tabRules.shouldResetOnTabEnter("projects", "projects"), false);
  assert.equal(tabRules.shouldResetOnTabEnter("calendar", "projects", true), false);
});

test("소스: ui.tsx 는 탭 전환 시 views 를 기본 보기로 되돌리고 focus 점프는 keepView 로 보호", () => {
  const ui = read("src/state/ui.tsx");
  assert.match(ui, /shouldResetOnTabEnter\(previous, next, opts\?\.keepView\)/);
  assert.match(ui, /TAB_DEFAULT_VIEW\[next\]/);
  assert.match(ui, /setTab\(TAB_FOR_RESOURCE\[resource\], \{ keepView: true \}\)/);
  assert.match(ui, /opts\?: \{ keepView\?: boolean \}/);
});

test("소스: AppShell 재탭 = 같은 탭 다시 누름(더블탭은 한 번만 실행)", () => {
  const shell = read("src/components/AppShell.tsx");
  assert.match(shell, /if \(tab === key\) \{/);
  assert.match(shell, /lastTap\.current\.key === key && now - lastTap\.current\.at < 420/);
  assert.match(shell, /requestReset\(key\)/);
  assert.match(shell, /setTab\(key\)/);
});

test("소스: 각 탭 리셋 콜백 — 캘린더/프로젝트 토글, 바인더·아카이브·회고 기본 리셋", () => {
  const cal = read("src/components/calendar/CalendarTab.tsx");
  assert.match(cal, /nextRetapView\("calendar", current\)/);
  assert.match(cal, /setMode\("all"\)/);
  const proj = read("src/components/projects/ProjectsTab.tsx");
  assert.match(proj, /nextRetapView\("projects", view\)/);
  assert.match(proj, /useTabReset\("projects"/);
  const binder = read("src/components/binder/BinderTab.tsx");
  assert.match(binder, /useTabReset\("binder", \(\) => \{[\s\S]*?setView\("weekly"\)/);
  const archive = read("src/components/archive/ArchiveTab.tsx");
  assert.match(archive, /useTabReset\("archive", \(\) => \{[\s\S]*?setCategory\("전체"\)/);
  const review = read("src/components/review/ReviewTab.tsx");
  assert.match(review, /useTabReset\("review", \(\) => \{[\s\S]*?setCursor\(today\)/);
});

test("소스: 아카이브 탭 기본 분류는 설정값과 무관하게 '전체'", () => {
  const archive = read("src/components/archive/ArchiveTab.tsx");
  assert.match(archive, /useState<"전체" \| ArchiveKindType>\("전체"\)/);
  assert.match(archive, /defaultKindRef/);
});

/* ───────────────────────── 2. 마감 시간(dueTime) ───────────────────────── */
const taskPage = (due) => ({
  id: "11111111-2222-3333-4444-555555555555",
  url: "https://www.notion.so/umana/abcdef",
  created_time: "2026-12-01T00:00:00.000Z",
  last_edited_time: "2026-12-01T00:00:00.000Z",
  properties: {
    제목: { type: "title", title: [{ plain_text: "원고 마감" }] },
    유형: { type: "select", select: { name: "할 일" } },
    분류: { type: "select", select: { name: "체험단" } },
    상태: { type: "status", status: { name: "미완료" } },
    날짜: { type: "date", date: null },
    마감일: { type: "date", date: due },
  },
});

test("mapTask: 마감일 Date 의 시각을 dueTime 으로 읽는다", () => {
  const timed = notionMap.mappers.projects(taskPage({ start: "2026-12-25T20:00:00+09:00" }));
  assert.equal(timed.due, "2026-12-25");
  assert.equal(timed.dueTime, "20:00");
  const dayOnly = notionMap.mappers.projects(taskPage({ start: "2026-12-25" }));
  assert.equal(dayOnly.due, "2026-12-25");
  assert.equal(dayOnly.dueTime, null);
  const none = notionMap.mappers.projects(taskPage(null));
  assert.equal(none.due, null);
  assert.equal(none.dueTime, null);
});

test("buildProperties: dueTime 이 있으면 YYYY-MM-DDTHH:mm:00+09:00, 없으면 YYYY-MM-DD", () => {
  const timed = notionMap.buildProperties("projects", { due: "2026-12-25", dueTime: "20:00" });
  assert.equal(timed["마감일"].date.start, "2026-12-25T20:00:00+09:00");
  const dayOnly = notionMap.buildProperties("projects", { due: "2026-12-25" });
  assert.equal(dayOnly["마감일"].date.start, "2026-12-25");
  const clearedTime = notionMap.buildProperties("projects", { dueTime: null }, taskPage({ start: "2026-12-25T20:00:00+09:00" }));
  assert.equal(clearedTime["마감일"].date.start, "2026-12-25", "날짜를 보내지 않고 시간만 지우면 날짜는 남습니다");
});

test("buildProperties: 날짜만 바뀌어도 기존 dueTime 보존(mergedDue)", () => {
  const current = taskPage({ start: "2026-12-25T20:00:00+09:00" });
  const moved = notionMap.buildProperties("projects", { due: "2026-12-26" }, current);
  assert.equal(moved["마감일"].date.start, "2026-12-26T20:00:00+09:00");
  const movedTimed = notionMap.buildProperties("projects", { due: "2026-12-28", dueTime: "09:30" }, current);
  assert.equal(movedTimed["마감일"].date.start, "2026-12-28T09:30:00+09:00");
  const cleared = notionMap.buildProperties("projects", { dueTime: null }, current);
  assert.equal(cleared["마감일"].date.start, "2026-12-25");
  const noDate = notionMap.buildProperties("projects", { due: null }, current);
  assert.deepEqual(noDate["마감일"], { date: null });
});

test("taskPeriodLabel: dueTime 이 있을 때만 시간을 붙인다", () => {
  assert.equal(dateLib.taskPeriodLabel({ due: "2026-12-25", dueTime: "20:00" }, { weekday: false }), "12/25 20:00");
  assert.equal(dateLib.taskPeriodLabel({ due: "2026-12-25", dueTime: "20:00" }), "12/25 금 20:00");
  assert.equal(dateLib.taskPeriodLabel({ due: "2026-12-25", dueTime: null }, { weekday: false }), "12/25");
  assert.equal(dateLib.taskPeriodLabel({ due: "2026-12-25" }, { weekday: false }), "12/25", "시간이 없는 기존 할 일은 그대로");
  assert.equal(
    dateLib.taskPeriodLabel({ date: "2026-12-20", due: "2026-12-25", dueTime: "20:00" }, { weekday: false }),
    "12/20 ~ 12/25 20:00",
  );
});

test("dueBadge·dueWithTime: 마감 시간이 있으면 배지에도 붙는다", () => {
  assert.equal(dateLib.dueBadge({ date: "2026-12-20", due: "2026-12-25", dueTime: "20:00" }), "마감 12/25 금 20:00");
  assert.equal(dateLib.dueBadge({ date: "2026-12-20", due: "2026-12-25" }), "마감 12/25 금");
  assert.equal(dateLib.dueWithTime("2026-12-25", "20:00"), "12/25 20:00");
  assert.equal(dateLib.dueWithTime("2026-12-25", ""), "12/25");
});

test("taskPeriodLabel: 시간 표기 설정(ampm)을 따른다", () => {
  dateLib.setClockFormat("ampm");
  try {
    assert.equal(dateLib.taskPeriodLabel({ due: "2026-12-25", dueTime: "20:00" }, { weekday: false }), "12/25 오후 8:00");
  } finally {
    dateLib.setClockFormat("24");
  }
  assert.equal(dateLib.taskPeriodLabel({ due: "2026-12-25", dueTime: "20:00" }, { weekday: false }), "12/25 20:00");
});

test("quick-create: dueTime 이 초안(prefill)과 '저장 후 계속 추가'에 그대로 이어진다", () => {
  const pre = quickCreate.prefillQuickCreate({ tab: "task", due: "2026-12-25", dueTime: "20:00" }, "2026-12-25");
  assert.equal(pre.due, "2026-12-25");
  assert.equal(pre.dueTime, "20:00");
  const next = quickCreate.continueQuickCreate(pre);
  assert.equal(next.dueTime, "20:00");
});

test("소스: TaskDetail·QuickCreateModal 에 마감 시간 입력칸과 지우기 버튼", () => {
  for (const rel of ["src/components/detail/TaskDetail.tsx", "src/components/editors/QuickCreateModal.tsx"]) {
    const src = read(rel);
    assert.match(src, /aria-label="마감 시간"/, `${rel}: 마감 시간 입력칸`);
    assert.match(src, /aria-label="마감 시간 지우기"/, `${rel}: 마감 시간 지우기`);
    assert.match(src, /type="time"/, `${rel}: type=time`);
    assert.match(src, /set\("dueTime"|setDueTime\(/, `${rel}: dueTime 상태 갱신`);
  }
  assert.match(read("src/state/store.tsx"), /dueTime: \(patch\["dueTime"\] as string \| null\) \?\? null/);
  assert.match(read("src/components/detail/TaskDetail.tsx"), /patch\.dueTime = draft\.due \? draft\.dueTime \|\| null : null/);
});

test("리마인더: 마감(baseDate=due, baseTime=dueTime) 기준으로 계산된다", () => {
  assert.equal(reminders.extractBaseTime("2026-12-25", "20:00"), "20:00");
  const before = reminders.DEFAULT_REMINDER_PRESETS.find((p) => p.id === "preset-before-120m");
  assert.equal(reminders.resolvePresetRemindAt("2026-12-25", "20:00", before), "2026-12-25T18:00");
  const dayBefore = { id: "t", kind: "day", offsetDays: -1, time: "09:00", useItemTime: true };
  assert.equal(reminders.resolvePresetRemindAt("2026-12-25", "20:00", dayBefore), "2026-12-24T20:00");
  assert.equal(reminders.resolvePresetRemindAt("2026-12-25", null, before), null);
});

test("소스: 마감 시간이 표시되는 화면(할 일 줄·D-day·바인더·주간 칸)에 연결됨", () => {
  const taskRow = read("src/components/projects/TaskRow.tsx");
  assert.match(taskRow, /taskPeriodLabel\(task\)/);
  const board = read("src/components/calendar/WeekBoard.tsx");
  /* A129: 디데이 배지와 함께 마감 시간은 별도 작은 알약으로 표시(PC·모바일 주간 모두) */
  assert.match(board, /!task\.startTime && task\.dueTime && task\.due && task\.due\.slice\(0, 10\) === day \? \([\s\S]{0,260}formatClock\(task\.dueTime\)/);
  assert.ok((board.match(/formatClock\(task\.dueTime\)/g) ?? []).length >= 2, "PC·모바일 주간 양쪽에 마감 시간 표시");
  const dday = read("src/components/projects/DdayView.tsx");
  assert.match(dday, /entry\.taskRef\?\.dueTime \? ` \$\{formatClock\(entry\.taskRef\.dueTime\)\}`/);
  const binder = read("src/components/binder/BinderTab.tsx");
  assert.match(binder, /task\.dueTime \? ` \$\{formatClock\(task\.dueTime\)\}`/);
});

/* ───────────────────────── 3. 태블릿 격자: 메이슨리·잘림 ───────────────────────── */
test("소스: ProjectsTab 격자는 CSS 세로 다단 메이슨리(columns + break-inside-avoid)", () => {
  const src = read("src/components/projects/ProjectsTab.tsx");
  assert.match(src, /data-masonry-grid="true"/);
  assert.match(src, /"columns-1 md:columns-2 lg:columns-3"/);
  assert.match(src, /"columns-1 md:columns-2 lg:columns-5"/);
  assert.match(src, /"columns-1 md:columns-2 lg:columns-4"/);
  assert.match(src, /mb-3 min-w-0 max-w-full break-inside-avoid/);
  assert.equal(src.includes("masonry-col-"), false, "행 단위 격자(열 묶음)가 남아 있으면 빈 공간이 생깁니다");
  assert.equal(src.includes("grid-cols-1 md:grid-cols-2 lg:grid-cols-4"), false);
});

test("소스: ProjectsTab 루트·격자에 가로 넘침 방지(max-w-full overflow-x-clip, min-w-0)", () => {
  const src = read("src/components/projects/ProjectsTab.tsx");
  assert.match(src, /className="min-w-0 max-w-full overflow-x-clip pb-24"/);
  assert.match(src, /<div className="mt-4 min-w-0 space-y-2">/);
  assert.match(src, /"min-w-0 max-w-full gap-3"/);
});

/* ───────────────────────── 4. 설정 탭 통합 정리 ───────────────────────── */
test("소스: 설정 탭에 '분류 · 색' 추가 — 분류 색·내 분류·아카이브 분류를 한곳에", () => {
  const src = read("src/components/SettingsDialog.tsx");
  assert.match(src, /\{ key: "categories", label: "분류 · 색" \}/);
  const block = sectionBlock(src, "categories");
  assert.ok(block.length > 0, "분류 · 색 섹션");
  assert.match(block, /data-category-colors="true"/);
  assert.match(block, /data-category-manage="true"/);
  assert.match(block, /data-archive-custom-kinds="true"/);
  assert.match(block, /CATEGORY_COLOR_CHOICES\.map/);
  assert.match(block, /removeCategory\(category\)/);
  assert.match(block, /addKind\(clean\)/);
  assert.match(block, /removeKind\(kind\)/);
  // 캘린더·프로젝트·아카이브 섹션에서 각각 제거됐는지
  const calBlock = sectionBlock(src, "calendar");
  assert.equal(calBlock.includes("data-category-colors"), false);
  const projBlock = sectionBlock(src, "projects");
  assert.equal(projBlock.includes("내 분류"), false);
  const archiveBlock = sectionBlock(src, "archive");
  assert.equal(archiveBlock.includes("data-archive-custom-kinds"), false);
});

test("소스: 미룬 횟수 보기는 프로젝트 → 캘린더로 이동", () => {
  const src = read("src/components/SettingsDialog.tsx");
  const calBlock = sectionBlock(src, "calendar");
  const projBlock = sectionBlock(src, "projects");
  assert.match(calBlock, /set\("showDeferCount"/);
  assert.equal(projBlock.includes('set("showDeferCount"'), false);
});

test("소스: 모양 탭 기기별 안내 정정 — 글자 크기·화면 밀도·화면 밝기·프라이버시 분류", () => {
  const src = read("src/components/SettingsDialog.tsx");
  assert.match(src, /글자 크기 · 화면 밀도 · 화면 밝기 · 프라이버시 분류는 이 기기에만 저장/);
  assert.match(src, /글자 크기 · 화면 밀도 · 화면 밝기 · 프라이버시 분류\(프라이버시 모드와 보여 줄 분류\)/);
});

test("소스: 화면에서 바로 누르는 토글 5개는 설정에서 제거(같은 키·화면 접근성 유지)", () => {
  const src = read("src/components/SettingsDialog.tsx");
  for (const key of ["showCompletedTasks", "showScheduleCard", "binderWeekSchedule", "archiveView", "archiveShowRating"]) {
    assert.equal(src.includes(`set("${key}"`), false, `${key} 설정 컨트롤이 남아 있습니다`);
  }
  // 화면 접근성(같은 저장 키를 쓰는 화면 컨트롤이 살아 있음)
  assert.match(read("src/components/projects/ProjectsTab.tsx"), /setSetting\("showCompletedTasks"/);
  assert.match(read("src/components/projects/ScheduleCard.tsx"), /setSetting\("showScheduleCard"/);
  assert.match(read("src/components/binder/BinderTab.tsx"), /setSetting\("binderWeekSchedule"/);
  assert.match(read("src/components/archive/ArchiveTab.tsx"), /setSetting\("archiveView"/);
  assert.match(read("src/components/archive/ArchiveTab.tsx"), /setSetting\("archiveShowRating"/);
});

test("소스: 연결 탭 — 개발자 안내는 접힌 details, JSON 백업 버튼 추가", () => {
  const src = read("src/components/SettingsDialog.tsx");
  assert.match(src, /<details[^>]*data-settings-accordion="setup"/);
  assert.match(src, /<details[^>]*data-settings-accordion="kit"/);
  assert.match(src, /data-backup-download="true"/);
  assert.match(src, /데이터 백업 \(JSON 저장\)/);
  assert.match(src, /buildBackupPayload/);
  assert.match(src, /downloadBackup\(payload\)/);
});

test("소스: 전체 설정 초기화 — 명확한 문구 + 2단계 확인", () => {
  const src = read("src/components/SettingsDialog.tsx");
  assert.match(src, /전체 설정 초기화/);
  assert.match(src, /data-reset-confirm="true"/);
  assert.match(src, /role="alertdialog"/);
  assert.match(src, /정말 초기화/);
  assert.match(src, /onClick=\{\(\) => setConfirmReset\(true\)\}/);
});

test("소스: 아카이브 설정 간소화 — 기본 분류만 남고 화면 토글 안내로 정리", () => {
  const src = read("src/components/SettingsDialog.tsx");
  const archiveBlock = sectionBlock(src, "archive");
  assert.match(archiveBlock, /archiveDefaultCategory/);
  assert.match(archiveBlock, /data-archive-screen-toggles="true"/);
  assert.equal(archiveBlock.includes("내 아카이브 분류</span>"), false);
});

/* 백업 JSON 생성 */
test("백업: buildBackupPayload — 5개 DB + 설정·회고, app/version/exportedAt", () => {
  const data = { calendar: [{ id: "e1" }], projects: [{ id: "p1" }], routines: [], binder: [{ id: "b1" }], archive: [{ id: "a1" }] };
  const at = new Date("2026-12-25T11:00:00.000Z");
  const payload = backup.buildBackupPayload({ data, settings: { fontSize: 6 }, reviews: { w1: { status: "draft" } }, exportedAt: at });
  assert.equal(payload.app, "my-diary");
  assert.equal(payload.version, 1);
  assert.equal(payload.exportedAt, "2026-12-25T11:00:00.000Z");
  assert.equal(payload.data.calendar.length, 1);
  assert.equal(payload.data.projects.length, 1);
  assert.equal(payload.data.routines.length, 0);
  assert.equal(payload.data.binder.length, 1);
  assert.equal(payload.data.archive.length, 1);
  assert.deepEqual(payload.settings, { fontSize: 6 });
  assert.deepEqual(payload.reviews, { w1: { status: "draft" } });
  const parsed = JSON.parse(backup.serializeBackup(payload));
  assert.equal(parsed.data.archive[0].id, "a1");
});

test("백업: 파일 이름 my-diary-backup-YYYY-MM-DD.json (월·일 두 자리)", () => {
  assert.equal(backup.backupFileName(new Date(2026, 11, 25)), "my-diary-backup-2026-12-25.json");
  assert.equal(backup.backupFileName(new Date(2027, 0, 5)), "my-diary-backup-2027-01-05.json");
  const minimal = backup.buildBackupPayload({ data: { calendar: [], projects: [], routines: [], binder: [], archive: [] } });
  assert.equal("settings" in minimal, false);
  assert.equal("reviews" in minimal, false);
});

/* ───────────────────────── 5. 오늘 중앙 스크롤 + 반짝임 ───────────────────────── */
test("오늘 스크롤: centeredScrollTop — 오늘이 화면 가운데 오도록 scrollTop 계산", () => {
  // 스크롤 영역(top=100, height=600) 안에서 오늘 칸(top=900, height=100) → 현재 0일 때 550
  assert.equal(scrollToday.centeredScrollTop(0, 900, 100, 600, 100, 1000), 550);
  // 이미 위쪽에 있어도 0 아래로 내려가지 않는다
  assert.equal(scrollToday.centeredScrollTop(0, 120, 100, 600, 100, 1000), 0);
  // 최대 스크롤을 넘지 않는다
  assert.equal(scrollToday.centeredScrollTop(0, 5000, 100, 600, 100, 800), 800);
});

test("오늘 스크롤: pickTodaySelector — 월간 칸·앵커·오늘 순으로 찾는다", () => {
  const sels = scrollToday.pickTodaySelector("2026-12-25");
  assert.deepEqual(sels, ['[data-month-cell="2026-12-25"]', '[data-today-anchor="2026-12-25"]', '[data-today="true"]']);
  const fakeRoot = { querySelector: (sel) => (sel.includes("data-today-anchor") ? { id: "anchor" } : null) };
  assert.deepEqual(scrollToday.findTodayElement(fakeRoot, "2026-12-25"), { id: "anchor" });
  assert.equal(scrollToday.findTodayElement(null, "2026-12-25"), null);
});

test("소스: CalendarTab·BinderTab '오늘' 버튼 → 중앙 스크롤(requestAnimationFrame) + 반짝임 신호", () => {
  const cal = read("src/components/calendar/CalendarTab.tsx");
  assert.match(cal, /data-today-button="true"/);
  assert.match(cal, /scrollTodayIntoCenter\(rootRef\.current, todayISO\(\)\)/);
  assert.match(cal, /requestAnimationFrame/);
  assert.match(cal, /todayPulse/);
  const binder = read("src/components/binder/BinderTab.tsx");
  assert.match(binder, /scrollTodayIntoCenter\(rootRef\.current, todayISO\(\)\)/);
  assert.match(binder, /data-today-button="true"/);
  assert.match(binder, /todayPulse/);
});

test("소스: 오늘 셀 반짝임 스타일 — 0.8초 링 + prefers-reduced-motion 존중", () => {
  const css = read("src/app/globals.css");
  assert.match(css, /@keyframes today-pulse-ring/);
  assert.match(css, /\.today-pulse\s*\{\s*animation: today-pulse-ring 0\.8s ease-out 1;/);
  const reduced = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
  assert.match(reduced.slice(0, 600), /\.today-pulse/);
  const month = read("src/components/calendar/MonthView.tsx");
  assert.match(month, /todayPulse && "today-pulse"/);
  const board = read("src/components/calendar/WeekBoard.tsx");
  assert.match(board, /todayPulse && isToday && "today-pulse"/);
});

/* ───────────────────────── 6. 자정 갱신 ───────────────────────── */
test("자정 갱신: msUntilNextMidnight — 23:59:30 이면 31초 뒤(다음 자정+1초)", () => {
  assert.equal(useToday.msUntilNextMidnight(new Date(2026, 11, 25, 23, 59, 30)), 31_000);
  const fromNoon = useToday.msUntilNextMidnight(new Date(2026, 11, 25, 12, 0, 0));
  assert.equal(fromNoon, 12 * 3600 * 1000 + 1000);
  assert.ok(useToday.msUntilNextMidnight(new Date(2026, 11, 25, 23, 59, 59, 999)) >= 1000);
});

test("자정 갱신: nextTodaySnapshot — 날짜가 같으면 null, 바뀌면 새 날짜", () => {
  assert.equal(useToday.nextTodaySnapshot("2026-12-25", "2026-12-25"), null);
  assert.equal(useToday.nextTodaySnapshot("2026-12-25", "2026-12-26"), "2026-12-26");
  assert.equal(useToday.nextTodaySnapshot(null, "2026-12-25"), "2026-12-25");
  assert.equal(useToday.nextTodaySnapshot("2026-12-25", ""), null);
});

test("소스: useTodayISO 훅 — setTimeout · focus · visibilitychange 세 경로로 갱신", () => {
  const hook = read("src/lib/use-today.ts");
  assert.match(hook, /setTimeout/);
  assert.match(hook, /addEventListener\("focus"/);
  assert.match(hook, /addEventListener\("visibilitychange"/);
  assert.match(hook, /useSyncExternalStore/);
  for (const rel of [
    "src/components/calendar/CalendarTab.tsx",
    "src/components/calendar/MonthView.tsx",
    "src/components/calendar/WeekBoard.tsx",
    "src/components/calendar/DayView.tsx",
    "src/components/calendar/YearView.tsx",
    "src/components/binder/BinderTab.tsx",
    "src/components/projects/ProjectsTab.tsx",
    "src/components/review/ReviewTab.tsx",
    "src/components/AppShell.tsx",
  ]) {
    assert.match(read(rel), /useTodayISO/, `${rel}: useTodayISO 사용`);
  }
});

/* ───────────────────────── 7. 되돌리기 토스트 ───────────────────────── */
test("소스: 완료·삭제 직후 4초 되돌리기 토스트 액션", () => {
  const store = read("src/state/store.tsx");
  assert.match(store, /function isUndoToastChange/);
  assert.match(store, /label: "되돌리기"/);
  assert.match(store, /notify\(label, "info", \{/);
  assert.match(store, /if \(changed\("trash"\) && patch\["trash"\] === true\) return true;/);
  assert.match(store, /status === "완료" \|\| status === "취소"/);
  const ui = read("src/state/ui.tsx");
  assert.match(ui, /action\?: ToastAction/);
  assert.match(ui, /action \? 4000 : 3800/);
  const shell = read("src/components/AppShell.tsx");
  assert.match(shell, /data-toast-action="true"/);
  assert.match(shell, /toast\.action\?\.run\(\)/);
});

/* ───────────────────────── 8. 밀린 할 일 원탭 미루기 ───────────────────────── */
test("소스: 밀린 할 일에 오늘·내일 원탭 버튼(주간 패널·할 일 줄·서랍)", () => {
  const panel = read("src/components/calendar/WeekPanel.tsx");
  assert.match(panel, /data-overdue-quick-actions="true"/);
  assert.match(panel, /data-overdue-quick="today"/);
  assert.match(panel, /data-overdue-quick="tomorrow"/);
  assert.match(panel, /onMoveTask\(task\.id, addDaysISO\(today, 1\)\)/);
  const row = read("src/components/projects/TaskRow.tsx");
  assert.match(row, /overdue && onMoveDate/);
  assert.match(row, /onMoveDate\(addDaysISO\(today, 1\)\)/);
  const drawer = read("src/components/projects/ProjectDrawer.tsx");
  assert.match(drawer, /onMoveDate=\{\(date\) => \{/);
});

/* ───────────────────────── 9. 진동 + 체크 애니메이션 ───────────────────────── */
test("haptics: 진동 미지원 환경에서 조용히 무시(에러 0)", () => {
  assert.equal(haptics.supportsVibrate(), false);
  assert.doesNotThrow(() => haptics.hapticTick(10));
});

test("소스: 완료·루틴 +1에 hapticTick, 체크 팝 애니메이션 클래스", () => {
  const store = read("src/state/store.tsx");
  assert.match(store, /hapticTick\(10\)/);
  assert.match(store, /patch\["status"\] === "완료"/);
  assert.match(store, /if \(target > \(check\??\.execCount \?\? 0\)\) hapticTick\(10\)/);
  const css = read("src/app/globals.css");
  assert.match(css, /\.chk\[data-on="true"\]/);
  assert.match(css, /@keyframes chk-pop/);
  assert.match(read("src/components/calendar/WeekBoard.tsx"), /"chk mt-\[1px\] flex h-\[15px\] w-\[15px\]/);
  assert.match(read("src/components/calendar/DayListPanel.tsx"), /"chk mt-\[5px\] flex h-\[15px\] w-\[15px\]/);
});

/* ───────────────────────── 10. 하단 + 문맥 채우기 ───────────────────────── */
test("소스: 하단 + 버튼 — 탭·서랍·보고 있는 날짜로 초안을 채운다", () => {
  const shell = read("src/components/AppShell.tsx");
  assert.match(shell, /data-quick-add="true"/);
  assert.match(shell, /openQuickCreate\(\{ tab: "event", date: calendarCursor \?\? today \}\)/);
  assert.match(shell, /projectContext/);
  assert.match(shell, /projectIds: \[projectContext\.id\]/);
  assert.match(shell, /if \(tab === "binder"\) \{[\s\S]*?setQuick\("diary"\)/);
  assert.match(shell, /if \(tab === "archive"\) \{[\s\S]*?setQuick\("memo"\)/);
  assert.match(shell, /quick === "diary" \? binderCursor : null/);
  assert.match(read("src/components/calendar/CalendarTab.tsx"), /setCalendarCursor\(cursor\)/);
  assert.match(read("src/components/projects/ProjectsTab.tsx"), /setProjectContext\(/);
  assert.match(read("src/components/binder/BinderTab.tsx"), /setBinderCursor\(cursor\)/);
});

console.log(`\nA122 tests: ${passed} passed, ${failures.length} failed`);
if (failures.length > 0) process.exit(1);
