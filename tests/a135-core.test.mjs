/**
 * A135: 확장 수정 · 동기화 · 배포 — 핵심 로직 단위 테스트(순수 함수 + 소스 계약)
 *
 *  - lib/system-pages.ts: 시스템 페이지 resolver — 정렬(최신 우선)·유효 JSON 우선·중복 경고·[회고] 최신 선택
 *  - lib/dday.ts: #2 `날짜 === 마감일`(only) 배지 복구 + `dday:1` 시작일 배지(마감일 없음)
 *  - lib/dday-drawer.ts: #1 월간/주간 공용 — 완료 할 일 포함·취소 제외·다가오는 위/지난·완료 아래
 *  - lib/month-grid.ts: W-01 6주 달(42칸) 판정
 *  - lib/settings-migrate.ts: W-04 기본 테마 vivid·tone/sage/mono → vivid, W-13 버전 필드
 *  - push-schedule.ts kstDayOf / reminders.ts serializePushSubsBody: W-14 KST 날짜
 *  - recurrence.ts plusOneHour: W-15 23시대 보정
 *  - C-03/C-04/C-05/C-07 소스 계약(본문 쓰기 순서 · updatedAt · 하이드레이션 가드 · 회고 직렬화)
 *
 * 실행:
 *   npx tsc src/lib/system-pages.ts src/lib/synced-kv.ts src/lib/dday-drawer.ts src/lib/month-grid.ts \
 *     src/lib/dday.ts src/lib/date.ts src/lib/settings-migrate.ts src/lib/settings-sync.ts \
 *     src/lib/archive-kind-order.ts src/lib/push-schedule.ts src/lib/reminders.ts src/lib/recurrence.ts \
 *     src/lib/routine-now.ts --outDir .test-build --rootDir src --target es2022 --module commonjs \
 *     --moduleResolution node --skipLibCheck --esModuleInterop
 *   node tests/a135-core.test.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const B = (name) => require(path.resolve(".test-build/lib", `${name}.js`));

const pages = B("system-pages");
const dday = B("dday");
const drawer = B("dday-drawer");
const grid = B("month-grid");
const migrate = B("settings-migrate");
const syncLib = B("settings-sync");
const pushSchedule = B("push-schedule");
const reminders = B("reminders");
const recurrence = B("recurrence");
const date = B("date");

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

/* ───────────────────────── S-01: 시스템 페이지 resolver ───────────────────────── */
test("system-pages: 최신 updatedAt 우선 + 휴지통·보관 제외 + 중복 경고", () => {
  const logs = [];
  const items = [
    { id: "old", title: "[설정목록]", trash: false, updatedAt: "2026-12-26T10:48:00.000Z" },
    { id: "new", title: "[설정목록]", trash: false, updatedAt: "2026-12-26T12:10:00.000Z" },
    { id: "trashed", title: "[설정목록]", trash: true, updatedAt: "2026-12-27T00:00:00.000Z" },
    { id: "other", title: "[알림목록]", trash: false, updatedAt: "2026-12-27T00:00:00.000Z" },
  ];
  const res = pages.findSystemPage(items, "[설정목록]", { log: (m) => logs.push(m) });
  same(res.page.id, "new", "가장 최신 페이지 선택");
  same(res.duplicates.map((d) => d.id), ["old"], "중복 목록");
  same(res.candidates.map((c) => c.id), ["new", "old"], "정렬된 후보(최신순)");
  ok(logs.length === 1 && logs[0].includes("중복") && logs[0].includes("new"), "중복 경고 로그");
  same(pages.findSystemPage(items, "[없는제목]", { log: () => {} }).page, null, "없으면 null");
});

test("system-pages: 유효 JSON 우선(isValid) — 최신이 깨졌어도 유효한 페이지를 고름", () => {
  const items = [
    { id: "broken-newest", title: "[설정목록]", trash: false, updatedAt: "2026-12-27T01:00:00.000Z" },
    { id: "valid-older", title: "[설정목록]", trash: false, updatedAt: "2026-12-26T12:00:00.000Z" },
  ];
  const res = pages.findSystemPage(items, "[설정목록]", { isValid: (item) => item.id === "valid-older", log: () => {} });
  same(res.page.id, "valid-older", "유효한 페이지 우선");
  same(res.duplicates.map((d) => d.id), ["broken-newest"]);
  /* 유효한 후보가 없으면 최신 후보를 그대로 돌려줍니다(복구 저장용). */
  const fallback = pages.findSystemPage(items, "[설정목록]", { isValid: () => false, log: () => {} });
  same(fallback.page.id, "broken-newest");
});

