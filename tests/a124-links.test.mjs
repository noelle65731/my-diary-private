/**
 * A124: 링크 오류 전체 수정 — 단위 테스트
 *  - richtext.ts: 서식+링크 왕복, 괄호/쿼리/해시 URL, 양방향 표기, 맨 URL 자동 링크, 위험 스킴 차단
 *  - doc.ts: 서식+링크 왕복(`**[글](url)**` · `[**글**](url)`), blockPayload ↔ blockFromNotion
 *  - notion-map.ts: rich_text 읽기/쓰기 왕복, QuickCreate dday + 링크 동시 보존, memoRich undefined 폴백
 *  - task-duplicate.ts: 복사 시 memoRich 링크·dday 표시 보존
 *  - UI 소스 계약: + 알림 토글 하단 칩 줄, InlineMemo 읽기/편집, MemoEditor 링크 버튼, MiniWindow 링크 보존 등
 *
 * 실행:
 *   npx tsc src/lib/richtext.ts src/lib/doc.ts src/lib/dday.ts src/lib/notion-map.ts src/lib/notion.ts \
 *     src/lib/types.ts src/lib/date.ts src/lib/quick-create.ts src/lib/task-duplicate.ts src/lib/archive-form.ts \
 *     --outDir .test-build --rootDir src --target es2022 --module commonjs --moduleResolution node --skipLibCheck --esModuleInterop
 *   node tests/a124-links.test.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const B = (name) => require(path.resolve(".test-build/lib", `${name}.js`));

const rt = B("richtext");
const doc = B("doc");
const dday = B("dday");
const nm = B("notion-map");
const qc = B("quick-create");
const dup = B("task-duplicate");
const dateLib = B("date");
const picker = B("priority-picker");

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

const stripHrefOf = (spans) =>
  spans.map((s) => {
    const { href, ...rest } = s;
    return rest;
  });

/* ───────────────────────── richtext.ts ───────────────────────── */

test("richtext: [글자](주소) 기본 링크 파싱", () => {
  const spans = rt.spansFromMarkdown("[노션 링크](https://www.notion.so) 읽기");
  same(spans[0].text, "노션 링크");
  same(spans[0].href, "https://www.notion.so");
  same(spans[1].text, " 읽기");
  same(spans[1].href, undefined);
});

test("richtext: 괄호가 든 URL·쿼리·해시를 끝까지 읽는다", () => {
  const url = "https://ko.wikipedia.org/wiki/마케팅_(경영)?a=1&b=2#section";
  const spans = rt.spansFromMarkdown(`[위키](${url}) 끝`);
  same(spans[0].href, url);
  same(spans[0].text, "위키");
  same(spans[1].text, " 끝");
});

test("richtext: 양방향 표기(**[글](url)** & [**글**](url))가 같은 bold+href 로 읽힌다", () => {
  const a = rt.spansFromMarkdown("**[굵은 링크](https://a.com)**");
  const b = rt.spansFromMarkdown("[**굵은 링크**](https://a.com)");
  eq(a, [{ text: "굵은 링크", bold: true, href: "https://a.com" }]);
  eq(a, b);
});

test("richtext: 서식(bold/italic/underline/strike/code)+href 왕복 무손실", () => {
  const url = "https://example.com/a_(b)?x=1#h";
  for (const flag of ["bold", "italic", "underline", "strike", "code"]) {
    const spans = [{ text: "글자", [flag]: true, href: url }];
    const md = rt.markdownOfSpans(spans);
    const back = rt.spansFromMarkdown(md);
    same(back.length, 1, `${flag} 왕복 스팬 수`);
    same(back[0].href, url, `${flag} href`);
    same(back[0][flag], true, `${flag} 서식`);
    same(back[0].text, "글자");
  }
});

test("richtext: 굵게+기울임+밑줄+링크 조합도 왕복에서 살아남는다", () => {
  const spans = [{ text: "조합", bold: true, italic: true, underline: true, href: "https://a.com" }];
  const back = rt.spansFromMarkdown(rt.markdownOfSpans(spans));
  same(back.length, 1);
  same(back[0].bold, true);
  same(back[0].italic, true);
  same(back[0].underline, true);
  same(back[0].href, "https://a.com");
});

test("richtext: 여러 스팬·줄바꿈이 섞여도 왕복 텍스트와 링크가 보존된다", () => {
  const spans = [
    { text: "첫 줄 " },
    { text: "굵게", bold: true },
    { text: "\n둘째 " },
    { text: "링크", href: "https://www.notion.so" },
    { text: " 끝" },
  ];
  const back = rt.spansFromMarkdown(rt.markdownOfSpans(spans));
  same(rt.plainOfSpans(back), "첫 줄 굵게\n둘째 링크 끝");
  same(back.find((s) => s.text === "링크")?.href, "https://www.notion.so");
  same(back.find((s) => s.text === "굵게")?.bold, true);
});

test("richtext: 이스케이프한 *, `, [ ] 글자가 서식으로 오인되지 않는다", () => {
  const spans = [{ text: "a*b_c`d[e]", bold: true }];
  const back = rt.spansFromMarkdown(rt.markdownOfSpans(spans));
  eq(back, spans);
});

test("richtext: 서식 없는 앞뒤 공백은 표식 밖에 두고 다시 읽어도 글자가 유지된다", () => {
  const md = rt.markdownOfSpans([{ text: " 보통 ", bold: true }]);
  same(md.startsWith(" "), true);
  same(rt.plainOfSpans(rt.spansFromMarkdown(md)), " 보통 ");
});

test("richtext: javascript: 링크는 파싱 단계에서 링크로 만들지 않는다", () => {
  const spans = rt.spansFromMarkdown("[위험](javascript:alert(1))");
  same(spans.some((s) => s.href), false);
  same(rt.plainOfSpans(spans), "[위험](javascript:alert(1))");
});

