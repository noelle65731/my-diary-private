/**
 * A135: 확장 수정 · 동기화 · 배포 — UI 계약 · 동기화 KV 등록표 · 규칙 회귀 가드(S-06)
 *
 *  - #1 MonthSidePanel·WeekPanel: 공용 buildDdayDrawer · 완료 항목(흐린 색·체크·취소선·배지 `완료`) · 구분선
 *  - #3 AppShell: 모바일 5탭 14px · 410px+ 15.5px · py-2 · 탭 간격 · 예약 폭 7.5rem 유지
 *  - #4 MonthView·WeekBoard: 좁은 칸 ›/> 화살표 · truncate/whitespace-nowrap 제거 + break-all
 *  - #5 synced-kv: SYNCED_KV_KEYS 25개 · 기기별 유지 목록 · 미등록 `my-diary:*` 키 회귀 가드
 *  - W-05 pastel 중복 블록 제거 · blue=vivid 배경/잉크 · W-06/W-07 하드코딩 hex·2.5px 0건
 *  - W-08 고정 text-[Npx] 0건(MiniWindow 예외) · W-09 window.confirm/prompt 0건 + 인라인 링크 팝오버
 *  - U-04~U-06 죽은 훅·파일 정리
 *
 * 실행: node tests/a135-ui.test.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const exists = (rel) => fs.existsSync(path.join(root, rel));
const B = (name) => require(path.resolve(".test-build/lib", `${name}.js`));
const kv = B("synced-kv");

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

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules" || entry.name === ".next" || entry.name === ".test-build") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(full);
  }
  return out;
}
const srcFiles = walk(path.join(root, "src")).filter((f) => /\.(ts|tsx)$/.test(f));
const relRead = (file) => path.relative(root, file);
/** 주석(// · /* *)을 뺀 코드 — 규칙 가드 스캔은 주석의 설명 문구를 제외합니다. */
const stripComments = (s) => s.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");

/* ───────────────────────── #1 서랍 공용화 · 완료 항목 ───────────────────────── */
const sidePanel = read("src/components/calendar/MonthSidePanel.tsx");
const weekPanel = read("src/components/calendar/WeekPanel.tsx");
const drawerLib = read("src/lib/dday-drawer.ts");

test("#1 MonthSidePanel(A136 B·C): buildDdayDrawer 공용 · 알약 탭 진행|완료 · 완료는 회색 D+N 배지 + 체크·취소선 · 취소는 `취소` 회색", () => {
  ok(sidePanel.includes("buildDdayDrawer(tasks, events"), "공용 헬퍼 사용");
  ok(!sidePanel.includes("if (task.status === \"완료\" || task.status === \"취소\") continue;"), "완료 제외 제거");
  ok(sidePanel.includes("drawerDoneBadge(item)") && sidePanel.includes("DDAY_BADGE_CLASS[badge.tone]"), "완료·취소 배지 = 공통 헬퍼(회색)");
  ok(sidePanel.includes('data-dday-state={isCanceled ? "canceled" : "completed"}'), "행 상태(completed/canceled)");
  ok(sidePanel.includes("const [tab, setTab] = useState<MonthDrawerTab>(\"progress\");") && sidePanel.includes("tabButton(\"progress\", \"진행\", progressCount)"), "알약 탭 · 기본 진행");
  ok(sidePanel.includes("const DDAY_DONE_PREVIEW = 4;") && sidePanel.includes("doneItems.slice(0, DDAY_DONE_PREVIEW)"), "완료는 최근 4건");
  ok(sidePanel.includes("data-month-view-all-projects=\"true\"") && sidePanel.includes("전체는 프로젝트 탭에서 보기 ›"), "프로젝트 탭 링크");
  ok(sidePanel.includes("<CheckIcon size={9} />"), "완료 체크 표시");
  ok(sidePanel.includes("text-ink-400 line-through"), "완료·취소 제목 취소선");
  ok(!/text-\[\d+(?:\.\d+)?px\]/.test(sidePanel), "MonthSidePanel 고정 text-[Npx] 없음");
});

