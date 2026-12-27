/**
 * A128: 전수검사 버그 B1~B5 · I14(#status 숨김 태그) · 죽은 코드(아카이브 legacyMemo · 바인더 링크/연결 프로젝트) — 단위 테스트
 *
 *  - B1: 하단 탭 390px — 예약 폭 확장(8.2rem) + 모바일 탭 여백·글자·간격 조정, 데스크톱(sm/md) 클래스 유지
 *  - B2: 아카이브 다중 선택 — 카드 본문 클릭은 선택 모드에서 토글하지 않고 article onPointerDown 한 곳에서만 토글
 *  - B3: 선택 모드 체크 원과 제목 첫 글자가 겹치지 않게 사진 없는 카드 왼쪽 패딩(pl-8) 확보
 *  - B4: 아카이브 선택 일괄 바 z-[55]·위치 상향, 이동 메뉴 z-[56], 모바일 토스트 최근 2개 제한
 *  - B5: widget-data 주석의 금지 표현 제거(중립어) + 저장소 전체 금지 표현 0건
 *  - I14: isArchiveStatusMetaTag — status: 접두사 메타 태그를 태그 필터·일반 태그 칩·폼 태그에서 제외
 *  - 죽은 코드: 아카이브 legacyMemo 표시·헬퍼 제거, 바인더 스키마에 없는 링크·연결 프로젝트(relation) 경로 제거
 *    (살아 있는 태그 proj:<id> 연결·태그·즐겨찾기·아카이브 표시·기록 데이터·사진은 유지)
 *
 * 실행:
 *   npx tsc src/lib/archive-form.ts src/lib/types.ts src/lib/date.ts src/lib/richtext.ts \
 *     src/lib/notion-map.ts src/lib/notion.ts \
 *     --outDir .test-build --rootDir src --target es2022 --module commonjs --moduleResolution node --skipLibCheck --esModuleInterop
 *   node tests/a128-fixes.test.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const B = (name) => require(path.resolve(".test-build/lib", `${name}.js`));

const af = B("archive-form");
const types = B("types");
const nm = B("notion-map");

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

/* ───────────────────────── B1: 하단 탭 겹침 ───────────────────────── */
const shell = read("src/components/AppShell.tsx");

test("B1 소스(A129 개선 계약): 하단 탭 예약 폭 7.5rem(389px 이하 7.15rem) · 데스크톱 예약 폭 유지", () => {
  /* A136(#1): 모바일은 오른쪽 클러스터를 보통 flex 칸으로 두어 예약 폭 없이 남은 폭을 탭 스크롤러에 그대로 줍니다. */
  ok(shell.includes("px-2 pr-2 sm:gap-1.5 md:h-[3.4rem] md:px-6 md:pr-[15.2rem] lg:px-8"), "모바일 탭 스크롤러가 남은 폭을 받음 · 데스크톱 예약 폭 유지 (A138 안 B: px-2 pr-2 대칭)");
  ok(shell.includes("md:h-[3.4rem] md:px-6 md:pr-[15.2rem] lg:px-8"), "768·1440 데스크톱 레이아웃 유지");
});

test("B1 소스(A129 개선 계약): 모바일 탭 글자 13.5px·배지 11.5px·px 3px, 오른쪽 버튼 모바일 h-8 w-8", () => {
  /* A135(#3): 모바일 탭 14px·py-2·410px+ 15.5px 로 확대(예약 폭 7.5rem 은 그대로) */
  ok(
    shell.includes("nav-pill tap-highlight-none flex-none whitespace-nowrap py-[6px] text-[clamp(10.5px,calc((100cqw_-_68px)/16.7),14.5px)] sm:px-3 sm:text-[calc(15px*var(--fs))] md:px-3 md:py-2"),
    "모바일 탭 clamp 글자·py-6px, sm/md 유지 (A138 안 B)",
  );
  ok(shell.includes('active ? "px-[11px] nav-pill-active" : "px-[4px]"'), "A138 안 B: 선택 탭 px 11px · 비선택 px 4px");
  ok(shell.includes("items-center justify-start gap-0.5 overflow-x-auto pr-0 sm:gap-1 md:flex-none md:gap-0.5 md:overflow-visible md:pr-0"), "모바일 탭 간격 gap-0.5, sm/md 유지");
  ok(shell.includes("text-[0.8em] font-semibold sm:text-[calc(12.5px*var(--fs))] md:text-[calc(14.5px*var(--fs))]"), "프로젝트 수 배지(탭 글씨에 비례)");
  ok(shell.includes('inline-flex h-8 w-8 items-center justify-center gap-1.5 rounded-full border text-[calc(14px*var(--fs))] font-semibold shadow-soft transition active:scale-95 md:h-9 md:w-auto md:px-3.5'), "집중 타이머 모바일 30px(h-8 w-8)");
  ok(shell.includes('relative inline-flex h-8 w-8 items-center justify-center gap-1.5 rounded-full border border-paper-300 bg-white text-ink-700 shadow-soft transition hover:border-ink-400 hover:bg-paper-100 hover:text-ink-900 active:scale-95 md:h-9 md:w-auto md:px-3.5'), "알림 모바일 30px(h-8 w-8)");
});

