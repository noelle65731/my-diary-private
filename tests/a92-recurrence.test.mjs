/**
 * A92: 반복 일정/할 일 기간 확장 유틸리티 단위 테스트
 *
 * 실행:
 *   npx tsc src/lib/recurrence.ts src/lib/date.ts --outDir .test-build --rootDir src --target es2022 --module commonjs --moduleResolution node --skipLibCheck
 *   node tests/a92-recurrence.test.mjs
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const lib = require(path.resolve(".test-build/lib/recurrence.js"));

const { expandRecurrenceDates, defaultRecurrenceEndDate, recurrenceSpanHint } = lib;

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

test("반복 안 함이면 시작일 1개만 반환", () => {
  assert.deepEqual(expandRecurrenceDates("2026-12-22", "none"), ["2026-12-22"]);
});

test("매일 반복 (종료일 지정): 3일치 정확 생성", () => {
  assert.deepEqual(expandRecurrenceDates("2026-12-22", "daily", "2026-12-24"), [
    "2026-12-22",
    "2026-12-23",
    "2026-12-24",
  ]);
});

test("매주 반복 (기본 기간): A112 기본 3개월치 — 2026-12-22부터 2027-03-22까지 화요일 13회", () => {
  const dates = expandRecurrenceDates("2026-12-22", "weekly");
  assert.equal(dates.length, 13);
  assert.equal(dates[0], "2026-12-22");
  assert.equal(dates[1], "2026-12-29");
  assert.equal(dates.at(-1), "2027-03-16");
});

test("매월 반복 (종료일 지정): 3개월치 생성", () => {
  const dates = expandRecurrenceDates("2026-12-15", "monthly", "2027-02-20");
  assert.deepEqual(dates, ["2026-12-15", "2027-01-15", "2027-02-15"]);
});

test("매년 반복 (기본 기간): A112 기본 3개월 안에는 시작일 1회만", () => {
  const dates = expandRecurrenceDates("2026-12-22", "yearly");
  assert.equal(dates.length, 1);
  assert.deepEqual(dates, ["2026-12-22"]);
});

test("종료일이 시작일보다 빠르면 시작일 1개만 반환", () => {
  assert.deepEqual(expandRecurrenceDates("2026-12-22", "daily", "2026-12-10"), ["2026-12-22"]);
});

test("안내 문구와 기본 종료일 반환: A112 이후 모든 주기는 기본 3개월치", () => {
  assert.match(recurrenceSpanHint("daily"), /3개월/);
  assert.match(recurrenceSpanHint("weekly"), /3개월/);
  assert.equal(recurrenceSpanHint("none"), "");
  assert.equal(defaultRecurrenceEndDate("2026-12-22", "daily"), "2027-03-22");
  assert.equal(defaultRecurrenceEndDate("2026-12-22", "weekly"), "2027-03-22");
  assert.equal(defaultRecurrenceEndDate("2026-12-22", "yearly"), "2027-03-22");
  assert.equal(defaultRecurrenceEndDate("2026-12-22", "none"), "2026-12-22");
});

console.log(`\nPassed: ${passed}, Failed: ${failures.length}`);
if (failures.length > 0) process.exit(1);
