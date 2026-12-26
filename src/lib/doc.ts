/**
 * A45: 일기·노트·아카이브 본문의 서식 문서.
 *
 * 본문은 노션 페이지의 **블록**(문단·인용구·강조 박스·체크리스트)과 각 블록 안의
 * **리치텍스트 주석**(굵게·밑줄·취소선·글자색·파스텔 형광펜)으로 저장됩니다. 이 파일은
 * 그 문서를 앱 안에서 다루는 한 가지 모양(`Doc`)과, 노션 블록·마크다운 사이를 오가는
 * 변환을 담습니다. 브라우저와 서버가 함께 쓰는 순수 함수만 둡니다.
 */

import { sanitizeHref } from "./richtext";

export type DocColor =
  | "default"
  | "gray"
  | "brown"
  | "orange"
  | "yellow"
  | "green"
  | "blue"
  | "purple"
  | "pink"
  | "red";

export type DocBlockType =
  | "paragraph"
  | "heading"
  | "heading1"
  | "heading2"
  | "heading3"
  | "quote"
  | "callout"
  | "todo"
  | "bullet"
  | "divider"
  /* A126: 노션 핵심 양식 — 번호 목록·토글·코드·북마크·표 */
  | "numbered"
  | "toggle"
  | "code"
  | "bookmark"
  | "table";

/** A126: 코드 블록에서 고를 수 있는 언어 — 노션 `code` 블록의 language 값과 같습니다. */
export const CODE_LANGUAGES = [
  "plain text",
  "javascript",
  "typescript",
  "python",
  "html",
  "css",
  "json",
  "sql",
  "bash",
  "markdown",
] as const;

export interface DocSpan {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  code?: boolean;
  /** 노션 글자색 이름 */
  color?: DocColor | null;
  /** 노션 형광펜(배경색) 이름 — 저장할 때 `_background` 가 붙습니다. */
  background?: DocColor | null;
  href?: string | null;
}

export interface DocBlock {
  /** 화면에서 행을 구분하는 키. 노션에서 읽은 블록은 노션 블록 id 입니다. */
  id: string;
  type: DocBlockType;
  spans: DocSpan[];
  /** 체크리스트 */
  checked?: boolean;
  /** 강조 박스 아이콘 */
  emoji?: string;
  /** 인용구·강조 박스의 파스텔 배경 이름 */
  tone?: DocColor | null;
  /** A126: 토글 접힘 여부 — 기본은 펼침(false) */
  collapsed?: boolean;
  /** A126: 토글 안쪽 본문 — 줄바꿈으로 문단을 나눕니다(노션 toggle children) */
  childrenText?: string;
  /** A126: 코드 블록 언어 */
  language?: string;
  /** A126: 북마크 주소·설명 — 주소는 sanitizeHref 를 통과한 것만 링크로 씁니다 */
  url?: string;
  caption?: string;
  /** A126: 표 — rows[0] 이 머리글 행, 각 행은 셀 글자 배열 */
  rows?: string[][];
  hasColumnHeader?: boolean;
  /** A126: 표 너비(열 수) — 저장 시 노션 table_width 로 씁니다 */
  tableWidth?: number;
}

export interface DocStamp {
  weather: string | null;
  mood: string | null;
}

export interface Doc {
  stamp: DocStamp;
  blocks: DocBlock[];
}

/* ─────────────────────────── 색 팔레트 ─────────────────────────── */

export interface ColorChoice {
  name: DocColor;
  label: string;
  hex: string;
}

/** 글자색 — 노션의 기본 색과 같은 계열. */
export const TEXT_COLORS: ColorChoice[] = [
  { name: "default", label: "기본", hex: "#1f1d1a" },
  { name: "red", label: "빨강", hex: "#a05a54" },
  { name: "orange", label: "주황", hex: "#a9743f" },
  { name: "yellow", label: "노랑", hex: "#9a7f33" },
  { name: "green", label: "초록", hex: "#4f7057" },
  { name: "blue", label: "파랑", hex: "#4a6f87" },
  { name: "purple", label: "보라", hex: "#7a6690" },
  { name: "pink", label: "분홍", hex: "#9c6080" },
  { name: "gray", label: "회색", hex: "#6e685e" },
];

/** 파스텔 형광펜 — 배경색. */
export const HIGHLIGHT_COLORS: ColorChoice[] = [
  { name: "yellow", label: "노랑", hex: "#f7eda6" },
  { name: "green", label: "초록", hex: "#dfeed6" },
  { name: "blue", label: "파랑", hex: "#dbe9f1" },
  { name: "pink", label: "분홍", hex: "#f7e0e5" },
  { name: "purple", label: "보라", hex: "#e9e2f1" },
  { name: "orange", label: "주황", hex: "#f8e6d3" },
];

/** 인용구·강조 박스에 쓰는 파스텔 배경. */
export const TONE_COLORS: ColorChoice[] = [
  { name: "gray", label: "회색", hex: "#f2f1ec" },
  { name: "yellow", label: "노랑", hex: "#f8f2dd" },
  { name: "blue", label: "파랑", hex: "#eaf1f5" },
  { name: "green", label: "초록", hex: "#eef2e8" },
  { name: "pink", label: "분홍", hex: "#f8eef2" },
  { name: "purple", label: "보라", hex: "#f1edf7" },
];

const TEXT_BY_NAME = new Map(TEXT_COLORS.map((item) => [item.name, item.hex]));
const TONE_BY_NAME = new Map(TONE_COLORS.map((item) => [item.name, item.hex]));

export function textColorHex(name: DocColor | null | undefined): string | null {
  if (!name || name === "default") return null;
  return TEXT_BY_NAME.get(name) ?? null;
}

export function highlightHex(name: DocColor | null | undefined): string | null {
  if (!name || name === "default") return null;
  const pastel = HIGHLIGHT_COLORS.find((item) => item.name === name);
  return pastel?.hex ?? null;
}

