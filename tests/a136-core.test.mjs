/**
 * A136: 디데이 배지 규칙 통일(B) · 서랍 알약 탭 B안(C) · 프로젝트 카드 기본 7개(D) · 하단 5탭 잘림(#1) · 주간 말줄임(#2) · 월간 다일 막대(#3) — 핵심 로직 단위 테스트
 *
 *  - lib/dday.ts: 미완료 D-day(D-N · D-day · D+N) 색 전부 `bg-rose-100 text-rose-700` · 완료는 기준일 대비 D+N/D-day/D-N + 회색(done) ·
 *      취소는 글자 `취소` + 회색(done). eventDdayBadge 는 A112 규칙 그대로(완료·취소 일정 배지 없음).
 *  - lib/dday-drawer.ts: 완료·취소는 `completed` 로(취소는 canceled:true) — 진행 목록(upcoming·past)에 취소 절대 없음 ·
 *      `drawerDoneBadge` (완료 = D+N/D-day/D-N 회색, 취소 = `취소` 회색) · 완료 목록은 최근 기준일 순.
 *  - D 기본값 7: settings.tsx DEFAULT_SETTINGS.projectTaskPreview = 7 · ProjectsTab CARD_OPEN_PREVIEW = 7 ·
 *      ScheduleCard SCHEDULE_PREVIEW = 7 · DdayView past 기본 펼침 7 · 설정 드롭다운 3~8 유지 · 저장값(예: 4)은 덮어쓰지 않음(마이그레이션 없음).
 *
 * 실행: bash work/a136-tests.sh (모든 lib 컴파일 후 node tests/a136-core.test.mjs)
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
const drawer = B("dday-drawer");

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
const ROSE = "bg-rose-100 text-rose-700";
const GRAY = "bg-ink-900/[0.08] text-ink-500";

/* ───────────────────────── B: 배지 색·글자 통일 ───────────────────────── */
test("B DDAY_BADGE_CLASS: 미완료(today·overdue·soon·later) 전부 붉은 톤 하나 · done 회색", () => {
  for (const tone of ["today", "overdue", "soon", "later"]) {
    same(dday.DDAY_BADGE_CLASS[tone], ROSE, `${tone} = rose`);
  }
  same(dday.DDAY_BADGE_CLASS.done, GRAY, "done = 회색");
  same(Object.keys(dday.DDAY_BADGE_CLASS).sort(), ["done", "later", "overdue", "soon", "today"], "톤 목록");
});

test("B 미완료 taskDdayBadge: D-14 · D-3 · D-day · D+2 모두 같은 붉은 톤(soon/later 도 rose)", () => {
  const task = (due) => ({ kind: "할 일", status: "미완료", date: "2026-12-20", due });
  const cases = [
    ["2027-01-10", "D-14"],
    ["2026-12-30", "D-3"],
    ["2026-12-27", "D-day"],
    ["2026-12-25", "D+2"],
  ];
  for (const [due, text] of cases) {
    const badge = dday.taskDdayBadge(task(due), due, TODAY);
    same(badge.text, text, `${due} 글자`);
    same(dday.DDAY_BADGE_CLASS[badge.tone], ROSE, `${due} 색 = rose`);
  }
  /* 진행 중·대기 중도 미완료 = 붉은 톤 */
  for (const status of ["진행 중", "대기 중"]) {
    const badge = dday.taskDdayBadge({ ...task("2027-01-10"), status }, "2027-01-10", TODAY);
    same(dday.DDAY_BADGE_CLASS[badge.tone], ROSE, `${status} = rose`);
  }
});

test("B 완료 taskDdayBadge: 기준일 대비 D+N · D-day · D-N 글자 + 회색(done) — 예전 고정 `마감` 글자 없음", () => {
  const done = (due) => ({ kind: "할 일", status: "완료", date: "2026-12-01", due });
  same(dday.taskDdayBadge(done("2026-12-20"), "2026-12-20", TODAY), { text: "D+7", tone: "done" }, "지난 마감일");
  same(dday.taskDdayBadge(done("2026-12-27"), "2026-12-27", TODAY), { text: "D-day", tone: "done" }, "당일");
  same(dday.taskDdayBadge(done("2026-12-29"), "2026-12-29", TODAY), { text: "D-2", tone: "done" }, "남은 마감일");
  same(dday.taskDdayBadge(done("2026-12-27"), "2026-12-27", TODAY, { compact: true }), { text: "D-day", tone: "done" }, "좁은 칸도 같음");
  const src = read("src/lib/dday.ts");
  ok(!src.includes('text: "마감"'), "고정 `마감` 글자 제거");
});