test("richtext: sanitizeHref — 허용 스킴만 통과, 위험 스킴·빈 주소 차단", () => {
  same(rt.sanitizeHref("https://www.notion.so/x"), "https://www.notion.so/x");
  same(rt.sanitizeHref("http://example.com"), "http://example.com");
  same(rt.sanitizeHref("mailto:abc@example.com"), "mailto:abc@example.com");
  same(rt.sanitizeHref("tel:+82-10-1234-5678"), "tel:+82-10-1234-5678");
  same(rt.sanitizeHref("javascript:alert(1)"), null);
  same(rt.sanitizeHref("JavaScript:alert(1)"), null);
  same(rt.sanitizeHref("data:text/html,<script>alert(1)</script>"), null);
  same(rt.sanitizeHref("vbscript:msgbox(1)"), null);
  same(rt.sanitizeHref("https://"), null);
  same(rt.sanitizeHref("   "), null);
});

test("richtext: 스킴 없는 www./도메인 주소는 https:// 를 붙여 살린다", () => {
  same(rt.sanitizeHref("www.naver.com"), "https://www.naver.com");
  same(rt.sanitizeHref("example.com/path?a=1"), "https://example.com/path?a=1");
  same(rt.normalizeUrlInput("naver.com"), "https://naver.com");
  same(rt.normalizeUrlInput("https://"), null);
});

test("richtext: normalizeSpans — 같은 서식+href 만 합치고 주소가 다르면 나눈다", () => {
  const merged = rt.normalizeSpans([
    { text: "a", href: "https://a.com" },
    { text: "b", href: "https://a.com" },
    { text: "c", href: "https://b.com" },
  ]);
  same(merged.length, 2);
  same(merged[0].text, "ab");
  same(merged[1].text, "c");
});

test("richtext: editableMemo 는 memoRich 를 마크다운으로, 링크를 유지한다", () => {
  const item = {
    memo: "메모 링크",
    memoRich: [{ text: "메모 " }, { text: "링크", href: "https://www.notion.so", bold: true }],
  };
  const md = rt.editableMemo(item);
  same(md, "메모 [**링크**](https://www.notion.so)");
  same(rt.spansFromMarkdown(md).find((s) => s.href)?.href, "https://www.notion.so");
});

test("richtext: stripDdayFlag + withDdayFlag 를 거쳐도 href 가 보존된다", () => {
  const raw = "메모 [노션](https://www.notion.so)\ndday:1";
  const stripped = dday.stripDdayFlag(raw);
  same(stripped.includes("dday"), false);
  const again = dday.withDdayFlag(stripped, true);
  const spans = rt.spansFromMarkdown(again);
  same(spans.find((s) => s.href)?.href, "https://www.notion.so");
  same(spans.some((s) => s.text.includes("dday:1")), true);
  same(dday.hasDdayFlag(rt.plainOfSpans(spans)), true);
});

test("richtext: 빈 메모에도 withDdayFlag 는 dday:0 / dday:1 규칙을 지킨다", () => {
  same(dday.withDdayFlag("", false), "dday:0");
  same(dday.withDdayFlag("", true), "dday:1");
  same(dday.stripDdayFlag("dday:0"), "");
});

test("linkifyText: https/http/www 맨 URL 을 링크 조각으로 나눈다", () => {
  const pieces = rt.linkifyText("참고 https://example.com/a 그리고 http://b.com 와 www.naver.com 끝");
  const links = pieces.filter((p) => p.href).map((p) => [p.text, p.href]);
  eq(links, [
    ["https://example.com/a", "https://example.com/a"],
    ["http://b.com", "http://b.com"],
    ["www.naver.com", "https://www.naver.com"],
  ]);
  same(pieces.map((p) => p.text).join(""), "참고 https://example.com/a 그리고 http://b.com 와 www.naver.com 끝");
});

test("linkifyText: 문장 끝 구두점을 주소에서 뗀다", () => {
  const pieces = rt.linkifyText("여기 https://example.com. 참고 https://a.com, https://b.com; https://c.com!");
  const links = pieces.filter((p) => p.href).map((p) => p.text);
  eq(links, ["https://example.com", "https://a.com", "https://b.com", "https://c.com"]);
});

test("linkifyText: 짝이 맞는 괄호는 주소에 남기고, 짝 안 맞는 닫는 괄호는 뗀다", () => {
  const wiki = rt.linkifyText("(see https://ko.wikipedia.org/wiki/마케팅_(경영))");
  same(wiki.find((p) => p.href)?.href, "https://ko.wikipedia.org/wiki/마케팅_(경영)");
  same(wiki.map((p) => p.text).join(""), "(see https://ko.wikipedia.org/wiki/마케팅_(경영))");
  const wrapped = rt.linkifyText("(https://example.com)");
  same(wrapped.find((p) => p.href)?.text, "https://example.com");
  same(wrapped[wrapped.length - 1].text, ")");
});

test("linkifyText: URL 이 없는 글·위험한 글은 링크를 만들지 않는다", () => {
  eq(rt.linkifyText("그냥 문장입니다"), [{ text: "그냥 문장입니다" }]);
  eq(rt.linkifyText("javascript:alert(1)"), [{ text: "javascript:alert(1)" }]);
  eq(rt.linkifyText("www."), [{ text: "www." }]);
});

test("linkifyText/richtext: 링크 안의 또 다른 링크·빈 주소는 만들지 않는다", () => {
  same(rt.spansFromMarkdown("[빈]()").some((s) => s.href), false);
  same(rt.spansFromMarkdown("[빈](https://)").some((s) => s.href), false);
});

test("insertLinkMarkdown: 선택 글자에 링크를 씌우고 글자 부분을 선택한다", () => {
  const value = "여기 노션 링크 입니다";
  const start = value.indexOf("노션");
  const end = start + 5;
  const out = rt.insertLinkMarkdown(value, start, end, "https://www.notion.so");
  same(out.applied, true);
  same(out.text, "여기 [노션 링크](https://www.notion.so) 입니다");
  same(out.text.slice(out.selectionStart, out.selectionEnd), "노션 링크");
});