export function toneHex(name: DocColor | null | undefined): string | null {
  if (!name || name === "default") return null;
  return TONE_BY_NAME.get(name) ?? null;
}

/** `#rrggbb`(또는 `rgb(r,g,b)`)를 팔레트 이름으로 되돌립니다 — 서식 해제 판별에도 씁니다. */
export function colorNameOf(css: string | null | undefined, palette: ColorChoice[]): DocColor | null {
  if (!css) return null;
  const value = css.trim().toLowerCase();
  const hex = value.startsWith("rgb")
    ? (() => {
        const numbers = value.replace(/[^0-9,]/g, "").split(",").map((part) => Number(part));
        if (numbers.length < 3 || numbers.some((part) => !Number.isFinite(part))) return "";
        return `#${numbers
          .slice(0, 3)
          .map((part) => Math.max(0, Math.min(255, part)).toString(16).padStart(2, "0"))
          .join("")}`;
      })()
    : value;
  const found = palette.find((item) => item.hex.toLowerCase() === hex);
  return found?.name ?? null;
}

/* ─────────────────────────── 스탬프 ─────────────────────────── */

export const WEATHER_STAMPS = ["☀️", "⛅", "🌧️", "❄️", "🌈", "🌤️", "☁️", "🌙"];
export const MOOD_STAMPS = ["😊", "🥰", "😴", "😢", "🔥", "😌", "🤍", "😤"];

const STAMP_SET = new Set([...WEATHER_STAMPS, ...MOOD_STAMPS]);

/** 이모지를 한 글자씩 — `☀️` 는 두 코드포인트라 단순 분해로는 세트와 맞지 않습니다. */
function graphemes(text: string): string[] {
  const Segmenter = (Intl as unknown as { Segmenter?: new (locale?: string, options?: { granularity: string }) => { segment: (value: string) => Iterable<{ segment: string }> } }).Segmenter;
  if (Segmenter) {
    const segmenter = new Segmenter("en", { granularity: "grapheme" });
    return [...segmenter.segment(text)].map((part) => part.segment);
  }
  return [...text];
}

export function stampLine(stamp: DocStamp): string {
  return [stamp.weather, stamp.mood].filter(Boolean).join(" ");
}

/** 첫 줄이 스탬프 이모지로만 되어 있으면 스탬프로 읽습니다. */
export function parseStampLine(text: string): DocStamp | null {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return null;
  const parts = graphemes(clean);
  const found = parts.filter((part) => part.trim() && STAMP_SET.has(part));
  if (found.length === 0) return null;
  const leftover = parts.filter((part) => part.trim() && !STAMP_SET.has(part)).join("");
  if (leftover.trim()) return null;
  return {
    weather: found.find((part) => WEATHER_STAMPS.includes(part)) ?? null,
    mood: found.find((part) => MOOD_STAMPS.includes(part)) ?? null,
  };
}

export function hasStamp(stamp: DocStamp | null | undefined): boolean {
  return Boolean(stamp && (stamp.weather || stamp.mood));
}

/* ─────────────────────────── 기본값 / 복사 ─────────────────────────── */

let counter = 0;
export function newBlockId(): string {
  counter += 1;
  return `b${Date.now().toString(36)}${counter.toString(36)}`;
}

export function emptyDoc(): Doc {
  return { stamp: { weather: null, mood: null }, blocks: [{ id: newBlockId(), type: "paragraph", spans: [] }] };
}

export function cloneDoc(doc: Doc): Doc {
  return {
    stamp: { ...doc.stamp },
    blocks: doc.blocks.map((block) => ({
      ...block,
      spans: block.spans.map((span) => ({ ...span })),
      ...(block.rows ? { rows: block.rows.map((row) => [...row]) } : {}),
    })),
  };
}

/** A126: 블록에 보여 줄 내용이 있는지 — 구분선은 그것 자체로 내용입니다. */
export function blockHasContent(block: DocBlock): boolean {
  if (block.type === "divider") return true;
  return blockText(block).trim().length > 0;
}

export function isEmptyDoc(doc: Doc): boolean {
  return !hasStamp(doc.stamp) && doc.blocks.every((block) => !blockHasContent(block));
}

export function docEqual(a: Doc, b: Doc): boolean {
  return JSON.stringify(normalizeDoc(a)) === JSON.stringify(normalizeDoc(b));
}

/** 모양만 다듬습니다 — 빈 문단도 그대로 둡니다(Enter 로 만든 빈 줄이 사라지면 커서가 튀기 때문). */
export function normalizeDoc(doc: Doc): Doc {
  const blocks = doc.blocks.map((block) => {
    const base: DocBlock = {
      ...block,
      spans: normalizeSpans(block.spans ?? []),
      ...(block.type === "todo" ? { checked: !!block.checked } : {}),
      ...(block.type === "callout" ? { emoji: block.emoji || "💡" } : {}),
      ...(block.type === "toggle"
        ? { collapsed: !!block.collapsed, childrenText: block.childrenText ?? "" }
        : {}),
      ...(block.type === "code" ? { language: block.language || "plain text" } : {}),
      ...(block.type === "bookmark"
        ? { url: (block.url ?? "").trim(), caption: block.caption ?? "" }
        : {}),
      ...(block.type === "table" ? normalizeTable(block) : {}),
    };
    return base;
  });
  return { stamp: { ...doc.stamp }, blocks: blocks.length > 0 ? blocks : [{ id: newBlockId(), type: "paragraph", spans: [] }] };
}

