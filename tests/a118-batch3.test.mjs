/**
 * A118: Batch 3 핵심 로직 단위 테스트
 *  - entry-theme 5도메인(일정·할 일·루틴·아카이브·바인더) + 틴트/링/배지 helper
 *  - 아카이브 `기타(memo)` 무손실 보존(buildArchivePatch 는 memo를 만들지 않는다)
 *  - QuickCreateModal prefill(프로젝트·날짜·복사본문) / 저장 후 계속 추가
 *  - formatDotDate 한 줄 날짜 칩
 *
 * 실행:
 *   npx tsc src/lib/quick-create.ts src/lib/date.ts src/lib/archive-form.ts src/components/editors/entry-theme.ts --outDir .test-build --rootDir src --target es2022 --module commonjs --moduleResolution node --skipLibCheck --esModuleInterop
 *   node tests/a118-batch3.test.mjs
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const qc = require(path.resolve(".test-build/lib/quick-create.js"));
const date = require(path.resolve(".test-build/lib/date.js"));
const af = require(path.resolve(".test-build/lib/archive-form.js"));
const et = require(path.resolve(".test-build/components/editors/entry-theme.js"));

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

/* ── entry-theme: 5도메인 ── */
test("ENTRY_THEME: 5도메인 색이 사용자 확정값과 같다", () => {
  assert.equal(et.ENTRY_THEME.event.bar, "#F7C600");
  assert.equal(et.ENTRY_THEME.task.bar, "#00492C");
  assert.equal(et.ENTRY_THEME.routine.bar, "#1E3F7A");
  assert.equal(et.ENTRY_THEME.archive.bar, "#6B1D2A");
  assert.equal(et.ENTRY_THEME.binder.bar, "#5C4332");
  assert.deepEqual(et.ENTRY_KINDS, ["event", "task", "routine", "archive", "binder"]);
});

test("entryTheme helpers: 틴트·링·배지", () => {
  assert.equal(et.entryTint("archive", 0.1), "rgba(107, 29, 42, 0.1)");
  assert.equal(et.entryTint("binder", 0.2), "rgba(92, 67, 50, 0.2)");
  assert.equal(et.entryRing("archive"), "rgba(107, 29, 42, 0.38)");
  const solid = et.entryBadge("binder");
  assert.equal(solid.backgroundColor, "#5C4332");
  assert.equal(solid.color, "#FFFFFF");
  const soft = et.entryBadge("archive", true);
  assert.equal(soft.backgroundColor, "rgba(107, 29, 42, 0.12)");
  assert.equal(soft.color, "#6B1D2A");
  assert.equal(et.entryThemeOf("archive").label, "아카이브");
});

/* ── 아카이브 memo 무손실 ── */
const legacyEntry = {
  id: "a1",
  title: "말씀",
  kind: "말씀",
  date: "2026-12-25",
  rating: 4,
  link: "https://example.com",
  tags: ["성경"],
  favorite: true,
  memo: "  예전 짧은 설명  ",
  memoRich: [{ text: "예전 짧은 설명" }],
  body: "본문",
  photos: [],
  endDate: null,
  endTime: null,
};

test("archiveFormFromEntry: 기존 기타(memo) 값을 폼이 들고 있다", () => {
  const form = af.archiveFormFromEntry(legacyEntry);
  assert.equal(form.title, "말씀");
  assert.equal(form.memo, "예전 짧은 설명");
  assert.equal(form.date, "2026-12-25");
});

test("buildArchivePatch: 기타(memo)는 어떤 변경에도 patch에 들어가지 않는다", () => {
  const form = af.archiveFormFromEntry(legacyEntry);
  form.title = "말씀 2";
  form.tags = ["성경", "묵상"];
  form.favorite = false;
  const patch = af.buildArchivePatch(form, ["title", "tags", "favorite", "memo", "memoRich"]);
  assert.equal(patch.title, "말씀 2");
  assert.deepEqual(patch.tags, ["성경", "묵상"]);
  assert.equal(patch.favorite, false);
  assert.equal("memo" in patch, false);
  assert.equal("memoRich" in patch, false);
  assert.equal("body" in patch, false);
});

test("buildArchivePatch: 종료일·시간은 비우면 null", () => {
  const form = af.archiveFormFromEntry(legacyEntry);
  form.endDate = "";
  form.endTime = "";
  const patch = af.buildArchivePatch(form, ["endDate", "endTime"]);
  assert.deepEqual(patch, { endDate: null, endTime: null });
});

test("archiveLegacyMemo: 있으면 다듬어 읽기 전용으로 보여 줄 값을 돌려준다", () => {
  assert.equal(af.archiveLegacyMemo(legacyEntry), "예전 짧은 설명");
  assert.equal(af.archiveLegacyMemo({ memo: "   " }), "");
  assert.equal(af.archiveLegacyMemo({ memo: null }), "");
});

