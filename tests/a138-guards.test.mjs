/**
 * A138(S-06): 자동 규칙 회귀 가드 — 저장소 `src/` 스캔 단위 테스트
 *
 *  - `border-[2.5px]` / `border-x-[2.5px]` / `border-y-[2.5px]` 클래스 0건 (3px/2px/1px 테두리 규칙)
 *  - 금지 은어 0건 (a128 테스트 기준 유지 — 이 테스트 코드에도 금지 은어 리터럴을 쓰지 않고 코드포인트로 검사)
 *  - `window.confirm(` / `window.prompt(` 0건 (+ 맨 confirm(·prompt( 호출 0건)
 *  - 비-MiniWindow 고정 `text-[Npx]` 0건 (`--fs` 미적용 고정 px 회귀 방지, 허용 예외 목록 최소)
 *
 * 실행: node tests/a138-guards.test.mjs (lib 컴파일 불필요)
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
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

const SKIP = new Set(["node_modules", ".next", ".git", ".test-build", "out", "dist"]);
function walk(dir, out = [], filter = () => true) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out, filter);
    else if (filter(full)) out.push(full);
  }
  return out;
}
const srcCodeFiles = walk(path.join(root, "src"), [], (f) => /\.(ts|tsx)$/.test(f));
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
const rel = (f) => path.relative(root, f).split(path.sep).join("/");

/* ───────────────────────── 1. border 2.5px 금지 ───────────────────────── */
test("S-06 #1: src 전체에 border-[2.5px] / border-x-[2.5px] / border-y-[2.5px] 클래스 0건", () => {
  const hits = [];
  for (const file of srcCodeFiles) {
    const code = stripComments(fs.readFileSync(file, "utf8"));
    if (/border(?:-[xy])?-\[2\.5px\]/.test(code)) hits.push(rel(file));
  }
  same(hits, [], "border 2.5px 0건");
  /* WeekBoard 헤더는 A138(#4)에서 border-x-2 로 교체됐고, 새 3px 클래스도 없다. */
  const weekBoard = stripComments(fs.readFileSync(path.join(root, "src/components/calendar/WeekBoard.tsx"), "utf8"));
  ok(weekBoard.includes("border-x-2 border-b border-x-transparent border-b-paper-300"), "WeekBoard 주간 헤더 border-x-2 유지");
});

/* ───────────────────────── 2. 금지 은어 0건 ───────────────────────── */
test("S-06 #2: 저장소 전체(코드·문서·테스트)에 금지 은어 0건 — 리터럴 없이 코드포인트로 검사", () => {
  /* A128 B5 와 같은 기준: 금지 표현은 리터럴로 남기지 않고 코드포인트로 검사합니다. */
  const banned = String.fromCharCode(0xc77c, 0xcf54);
  const hits = walk(root, [], (f) => /\.(ts|tsx|mjs|cjs|js|jsx|md|json|css)$/.test(f))
    .filter((f) => fs.readFileSync(f, "utf8").includes(banned))
    .map(rel);
  same(hits, [], "금지 표현 0건");
});

/* ───────────────────────── 3. window.confirm / prompt 금지 ───────────────────────── */
test("S-06 #3: src 전체에 window.confirm( · window.prompt( 0건, 맨 confirm(/prompt( 호출도 0건", () => {
  const nativeHits = [];
  const bareHits = [];
  for (const file of srcCodeFiles) {
    const code = stripComments(fs.readFileSync(file, "utf8"));
    if (/window\.(?:confirm|prompt)\s*\(/.test(code)) nativeHits.push(rel(file));
    /* `send.confirm(` 같은 객체 메서드는 허용 — 앞에 점이나 글자가 없는 맨 호출만 잡는다. */
    if (/(^|[^.\w$])(?:confirm|prompt)\s*\(/m.test(code)) bareHits.push(rel(file));
  }
  same(nativeHits, [], "window.confirm/prompt 0건");
  same(bareHits, [], "맨 confirm/prompt 호출 0건 (자체 모달 사용)");
});

/* ───────────────────────── 4. 비-MiniWindow 고정 text-[Npx] 0건 ───────────────────────── */
test("S-06 #4: 비-MiniWindow 고정 text-[Npx] 0건 — 허용 예외 목록은 MiniWindow.tsx 하나뿐", () => {
  /* MiniWindow 는 작은 독립 창(브라우저 확대 배율과 무관)이라 고정 px 를 유지하는 기존 예외입니다. */
  const ALLOW = new Set(["src/components/MiniWindow.tsx"]);
  const hits = [];
  for (const file of srcCodeFiles) {
    if (ALLOW.has(rel(file))) continue;
    const code = stripComments(fs.readFileSync(file, "utf8"));
    if (/text-\[\d+(?:\.\d+)?px\]/.test(code)) hits.push(rel(file));
  }
  same(hits, [], "비-MiniWindow 고정 text-[Npx] 0건");
  ok(ALLOW.size === 1, "허용 예외는 최소(1개)");
});

console.log(`\nA138 guard tests: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