/** A126: 표 모양을 다듬습니다 — 줄마다 열 수를 맞추고 최소 1×1 은 남깁니다. */
function normalizeTable(block: DocBlock): Pick<DocBlock, "rows" | "tableWidth" | "hasColumnHeader"> {
  const raw = Array.isArray(block.rows) ? block.rows : [];
  const rows = (raw.length > 0 ? raw : [["", ""], ["", ""]]) .map((row) => (Array.isArray(row) ? row.map((cell) => (typeof cell === "string" ? cell : cell == null ? "" : String(cell))) : [""]));
  const width = Math.max(block.tableWidth ?? 0, ...rows.map((row) => row.length), 1);
  const padded = rows.map((row) => [...row, ...Array.from({ length: Math.max(0, width - row.length) }, () => "")]);
  return {
    rows: padded,
    tableWidth: width,
    hasColumnHeader: block.hasColumnHeader !== false,
  };
}

/** A117: 붙어 있는 빈 문단은 하나로 합칩니다 — 문단 사이 간격은 한 줄만 남습니다. */
function isEmptyParagraph(block: DocBlock | undefined): boolean {
  return !!block && block.type === "paragraph" && !blockText(block).trim();
}

export function collapseEmptyParagraphs(blocks: DocBlock[]): DocBlock[] {
  const out: DocBlock[] = [];
  for (const block of blocks) {
    if (isEmptyParagraph(block) && isEmptyParagraph(out[out.length - 1])) continue;
    out.push(block);
  }
  return out;
}

/** 저장 직전에 끝의 빈 문단 하나는 덜어 냅니다 — 노션에 빈 줄만 남지 않게. */
export function trimDoc(doc: Doc): Doc {
  const blocks = [...collapseEmptyParagraphs(doc.blocks)];
  while (blocks.length > 1 && isEmptyParagraph(blocks[blocks.length - 1])) {
    blocks.pop();
  }
  return { stamp: { ...doc.stamp }, blocks };
}

/** A117: 플레이스홀더는 문서가 완전히 비어 있는 첫(유일한) 블록에만 보여 줍니다. */
export function docShowsPlaceholder(doc: Doc): boolean {
  return doc.blocks.length === 1 && isEmptyDoc(doc);
}

/* ─────────────────────────── 스팬 helpers ─────────────────────────── */

export function blockText(block: DocBlock): string {
  if (block.type === "table") return (block.rows ?? []).map((row) => row.join(" ")).join("\n").trim();
  if (block.type === "bookmark") return [block.caption, block.url].filter(Boolean).join(" ").trim();
  if (block.type === "toggle") {
    const title = (block.spans ?? []).map((span) => span.text).join("");
    return `${title} ${block.childrenText ?? ""}`.trim();
  }
  if (block.type === "divider") return "";
  return (block.spans ?? []).map((span) => span.text).join("");
}

export function normalizeSpans(spans: DocSpan[]): DocSpan[] {
  const out: DocSpan[] = [];
  for (const span of spans) {
    if (!span.text) continue;
    const next: DocSpan = {
      text: span.text,
      ...(span.bold ? { bold: true } : {}),
      ...(span.italic ? { italic: true } : {}),
      ...(span.underline ? { underline: true } : {}),
      ...(span.strike ? { strike: true } : {}),
      ...(span.code ? { code: true } : {}),
      ...(span.color && span.color !== "default" ? { color: span.color } : {}),
      ...(span.background && span.background !== "default" ? { background: span.background } : {}),
      ...(span.href ? { href: span.href } : {}),
    };
    const last = out[out.length - 1];
    if (
      last &&
      !!last.bold === !!next.bold &&
      !!last.italic === !!next.italic &&
      !!last.underline === !!next.underline &&
      !!last.strike === !!next.strike &&
      !!last.code === !!next.code &&
      (last.color ?? "") === (next.color ?? "") &&
      (last.background ?? "") === (next.background ?? "") &&
      (last.href ?? "") === (next.href ?? "")
    ) {
      last.text += next.text;
    } else {
      out.push(next);
    }
  }
  return out;
}

/* ─────────────────────── 노션 블록 → 문서 ─────────────────────── */

interface NotionSpanLike {
  plain_text?: string;
  href?: string | null;
  annotations?: {
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    strikethrough?: boolean;
    code?: boolean;
    color?: string;
  };
  text?: { content?: string; link?: { url?: string } | null };
}

interface NotionBlockLike {
  id?: string;
  type?: string;
  [key: string]: unknown;
}

function spansOfRichText(items: unknown): DocSpan[] {
  if (!Array.isArray(items)) return [];
  const spans: DocSpan[] = [];
  for (const raw of items as NotionSpanLike[]) {
    const text = raw?.plain_text ?? raw?.text?.content ?? "";
    if (!text) continue;
    const color = raw.annotations?.color ?? "default";
    const background = color.endsWith("_background") ? (color.slice(0, -"_background".length) as DocColor) : null;
    const foreground = background ? null : (color as DocColor);
    spans.push({
      text,
      ...(raw.annotations?.bold ? { bold: true } : {}),
      ...(raw.annotations?.italic ? { italic: true } : {}),
      ...(raw.annotations?.underline ? { underline: true } : {}),
      ...(raw.annotations?.strikethrough ? { strike: true } : {}),
      ...(raw.annotations?.code ? { code: true } : {}),
      ...(foreground && foreground !== "default" ? { color: foreground } : {}),
      ...(background ? { background } : {}),
      ...(raw.href ?? raw.text?.link?.url ? { href: (raw.href ?? raw.text?.link?.url) as string } : {}),
    });
  }
  return normalizeSpans(spans);
}

function toneOf(color: unknown): DocColor | null {
  if (typeof color !== "string" || !color) return null;
  const name = (color.endsWith("_background") ? color.slice(0, -"_background".length) : color) as DocColor;
  return name;
}