/* ── QuickCreateModal prefill / keepOpen ── */
test("resolveQuickCreateTab: draft.tab → kind 순으로 탭을 정한다", () => {
  assert.equal(qc.resolveQuickCreateTab({ tab: "task", kind: "일정" }, "event"), "task");
  assert.equal(qc.resolveQuickCreateTab({ kind: "일정" }, "task"), "event");
  assert.equal(qc.resolveQuickCreateTab({ kind: "할 일" }, "event"), "task");
  assert.equal(qc.resolveQuickCreateTab({ kind: "루틴" }, "event"), "routine");
  assert.equal(qc.resolveQuickCreateTab(undefined, "task"), "task");
});

test("prefillQuickCreate: 프로젝트 서랍 새 할 일 — projectId·분류·날짜 물려받기", () => {
  const pre = qc.prefillQuickCreate(
    { tab: "task", kind: "할 일", projectId: "pj1", category: "체험단", date: "2026-12-25", urgent: true, important: true },
    "2026-12-25",
  );
  assert.equal(pre.tab, "task");
  assert.equal(pre.projectId, "pj1");
  assert.equal(pre.category, "체험단");
  assert.equal(pre.date, "2026-12-25");
  assert.equal(pre.urgent, true);
  assert.equal(pre.important, true);
  assert.equal(pre.status, "미완료");
});

test("prefillQuickCreate: projectIds 배열·본문 마크다운·메모·시각 복사 초안", () => {
  const pre = qc.prefillQuickCreate(
    {
      tab: "task",
      title: "복사한 할 일",
      date: "",
      startTime: "09:30",
      endTime: "10:30",
      due: "2026-12-30",
      projectIds: ["pj2"],
      urgent: true,
      hidden: true,
      memo: "짧은 메모",
      bodyMarkdown: "**본문** 첫 줄",
    },
    "2026-12-25",
  );
  assert.equal(pre.title, "복사한 할 일");
  assert.equal(pre.date, "");
  assert.equal(pre.startTime, "09:30");
  assert.equal(pre.endTime, "10:30");
  assert.equal(pre.due, "2026-12-30");
  assert.equal(pre.projectId, "pj2");
  assert.equal(pre.hidden, true);
  assert.equal(pre.memo, "짧은 메모");
  assert.equal(pre.bodyNote, "**본문** 첫 줄");
});

test("prefillQuickCreate: 일정 초안(드래그 빈 칸) — 날짜·시각, 루틴은 메모 비움", () => {
  const ev = qc.prefillQuickCreate({ tab: "event", date: "2026-12-26", startTime: "14:00", endTime: "15:00" }, "2026-12-25");
  assert.equal(ev.tab, "event");
  assert.equal(ev.date, "2026-12-26");
  assert.equal(ev.startTime, "14:00");
  assert.equal(ev.endTime, "15:00");
  const rt = qc.prefillQuickCreate({ tab: "routine", memo: "새면 안 됨", repeatDays: ["월", "수"], targetCount: 3 }, "2026-12-25");
  assert.equal(rt.tab, "routine");
  assert.equal(rt.memo, "");
  assert.deepEqual(rt.repeatDays, ["월", "수"]);
  assert.equal(rt.targetCount, "3");
});

test("continueQuickCreate: 저장 후 계속 추가 — 제목·메모·본문만 비우고 분류·날짜·프로젝트는 유지", () => {
  const pre = qc.prefillQuickCreate(
    {
      tab: "task",
      title: "첫 할 일",
      category: "체험단",
      date: "2026-12-25",
      startTime: "09:00",
      projectId: "pj1",
      urgent: true,
      important: true,
      memo: "메모",
      bodyMarkdown: "본문",
      hidden: true,
    },
    "2026-12-25",
  );
  const next = qc.continueQuickCreate(pre);
  assert.equal(next.title, "");
  assert.equal(next.memo, "");
  assert.equal(next.bodyNote, "");
  assert.equal(next.urgent, false);
  assert.equal(next.important, false);
  assert.equal(next.status, "미완료");
  // 유지
  assert.equal(next.tab, "task");
  assert.equal(next.category, "체험단");
  assert.equal(next.date, "2026-12-25");
  assert.equal(next.startTime, "09:00");
  assert.equal(next.projectId, "pj1");
  assert.equal(next.hidden, true);
});

/* ── 한 줄 날짜 칩 ── */
test("formatDotDate: 2026-12-25 → 2026.12.25 금", () => {
  assert.equal(date.formatDotDate("2026-12-25"), "2026.12.25 금");
  assert.equal(date.formatDotDate(""), "");
  assert.equal(date.formatDotDate(null), "");
});

console.log(`\nA118 tests: ${passed} passed, ${failures.length} failed`);
if (failures.length > 0) process.exit(1);