test("#1 WeekPanel(A136 B·C): 알약 탭 이번 주 꼭|밀림|완료 · 완료 최근 4건 · 구분선·안내 문구 제거", () => {
  ok(weekPanel.includes("buildDdayDrawer(tasks, events, { from: weekStart, to: weekEnd }, today)"), "주간 범위 공용 헬퍼");
  ok(weekPanel.includes("const doneThisWeek = weekDrawer.completed;"), "완료 목록 = completed(완료·취소)");
  ok(weekPanel.includes("const DONE_PREVIEW_LIMIT = 4;") && weekPanel.includes("const shownDoneThisWeek = doneThisWeek.slice(0, DONE_PREVIEW_LIMIT);"), "완료는 최근 4건");
  ok(!weekPanel.includes('data-week-done-divider="true"'), "완료 구분선 제거");
  ok(!weekPanel.includes("‘긴급·중요’ 할 일과 이번 주 마감이 모여요."), "안내 문구 제거");
  ok(weekPanel.includes("data-week-overdue-tab=") && weekPanel.includes("data-week-done-tab=") && weekPanel.includes("label: \"밀림\"") && weekPanel.includes("label: \"이번 주 꼭\"") && weekPanel.includes("label: \"완료\""), "3탭 라벨");
  ok(weekPanel.includes("data-week-favorite-done={task.id}") && weekPanel.includes("drawerDoneBadge(entry)"), "완료 행 + 공통 배지");
  ok(weekPanel.includes("data-week-view-all-projects=\"true\"") && weekPanel.includes("전체는 프로젝트 탭에서 보기 ›"), "프로젝트 탭 링크");
  ok(weekPanel.includes('aria-label="완료 해제"') && weekPanel.includes("<CheckIcon size={9} />"), "체크 표시");
  ok(drawerLib.includes('const canceled = task.status === "취소";') && drawerLib.includes('if (done || canceled) {'), "A136: 취소·완료 기준");
});

/* ───────────────────────── #3 모바일 하단 5탭 확대 ───────────────────────── */
const shell = read("src/components/AppShell.tsx");
test("#3 AppShell 하단 5탭(A138 안 B): clamp 글자 · px 11/4 · py 6px 터치 높이 · 가변폭 스크롤러 · md 예약 폭 유지", () => {
  ok(
    shell.includes(
      "nav-pill tap-highlight-none flex-none whitespace-nowrap py-[6px] text-[clamp(10.5px,calc((100cqw_-_68px)/16.7),14.5px)] sm:px-3 sm:text-[calc(15px*var(--fs))] md:px-3 md:py-2",
    ),
    "탭 클래스",
  );
  ok(shell.includes('active ? "px-[11px] nav-pill-active" : "px-[4px]"'), "A138 안 B: 선택 px 11px · 비선택 px 4px");
  ok(shell.includes("gap-0.5 overflow-x-auto pr-0 sm:gap-1 md:flex-none md:gap-0.5 md:overflow-visible md:pr-0"), "탭 간격 gap-0.5 · 스크롤러 pr-0");
  ok(shell.includes("px-2 pr-2 sm:gap-1.5 md:h-[3.4rem] md:px-6 md:pr-[15.2rem] lg:px-8"), "모바일은 남은 폭 전부 · md 예약 폭 유지");
  ok(shell.includes("[container-type:inline-size] md:flex-none md:[container-type:normal]"), "탭 스크롤러 폭을 100cqw로 참조");
  ok(shell.includes("relative flex flex-none items-center gap-1 max-[389px]:gap-0.5 md:absolute md:right-6 md:top-1/2 md:-translate-y-1/2 md:gap-1.5"), "오른쪽 클러스터: 모바일 flex · md 절대");
  ok(shell.includes("inline-flex h-8 w-8 items-center justify-center gap-1.5 rounded-full border text-[calc(14px*var(--fs))]"), "타이머 버튼 30px 유지");
});