/** 노션에서 읽은 블록 하나를 문서 블록으로. 다루지 않는 종류는 null. */
export function blockFromNotion(raw: NotionBlockLike): DocBlock | null {
  const type = typeof raw.type === "string" ? raw.type : "";
  const payloadOf = (key: string) => (raw[key] ?? {}) as { rich_text?: unknown; checked?: boolean; color?: string; icon?: { emoji?: string } };
  const id = typeof raw.id === "string" && raw.id ? raw.id : newBlockId();

  switch (type) {
    case "paragraph":
      return { id, type: "paragraph", spans: (() => {
        const payload = payloadOf("paragraph");
        return spansOfRichText(payload.rich_text);
      })() };
    case "heading_1":
      return { id, type: "heading1", spans: spansOfRichText(payloadOf(type).rich_text) };
    case "heading_2":
      return { id, type: "heading2", spans: spansOfRichText(payloadOf(type).rich_text) };
    case "heading_3":
      return { id, type: "heading3", spans: spansOfRichText(payloadOf(type).rich_text) };
    case "quote": {
      const payload = payloadOf("quote");
      return { id, type: "quote", spans: spansOfRichText(payload.rich_text), tone: toneOf(payload.color) };
    }
    case "callout": {
      const payload = payloadOf("callout");
      return {
        id,
        type: "callout",
        spans: spansOfRichText(payload.rich_text),
        emoji: payload.icon?.emoji ?? "💡",
        tone: toneOf(payload.color) ?? "yellow",
      };
    }
    case "to_do": {
      const payload = payloadOf("to_do");
      return { id, type: "todo", spans: spansOfRichText(payload.rich_text), checked: !!payload.checked };
    }
    case "bulleted_list_item":
      return { id, type: "bullet", spans: spansOfRichText(payloadOf("bulleted_list_item").rich_text) };
    case "numbered_list_item":
      return { id, type: "numbered", spans: spansOfRichText(payloadOf("numbered_list_item").rich_text) };
    case "toggle": {
      const payload = payloadOf("toggle");
      const children = docChildrenOf(raw);
      const childrenText = children
        .map((child) => notionBlockPlainText(child))
        .join("\n");
      return {
        id,
        type: "toggle",
        spans: spansOfRichText(payload.rich_text),
        collapsed: false,
        childrenText,
      };
    }
    case "code": {
      const payload = payloadOf("code") as { rich_text?: unknown; language?: string };
      return {
        id,
        type: "code",
        spans: spansOfRichText(payload.rich_text),
        language: typeof payload.language === "string" && payload.language ? payload.language : "plain text",
      };
    }
    case "bookmark": {
      const payload = payloadOf("bookmark") as { url?: string; caption?: unknown };
      return {
        id,
        type: "bookmark",
        spans: [],
        url: typeof payload.url === "string" ? payload.url : "",
        caption: richTextPlain(payload.caption),
      };
    }
    case "table": {
      const payload = payloadOf("table") as { has_column_header?: boolean; table_width?: number };
      const children = docChildrenOf(raw);
      const rows: string[][] = [];
      for (const child of children) {
        if (child?.type !== "table_row") continue;
        const payloadRow = (child.table_row ?? {}) as { cells?: unknown };
        const cells = Array.isArray(payloadRow.cells) ? payloadRow.cells : [];
        rows.push(cells.map((cell) => richTextPlain(cell)));
      }
      const width = Math.max(payload.table_width ?? 0, ...rows.map((row) => row.length), rows.length > 0 ? rows[0]!.length : 0);
      const safeRows = (rows.length > 0 ? rows : [["", ""], ["", ""]]).map((row) => {
        const copy = [...row];
        while (copy.length < Math.max(width, 1)) copy.push("");
        return copy;
      });
      return {
        id,
        type: "table",
        spans: [],
        rows: safeRows,
        tableWidth: Math.max(width, safeRows[0]?.length ?? 1),
        hasColumnHeader: payload.has_column_header !== false,
      };
    }
    case "divider":
      return { id, type: "divider", spans: [] };
    default:
      return null;
  }
}

/** A126: `readDocBlocks` 가 미리 읽어 붙인 자식 블록(표의 table_row · 토글의 children). */
function docChildrenOf(raw: NotionBlockLike): NotionBlockLike[] {
  const attached = (raw.__docChildren ?? raw.children) as unknown;
  return Array.isArray(attached) ? (attached as NotionBlockLike[]) : [];
}

function richTextPlain(items: unknown): string {
  if (!Array.isArray(items)) return "";
  return (items as NotionSpanLike[]).map((item) => item?.plain_text ?? item?.text?.content ?? "").join("");
}

function notionBlockPlainText(raw: NotionBlockLike): string {
  const type = typeof raw?.type === "string" ? raw.type : "";
  if (type === "table_row") {
    const cells = ((raw.table_row ?? {}) as { cells?: unknown }).cells;
    if (Array.isArray(cells)) return cells.map((cell) => richTextPlain(cell)).join(" | ");
  }
  const payload = (raw[type] ?? {}) as { rich_text?: unknown };
  return richTextPlain(payload.rich_text);
}

/** 본문 문서로 다루는 블록 종류 — 이 종류만 다시 쓰고, 나머지(이미지·임베드…)는 건드리지 않습니다. */
export const MANAGED_BLOCK_TYPES = new Set([
  "paragraph",
  "heading_1",
  "heading_2",
  "heading_3",
  "quote",
  "callout",
  "to_do",
  "bulleted_list_item",
  "numbered_list_item",
  "toggle",
  "code",
  "bookmark",
  "table",
  "divider",
]);

export function docFromBlocks(blocks: NotionBlockLike[]): Doc {
  const parsed = blocks.map(blockFromNotion).filter((block): block is DocBlock => block !== null);
  const first = parsed[0];
  let stamp: DocStamp = { weather: null, mood: null };
  if (first && first.type === "paragraph") {
    const found = parseStampLine(blockText(first));
    if (found) {
      stamp = found;
      parsed.shift();
    }
  }
  if (parsed.length === 0) parsed.push({ id: newBlockId(), type: "paragraph", spans: [] });
  return { stamp, blocks: parsed };
}

/* ─────────────────────── 문서 → 노션 블록 ─────────────────────── */

type NotionPayload = Record<string, unknown>;