test("insertLinkMarkdown: 선택이 없으면 [링크](주소) 를 넣고 '링크'를 선택해 바로 이름을 바꾸게", () => {
  const out = rt.insertLinkMarkdown("메모 ", 3, 3, "naver.com");
  same(out.applied, true);
  same(out.text, "메모 [링크](https://naver.com)");
  same(out.text.slice(out.selectionStart, out.selectionEnd), "링크");
});

test("insertLinkMarkdown: 선택한 글자가 URL 이면 그 URL 을 글자로 쓴다", () => {
  const value = "https://example.com";
  const out = rt.insertLinkMarkdown(value, 0, value.length, "https://example.com");
  same(out.text, "[https://example.com](https://example.com)");
});

test("insertLinkMarkdown: javascript: 주소는 적용하지 않는다", () => {
  const out = rt.insertLinkMarkdown("메모", 0, 0, "javascript:alert(1)");
  same(out.applied, false);
  same(out.text, "메모");
});

test("wrapSelection: 굵게·기울임·취소선 표식을 씌우고 안쪽 글자를 선택한다", () => {
  const bold = rt.wrapSelection("hello", 0, 5, "bold");
  same(bold.text, "**hello**");
  same(bold.text.slice(bold.selectionStart, bold.selectionEnd), "hello");
  const strike = rt.wrapSelection("x", 0, 1, "strike");
  same(strike.text, "~~x~~");
  const italic = rt.wrapSelection("x", 0, 1, "italic");
  same(italic.text, "*x*");
});

/* ───────────────────────── doc.ts ───────────────────────── */

test("doc: **[글](url)**와 [**글**](url) 모두 bold+href 로 읽는다", () => {
  const a = doc.docFromMarkdown("**[굵은 링크](https://a.com)**").blocks[0].spans;
  const b = doc.docFromMarkdown("[**굵은 링크**](https://a.com)").blocks[0].spans;
  eq(a, [{ text: "굵은 링크", bold: true, href: "https://a.com" }]);
  eq(a, b);
});

test("doc: spansToMarkdown → docFromMarkdown 왕복에서 서식+href 가 모두 보존된다", () => {
  const url = "https://ko.wikipedia.org/wiki/마케팅_(경영)?a=1&b=2#sec";
  for (const flag of ["bold", "italic", "underline", "strike"]) {
    const spans = [{ text: "글자", [flag]: true, href: url }];
    const md = doc.spansToMarkdown(spans);
    const back = doc.docFromMarkdown(md).blocks[0].spans;
    same(back.length, 1, flag);
    same(back[0].href, url, `${flag} href`);
    same(back[0][flag], true, `${flag} 서식`);
  }
});

test("doc: 색이 있는 스팬도 href 를 잃지 않는다(spansToMarkdown → docFromMarkdown)", () => {
  const md = doc.spansToMarkdown([{ text: "파랑 링크", color: "blue", href: "https://a.com" }]);
  const back = doc.docFromMarkdown(md).blocks[0].spans;
  same(back[0].href, "https://a.com");
  same(back[0].text, "파랑 링크");
});

test("doc: docToMarkdown → docFromMarkdown 전체 문서 왕복에서 링크·서식이 보존된다", () => {
  const model = {
    stamp: { weather: null, mood: null },
    blocks: [
      {
        id: "b1",
        type: "paragraph",
        spans: [
          { text: "보통 " },
          { text: "굵은링크", bold: true, href: "https://www.notion.so" },
          { text: " 그리고 " },
          { text: "www.naver.com", underline: true, href: "www.naver.com" },
        ],
      },
      { id: "b2", type: "quote", spans: [{ text: "인용 링크", italic: true, href: "https://a.com" }], tone: "gray" },
      { id: "b3", type: "todo", spans: [{ text: "체크 링크", strike: true, href: "https://b.com" }], checked: true },
      { id: "b4", type: "bullet", spans: [{ text: "목록 링크", href: "https://c.com" }] },
    ],
  };
  const back = doc.docFromMarkdown(doc.docToMarkdown(model));
  same(back.blocks.length, 4);
  same(back.blocks[0].spans.find((s) => s.text === "굵은링크")?.href, "https://www.notion.so");
  same(back.blocks[0].spans.find((s) => s.text === "굵은링크")?.bold, true);
  same(back.blocks[0].spans.find((s) => s.text === "www.naver.com")?.href, "www.naver.com");
  same(back.blocks[0].spans.find((s) => s.text === "www.naver.com")?.underline, true);
  same(back.blocks[1].spans[0].href, "https://a.com");
  same(back.blocks[1].spans[0].italic, true);
  same(back.blocks[2].type, "todo");
  same(back.blocks[2].checked, true);
  same(back.blocks[2].spans[0].href, "https://b.com");
  same(back.blocks[2].spans[0].strike, true);
  same(back.blocks[3].spans[0].href, "https://c.com");
});

test("doc: blockPayload ↔ blockFromNotion 왕복에서 href·bold·color·background 가 보존된다", () => {
  const block = {
    id: "x",
    type: "paragraph",
    spans: [
      { text: "굵은 링크", bold: true, href: "https://a.com", color: "blue" },
      { text: " 형광 ", background: "yellow" },
      { text: "기울임 링크", italic: true, href: "https://b.com/x_(y)" },
    ],
  };
  const payload = doc.blockPayload(block);
  const back = doc.blockFromNotion(payload);
  const spans = back.spans;
  same(spans.find((s) => s.text === "굵은 링크").href, "https://a.com");
  same(spans.find((s) => s.text === "굵은 링크").bold, true);
  same(spans.find((s) => s.text === "굵은 링크").color, "blue");
  same(spans.find((s) => s.text === " 형광 ").background, "yellow");
  same(spans.find((s) => s.text === "기울임 링크").href, "https://b.com/x_(y)");
});

