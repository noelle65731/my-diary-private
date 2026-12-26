/**
 * A126: 노션 양식 전체(표 포함) · 모든 작성창 `저장` 버튼 · 프로젝트 서랍 날짜 정렬 수정 · 카드 자물쇠 아이콘 · 자동 채우기 — 단위 테스트
 *  - doc.ts: numbered·toggle·code·bookmark·table·divider 변환/왕복, normalizeDoc/isEmptyDoc/docEqual/trimDoc,
 *            북마크 위험 스킴 차단(sanitizeHref), 마크다운 왕복
 *  - order.ts: 화면에 보이는 날짜(date → due → doneAt → cancelAt) 기준 정렬 + 완료 그룹도 settings.projectTaskOrder(near/far) 준수
 *  - quick-create.ts: 새 할 일은 날짜 비워 열기(일정만 오늘 기본)
 *  - UI 소스 계약: RichDocEditor 체크 원클릭·`/` 메뉴·신규 블록·Ctrl/⌘+Enter, DocView onToggleTodo,
 *    상세 4화면 `저장` 버튼, ProjectDrawer 중복 정렬 버튼 없음, 프로젝트·루틴 카드 자물쇠 아이콘만,
 *    QuickCreateModal `자동 채우기` 버튼(칩 줄 제거)
 *
 * 실행:
 *   npx tsc src/lib/doc.ts src/lib/richtext.ts src/lib/order.ts src/lib/quick-create.ts src/lib/date.ts src/lib/types.ts \
 *     --outDir .test-build --rootDir src --target es2022 --module commonjs --moduleResolution node --skipLibCheck --esModuleInterop
 *   node tests/a126-notion-blocks-save-order.test.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const B = (name) => require(path.resolve(".test-build/lib", `${name}.js`));

const doc = B("doc");
const order = B("order");
const qc = B("quick-create");

let passed = 0;
const failures = [];
let assertions = 0;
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
const eq = (a, b, msg) => {
  assertions++;
  assert.deepEqual(a, b, msg);
};
const ok = (v, msg) => {
  assertions++;
  assert.ok(v, msg);
};
const same = (a, b, msg) => {
  assertions++;
  assert.equal(a, b, msg);
};

const rich = (text, extra = {}) => [{ plain_text: text, text: { content: text }, annotations: {}, ...extra }];

const notionBlocks = [
  { id: "n1", type: "numbered_list_item", numbered_list_item: { rich_text: rich("첫째") } },
  { id: "n2", type: "numbered_list_item", numbered_list_item: { rich_text: rich("둘째") } },
  {
    id: "t1",
    type: "toggle",
    has_children: true,
    toggle: { rich_text: rich("접는 제목") },
    __docChildren: [
      { id: "t1a", type: "paragraph", paragraph: { rich_text: rich("안쪽 첫 줄") } },
      { id: "t1b", type: "paragraph", paragraph: { rich_text: rich("안쪽 둘째 줄") } },
    ],
  },
  { id: "c1", type: "code", code: { rich_text: rich("const a = 1;"), language: "javascript" } },
  { id: "b1", type: "bookmark", bookmark: { url: "https://www.notion.so", caption: rich("노션") } },
  {
    id: "tb1",
    type: "table",
    has_children: true,
    table: { table_width: 2, has_column_header: true, has_row_header: false },
    __docChildren: [
      { id: "r1", type: "table_row", table_row: { cells: [rich("항목"), rich("값")] } },
      { id: "r2", type: "table_row", table_row: { cells: [rich("가격"), rich("1000")] } },
    ],
  },
  { id: "d1", type: "divider", divider: {} },
];

/* ───────────────────────── doc.ts ───────────────────────── */

