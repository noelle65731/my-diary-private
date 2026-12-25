/**
 * A119: 자물쇠 통일 · 프로젝트 선택 헬퍼 · 설정 동기화 쓰기 스킵 · 월간 음력 · 작성/수정 일시 단위 테스트
 *
 * 실행:
 *   npx tsc src/lib/privacy.ts src/lib/project-select.ts src/lib/settings-sync.ts src/lib/lunar.ts src/lib/date.ts \
 *     --outDir .test-build --rootDir src --target es2022 --module commonjs --moduleResolution node --skipLibCheck --esModuleInterop
 *   node tests/a119-privacy-parity.test.mjs
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const privacy = require(path.resolve(".test-build/lib/privacy.js"));
const select = require(path.resolve(".test-build/lib/project-select.js"));
const sync = require(path.resolve(".test-build/lib/settings-sync.js"));
const lunar = require(path.resolve(".test-build/lib/lunar.js"));
const date = require(path.resolve(".test-build/lib/date.js"));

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

/* ── 자물쇠 통합: privacy.allowed 규칙 ── */
test("privacyAllows: 꺼져 있으면 모든 분류 통과", () => {
  assert.equal(privacy.privacyAllows({ enabled: false, shown: [] }, "업무"), true);
  assert.equal(privacy.privacyAllows({ enabled: false, shown: ["개인"] }, "업무"), true);
});

test("privacyAllows: 켜져 있어도 allowlist가 비어 있으면 숨김 항목만 가림(모든 분류 통과)", () => {
  // 자물쇠를 한 번 눌러 켜면 privacy.enabled·nowOnly가 함께 켜지는데, 아직 분류를 고르지 않았을 수 있습니다.
  assert.equal(privacy.privacyAllows({ enabled: true, shown: [] }, "업무"), true);
  assert.equal(privacy.privacyAllows({ enabled: true, shown: [] }, null), true);
});

test("privacyAllows: allowlist가 있으면 고른 분류만 통과", () => {
  const state = { enabled: true, shown: ["업무", "공부"] };
  assert.equal(privacy.privacyAllows(state, "업무"), true);
  assert.equal(privacy.privacyAllows(state, "공부"), true);
  assert.equal(privacy.privacyAllows(state, "개인"), false);
  assert.equal(privacy.privacyAllows(state, ""), false);
  assert.equal(privacy.privacyAllows(state, null), false);
  assert.equal(privacy.privacyAllows(state, " 업무 "), true);
});

/* ── 자물쇠 토글: nowOnly + privacy.enabled 함께 ON/OFF ── */
test("nextLockFlags: 꺼짐 → 둘 다 켜짐, 켜짐 → 둘 다 꺼짐", () => {
  assert.deepEqual(privacy.nextLockFlags({ privacyEnabled: false, nowOnly: false }), {
    privacyEnabled: true,
    nowOnly: true,
  });
  assert.deepEqual(privacy.nextLockFlags({ privacyEnabled: true, nowOnly: true }), {
    privacyEnabled: false,
    nowOnly: false,
  });
});

test("nextLockFlags: 한쪽만 켜져 있어도 켜짐으로 보고 끈다", () => {
  assert.equal(privacy.lockActive({ privacyEnabled: true, nowOnly: false }), true);
  assert.equal(privacy.lockActive({ privacyEnabled: false, nowOnly: true }), true);
  assert.deepEqual(privacy.nextLockFlags({ privacyEnabled: true, nowOnly: false }), {
    privacyEnabled: false,
    nowOnly: false,
  });
  assert.deepEqual(privacy.nextLockFlags({ privacyEnabled: false, nowOnly: true }), {
    privacyEnabled: false,
    nowOnly: false,
  });
});

/* ── 프로젝트 선택 목록: 기록(history) 프로젝트 제외 ── */
const PROJECTS = [
  { id: "p1", kind: "프로젝트", title: "진행 중", trash: false, history: false },
  { id: "p2", kind: "프로젝트", title: "기록 보냄", trash: false, history: true },
  { id: "p3", kind: "프로젝트", title: "휴지통", trash: true, history: false },
  { id: "t1", kind: "할 일", title: "할 일", trash: false, history: false },
  { id: "p4", kind: "프로젝트", title: "진행 2", trash: false, history: false },
];

test("filterSelectableProjects: history·trash·비프로젝트는 목록에서 빠진다", () => {
  const list = select.filterSelectableProjects(PROJECTS).map((p) => p.id);
  assert.deepEqual(list, ["p1", "p4"]);
});

test("filterSelectableProjects: 이미 그 기록 프로젝트에 연결된 항목은 현재 이름 표시를 위해 남긴다", () => {
  const list = select.filterSelectableProjects(PROJECTS, ["p2", null, undefined]).map((p) => p.id);
  assert.deepEqual(list, ["p1", "p2", "p4"]);
  // keepIds에 있어도 휴지통·할 일은 남지 않는다.
  const list2 = select.filterSelectableProjects(PROJECTS, ["p3", "t1"]).map((p) => p.id);
  assert.deepEqual(list2, ["p1", "p4"]);
});

