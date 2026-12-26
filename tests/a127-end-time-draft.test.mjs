/**
 * A127: 몰래 +1시간 자동 입력 제거 · 할 일 상세 종료 시간(선택) UI · 초안 복구 배너 오탐 수정 — 단위 테스트
 *
 *  - 몰래 +1시간: TaskDetail·EventDetail·QuickCreateModal 의 시작 시간 onChange 와
 *    QuickCreateModal 일정 저장에서 plusOneHour 자동 채움 제거(헬퍼 자체는 유지)
 *  - 할 일 상세: 시작 시간 × 지우기, 예정일 × → 시작·종료 함께 비움, 선택형 종료 시간 행(+ 종료 시간),
 *    종료 시간 × 지우기, endTime <= startTime 방어
 *  - 초안 오탐: draft-autosave 의 signature 비교 — 노션 문서 블록 id 만 다른 같은 글은 "다름"으로 보지 않음
 *
 * 실행:
 *   npx tsc src/lib/draft-autosave.ts src/lib/doc.ts src/lib/richtext.ts src/lib/notion-map.ts src/lib/types.ts \
 *     src/lib/date.ts src/lib/recurrence.ts src/lib/dday.ts src/lib/quick-natural.ts src/lib/quick-create.ts \
 *     --outDir .test-build --rootDir src --target es2022 --module commonjs --moduleResolution node --skipLibCheck --esModuleInterop
 *   node tests/a127-end-time-draft.test.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const B = (name) => require(path.resolve(".test-build/lib", `${name}.js`));

const drafts = B("draft-autosave");
const doc = B("doc");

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

/* ───────────────────────── 몰래 +1시간 자동 입력 제거 ───────────────────────── */