test("system-pages: [회고] 접두어 키별로 최신 페이지가 이김(collectLatestByPrefix)", () => {
  const items = [
    { id: "rev-old", title: "[회고] weekly:2026-12-21", trash: false, updatedAt: "2026-12-26T10:49:12.674Z" },
    { id: "rev-new", title: "[회고] weekly:2026-12-21", trash: false, updatedAt: "2026-12-26T12:09:41.665Z" },
    { id: "rev-month", title: "[회고] monthly:2026-12", trash: false, updatedAt: "2026-12-26T09:00:00.000Z" },
    { id: "rev-trash", title: "[회고] weekly:2026-12-14", trash: true, updatedAt: "2026-12-20T00:00:00.000Z" },
  ];
  const { map, duplicates } = pages.collectLatestByPrefix(items, "[회고] ");
  same(map.get("weekly:2026-12-21").id, "rev-new", "최신 회고 페이지");
  same(map.get("monthly:2026-12").id, "rev-month");
  same(map.has("weekly:2026-12-14"), false, "휴지통 제외");
  same(duplicates.get("weekly:2026-12-21").map((d) => d.id), ["rev-old"], "중복 보고");
});

/* ───────────────────────── #2: 날짜 === 마감일 배지 + dday:1 시작일 배지 ───────────────────────── */
test("#2 taskDdayBadge: 날짜 === 마감일(only) 하루짜리 할 일도 D-day~D+N 배지 (최순옥 1/1 · 감칠 1/3 · 구의농원 1/4 · 중화홀릭 1/12)", () => {
  const only = (due) => ({ kind: "할 일", status: "미완료", date: due, due });
  same(dday.taskDdayBadge(only("2027-01-01"), "2027-01-01", TODAY), { text: "D-5", tone: "later" }, "최순옥 1/1");
  same(dday.taskDdayBadge(only("2027-01-03"), "2027-01-03", TODAY), { text: "D-7", tone: "later" }, "감칠 1/3");
  same(dday.taskDdayBadge(only("2027-01-04"), "2027-01-04", TODAY), { text: "D-8", tone: "later" }, "구의농원 1/4");
  same(dday.taskDdayBadge(only("2027-01-12"), "2027-01-12", TODAY), { text: "D-16", tone: "later" }, "중화홀릭 1/12");
  same(dday.taskDdayBadge(only(TODAY), TODAY, TODAY), { text: "D-day", tone: "today" }, "오늘 하루짜리");
  same(dday.taskDdayBadge({ ...only("2026-12-29"), status: "완료" }, "2026-12-29", TODAY), { text: "D-2", tone: "done" }, "A136: 완료는 D-2 회색");
  same(dday.taskDdayBadge(only("2026-12-29"), "2026-12-28", TODAY), null, "다른 날 칸은 없음");
});

test("#2 taskDdayBadge: dday:0 수동 끔 제외 · 마감일 없고 dday:1만 켠 할 일은 시작일 칸에 배지", () => {
  same(
    dday.taskDdayBadge({ kind: "할 일", status: "미완료", date: "2027-01-01", due: "2027-01-01", memo: "메모\ndday:0" }, "2027-01-01", TODAY),
    null,
    "dday:0 수동 끔",
  );
  const startOnly = { kind: "할 일", status: "미완료", date: "2027-01-05", due: null, memo: "dday:1" };
  same(dday.taskDdayBadge(startOnly, "2027-01-05", TODAY), { text: "D-9", tone: "later" }, "시작일 칸 배지");
  same(dday.taskDdayBadge(startOnly, "2027-01-06", TODAY), null, "다음 날은 없음");
  same(dday.taskDdayTarget(startOnly), "2027-01-05", "taskDdayTarget 과 같은 기준");
  /* 마감일이 따로 있는 기간 할 일은 시작일 칸에 배지 없음(A129 유지) */
  same(dday.taskDdayBadge({ kind: "할 일", status: "미완료", date: "2026-12-24", due: "2027-01-05" }, "2026-12-24", TODAY), null, "기간 시작일 칸");
  /* 마감일 없고 dday:1 도 없으면 배지 없음 */
  same(dday.taskDdayBadge({ kind: "할 일", status: "미완료", date: "2027-01-05", due: null }, "2027-01-05", TODAY), null, "플래그 없음");
});