test("B1 소스: A128이 바꾼 하단 탭·배지 클래스에 신규 고정 text-[Npx] 없음", () => {
  const navBlock = shell.slice(shell.indexOf("<nav"), shell.indexOf("</nav>"));
  const tabBlock = navBlock.slice(0, navBlock.indexOf("ref={quickRef}"));
  const fixed = tabBlock.match(/text-\[(?!calc\()[0-9.]+px\]/g) ?? [];
  same(fixed, [], "하단 탭에 고정 px 글자 크기 없음");
});

/* ───────────────────────── B2 / B3: 아카이브 다중 선택 ───────────────────────── */
const card = read("src/components/archive/ArchiveCard.tsx");

test("B2 소스: 선택 모드에서는 카드 본문 클릭이 토글하지 않고, 토글 호출은 단일 경로만 남는다", () => {
  ok(card.includes("if (!selectMode) onOpen(item.id);"), "본문 onClick은 일반 모드 열기만");
  const toggles = card.match(/onToggleSelected\(item\.id\)/g) ?? [];
  /* ① article onPointerDown(선택 모드 단일 토글) ② 사진 버튼(button이라 pointerdown 제외) ③ Enter 키다운 = 3곳 */
  same(toggles.length, 3, "onToggleSelected 호출은 article onPointerDown·사진 버튼·키다운 3곳만");
  const btnStart = card.indexOf('className="min-w-0 cursor-pointer"');
  const bodyBtn = card.slice(btnStart, card.indexOf('role="button"', btnStart));
  ok(bodyBtn.includes("if (!selectMode) onOpen(item.id);") && !bodyBtn.includes("onToggleSelected"), "role=button 본문 onClick에 selectMode 토글 없음");
  ok(/if \(selectMode\) \{\s*event\.preventDefault\(\);\s*onToggleSelected\(item\.id\);\s*return;\s*\}/.test(card), "article onPointerDown 선택 모드 토글 유지");
  ok(card.includes('if (event.key === "Enter") (selectMode ? onToggleSelected(item.id) : onOpen(item.id));'), "키보드 Enter 토글 유지");
});

test("B2 소스: 일반 모드 드래그 시작(onStartDrag)과 카드 메뉴·고정핀 동작은 그대로다", () => {
  ok(/if \(target\?\.closest\("button, a, input, textarea, select"\)\) return;[\s\S]{0,220}onStartDrag\(event, item\);/.test(card), "일반 모드 드래그 시작 유지");
  ok(card.includes("!selectMode ? (\n        <button") && card.includes("data-archive-row-pin={item.id}"), "고정핀·메뉴는 일반 모드에서만");
});

test("B3 소스: 선택 모드 사진 없는 카드는 왼쪽 패딩 pl-8로 체크 원과 제목이 겹치지 않는다", () => {
  ok(card.includes('selectMode && !photo && "pl-8"'), "선택 모드 + 사진 없음 → pl-8");
  ok(/className=\{cn\("px-3 pb-2\.5 pt-3", photo && "pt-2\.5", selectMode && !photo && "pl-8"\)\}/.test(card), "카드 본문 패딩");
});

/* ───────────────────────── B4: 토스트가 선택 일괄 바를 덮지 않음 ───────────────────────── */
const archiveTab = read("src/components/archive/ArchiveTab.tsx");

test("B4 소스: 선택 일괄 바 위치 상향 + z-[55], 이동 메뉴 z-[56], 선택 모드 하단 여백 확대", () => {
  ok(archiveTab.includes('bottom-[calc(10.2rem+env(safe-area-inset-bottom))] z-[55]'), "일괄 바 bottom 10.2rem · z-55");
  ok(archiveTab.includes("z-[56]"), "이동 메뉴 z-56(바 위)");
  ok(archiveTab.includes('selectMode && "pb-44"'), "선택 모드 그리드 하단 여백");
  ok(archiveTab.includes('data-archive-bulk-move') && archiveTab.includes('data-archive-bulk-trash'), "일괄 바 버튼 유지");
});

test("B4 소스: 모바일 토스트는 최근 2개만 표시(쌓여도 바를 덮지 않음)", () => {
  ok(shell.includes('index < toasts.length - 2 && "hidden sm:flex"'), "모바일 토스트 최근 2개 제한");
  ok(shell.includes("toasts.map((toast, index) => ("), "토스트 인덱스 사용");
});

/* ───────────────────────── B5: 금지 표현 제거 ───────────────────────── */
test("B5 소스: widget-data 주석이 중립어(NOW 숨김)로 정리됐고 저장소에 금지 표현이 0건이다", () => {
  const route = read("src/app/api/widget-data/route.ts");
  ok(route.includes("(NOW 숨김)"), "NOW 숨김 중립어 유지");
  ok(route.includes("so items the user chose to hide stay off the widget."), "중립 문장으로 교체");
  /* 금지 표현은 리터럴로 남기지 않고 코드포인트로 검사합니다. */
  const banned = String.fromCharCode(0xc77c, 0xcf54);
  const walk = (dir) => {
    const out = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name === ".next" || entry.name === ".git" || entry.name === ".test-build") continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walk(full));
      else if (/\.(ts|tsx|mjs|cjs|js|jsx|md|json|css)$/.test(entry.name)) out.push(full);
    }
    return out;
  };
  const hits = walk(root).filter((f) => fs.readFileSync(f, "utf8").includes(banned));
  same(hits.map((f) => path.relative(root, f)), [], "금지 표현 0건");
});

