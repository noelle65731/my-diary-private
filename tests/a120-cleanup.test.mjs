/**
 * A120: 외관·중복 정리 단위 테스트 (소스 계약 검증)
 *  - 다크 모드 프로젝트 카드: 하드코딩 #ffffff 바탕 제거, 카드 바탕은 bg-white(테마 서피스)
 *  - A121: 네모 칸 테두리 두께 규칙 — 프로젝트·우선순위·회고 사분면·바인더 일간 좌우 = 3px, 아카이브·바인더 노트·회고 통계·자유 메모·상세 입력 박스 = 2px, 캘린더 루틴 미니 달력 = 1px 유지
 *  - QuickCreateModal 단일 생성 경로: QuickAddPopover 제거, CalendarTab 의 모든 생성 진입이 openQuickCreate
 *  - 죽은 코드 제거: ModeChips showColorPalette / 분류 색 팔레트
 *  - 알림 종 중복 2→1: AppShell 알림함 버튼 1개
 *  - Inbox 카드 문구·한영 정리: index 배지·미분류 3중 문구·+ new 제거
 *  - 아카이브 휴지통 일원화: 인페이지 trashMode 제거 → openTrash("archive")
 *  - 모바일 4탭 슬림 헤더: Calendar(넘침 방지 wrap · tabular-nums), Binder/Archive/Review ⋯ 시트
 *  - 용어 통일: 이번 주 꼭 = 별 아이콘, 고정 = 핀 아이콘
 *
 * 실행:
 *   node tests/a120-cleanup.test.mjs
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

/* ── 1. 다크 모드 프로젝트 카드 대비 + A121 3px 테두리 원복 ── */
test("프로젝트 카드: 하드코딩 #ffffff 바탕 제거 + 4면 border-[3px] 컬러 테두리 + 상단 색 띠 없음", () => {
  const src = read("src/components/projects/ProjectsTab.tsx");
  assert.equal(/color-mix\(in srgb, \$\{pastel\.line\} 3%, #ffffff\)/.test(src), false, "흰색 고정 바탕이 남아 있으면 다크에서 글자가 묻힙니다");
  assert.equal(src.includes("data-project-accent"), false, "상단 1줄 색 띠가 남아 있습니다");
  assert.equal((src.match(/border-\[3px\]/g) ?? []).length, 4, "프로젝트 카드·Inbox·일정 카드·루틴 카드·우선순위 사분면에 3px 테두리가 있어야 합니다");
  assert.match(src, /style=\{\{ borderColor: pastel\.line \}\}/);
  assert.match(src, /rounded-2xl border-\[3px\] bg-white px-3\.5 py-3 shadow-soft/);
  assert.match(src, /rounded-2xl border-\[3px\] border-ink-300\/65 bg-white px-3 py-3/);
  assert.match(src, /min-h-\[10\.5rem\] rounded-2xl border-\[3px\] px-3 py-2\.5/);
  assert.match(src, /text-ink-900">\{project\.title\}/);
});

test("다크 모드 토큰: 카드 서피스(--c-white)·선(--c-line)·글자(--c-ink-900)가 어두운 바탕/밝은 글자로 뒤집힘", () => {
  const css = read("src/app/globals.css");
  const dark = css.slice(css.indexOf('html[data-appearance="dark"] {'));
  assert.match(dark, /--c-white:\s*30 30 34;/);
  assert.match(dark, /--c-ink-900:\s*240 238 234;/);
  assert.match(dark, /--c-line:\s*56 56 64;/);
});

test("ScheduleCard·우선순위 사분면·ReviewTab 사분면: 4면 border-[3px] 컬러 테두리", () => {
  const sched = read("src/components/projects/ScheduleCard.tsx");
  assert.match(sched, /border-\[3px\] px-3\.5 py-3 transition/);
  assert.match(sched, /border-ink-300\/65 bg-white\/70 hover:border-ink-400\/80/);
  const tone = read("src/components/common/tone.ts");
  assert.match(tone, /panel: "bg-white border-red-500"/);
  assert.match(tone, /panel: "bg-white border-blue-500"/);
  assert.match(tone, /panel: "bg-white border-emerald-500"/);
  assert.match(tone, /panel: "bg-white border-paper-400"/);
  const review = read("src/components/review/ReviewTab.tsx");
  assert.equal((review.match(/rounded-2xl border-\[3px\] bg-white p-4 shadow-soft/g) ?? []).length, 4, "회고 4사분면 모두 3px 테두리여야 합니다");
  assert.match(review, /rounded-2xl border-2 bg-white p-4 shadow-soft transition-colors/);
  assert.match(review, /rounded-2xl border-2 border-paper-400 bg-white px-3\.5 py-2\.5/);
});

test("A121: 아카이브 카드·목록 항목은 4면 border-2 분류 색 테두리", () => {
  const card = read("src/components/archive/ArchiveCard.tsx");
  assert.match(card, /relative overflow-hidden rounded-2xl border-2 bg-white transition/);
  assert.match(card, /style=\{selected \? undefined : \{ borderColor: style\.border \}\}/);
  const tab = read("src/components/archive/ArchiveTab.tsx");
  assert.match(tab, /group relative flex items-center gap-2 rounded-xl border-2 px-2\.5 py-2 transition/);
  assert.match(tab, /style=\{isSelected \? undefined : \{ borderColor: style\.border \}\}/);
  const look = read("src/state/archive-look.tsx");
  assert.equal((look.match(/border: "color-mix\(in srgb, var\(--pastel-/g) ?? []).length, 10, "열 가지 분류 색 모두 2px 테두리 색을 가져야 합니다");
});

test("A121: 바인더 일간 좌우 칸은 border-[3px], 노트 카드는 border-2, 루틴 미니 달력은 1px 유지 + 크기 축소", () => {
  const binder = read("src/components/binder/BinderTab.tsx");
  assert.equal((binder.match(/rounded-2xl border-\[3px\] border-paper-400/g) ?? []).length, 3, "일간 일기 칸·빈 칸·이 날의 일정·할 일 칸이 3px 테두리여야 합니다");
  assert.match(binder, /flex cursor-pointer flex-col rounded-2xl border-2 px-3\.5 py-3 text-left transition hover:border-ink-400/);
  assert.match(binder, /rounded-2xl border-2 border-paper-400 px-4 py-3/);
  const month = read("src/components/calendar/MonthView.tsx");
  /* A135(W-06): 하드코딩 #cbd5e1 → 테마 토큰 border-line (1px 유지) */
  assert.match(month, /rounded-2xl border border-line p-2"/, "루틴 미니 달력 테두리는 1px 그대로여야 합니다");
  assert.equal(month.includes("border-2 border-line"), false);
  assert.match(month, /h-\[1\.35rem\] xl:h-\[1\.2rem\]/);
  assert.match(month, /h-\[1\.35rem\] items-center justify-center rounded-md text-\[calc\(12px\*var\(--fs\)\)\] tabular-nums transition xl:h-\[1\.2rem\] xl:text-\[calc\(11px\*var\(--fs\)\)\]/);
  const side = read("src/components/calendar/MonthSidePanel.tsx");
  assert.equal(side.includes("border-[3px]"), false);
  assert.equal(side.includes("border-2"), false);
  const cal = read("src/components/calendar/CalendarTab.tsx");
  assert.match(cal, /mt-2 grid grid-cols-2 items-start gap-1\.5/);
  assert.match(cal, /w-\[20rem\] flex-none xl:block" data-month-routine-panel="true"/);
});

test("A121: 상세·편집창의 일시·분류·프로젝트 입력 박스는 border-2", () => {
  for (const rel of [
    "src/components/detail/TaskDetail.tsx",
    "src/components/detail/EventDetail.tsx",
    "src/components/editors/QuickCreateModal.tsx",
  ]) {
    const src = read(rel);
    assert.match(src, /rounded-xl border-2 border-paper-400 bg-white px-3 py-2 text-\[calc\(12\.5px\*var\(--fs\)\)\]/, `${rel}: 분류·프로젝트 박스가 2px가 아닙니다`);
    assert.match(src, /space-y-2 rounded-xl border-2 border-paper-400 bg-white p-3/, `${rel}: 일시 박스가 2px가 아닙니다`);
    assert.equal(src.includes("rounded-xl border border-paper-300 bg-white px-3 py-2 text-[calc(12.5px*var(--fs))]"), false, `${rel}: 1px 분류·프로젝트 박스가 남아 있습니다`);
    assert.equal(src.includes("space-y-2 rounded-xl border border-paper-300 bg-white p-3"), false, `${rel}: 1px 일시 박스가 남아 있습니다`);
  }
});

/* ── 2. QuickCreateModal 단일 생성 경로 ── */
test("QuickAddPopover 삭제 + CalendarTab 의 생성 진입이 모두 openQuickCreate", () => {
  assert.equal(fs.existsSync(path.join(root, "src/components/common/QuickAddPopover.tsx")), false);
  const cal = read("src/components/calendar/CalendarTab.tsx");
  assert.equal(cal.includes("QuickAddPopover"), false);
  assert.equal(cal.includes("setQuickAdd"), false);
  assert.equal(cal.includes("quickAdd"), false);
  // 월/주/3일/헤더 추가/N 단축키 모두 통합 모달
  assert.match(cal, /onCreate=\{\(date\) => openQuickCreate\(\{ tab: "event", date \}\)\}/);
  assert.match(cal, /onCreate=\{\(date, startTime\) => openQuickCreate\(\{ tab: "event", date, startTime: startTime \?\? null \}\)\}/);
  assert.match(cal, /openQuickCreate\(\{ tab: "event", date: cursor \}\)/);
  assert.match(cal, /openQuickCreate\(\{ tab: "task", date \}\)/);
});

test("QuickCreateModal: 날짜/시간 prefill + 저장 후 계속 추가 승계", () => {
  const qc = read("src/components/editors/QuickCreateModal.tsx");
  assert.match(qc, /prefillQuickCreate\(draft, today\)/);
  assert.match(qc, /data-quickcreate-keep-open/);
  assert.match(qc, /저장 후 계속 추가/);
});

/* ── 3. 죽은 코드 제거 ── */
test("ModeChips: 미사용 showColorPalette·분류 색 팔레트 제거", () => {
  const mc = read("src/components/common/ModeChips.tsx");
  assert.equal(mc.includes("showColorPalette"), false);
  assert.equal(mc.includes("data-category-palette-toggle"), false);
  assert.equal(mc.includes("data-category-palette-panel"), false);
  assert.equal(mc.includes("PaletteIcon"), false);
});

/* ── 4. 알림 종 중복 2→1 ── */
test("AppShell: 알림함 입구(종)는 하단바 하나만", () => {
  const shell = read("src/components/AppShell.tsx");
  const bells = shell.match(/aria-label="알림함"/g) ?? [];
  assert.equal(bells.length, 1, `aria-label="알림함" 버튼이 ${bells.length}개입니다`);
  assert.match(shell, /data-notification-open="true"/);
});

/* ── 5. Inbox 카드 문구·한영 정리 ── */
test("ProjectsTab: index 배지·3중 문구·+ new 제거, + 새 프로젝트", () => {
  const src = read("src/components/projects/ProjectsTab.tsx");
  assert.equal(src.includes("data-index-card-tag"), false);
  assert.equal(src.includes("미분류 · 아직 분류되지 않은 할 일"), false);
  assert.equal(src.includes("+ new"), false);
  assert.match(src, /\+ 새 프로젝트/);
  assert.match(src, /fallback="분류하지 않은 할 일"/);
});

test("ProjectsTab: 분류 열 이동 화살표는 모바일에서 숨김(sm 이상만)", () => {
  const src = read("src/components/projects/ProjectsTab.tsx");
  assert.match(src, /ml-auto hidden items-center gap-0\.5 transition sm:inline-flex/);
});

/* ── 6. 아카이브 휴지통 일원화 ── */
test("ArchiveTab: 인페이지 휴지통 모드 제거, 통합 휴지통(openTrash archive)으로 이동", () => {
  const src = read("src/components/archive/ArchiveTab.tsx");
  assert.equal(src.includes("trashMode"), false);
  assert.match(src, /openTrash\("archive"\)/);
  const trash = read("src/components/TrashDialog.tsx");
  assert.match(trash, /key: "archive", label: "아카이브"/);
});

/* ── 7. 모바일 4탭 슬림 헤더 ── */
test("CalendarTab: 헤더는 wrap 으로 390px 안에 주요 컨트롤 도달 + 날짜 자간 정리", () => {
  const src = read("src/components/calendar/CalendarTab.tsx");
  assert.match(src, /data-calendar-header="true" className="flex flex-none flex-wrap items-center/);
  assert.equal(src.includes("tracking-[0.02em]"), false);
  assert.match(src, /tabular-nums tracking-tight text-ink-500">\{meta\}/);
  assert.match(src, /data-new-event="true"/);
});

test("BinderTab/ArchiveTab/ReviewTab: 모바일 ⋯ 시트 존재 + 데스크톱 도구 유지", () => {
  const binder = read("src/components/binder/BinderTab.tsx");
  assert.match(binder, /data-binder-more="true"/);
  assert.match(binder, /data-binder-more-sheet="true"/);
  assert.match(binder, /data-paper-option=/);
  assert.match(binder, /data-week-schedule-toggle="true"/);
  const archive = read("src/components/archive/ArchiveTab.tsx");
  assert.match(archive, /data-archive-more="true"/);
  assert.match(archive, /data-archive-more-sheet="true"/);
  const review = read("src/components/review/ReviewTab.tsx");
  assert.match(review, /data-review-more="true"/);
  assert.match(review, /data-review-more-sheet="true"/);
});

test("BinderTab: 빈 날짜 칸 세로 여백 압축 + 2026년 숫자 자간 정리", () => {
  const src = read("src/components/binder/BinderTab.tsx");
  assert.match(src, /entry \|\| active\s*\?\s*"clamp\(4\.7rem, calc\(\(100dvh - 22rem\) \/ 7\), 11rem\)"/);
  assert.match(src, /"clamp\(3\.1rem, calc\(\(100dvh - 34rem\) \/ 7\), 7rem\)"/);
  assert.match(src, /tabular-nums tracking-tight text-ink-400/);
});

/* ── 8. 용어 통일: 이번 주 꼭 = 별, 고정 = 핀 ── */
test("이번 주 꼭은 StarIcon, 고정은 PinIcon 으로 통일", () => {
  const task = read("src/components/detail/TaskDetail.tsx");
  assert.equal(task.includes("★ 이번 주 꼭"), false);
  assert.equal(task.match(/<StarIcon size=\{12\} filled=\{weeklyMust\}/g)?.length, 2);
  const qc = read("src/components/editors/QuickCreateModal.tsx");
  assert.equal(qc.includes("★ 이번 주 꼭"), false);
  const binder = read("src/components/binder/BinderTab.tsx");
  assert.equal(binder.includes("StarIcon"), false);
  assert.match(binder, /<PinIcon size=\{15\} filled=\{entry\.favorite\} \/>/);
  assert.match(binder, /aria-label=\{entry\.favorite \? "상단 고정 해제" : "상단 고정"\}/);
});

/* ── 9. 빈 화면 안내 톤 ── */
test("빈 화면(아카이브·바인더 노트) 따뜻한 안내 문구", () => {
  const archive = read("src/components/archive/ArchiveTab.tsx");
  assert.match(archive, /첫 기록을 남겨 볼까요\?/);
  assert.equal(archive.includes("아직 담긴 것이 없습니다"), false);
  const binder = read("src/components/binder/BinderTab.tsx");
  assert.match(binder, /이 달에 남긴 노트가 아직 없어요/);
});

console.log(`\nA120 tests: ${passed} passed, ${failures.length} failed`);
if (failures.length > 0) process.exit(1);