/* ───────────────────────── #1: 공용 디데이 서랍 기준 ───────────────────────── */
test("#1 buildDdayDrawer: 완료 할 일 포함(취소 제외) · 완료 일정 제외 · 위 다가오는/아래 지난·완료", () => {
  const tasks = [
    { id: "tLate", title: "늦게 마감", kind: "할 일", status: "미완료", date: "2026-12-01", due: "2027-01-12" },
    { id: "tSoon", title: "곧 마감", kind: "할 일", status: "미완료", date: "2026-12-20", due: "2026-12-29" },
    { id: "tPast", title: "지난 마감", kind: "할 일", status: "미완료", date: "2026-12-01", due: "2026-12-20" },
    { id: "tDone", title: "완료한 할 일", kind: "할 일", status: "완료", date: "2026-12-02", due: "2026-12-22" },
    { id: "tCancel", title: "취소한 할 일", kind: "할 일", status: "취소", date: "2026-12-02", due: "2026-12-23" },
    { id: "tNext", title: "다음 달", kind: "할 일", status: "미완료", date: "2027-02-01", due: "2027-02-01" },
    { id: "tProj", title: "프로젝트", kind: "프로젝트", status: "미완료", date: "2026-12-28", due: "2026-12-28" },
  ];
  const events = [
    { id: "eOpen", title: "디데이 일정", kind: "일정", date: "2026-12-30", memo: "dday:1" },
    { id: "eDone", title: "완료 일정", kind: "일정", date: "2026-12-30", memo: "dday:1", done: true },
    { id: "eCancel", title: "취소 일정", kind: "일정", date: "2026-12-30", memo: "dday:1", canceled: true },
    { id: "ePlain", title: "요가", kind: "일정", date: "2026-12-30" },
  ];
  const out = drawer.buildDdayDrawer(tasks, events, { from: "2026-12-01", to: "2026-12-31" }, TODAY);
  same(out.upcoming.map((e) => e.id), ["tSoon", "eOpen"], "다가오는(오늘 이후, D-day→먼 순)");
  same(out.past.map((e) => e.id), ["tPast"], "지난 디데이 미완료");
  same(out.completed.map((e) => e.id), ["tCancel", "tDone"], "완료 탭 항목 = 취소·완료(최근 기준일 순) — A136(B)");
  same(out.completed.map((e) => e.canceled), [true, false], "취소 여부 구분");
  same(out.completed[1].done, true);
  same(out.all.map((e) => e.id), ["tSoon", "eOpen", "tPast", "tCancel", "tDone"], "전체 순서 = 다가오는 → 지난 → 완료(취소 포함)");
  ok(!out.all.some((e) => e.id === "tNext" || e.id === "tProj"), "범위 밖·프로젝트 제외");
  ok(!out.upcoming.some((e) => e.canceled) && !out.past.some((e) => e.canceled), "A136(B): 진행 목록(upcoming·past)에 취소 항목 절대 없음");
  ok(!out.all.some((e) => e.id === "eDone" || e.id === "eCancel" || e.id === "ePlain"), "완료·취소·일반 일정 제외");
  /* 같은 기준으로 주간 범위(12/28~01/03) */
  const week = drawer.buildDdayDrawer(tasks, events, { from: "2026-12-28", to: "2027-01-03" }, TODAY);
  same(week.upcoming.map((e) => e.id), ["tSoon", "eOpen"], "주간 범위 다가오는");
  same(week.completed, [], "주간 범위에 완료 항목 없음");
  /* A136(B): 완료 탭 배지 — 완료는 기준일 대비 D+N/D-day/D-N 회색, 취소는 `취소` 회색 */
  same(drawer.drawerDoneBadge({ daysLeft: -2, canceled: false }), { text: "D+2", tone: "done" }, "완료 = D+2 회색");
  same(drawer.drawerDoneBadge({ daysLeft: 0, canceled: false }), { text: "D-day", tone: "done" }, "완료 = D-day 회색");
  same(drawer.drawerDoneBadge({ daysLeft: 3, canceled: false }), { text: "D-3", tone: "done" }, "완료 = D-3 회색");
  same(drawer.drawerDoneBadge({ daysLeft: -1, canceled: true }), { text: "취소", tone: "done" }, "취소 = 취소 회색");
  ok(!("DRAWER_DONE_BADGE" in drawer), "A136: 고정 `완료` 배지 상수 제거");
});