function notionSpans(spans: DocSpan[]): NotionPayload[] {
  const items: NotionPayload[] = [];
  for (const span of normalizeSpans(spans)) {
    const color = span.background ? `${span.background}_background` : span.color ?? "default";
    // 노션 한 항목의 글자 수 상한(2000)에 맞춰 나눠 보냅니다.
    for (let index = 0; index < span.text.length; index += 1800) {
      const content = span.text.slice(index, index + 1800);
      items.push({
        type: "text",
        text: { content, ...(span.href ? { link: { url: span.href } } : {}) },
        annotations: {
          bold: !!span.bold,
          italic: !!span.italic,
          underline: !!span.underline,
          strikethrough: !!span.strike,
          code: !!span.code,
          color,
        },
      });
    }
  }
  return items;
}

/** 스탬프는 본문 맨 위 문단 하나로 저장됩니다(이모지만 있는 줄이라 노션에서도 그대로 보입니다). */
export function stampBlock(doc: Doc): DocBlock | null {
  const stamped = stampLine(doc.stamp);
  return stamped ? { id: "__stamp__", type: "paragraph", spans: [{ text: stamped }] } : null;
}

/** A126: 여러 줄 글자를 노션 rich_text 로 — 빈 줄도 문단으로 남겨 왕복에서 잃지 않습니다. */
function notionPlainSpans(text: string): NotionPayload[] {
  if (!text) return [];
  return notionSpans([{ text }]);
}

function paragraphPayload(text: string): NotionPayload {
  return { object: "block", type: "paragraph", paragraph: { rich_text: notionPlainSpans(text) } };
}

/** A126: 표 — 스팡·줄만 받는 `table` 모델을 노션 묵성으로. */
function tableCellRichText(cell: string): NotionPayload[] {
  if (!cell) return [];
  return notionSpans([{ text: cell }]);
}

/** 문서 블록 하나 → 노션에 보낼 블록 본문. */
export function blockPayload(block: DocBlock): NotionPayload {
  const rich = notionSpans(block.spans);
  switch (block.type) {
    case "heading1":
      return { object: "block", type: "heading_1", heading_1: { rich_text: rich } };
    case "heading":
    case "heading2":
      return { object: "block", type: "heading_2", heading_2: { rich_text: rich } };
    case "heading3":
      return { object: "block", type: "heading_3", heading_3: { rich_text: rich } };
    case "quote":
      return { object: "block", type: "quote", quote: { rich_text: rich, color: `${block.tone ?? "gray"}_background` } };
    case "callout":
      return {
        object: "block",
        type: "callout",
        callout: {
          rich_text: rich,
          icon: { type: "emoji", emoji: block.emoji || "💡" },
          color: `${block.tone ?? "yellow"}_background`,
        },
      };
    case "todo":
      return { object: "block", type: "to_do", to_do: { rich_text: rich, checked: !!block.checked } };
    case "bullet":
      return { object: "block", type: "bulleted_list_item", bulleted_list_item: { rich_text: rich } };
    case "numbered":
      return { object: "block", type: "numbered_list_item", numbered_list_item: { rich_text: rich } };
    case "toggle": {
      const lines = (block.childrenText ?? "").split("\n");
      const children = lines.length > 0 && lines.some((line) => line.trim()) ? lines.map((line) => paragraphPayload(line)) : undefined;
      return {
        object: "block",
        type: "toggle",
        toggle: { rich_text: rich, color: "default" },
        ...(children ? { children } : {}),
      };
    }
    case "code":
      return {
        object: "block",
        type: "code",
        code: { rich_text: rich, language: block.language || "plain text" },
      };
    case "bookmark": {
      const href = sanitizeHref(block.url ?? "");
      if (!href) {
        // 안전하지 않은 주소는 북마크로 보내지 않고 글자만 남깁니다(노션이 400 을 내지 않게).
        const text = [block.caption, block.url].filter(Boolean).join(" ");
        return paragraphPayload(text);
      }
      return {
        object: "block",
        type: "bookmark",
        bookmark: {
          url: href,
          ...(block.caption ? { caption: notionPlainSpans(block.caption) } : {}),
        },
      };
    }
    case "table": {
      const rows = normalizeTable(block).rows ?? [["", ""]];
      const width = Math.max(1, ...rows.map((row) => row.length));
      return {
        object: "block",
        type: "table",
        table: {
          table_width: width,
          has_column_header: block.hasColumnHeader !== false,
          has_row_header: false,
        },
        children: rows.map((row) => ({
          object: "block",
          type: "table_row",
          table_row: { cells: row.map((cell) => tableCellRichText(cell)) },
        })),
      };
    }
    case "divider":
      return { object: "block", type: "divider", divider: {} };
    default:
      return { object: "block", type: "paragraph", paragraph: { rich_text: rich } };
  }
}

/** 문서 블록 하나가 노션에서 어떤 종류가 되는지 — 같은 모양인지 비교할 때 씁니다. */
export function notionTypeOf(block: DocBlock): string {
  switch (block.type) {
    case "heading1":
      return "heading_1";
    case "heading":
    case "heading2":
      return "heading_2";
    case "heading3":
      return "heading_3";
    case "quote":
      return "quote";
    case "callout":
      return "callout";
    case "todo":
      return "to_do";
    case "bullet":
      return "bulleted_list_item";
    case "numbered":
      return "numbered_list_item";
    case "toggle":
      return "toggle";
    case "code":
      return "code";
    case "bookmark":
      return sanitizeHref(block.url ?? "") ? "bookmark" : "paragraph";
    case "table":
      return "table";
    case "divider":
      return "divider";
    default:
      return "paragraph";
  }
}

export function blocksFromDoc(doc: Doc): NotionPayload[] {
  const stamp = stampBlock(doc);
  return [...(stamp ? [stamp] : []), ...doc.blocks].map(blockPayload);
}