/* ───────────────────────── I14: #status: 숨김 태그 ───────────────────────── */
test("I14: isArchiveStatusMetaTag — status: 접두사만 내부 메타 태그로 판별한다", () => {
  same(types.isArchiveStatusMetaTag("status:reading"), true);
  same(types.isArchiveStatusMetaTag("status:"), true);
  same(types.isArchiveStatusMetaTag("인문학"), false);
  same(types.isArchiveStatusMetaTag("status"), false);
  same(types.isArchiveStatusMetaTag(""), false);
});

test("I14: archiveFormFromEntry — 태그 목록에서 status: 메타 태그를 빼고 일반 태그는 남긴다", () => {
  const form = af.archiveFormFromEntry({
    id: "a3", title: "확인 필요", kind: "책", date: "2026-11-21", rating: 4, link: "",
    tags: ["인문학", "status:reading"], favorite: false, memo: "", body: "책 메모", photos: [], endDate: null, endTime: null,
  });
  same(form.tags, ["인문학"]);
});

test("I14 소스: 아카이브 헤더 태그 필터·목록 태그 칩·검색이 status: 태그를 거른다", () => {
  ok(archiveTab.includes("if (isArchiveStatusMetaTag(itemTag)) continue;"), "헤더 태그 필터");
  ok(archiveTab.includes("item.tags\n                          .filter((itemTag) => !isArchiveStatusMetaTag(itemTag))"), "목록 태그 칩");
  ok(archiveTab.includes("item.tags.filter((itemTag) => !isArchiveStatusMetaTag(itemTag)).join(\" \")"), "검색 대상");
});

test("I14 무회귀: 상태 배지 계산(archiveStatusLabel)과 status 필드 처리는 그대로다", () => {
  const ac = read("src/lib/archive-card.ts");
  ok(ac.includes("export const ARCHIVE_STATUS_PREFIX = \"status:\";"));
  ok(ac.includes("export function archiveStatusLabel"));
  const mapped = nm.mappers.archive({
    id: "a3", url: "https://www.notion.so/a3", properties: {
      제목: { type: "title", title: [{ plain_text: "확인 필요" }] },
      유형: { type: "select", select: { name: "책" } },
      태그: { type: "multi_select", multi_select: [{ name: "인문학" }, { name: "status:reading" }] },
    },
  });
  same(mapped.tags, ["인문학"], "서버 매핑도 status 태그를 태그 목록에서 제외");
  same(mapped.status, "reading", "상태 배지 값은 유지");
});