/* ───────────────────────── #4 좁은 칸 break-all · 화살표/말줄임 제거 ───────────────────────── */
const monthView = read("src/components/calendar/MonthView.tsx");
const weekBoard = read("src/components/calendar/WeekBoard.tsx");
test("#4 MonthView: 좁은 칸 › 제거 · truncate/whitespace-nowrap 제거 · break-all 채우기", () => {
  ok(!monthView.includes("›"), "월간 화살표 › 0건");
  ok(!monthView.includes('opacity-70">›</span>'), "기간 막대 잘림 화살표 제거");
  ok(monthView.includes('cn("min-w-0 text-ink-900", CELL_TITLE_CLIP, narrow && "flex-1 basis-[calc(100%-0.9rem)]")'), "A137: 일정 칩 제목 2줄 고정 clip(block max-h-[2.4em] leading-[1.2] overflow-hidden break-all) + 좁은 칸은 한 줄 폭");
  ok(monthView.includes('cn("min-w-0 px-0.5", CELL_TITLE_CLIP)'), "A137: 할 일 제목 2줄 고정 clip · break-all");
  ok(monthView.includes('narrow && "flex-wrap"'), "좁은 칸에서 배지·종을 아래 줄로");
  ok(monthView.includes("block w-full break-all px-0.5 text-left"), "할 일 N개 break-all");
  ok(!monthView.includes("truncate whitespace-nowrap"), "truncate+nowrap 조합 제거");
  ok(!monthView.includes("md:line-clamp-1"), "데스크톱 1줄 말줄임 제거");
  ok(monthView.includes('narrow && "min-w-[calc(100%-0.95rem)]"'), "할 일 줄 좁은 칸 제목 폭 확보");
});

