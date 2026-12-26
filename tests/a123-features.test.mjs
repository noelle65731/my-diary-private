/**
 * A123: 초안 임시저장 · 키보드(visualViewport) 보정 · 오프라인 배지 · 가로 스와이프 ·
 *       자연어 빠른 입력 파서(parseQuickNaturalInput) 단위 테스트
 *
 * 실행:
 *   npx tsc src/lib/quick-natural.ts src/lib/draft-autosave.ts src/lib/use-horizontal-swipe.ts \
 *     src/lib/use-visual-viewport.ts src/lib/use-online.ts src/lib/use-today.ts src/lib/tab-rules.ts \
 *     src/lib/scroll-today.ts src/lib/backup.ts src/lib/date.ts src/lib/reminders.ts src/lib/quick-create.ts \
 *     src/lib/notion-map.ts src/lib/richtext.ts src/lib/types.ts src/lib/push-schedule.ts src/lib/haptics.ts \
 *     --outDir .test-build --rootDir src --target es2022 --module commonjs --moduleResolution node --skipLibCheck --esModuleInterop
 *   node tests/a123-features.test.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const B = (name) => require(path.resolve(".test-build/lib", `${name}.js`));

const natural = B("quick-natural");
const drafts = B("draft-autosave");
const swipe = B("use-horizontal-swipe");
const vv = B("use-visual-viewport");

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

const BASE = "2026-12-25"; // 금요일
const parse = (text, opts) => natural.parseQuickNaturalInput(text, BASE, opts);
const NOW = new Date(2026, 11, 25, 10, 0, 0); // 10:00

/* ───────────────────────── 자연어 파서 ───────────────────────── */
test("상대 날짜: 오늘·내일·낼·모레·글피·어제", () => {
  assert.equal(parse("오늘 장보기").date, "2026-12-25");
  assert.equal(parse("내일 약속").date, "2026-12-26");
  assert.equal(parse("낼 약속").date, "2026-12-26");
  assert.equal(parse("모레 치과").date, "2026-12-27");
  assert.equal(parse("글피 여행").date, "2026-12-28");
  assert.equal(parse("어제 회고").date, "2026-12-24");
});

test("상대 날짜: N일 뒤/후/전, 이틀·사흘 뒤, N주 뒤", () => {
  assert.equal(parse("3일 뒤 검진").date, "2026-12-28");
  assert.equal(parse("5일 후 제출").due, "2026-12-30", "제출 키워드가 있으면 마감으로");
  assert.equal(parse("5일 후 약속").date, "2026-12-30");
  assert.equal(parse("2일 전 영수증").date, "2026-12-23");
  assert.equal(parse("이틀 뒤 예약").date, "2026-12-27");
  assert.equal(parse("사흘 뒤 예약").date, "2026-12-28");
  assert.equal(parse("2주 뒤 발표").date, "2027-01-08");
});

test("다음 달·담달·이번 달 말일·다음 달 말일", () => {
  assert.equal(parse("담달 회의").date, "2027-01-25");
  assert.equal(parse("다음달 3일 회의").date, "2027-01-03");
  assert.equal(parse("이번 달 말일 정산").date, "2026-12-31");
  assert.equal(parse("월말 정산").date, "2026-12-31");
  assert.equal(parse("월말 마감").due, "2026-12-31");
  assert.equal(parse("다음 달 말일 정산").date, "2027-01-31");
});

test("요일: 단독 요일은 다가오는 요일, 이번 주·다음 주·담주·다다음주·주말", () => {
  assert.equal(parse("월요일 회의").date, "2026-12-28");
  assert.equal(parse("금요일 회의").date, "2026-12-25", "오늘이 금요일이면 오늘");
  assert.equal(parse("이번 주 월요일 회의").date, "2026-12-21");
  assert.equal(parse("다음 주 월요일 회의").date, "2026-12-28");
  assert.equal(parse("담주 수요일 회의").date, "2026-12-30");
  assert.equal(parse("다다음주 화요일 회의").date, "2027-01-05");
  assert.equal(parse("주말 나들이").date, "2026-12-26");
  assert.equal(parse("다음 주 주말 나들이").date, "2027-01-02");
});