/** 같은 내용인지 비교하는 서명 — 노션에서 읽은 블록과 보낼 블록을 같은 잣대로 봅니다. */
export function blockSignature(block: DocBlock): string {
  return JSON.stringify({
    type: block.type,
    spans: normalizeSpans(block.spans),
    checked: block.type === "todo" ? !!block.checked : null,
    emoji: block.type === "callout" ? block.emoji || "💡" : null,
    tone: block.type === "quote" || block.type === "callout" ? block.tone ?? null : null,
    childrenText: block.type === "toggle" ? block.childrenText ?? "" : null,
    language: block.type === "code" ? block.language || "plain text" : null,
    bookmark:
      block.type === "bookmark"
        ? { url: sanitizeHref(block.url ?? "") ?? "", caption: block.caption ?? "" }
        : null,
    table:
      block.type === "table"
        ? (() => {
            const table = normalizeTable(block);
            return { rows: table.rows, hasColumnHeader: table.hasColumnHeader, tableWidth: table.tableWidth };
          })()
        : null,
  });
}

/** A126: 자식 블록을 거느리는 종류 — 내용이 바뀌면 블록을 다시 만들어야 합니다(노션 PATCH 제약). */
export function blockHasChildren(block: DocBlock): boolean {
  if (block.type === "table") return true;
  if (block.type === "toggle") return (block.childrenText ?? "").trim().length > 0;
  return false;
}

/* ─────────────────────── 마크다운 ↔ 문서 ─────────────────────── */

function escapeInlineText(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]!;
    if (ch === "\\" || ch === "*" || ch === "`" || ch === "[" || ch === "]") {
      out += `\\${ch}`;
    } else if ((ch === "_" || ch === "~") && text[i + 1] === ch) {
      out += `\\${ch}`;
    } else {
      out += ch;
    }
  }
  return out;
}

/**
 * A124: 서식과 링크를 섞어도 잃지 않게 `[**글자**](주소)` 모양으로 씁니다.
 * 앞뒤 공백은 표식 밖에 두어 `글**굵게**` 처럼 붙어도 다시 읽힙니다.
 * (예전에는 `**[글자](주소)**`로 써서 `**…**`가 먼저 링크를 통째로 삼켰습니다.)
 */
export function spansToMarkdown(spans: DocSpan[]): string {
  return normalizeSpans(spans)
    .map((span) => {
      const text = span.text;
      const lead = /^\s*/.exec(text)?.[0] ?? "";
      const tail = /\s*$/.exec(text)?.[0] ?? "";
      const core = lead.length + tail.length >= text.length ? "" : text.slice(lead.length, text.length - tail.length);
      if (!core) return text;
      let marked: string;
      if (span.code) {
        marked = `\`${core}\``;
      } else {
        marked = escapeInlineText(core);
        if (span.strike) marked = `~~${marked}~~`;
        if (span.underline) marked = `__${marked}__`;
        if (span.italic) marked = `*${marked}*`;
        if (span.bold) marked = `**${marked}**`;
      }
      if (span.href) marked = `[${marked}](${span.href})`;
      return `${lead}${marked}${tail}`;
    })
    .join("");
}

export function docToMarkdown(doc: Doc): string {
  const lines: string[] = [];
  const stamped = stampLine(doc.stamp);
  if (stamped) lines.push(stamped);
  let numberedIndex = 0;
  for (const block of doc.blocks) {
    if (block.type !== "numbered") numberedIndex = 0;
    const text = spansToMarkdown(block.spans);
    switch (block.type) {
      case "heading1":
        lines.push(`# ${text}`.trim());
        break;
      case "heading":
      case "heading2":
        lines.push(`## ${text}`.trim());
        break;
      case "heading3":
        lines.push(`### ${text}`.trim());
        break;
      case "quote":
        lines.push(`> ${text}`.trimEnd());
        break;
      case "callout":
        lines.push(`> ${block.emoji || "💡"} ${text}`.trimEnd());
        break;
      case "todo":
        lines.push(`- [${block.checked ? "x" : " "}] ${text}`.trimEnd());
        break;
      case "bullet":
        lines.push(`- ${text}`.trimEnd());
        break;
      case "numbered":
        numberedIndex += 1;
        lines.push(`${numberedIndex}. ${text}`.trimEnd());
        break;
      case "toggle": {
        lines.push(`>> ${text}`.trimEnd());
        if ((block.childrenText ?? "").trim()) {
          for (const child of (block.childrenText ?? "").split("\n")) lines.push(`  ${child}`);
        }
        break;
      }
      case "code": {
        const lang = block.language && block.language !== "plain text" ? block.language : "";
        lines.push("```" + lang);
        lines.push(blockText(block));
        lines.push("```");
        break;
      }
      case "bookmark": {
        const href = sanitizeHref(block.url ?? "");
        const cap = (block.caption ?? "").trim();
        if (href) lines.push(cap ? `[🔖 ${cap}](${href})` : `[🔖](${href})`);
        else lines.push(`[🔖 ${cap || block.url || ""}]`.trimEnd());
        break;
      }
      case "table": {
        const rows = block.rows ?? [];
        if (rows.length > 0) {
          const width = Math.max(...rows.map((row) => row.length), 1);
          const cellOf = (value: string | undefined) => (value ?? "").replace(/\|/g, "\\|").replace(/\n/g, " ");
          const rowLine = (row: string[]) =>
            `| ${Array.from({ length: width }, (_, i) => cellOf(row[i])).join(" | ")} |`;
          lines.push(rowLine(rows[0]!));
          lines.push(`| ${Array.from({ length: width }, () => "---").join(" | ")} |`);
          for (const row of rows.slice(1)) lines.push(rowLine(row));
        }
        break;
      }
      case "divider":
        lines.push("---");
        break;
      default:
        lines.push(text);
    }
  }
  return lines.join("\n").replace(/\n+$/, "");
}