/* ───────────────────────── W-01: 6주 달 그리드 ───────────────────────── */
test("W-01 monthGridLength: 35칸에 안 들어가는 달은 42칸 — 6주 달 월말까지 포함", () => {
  const check = (month, weekStart, expected) => {
    const mStart = date.startOfWeekISO(`${month}-01`, weekStart);
    const len = grid.monthGridLength(mStart, month);
    same(len, expected, `${month} (weekStart=${weekStart})`);
    const lastCell = date.addDaysISO(mStart, len - 1);
    ok(lastCell >= `${month}-${date.daysInMonth(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1)}`, `${month}: 월말이 그리드 안에`);
  };
  check("2026-03", 1, 42);
  check("2026-08", 1, 42);
  check("2026-11", 1, 42);
  check("2027-05", 1, 42);
  check("2026-12", 1, 35);
  check("2027-01", 1, 35);
  check("2026-05", 0, 42);
  check("2027-01", 0, 42);
  check("2026-12", 0, 35);
});

/* ───────────────────────── W-03 · W-04 · W-13 · W-14 · W-15 ───────────────────────── */
test("W-03 WeekBoard: 다일 일정 마지막 날 `~18:00` — `~` 앞이 비면 뒤(끝 시각)를 표시", () => {
  const src = read("src/components/calendar/WeekBoard.tsx");
  ok(src.includes('timeText.split("~")[0] || timeText.split("~")[1] || ""'), "parts[0] || parts[1] 폴백");
  /* 같은 식을 그대로 계산해 확인 */
  const shown = (timeText) => (timeText.includes("~") ? (timeText.split("~")[0] || timeText.split("~")[1] || "").trim() : timeText);
  same(shown("~18:00"), "18:00", "마지막 날 끝 시각");
  same(shown("14:00~"), "14:00", "시작일 시작 시각만");
  same(shown("14:00~15:30"), "14:00", "하루짜리 시작 시각만");
  same(shown("이어짐"), "이어짐", "중간 날");
});

test("W-04 테마: 기본 vivid · tone/sage/mono → vivid 마이그레이션 · 설정 라벨 폴백", () => {
  same(migrate.normalizeThemeKey("tone"), "vivid");
  same(migrate.normalizeThemeKey("sage"), "vivid");
  same(migrate.normalizeThemeKey("mono"), "vivid");
  same(migrate.normalizeThemeKey("pastel"), "pastel");
  same(migrate.normalizeThemeKey("retro"), "retro");
  same(migrate.normalizeThemeKey("green"), "green");
  same(migrate.normalizeThemeKey("blue"), "blue");
  same(migrate.normalizeThemeKey(""), "vivid");
  same(migrate.normalizeThemeKey(undefined), "vivid");
  same(migrate.needsThemeMigration("tone"), true);
  same(migrate.needsThemeMigration("vivid"), false);
  const settingsSrc = read("src/state/settings.tsx");
  ok(settingsSrc.includes('theme: "vivid",'), "DEFAULT_SETTINGS.theme = vivid");
  ok(settingsSrc.includes("normalizeThemeKey(parsed.theme ?? DEFAULT_SETTINGS.theme)"), "로드 시 tone→vivid 마이그레이션");
  const dialog = read("src/components/SettingsDialog.tsx");
  ok(dialog.includes("?? THEME_OPTIONS[0]?.label"), "색감 테마 라벨 폴백");
});