test("절대 날짜: 2026-12-28 · 2026.12.28 · 2026/12/28 · 12/28 · 12.28 · 12월 28일 · 28일", () => {
  assert.equal(parse("2026-12-28 보고서").date, "2026-12-28");
  assert.equal(parse("2026.12.28 보고서").date, "2026-12-28");
  assert.equal(parse("2026/12/28 보고서").date, "2026-12-28");
  assert.equal(parse("12/28 보고서").date, "2026-12-28");
  assert.equal(parse("12.28 보고서").date, "2026-12-28");
  assert.equal(parse("12월 28일 보고서").date, "2026-12-28");
  assert.equal(parse("28일 보고서").date, "2026-12-28");
  assert.equal(parse("3일 병원").date, "2027-01-03", "이번 달에서 지난 날은 다음 달로");
  assert.equal(parse("2027년 1월 5일 회의").date, "2027-01-05");
});

test("시간: 오전/오후/아침/새벽/낮/저녁/밤 N시 N분/반, 정오, 자정, HH:MM, N시", () => {
  assert.equal(parse("내일 오후 3시 치과").time, "15:00");
  assert.equal(parse("내일 오전 9시 30분 회의").time, "09:30");
  assert.equal(parse("내일 아침 7시 조깅").time, "07:00");
  assert.equal(parse("내일 새벽 12시 알림").time, "00:00");
  assert.equal(parse("내일 낮 12시 점심").time, "12:00");
  assert.equal(parse("내일 저녁 7시 반 저녁").time, "19:30");
  assert.equal(parse("내일 밤 10시 야식").time, "22:00");
  assert.equal(parse("정오 12:00 미팅").time, "12:00");
  assert.equal(parse("자정 00:00 정리").time, "00:00");
  assert.equal(parse("15:00 회의").time, "15:00");
  assert.equal(parse("9:30 상담").time, "09:30");
  assert.equal(parse("15시 회의").time, "15:00");
  assert.equal(parse("3시 치과").time, "15:00", "오전·오후를 안 적은 1~6시는 오후로");
  assert.equal(parse("11시 회의").time, "11:00");
});

test("시간 범위: 오후 2~4시 · 2시-4시 · 14:00~15:30", () => {
  const a = parse("내일 오후 2~4시 미팅");
  assert.equal(a.time, "14:00");
  assert.equal(a.endTime, "16:00");
  assert.equal(a.kindHint, "event");
  const b = parse("내일 2시-4시 수업");
  assert.equal(b.time, "14:00");
  assert.equal(b.endTime, "16:00");
  const c = parse("14:00~15:30 회의");
  assert.equal(c.time, "14:00");
  assert.equal(c.endTime, "15:30");
});

test("1시간 뒤 — 지금 시각 + 1시간", () => {
  assert.equal(parse("1시간 뒤 약 먹기", { now: NOW }).time, "11:00");
  assert.equal(parse("2시간 후 택배", { now: new Date(2026, 11, 25, 23, 0, 0) }).time, "01:00");
});

test("마감: ~까지 · 마감 · 제출 · 마감일 → due/dueTime, 할 일 힌트", () => {
  const a = parse("12/28 20시까지 마감");
  assert.equal(a.due, "2026-12-28");
  assert.equal(a.dueTime, "20:00");
  assert.equal(a.date, undefined);
  assert.equal(a.kindHint, "task");
  const b = parse("내일 오후 5시 제출");
  assert.equal(b.due, "2026-12-26");
  assert.equal(b.dueTime, "17:00");
  assert.equal(b.kindHint, "task");
  const c = parse("12월 30일 마감일");
  assert.equal(c.due, "2026-12-30");
  assert.equal(c.dueTime, undefined);
});

