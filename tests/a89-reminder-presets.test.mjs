/**
 * A89: 커스텀 알림 프리셋(안 2: 시간 미설정 시 안내, 며칠 전 스마트 시각 상속) 단위 테스트
 *
 * 실행:
 *   npx tsc src/lib/reminders.ts src/lib/date.ts src/lib/push-schedule.ts --outDir .test-build --rootDir src --target es2022 --module commonjs --moduleResolution node --skipLibCheck
 *   node tests/a89-reminder-presets.test.mjs
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const lib = require(path.resolve(".test-build/lib/reminders.js"));

const {
  DEFAULT_REMINDER_PRESETS,
  hasBaseTime,
  formatReminderPresetLabel,
  describeReminderPreset,
  normalizeReminderPresets,
  resolvePresetRemindAt,
} = lib;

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

test("기본 프리셋 4개 구성: 2시간 전 · 당일 09:00 · 1일 전 · 3일 전", () => {
  assert.deepEqual(
    DEFAULT_REMINDER_PRESETS.map((p) => formatReminderPresetLabel(p)),
    ["2시간 전", "당일 09:00", "1일 전", "3일 전"],
  );
  assert.equal(DEFAULT_REMINDER_PRESETS[1].useItemTime, false);
  assert.equal(DEFAULT_REMINDER_PRESETS[2].useItemTime, true);
  assert.equal(DEFAULT_REMINDER_PRESETS[3].useItemTime, true);
});

test("시작 시각이 있는 일정에서 2시간 전 계산", () => {
  const preset = DEFAULT_REMINDER_PRESETS[0];
  assert.equal(hasBaseTime("2026-12-17", "14:30"), true);
  assert.equal(resolvePresetRemindAt("2026-12-17", "14:30", preset), "2026-12-17T12:30");
});

test("자정을 넘어가는 2시간 전 계산 (01:00 -> 전날 23:00)", () => {
  const preset = DEFAULT_REMINDER_PRESETS[0];
  assert.equal(resolvePresetRemindAt("2026-12-17", "01:00", preset), "2026-12-16T23:00");
});

test("시간 미설정(종일) 항목에서 2시간 전은 null 반환 (토스트 안내 트리거)", () => {
  const preset = DEFAULT_REMINDER_PRESETS[0];
  assert.equal(hasBaseTime("2026-12-17", null), false);
  assert.equal(resolvePresetRemindAt("2026-12-17", null, preset), null);
});

test("당일 09:00 고정 프리셋은 시작 시각과 무관하게 당일 09:00 반환", () => {
  const preset = DEFAULT_REMINDER_PRESETS[1];
  assert.equal(resolvePresetRemindAt("2026-12-17", "15:00", preset), "2026-12-17T09:00");
  assert.equal(resolvePresetRemindAt("2026-12-17", null, preset), "2026-12-17T09:00");
});

test("1일 전 / 3일 전 스마트 프리셋: 시간 있으면 해당 시각, 없으면 09:00", () => {
  const oneDay = DEFAULT_REMINDER_PRESETS[2];
  const threeDays = DEFAULT_REMINDER_PRESETS[3];
  assert.equal(resolvePresetRemindAt("2026-12-17", "14:30", oneDay), "2026-12-16T14:30");
  assert.equal(resolvePresetRemindAt("2026-12-17", null, oneDay), "2026-12-16T09:00");
  assert.equal(resolvePresetRemindAt("2026-12-17", "18:00", threeDays), "2026-12-14T18:00");
  assert.equal(resolvePresetRemindAt("2026-12-17", null, threeDays), "2026-12-14T09:00");
});

test("자동 라벨·설명 및 정규화(useItemTime 보존)", () => {
  assert.equal(formatReminderPresetLabel({ id: "a", kind: "before", minutesBefore: 30 }), "30분 전");
  assert.equal(formatReminderPresetLabel({ id: "b", kind: "day", offsetDays: -1, time: "09:00", useItemTime: true }), "1일 전");
  assert.match(describeReminderPreset(DEFAULT_REMINDER_PRESETS[0]), /시간 미설정 시 안내/);
  assert.match(describeReminderPreset(DEFAULT_REMINDER_PRESETS[2]), /1일 전 같은 시각/);

  assert.deepEqual(normalizeReminderPresets(undefined), DEFAULT_REMINDER_PRESETS);
  assert.deepEqual(normalizeReminderPresets([]), []);
  const cleaned = normalizeReminderPresets([
    { id: "ok1", kind: "day", offsetDays: -1, time: "09:00", useItemTime: true },
    { id: "bad", kind: "before", minutesBefore: -10 },
  ]);
  assert.equal(cleaned.length, 1);
  assert.equal(cleaned[0].useItemTime, true);
});

console.log(`\nPassed: ${passed}, Failed: ${failures.length}`);
if (failures.length > 0) process.exit(1);