test("W-13 설정 저장 단일 경로: 항상 fontSizeVersion:2 · projectViewVersion:2 포함", () => {
  const stored = JSON.parse(migrate.serializeStoredSettings({ fontSize: 6, theme: "vivid" }));
  same(stored.fontSizeVersion, 2);
  same(stored.projectViewVersion, 2);
  const src = read("src/state/settings.tsx");
  ok(src.includes("function persistSettings(next: Settings)"), "persistSettings 공용 함수");
  ok((src.match(/persistSettings\(next\)/g) ?? []).length >= 4, "set·addCategory·removeCategory·applyRemote 모두 persistSettings");
  ok(!/window\.localStorage\.setItem\(STORAGE_KEY, JSON\.stringify\(next\)\)/.test(src.slice(src.indexOf("const addCategory"), src.indexOf("const reset"))), "addCategory/removeCategory 에 버전 없는 저장 없음");
});

test("W-14 푸시구독 요약 날짜 KST: 새벽 0~8시(UTC 전날)에 한국 날짜가 찍힘", () => {
  same(pushSchedule.kstDayOf("2026-12-26T15:30:00.000Z"), "2026-12-27", "KST 00:30");
  same(pushSchedule.kstDayOf("2026-12-26T14:59:59.000Z"), "2026-12-26", "KST 23:59:59");
  same(pushSchedule.kstDayOf("2026-12-26T00:00:00.000Z"), "2026-12-26");
  same(pushSchedule.kstDayOf(""), "");
  const body = reminders.serializePushSubsBody([
    { endpoint: "https://x", deviceLabel: "iPhone", createdAt: "2026-12-26T15:30:00.000Z", keys: {} },
  ]);
  ok(body.includes("iPhone (2026-12-27)"), "요약 줄에 KST 날짜");
  const src = read("src/lib/reminders.ts");
  ok(src.includes("kstDayOf(s.createdAt)"), "createdAt.slice(0,10) 제거");
  ok(!src.includes("s.createdAt.slice(0, 10)"), "UTC 잘림 없음");
});

test("W-15 plusOneHour: 23시대는 23:59 로 보정(시작=종료 방지), 그 외는 +1시간", () => {
  same(recurrence.plusOneHour("14:30"), "15:30");
  same(recurrence.plusOneHour("09:00"), "10:00");
  same(recurrence.plusOneHour("22:15"), "23:15");
  same(recurrence.plusOneHour("23:30"), "23:59");
  same(recurrence.plusOneHour("23:00"), "23:59");
  same(recurrence.plusOneHour("bad"), "");
});

/* ───────────────────────── #5 · S-04 · W-10 · W-11 소스 계약 ───────────────────────── */
test("W-10 event-colors: 노션 색 우선, 로컬 캐시는 없을 때만", () => {
  const src = read("src/state/event-colors.tsx");
  ok(src.includes("(id: string) => fromNotion.get(id) ?? colors[id] ?? null"), "colorOf 노션 우선");
  ok(src.includes("eventColorTone(eventColorKeyOf(event.color) ?? colors[event.id])"), "toneFor 노션 우선");
  ok(src.includes("fromNotion.get(id) ?? colorsRef.current[id] ?? \"default\""), "setColor 이전값 판정도 노션 우선");
});

test("W-11 routine-now: 노션 NOW 숨김(hidden true)이 있으면 노션 우선", () => {
  const src = read("src/lib/routine-now.ts");
  ok(src.includes("item.id in overrides && !item.hidden ? { ...item, hidden: overrides[item.id]! } : item"), "hidden true 는 노션 값 유지");
});