test("doc: 노션 블록 6종(번호·토글·코드·북마크·표·구분선)을 읽는다", () => {
  const parsed = doc.docFromBlocks(notionBlocks);
  const types = parsed.blocks.map((b) => b.type);
  eq(types, ["numbered", "numbered", "toggle", "code", "bookmark", "table", "divider"]);
  same(doc.blockText(parsed.blocks[0]), "첫째");
  same(parsed.blocks[2].childrenText, "안쪽 첫 줄\n안쪽 둘째 줄");
  same(parsed.blocks[2].collapsed, false);
  same(parsed.blocks[3].language, "javascript");
  same(parsed.blocks[4].url, "https://www.notion.so");
  same(parsed.blocks[4].caption, "노션");
  eq(parsed.blocks[5].rows, [["항목", "값"], ["가격", "1000"]]);
  same(parsed.blocks[5].hasColumnHeader, true);
  same(parsed.blocks[5].tableWidth, 2);
});

test("doc: docFromBlocks ↔ blocksFromDoc 왕복에서 6종 블록이 무손실", () => {
  const first = doc.docFromBlocks(notionBlocks);
  const payloads = doc.blocksFromDoc(first);
  const types = payloads.map((p) => p.type);
  eq(types, ["numbered_list_item", "numbered_list_item", "toggle", "code", "bookmark", "table", "divider"]);
  same(payloads[2].toggle.rich_text[0].text.content, "접는 제목");
  eq(payloads[2].children.map((c) => c.paragraph.rich_text[0].text.content), ["안쪽 첫 줄", "안쪽 둘째 줄"]);
  same(payloads[3].code.language, "javascript");
  same(payloads[3].code.rich_text[0].text.content, "const a = 1;");
  same(payloads[4].bookmark.url, "https://www.notion.so");
  same(payloads[4].bookmark.caption[0].text.content, "노션");
  same(payloads[5].table.table_width, 2);
  same(payloads[5].table.has_column_header, true);
  eq(payloads[5].children.map((r) => r.table_row.cells.map((c) => c[0].text.content)), [["항목", "값"], ["가격", "1000"]]);

  const second = doc.docFromBlocks(payloads);
  eq(second.blocks.map((b) => b.type), first.blocks.map((b) => b.type));
  same(second.blocks[2].childrenText, first.blocks[2].childrenText);
  same(second.blocks[3].language, "javascript");
  same(second.blocks[4].url, "https://www.notion.so");
  same(second.blocks[4].caption, "노션");
  eq(second.blocks[5].rows, [["항목", "값"], ["가격", "1000"]]);
});

test("doc: isEmptyDoc — 내용 있는 표·구분선·북마크·코드·토글은 빈 문서가 아니다", () => {
  const mk = (blocks) => ({ stamp: { weather: null, mood: null }, blocks: [{ id: "p0", type: "paragraph", spans: [] }, ...blocks] });
  same(doc.isEmptyDoc({ stamp: { weather: null, mood: null }, blocks: [{ id: "p0", type: "paragraph", spans: [] }] }), true);
  same(doc.isEmptyDoc(mk([{ id: "d", type: "divider", spans: [] }])), false);
  same(doc.isEmptyDoc(mk([{ id: "tb", type: "table", spans: [], rows: [["", ""], ["", ""]] }])), true, "빈 표는 빈 문서");
  same(doc.isEmptyDoc(mk([{ id: "tb", type: "table", spans: [], rows: [["", ""], ["내용", ""]] }])), false, "내용 있는 표");
  same(doc.isEmptyDoc(mk([{ id: "bk", type: "bookmark", spans: [], url: "https://a.com" }])), false);
  same(doc.isEmptyDoc(mk([{ id: "cd", type: "code", spans: [{ text: "x=1" }] }])), false);
  same(doc.isEmptyDoc(mk([{ id: "tg", type: "toggle", spans: [{ text: "제목" }], childrenText: "" }])), false);
  same(doc.isEmptyDoc(mk([{ id: "tg", type: "toggle", spans: [], childrenText: "안쪽" }])), false);
});