/* A124: 서식과 링크를 함께 읽는 인라인 파서 — `**[글](주소)**` 와 `[**글**](주소)` 둘 다
   같은 `{ bold, href }` 스팬으로 읽고, 괄호가 든 주소(`…/마케팅_(경영)`)도 끝까지 붙잡습니다. */

interface InlineStyle {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  code?: boolean;
  href?: string;
}

const ESCAPABLE = /[\\`*_~[\]]/;

function pushInline(out: DocSpan[], text: string, style: InlineStyle): void {
  if (!text) return;
  out.push({
    text,
    ...(style.bold ? { bold: true } : {}),
    ...(style.italic ? { italic: true } : {}),
    ...(style.underline ? { underline: true } : {}),
    ...(style.strike ? { strike: true } : {}),
    ...(style.code ? { code: true } : {}),
    ...(style.href ? { href: style.href } : {}),
  });
}

function findDelimiter(text: string, from: number, marker: string): number {
  let i = from;
  while (i < text.length) {
    const ch = text[i]!;
    if (ch === "\\") {
      i += 2;
      continue;
    }
    if (marker === "`") {
      if (ch === "\n") return -1;
      if (ch === "`") return i > from ? i : -1;
      i += 1;
      continue;
    }
    if (marker === "*") {
      if (ch === "\n") return -1;
      if (ch === "*") {
        if (text[i + 1] === "*") {
          i += 2;
          continue;
        }
        if (i > from) return i;
      }
      i += 1;
      continue;
    }
    if (text.startsWith(marker, i)) {
      if (marker === "**" && text[i + 2] === "*") {
        i += 1;
        continue;
      }
      return i > from ? i : -1;
    }
    i += 1;
  }
  return -1;
}

function matchInlineLink(text: string, start: number): { label: string; url: string; end: number } | null {
  let i = start + 1;
  let depth = 1;
  let labelEnd = -1;
  while (i < text.length) {
    const ch = text[i]!;
    if (ch === "\\") {
      i += 2;
      continue;
    }
    if (ch === "\n") return null;
    if (ch === "[") depth += 1;
    else if (ch === "]") {
      depth -= 1;
      if (depth === 0) {
        labelEnd = i;
        break;
      }
    }
    i += 1;
  }
  if (labelEnd < 0 || text[labelEnd + 1] !== "(") return null;
  let j = labelEnd + 2;
  let parens = 1;
  let urlEnd = -1;
  while (j < text.length) {
    const ch = text[j]!;
    if (ch === "\\") {
      j += 2;
      continue;
    }
    if (ch === "\n" || /\s/.test(ch) || ch === "<") return null;
    if (ch === "(") parens += 1;
    else if (ch === ")") {
      parens -= 1;
      if (parens === 0) {
        urlEnd = j;
        break;
      }
    }
    j += 1;
  }
  if (urlEnd < 0) return null;
  const label = text.slice(start + 1, labelEnd);
  const url = text.slice(labelEnd + 2, urlEnd).trim();
  if (!label || !url) return null;
  return { label, url, end: urlEnd + 1 };
}

function parseInlineInto(text: string, style: InlineStyle, out: DocSpan[]): void {
  let i = 0;
  let buf = "";
  const flush = () => {
    if (buf) {
      pushInline(out, buf, style);
      buf = "";
    }
  };
  while (i < text.length) {
    const ch = text[i]!;
    if (ch === "\\" && i + 1 < text.length && ESCAPABLE.test(text[i + 1]!)) {
      buf += text[i + 1]!;
      i += 2;
      continue;
    }
    if (ch === "`") {
      const close = findDelimiter(text, i + 1, "`");
      if (close > i + 1) {
        flush();
        pushInline(out, text.slice(i + 1, close), { ...style, code: true });
        i = close + 1;
        continue;
      }
      buf += ch;
      i += 1;
      continue;
    }
    if (ch === "[") {
      const link = matchInlineLink(text, i);
      if (link && !style.href) {
        flush();
        parseInlineInto(link.label, { ...style, href: link.url }, out);
        i = link.end;
        continue;
      }
      buf += ch;
      i += 1;
      continue;
    }
    if (ch === "*" || ch === "_" || ch === "~") {
      if (ch === "*" && text.slice(i, i + 3) === "***") {
        const close = findDelimiter(text, i + 3, "***");
        if (close > i + 3) {
          flush();
          parseInlineInto(text.slice(i + 3, close), { ...style, bold: true, italic: true }, out);
          i = close + 3;
          continue;
        }
      }
      const pair = text.slice(i, i + 2);
      const flag: "bold" | "underline" | "strike" | null =
        pair === "**" ? "bold" : pair === "__" ? "underline" : pair === "~~" ? "strike" : null;
      if (flag) {
        const close = findDelimiter(text, i + 2, pair);
        if (close > i + 2) {
          flush();
          const nextStyle: InlineStyle = { ...style };
          if (flag === "bold") nextStyle.bold = true;
          else if (flag === "underline") nextStyle.underline = true;
          else nextStyle.strike = true;
          parseInlineInto(text.slice(i + 2, close), nextStyle, out);
          i = close + 2;
          continue;
        }
        buf += pair;
        i += 2;
        continue;
      }
      if (ch === "*") {
        const close = findDelimiter(text, i + 1, "*");
        if (close > i + 1) {
          flush();
          parseInlineInto(text.slice(i + 1, close), { ...style, italic: true }, out);
          i = close + 1;
          continue;
        }
      }
      buf += ch;
      i += 1;
      continue;
    }
    buf += ch;
    i += 1;
  }
  flush();
}

function spansFromInline(text: string): DocSpan[] {
  const out: DocSpan[] = [];
  parseInlineInto(text, {}, out);
  return normalizeSpans(out);
}

function unescapeMarkdown(text: string): DocSpan[] {
  return spansFromInline(text);
}