/* ───────────────────────── C-03 · C-04 · C-05 · C-07 ───────────────────────── */
test("C-03 본문 쓰기 순서: 새 블록 먼저 추가 → 옛 블록 삭제(새 id 제외) · PUT expectedUpdatedAt", () => {
  const notion = read("src/lib/notion.ts");
  const fpStart = notion.indexOf("export async function replacePageBody");
  const fpEnd = notion.indexOf("async function attachDocChildren");
  const fp = notion.slice(fpStart, fpEnd);
  ok(fp.indexOf("await appendBlocks(pageId, lines.map(paragraphBlock))") < fp.indexOf("toDelete.slice(i, i + 8).map((id) => deleteBlock(id))"), "replacePageBody: 추가가 삭제보다 먼저");
  ok(fp.includes("const protect = new Set(newIds)") && fp.includes("oldIds.has(block.id) && !protect.has(block.id)"), "새 id 제외 삭제");
  const wdStart = notion.indexOf("export async function writeDocBlocks");
  const wd = notion.slice(wdStart, notion.indexOf("export async function readDocBlocks"));
  ok(wd.indexOf("await appendBlocks(pageId, blocksFromDoc(doc))") < wd.indexOf("toDelete.slice(index, index + 8).map((id) => deleteBlock(id))"), "writeDocBlocks: 추가가 삭제보다 먼저");
  const route = read("src/app/api/notion/[resource]/[id]/blocks/route.ts");
  ok(route.includes("expectedUpdatedAt") && route.includes('code: "conflict"'), "PUT expectedUpdatedAt 409");
  ok(route.includes("freshUpdatedAt") && route.includes("updatedAt }"), "PUT 응답에 updatedAt 반환");
});

test("C-04 store.saveBody: 응답 updatedAt 으로 item.updatedAt 즉시 갱신 + 같은 페이지 PUT 직렬화", () => {
  const store = read("src/state/store.tsx");
  const start = store.indexOf("const saveBody = useCallback");
  const body = store.slice(start, store.indexOf("const value = useMemo<DataContextValue>"));
  ok(body.includes("bodyUpdatedAtRef.current.set(key, updatedAt)"), "응답 updatedAt 기억");
  ok(body.includes("replaceIn(list, { ...found, updatedAt })"), "item.updatedAt 즉시 갱신");
  ok(body.includes("expectedUpdatedAt"), "PUT 에 expectedUpdatedAt 전달");
  ok(body.includes("saveBodyChainRef") && body.includes("previous"), "같은 페이지 saveBody 직렬화");
  ok(body.includes('error.code === "conflict"') && body.includes("send(false)"), "409 면 현재 버전으로 1회 재시도");
});

test("C-05 settings-sync: 하이드레이션 전 저장 보류 · revision>0 이면 원격 덮어쓰기 금지 · 재시도 · 타이머 정리", () => {
  const src = read("src/state/settings-sync.tsx");
  ok(src.includes("if (!authenticated || !hydratedRef.current) return;"), "하이드레이션 전 저장 보류");
  ok(src.includes("if (revisionRef.current === 0) {") && src.includes("applyRemote(cleaned);"), "revision===0 일 때만 applyRemote");
  ok(src.includes("HYDRATE_RETRY_LIMIT") && src.includes("HYDRATE_RETRY_DELAY_MS"), "읽기 실패 재시도");
  ok(src.includes("clearTimeout(saveTimerRef.current)") && src.includes("void flushSaveRef.current()"), "cleanup 에서 예약 저장 흘려보내기");
  ok(src.includes("findSystemPage(data.calendar, SETTINGS_PAGE_TITLE)") && src.includes("유효 JSON 우선"), "공용 resolver 사용");
  /* 서명은 설정 + KV 합산 */
  const a = syncLib.syncableSettingsSignature({ theme: "vivid", fontSize: 6 });
  const b = syncLib.syncableSettingsSignature({ theme: "pastel", fontSize: 6 });
  ok(a !== b, "설정 서명");
});

test("C-07 reviews: 생성한 페이지 id 즉시 ref 기록 + 키별 저장 직렬화", () => {
  const src = read("src/state/reviews.tsx");
  ok(src.includes("createdPageRef.current.set(key, pageId)"), "생성 직후 ref 기록");
  ok(src.includes("createdPageRef.current.get(key) ?? notionPageByKey.get(key)"), "다음 저장은 ref id 사용");
  ok(src.includes("persistChainRef.current.get(key)") && src.includes("persistChainRef.current.set(key, run)"), "키별 promise 직렬화");
  ok(src.indexOf("createdPageRef.current.set(key, pageId)") < src.indexOf('await saveBody("calendar", pageId, serializeReviewToBody(record)'), "기록이 본문 저장보다 먼저");
  ok(src.includes("collectLatestByPrefix(data.calendar, NOTION_TITLE_PREFIX)"), "중복 [회고] 는 최신 페이지");
});

console.log(`\nA135 core tests: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