test("반복 힌트: 매일·평일·주말마다·매주 월수금·매주 월요일·매월 5일·격주", () => {
  assert.equal(parse("매일 물 마시기").repeat.freq, "daily");
  assert.deepEqual(parse("평일 조깅").repeat.weekdays, [1, 2, 3, 4, 5]);
  assert.deepEqual(parse("주말마다 등산").repeat.weekdays, [0, 6]);
  assert.deepEqual(parse("매주 월수금 헬스").repeat.weekdays, [1, 3, 5]);
  assert.equal(parse("매주 월수금 헬스").repeat.freq, "weekly");
  assert.deepEqual(parse("매주 월요일 회의").repeat.weekdays, [1]);
  const monthly = parse("매월 5일 카드값");
  assert.equal(monthly.repeat.freq, "monthly");
  assert.equal(monthly.repeat.dayOfMonth, 5);
  assert.equal(monthly.date, "2027-01-05");
  const bi = parse("격주 월요일 정기모임");
  assert.equal(bi.repeat.freq, "biweekly");
  assert.deepEqual(bi.repeat.weekdays, [1]);
});

test("우선순위: 긴급·중요·꼭·이번 주 꼭", () => {
  assert.equal(parse("긴급 서류 처리").urgent, true);
  assert.equal(parse("급함! 택배").urgent, true);
  assert.equal(parse("중요 보고서").important, true);
  assert.equal(parse("꼭 챙기기").important, true);
  const both = parse("이번 주 꼭 처리");
  assert.equal(both.urgent, true);
  assert.equal(both.important, true);
});

test("알림: N분 전 알림 · N시간 전 알림 · 하루 전 알림", () => {
  assert.deepEqual(parse("12/28 20시 마감 30분 전 알림").reminder, { kind: "before", minutesBefore: 30, label: "알림 30분 전" });
  assert.equal(parse("회의 2시간 전 알림").reminder.minutesBefore, 120);
  assert.deepEqual(parse("생일 하루 전 알림").reminder, { kind: "day", offsetDays: -1, time: "09:00", label: "알림 하루 전" });
  assert.equal(parse("3일 전 알림").reminder.offsetDays, -3);
});

test("분류: 업무·개인·공부·체험단 + 옵션 커스텀 분류", () => {
  assert.equal(parse("업무 보고서 제출").category, "업무");
  assert.equal(parse("개인 장보기").category, "개인");
  assert.equal(parse("체험단 원고 쓰기").category, "체험단");
  assert.equal(parse("반려견 산책", { categories: ["업무", "개인", "반려견"] }).category, "반려견");
  assert.equal(parse("아무 키워드 없음").category, undefined);
});

test("종류 힌트: 일정 키워드·시간 vs 할 일 키워드·마감", () => {
  assert.equal(parse("미팅 준비").kindHint, "event");
  assert.equal(parse("내일 3시 예배").kindHint, "event");
  assert.equal(parse("다음 주 화요일 방문").kindHint, "event");
  assert.equal(parse("지원서 쓰기").kindHint, "task");
  assert.equal(parse("물 사기").kindHint, "task");
  assert.equal(parse("14:00~15:30 수업").kindHint, "event");
});

test("오탐 방지: 3층 카페 · 2026년 계획 · 100번 보기", () => {
  const a = parse("3층 카페");
  assert.equal(a.date, undefined);
  assert.equal(a.time, undefined);
  assert.equal(a.hints.length, 0);
  const b = parse("2026년 계획");
  assert.equal(b.date, undefined);
  assert.equal(b.time, undefined);
  const c = parse("100번 보기");
  assert.equal(c.date, undefined);
  assert.equal(c.time, undefined);
  assert.equal(c.reminder, undefined);
  const d = parse("물 2잔 마시기");
  assert.equal(d.date, undefined);
  assert.equal(d.time, undefined);
});