test("doc: Notion 이 text.link.url 에만 링크를 넣은 경우도 href 로 읽는다", () => {
  const back = doc.blockFromNotion({
    id: "n",
    type: "paragraph",
    paragraph: {
      rich_text: [
        { plain_text: "노션 링크", text: { content: "노션 링크", link: { url: "https://www.notion.so" } }, annotations: { bold: true } },
      ],
    },
  });
  same(back.spans[0].href, "https://www.notion.so");
  same(back.spans[0].bold, true);
});

test("doc: 이스케이프한 별표·대괄호가 서식으로 오인되지 않는다", () => {
  const md = doc.spansToMarkdown([{ text: "a*b[1]", bold: true }]);
  const back = doc.docFromMarkdown(md).blocks[0].spans;
  eq(back, [{ text: "a*b[1]", bold: true }]);
});

/* ───────────────────────── notion-map.ts ───────────────────────── */

const pageOf = (props) => ({ id: "p1", url: "https://notion.so/p1", properties: props });
const titleProp = (text) => ({ title: [{ plain_text: text, text: { content: text } }] });
const richProp = (items) => ({
  rich_text: items.map((it) => ({
    plain_text: it.text,
    text: { content: it.text, ...(it.link ? { link: { url: it.link } } : {}) },
    ...(it.href ? { href: it.href } : {}),
    ...(it.annotations ? { annotations: it.annotations } : {}),
  })),
});

test("notion-map: buildProperties — memoRich 의 서식+href 가 link.url·annotations 로 쓰인다", () => {
  const out = nm.buildProperties("projects", {
    memo: "굵은 링크",
    memoRich: [{ text: "굵은 링크", bold: true, href: "https://www.notion.so" }],
  });
  const item = out["기타"].rich_text[0];
  same(item.text.link.url, "https://www.notion.so");
  same(item.annotations.bold, true);
  same(item.text.content, "굵은 링크");
});

test("notion-map: 위험한 스킴은 노션으로 쓰지 않는다", () => {
  const out = nm.buildProperties("projects", {
    memo: "위험",
    memoRich: [{ text: "위험", href: "javascript:alert(1)" }],
  });
  same(out["기타"].rich_text[0].text.link, undefined);
  same(out["기타"].rich_text[0].text.content, "위험");
});

test("notion-map: mappers.projects — text.link.url 만 있는 rich_text 도 memoRich href 로 읽는다", () => {
  const task = nm.mappers.projects(
    pageOf({
      제목: titleProp("할 일"),
      기타: richProp([{ text: "노션 링크", link: "https://www.notion.so", annotations: { bold: true } }]),
    }),
  );
  same(task.memo, "노션 링크");
  same(task.memoRich[0].href, "https://www.notion.so");
  same(task.memoRich[0].bold, true);
});

test("notion-map: mappers.projects — www. 만 있는 href 도 잃지 않는다", () => {
  const task = nm.mappers.projects(
    pageOf({
      제목: titleProp("할 일"),
      기타: richProp([{ text: "네이버", link: "www.naver.com" }]),
    }),
  );
  same(task.memoRich[0].href, "www.naver.com");
});

test("notion-map: QuickCreate dday+링크가 memoRich·memo 양쪽에 함께 보존된다", () => {
  /* A124 QuickCreateModal.submit 과 같은 순서: withDdayFlag → spansFromMarkdown → plainOfSpans */
  const memo = "안내 [공지](https://www.notion.so)";
  const memoWithFlag = dday.withDdayFlag(memo, true);
  const memoSpans = rt.spansFromMarkdown(memoWithFlag);
  const finalMemo = rt.plainOfSpans(memoSpans);
  const out = nm.buildProperties("projects", { memo: finalMemo, memoRich: memoSpans });
  const items = out["기타"].rich_text;
  same(items.some((it) => it.text.link?.url === "https://www.notion.so"), true);
  same(items.map((it) => it.text.content).join(""), "안내 공지\ndday:1");
  const back = nm.mappers.projects(pageOf({ 제목: titleProp("할 일"), 기타: out["기타"] }));
  same(back.memo, "안내 공지\ndday:1");
  same(back.memoRich.find((s) => s.href)?.href, "https://www.notion.so");
  same(dday.hasDdayFlag(back.memo), true);
});

test("notion-map: memoRich 가 undefined 로 들어오면 평문 memo 로 쓴다", () => {
  const out = nm.buildProperties("projects", { memo: "평문 메모", memoRich: undefined });
  same(out["기타"].rich_text.length, 1);
  same(out["기타"].rich_text[0].text.content, "평문 메모");
});

/* ───────────────────────── task-duplicate.ts ───────────────────────── */

const taskFixture = (over = {}) => ({
  id: "t1",
  url: "",
  title: "체험단 마감",
  icon: null,
  hidden: false,
  trash: false,
  favorite: false,
  memo: "안내 [노션 링크](https://www.notion.so)\ndday:1",
  memoRich: [
    { text: "안내 " },
    { text: "노션 링크", bold: true, href: "https://www.notion.so" },
    { text: "\ndday:1" },
  ],
  sort: null,
  projectIds: ["p1"],
  createdAt: "",
  updatedAt: "",
  extra: [],
  kind: "할 일",
  category: "체험단",
  status: "진행 중",
  date: "2026-12-26",
  startTime: null,
  endTime: null,
  due: "2026-12-27",
  dueTime: null,
  doneAt: null,
  checkedAt: null,
  urgent: false,
  important: false,
  history: false,
  waitFor: "",
  waitNote: "",
  cancelReason: "",
  cancelAt: null,
  repeatGroupId: "",
  ...over,
});

test("task-duplicate: 그대로 복사 시 memoRich 의 링크 서식과 dday:1 이 보존된다", () => {
  const payload = dup.duplicatePayloadFromTask(taskFixture());
  same(payload.memo, "안내 노션 링크\ndday:1");
  same(payload.memoRich.find((s) => s.href)?.href, "https://www.notion.so");
  same(payload.memoRich.find((s) => s.href)?.bold, true);
  same(payload.memoRich.some((s) => s.text.includes("dday:1")), true);
});