test("doc: normalizeDoc — 표 줄 맞춤·토글 기본값·코드 언어 기본값·todo checked", () => {
  const normalized = doc.normalizeDoc({
    stamp: { weather: null, mood: null },
    blocks: [
      { id: "tb", type: "table", spans: [], rows: [["a", "b"], ["c"]] },
      { id: "tg", type: "toggle", spans: [{ text: "제목" }] },
      { id: "cd", type: "code", spans: [{ text: "x" }] },
      { id: "td", type: "todo", spans: [{ text: "할 일" }] },
      { id: "bk", type: "bookmark", spans: [], url: "  https://a.com  " },
    ],
  });
  eq(normalized.blocks[0].rows, [["a", "b"], ["c", ""]]);
  same(normalized.blocks[0].tableWidth, 2);
  same(normalized.blocks[0].hasColumnHeader, true);
  same(normalized.blocks[1].collapsed, false);
  same(normalized.blocks[1].childrenText, "");
  same(normalized.blocks[2].language, "plain text");
  same(normalized.blocks[3].checked, false);
  same(normalized.blocks[4].url, "https://a.com");
});

test("doc: docEqual · trimDoc — 신규 블록을 보존하고 끝 빈 문단만 덜어 낸다", () => {
  const base = doc.docFromBlocks(notionBlocks);
  const again = doc.normalizeDoc(JSON.parse(JSON.stringify(base)));
  same(doc.docEqual(base, again), true);
  const changed = { ...base, blocks: base.blocks.map((b, i) => (i === 5 ? { ...b, rows: [["항목", "다른값"], ["가격", "1000"]] } : b)) };
  same(doc.docEqual(base, changed), false, "표 내용이 다르면 다른 문서");

  const trimmed = doc.trimDoc({
    stamp: { weather: null, mood: null },
    blocks: [
      { id: "p1", type: "paragraph", spans: [{ text: "본문" }] },
      { id: "tb", type: "table", spans: [], rows: [["a", "b"], ["c", "d"]] },
      { id: "p2", type: "paragraph", spans: [] },
    ],
  });
  eq(trimmed.blocks.map((b) => b.type), ["paragraph", "table"], "표는 끝에 있어도 남고, 끝 빈 문단만 빠진다");
});

test("doc: bookmark 위험 스킴은 노션 북마크로 보내지 않고 링크로도 쓰지 않는다", () => {
  const danger = { id: "bk", type: "bookmark", spans: [], url: "javascript:alert(1)", caption: "위험" };
  const payload = doc.blockPayload(danger);
  same(payload.type, "paragraph", "위험 스킴은 글자 문단으로만 보냄");
  same(doc.notionTypeOf(danger), "paragraph");
  const rt = B("richtext");
  same(rt.sanitizeHref("javascript:alert(1)"), null);
  same(rt.sanitizeHref("https://www.notion.so/x"), "https://www.notion.so/x");
  const md = doc.docToMarkdown({ stamp: { weather: null, mood: null }, blocks: [danger] });
  same(md.includes("javascript:"), false, "마크다운에 위험 링크를 만들지 않음");

  const safe = { id: "bk2", type: "bookmark", spans: [], url: "https://www.notion.so", caption: "노션" };
  same(doc.blockPayload(safe).type, "bookmark");
  same(doc.notionTypeOf(safe), "bookmark");
});

test("doc: 번호·토글·코드·북마크·표 마크다운 왕복", () => {
  const model = doc.docFromBlocks(notionBlocks);
  const md = doc.docToMarkdown(model);
  ok(md.includes("1. 첫째") && md.includes("2. 둘째"), "번호 목록");
  ok(md.includes(">> 접는 제목") && md.includes("  안쪽 첫 줄"), "토글과 자식 줄");
  ok(md.includes("```javascript"), "코드 펜스");
  ok(md.includes("[🔖 노션](https://www.notion.so)"), "북마크");
  ok(md.includes("| 항목 | 값 |"), "표 머리글");
  const back = doc.docFromMarkdown(md);
  const types = back.blocks.map((b) => b.type);
  ok(types.includes("numbered") && types.includes("toggle") && types.includes("code"), "번호·토글·코드 복원");
  ok(types.includes("bookmark") && types.includes("table") && types.includes("divider"), "북마크·표·구분선 복원");
  const table = back.blocks.find((b) => b.type === "table");
  eq(table.rows, [["항목", "값"], ["가격", "1000"]]);
  const toggle = back.blocks.find((b) => b.type === "toggle");
  same(toggle.childrenText, "안쪽 첫 줄\n안쪽 둘째 줄");
});