test("B 취소 taskDdayBadge: 글자 `취소` + 회색(done), 마감일이 아닌 칸·프로젝트는 배지 없음", () => {
  const canceled = { kind: "할 일", status: "취소", date: "2026-12-20", due: "2026-12-30" };
  same(dday.taskDdayBadge(canceled, "2026-12-30", TODAY), { text: "취소", tone: "done" }, "마감일 칸");
  same(dday.taskDdayBadge(canceled, "2026-12-20", TODAY), null, "시작일 칸");
  same(dday.taskDdayBadge({ kind: "할 일", status: "취소", date: "2026-12-30", due: "2026-12-30" }, "2026-12-30", TODAY), { text: "취소", tone: "done" }, "하루짜리");
  same(dday.taskDdayBadge({ kind: "프로젝트", status: "취소", date: "2026-12-30", due: "2026-12-30" }, "2026-12-30", TODAY), null, "프로젝트 제외");
});

test("B 시작일 dday:1(마감일 없음) — 미완료 D-N rose · 완료 D-N 회색 · 취소 `취소` 회색", () => {
  const base = { kind: "할 일", date: "2027-01-05", due: null, memo: "메모\ndday:1" };
  same(dday.taskDdayBadge({ ...base, status: "미완료" }, "2027-01-05", TODAY), { text: "D-9", tone: "later" }, "미완료");
  same(dday.taskDdayBadge({ ...base, status: "완료" }, "2027-01-05", TODAY), { text: "D-9", tone: "done" }, "완료");
  same(dday.taskDdayBadge({ ...base, status: "취소" }, "2027-01-05", TODAY), { text: "취소", tone: "done" }, "취소");
  same(dday.taskDdayBadge({ ...base, status: "미완료", memo: "dday:0" }, "2027-01-05", TODAY), null, "dday:0 수동 끔");
});

test("B eventDdayBadge 무회귀: dday:1 일정만 · 완료·취소 일정은 배지 없음 · 색은 rose", () => {
  const ev = { kind: "일정", date: "2026-12-29", endDate: null, memo: "dday:1", done: false, canceled: false, trash: false };
  const badge = dday.eventDdayBadge(ev, "2026-12-29", TODAY);
  same(badge, { text: "D-2", tone: "soon" });
  same(dday.DDAY_BADGE_CLASS[badge.tone], ROSE);
  same(dday.eventDdayBadge({ ...ev, memo: "" }, "2026-12-29", TODAY), null, "일반 일정");
  same(dday.eventDdayBadge({ ...ev, done: true }, "2026-12-29", TODAY), null, "완료 일정");
  same(dday.eventDdayBadge({ ...ev, canceled: true }, "2026-12-29", TODAY), null, "취소 일정");
});

/* ───────────────────────── B · C: 서랍 기준 ───────────────────────── */
const TASKS = [
  { id: "tFuture", title: "다음 주 마감", kind: "할 일", status: "미완료", date: "2026-12-20", due: "2026-12-30" },
  { id: "tToday", title: "오늘 마감", kind: "할 일", status: "미완료", date: "2026-12-20", due: "2026-12-27" },
  { id: "tOverdue", title: "지난 미완료", kind: "할 일", status: "미완료", date: "2026-12-01", due: "2026-12-22" },
  { id: "tDone1", title: "완료1", kind: "할 일", status: "완료", date: "2026-12-01", due: "2026-12-21" },
  { id: "tDone2", title: "완료2", kind: "할 일", status: "완료", date: "2026-12-02", due: "2026-12-26" },
  { id: "tCancel1", title: "취소1", kind: "할 일", status: "취소", date: "2026-12-03", due: "2026-12-19" },
  { id: "tCancel2", title: "취소2", kind: "할 일", status: "취소", date: "2026-12-04", due: "2026-12-25" },
  { id: "tDone3", title: "완료3", kind: "할 일", status: "완료", date: "2026-12-05", due: "2026-12-18" },
  { id: "tDone4", title: "완료4", kind: "할 일", status: "완료", date: "2026-12-06", due: "2026-12-17" },
  { id: "tNextMonth", title: "다음 달", kind: "할 일", status: "완료", date: "2027-01-03", due: "2027-01-03" },
];
const EVENTS = [
  { id: "eDday", title: "디데이 일정", kind: "일정", date: "2026-12-29", memo: "dday:1" },
  { id: "eDone", title: "완료 일정", kind: "일정", date: "2026-12-29", memo: "dday:1", done: true },
];
const DEC = { from: "2026-12-01", to: "2026-12-31" };

test("C buildDdayDrawer: 진행(upcoming+past)은 미완료만 — 취소·완료 절대 안 섞임", () => {
  const out = drawer.buildDdayDrawer(TASKS, EVENTS, DEC, TODAY);
  same(out.upcoming.map((e) => e.id), ["tToday", "eDday", "tFuture"], "다가오는 = 오늘 → 먼 날");
  same(out.past.map((e) => e.id), ["tOverdue"], "지난 미완료");
  const progressIds = [...out.upcoming, ...out.past].map((e) => e.id);
  ok(!progressIds.some((id) => id.startsWith("tDone") || id.startsWith("tCancel")), "진행 목록에 완료·취소 없음");
  ok(out.upcoming.concat(out.past).every((e) => !e.done && !e.canceled), "진행 항목은 done·canceled 모두 false");
  ok(!progressIds.includes("eDone") && !progressIds.includes("tNextMonth"), "완료 일정·범위 밖 제외");
});

