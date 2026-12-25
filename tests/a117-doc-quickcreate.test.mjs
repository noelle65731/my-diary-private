/**
 * A117: Batch 1+2 핵심 로직 단위 테스트 (B1 · B2 · B3 · B12 · B14)
 *
 * 실행:
 *   npx tsc src/lib/doc.ts src/lib/date.ts src/lib/quick-create.ts --outDir .test-build --rootDir src --target es2022 --module commonjs --moduleResolution node --skipLibCheck
 *   node tests/a117-doc-quickcreate.test.mjs
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const doc = require(path.resolve(".test-build/lib/doc.js"));
const qc = require(path.resolve(".test-build/lib/quick-create.js"));

const {
  docFromMarkdown,
  docShowsPlaceholder,
  docToMarkdown,
  collapseEmptyParagraphs,
  emptyDoc,
  isEmptyDoc,
  newBlockId,
  trimDoc,
} = doc;
const { defaultWeeklyWeekdays, eventDoneFlags, eventStatusOf, memoForTab, taskStatusForEvent } = qc;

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

/* ── B1: 빈 줄 플레이스홀더 · 연속 빈 줄 정리 ── */
test("빈 문서(블록 1개, 내용 없음)에만 플레이스홀더", () => {
  assert.equal(docShowsPlaceholder(emptyDoc()), true);
});

test("글자가 있으면 플레이스홀더 없음", () => {
  const d = docFromMarkdown("첫 줄");
  assert.equal(docShowsPlaceholder(d), false);
});

test("Enter로 빈 블록이 생기면(블록 2개 이상) 플레이스홀더 없음", () => {
  const d = { stamp: { weather: null, mood: null }, blocks: [{ id: "a", type: "paragraph", spans: [{ text: "메모" }] }, { id: "b", type: "paragraph", spans: [] }] };
  assert.equal(docShowsPlaceholder(d), false);
});

test("docFromMarkdown: 연속 빈 줄은 빈 문단 1개로 합쳐진다", () => {
  const d = docFromMarkdown("첫 줄\n\n\n\n둘째 줄");
  assert.equal(d.blocks.length, 3);
  assert.equal(d.blocks[0].type, "paragraph");
  assert.equal(d.blocks[1].spans.length, 0);
  assert.equal(d.blocks[2].spans[0].text, "둘째 줄");
  for (let i = 1; i < d.blocks.length; i++) {
    const a = d.blocks[i - 1];
    const b = d.blocks[i];
    assert.ok(!(a.type === "paragraph" && a.spans.length === 0 && b.type === "paragraph" && b.spans.length === 0));
  }
});

test("docFromMarkdown: 빈 문자열은 빈 블록 1개", () => {
  const d = docFromMarkdown("");
  assert.equal(d.blocks.length, 1);
  assert.equal(docShowsPlaceholder(d), true);
});

test("collapseEmptyParagraphs / trimDoc: 연속 빈 문단 합치고 끝 빈 문단 제거", () => {
  const blocks = [
    { id: newBlockId(), type: "paragraph", spans: [{ text: "a" }] },
    { id: newBlockId(), type: "paragraph", spans: [] },
    { id: newBlockId(), type: "paragraph", spans: [] },
    { id: newBlockId(), type: "paragraph", spans: [{ text: "b" }] },
    { id: newBlockId(), type: "paragraph", spans: [] },
  ];
  assert.equal(collapseEmptyParagraphs(blocks).length, 4);
  const trimmed = trimDoc({ stamp: { weather: null, mood: null }, blocks });
  assert.equal(trimmed.blocks.length, 3);
  assert.equal(trimmed.blocks[1].spans.length, 0);
});

/* ── B2: +내용(본문) → 문서 변환 ── */
test("QuickCreate bodyNote(마크다운 텍스트)가 비어 있지 않은 문서가 된다", () => {
  const d = docFromMarkdown("본문 첫 줄\n**굵게** 둘째 줄");
  assert.equal(isEmptyDoc(d), false);
  assert.equal(d.blocks.length, 2);
  assert.ok(d.blocks[1].spans.some((s) => s.bold && s.text === "굵게"));
  assert.match(docToMarkdown(d), /굵게/);
});

/* ── B3: 일정 탭 상태 3종 ── */
test("일정 상태: 내부 5종을 예정/완료/취소 3종으로 읽는다", () => {
  assert.equal(eventStatusOf("미완료"), "예정");
  assert.equal(eventStatusOf("진행 중"), "예정");
  assert.equal(eventStatusOf("대기 중"), "예정");
  assert.equal(eventStatusOf("완료"), "완료");
  assert.equal(eventStatusOf("취소"), "취소");
});

test("일정 상태: done / canceled 로 정상 저장된다", () => {
  assert.deepEqual(eventDoneFlags("완료"), { done: true, canceled: false });
  assert.deepEqual(eventDoneFlags("취소"), { done: false, canceled: true });
  assert.deepEqual(eventDoneFlags("미완료"), { done: false, canceled: false });
  assert.deepEqual(eventDoneFlags("진행 중"), { done: false, canceled: false });
});

test("일정 상태: 고른 3종 상태가 내부 TaskStatus 로 돌아온다", () => {
  assert.equal(taskStatusForEvent("예정"), "미완료");
  assert.equal(taskStatusForEvent("완료"), "완료");
  assert.equal(taskStatusForEvent("취소"), "취소");
});

/* ── B12: 루틴 탭 메모 누수 차단 ── */
test("루틴 탭 메모는 늘 빈 문자열(다른 탭 메모가 새지 않는다)", () => {
  const memos = { event: "일정 메모", task: "할 일 메모", routine: "루틴에 남기면 안 되는 메모" };
  assert.equal(memoForTab("routine", memos), "");
  assert.equal(memoForTab("event", memos), "일정 메모");
  assert.equal(memoForTab("task", memos), "할 일 메모");
});

/* ── B14: 매주 반복 기본 요일 ── */
test("매주 반복 기본 요일은 시작일 요일 하나 (2026-12-25 → 금=5)", () => {
  assert.deepEqual(defaultWeeklyWeekdays("2026-12-25"), [5]);
  assert.deepEqual(defaultWeeklyWeekdays("2026-12-28"), [1]);
  assert.deepEqual(defaultWeeklyWeekdays("2026-12-27"), [0]);
});

console.log(`\nA117 tests: ${passed} passed, ${failures.length} failed`);
if (failures.length > 0) process.exit(1);