test("task-duplicate: 수정해서 복사 초안은 링크 마크다운을 유지하고 dday 표시를 글자로 새지 않게 한다", () => {
  const draft = dup.copyDraftFromTask(taskFixture());
  same(draft.memo, "안내 [**노션 링크**](https://www.notion.so)");
  same(draft.memo.includes("dday:"), false);
  same(draft.dday, true);
});

test("task-duplicate: dday 표시가 없던 마감 있는 할 일은 복사 초안에서 dday 기본 켜짐", () => {
  const draft = dup.copyDraftFromTask(taskFixture({ memo: "메모만", memoRich: [{ text: "메모만" }] }));
  same(draft.memo, "메모만");
  same(draft.dday, true);
  const payload = dup.duplicatePayloadFromTask(taskFixture({ memo: "메모만", memoRich: [{ text: "메모만" }] }));
  same(payload.memo, "메모만");
  same(payload.memo.includes("dday:"), false);
});

test("quick-create: prefill 이 dday 값을 초안에서 이어받는다", () => {
  const pre = qc.prefillQuickCreate({ tab: "task", title: "복사", memo: "메모", dday: true }, "2026-12-25");
  same(pre.dday, true);
  same(pre.memo, "메모");
  const off = qc.prefillQuickCreate({ tab: "task", title: "새 일" }, "2026-12-25");
  same(off.dday, false);
});

/* ───────────────────────── UI 소스 계약 ───────────────────────── */

test("소스: TaskDetail·EventDetail 메모는 InlineMemo 로 읽기(링크) → 편집 툴바", () => {
  for (const rel of ["src/components/detail/TaskDetail.tsx", "src/components/detail/EventDetail.tsx"]) {
    const src = read(rel);
    same(/<InlineMemo[\s\S]*?active=\{memoEditing\}/.test(src), true, `${rel}: InlineMemo 재연결`);
    same(src.includes("accent=\"task\"") || src.includes("accent=\"event\""), true, `${rel}: 도메인 포커스 색`);
    same(src.includes("wrapMemoSelection"), false, `${rel}: 옛 textarea 단축키 제거`);
  }
});