/* ───────────────────────── order.ts ───────────────────────── */

const taskOf = (over = {}) => ({
  id: "x",
  title: "할 일",
  status: "완료",
  date: null,
  due: null,
  doneAt: null,
  cancelAt: null,
  startTime: null,
  sort: null,
  createdAt: "",
  ...over,
});

test("order: 맛찌네(date 12/10, doneAt 12/25) vs 구의농원(date 12/24) — 화면 날짜(date) 기준으로 정렬된다", () => {
  const matjine = taskOf({ id: "matjine", title: "맛찌네 10알", date: "2026-12-10", doneAt: "2026-12-25", status: "완료" });
  const guui = taskOf({ id: "guui", title: "구의농원", date: "2026-12-24", doneAt: "2026-12-24", status: "완료" });
  same(order.taskSortDate(matjine), "2026-12-10", "완료여도 화면에 보이는 날짜가 먼저");
  same(order.taskSortDate(guui), "2026-12-24");
  eq(order.sortProjectTaskList([guui, matjine], "near").map((t) => t.id), ["matjine", "guui"], "near — 오름차순(10일이 위)");
  eq(order.sortProjectTaskList([matjine, guui], "far").map((t) => t.id), ["guui", "matjine"], "far — 내림차순(24일이 위)");
});

test("order: 완료·취소 그룹도 settings.projectTaskOrder(near/far)를 그대로 따른다", () => {
  const a = taskOf({ id: "a", date: "2026-12-10", doneAt: "2026-12-25", status: "완료" });
  const b = taskOf({ id: "b", date: "2026-12-24", doneAt: "2026-12-24", status: "완료" });
  const c = taskOf({ id: "c", date: "2026-12-15", cancelAt: "2026-12-26", status: "취소" });
  eq(order.sortProjectTaskList([b, c, a], "near").map((t) => t.id), ["a", "c", "b"]);
  eq(order.sortProjectTaskList([b, c, a], "far").map((t) => t.id), ["b", "c", "a"]);
});

test("order: 미진행은 여전히 완료 위, 그룹 안에서는 date → due 기준 + near/far", () => {
  const open1 = taskOf({ id: "o1", status: "미완료", date: "2026-12-10" });
  const open2 = taskOf({ id: "o2", status: "미완료", date: "2026-12-24" });
  const openDue = taskOf({ id: "o3", status: "미완료", due: "2026-12-12" });
  const done = taskOf({ id: "d1", status: "완료", date: "2026-12-01", doneAt: "2026-12-28" });
  eq(order.sortProjectTaskList([done, open2, openDue, open1], "near").map((t) => t.id), ["o1", "o3", "o2", "d1"]);
  eq(order.sortProjectTaskList([done, open2, openDue, open1], "far").map((t) => t.id), ["o2", "o3", "o1", "d1"]);
});

test("order: 날짜·마감일이 없는 완료 건은 완료일(doneAt)로 폴백, 취소 건은 취소일로 폴백", () => {
  const dated = taskOf({ id: "dated", date: "2026-12-05", doneAt: "2026-12-01" });
  const undated1 = taskOf({ id: "u1", doneAt: "2026-12-20" });
  const undated2 = taskOf({ id: "u2", doneAt: "2026-12-22" });
  const canceled = taskOf({ id: "cx", status: "취소", cancelAt: "2026-12-18" });
  same(order.taskSortDate(undated1), "2026-12-20");
  same(order.taskSortDate(canceled), "2026-12-18");
  same(order.taskSortDate(dated), "2026-12-05");
  eq(order.sortProjectTaskList([undated2, undated1, dated], "near").map((t) => t.id), ["dated", "u1", "u2"]);
  eq(order.sortProjectTaskList([undated2, undated1, dated], "far").map((t) => t.id), ["u2", "u1", "dated"]);
});