/* ───────────────────────── 죽은 코드: 아카이브 legacyMemo ───────────────────────── */
test("죽은 코드: 아카이브 legacyMemo 표시·헬퍼가 제거됐다", () => {
  const detail = read("src/components/detail/ArchiveDetail.tsx");
  const formSrc = read("src/lib/archive-form.ts");
  ok(!detail.includes("legacyMemo"), "ArchiveDetail legacyMemo 제거");
  ok(!detail.includes("data-archive-legacy-memo"), "legacyMemo 표시 블록 제거");
  ok(!formSrc.includes("archiveLegacyMemo"), "archiveLegacyMemo 헬퍼 제거");
  ok(!formSrc.includes("memoPatch"), "미사용 memoPatch 제거");
  same(typeof af.archiveLegacyMemo, "undefined");
  same(typeof af.memoPatch, "undefined");
  ok(typeof af.archiveFormFromEntry === "function" && typeof af.buildArchivePatch === "function", "살아 있는 폼 헬퍼 유지");
});

test("죽은 코드: buildArchivePatch는 여전히 memo/memoRich를 patch에 넣지 않는다(무손실)", () => {
  const form = af.archiveFormFromEntry({
    id: "a1", title: "말씀", kind: "말씀", date: "2026-12-25", rating: 4, link: "https://example.com",
    tags: ["성경"], favorite: true, memo: "예전 설명", memoRich: [{ text: "예전 설명" }], body: "본문", photos: [], endDate: null, endTime: null,
  });
  const patch = af.buildArchivePatch(form, ["title", "memo", "memoRich"]);
  same(patch, { title: "말씀" });
});

/* ───────────────────────── 죽은 코드: 바인더 링크·연결 프로젝트 ───────────────────────── */
const binderPage = {
  id: "b1",
  url: "https://www.notion.so/b1",
  created_time: "2026-12-01T00:00:00.000Z",
  last_edited_time: "2026-12-02T00:00:00.000Z",
  properties: {
    제목: { type: "title", title: [{ plain_text: "12월 25일 일기" }] },
    유형: { type: "select", select: { name: "일기" } },
    날짜: { type: "date", date: { start: "2026-12-25" } },
    링크: { type: "url", url: "https://example.com" }, // 일기·노트 DB에 없는 속성(구 데이터)
    "연결 프로젝트": { type: "relation", relation: [{ id: "pj-dead" }] }, // 일기·노트 DB에 없는 속성
    태그: { type: "multi_select", multi_select: [{ name: "proj:pj1" }, { name: "공부" }] },
    "아카이브 표시": { type: "checkbox", checkbox: true },
    즐겨찾기: { type: "checkbox", checkbox: true },
    "기록 데이터": { type: "rich_text", rich_text: [{ plain_text: "일기 본문", text: { content: "일기 본문" } }] },
  },
};

test("바인더 mapBinder: 스키마에 없는 링크·연결 프로젝트(relation)는 읽지 않고 태그 proj: 연결만 살아 있다", () => {
  const entry = nm.mappers.binder(binderPage);
  same(entry.projectIds, ["pj1"], "태그 proj:pj1만 반영, relation pj-dead는 무시");
  same(entry.tags, ["공부"], "일반 태그 유지, proj: 태그는 숨김");
  same("link" in entry, false, "link 필드 없음");
  same(entry.archiveFlag, true);
  same(entry.favorite, true);
  same(entry.body, "일기 본문");
  same(entry.date, "2026-12-25");
  same(entry.kind, "일기");
});

test("바인더 buildProperties: 링크·연결 프로젝트 속성을 쓰지 않는다", () => {
  const out = nm.buildProperties("binder", {
    link: "https://example.com",
    tags: ["공부"],
    projectIds: ["pj1"],
    archiveFlag: true,
    body: "일기 본문",
    photos: [],
    favorite: true,
  });
  same("링크" in out, false, "링크 쓰기 제거");
  same("연결 프로젝트" in out, false, "연결 프로젝트 쓰기 없음");
  same(out["태그"].multi_select.map((o) => o.name), ["공부", "proj:pj1"], "태그·proj: 연결은 유지");
  same(out["아카이브 표시"].checkbox, true);
  same(out["즐겨찾기"].checkbox, true);
  same(out["기록 데이터"].rich_text[0].text.content, "일기 본문");
  same(out["사진"].files, []);
});