test("소스: 할 일·일정 상세와 빠른 추가에서 plusOneHour 자동 입력이 사라졌다", () => {
  for (const rel of [
    "src/components/detail/TaskDetail.tsx",
    "src/components/detail/EventDetail.tsx",
    "src/components/editors/QuickCreateModal.tsx",
  ]) {
    const src = read(rel);
    assert.doesNotMatch(src, /plusOneHour\s*\(/, `${rel}: plusOneHour 호출이 남아 있으면 안 됩니다`);
  }
  const recurrence = read("src/lib/recurrence.ts");
  assert.match(recurrence, /export function plusOneHour\(/, "plusOneHour 헬퍼 자체는 보존");
});

test("소스: 빠른 추가 일정 저장은 사용자가 넣은 종료 시간이 시작보다 늦을 때만 저장한다", () => {
  const src = read("src/components/editors/QuickCreateModal.tsx");
  assert.match(src, /endTime:\s*hasTime && endTime && endTime > startTime \? endTime : null/);
  assert.doesNotMatch(src, /endTime \|\| plusOneHour/);
});

test("소스: 시작 시간을 바꿔도 종료 시간을 채우지 않고, 종료가 시작보다 이르거나 같으면 비운다", () => {
  for (const rel of ["src/components/detail/TaskDetail.tsx", "src/components/detail/EventDetail.tsx"]) {
    const src = read(rel);
    assert.match(src, /if \(draft\.endTime && \(!v \|\| draft\.endTime <= v\)\) set\("endTime", ""\);/, `${rel}: 종료 시간 무효화 방어`);
  }
  const qc = read("src/components/editors/QuickCreateModal.tsx");
  assert.match(qc, /if \(endTime && \(!v \|\| endTime <= v\)\) setEndTime\(""\);/);
});

/* ───────────────────────── 할 일 상세 종료 시간 UI ───────────────────────── */

test("소스: TaskDetail — 예정일·시작 시간 × 가 시각을 함께 비우고 종료 시간 UI 를 갖췄다", () => {
  const src = read("src/components/detail/TaskDetail.tsx");
  assert.match(src, /data-task-date-clear="true"[\s\S]*?set\("date", ""\);[\s\S]*?set\("startTime", ""\);[\s\S]*?set\("endTime", ""\);/);
  assert.match(src, /data-task-start-time-clear="true"[\s\S]*?set\("startTime", ""\);[\s\S]*?set\("endTime", ""\);/);
  assert.match(src, /data-task-end-time-toggle="true"/);
  assert.match(src, /data-task-end-time-row="true"/);
  assert.match(src, /data-task-end-time-clear="true"/);
  assert.match(src, /aria-label="종료 시간"/);
  assert.match(src, /aria-label="시작 시간 지우기"/);
  assert.match(src, /aria-label="종료 시간 지우기"/);
  assert.match(src, /if \(v && draft\.startTime && v <= draft\.startTime\)/);
  /* 이미 종료 시간이 있으면 접지 않고 바로 보여 준다 */
  assert.match(src, /const \[endOpen, setEndOpen\] = useState\(Boolean\(task\.endTime\)\)/);
  assert.match(src, /endOpen \|\| draft\.endTime \?/);
});

/* ───────────────────────── 초안 배너 오탐 (signature) ───────────────────────── */

const MD = "# 오늘 정리\n\n- [ ] 장보기 [링크](https://example.com)\n- 메모 하나";

test("초안: 노션 블록 id 만 다른 같은 문서는 내용이 같다고 본다(오탐 재현 → 수정 확인)", () => {
  const fromBody = doc.docFromMarkdown(MD);
  const fromNotion = doc.docFromMarkdown(MD);
  fromNotion.blocks = fromNotion.blocks.map((b, i) => ({ ...b, id: `notion-block-${i}` }));
  assert.equal(doc.docToMarkdown(fromBody), doc.docToMarkdown(fromNotion));
  /* 기존 방식: 직렬화가 달라 "다름" → 열었다 닫아도 초안이 쓰이고 배너가 떴다 */
  assert.equal(drafts.draftDiffers(fromBody, fromNotion), true);
  const sig = (d) => JSON.stringify({ doc: doc.docToMarkdown(d).trim() });
  assert.equal(drafts.draftContentSame(fromBody, fromNotion, sig), true);
});

test("초안: signature 비교 — 글이나 필드가 실제로 바뀌면 다르다고 본다", () => {
  const sig = (d) => JSON.stringify({ draft: d.draft, doc: doc.docToMarkdown(d.doc).trim() });
  const a = { draft: { title: "제목" }, doc: doc.docFromMarkdown(MD) };
  const b = { draft: { title: "제목" }, doc: doc.docFromMarkdown(MD) };
  assert.equal(drafts.draftContentSame(a, b, sig), true);
  const c = { draft: { title: "제목" }, doc: doc.docFromMarkdown(MD + "\n\n추가한 줄") };
  assert.equal(drafts.draftContentSame(a, c, sig), false);
  const d = { draft: { title: "제목 바뀜" }, doc: doc.docFromMarkdown(MD) };
  assert.equal(drafts.draftContentSame(a, d, sig), false);
});

test("초안: signature 가 없으면 기존 직렬화 비교, 서명이 던지면 같음으로 본다", () => {
  assert.equal(drafts.draftContentSame({ a: 1 }, { a: 1 }), true);
  assert.equal(drafts.draftContentSame({ a: 1 }, { a: 2 }), false);
  assert.equal(drafts.draftContentSame({ a: 1 }, { a: 2 }, () => { throw new Error("boom"); }), true);
});

test("소스: 바인더·아카이브 상세·편집 4곳이 signature 로 문서 내용을 비교한다", () => {
  for (const rel of [
    "src/components/detail/ArchiveDetail.tsx",
    "src/components/detail/BinderDetail.tsx",
    "src/components/editors/ArchiveEditor.tsx",
    "src/components/editors/BinderEditor.tsx",
  ]) {
    const src = read(rel);
    assert.match(src, /signature:\s*\(d\) => JSON\.stringify\(\{[\s\S]*?doc: docToMarkdown\(d\.doc\)\.trim\(\) \}\)/, `${rel}: signature`);
  }
  const lib = read("src/lib/draft-autosave.ts");
  assert.match(lib, /export function draftContentSame/);
  assert.match(lib, /sameContent\(stored\.data, initial\)/);
  assert.match(lib, /sameContent\(data, initial\)/);
  assert.match(lib, /if \(sameContent\(stored\.data, initial\)\) \{[\s\S]*?clearDraft\(storageKey\);/);
});

/* ───────────────────────── 결과 ───────────────────────── */

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) {
  for (const f of failures) console.error(`  - ${f.name}: ${f.err instanceof Error ? f.err.stack : f.err}`);
  process.exit(1);
}