/* ───────────────────────── quick-create.ts ───────────────────────── */

test("quick-create: 새 할 일은 날짜를 비워 열고, 일정만 오늘로 채운다", () => {
  const taskBlank = qc.prefillQuickCreate({ tab: "task" }, "2026-12-26");
  same(taskBlank.date, "", "새 할 일 기본 날짜 없음");
  const taskExplicit = qc.prefillQuickCreate({ tab: "task", date: "2026-12-30" }, "2026-12-26");
  same(taskExplicit.date, "2026-12-30", "명시 날짜는 그대로");
  const eventDefault = qc.prefillQuickCreate({ tab: "event" }, "2026-12-26");
  same(eventDefault.date, "2026-12-26", "일정은 날짜 필수 → 오늘");
  const routineDefault = qc.prefillQuickCreate({ tab: "routine" }, "2026-12-26");
  same(routineDefault.date, "");
});

/* ───────────────────────── UI 소스 계약 ───────────────────────── */

test("소스: RichDocEditor — 체크 원클릭 노출·`/` 메뉴·노션 블록 14종·Ctrl/⌘+Enter 저장", () => {
  const src = read("src/components/editors/RichDocEditor.tsx");
  for (const label of ["본문", "제목1", "제목2", "제목3", "체크", "글머리 목록", "번호 목록", "토글", "인용", "강조", "코드", "표", "북마크", "구분선"]) {
    ok(src.includes(`label: "${label}"`), `블록 목록: ${label}`);
  }
  same(src.includes("data-doc-quick-todo"), true, "1줄 툴바에 체크 바로 노출");
  same(src.includes("☑ 체크"), true);
  same(src.includes("data-slash-menu"), true, "`/` 슬래시 메뉴");
  same(src.includes("data-slash-option={item.type}"), true);
  same(src.includes("slashOptions(slash.query)"), true, "검색어 필터");
  same(src.includes("onSaveRequest"), true, "즉시 저장 콜백");
  ok(/event\.key === "Enter" && \(event\.ctrlKey \|\| event\.metaKey\)/.test(src), "Ctrl/⌘+Enter");
  same(src.includes("data-doc-block-menu-toggle"), true, "블록 종류 드롭다운");
  same(src.includes("createPortal(menu, document.body)"), true, "가로 스크롤 툴바에서 잘리지 않게 body 포털로 띄우기");
  // 신규 블록 UI 조각
  for (const marker of ["data-toggle-arrow", "data-toggle-body", "data-code-language", "data-code-copy", "data-doc-table-scroll", "data-table-cell", "data-bookmark-url", "data-bookmark-card", "data-numbered-index"]) {
    same(src.includes(marker), true, marker);
  }
  // 마크다운 단축 입력
  same(src.includes("markdownShortcut(block, rawText.trim())"), true);
  ok(src.includes('"[]"') && src.includes('"[x]"') && src.includes('">>"') && src.includes('"###"'), "단축 입력 패턴");
  // 토글 자식은 노션 children 으로
  same(src.includes("childrenText"), true);
  // A124 링크 보호 유지
  same(src.includes('target="_blank" rel="noopener noreferrer"'), true);
  same(src.includes("sanitizeHref(span.href)"), true);
});