test("미리보기 힌트: 라벨 순서 — 날짜 · 시간 · 마감 · 반복 · 우선순위 · 알림 · 분류 · 종류", () => {
  const r = parse("내일 오후 3시 업무 미팅 30분 전 알림");
  const kinds = r.hints.map((h) => h.kind);
  assert.deepEqual(kinds, ["date", "time", "reminder", "category", "kind"]);
  assert.equal(r.hints[0].label, "날짜 12/26 토");
  assert.equal(r.hints[1].label, "시간 15:00");
  assert.equal(r.hints[2].label, "알림 30분 전");
  assert.equal(r.hints[3].label, "분류 업무");
  assert.equal(r.hints[4].label, "일정으로");
  const due = parse("12/28 20시까지 마감");
  assert.equal(due.hints[0].kind, "due");
  assert.equal(due.hints[0].label, "마감 12/28 월 20:00");
});

test("빈 문자열·공백·숫자만 있는 제목은 힌트 없음", () => {
  assert.equal(parse("").hints.length, 0);
  assert.equal(parse("   ").hints.length, 0);
  assert.equal(parse("12345").hints.length, 0);
});

/* ───────────────────────── 초안 임시저장 ───────────────────────── */
function withFakeStorage(fn) {
  const store = new Map();
  const prev = globalThis.window;
  globalThis.window = {
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
  };
  try {
    fn(store);
  } finally {
    if (prev === undefined) delete globalThis.window;
    else globalThis.window = prev;
  }
}

test("초안 키: 수정은 id, 새 글은 날짜·종류로 같은 자리를 찾는다", () => {
  assert.equal(drafts.draftStorageKey("binder", { id: "bd1" }), "my-diary:draft:v1:binder:edit:bd1");
  assert.equal(drafts.draftStorageKey("archive", { date: "2026-12-25", kind: "메모" }), "my-diary:draft:v1:archive:new:2026-12-25:메모");
  assert.equal(drafts.draftStorageKey("binder", { date: null, kind: "일기" }), "my-diary:draft:v1:binder:new::일기");
});

test("초안 쓰기·읽기·지우기 (localStorage 목)", () => {
  withFakeStorage((store) => {
    const key = drafts.draftStorageKey("binder", { date: "2026-12-25", kind: "일기" });
    assert.equal(drafts.readDraft(key), null);
    assert.equal(drafts.writeDraft(key, { title: "초안 제목", body: "쓰다 만 글" }, 1700000000000), true);
    const got = drafts.readDraft(key);
    assert.equal(got.savedAt, 1700000000000);
    assert.equal(got.data.title, "초안 제목");
    assert.equal(got.data.body, "쓰다 만 글");
    drafts.clearDraft(key);
    assert.equal(drafts.readDraft(key), null);
    assert.equal(store.size, 0);
  });
});

test("isDraftNewer: 저장본 updatedAt 보다 초안이 최신일 때만 복구 대상", () => {
  assert.equal(drafts.isDraftNewer(Date.parse("2026-12-25T10:00:00.000Z"), "2026-12-25T09:00:00.000Z"), true);
  assert.equal(drafts.isDraftNewer(Date.parse("2026-12-25T08:00:00.000Z"), "2026-12-25T09:00:00.000Z"), false);
  assert.equal(drafts.isDraftNewer(Date.parse("2026-12-25T08:00:00.000Z"), null), true, "새 글엔 저장본이 없으니 초안이 있으면 복구 대상");
  assert.equal(drafts.isDraftNewer(1, "not-a-date"), true);
});

test("draftDiffers: 값이 같으면 false, 다르면 true", () => {
  assert.equal(drafts.draftDiffers({ a: 1, b: [1, 2] }, { a: 1, b: [1, 2] }), false);
  assert.equal(drafts.draftDiffers({ a: 1 }, { a: 2 }), true);
});

test("isDocLike: 깨진 초안 문서는 걸러 낸다", () => {
  assert.equal(drafts.isDocLike({ stamp: { weather: null, mood: null }, blocks: [{ id: "b1", type: "paragraph", spans: [{ text: "x" }] }] }), true);
  assert.equal(drafts.isDocLike({ type: "doc", content: [] }), false);
  assert.equal(drafts.isDocLike(null), false);
  assert.equal(drafts.isDocLike({ blocks: [{ type: "paragraph" }] }), false);
});

