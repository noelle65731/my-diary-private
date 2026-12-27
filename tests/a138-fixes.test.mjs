/**
 * A138: 외관 4건 + 코드 안정성 5건 단위 테스트
 *
 *  A. 외관
 *     #1 하단 탭 안 B (active px 11 · py 6 / inactive px 4 · py 6 / clamp 10.5~14.5 · px-2 pr-2 대칭 · md 유지)
 *     #2 상단 메뉴 손잡이 겹침 제거 (main pt 1.25rem + safe-area, md 0.5rem 유지)
 *     #3 DateStampText A136 배지 통일 (미완료 D-day·D-N·D+N rose · 완료/취소 grey done · 일정 카드 `오늘` 유지)
 *     #4 WeekBoard border-x-[2.5px] → border-x-2
 *  B. 안정성 (C-06 · C-08 · C-09 · C-10 · S-06)
 *     C-06 알림 병합 합집합 + deletedAt 톰스톤 + 30일 정리 + 구 데이터 호환
 *     C-08 create 중복 가드(요청 키) + 임시 id 후속 호출(body·update·알림) 실제 id 이어받기
 *     C-09 setRoutineCount dataRef + (날짜, 루틴) 직렬화
 *     C-10 키 단위 롤백 + resolveConflict 실패 시 서버 값 복원
 *
 * 실행: bash work/a138-tests.sh (work/a137-tests.sh 와 같은 lib 컴파일 포함)
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const B = (name) => require(path.resolve(".test-build/lib", `${name}.js`));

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

/* ───────────────────────── A. 외관 4건 ───────────────────────── */
const shell = read("src/components/AppShell.tsx");
const weekBoard = read("src/components/calendar/WeekBoard.tsx");
const dateStamp = read("src/components/common/DateStampText.tsx");
const projectsTab = read("src/components/projects/ProjectsTab.tsx");
const taskRow = read("src/components/projects/TaskRow.tsx");
const scheduleCard = read("src/components/projects/ScheduleCard.tsx");