/** 예전에 `기록 데이터` 에 마크다운으로 적어 둔 본문을 문서로. */
export function docFromMarkdown(text: string): Doc {
  const lines = (text ?? "").replace(/\r\n/g, "\n").split("\n");
  const blocks: DocBlock[] = [];
  let stamp: DocStamp = { weather: null, mood: null };
  let index = 0;

  /** A126: 표 구분줄(`| --- | --- |`)인지 — 둘째 줄이 이 모양이면 바로 윗줄을 표 머리글로 읽습니다. */
  const isTableSeparator = (line: string) => /\|/.test(line) && /^\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?$/.test(line.trim());
  const splitTableRow = (line: string): string[] => {
    let body = line.trim();
    if (body.startsWith("|")) body = body.slice(1);
    if (body.endsWith("|")) body = body.slice(0, -1);
    const cells: string[] = [];
    let buffer = "";
    for (let i = 0; i < body.length; i += 1) {
      const ch = body[i]!;
      if (ch === "\\" && body[i + 1] === "|") {
        buffer += "|";
        i += 1;
        continue;
      }
      if (ch === "|") {
        cells.push(buffer.trim());
        buffer = "";
        continue;
      }
      buffer += ch;
    }
    cells.push(buffer.trim());
    return cells;
  };

  while (index < lines.length) {
    const rawLine = lines[index]!;
    const line = rawLine.trimEnd();
    if (index === 0) {
      const found = parseStampLine(line);
      if (found) {
        stamp = found;
        index += 1;
        continue;
      }
    }
    index += 1;
    if (!line.trim()) {
      blocks.push({ id: newBlockId(), type: "paragraph", spans: [] });
      continue;
    }
    /* 코드 펜스 */
    if (line.trim().startsWith("```")) {
      const language = line.trim().slice(3).trim() || "plain text";
      const codeLines: string[] = [];
      while (index < lines.length && !lines[index]!.trim().startsWith("```")) {
        codeLines.push(lines[index]!);
        index += 1;
      }
      if (index < lines.length) index += 1;
      blocks.push({
        id: newBlockId(),
        type: "code",
        spans: codeLines.length > 0 ? [{ text: codeLines.join("\n") }] : [],
        language,
      });
      continue;
    }
    /* 표 — 머리글 줄 + 구분줄 + 본문 줄 */
    if (line.includes("|") && index < lines.length && isTableSeparator(lines[index]!)) {
      const header = splitTableRow(line);
      index += 1;
      const rows: string[][] = [header];
      while (index < lines.length && lines[index]!.includes("|") && lines[index]!.trim()) {
        rows.push(splitTableRow(lines[index]!));
        index += 1;
      }
      const width = Math.max(1, ...rows.map((row) => row.length));
      blocks.push({
        id: newBlockId(),
        type: "table",
        spans: [],
        rows: rows.map((row) => [...row, ...Array.from({ length: width - row.length }, () => "")]),
        tableWidth: width,
        hasColumnHeader: true,
      });
      continue;
    }
    /* 토글 — `>> 제목` + 두 칸 들여쓴 자식 줄 */
    const toggle = /^>>\s?(.*)$/.exec(line);
    if (toggle) {
      const children: string[] = [];
      while (index < lines.length && lines[index]!.startsWith("  ")) {
        children.push(lines[index]!.slice(2));
        index += 1;
      }
      blocks.push({
        id: newBlockId(),
        type: "toggle",
        spans: unescapeMarkdown(toggle[1] ?? ""),
        collapsed: false,
        childrenText: children.join("\n"),
      });
      continue;
    }
    /* 북마크 — `[🔖 설명](주소)` */
    const bookmark = /^\[🔖(?:\s(.*?))?\]\((.+)\)$/.exec(line.trim());
    if (bookmark) {
      blocks.push({ id: newBlockId(), type: "bookmark", spans: [], url: bookmark[2] ?? "", caption: bookmark[1] ?? "" });
      continue;
    }
    if (/^---+$/.test(line.trim())) {
      blocks.push({ id: newBlockId(), type: "divider", spans: [] });
      continue;
    }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      const level = heading[1]!.length;
      const type: DocBlockType = level === 1 ? "heading1" : level === 3 ? "heading3" : "heading2";
      blocks.push({ id: newBlockId(), type, spans: unescapeMarkdown(heading[2] ?? "") });
      continue;
    }
    if (line.startsWith("> ")) {
      const body = line.slice(2);
      const icon = /^([\p{Extended_Pictographic}]\uFE0F?)\s+/u.exec(body);
      if (icon) {
        blocks.push({ id: newBlockId(), type: "callout", spans: unescapeMarkdown(body.slice(icon[0].length)), emoji: icon[1]!, tone: "yellow" });
      } else {
        blocks.push({ id: newBlockId(), type: "quote", spans: unescapeMarkdown(body), tone: "gray" });
      }
      continue;
    }
    const todo = /^[-*]\s+\[( |x|X)\]\s?(.*)$/.exec(line);
    if (todo) {
      blocks.push({ id: newBlockId(), type: "todo", spans: unescapeMarkdown(todo[2] ?? ""), checked: todo[1] !== " " });
      continue;
    }
    const bullet = /^[-*]\s+(.*)$/.exec(line);
    if (bullet) {
      blocks.push({ id: newBlockId(), type: "bullet", spans: unescapeMarkdown(bullet[1] ?? "") });
      continue;
    }
    const ordered = /^\d+\.\s+(.*)$/.exec(line);
    if (ordered) {
      blocks.push({ id: newBlockId(), type: "numbered", spans: unescapeMarkdown(ordered[1] ?? "") });
      continue;
    }
    blocks.push({ id: newBlockId(), type: "paragraph", spans: unescapeMarkdown(line) });
  }

  const merged = collapseEmptyParagraphs(blocks);
  if (merged.length === 0) merged.push({ id: newBlockId(), type: "paragraph", spans: [] });
  return { stamp, blocks: merged };
}
