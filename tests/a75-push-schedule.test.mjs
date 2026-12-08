/**
 * A75: 알림 발송 로직 단위 테스트
 *
 * 실행:
 *   npx tsc src/lib/push-schedule.ts --outDir .test-build --target es2022 --module commonjs --skipLibCheck
 *   node tests/a75-push-schedule.test.mjs
 */
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const lib = require(path.resolve(".test-build/push-schedule.js"));

const {
  formatRemindAt,
  minutesBetween,
  extractJsonFence,
  parseReminderState,
  serializeReminderState,
  planDueReminders,
  mergeForWrite,
  mergeFromServer,
  buildReminderPayload,
} = lib;

let passed = 0;
const failures = [];
function test(name, fn) {
  try {
    fn();
    passed += 1;
    console.log(`  ✓ ${name}`);
  } catch (error) {
    failures.push({ name, error });
    console.log(`  ✗ ${name}\n    ${error.message}`);
  }
}

const rem = (over = {}) => ({
  id: "rem-1",
  targetResource: "projects",
  targetId: "p1",
  targetTitle: "명랑축산 답변",
  remindAt: "2026-12-08T09:00",
  status: "pending",
  pushedAt: null,
  createdAt: "2026-12-07T07:51:53.118Z",
  ...over,
});

console.log("formatRemindAt / minutesBetween");
test("날짜·요일·시각 표기", () => {
  assert.equal(formatRemindAt("2026-12-08T09:00"), "12/8(화) 09:00");
  assert.equal(formatRemindAt("2026-12-16T09:00"), "12/16(수) 09:00");
});
test("시각 차이(분)", () => {
  assert.equal(minutesBetween("2026-12-08T09:00", "2026-12-08T09:31"), 31);
  assert.equal(minutesBetween("2026-12-08T23:50", "2026-12-09T00:10"), 20);
});

console.log("저장 형식 (노션 본문)");
test("예전 배열 형식도 읽는다", () => {
  const legacy = `# 다이어리 알림 목록\n---\n\`\`\`json\n[\n {\n  "id": "rem-1"\n }\n]\n\`\`\``;
  const parsed = parseReminderState(legacy);
  assert.equal(parsed.items.length, 1);
  assert.equal(parsed.items[0].id, "rem-1");
});
test("저장 → 읽기 왕복(긴 제목·이모지·줄바꿈·따옴표)", () => {
  const items = [
    rem({ id: "a", targetTitle: "아주 긴 제목 ".repeat(120) + "🎉" }),
    rem({ id: "b", note: '줄바꿈\n과 "따옴표" 그리고 \\ 역슬래시' , remindAt: "2026-12-16T09:00" }),
  ];
  const body = serializeReminderState({ items, meta: { lastDispatchAt: "2026-12-08T00:31:21.399Z" } });
  // 문단이 2000자를 넘지 않아야 노션에 저장된다
  for (const line of body.split("\n")) assert.ok(line.length <= 2000, `문단 길이 초과: ${line.length}`);
  const parsed = parseReminderState(body);
  assert.deepEqual(parsed.items.map((i) => i.id), ["a", "b"]);
  assert.equal(parsed.items[0].targetTitle, items[0].targetTitle);
  assert.equal(parsed.items[1].note, items[1].note);
  assert.equal(parsed.meta.lastDispatchAt, "2026-12-08T00:31:21.399Z");
});
test("문단 수가 적다(호출 수 절감) — 예전 30문단 → 지금 10문단 이하", () => {
  const body = serializeReminderState({ items: [rem(), rem({ id: "b" })], meta: {} });
  assert.ok(body.split("\n").length <= 10, `문단 수 ${body.split("\n").length}`);
});
test("펜스가 없으면 null", () => {
  assert.equal(extractJsonFence("그냥 글"), null);
});

console.log("발송 대상 선택 (planDueReminders)");
const NOW = "2026-12-08T09:31";
test("정시가 지난 pending 은 발송 대상", () => {
  const plan = planDueReminders([rem()], NOW);
  assert.equal(plan.groups.length, 1);
  assert.equal(plan.groups[0].primary.id, "rem-1");
});
test("이미 발송(pushedAt)된 알림은 다시 보내지 않는다", () => {
  const plan = planDueReminders([rem({ pushedAt: "2026-12-08T00:31:21.399Z", status: "triggered" })], NOW);
  assert.equal(plan.groups.length, 0);
});
test("앱에서 triggered 로만 바뀐 것(pushedAt 없음)은 보낸다", () => {
  const plan = planDueReminders([rem({ status: "triggered" })], NOW);
  assert.equal(plan.groups.length, 1);
});
test("미래·dismissed 는 제외", () => {
  assert.equal(planDueReminders([rem({ remindAt: "2026-12-08T09:40" })], NOW).groups.length, 0);
  assert.equal(planDueReminders([rem({ status: "dismissed" })], NOW).groups.length, 0);
});
test("같은 대상·같은 시각 중복 알림은 한 번만 보낸다", () => {
  const plan = planDueReminders([rem({ id: "x" }), rem({ id: "y", createdAt: "2026-12-07T08:00:00.000Z" })], NOW);
  assert.equal(plan.groups.length, 1);
  assert.equal(plan.groups[0].items.length, 2);
  assert.equal(plan.groups[0].primary.id, "y"); // 가장 최근에 만든 항목의 제목 사용
});
test("다른 대상이면 따로 보낸다", () => {
  const plan = planDueReminders([rem({ id: "x" }), rem({ id: "y", targetId: "p2" })], NOW);
  assert.equal(plan.groups.length, 2);
});
test("6시간 넘게 지난 알림은 보내지 않고 건너뛴다", () => {
  const plan = planDueReminders([rem({ remindAt: "2026-12-08T02:00" })], NOW);
  assert.equal(plan.groups.length, 0);
  assert.equal(plan.skippedLate.length, 1);
});
test("늦은 허용 범위는 조정 가능", () => {
  const plan = planDueReminders([rem({ remindAt: "2026-12-08T02:00" })], NOW, { maxLateMinutes: 24 * 60 });
  assert.equal(plan.groups.length, 1);
});