test("소스: 4개 편집·상세 화면에 초안 복구 배너(이어 쓰기/버리기) 연결", () => {
  for (const rel of [
    "src/components/editors/BinderEditor.tsx",
    "src/components/editors/ArchiveEditor.tsx",
    "src/components/detail/BinderDetail.tsx",
    "src/components/detail/ArchiveDetail.tsx",
  ]) {
    const src = read(rel);
    assert.match(src, /useDraftAutosave\(/, `${rel}: 초안 훅`);
    assert.match(src, /DraftRecoveryBanner/, `${rel}: 복구 배너`);
    assert.match(src, /draftBackup\.clear\(\)/, `${rel}: 저장 후 초안 정리`);
  }
  const banner = read("src/components/common/DraftRecoveryBanner.tsx");
  assert.match(banner, /작성하던 글이 있어요/);
  assert.match(banner, /이어 쓰기/);
  assert.match(banner, /버리기/);
  assert.match(banner, /data-draft-resume="true"/);
  assert.match(banner, /data-draft-discard="true"/);
});

/* ───────────────────────── 가로 스와이프 ───────────────────────── */
test("스와이프 판정: 60px 이상 · 수직 대비 1.5배 이상만", () => {
  assert.equal(swipe.decideHorizontalSwipe({ dx: -80, dy: 5 }), -1);
  assert.equal(swipe.decideHorizontalSwipe({ dx: 80, dy: 5 }), 1);
  assert.equal(swipe.decideHorizontalSwipe({ dx: -59, dy: 0 }), 0);
  assert.equal(swipe.decideHorizontalSwipe({ dx: -80, dy: 60 }), 0, "수직 이동이 크면 스크롤");
  assert.equal(swipe.decideHorizontalSwipe({ dx: 100, dy: 40, durationMs: 2000 }), 0, "너무 느린 끌기는 무시");
  assert.equal(swipe.decideHorizontalSwipe({ dx: -70, dy: 0 }, { threshold: 50 }), -1);
});

test("스와이프 차단 대상: 입력창·contenteditable·draggable, 가로 스크롤 영역", () => {
  assert.equal(swipe.isSwipeBlockedTarget({ tagName: "INPUT" }), true);
  assert.equal(swipe.isSwipeBlockedTarget({ tagName: "textarea" }), true);
  assert.equal(swipe.isSwipeBlockedTarget({ tagName: "DIV", isContentEditable: true }), true);
  assert.equal(swipe.isSwipeBlockedTarget({ tagName: "DIV", draggable: true }), true);
  assert.equal(swipe.isSwipeBlockedTarget({ tagName: "BUTTON" }), false);
  const scroller = { style: { overflowX: "auto" }, scrollWidth: 500, clientWidth: 300, tagName: "DIV" };
  const child = { tagName: "SPAN", parentElement: scroller };
  assert.equal(swipe.isInsideHorizontalScroller(child), true);
  const noScroll = { style: { overflowX: "auto" }, scrollWidth: 300, clientWidth: 300, tagName: "DIV" };
  assert.equal(swipe.isInsideHorizontalScroller({ tagName: "SPAN", parentElement: noScroll }), false);
});

test("소스: 캘린더·바인더·월간 뷰에 스와이프 연결 + 입력창/스크롤 예외", () => {
  const cal = read("src/components/calendar/CalendarTab.tsx");
  assert.match(cal, /useHorizontalSwipe\(\{[\s\S]*?onSwipe: \(direction\) => step\(-direction\)/);
  assert.match(cal, /enabled: view === "week" \|\| view === "three" \|\| view === "day"/);
  assert.match(cal, /\{\.\.\.swipeHandlers\}/);
  const binder = read("src/components/binder/BinderTab.tsx");
  assert.match(binder, /useHorizontalSwipe\(/);
  assert.match(binder, /shiftBinder\(-direction\)/);
  assert.match(binder, /\{\.\.\.swipeHandlers\}/);
  const month = read("src/components/calendar/MonthView.tsx");
  assert.match(month, /isSwipeBlockedTarget\(target\) \|\| isInsideHorizontalScroller\(target\)/);
});

/* ───────────────────────── 키보드 보정 ───────────────────────── */
test("keyboardInset: 시각적 뷰포트가 줄어든 만큼만 키보드 높이로 본다", () => {
  assert.equal(vv.keyboardInset(844, 520, 0), 324);
  assert.equal(vv.keyboardInset(844, 844, 0), 0);
  assert.equal(vv.keyboardInset(844, 800, 0), 0, "주소창 접힘 정도(44px)는 키보드가 아님");
  assert.equal(vv.keyboardInset(844, null, 0), 0);
  assert.equal(vv.keyboardInset(844, 520, 100), 224);
});

test("소스: Modal 이 키보드 높이만큼 bottom 을 띄운다", () => {
  const prim = read("src/components/common/primitives.tsx");
  assert.match(prim, /useVisualViewportOffset\(open\)/);
  assert.match(prim, /data-keyboard-inset=\{keyboardInset > 0 \? keyboardInset : undefined\}/);
  assert.match(prim, /style=\{keyboardInset > 0 \? \{ bottom: keyboardInset/);
  for (const rel of [
    "src/components/editors/ArchiveEditor.tsx",
    "src/components/detail/ArchiveDetail.tsx",
    "src/components/editors/BinderEditor.tsx",
    "src/components/detail/BinderDetail.tsx",
    "src/components/editors/QuickCreateModal.tsx",
  ]) {
    assert.match(read(rel), /<Modal/, `${rel}: Modal 사용(키보드 보정 공통 적용)`);
  }
});

/* ───────────────────────── 오프라인 ───────────────────────── */
test("소스: 오프라인 배지 — 연결되면 자동 저장 문구, 온라인일 땐 안 그림", () => {
  const shell = read("src/components/AppShell.tsx");
  assert.match(shell, /useOnlineStatus\(\)/);
  assert.match(shell, /data-offline-badge="true"/);
  assert.match(shell, /오프라인 — 연결되면 자동 저장/);
  assert.match(shell, /offlinePending > 0 \? ` \(\$\{offlinePending\}건 대기\)`/);
  assert.match(shell, /\{!online \? \(/);
  const hook = read("src/lib/use-online.ts");
  assert.match(hook, /addEventListener\("online", update\)/);
  assert.match(hook, /addEventListener\("offline", update\)/);
  const store = read("src/state/store.tsx");
  assert.match(store, /const onOnline = \(\) => \{[\s\S]*?void flushQueue\(\)\.then\(\(\) => refreshQuiet\(\)\);/);
});

/* ───────────────────────── 빠른 입력 힌트 UI ───────────────────────── */
/* A126 (#27908 확정): 힌트 칩 줄은 없애고 `일시` 옆 `자동 채우기` 버튼으로만 조용히 제시합니다. */
test("소스: QuickCreateModal 자동 채우기 — 칩 줄 없이 일시 옆 버튼만, 누를 때만 적용", () => {
  const src = read("src/components/editors/QuickCreateModal.tsx");
  assert.match(src, /parseQuickNaturalInput\(title, today, \{ categories \}\)/);
  assert.doesNotMatch(src, /data-quick-natural-chips="true"/, "읽은 힌트 칩 줄은 기본 숨김(제거)");
  assert.match(src, /data-quick-natural-autofill="true"/, "일시 옆 자동 채우기 버튼");
  assert.match(src, /const applyNaturalHint = \(hint: QuickNaturalHint\) => \{/);
  assert.match(src, /자동 채우기/);
  assert.match(src, /naturalHints\.forEach\(\(hint\) => applyNaturalHint\(hint\)\)/, "누르면 감지된 힌트를 한 번에 반영");
  assert.match(src, /제목에서 읽은 내용을 채웠어요/, "토스트 안내");
  assert.match(src, /onChange=\{\(e\) => setTitle\(e\.target\.value\)\}/);
});

console.log(`\nA123 tests: ${passed} passed, ${failures.length} failed`);
if (failures.length > 0) process.exit(1);