test("소스: DocView — 신규 블록 렌더 + todo 즉시 토글 onToggleTodo", () => {
  const src = read("src/components/editors/RichDocEditor.tsx");
  const view = src.slice(src.indexOf("export function DocView"));
  same(src.includes("onToggleTodo?: (blockId: string, nextChecked: boolean) => void"), true);
  same(view.includes("data-doc-view-todo"), true, "체크박스 버튼");
  same(view.includes("event.stopPropagation()"), true, "편집 모드 진입 방지");
  same(view.includes("onToggleTodo(block.id, !block.checked)"), true);
  same(view.includes("data-doc-view-toggle"), true);
  same(src.includes("data-doc-view-code"), true, "CodeBlockView 코드 블록");
  same(view.includes("data-doc-view-bookmark"), true);
  same(view.includes("data-doc-view-table"), true);
  same(src.includes("function CodeBlockView"), true);
  same(view.includes("numbers.get(block.id)"), true, "번호 목록");
  for (const rel of ["src/components/detail/TaskDetail.tsx", "src/components/detail/EventDetail.tsx"]) {
    const detail = read(rel);
    same(detail.includes("onToggleTodo={(blockId, nextChecked) =>"), true, `${rel}: 읽기 화면 체크 즉시 토글 연결`);
  }
});

test("소스: 상세 4화면 — 하단 `저장` 버튼 + Ctrl/⌘+Enter + 제목 Enter(IME 무시) + 토스트", () => {
  for (const rel of [
    "src/components/detail/ArchiveDetail.tsx",
    "src/components/detail/BinderDetail.tsx",
    "src/components/detail/TaskDetail.tsx",
    "src/components/detail/EventDetail.tsx",
  ]) {
    const src = read(rel);
    same(src.includes('data-detail-save="true"'), true, `${rel}: 저장 버튼`);
    ok(/aria-label=\{dirty \? "저장" : "저장됨"\}/.test(src), `${rel}: 저장/저장됨 라벨`);
    same(src.includes("onSaveRequest={() => void saveNow()}"), true, `${rel}: 본문 Ctrl/⌘+Enter`);
    same(src.includes('notify("저장됐어요", "success")'), true, `${rel}: 저장 완료 토스트`);
    same(src.includes('onEnter={() => void saveNow()}') || src.includes("void saveNow();"), true, `${rel}: 제목 Enter`);
    same(src.includes("isComposing") || src.includes("<SheetTitleInput"), true, `${rel}: 한글 IME 조합 무시(SheetTitleInput 가드 포함)`);
  }
  const sheet = read("src/components/editors/entry-sheet.tsx");
  same(sheet.includes("onEnter?: () => void"), true);
  same(sheet.includes("!event.nativeEvent.isComposing"), true);
});

test("소스: 편집 모달 — 제목 Enter·Ctrl/⌘+Enter 저장 일관성(제목 칸 IME 가드 포함)", () => {
  for (const rel of [
    "src/components/editors/ArchiveEditor.tsx",
    "src/components/editors/BinderEditor.tsx",
    "src/components/editors/RoutineEditor.tsx",
    "src/components/editors/ProjectCreateModal.tsx",
    "src/components/editors/QuickCreateModal.tsx",
  ]) {
    const src = read(rel);
    ok(/saveAndClose|void submit\(\)/.test(src), `${rel}: 저장 후 닫기/저장 동작`);
    same(src.includes("event.ctrlKey || event.metaKey"), true, `${rel}: Ctrl/⌘+Enter`);
  }
  for (const rel of ["src/components/editors/ArchiveEditor.tsx", "src/components/editors/BinderEditor.tsx", "src/components/editors/RoutineEditor.tsx", "src/components/editors/ProjectCreateModal.tsx"]) {
    same(read(rel).includes('onEnter={() => void saveAndClose()}'), true, `${rel}: 제목 Enter → 저장`);
  }
  same(read("src/components/editors/QuickCreateModal.tsx").includes("!e.nativeEvent.isComposing"), true);
});