test("C buildDdayDrawer: completed = 완료 + 취소(최근 기준일 순) · canceled 플래그로 구분", () => {
  const out = drawer.buildDdayDrawer(TASKS, EVENTS, DEC, TODAY);
  same(out.completed.map((e) => e.id), ["tDone2", "tCancel2", "tDone1", "tCancel1", "tDone3", "tDone4"], "최근 기준일 순");
  same(out.completed.map((e) => e.canceled), [false, true, false, true, false, false], "취소 여부");
  same(out.completed.find((e) => e.id === "tDone2").done, true);
  same(out.all.length, out.upcoming.length + out.past.length + out.completed.length, "all = 진행 + 완료");
});

test("B drawerDoneBadge: 완료 = 기준일 대비 D+N/D-day/D-N 회색 · 취소 = 취소 회색", () => {
  same(drawer.drawerDoneBadge({ daysLeft: -3, canceled: false }), { text: "D+3", tone: "done" });
  same(drawer.drawerDoneBadge({ daysLeft: 0, canceled: false }), { text: "D-day", tone: "done" });
  same(drawer.drawerDoneBadge({ daysLeft: 2, canceled: false }), { text: "D-2", tone: "done" });
  same(drawer.drawerDoneBadge({ daysLeft: -3, canceled: true }), { text: "취소", tone: "done" });
  ok(!("DRAWER_DONE_BADGE" in drawer), "고정 완료 배지 상수 제거");
  const lib = read("src/lib/dday-drawer.ts");
  ok(!lib.includes('text: "완료"'), "`완료` 글자 배지 없음");
});

/* ───────────────────────── D: 프로젝트 기본 7개 + 더보기 ───────────────────────── */
test("D settings 기본 projectTaskPreview = 7 (3~8 범위 유지) · 저장값은 덮어쓰지 않음", () => {
  const settings = read("src/state/settings.tsx");
  ok(/projectTaskPreview: 7,/.test(settings), "DEFAULT_SETTINGS.projectTaskPreview = 7");
  ok(settings.includes("projectTaskPreview: Math.max(3, Math.min(8, Number(parsed.projectTaskPreview) || DEFAULT_SETTINGS.projectTaskPreview))"), "저장값 3~8 그대로 유지(4 저장 사용자는 4)");
  ok(settings.includes("projectViewVersion: 2,"), "projectViewVersion 유지(강제 마이그레이션 없음)");
  const dialog = read("src/components/SettingsDialog.tsx");
  ok(dialog.includes('{ value: "7", label: "7" }') && dialog.includes('value: "3"') && dialog.includes('value: "8"'), "설정 드롭다운 3~8 유지");
});

test("D 프로젝트·일정·D-day 카드 기본 노출 7 + `+N개 더 보기` / `접기` 토글", () => {
  const projects = read("src/components/projects/ProjectsTab.tsx");
  ok(projects.includes("const CARD_OPEN_PREVIEW = 7;"), "ProjectsTab CARD_OPEN_PREVIEW = 7");
  const schedule = read("src/components/projects/ScheduleCard.tsx");
  ok(schedule.includes("export const SCHEDULE_PREVIEW = 7;"), "ScheduleCard SCHEDULE_PREVIEW = 7");
  ok(schedule.includes("previewCount = SCHEDULE_PREVIEW"), "ScheduleCard 기본값 사용");
  const ddayView = read("src/components/projects/DdayView.tsx");
  ok(ddayView.includes("const DDAY_PAST_PREVIEW = 7;"), "DdayView past 기본 펼침 7");
  ok(ddayView.includes("col.rows.slice(0, pastExpandedLimit)") && ddayView.includes("col.rows.length > pastExpandedLimit"), "past 7개 초과 시 더 보기");
  ok(!ddayView.includes("col.rows.slice(0, 5)") && !ddayView.includes("col.rows.length - 5"), "하드코딩 5 제거");
  /* 카드 토글: previewList.length > previewCount → expanded ? 접기 : +N개 더 보기 */
  ok(projects.includes("const previewCount = Math.max(1, settings.projectTaskPreview);"), "ProjectCard 가 설정 개수 사용");
  ok(/previewList\.length > previewCount/.test(projects) && projects.includes("{expanded ? \"접기\" : `+${previewList.length - previewCount}개 더 보기`}"), "프로젝트 카드 더 보기/접기 토글");
  ok(projects.includes("previewCount={settings.projectTaskPreview}"), "일정 카드도 같은 설정값");
  ok(projects.includes("indexPreview.slice(0, CARD_OPEN_PREVIEW)") && projects.includes("indexPreview.length > CARD_OPEN_PREVIEW"), "Inbox 카드도 7개 + 토글");
  ok(projects.includes("const [expanded, setExpanded] = useState(false);") && projects.includes("setExpanded((cur) => !cur)"), "토글 상태");
});

console.log(`\nA136 core tests: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