/* ── [설정목록] 동기화 쓰기 스킵: 비동기화 필드 변경은 서명이 같다 ── */
const baseSettings = {
  fontSize: 6,
  density: "comfortable",
  appearance: "light",
  showLunar: true,
  nowOnly: false,
  hiddenCategories: ["life", "옛분류"],
  customArchiveKinds: [],
  reminderPresets: [{ id: "d1", label: "1일 전" }],
};

test("syncableSettingsSignature: 밝기·글자 크기·밀도만 바뀌면 서명이 같다 → 노션 쓰기 스킵", () => {
  const dark = { ...baseSettings, appearance: "dark" };
  const small = { ...baseSettings, fontSize: 3, density: "compact" };
  assert.equal(sync.syncableSettingsSignature(dark), sync.syncableSettingsSignature(baseSettings));
  assert.equal(sync.syncableSettingsSignature(small), sync.syncableSettingsSignature(baseSettings));
});

test("syncableSettingsSignature: 동기화되는 값이 바뀌면 서명이 달라진다", () => {
  assert.notEqual(
    sync.syncableSettingsSignature({ ...baseSettings, showLunar: false }),
    sync.syncableSettingsSignature(baseSettings),
  );
  assert.notEqual(
    sync.syncableSettingsSignature({ ...baseSettings, nowOnly: true }),
    sync.syncableSettingsSignature(baseSettings),
  );
});

test("pickSyncableSettings: 기기 로컬 값·레거시 키는 빠지고 옛 루틴 분류 life는 걸러진다", () => {
  const picked = sync.pickSyncableSettings({
    ...baseSettings,
    allDayCollapse: true,
    projectCompletedPreview: 2,
    customArchiveKinds: undefined,
  });
  assert.equal("appearance" in picked, false);
  assert.equal("fontSize" in picked, false);
  assert.equal("density" in picked, false);
  assert.equal("allDayCollapse" in picked, false);
  assert.equal("projectCompletedPreview" in picked, false);
  assert.deepEqual(picked.hiddenCategories, ["옛분류"]);
  assert.deepEqual(picked.customArchiveKinds, []);
});

/* ── 월간 보기 초소형 음력 ── */
function findLunarDay(targetDay) {
  for (let i = 0; i < 420; i++) {
    const d = new Date(2026, 0, 1 + i, 12);
    const iso = date.toISO(d);
    const md = lunar.lunarMonthDay(iso);
    if (md && md.day === targetDay) return { iso, md };
  }
  return null;
}

test("lunarShortLabel: 음력 1일·15일만 `m.d` 를 주고 나머지는 null", () => {
  const first = findLunarDay(1);
  const mid = findLunarDay(15);
  const other = findLunarDay(7);
  assert.ok(first && mid && other, "2026년 안에 음력 1일·15일·7일이 있어야 한다");
  assert.equal(lunar.lunarShortLabel(first.iso), `${first.md.month}.1`);
  assert.equal(lunar.lunarShortLabel(mid.iso), `${mid.md.month}.15`);
  assert.equal(lunar.lunarShortLabel(other.iso), null);
  // 기존 주간·일간 규칙(`음 11.15`)은 그대로다.
  assert.equal(lunar.lunarLabel(mid.iso), `음 ${mid.md.month}.15`);
});

test("lunarShortLabel: showLunar 설정이 꺼져 있으면 null", () => {
  const first = findLunarDay(1);
  assert.equal(lunar.lunarShortLabel(first.iso, false), null);
  assert.equal(lunar.lunarShortLabel(first.iso, true), `${first.md.month}.1`);
});

/* ── 작성·수정 일시(시:분) ── */
test("formatStampLine: 작성 2026.12.25 11:37 · 수정 12.25 18:10", () => {
  const created = new Date(2026, 11, 25, 11, 37).toISOString();
  const updated = new Date(2026, 11, 25, 18, 10).toISOString();
  assert.equal(date.formatStampLine(created, updated), "작성 2026.12.25 11:37 · 수정 12.25 18:10");
});

test("formatStampLine: 한쪽 값이 없거나 잘못돼도 있는 쪽만 적는다", () => {
  const updated = new Date(2026, 11, 25, 9, 5).toISOString();
  assert.equal(date.formatStampLine("", updated), "수정 12.25 09:05");
  assert.equal(date.formatStampLine("not-a-date", "nope"), "");
  assert.equal(date.formatStampLine(null, undefined), "");
});

console.log(`\nA119 tests: ${passed} passed, ${failures.length} failed`);
if (failures.length > 0) process.exit(1);