test("#4 WeekBoard: 좁은 칸 > 화살표·리마인더 겹침 제거 · break-all · pr-5→pr-1 (A136 #2: 프로젝트 칸 말줄임 제거)", () => {
  const start = weekBoard.indexOf('data-week-task={task.id}');
  const cell = weekBoard.slice(start, weekBoard.indexOf("data-week-section=\"routines\""));
  ok(!cell.includes("상세 열기"), "좁은 칸 `상세 열기` > 화살표 제거");
  ok(cell.includes("break-all text-[calc(14px*var(--fs))] leading-[1.2]"), "할 일 제목 break-all");
  ok(!cell.includes("line-clamp-2 break-all text-[calc(14px*var(--fs))] leading-[1.2]"), "A136(#2): 할 일 제목 line-clamp 말줄임 제거");
  ok(cell.includes("mt-0.5 block max-h-[1.25em] overflow-hidden break-all text-[calc(13px*var(--fs))] leading-tight text-ink-400"), "A137: 메모 한 줄 clip · break-all");
  ok(cell.includes("{narrow ? null : <ReminderBell"), "리마인더 벨을 좁은 칸 제목 옆에서 뺌");
  ok(/\{narrow \? \(\s*<span className="mt-0\.5 flex flex-wrap items-center gap-1">\s*<ReminderBell/.test(cell), "좁은 칸 메타 줄에 리마인더 벨");
  ok(weekBoard.includes('narrow ? "px-[3px] pr-1" : "px-1 pr-6"'), "좁은 칸 오른쪽 여백 축소");
  ok(!weekBoard.includes("›"), "주간 › 화살표 0건");
  ok(weekBoard.includes('"min-w-0 flex-1 max-h-[2.6em] overflow-hidden break-all text-[calc(12.5px*var(--fs))] leading-[1.3] text-ink-900"'), "A137: 일정 목록 제목 2줄 고정 clip · break-all");
  ok(weekBoard.includes("min-w-0 flex-1 break-all text-left text-[calc(14px*var(--fs))] font-semibold leading-[1.2] text-ink-900 hover:text-ink-900 max-h-[2.4em] overflow-hidden"), "A137: 프로젝트 이름 2줄 고정 clip · break-all(line-clamp 제거)");
});

/* ───────────────────────── #5 SYNCED_KV_KEYS 등록표 + 회귀 가드 ───────────────────────── */
const EXPECTED_SYNCED = [
  "my-diary:archive-kinds:v1",
  "my-diary:project-templates:v1",
  "my-diary:project-card-slots:v1",
  "my-diary:projects-category-order:v1",
  "my-diary:projects-cat-project-order:v1",
  "my-diary:projects-hide-empty-cats:v1",
  "my-diary:projects-task-sort:v1",
  "my-diary:projects-group-mode:v2",
  "my-diary:priority-quadrant-labels:v1",
  "my-diary:week-row-order:v1",
  "my-diary:week-schedule-mode:v2",
  "my-diary:week-schedule-collapsed:v1",
  "my-diary:week-panel-open:v2",
  "my-diary:month-side-panel-open:v1",
  "my-diary:month-routine-collapsed:v1",
  "my-diary:calendar-tasks-visible:v2",
  "my-diary:custom-hide:v1",
  "my-diary:day-order:v1",
  "my-diary:overdue-defer-counts:v1",
  "my-diary:overdue-dismissed:v1",
  "my-diary:binder-week-line:v1",
  "my-diary:review-prefs:v1",
  "my-diary:review-last-type:v1",
  "my-diary:review-quad-colors:v1",
  "my-diary:routine-now:v1",
];

test("#5 SYNCED_KV_KEYS: 사용자 확정 25개 — 빠짐·추가 없음", () => {
  same([...kv.SYNCED_KV_KEYS].sort(), [...EXPECTED_SYNCED].sort(), "동기화 대상 25개");
  same(kv.SYNCED_KV_KEYS.length, 25);
});

test("#5 기기별 유지(사용자 확정 제외): project-cols · week-gutter · appearance/fontSize/density · tab · privacy-mode · focus-timer · offline-queue · data-cache · draft:v1:* · projects-initial-view · diary.mini.zoom", () => {
  const deviceKeys = [...kv.DEVICE_LOCAL_KV_KEYS];
  for (const key of [
    "my-diary:project-cols:v1",
    "my-diary:week-gutter:v1",
    "my-diary:tab",
    "my-diary:privacy-mode:v1",
    "my-diary:focus-timer:v1",
    "my-diary:offline-queue:v1",
    "my-diary:data-cache:v1",
    "my-diary:draft:v1:*",
    "my-diary:projects-initial-view",
    "diary.mini.zoom",
  ]) {
    ok(deviceKeys.includes(key), `기기별 유지: ${key}`);
    ok(kv.classifyStorageKey(key) === "device-local", `분류 device-local: ${key}`);
  }
  same([...kv.DEVICE_LOCAL_SETTING_FIELDS], ["appearance", "fontSize", "density"], "기기별 Settings 필드");
  for (const field of kv.DEVICE_LOCAL_SETTING_FIELDS) ok(!kv.SYNCED_KV_KEYS.includes(field), `${field} 는 동기화 KV 아님`);
  ok(kv.classifyStorageKey("my-diary:draft:v1:abc") === "device-local", "초안 접두어 와일드카드");
  ok(kv.classifyStorageKey("my-diary:tab") === "device-local");
});

test("#5 회귀 가드: src 의 모든 my-diary:* 저장 키는 SYNCED / 기기별 / 기타 등록표에 있어야 함(미등록이면 실패)", () => {
  const found = new Set();
  for (const file of srcFiles) {
    const code = stripComments(fs.readFileSync(file, "utf8"));
    for (const m of code.matchAll(/["'`](my-diary:[A-Za-z0-9:_.*-]+)["'`]/g)) found.add(m[1]);
    for (const m of code.matchAll(/["'`](diary\.mini\.zoom)["'`]/g)) found.add(m[1]);
  }
  /* `my-diary:*` 는 문서 주석 속 표기(패턴) — 실제 키가 아닙니다. */
  const keys = [...found].filter((key) => key !== "my-diary:*").sort();
  const unknown = kv.unregisteredStorageKeys(keys);
  same(unknown, [], `미등록 my-diary:* 키: ${unknown.join(", ")}`);
  ok(keys.length >= 40, `스캔한 키 ${keys.length}개`);
  /* 등록표에 분류가 빠진 키가 없어야 합니다(전부 synced/device-local/other). */
  for (const key of keys) ok(kv.classifyStorageKey(key) !== "unknown", key);
});

test("#5 미러링 유틸: pickSyncedKv · kvSignature · planKvApply(원격에 있는 키만·다른 것만 적용)", () => {
  const store = new Map([
    ["my-diary:week-row-order:v1", '["a","b"]'],
    ["my-diary:archive-kinds:v1", '{}'],
    ["my-diary:project-cols:v1", "4"], // 기기별 — 동기화 대상 아님
  ]);
  const picked = kv.pickSyncedKv((key) => store.get(key) ?? null);
  same(Object.keys(picked).sort(), ["my-diary:archive-kinds:v1", "my-diary:week-row-order:v1"], "동기화 대상만");
  ok(!("my-diary:project-cols:v1" in picked), "기기별 키 제외");
  const remote = { "my-diary:week-row-order:v1": '["b","a"]', "my-diary:day-order:v1": '["x"]', "my-diary:project-cols:v1": "2" };
  const plan = kv.planKvApply(remote, (key) => store.get(key) ?? null);
  same(plan.changed, ["my-diary:week-row-order:v1", "my-diary:day-order:v1"], "다른 키만 적용(기기별 project-cols 무시)");
  same(kv.planKvApply(remote, (key) => (key === "my-diary:week-row-order:v1" ? '["b","a"]' : store.get(key) ?? null)).changed, ["my-diary:day-order:v1"], "같은 값은 건너뜀");
  same(kv.kvSignature(picked), kv.kvSignature({ "my-diary:archive-kinds:v1": "{}", "my-diary:week-row-order:v1": '["a","b"]' }), "서명은 순서 무관");
  ok(kv.normalizeKv({ "my-diary:project-cols:v1": "4", "my-diary:tab": "x", bad: 1 }) && Object.keys(kv.normalizeKv({ "my-diary:project-cols:v1": "4", "my-diary:tab": "x" })).length === 0, "원격 kv 정규화: 등록된 동기화 키만");
});

/* ───────────────────────── W-05 · W-06 · W-07 · W-08 · W-09 회귀 가드 ───────────────────────── */
test("W-05 globals.css: 구 pastel 중복 블록 제거(2개 → 1개) · 5개 테마 배경(paper-50)·잉크(ink-900) vivid 동일", () => {
  const css = read("src/app/globals.css");
  const pastelBlocks = (css.match(/^html\[data-theme="pastel"\] \{/gm) ?? []).length;
  same(pastelBlocks, 2, "pastel: 색감(--c-*) 1개 + 팔레트(--pal-*) 1개만 남음");
  ok(!css.includes("--pal-1: #F4D892"), "구 pastel 팔레트 제거");
  ok(css.includes("--pal-1: #F7E9B2"), "A133 pastel 팔레트 유지");
  const valueOf = (theme, name) => {
    const start = css.indexOf(`html[data-theme="${theme}"] {`);
    const block = css.slice(start, css.indexOf("}", start));
    const m = block.match(new RegExp(`--c-${name}: ([^;]+);`));
    return m ? m[1].trim() : null;
  };
  const vividPaper = valueOf("vivid", "paper-50");
  const vividInk = valueOf("vivid", "ink-900");
  for (const theme of ["pastel", "retro", "green", "blue"]) {
    same(valueOf(theme, "paper-50"), vividPaper, `${theme} --c-paper-50 = vivid`);
    same(valueOf(theme, "ink-900"), vividInk, `${theme} --c-ink-900 = vivid`);
  }
});

test("W-06/W-07: 캘린더·미니창·바인더·디데이 하드코딩 라이트 hex 0건 · border-[2.5px] 0건", () => {
  const files = [
    "src/components/calendar/WeekBoard.tsx",
    "src/components/calendar/MonthView.tsx",
    "src/components/calendar/DayListPanel.tsx",
    "src/components/MiniWindow.tsx",
    "src/components/binder/BinderTab.tsx",
    "src/components/projects/DdayView.tsx",
  ];
  for (const rel of files) {
    const code = stripComments(read(rel));
    for (const hex of ["#cbd5e1", "#374151", "#475569", "#94a3b8", "#64748b", "#9ca3af", "#cdd9ea"]) {
      ok(!code.includes(hex), `${rel}: ${hex} 없음`);
    }
  }
  ok(weekBoard.includes("border-2 border-ink-700 bg-white"), "주간 틀 = 2px 토큰");
  ok(!walk(path.join(root, "src")).filter((f) => /\.tsx?$/.test(f)).some((f) => stripComments(fs.readFileSync(f, "utf8")).includes("border-[2.5px]")), "border-[2.5px] 0건");
});

test("W-08: 고정 text-[Npx] 0건 (MiniWindow.tsx 만 허용 예외)", () => {
  const hits = [];
  for (const file of srcFiles) {
    if (file.endsWith("MiniWindow.tsx")) continue;
    const code = stripComments(fs.readFileSync(file, "utf8"));
    if (/text-\[\d+(?:\.\d+)?px\]/.test(code)) hits.push(relRead(file));
  }
  same(hits, [], "비-MiniWindow 고정 text-[Npx]");
  ok(/text-\[calc\(\d+(?:\.\d+)?px\*var\(--fs\)\)\]/.test(read("src/components/calendar/WeekPanel.tsx")), "WeekPanel calc(--fs) 치환");
});

test("W-09: window.confirm/window.prompt 0건 · RichDocEditor 인라인 링크 팝오버", () => {
  const hits = [];
  for (const file of srcFiles) {
    const code = stripComments(fs.readFileSync(file, "utf8"));
    if (/window\.(confirm|prompt)\s*\(/.test(code)) hits.push(relRead(file));
  }
  same(hits, [], "브라우저 대화상자 잔존");
  const editor = read("src/components/editors/RichDocEditor.tsx");
  ok(editor.includes('data-doc-link-popover="true"') && editor.includes('data-doc-link-input="true"'), "인라인 링크 입력 팝오버");
  ok(editor.includes("openLinkPopover") && editor.includes("applyLinkValue"), "열기/적용 핸들러");
  ok(editor.includes('onKeyDown={(event) => {\n              if (event.key === "Enter")'), "Enter 로 적용");
  ok(editor.includes('data-doc-link-remove="true"'), "링크 풀기 버튼");
});

/* ───────────────────────── U-04 ~ U-06 죽은 코드 정리 ───────────────────────── */
test("U-04~U-06: useArchiveFolders 훅 제거 · FloatingPanel.tsx · a46-doc-model.mjs 삭제", () => {
  const folders = read("src/lib/folders.ts");
  ok(!stripComments(folders).includes("useArchiveFolders"), "죽은 훅 제거");
  ok(!stripComments(folders).includes("archive-folders:v1"), "죽은 저장 키 제거");
  ok(folders.includes("FOLDER_EMOJIS") && folders.includes("export interface ArchiveFolder"), "PhotoField 가 쓰는 타입·이모지는 유지");
  ok(!exists("src/components/common/FloatingPanel.tsx"), "FloatingPanel.tsx 삭제");
  ok(!exists("tests/a46-doc-model.mjs"), "스테일 테스트 a46-doc-model.mjs 삭제");
  for (const file of srcFiles) ok(!fs.readFileSync(file, "utf8").includes("FloatingPanel"), `FloatingPanel 참조 없음: ${relRead(file)}`);
});

console.log(`\nA135 UI tests: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