console.log("클라이언트 저장 병합 (중복 발송 방지)");
test("로컬이 pushedAt 을 잃어도 서버 기록을 보존한다", () => {
  const local = [rem({ status: "pending", pushedAt: null })];
  const remote = [rem({ status: "triggered", pushedAt: "2026-12-08T00:31:21.399Z" })];
  const merged = mergeForWrite(local, remote);
  assert.equal(merged[0].pushedAt, "2026-12-08T00:31:21.399Z");
  assert.equal(merged[0].status, "triggered");
});
test("스누즈(시각 변경)는 서버 기록보다 우선", () => {
  const local = [rem({ remindAt: "2026-12-08T09:40", status: "pending", pushedAt: null })];
  const remote = [rem({ status: "triggered", pushedAt: "2026-12-08T00:31:21.399Z" })];
  const merged = mergeForWrite(local, remote);
  assert.equal(merged[0].remindAt, "2026-12-08T09:40");
  assert.equal(merged[0].pushedAt, null);
});
test("서버에서 읽은 목록 병합: 서버 발송 기록이 이긴다", () => {
  const local = [rem({ status: "pending", pushedAt: null })];
  const remote = [rem({ status: "triggered", pushedAt: "2026-12-08T00:31:21.399Z" })];
  const merged = mergeFromServer(local, remote);
  assert.equal(merged[0].status, "triggered");
  assert.equal(merged[0].pushedAt, "2026-12-08T00:31:21.399Z");
});
test("서버 병합: 로컬에만 있는 알림은 유지", () => {
  const local = [rem({ id: "local-only" })];
  const merged = mergeFromServer(local, []);
  assert.equal(merged.length, 1);
});

console.log("동시 실행");
test("앱·크론 동시 실행 시뮬레이션: 실제 발송은 한 번만", () => {
  const { claimSurvived } = lib;
  const now = "2026-12-08T09:31";
  const initial = [rem()];
  const planA = planDueReminders(initial, now);
  const planB = planDueReminders(initial, now);
  assert.equal(planA.groups.length, 1);
  assert.equal(planB.groups.length, 1);
  // A가 먼저 선점 기록하고 B가 나중에 덮어쓴다(노션은 마지막 쓰기가 남는다)
  const aStamp = "2026-12-08T00:31:00.000Z";
  const bStamp = "2026-12-08T00:31:00.400Z";
  const claimedA = initial.map((i) => ({ ...i, status: "triggered", pushedAt: aStamp }));
  assert.equal(claimSurvived(claimedA, ["rem-1"], aStamp), true);
  const claimedB = initial.map((i) => ({ ...i, status: "triggered", pushedAt: bStamp }));
  // 확인 단계(지연 뒤 재읽기)에서 A는 자기 기록을 잃고 B만 남는다
  assert.equal(claimSurvived(claimedB, ["rem-1"], bStamp), true);
  assert.equal(claimSurvived(claimedB, ["rem-1"], aStamp), false);
  const survivedA = planA.groups.filter((g) => claimSurvived(claimedB, g.items.map((i) => i.id), aStamp));
  const survivedB = planB.groups.filter((g) => claimSurvived(claimedB, g.items.map((i) => i.id), bStamp));
  assert.equal(survivedA.length, 0);
  assert.equal(survivedB.length, 1);
});

console.log("알림 문구");
test("제목·본문·태그", () => {
  const payload = buildReminderPayload(rem({ note: "네이버 예약" }));
  assert.equal(payload.title, "[할 일] 명랑축산 답변");
  assert.equal(payload.body, "네이버 예약 · 12/8(화) 09:00");
  assert.equal(payload.tag, "reminder-rem-1");
  const calendar = buildReminderPayload(rem({ targetResource: "calendar", note: undefined }));
  assert.equal(calendar.title, "[일정] 명랑축산 답변");
  assert.equal(calendar.body, "12/8(화) 09:00");
});

console.log(`\n${passed} passed, ${failures.length} failed`);
if (failures.length > 0) process.exit(1);