test("바인더 소스: BinderEntry 타입·store·demo-data에서 link 필드가 사라지고 쓰기 경로도 없다", () => {
  const t = read("src/lib/types.ts");
  const store = read("src/state/store.tsx");
  const demo = read("src/lib/demo-data.ts");
  const mapSrc = read("src/lib/notion-map.ts");
  const binderIface = t.slice(t.indexOf("export interface BinderEntry"), t.indexOf("export interface ArchiveEntry"));
  same(/\blink\s*:/.test(binderIface), false, "BinderEntry.link 제거");
  ok(binderIface.includes("tags: string[]") && binderIface.includes("archiveFlag: boolean") && binderIface.includes("photos: string[]"), "살아 있는 필드 유지");
  const binderCreate = store.slice(store.indexOf('if (resource === "binder")'), store.indexOf("} satisfies BinderEntry;"));
  same(/\blink\s*:/.test(binderCreate), false, "store 새 바인더 link 제거");
  const binderDemo = demo.slice(demo.indexOf("const binder = (id"), demo.indexOf("const binderEntries"));
  same(/\blink\s*:/.test(binderDemo), false, "demo-data 바인더 link 제거");
  const mapBinderSrc = mapSrc.slice(mapSrc.indexOf("export function mapBinder"), mapSrc.indexOf("export function mapArchive"));
  same(mapBinderSrc.includes('readUrl(props, "링크")'), false, "mapBinder 링크 읽기 제거");
  same(mapBinderSrc.includes('readRelation(props, "연결 프로젝트")'), false, "mapBinder relation 읽기 제거");
  ok(mapBinderSrc.includes("binderProjectIdOfTag"), "태그 proj: 연결 판정 유지");
  const binderWrite = mapSrc.slice(mapSrc.indexOf('if (resource === "binder") {'), mapSrc.indexOf('if (resource === "archive") {'));
  same(binderWrite.includes('out["링크"]'), false, "binder 링크 쓰기 제거");
  ok(binderWrite.includes('out["태그"]') && binderWrite.includes('out["아카이브 표시"]') && binderWrite.includes('out["기록 데이터"]') && binderWrite.includes('out["사진"]'), "살아 있는 쓰기 경로 유지");
});

test("아카이브는 링크·태그·상태 저장이 그대로다(회귀 금지)", () => {
  const out = nm.buildProperties("archive", { link: "https://example.com", tags: ["인문학"], status: "reading" });
  same(out["링크"].url, "https://example.com");
  same(out["태그"].multi_select.map((o) => o.name), ["인문학", "status:reading"]);
});

/* ───────────────────────── A127 무회귀 ───────────────────────── */
test("A127 무회귀: +1시간 자동 입력 없음 · 선택형 종료 시간 · 초안 signature 비교가 유지된다", () => {
  const td = read("src/components/detail/TaskDetail.tsx");
  const ed = read("src/components/detail/EventDetail.tsx");
  const qc = read("src/components/editors/QuickCreateModal.tsx");
  ok(td.includes("+ 종료 시간"), "TaskDetail 선택형 종료 시간");
  ok(td.includes("endTime <= startTime") || td.includes("endTime <= ") || td.includes("endTime > startTime"), "종료 시간 방어");
  const plusOne = [td, ed, qc].filter((s) => s.includes("plusOneHour("));
  same(plusOne.length, 0, "상세·생성 모달에 plusOneHour 자동 호출 없음");
  for (const f of [
    "src/components/detail/ArchiveDetail.tsx",
    "src/components/detail/BinderDetail.tsx",
    "src/components/editors/ArchiveEditor.tsx",
    "src/components/editors/BinderEditor.tsx",
  ]) {
    ok(/signature:\s*\(d\) => JSON\.stringify\(\{[\s\S]*?doc: docToMarkdown\(d\.doc\)\.trim\(\) \}\)/.test(read(f)), `${f} 초안 signature 비교`);
  }
});

/* ───────────────────────── A121 테두리 규칙 무회귀 ───────────────────────── */
test("A121 테두리 규칙 유지: 아카이브 카드 2px · 상세 입력 박스 2px", () => {
  ok(card.includes("rounded-2xl border-2 bg-white"), "아카이브 카드 4면 2px");
  ok(archiveTab.includes("rounded-xl border-2 px-2.5 py-2"), "아카이브 목록 2px");
});

console.log(`\nA128 tests: ${passed} passed, ${failures.length} failed`);
if (failures.length) process.exit(1);