test("소스: ProjectDrawer — 중복 정렬 버튼 없음, settings.projectTaskOrder 전달 유지 + 새 할 일 날짜 비움", () => {
  const drawer = read("src/components/projects/ProjectDrawer.tsx");
  same(drawer.includes("TASK_DATE_ORDER_LABELS"), false, "서랍 안 정렬 버튼 없음");
  same(drawer.includes("근처는") || drawer.includes("먼 날짜순"), false);
  same(drawer.includes("settings.projectTaskOrder"), true, "프로젝트 탭 설정의 정렬 방향을 그대로 사용");
  same(/onNewTask\(\{[\s\S]{0,400}date: undefined/.test(drawer), true, "새 할 일은 날짜 비워 열기");
});

test("소스: 설정 문구 — 미진행과 완료 항목 모두 같은 정렬 순서 안내", () => {
  const settings = read("src/components/SettingsDialog.tsx");
  same(settings.includes("미진행과 완료 항목 모두 이 순서(예정·방문일 → 마감일 → 완료일 기준)로 놓입니다."), true);
  same(settings.includes("완료한 기록은 어느 쪽을 골라도 항상 아래에 최근 것부터 쌓입니다."), false);
});

test("소스: 프로젝트·루틴 카드 — `숨김` 글자 없이 자물쇠 아이콘만(접근성 라벨·툴팁 유지)", () => {
  const toggle = read("src/components/common/HiddenToggle.tsx");
  same(toggle.includes("iconOnly?: boolean"), true);
  same(toggle.includes("{iconOnly ? null : \"숨김\"}"), true);
  same(toggle.includes('aria-label={ariaLabel ?? (pressed ? "숨김 해제" : "숨김")}'), true);
  const projects = read("src/components/projects/ProjectsTab.tsx");
  ok((projects.match(/<HiddenToggle[\s\S]{0,400}?iconOnly/g) ?? []).length >= 2, "프로젝트 카드 + 루틴 카드에 iconOnly");
  const cardAt = projects.indexOf("data-routine-now");
  ok(cardAt > 0 && /data-routine-now[\s\S]{0,220}?iconOnly/.test(projects), "루틴 카드 자물쇠 아이콘만");
  ok(/pressed=\{!!project\.hidden\}[\s\S]{0,200}?iconOnly/.test(projects), "프로젝트 카드 자물쇠 아이콘만");
});

test("소스: QuickCreateModal — 칩 줄 제거, 일시 옆 `자동 채우기` 버튼 + 토스트, 기본 날짜 없음", () => {
  const src = read("src/components/editors/QuickCreateModal.tsx");
  same(src.includes("data-quick-natural-chips"), false, "읽은 힌트 칩 줄 제거");
  same(src.includes("data-quick-natural-autofill"), true);
  same(src.includes("자동 채우기"), true);
  same(src.includes("const applyAllNaturalHints"), true);
  same(src.includes("naturalHints.forEach((hint) => applyNaturalHint(hint))"), true);
  same(src.includes('notify("제목에서 읽은 내용을 채웠어요", "success")'), true);
  ok(/일시[\s\S]{0,400}data-quick-natural-autofill/.test(src), "일시 라벨 옆에 버튼");
});

test("소스: 금지 은어 없음 · 신규 고정 text-[Npx] 없음 (A126 변경 범위)", () => {
  const files = [
    "src/components/editors/RichDocEditor.tsx",
    "src/components/common/HiddenToggle.tsx",
    "src/components/detail/TaskDetail.tsx",
    "src/components/detail/EventDetail.tsx",
    "src/components/detail/ArchiveDetail.tsx",
    "src/components/detail/BinderDetail.tsx",
    "src/lib/doc.ts",
    "src/lib/order.ts",
    "src/components/editors/QuickCreateModal.tsx",
  ];
  for (const rel of files) {
    const src = read(rel);
    same(/text-\[\d+(\.\d+)?px\]/.test(src), false, `${rel}: 고정 px 없음`);
    same(/일코/.test(src), false, `${rel}: 금지 은어 없음`);  }
});

console.log(`\nA126 tests: ${passed} passed, ${failures.length} failed · assertions ${assertions}`);
if (failures.length > 0) process.exit(1);