test("#1 하단 탭 안 B: active px 11 · py 6 / inactive px 4 · py 6 / clamp 10.5~14.5px / px-2 pr-2 대칭 / md 유지", () => {
  ok(
    shell.includes(
      'nav-pill tap-highlight-none flex-none whitespace-nowrap py-[6px] text-[clamp(10.5px,calc((100cqw_-_68px)/16.7),14.5px)] sm:px-3 sm:text-[calc(15px*var(--fs))] md:px-3 md:py-2',
    ),
    "base py 6px · clamp(10.5px, (100cqw-68px)/16.7, 14.5px) · sm/md 기존 유지",
  );
  ok(shell.includes('active ? "px-[11px] nav-pill-active" : "px-[4px]"'), "active px 11px · inactive px 4px");
  ok(!shell.includes("px-[2px]"), "구 px-[2px] 제거");
  ok(shell.includes("px-2 pr-2 sm:gap-1.5 md:h-[3.4rem] md:px-6 md:pr-[15.2rem] lg:px-8"), "모바일 좌우 px-2 pr-2 대칭 · md 예약 폭 유지");
  const navBlock = shell.slice(shell.indexOf("<nav"), shell.indexOf("</nav>"));
  const tabBlock = navBlock.slice(0, navBlock.indexOf("ref={quickRef}"));
  same(tabBlock.match(/text-\[(?!calc\(|clamp\()[0-9.]+px\]/g) ?? [], [], "하단 탭 고정 text-[Npx] 0");
});

test("#2 상단 손잡이 겹침 제거: main 모바일 pt 1.25rem + safe-area · md 0.5rem 유지", () => {
  ok(
    shell.includes("pt-[calc(1.25rem+env(safe-area-inset-top))] md:px-3 md:pt-[calc(0.5rem+env(safe-area-inset-top))] lg:px-3"),
    "main 모바일 pt 1.25rem(20px) · md 이상 기존 0.5rem",
  );
  ok(shell.includes('aria-label={chromeOpen ? "상단 메뉴 닫기" : "상단 메뉴 열기"}'), "손잡이 유지");
  ok(shell.includes("h-4 w-12 -translate-x-1/2"), "손잡이 높이 h-4(16px) 유지 — 20px 여백이면 4px 간격");
});

test("#3 DateStampText: dday 모드 — 미완료 D-day·D-N·D+N rose, 완료/취소 grey done, today 모드는 오늘 유지", () => {
  const dday = B("dday");
  same(dday.dateStampBadge({ mode: "dday", isToday: true, delta: 0 }), { label: "D-day", className: "bg-rose-100 text-rose-700" }, "오늘 → D-day rose");
  same(dday.dateStampBadge({ mode: "dday", isToday: false, delta: 3 }), { label: "D-3", className: "bg-rose-100 text-rose-700" }, "D-3 rose");
  same(dday.dateStampBadge({ mode: "dday", isToday: false, delta: 12 }), { label: "D-12", className: "bg-rose-100 text-rose-700" }, "D-12 rose(예전 회색 아님)");
  same(dday.dateStampBadge({ mode: "dday", isToday: false, delta: -2 }), { label: "D+2", className: "bg-rose-100 text-rose-700" }, "D+2 rose");
  same(dday.dateStampBadge({ mode: "dday", isToday: false, delta: null }), null, "날짜 없으면 배지 없음");
  same(dday.dateStampBadge({ mode: "dday", closed: true, showDday: false, delta: 3 }), null, "완료·취소(showDday=false)는 배지 없음");
  same(
    dday.dateStampBadge({ mode: "dday", closed: true, showDday: true, delta: 3 }),
    { label: "D-3", className: "bg-ink-900/[0.08] text-ink-500" },
    "완료 상태에서 배지를 켜도 회색 done 톤",
  );
  same(dday.dateStampBadge({ mode: "today", isToday: true, delta: 0 }), { label: "오늘", className: "bg-ink-900 text-white" }, "today 모드: 오늘 검정 유지(일정 카드)");
  same(dday.dateStampBadge({ mode: "today", isToday: false, delta: 5 }), { label: "D-5", className: "bg-ink-900/[0.12] font-semibold text-ink-800" }, "today 모드: D-5 회색 유지");
  same(dday.dateStampBadge({ mode: "today", isToday: false, delta: -1 }), { label: "D+1", className: "bg-rose-100 font-bold text-rose-700" }, "today 모드: 지난 날 rose 유지");
  same(dday.dateStampBadge({ mode: "today", isToday: false, delta: 0 }), null, "today 모드: delta 0 은 배지 없음");
  ok(dateStamp.includes("dateStampBadge") && dateStamp.includes("badgeMode") && dateStamp.includes("closed"), "DateStampText 가 공통 규칙 사용");
  ok(projectsTab.includes('badgeMode="dday"') && (projectsTab.match(/closed=\{/g) ?? []).length >= 2, "ProjectsTab 카드·사분면 dday 모드");
  ok(taskRow.includes('badgeMode="dday"') && taskRow.includes('closed={done || task.status === "취소"}'), "TaskRow dday 모드");
  const scheduleCallSites = scheduleCard.match(/<DateStampText[\s\S]*?\/>/g) ?? [];
  same(scheduleCallSites.length, 3, "ScheduleCard DateStampText 3곳");
  ok(scheduleCallSites.every((s) => !s.includes("badgeMode")), "일정 카드는 today 모드(오늘 검정) 그대로");
});

test("#4 WeekBoard border-x-[2.5px] 제거 → border-x-2", () => {
  ok(weekBoard.includes("border-x-2 border-b border-x-transparent border-b-paper-300"), "border-x-2 로 교체");
  ok(!weekBoard.includes("border-x-[2.5px]"), "2.5px 제거");
});

/* ───────────────────────── C-06 알림 병합 ───────────────────────── */
const ps = B("push-schedule");
const NOW_MS = Date.parse("2026-12-27T09:00:00.000Z");
const DAY = 24 * 60 * 60 * 1000;
const rem = (over = {}) => ({
  id: "r1",
  targetResource: "projects",
  targetId: "p1",
  targetTitle: "할 일",
  remindAt: "2026-12-28T09:00",
  status: "pending",
  pushedAt: null,
  createdAt: "2026-12-26T01:00:00.000Z",
  ...over,
});

test("C-06 mergeForWrite: 합집합 — 원격 전용 항목을 잃지 않는다(PC 추가 → 폰 저장)", () => {
  const local = [rem({ id: "a", targetTitle: "폰 알림" })];
  const remote = [rem({ id: "a", targetTitle: "폰 알림" }), rem({ id: "b", targetTitle: "PC 에서 추가" })];
  const merged = ps.mergeForWrite(local, remote, { nowMs: NOW_MS });
  same(merged.map((i) => i.id).sort(), ["a", "b"], "원격 전용 b 유지");
  same(merged.find((i) => i.id === "b").targetTitle, "PC 에서 추가");
  const localOnly = [rem({ id: "a" }), rem({ id: "c", targetTitle: "오프라인 추가" })];
  same(ps.mergeForWrite(localOnly, [rem({ id: "a" })], { nowMs: NOW_MS }).map((i) => i.id).sort(), ["a", "c"], "로컬 전용 c 유지");
});

test("C-06 mergeForWrite: pushedAt·dismissed·스누즈 규칙 유지", () => {
  const pushed = ps.mergeForWrite(
    [rem({ id: "a", status: "pending", pushedAt: null })],
    [rem({ id: "a", status: "triggered", pushedAt: "2026-12-27T00:31:00.000Z" })],
    { nowMs: NOW_MS },
  );
  same(pushed[0].status, "triggered");
  same(pushed[0].pushedAt, "2026-12-27T00:31:00.000Z");
  const snoozed = ps.mergeForWrite(
    [rem({ id: "a", remindAt: "2026-12-28T10:00", status: "pending", pushedAt: null })],
    [rem({ id: "a", status: "triggered", pushedAt: "2026-12-27T00:31:00.000Z" })],
    { nowMs: NOW_MS },
  );
  same(snoozed[0].remindAt, "2026-12-28T10:00");
  const dismissed = ps.mergeForWrite(
    [rem({ id: "a", status: "pending" })],
    [rem({ id: "a", status: "dismissed" })],
    { nowMs: NOW_MS },
  );
  same(dismissed[0].status, "dismissed");
});

test("C-06 톰스톤: 어느 쪽에 deletedAt 이 있든 삭제가 이겨 되살아나지 않는다", () => {
  const deleted = rem({ id: "a", status: "dismissed", deletedAt: "2026-12-26T10:00:00.000Z", dismissedAt: "2026-12-26T10:00:00.000Z" });
  const active = rem({ id: "a", status: "pending", pushedAt: null });
  /* 폰에서 삭제(로컬 톰스톤) → PC(원격 active) 가 mergeFromServer 해도 삭제 유지 */
  const onPc = ps.mergeFromServer([active], [deleted], { nowMs: NOW_MS });
  same(onPc.length, 1);
  same(ps.isDeletedReminder(onPc[0]), true, "삭제 유지");
  same(onPc[0].status, "dismissed");
  same(onPc[0].deletedAt, "2026-12-26T10:00:00.000Z");
  /* 반대: 원격 톰스톤을 로컬 active 가 mergeForWrite/mergeFromServer 해도 삭제가 이긴다 */
  const onPhone = ps.mergeForWrite([active], [deleted], { nowMs: NOW_MS });
  same(ps.isDeletedReminder(onPhone[0]), true, "mergeForWrite 에서도 삭제 이김");
  const fromServer = ps.mergeFromServer([active], [deleted], { nowMs: NOW_MS });
  same(ps.isDeletedReminder(fromServer[0]), true, "원격 톰스톤 → 로컬 삭제");
  const tw = ps.tombstoneReminder(active, "2026-12-26T10:00:00.000Z");
  same(tw.status, "dismissed");
  same(tw.deletedAt, "2026-12-26T10:00:00.000Z");
  same(tw.dismissedAt, "2026-12-26T10:00:00.000Z");
});

test("C-06 보존 기간: 오래된 톰스톤·dismissed 는 30일 뒤 정리, 최근 것·대기 알림은 유지", () => {
  same(ps.REMINDER_RETENTION_DAYS, 30, "기본 보존 30일");
  const oldDeleted = rem({ id: "oldDel", status: "dismissed", deletedAt: new Date(NOW_MS - 31 * DAY).toISOString() });
  const newDeleted = rem({ id: "newDel", status: "dismissed", deletedAt: new Date(NOW_MS - 5 * DAY).toISOString() });
  const oldDismissed = rem({ id: "oldDis", status: "dismissed", remindAt: "2026-11-01T09:00" });
  const newDismissed = rem({ id: "newDis", status: "dismissed", remindAt: "2026-12-26T09:00", dismissedAt: new Date(NOW_MS - 1 * DAY).toISOString() });
  const oldPending = rem({ id: "oldPending", status: "pending", remindAt: "2026-11-01T09:00" });
  const ids = ps.pruneReminderItems([oldDeleted, newDeleted, oldDismissed, newDismissed, oldPending], NOW_MS).map((i) => i.id).sort();
  same(ids, ["newDel", "newDis", "oldPending"], "오래된 톰스톤·dismissed 만 정리");
  const mergedIds = ps.mergeFromServer(
    [oldDeleted, newDeleted, oldPending],
    [oldDeleted, newDeleted],
    { nowMs: NOW_MS },
  ).map((i) => i.id).sort();
  same(mergedIds, ["newDel", "oldPending"], "merge 후에도 정리");
});

test("C-06 하위 호환: deletedAt/dismissedAt 없는 구 데이터가 그대로 읽히고 값이 변하지 않는다", () => {
  const legacyItems = [
    { id: "a", targetResource: "projects", targetId: "p1", targetTitle: "구 알림", remindAt: "2026-12-28T09:00", status: "pending", pushedAt: null, createdAt: "2026-12-20T00:00:00.000Z" },
  ];
  const body = ps.serializeReminderState({ items: legacyItems, meta: {} });
  const parsed = ps.parseReminderState(body);
  same(parsed.items[0], legacyItems[0], "구 항목 왕복 동일");
  const merged = ps.mergeFromServer(legacyItems, legacyItems, { nowMs: NOW_MS });
  same(merged[0], legacyItems[0], "구 항목은 새 필드를 붙이지 않음");
  ok(!("deletedAt" in merged[0]) && !("dismissedAt" in merged[0]), "새 필드 없음 그대로");
  const legacyArray = `\`\`\`json\n[{"id":"x","remindAt":"2026-12-28T09:00","status":"pending"}]\n\`\`\``;
  same(ps.parseReminderState(legacyArray).items[0].id, "x", "예전 배열 형식 유지");
});

test("C-06 직렬화: 톰스톤은 사람용 요약에서 빠지고 JSON 에는 남는다", () => {
  const items = [
    rem({ id: "keep", targetTitle: "살아 있는 알림" }),
    rem({ id: "gone", targetTitle: "지운 알림", status: "dismissed", deletedAt: "2026-12-26T10:00:00.000Z" }),
  ];
  const text = ps.serializeReminderState({ items, meta: {} });
  const summary = text.split("```json")[0];
  ok(summary.includes("살아 있는 알림"), "활성 요약 포함");
  ok(!summary.includes("지운 알림"), "톰스톤 요약 제외");
  same(ps.parseReminderState(text).items.map((i) => i.id).sort(), ["gone", "keep"], "JSON 에는 톰스톤 유지(다른 기기 삭제 전파)");
});

test("C-06 소스: reminders 가 삭제를 톰스톤으로 남기고, 알림함은 톰스톤을 숨긴다", () => {
  const reminders = read("src/state/reminders.tsx");
  const drawer = read("src/components/NotificationDrawer.tsx");
  ok(reminders.includes("tombstoneReminder(item, nowIso)"), "removeReminder 톰스톤");
  ok(reminders.includes("item.status === \"dismissed\" && !isDeletedReminder(item) ? tombstoneReminder"), "clearDismissed 톰스톤");
  ok(reminders.includes("dismissedAt: nowIso") || reminders.includes("dismissedAt: new Date().toISOString()"), "dismissedAt 기록");
  ok(drawer.includes("r.status === \"triggered\" && !r.deletedAt") && drawer.includes("r.status === \"dismissed\" && !r.deletedAt"), "알림함 톰스톤 숨김");
  ok(read("src/lib/reminders.ts").includes("tombstoneReminder"), "reminders 재수출");
});

/* ───────────────────────── C-08 임시 id 후속 호출 ───────────────────────── */
const sg = B("store-guards");
const store = read("src/state/store.tsx");

test("C-08 순수 가드: isTempId · stablePatchKey(키 순서 무관)", () => {
  same(sg.isTempId("new-abc123"), true);
  same(sg.isTempId("12345678-1234-1234-1234-123456789abc"), false);
  same(sg.isTempId("0123456789abcdef0123456789abcdef"), false);
  same(sg.stablePatchKey({ a: 1, b: "x" }), sg.stablePatchKey({ b: "x", a: 1 }), "키 순서 무관");
  ok(sg.stablePatchKey({ a: 1 }) !== sg.stablePatchKey({ a: 2 }), "값이 다르면 다른 키");
  same(sg.stablePatchKey({ a: 1, b: undefined }), sg.stablePatchKey({ a: 1 }), "undefined 키 무시");
});

test("C-08 소스: create 중복 가드(요청 키) · tempIdMapRef · onTempIdResolved", () => {
  ok(store.includes("const pendingCreateRef = useRef<Map<string, Promise<AnyItem | null>>>(new Map())"), "진행 중 create 맵");
  ok(store.includes("const key = `${resource}:${stablePatchKey(patch)}`"), "요청 키(resource+patch)");
  ok(store.includes("const pending = pendingCreateRef.current.get(key);\n      if (pending) return pending;"), "같은 생성 진행 중이면 같은 약속 반환");
  ok(store.includes("const tempIdMapRef = useRef<Map<string, string>>(new Map())"), "임시 id → 실제 id 매핑");
  ok(store.includes("const resolveTempId = useCallback((tempId: string, realId: string, resource: Resource) => {"), "매핑 이벤트");
  ok(store.includes("onTempIdResolved") && store.includes("tempIdListenersRef"), "구독 API");
  ok(store.includes("resolveTempId(entry.tempId, result.data.id, entry.resource)"), "flushQueue 가 실제 id 수신 시 알림");
});

test("C-08 소스: 임시 id 후속 호출 — saveBody 큐 · updateCore 큐 · flushQueue 실제 id 이어받기", () => {
  ok(store.includes('enqueue({ kind: "body", resource, id: targetId, patch: {}, body: { text, doc: asDoc }, at: Date.now() })'), "saveBody 임시 id → body 큐(400 방어)");
  ok(store.includes("if (isTempId(targetId)) {\n        const tempKey"), "saveBody PUT 전 임시 id 차단");
  ok(store.includes('if (entry.kind === "body") {'), "flushQueue body 처리");
  ok(store.includes('const targetId = resolvedIds.get(entry.id) ?? tempIdMapRef.current.get(entry.id) ?? entry.id;'), "임시 id → 실제 id 치환");
  ok(store.includes("if (isTempId(targetId)) {\n            rest.push(entry);\n            continue;\n          }"), "생성 미완 임시 id 는 400 대신 재대기");
  ok(store.includes("if (!navigator.onLine || pendingTemp)") && store.includes("enqueue({ kind: \"update\", resource, id: resolvedId, patch, at: Date.now() })"), "updateCore 임시 id → update 큐");
  ok(store.includes("if (isTempId(id)) {\n          enqueue({ kind: \"update\", resource, id, patch, at: Date.now() });"), "렌더 전 임시 id 후속 변경도 큐");
  const reminders = read("src/state/reminders.tsx");
  ok(reminders.includes("onTempIdResolved(({ tempId, realId }) =>") && reminders.includes("item.targetId === tempId ? { ...item, targetId: realId } : item"), "알림 targetId 실제 id 이어받기");
});

/* ───────────────────────── C-09 루틴 중복 ───────────────────────── */
test("C-09 setRoutineCount: dataRef.current + (날짜, 루틴) 직렬화 + 진행 중 체크 id 기억", () => {
  const start = store.indexOf("const setRoutineCount = useCallback");
  const end = store.indexOf("const findItem = useCallback", start);
  const fn = store.slice(start, end);
  const fnCode = fn.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
  ok(fnCode.includes("dataRef.current.routines.find"), "렌더 스냅샷이 아닌 dataRef 사용");
  ok(!/\bdata\.routines\b/.test(fnCode), "data.routines 직접 참조 없음");
  ok(fn.includes("const key = `${date}:${template.id}`"), "(날짜, 루틴) 키");
  ok(fn.includes("inFlightRoutineRef.current.get(key)") && fn.includes("inFlightRoutineRef.current.set(key, run)"), "진행 중 체인 직렬화");
  ok(fn.includes("routineCheckIdsRef.current.set(key, created.id)") && fn.includes("const checkId = check?.id ?? knownCheckId!"), "두 번째 탭이 앞서 만든 체크 행을 갱신");
  ok(fn.includes("if (check || knownCheckId)"), "중복 생성 가드");
  ok(store.includes("[create, update],\n  );") && !store.includes("[create, data.routines, update]"), "의존성에서 data.routines 제거");
});

/* ───────────────────────── C-10 롤백·충돌 ───────────────────────── */
test("C-10 rollbackFailedPatch: 내 키가 아직 내 낙관적 값일 때만 되돌리고 다른 키는 보존", () => {
  const prev = { status: "미완료" };
  const mine = { status: "완료" };
  /* 내 값 그대로 → 되돌림 */
  const rolled = sg.rollbackFailedPatch({ id: "t1", status: "완료", title: "제목" }, prev, mine);
  same(rolled.status, "미완료", "실패한 키 되돌림");
  same(rolled.title, "제목", "다른 키 보존");
  /* 그 사이 다른 성공이 같은 키를 바꿨다 → 덮어쓰지 않음 */
  const kept = sg.rollbackFailedPatch({ id: "t1", status: "진행 중" }, prev, mine);
  same(kept.status, "진행 중", "동시 성공한 변경 보존");
  /* 여러 키 중 하나만 내 값 → 그 키만 되돌림 */
  const partial = sg.rollbackFailedPatch(
    { id: "t1", title: "내 새 제목", status: "진행 중" },
    { title: "옛 제목", status: "미완료" },
    { title: "내 새 제목", status: "완료" },
  );
  same(partial.title, "옛 제목", "내 값인 키만 되돌림");
  same(partial.status, "진행 중", "남의 변경은 유지");
  /* 배열 키 비교 */
  const arr = sg.rollbackFailedPatch({ id: "t2", tags: ["a", "b"] }, { tags: ["a"] }, { tags: ["a", "b"] });
  same(arr.tags, ["a"], "배열 키도 되돌림");
  /* 되돌릴 게 없으면 같은 객체 */
  const base = { id: "t3", title: "다른 값" };
  same(sg.rollbackFailedPatch(base, { title: "옛" }, { title: "내 값" }), base, "변경 없으면 동일 참조");
});

test("C-10 소스: 통째 덮어쓰기 제거 · 키 단위 롤백 · resolveConflict 실패 시 서버 값 복원", () => {
  ok(store.includes("rollbackFailedPatch(item, prevPatch, nextPatch)"), "updateCore 실패 롤백 키 단위");
  ok(!store.includes("replaceIn(current[resource] as AnyItem[], previous)"), "예전 통째 덮어쓰기 제거");
  const rcStart = store.indexOf("const resolveConflict = useCallback");
  const rcEnd = store.indexOf("const remove = useCallback", rcStart);
  const rc = store.slice(rcStart, rcEnd);
  ok(rc.includes("const conflicted = error instanceof RequestError && error.code === \"conflict\";"), "재충돌 판별");
  ok(rc.includes("const latest = normalize(latestRaw ?? open.current);"), "최신 서버 값(없으면 open.current) 복원");
  ok(rc.includes("[open.resource]: replaceIn(current[open.resource] as AnyItem[], latest)"), "화면을 서버 값으로 되돌림");
  ok(rc.includes("setConflict({") && rc.includes("serverUpdatedAt: String(error.payload[\"serverUpdatedAt\"]"), "재충돌이면 충돌 창 복원");
  ok(rc.includes("reportError("), "오류 안내 유지");
});

console.log(`\nA138 fix tests: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