test("소스: InlineMemo 읽기 모드는 <button> 이 아니라 div role=button + <a> 가드", () => {
  const src = read("src/components/editors/MemoField.tsx");
  same(src.includes("data-inline-memo-view=\"true\""), true);
  same(/role=\"button\"[\s\S]{0,500}closest\(\"a\"\)/.test(src), true);
  const readBranch = src.slice(src.indexOf("export function InlineMemo"));
  same(readBranch.includes("<button"), false, "읽기 모드에는 <button> 이 없어야 합니다(안의 <a> 가 눌리려면)");
  ok(readBranch.indexOf("role=\"button\"") < readBranch.indexOf("<RichText"), true);
  same(/const shown = stripDdayFlag\(value\)/.test(src), true);
  same(/whitespace-pre-wrap/.test(read("src/components/common/rich.tsx")), true, "읽기 모드는 줄 수 제한 없이 전체 표시");
});

test("소스: MemoEditor — B/I/U/S/코드/🔗 링크 버튼 + URL 선택 시 자동 prefill", () => {
  const src = read("src/components/editors/MemoField.tsx");
  for (const kind of ["bold", "italic", "underline", "strike", "code", "link"]) {
    same(src.includes(`data-memo-format="${kind}"`), true, `${kind} 버튼`);
  }
  same(src.includes("🔗 링크"), true);
  same(src.includes("isUrlLike(selected)"), true);
  same(src.includes("insertLinkMarkdown"), true);
  same(src.includes("border-2 border-paper-300"), true, "2px 테두리");
  same(src.includes("focus:border-[#00492C]") && src.includes("focus:border-[#F7C600]"), true);
});

test("소스: QuickCreateModal — MemoEditor 연결·dday 표시를 스팬에 함께 반영·Ctrl+Enter 유지", () => {
  const src = read("src/components/editors/QuickCreateModal.tsx");
  same(src.includes("<MemoEditor"), true);
  same(src.includes("const memoWithFlag = withDdayFlag(memo, canDday && ddayOn);"), true);
  same(src.includes("const memoSpans = spansFromMarkdown(memoWithFlag);"), true);
  same(src.includes("setDdayOn(pre.dday)"), true);
  same(src.includes("onSubmit={() => void submit()}"), true);
});

test("소스: MiniWindow — 편집 초안을 editableMemo 로 시작해 기존 memoRich 링크 보존", () => {
  const src = read("src/components/MiniWindow.tsx");
  same(src.includes("stripDdayFlag(editableMemo(item))"), true);
  same(src.includes("stripDdayFlag(editableMemo(ev))"), true);
  same(src.includes("stripDdayFlag(editableMemo(task))"), true);
  same(src.includes("stripDdayFlag(editableMemo(found))"), true);
  const legacyDraft = src.match(/\?\? stripDdayFlag\((task|ev|found|item)\.memo\)/g) ?? [];
  same(legacyDraft.length, 0, "평문 memo 로 초안을 시작하는 곳이 남아 있으면 링크가 사라집니다");
  same(src.includes("withDdayFlag(draft, keepDday)"), true);
  same(src.includes("memoRich: spans"), true);
});

test("소스: TaskDetail·EventDetail 내용(DocView)은 <button> 중첩 없이 div 로만 연다", () => {
  for (const rel of ["src/components/detail/TaskDetail.tsx", "src/components/detail/EventDetail.tsx"]) {
    const src = read(rel);
    same(src.includes("<button") && /<button[^>]*>\s*<DocView/.test(src), false, `${rel}: button 안 DocView`);
    same(/data-doc-view-trigger="true"[\s\S]{0,500}closest\("a"\)/.test(src), true, `${rel}: 링크 클릭 가드`);
  }
  const rich = read("src/components/editors/RichDocEditor.tsx");
  same(rich.includes("target=\"_blank\" rel=\"noopener noreferrer\""), true);
  same(rich.includes("sanitizeHref(span.href)"), true);
  same(rich.includes("options.autoLink"), true);
  same(rich.includes("event.stopPropagation()"), true);
  same(/spansToHtml\(block\.spans, \{ autoLink: true \}\)/.test(rich), true);
});

test("소스: RichText — 맨 URL 자동 링크는 코드 스팬·links={false} 에서 끄고, 코드는 먼저 분기", () => {
  const src = read("src/components/common/rich.tsx");
  const codeIndex = src.indexOf("else if (span.code)");
  const autoIndex = src.indexOf("linkifyText(span.text)");
  ok(codeIndex >= 0 && autoIndex > codeIndex, "코드 스팬이 자동 링크 분기보다 먼저");
  same(src.includes("sanitizeHref(span.href)"), true);
  same(src.includes("target=\"_blank\""), true);
  same(src.includes("rel=\"noopener noreferrer\""), true);
  same(src.includes("stripDdayFlag(span.text)"), false, "스팬마다 stripDdayFlag 를 쓰면 링크 앞 공백까지 잘립니다");
  same(/dday:\[ \\t\]\*\[01\]/.test(src), true, "dday 줄만 정확히 제거(공백 보존)");
});

test("소스: TaskRow — 링크가 풀리지 않도록 links={false} 제거 + 메모는 <button> 밖", () => {
  const src = read("src/components/projects/TaskRow.tsx");
  same(src.includes("links={false}"), false);
  const memoIndex = src.indexOf("<RichText");
  const buttonClose = src.indexOf("</button>", src.indexOf("<button type=\"button\" onClick={onOpen}"));
  ok(buttonClose > 0 && memoIndex > buttonClose, "메모의 RichText 가 상세 열기 버튼 바깥에 있어야 링크를 눌러 열 수 있습니다");
});

test("소스: ArchiveDetail — 위험 스킴·빈 https:// 는 열기 링크를 만들지 않는다", () => {
  const src = read("src/components/detail/ArchiveDetail.tsx");
  same(src.includes("const openLinkHref = sanitizeHref(draft.link);"), true);
  same(src.includes("{draft.link.trim() && openLinkHref ? ("), true);
});

test("소스: + 알림 토글은 하단 점선 칩 줄, 알림 설정 패널은 일시 바로 아래", () => {
  const task = read("src/components/detail/TaskDetail.tsx");
  const ev = read("src/components/detail/EventDetail.tsx");
  const qcSrc = read("src/components/editors/QuickCreateModal.tsx");
  for (const [name, src, attr] of [
    ["TaskDetail", task, "data-task-alarm-toggle"],
    ["EventDetail", ev, "data-event-alarm-toggle"],
    ["QuickCreateModal", qcSrc, "data-quickcreate-alarm-toggle"],
  ]) {
    const toggleIndex = src.indexOf(attr);
    const bodyChip = src.lastIndexOf("+ 내용(본문)");
    ok(toggleIndex > 0 && bodyChip > toggleIndex, `${name}: + 알림 토글이 칩 줄에서 + 내용(본문)보다 앞(같은 줄)에 있어야 합니다`);
    ok(toggleIndex > src.indexOf("showAlarm ? ("), `${name}: 토글은 펼침 패널보다 뒤(하단)에 있어야 합니다`);
  }
  same(/showAlarm \? \(\s*<div className="rounded-xl border border-paper-300 bg-paper-50 p-2\.5">\s*<ReminderField[\s\S]{0,200}resource="projects"/.test(task), true, "TaskDetail 알림 패널");
  same(/showAlarm \? \(\s*<div className="rounded-xl border border-paper-300 bg-paper-50 p-2\.5">\s*<ReminderField[\s\S]{0,200}resource="calendar"/.test(ev), true, "EventDetail 알림 패널");
  same(/showAlarm \? \(\s*<div className="space-y-2 rounded-xl border border-paper-300 bg-paper-50 p-2\.5/.test(qcSrc), true, "QuickCreate 알림 패널");
  same(/data-task-alarm-toggle[\s\S]{0,400}\+ 알림[\s\S]{0,600}\+ 내용\(본문\)/.test(task), true, "TaskDetail 칩 줄 순서");
  same(/data-event-alarm-toggle[\s\S]{0,400}\+ 알림[\s\S]{0,600}\+ 내용\(본문\)/.test(ev), true, "EventDetail 칩 줄 순서");
  same(/data-quickcreate-alarm-toggle[\s\S]{0,400}\+ 알림[\s\S]{0,700}\+ 반복/.test(qcSrc), true, "QuickCreate 칩 줄 순서");
});

test("소스: TaskDetail `+ 세부 속성` 은 extra 가 있을 때만 — 빈 회색 박스·무동작 버튼 제거", () => {
  const src = read("src/components/detail/TaskDetail.tsx");
  same(src.includes("{showExtra && draft.extra.length > 0 ? ("), true, "섹션도 extra 가 있을 때만");
  same(/\{draft\.extra\.length > 0 \? \(\s*<button[\s\S]{0,700}\+ 세부 속성/.test(src), true, "토글 버튼도 extra 가 있을 때만");
  const others = [
    "src/components/detail/EventDetail.tsx",
    "src/components/detail/BinderDetail.tsx",
    "src/components/detail/ArchiveDetail.tsx",
    "src/components/editors/QuickCreateModal.tsx",
  ];
  for (const rel of others) {
    same(read(rel).includes("DynamicProperties"), false, `${rel}: 빈 extra 박스 패턴 없음`);
  }
});

test("weekdayShortKo: 날짜 입력 옆 한 글자 요일 — 2026-12-28 월 · 12-26 토 · 12-27 일", () => {
  same(dateLib.weekdayShortKo("2026-12-28"), "월");
  same(dateLib.weekdayShortKo("2026-12-26"), "토");
  same(dateLib.weekdayShortKo("2026-12-27"), "일");
  same(dateLib.weekdayShortKo("2026-12-25"), "금");
  same(dateLib.weekdayShortKo(""), "");
  same(dateLib.weekdayShortKo(null), "");
  same(dateLib.weekdayShortKo("2026-12-28T10:00"), "");
});

test("소스: 날짜 입력마다 요일 표시 — DateBoxWithDay(요일 내장) / WeekdayBadge 컴포넌트 유지", () => {
  const detail = read("src/components/common/detail.tsx");
  same(detail.includes("export function WeekdayBadge"), true);
  same(detail.includes("data-weekday-badge={day}"), true);
  same(detail.includes('day === "일" ? "text-rose-500" : day === "토" ? "text-sky-600" : "text-ink-500"'), true);
  /* A129(다른 AI c7ee63d): 날짜 입력이 DateBoxWithDay(값+요일 한 상자)로 통일 — TaskDetail·EventDetail·QuickCreateModal */
  same(detail.includes("export function DateBoxWithDay"), true, "DateBoxWithDay 요일 표시 컴포넌트");
  const task = read("src/components/detail/TaskDetail.tsx");
  for (const value of ["draft.date", "draft.due", "draft.doneAt", "draft.checkedAt"]) {
    same(task.includes(`value={${value}}`), true, `TaskDetail ${value}`);
  }
  same((task.match(/<DateBoxWithDay/g) ?? []).length >= 4, true, "TaskDetail DateBoxWithDay 사용");
  const ev = read("src/components/detail/EventDetail.tsx");
  ok((ev.match(/<DateBoxWithDay/g) ?? []).length >= 2, "EventDetail 날짜 입력");
  same(ev.includes("value={draft.endDate}"), true);
  const qs = read("src/components/editors/QuickCreateModal.tsx");
  for (const value of ["{date}", "{endDate}", "{due}", "{doneAt}", "{repeatEnd}"]) {
    same(qs.includes(`value=${value}`), true, `QuickCreate ${value}`);
  }
  same((qs.match(/<DateBoxWithDay/g) ?? []).length >= 5, true, "QuickCreate DateBoxWithDay 사용");
  same(read("src/components/detail/ArchiveDetail.tsx").includes("<WeekdayBadge value={draft.endDate} />"), true);
  same(read("src/components/editors/ArchiveEditor.tsx").includes("<WeekdayBadge value={form.endDate} />"), true);
  // 네이티브 달력 피커(type=date)는 DateBoxWithDay 안에 그대로 유지 — 문자열을 직접 가공하지 않는다
  same(detail.includes('type="date"'), true);
  same(/value=\{draft\.date\}\s+type="date"/.test(task), false);
});

test("priority-picker: urgent/important 4개 상태를 선택지로 1:1 매핑한다", () => {
  same(picker.priorityChoiceOf({ urgent: true, important: true }).key, "do");
  same(picker.priorityChoiceOf({ urgent: true, important: true }).label, "긴급·중요");
  same(picker.priorityChoiceOf({ urgent: true, important: false }).key, "urgent");
  same(picker.priorityChoiceOf({ urgent: true, important: false }).label, "긴급");
  same(picker.priorityChoiceOf({ urgent: false, important: true }).key, "plan");
  same(picker.priorityChoiceOf({ urgent: false, important: true }).label, "중요");
  same(picker.priorityChoiceOf({ urgent: false, important: false }).key, "none");
  same(picker.priorityChoiceOf({ urgent: false, important: false }).label, "우선순위 미정");
  same(picker.PRIORITY_PICKER_CHOICES.length, 4);
});

test("priority-picker: 선택지를 패치로 바꾸고 같은 값인지 판별한다", () => {
  eq(picker.priorityPatchOf({ urgent: true, important: true }), { urgent: true, important: true });
  eq(picker.priorityPatchOf({ urgent: true, important: false }), { urgent: true, important: false });
  eq(picker.priorityPatchOf({ urgent: false, important: true }), { urgent: false, important: true });
  eq(picker.priorityPatchOf({ urgent: false, important: false }), { urgent: false, important: false });
  same(picker.isSamePriority({ urgent: true, important: true }, { urgent: true, important: true }), true);
  same(picker.isSamePriority({ urgent: true, important: true }, { urgent: true, important: false }), false);
  same(picker.isSamePriority({ urgent: false, important: false }, { urgent: false, important: false }), true);
});

test("priority-picker: 팝오버가 화면 오른쪽·아래로 넘치지 않게 보정·뒤집기", () => {
  const vp = { width: 390, height: 844 };
  const nearRight = picker.clampPopoverPosition({
    trigger: { left: 350, right: 382, top: 400, bottom: 420 },
    menu: { width: 176, height: 190 },
    viewport: vp,
  });
  ok(nearRight.left + 176 <= 390 - 8, "오른쪽 경계 안");
  ok(nearRight.left >= 8, "왼쪽 경계 안");
  same(nearRight.placement, "below");
  const nearBottom = picker.clampPopoverPosition({
    trigger: { left: 20, right: 90, top: 790, bottom: 810 },
    menu: { width: 176, height: 190 },
    viewport: vp,
  });
  same(nearBottom.placement, "above");
  ok(nearBottom.top >= 8 && nearBottom.top + 190 <= 844, "위로 뒤집힘");
  const topLeft = picker.clampPopoverPosition({
    trigger: { left: 2, right: 40, top: 10, bottom: 30 },
    menu: { width: 176, height: 190 },
    viewport: { width: 390, height: 400 },
  });
  ok(topLeft.left >= 8 && topLeft.top >= 8, "화면 밖으로 나가지 않음");
});

test("소스: PriorityBadgePicker — 포털·body·aria·stopPropagation·update projects", () => {
  const src = read("src/components/common/PriorityBadgePicker.tsx");
  same(src.includes("createPortal(menu, document.body)"), true);
  same(src.includes("aria-haspopup=\"menu\""), true);
  same(src.includes("aria-expanded={open}"), true);
  same(src.includes("data-priority-badge={task.id}"), true);
  same(src.includes("event.preventDefault()"), true);
  same(src.includes("event.stopPropagation()"), true);
  same(src.includes("update(\"projects\", task.id, priorityPatchOf(option))"), true);
  same(src.includes("\"Escape\""), true);
  same(src.includes("window.addEventListener(\"scroll\""), true);
  same(src.includes("role=\"menuitemradio\""), true);
  // dot 변형은 실제 <button>이 아닌 span role=button — 상위 버튼 안에서 <button> 중첩 없음
  same(/variant === "dot"[\s\S]{0,900}<span[\s\S]{0,300}role="button"/.test(src), true);
  same(src.includes("bg-white"), true, "다크 모드 대응 테마 서피스");
});

test("소스: 우선순위 배지 배치 — ProjectsTab 카드·사분면, TaskRow, WeekBoard 에 픽커 연결", () => {
  const projects = read("src/components/projects/ProjectsTab.tsx");
  same(projects.includes("import { PriorityBadgePicker }"), true);
  ok((projects.match(/<PriorityBadgePicker task=\{task\}/g) ?? []).length >= 2, "카드 + 우선순위 사분면");
  // 카드 배지가 상세 열기 <button> 밖에 있는지
  const cardStart = projects.indexOf("data-task-id={task.id}");
  const cardEnd = projects.indexOf("</li>", cardStart);
  const card = projects.slice(cardStart, cardEnd);
  const closeButtons = card.indexOf("</button>", card.indexOf("data-task-drag={task.id}"));
  ok(card.indexOf("<PriorityBadgePicker task={task} />") > closeButtons, "카드 배지는 상세 버튼 밖");
  const row = read("src/components/projects/TaskRow.tsx");
  same(row.includes("<PriorityBadgePicker task={task} />"), true);
  const board = read("src/components/calendar/WeekBoard.tsx");
  ok((board.match(/<PriorityBadgePicker task=\{task\} variant="dot" \/>/g) ?? []).length === 2, "주간·좁은 칸 점");
});

test("소스: QuickCreateModal 완료일 — status 가 완료일 때만", () => {
  const src = read("src/components/editors/QuickCreateModal.tsx");
  same(src.includes('{tab === "task" && status === "완료" ? ('), true);
  same(src.includes('ariaLabel="완료일"'), true, "완료일 입력은 완료 상태에서 그대로 유지");
  same(read("src/components/detail/TaskDetail.tsx").includes('ariaLabel="완료일"'), true, "TaskDetail 완료일 유지");
});

test("소스: TaskDetail·EventDetail 하단 푸터 1줄 — flex-nowrap + 짧은 문구", () => {
  for (const rel of ["src/components/detail/TaskDetail.tsx", "src/components/detail/EventDetail.tsx"]) {
    const src = read(rel);
    const start = src.indexOf('data-detail-footer="true"');
    ok(start > 0, `${rel}: 푸터 표시`);
    const footer = src.slice(start, src.indexOf("</div>\n\n        {/* A119", start) > 0 ? src.indexOf("</div>\n\n        {/* A119", start) : start + 2500);
    same(footer.includes("flex flex-nowrap items-center justify-between"), true, `${rel}: 한 줄 고정`);
    same(/<CopyIcon size=\{\d+\} \/>\s*그대로 복사/.test(src), false, `${rel}: 긴 문구 제거`);
    same(/<PencilIcon size=\{\d+\} \/>\s*수정해서 복사/.test(src), false, `${rel}: 긴 문구 제거`);
    same(footer.includes("수정 복사"), true, `${rel}: 수정 복사`);
    same(footer.includes("↗ 노션"), true, `${rel}: 노션`);
    same(footer.includes("삭제"), true, `${rel}: 삭제`);
  }
});

test("소스: MiniWindow 메모 안내 문구 — Notion 단축키 안내(A129 다른 AI c7ee63d로 복원)", () => {
  const src = read("src/components/MiniWindow.tsx");
  same(src.includes("메모 (링크·서식 지원)"), false);
  ok(src.includes("Ctrl+B"), "단축키 안내 유지");
});

test("소스: EventDetail + 종류 — 종류 패널 설명 포함, kind 변경 유지", () => {
  const src = read("src/components/detail/EventDetail.tsx");
  same(src.includes("+ 종류"), true);
  same(src.includes("+ 유형"), false);
  same(src.includes("일정 · 주간 목표 · 주간 메모 · 월간 메모"), true);
  same(src.includes('set("kind", k)'), true);
});

test("소스: TaskDetail 대기 중 — 값이 없으면 + 대기 메모 한 줄, waitFor/waitNote 보존", () => {
  const src = read("src/components/detail/TaskDetail.tsx");
  same(src.includes('data-task-wait-memo="true"'), true);
  same(src.includes("+ 대기 메모"), true);
  same(src.includes("data-task-wait-detail=\"true\""), true);
  same(src.includes('if (has("waitFor")) patch.waitFor = draft.waitFor;'), true);
  same(src.includes('if (has("waitNote")) patch.waitNote = draft.waitNote;'), true);
  same(/waitOpen \|\| draft\.waitFor\.trim\(\) \|\| draft\.waitNote\.trim\(\) \|\| draft\.checkedAt/.test(src), true);
});

test("소스: WallpaperSettingsSection — 세부 옵션 더 보기 + 쉬운 한글 설명", () => {
  const src = read("src/components/WallpaperSettingsSection.tsx");
  same(src.includes('"세부 옵션 더 보기"'), true);
  same(src.includes("보조 매개변수"), false);
  same(src.includes("주간 해빗"), false);
  same(src.includes("flow1 / flow2") && src.includes("week1 / week2") && src.includes("today / upcoming") && src.includes("flow / habits"), true, "쿼리 파라미터 키는 그대로");
  same(src.includes("오늘을 가운데 둔 7일 흐름"), true);
});

console.log(`\nA124 tests: ${passed} passed, ${failures.length} failed · assertions ${assertions}`);
if (failures.length > 0) process.exit(1);
