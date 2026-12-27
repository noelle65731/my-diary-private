"use client";

/**
 * A45: 서식 있는 본문 편집기 — 일기·노트·아카이브가 함께 씁니다.
 *
 * 블록(문단·인용구·강조 박스·체크리스트)마다 contenteditable 한 칸을 두고, 툴바는 그 칸의
 * 선택 영역에 노션과 같은 서식(굵게·밑줄·취소선·글자색·파스텔 형광펜)을 겁니다. 화면의
 * HTML 은 `doc.ts` 의 스팬으로, 다시 노션 블록으로 저장됩니다. PC·모바일 모두 같은 조작입니다.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { paperBackground, type PaperStyle } from "@/lib/paper";
import { isUrlLike, linkifyText, normalizeUrlInput, sanitizeHref } from "@/lib/richtext";
import {
  CODE_LANGUAGES,
  HIGHLIGHT_COLORS,
  MOOD_STAMPS,
  TEXT_COLORS,
  TONE_COLORS,
  WEATHER_STAMPS,
  blockText,
  colorNameOf,
  hasStamp,
  cloneDoc,
  docShowsPlaceholder,
  highlightHex,
  newBlockId,
  normalizeDoc,
  normalizeSpans,
  textColorHex,
  toneHex,
  type Doc,
  type DocBlock,
  type DocBlockType,
  type DocColor,
  type DocSpan,
} from "@/lib/doc";

/* ─────────────────────────── HTML ↔ 스팬 ─────────────────────────── */

function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function escapeAttr(text: string): string {
  return escapeHtml(text).replace(/"/g, "&quot;");
}

function escapeHtmlWithBreaks(text: string): string {
  return escapeHtml(text).replace(/\n/g, "<br>");
}

const DOC_LINK_CLASS = "text-accent-600 underline underline-offset-2";

/**
 * A124: 링크는 `target="_blank" rel="noopener noreferrer"`로만 내보내고, `javascript:` 같은
 * 위험한 스킴은 거릅니다. 읽기 전용 `DocView`에서는 맨 URL도 자동으로 링크가 됩니다
 * (`autoLink` — 편집 중인 contentEditable 에서는 캐럿이 깨지지 않게 쓰지 않습니다).
 */
export function spansToHtml(spans: DocSpan[], options: { autoLink?: boolean } = {}): string {
  return normalizeSpans(spans)
    .map((span) => {
      const href = sanitizeHref(span.href);
      let html: string;
      if (href) {
        html = `<a href="${escapeAttr(href)}" target="_blank" rel="noopener noreferrer" class="${DOC_LINK_CLASS}">${escapeHtmlWithBreaks(span.text)}</a>`;
      } else if (options.autoLink && !span.code) {
        html = linkifyText(span.text)
          .map((piece) =>
            piece.href
              ? `<a href="${escapeAttr(piece.href)}" target="_blank" rel="noopener noreferrer" class="${DOC_LINK_CLASS}">${escapeHtmlWithBreaks(piece.text)}</a>`
              : escapeHtmlWithBreaks(piece.text),
          )
          .join("");
      } else {
        html = escapeHtmlWithBreaks(span.text);
      }
      const styles: string[] = [];
      const color = textColorHex(span.color);
      if (color) styles.push(`color:${color}`);
      const background = highlightHex(span.background);
      if (background) styles.push(`background-color:${background}`);
      if (styles.length > 0) html = `<span style="${styles.join(";")}">${html}</span>`;
      if (span.code) html = `<code class="rounded bg-paper-200/80 px-1 py-[1px] font-mono text-[0.9em] text-rose-600">${html}</code>`;
      if (span.strike) html = `<s>${html}</s>`;
      if (span.underline) html = `<u>${html}</u>`;
      if (span.italic) html = `<em>${html}</em>`;
      if (span.bold) html = `<strong>${html}</strong>`;
      return html;
    })
    .join("");
}

export function spansFromHtml(node: HTMLElement | null): DocSpan[] {
  if (!node) return [];
  const out: DocSpan[] = [];
  const walk = (current: Node, inherited: DocSpan) => {
    if (current.nodeType === 3) {
      const text = (current.nodeValue ?? "").replace(/\u00a0/g, " ");
      if (text) out.push({ ...inherited, text });
      return;
    }
    if (current.nodeType !== 1) return;
    const el = current as HTMLElement;
    const tag = el.tagName.toLowerCase();
    if (tag === "br") {
      out.push({ ...inherited, text: "\n" });
      return;
    }
    const next: DocSpan = { ...inherited };
    if (tag === "b" || tag === "strong") next.bold = true;
    if (tag === "i" || tag === "em") next.italic = true;
    if (tag === "u" || tag === "ins") next.underline = true;
    if (tag === "s" || tag === "strike" || tag === "del") next.strike = true;
    if (tag === "code") next.code = true;
    if (tag === "a") {
      const href = el.getAttribute("href");
      if (href) next.href = href;
    }
    if (tag === "font") {
      const name = colorNameOf(el.getAttribute("color"), TEXT_COLORS);
      if (name && name !== "default") next.color = name;
    }
    const style = el.style;
    if (style && (style.color || style.backgroundColor || style.textDecoration || style.fontWeight || style.fontStyle)) {
      const color = colorNameOf(style.color, TEXT_COLORS);
      if (color && color !== "default") next.color = color;
      const background = colorNameOf(style.backgroundColor, HIGHLIGHT_COLORS);
      if (background && background !== "default") next.background = background;
      const decoration = style.textDecoration || style.textDecorationLine || "";
      if (decoration.includes("underline")) next.underline = true;
      if (decoration.includes("line-through")) next.strike = true;
      const weight = style.fontWeight;
      if (weight === "bold" || weight === "bolder" || Number(weight) >= 600) next.bold = true;
      if (style.fontStyle === "italic") next.italic = true;
    }
    const isBlockChild = tag === "div" || tag === "p";
    if (isBlockChild && out.length > 0) out.push({ ...inherited, text: "\n" });
    el.childNodes.forEach((child) => walk(child, next));
  };
  const root: DocSpan = { text: "" };
  node.childNodes.forEach((child) => walk(child, root));
  return normalizeSpans(out.filter((span) => span.text.length > 0));
}

/** 캐럿 앞 글자 수 — Enter 로 블록을 나눌 때 그 자리에서 나누기 위해. */
function caretOffset(node: HTMLElement): number {
  const selection = window.getSelection();
  if (!selection || selection.rangeCount === 0) return blockText({ id: "", type: "paragraph", spans: spansFromHtml(node) }).length;
  const range = selection.getRangeAt(0).cloneRange();
  const before = range.cloneRange();
  before.selectNodeContents(node);
  before.setEnd(range.startContainer, range.startOffset);
  return before.toString().replace(/\u00a0/g, " ").length;
}

function placeCaret(node: HTMLElement | null, offset: number | null) {
  if (!node) return;
  node.focus({ preventScroll: true });
  const selection = window.getSelection();
  if (!selection) return;
  const range = document.createRange();
  if (offset === null) {
    range.selectNodeContents(node);
    range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
    return;
  }
  const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
  let remaining = offset;
  let placed = false;
  let textNode = walker.nextNode();
  while (textNode) {
    const length = textNode.nodeValue?.length ?? 0;
    if (remaining <= length) {
      range.setStart(textNode, remaining);
      range.collapse(true);
      placed = true;
      break;
    }
    remaining -= length;
    textNode = walker.nextNode();
  }
  if (!placed) {
    range.selectNodeContents(node);
    range.collapse(false);
  }
  selection.removeAllRanges();
  selection.addRange(range);
}

function splitSpans(spans: DocSpan[], offset: number): { head: DocSpan[]; tail: DocSpan[] } {
  const head: DocSpan[] = [];
  const tail: DocSpan[] = [];
  let index = 0;
  for (const span of spans) {
    const length = span.text.length;
    if (index + length <= offset) {
      head.push({ ...span });
    } else if (index >= offset) {
      tail.push({ ...span });
    } else {
      const cut = offset - index;
      head.push({ ...span, text: span.text.slice(0, cut) });
      tail.push({ ...span, text: span.text.slice(cut) });
    }
    index += length;
  }
  return { head: normalizeSpans(head), tail: normalizeSpans(tail) };
}

/* ─────────────────────────── 편집기 ─────────────────────────── */

const CALLOUT_EMOJIS = ["💡", "📌", "⭐", "✅", "🎵", "☕"];

/** A118 → A126: 블록 메뉴·`/` 슬래시 메뉴가 함께 쓰는 노션 양식 전체 목록. */
interface BlockPick {
  type: DocBlockType;
  label: string;
  keywords: string;
}

const BLOCK_PICKS: BlockPick[] = [
  { type: "paragraph", label: "본문", keywords: "paragraph text 본문 글" },
  { type: "heading1", label: "제목1", keywords: "h1 heading 제목1 대제목" },
  { type: "heading2", label: "제목2", keywords: "h2 heading 제목2 중제목" },
  { type: "heading3", label: "제목3", keywords: "h3 heading 제목3 소제목" },
  { type: "todo", label: "체크", keywords: "todo checkbox 체크 할일 체크박스" },
  { type: "bullet", label: "글머리 목록", keywords: "bullet list 글머리 목록" },
  { type: "numbered", label: "번호 목록", keywords: "numbered ordered 번호 목록 1." },
  { type: "toggle", label: "토글", keywords: "toggle 접기 토글" },
  { type: "quote", label: "인용", keywords: "quote 인용" },
  { type: "callout", label: "강조", keywords: "callout 강조 박스" },
  { type: "code", label: "코드", keywords: "code 코드" },
  { type: "table", label: "표", keywords: "table 표 테이블" },
  { type: "bookmark", label: "북마크", keywords: "bookmark link 북마크 링크" },
  { type: "divider", label: "구분선", keywords: "divider hr 구분선" },
];

function slashOptions(query: string): BlockPick[] {
  const q = query.trim().toLowerCase();
  if (!q) return BLOCK_PICKS;
  return BLOCK_PICKS.filter(
    (item) =>
      item.label.toLowerCase().includes(q) || item.keywords.toLowerCase().includes(q) || item.type.includes(q),
  );
}

function blockTypeLabel(type: DocBlockType | undefined): string {
  if (type === "heading1") return "제목1";
  if (type === "heading" || type === "heading2") return "제목2";
  if (type === "heading3") return "제목3";
  if (type === "todo") return "체크";
  if (type === "bullet") return "글머리";
  if (type === "numbered") return "번호";
  if (type === "toggle") return "토글";
  if (type === "quote") return "인용";
  if (type === "callout") return "강조";
  if (type === "code") return "코드";
  if (type === "table") return "표";
  if (type === "bookmark") return "북마크";
  if (type === "divider") return "구분선";
  return "본문";
}

/** A126: 블록 종류를 바꿀 때 종류별 기본값을 채웁니다(표 2×2, 코드 언어 등). */
function applyBlockType(block: DocBlock, type: DocBlockType): DocBlock {
  const next: DocBlock = { ...block, type };
  if (type === "callout") {
    next.emoji = block.emoji ?? "💡";
    next.tone = block.tone ?? ("yellow" as DocColor);
  }
  if (type === "quote") next.tone = block.tone ?? ("gray" as DocColor);
  if (type === "todo") next.checked = block.checked ?? false;
  if (type === "toggle") {
    next.collapsed = block.collapsed ?? false;
    next.childrenText = block.childrenText ?? "";
  }
  if (type === "code") next.language = block.language ?? "plain text";
  if (type === "bookmark") {
    const text = (block.spans ?? []).map((span) => span.text).join("").trim();
    next.url = block.url ?? "";
    next.caption = block.caption ?? text;
    next.spans = [];
  }
  if (type === "table") {
    const existing = Array.isArray(block.rows) && block.rows.length > 0 ? block.rows : null;
    next.rows = existing ? existing.map((row) => [...row]) : [["", ""], ["", ""]];
    next.tableWidth = Math.max(...next.rows.map((row) => row.length), 2);
    next.hasColumnHeader = block.hasColumnHeader !== false;
    next.spans = [];
  }
  if (type === "divider") next.spans = [];
  return next;
}

/** A126/A129: 스페이스/Enter 단축 입력 — 노션과 동일하게 `> ` 토글(기존 `>> `도 호환), `" ` 인용. */
function markdownShortcut(block: DocBlock, text: string): { type: DocBlockType; checked?: boolean; language?: string } | null {
  if (block.type !== "paragraph") return null;
  if (text === "[]" || text === "[ ]") return { type: "todo", checked: false };
  if (text === "[x]" || text === "[X]") return { type: "todo", checked: true };
  if (text === "-" || text === "*") return { type: "bullet" };
  if (text === "1.") return { type: "numbered" };
  if (text === ">" || text === ">>") return { type: "toggle" };
  if (text === "\"" || text === "“") return { type: "quote" };
  if (text === "###") return { type: "heading3" };
  if (text === "##") return { type: "heading2" };
  if (text === "#") return { type: "heading1" };
  return null;
}

export function RichDocEditor({
  doc,
  onChange,
  paper = "ruled",
  placeholder = "오늘 있었던 일을 적어 보세요.",
  minHeight = 260,
  className,
  compact = false,
  showStamp = true,
  toolbarOnFocus = false,
  autoFocus = false,
  collapsibleToolbar = false,
  minimal = false,
  onBlurOutside,
  onSaveRequest,
}: {
  doc: Doc;
  onChange: (next: Doc) => void;
  paper?: PaperStyle;
  placeholder?: string;
  minHeight?: number;
  className?: string;
  compact?: boolean;
  showStamp?: boolean;
  toolbarOnFocus?: boolean;
  autoFocus?: boolean;
  /** A118: 기본 1줄(`본문 ▾` + 기본 서식 + `더 보기 ▾`)로 접고, 펼치면 제목·글자색·형광펜이 보입니다. */
  collapsibleToolbar?: boolean;
  /** A118: 테두리 없는 읽기형 캔버스(아카이브·바인더 상세). */
  minimal?: boolean;
  onBlurOutside?: () => void;
  /** A126: 본문 안에서 Ctrl/⌘+Enter 를 누르면 즉시 저장 */
  onSaveRequest?: () => void;
}) {
  const [activeId, setActiveId] = useState<string | null>(doc.blocks[0]?.id ?? null);
  const [focused, setFocused] = useState(autoFocus);
  const [selectionBusy, setSelectionBusy] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [blockMenuOpen, setBlockMenuOpen] = useState(false);
  /** A126: `/` 슬래시 메뉴 — 지금 친 블록과 검색어, 키보드로 고른 항목 번호 */
  const [slash, setSlash] = useState<{ blockId: string; query: string; index: number } | null>(null);
  /**
   * A135(W-09): 인라인 링크 입력 팝오버 — 예전 브라우저 prompt 대화상자 대신 툴바 아래 입력 줄에서
   * 주소를 넣고 Enter 또는 `넣기` 로 링크를 겁니다(빈 값·`링크 풀기` 로 기존 링크를 풉니다).
   */
  const [linkPopover, setLinkPopover] = useState<{ value: string; hasExisting: boolean } | null>(null);
  const linkRangeRef = useRef<Range | null>(null);
  const linkExistingRef = useRef<HTMLAnchorElement | null>(null);
  const promptingRef = useRef(false);
  const nodes = useRef<Map<string, HTMLDivElement | null>>(new Map());
  const pendingCaret = useRef<{ id: string; offset: number | null } | null>(null);

  useEffect(() => {
    if (!autoFocus) return;
    const firstId = doc.blocks[0]?.id;
    if (!firstId) return;
    const node = nodes.current.get(firstId);
    if (node) placeCaret(node, null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoFocus]);

  const blockOfId = (id: string | null) => doc.blocks.find((block) => block.id === id) ?? null;
  const activeBlock = blockOfId(activeId) ?? doc.blocks[0] ?? null;

  const commit = useCallback(
    (next: Doc) => {
      onChange(normalizeDoc(next));
    },
    [onChange],
  );

  const patchBlock = (id: string, patch: Partial<DocBlock>) => {
    commit({ ...doc, blocks: doc.blocks.map((block) => (block.id === id ? { ...block, ...patch } : block)) });
  };

  useLayoutEffect(() => {
    const pending = pendingCaret.current;
    if (!pending) return;
    const node = nodes.current.get(pending.id);
    if (!node) return;
    pendingCaret.current = null;
    placeCaret(node, pending.offset);
  });

  /** 툴바가 선택 영역을 잃지 않도록 누르는 순간 포커스를 뺏지 않습니다. */
  const keepSelection = (event: React.MouseEvent) => event.preventDefault();

  const command = (name: string, value?: string) => {
    setSelectionBusy(true);
    try {
      document.execCommand("styleWithCSS", false, "true");
      document.execCommand(name, false, value);
    } finally {
      setSelectionBusy(false);
    }
    if (activeId) {
      const node = nodes.current.get(activeId);
      patchBlock(activeId, { spans: spansFromHtml(node ?? null) });
      node?.focus({ preventScroll: true });
    }
  };

  const applyTextColor = (name: DocColor) => {
    command("foreColor", textColorHex(name) ?? TEXT_COLORS[0]!.hex);
  };
  const applyHighlight = (name: DocColor) => {
    const hex = highlightHex(name);
    command("hiliteColor", hex ?? "#fbeea5");
  };
  const clearColor = () => {
    command("foreColor", "#111827");
  };
  /**
   * A48/A124: 고른 글자에 링크를 겁니다. 이미 링크가 있는 곳에 서 있으면 그 주소를 미리 채우고
   * 주소를 고쳐 다시 걸 수 있으며, 선택한 글자가 URL 이면 그 주소를 미리 채웁니다.
   * 빈 값으로 확인하면 기존 링크를 풉니다.
   */
  const openLinkPopover = () => {
    const selection = window.getSelection();
    const node = activeId ? nodes.current.get(activeId) : null;
    let existing: HTMLAnchorElement | null = null;
    let selectedText = "";
    if (selection && selection.rangeCount > 0) {
      selectedText = selection.toString().trim();
      linkRangeRef.current = selection.getRangeAt(0).cloneRange();
      if (selection.anchorNode) {
        const anchorEl =
          selection.anchorNode.nodeType === 1
            ? (selection.anchorNode as HTMLElement)
            : selection.anchorNode.parentElement;
        const found = anchorEl?.closest("a") as HTMLAnchorElement | null;
        if (found && node?.contains(found)) {
          existing = found;
          if (!selectedText) selectedText = (found.textContent ?? "").trim();
        }
      }
    } else {
      linkRangeRef.current = null;
    }
    const initial = existing
      ? sanitizeHref(existing.getAttribute("href")) ?? existing.getAttribute("href") ?? "https://"
      : isUrlLike(selectedText)
        ? normalizeUrlInput(selectedText) ?? "https://"
        : "https://";
    linkExistingRef.current = existing;
    setLinkPopover({ value: initial, hasExisting: !!existing });
  };

  const closeLinkPopover = () => {
    setLinkPopover(null);
    linkExistingRef.current = null;
    linkRangeRef.current = null;
  };

  /** 팝오버의 주소로 링크를 겁니다(빈 값이면 기존 링크를 풉니다). `rawOverride` 는 `링크 풀기` 용. */
  const applyLinkValue = (rawOverride?: string) => {
    if (!linkPopover && rawOverride === undefined) return;
    const raw = rawOverride !== undefined ? rawOverride : (linkPopover?.value ?? "");
    const existing = linkExistingRef.current;
    const node = activeId ? nodes.current.get(activeId) : null;
    const selection = window.getSelection();
    /* 팝오버 입력칸으로 포커스가 옮겨 가 선택이 풀렸을 수 있어, 열 때 기억한 범위를 되살립니다. */
    if (selection && linkRangeRef.current) {
      selection.removeAllRanges();
      selection.addRange(linkRangeRef.current.cloneRange());
    }
    setLinkPopover(null);
    linkExistingRef.current = null;
    const hadRange = linkRangeRef.current;
    linkRangeRef.current = null;
    if (!raw && !existing) {
      if (hadRange && selection) selection.removeAllRanges();
      return;
    }
    if (!activeId || !node) return;
    const cleaned = raw.trim();
    const href = cleaned && cleaned !== "https://" ? normalizeUrlInput(cleaned) : null;
    if (!cleaned || cleaned === "https://") {
      if (existing) {
        existing.replaceWith(document.createTextNode(existing.textContent ?? ""));
        patchBlock(activeId, { spans: spansFromHtml(node) });
        node.focus({ preventScroll: true });
      }
      return;
    }
    if (!href) return;
    if (existing) {
      existing.setAttribute("href", href);
      existing.setAttribute("target", "_blank");
      existing.setAttribute("rel", "noopener noreferrer");
      patchBlock(activeId, { spans: spansFromHtml(node) });
      node.focus({ preventScroll: true });
      return;
    }
    if (selection && selection.rangeCount > 0) {
      const range = selection.getRangeAt(0);
      if (node.contains(range.commonAncestorContainer)) {
        if (range.collapsed) {
          // 선택 없이 링크를 누르면 주소 자체를 글자로 하는 링크를 넣습니다.
          const anchor = document.createElement("a");
          anchor.setAttribute("href", href);
          anchor.setAttribute("target", "_blank");
          anchor.setAttribute("rel", "noopener noreferrer");
          anchor.textContent = href;
          range.insertNode(anchor);
          const after = document.createRange();
          after.setStartAfter(anchor);
          after.collapse(true);
          selection.removeAllRanges();
          selection.addRange(after);
          patchBlock(activeId, { spans: spansFromHtml(node) });
          node.focus({ preventScroll: true });
          return;
        }
        const anchor = document.createElement("a");
        anchor.setAttribute("href", href);
        anchor.setAttribute("target", "_blank");
        anchor.setAttribute("rel", "noopener noreferrer");
        anchor.appendChild(range.extractContents());
        range.insertNode(anchor);
        patchBlock(activeId, { spans: spansFromHtml(node) });
        node.focus({ preventScroll: true });
        return;
      }
    }
  };

  /** 선택한 글자를 인라인 코드(<code>)로 감싸거나 풉니다. */
  const toggleCode = () => {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0 || !activeId) return;
    const range = selection.getRangeAt(0);
    const node = nodes.current.get(activeId);
    if (!node || !node.contains(range.commonAncestorContainer)) return;
    const existingCode = (range.commonAncestorContainer.nodeType === 1
      ? (range.commonAncestorContainer as HTMLElement)
      : range.commonAncestorContainer.parentElement
    )?.closest("code");
    if (existingCode && node.contains(existingCode)) {
      const textNode = document.createTextNode(existingCode.textContent ?? "");
      existingCode.replaceWith(textNode);
    } else if (!range.collapsed) {
      const codeEl = document.createElement("code");
      codeEl.className = "rounded bg-paper-200/80 px-1 py-[1px] font-mono text-[0.9em] text-rose-600";
      codeEl.textContent = range.toString();
      range.deleteContents();
      range.insertNode(codeEl);
    }
    patchBlock(activeId, { spans: spansFromHtml(node) });
    node.focus({ preventScroll: true });
  };

  const setBlockType = (type: DocBlockType) => {
    if (!activeBlock) return;
    const block = activeBlock;
    patchBlock(block.id, applyBlockType(block, type));
    setActiveId(block.id);
    setBlockMenuOpen(false);
  };

  /** A126: `/` 슬래시 메뉴에서 고른 블록으로 바꿉니다 — 검색어(`/체크` 등)는 지워집니다. */
  const chooseSlash = (blockId: string, type: DocBlockType) => {
    const block = doc.blocks.find((item) => item.id === blockId);
    setSlash(null);
    if (!block) return;
    const next: DocBlock = { ...applyBlockType(block, type), spans: [] };
    patchBlock(blockId, next);
    setActiveId(blockId);
    const caretBlock = next.type !== "table" && next.type !== "bookmark" && next.type !== "code" && next.type !== "divider";
    if (caretBlock) pendingCaret.current = { id: blockId, offset: 0 };
  };

  const addBlockAfter = (id: string, tail: DocSpan[] = []) => {
    const index = doc.blocks.findIndex((block) => block.id === id);
    const source = doc.blocks[index];
    const next: DocBlock = {
      id: newBlockId(),
      type: "paragraph",
      spans: tail,
      // 체크리스트·목록 안에서 Enter 를 누르면 다음 줄도 같은 종류로 이어집니다.
      ...(source?.type === "todo" ? { type: "todo" as DocBlockType, checked: false } : {}),
      ...(source?.type === "bullet" ? { type: "bullet" as DocBlockType } : {}),
      ...(source?.type === "numbered" ? { type: "numbered" as DocBlockType } : {}),
    };
    const blocks = [...doc.blocks];
    blocks.splice(index + 1, 0, next);
    pendingCaret.current = { id: next.id, offset: 0 };
    setActiveId(next.id);
    commit({ ...doc, blocks });
  };

  const removeBlock = (id: string) => {
    if (doc.blocks.length <= 1) return;
    const index = doc.blocks.findIndex((block) => block.id === id);
    if (index < 0) return;
    const previous = doc.blocks[index - 1] ?? doc.blocks[index + 1] ?? null;
    const blocks = doc.blocks.filter((block) => block.id !== id);
    if (previous) pendingCaret.current = { id: previous.id, offset: null };
    setActiveId(previous?.id ?? null);
    commit({ ...doc, blocks });
  };

  /** A126: 본문을 입력하다 맨 앞 `/` 로 시작하면 슬래시 블록 메뉴를 열고 검색어를 따라갑니다. */
  const handleBlockInput = (block: DocBlock, spans: DocSpan[]) => {
    const text = spans.map((span) => span.text).join("");
    if (block.type === "paragraph" && text.startsWith("/") && !text.includes("\n")) {
      const query = text.slice(1);
      setSlash((prev) => (prev && prev.blockId === block.id ? { ...prev, query, index: 0 } : { blockId: block.id, query, index: 0 }));
    } else if (slash && slash.blockId === block.id) {
      setSlash(null);
    }
    patchBlock(block.id, { spans });
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>, block: DocBlock) => {
    /* A126: Ctrl/⌘+Enter 는 어떤 블록 안에서도 즉시 저장 */
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      event.stopPropagation();
      onSaveRequest?.();
      return;
    }
    /* A126: `/` 슬래시 메뉴가 열려 있으면 ↑↓·Enter·Esc 로 고릅니다. */
    if (slash && slash.blockId === block.id) {
      const options = slashOptions(slash.query);
      if (event.key === "ArrowDown" && options.length > 0) {
        event.preventDefault();
        event.stopPropagation();
        setSlash({ ...slash, index: (slash.index + 1) % options.length });
        return;
      }
      if (event.key === "ArrowUp" && options.length > 0) {
        event.preventDefault();
        event.stopPropagation();
        setSlash({ ...slash, index: (slash.index - 1 + options.length) % options.length });
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        event.stopPropagation();
        const pick = options[slash.index] ?? options[0];
        if (pick) chooseSlash(block.id, pick.type);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        setSlash(null);
        return;
      }
    }
    const rawText = block.spans.map((span) => span.text).join("");
    /* A126: 마크다운 단축 입력 — `[] `, `- `, `1. `, `> `, `>> `, `# `, `### ` */
    if (event.key === " " && !event.shiftKey && block.type === "paragraph") {
      const node = nodes.current.get(block.id);
      const offset = node ? caretOffset(node) : rawText.length;
      if (offset >= rawText.length) {
        const conv = markdownShortcut(block, rawText.trim());
        if (conv) {
          event.preventDefault();
          const next: DocBlock = {
            ...applyBlockType(block, conv.type),
            spans: [],
            ...(conv.checked !== undefined ? { checked: conv.checked } : {}),
          };
          patchBlock(block.id, next);
          pendingCaret.current = { id: block.id, offset: 0 };
          return;
        }
      }
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      /* A126: `---` 은 구분선으로, ```` ``` ```` 는 코드 블록으로 바꿉니다. */
      if (block.type === "paragraph") {
        const trimmed = rawText.trim();
        if (trimmed === "---") {
          const index = doc.blocks.findIndex((item) => item.id === block.id);
          const divider: DocBlock = { id: block.id, type: "divider", spans: [] };
          const after: DocBlock = { id: newBlockId(), type: "paragraph", spans: [] };
          const blocks = [...doc.blocks];
          blocks.splice(index, 1, divider, after);
          pendingCaret.current = { id: after.id, offset: 0 };
          setActiveId(after.id);
          commit({ ...doc, blocks });
          return;
        }
        if (trimmed.startsWith("```")) {
          const language = trimmed.slice(3).trim() || "plain text";
          patchBlock(block.id, { ...applyBlockType(block, "code"), spans: [], language });
          return;
        }
      }
      const node = nodes.current.get(block.id);
      const offset = node ? caretOffset(node) : rawText.length;
      const { head, tail } = splitSpans(block.spans, offset);
      if (tail.length > 0) {
        const index = doc.blocks.findIndex((item) => item.id === block.id);
        const next: DocBlock = {
          id: newBlockId(),
          type:
            block.type === "todo" || block.type === "bullet" || block.type === "numbered"
              ? block.type
              : "paragraph",
          spans: tail,
          ...(block.type === "todo" ? { checked: false } : {}),
        };
        const blocks = [...doc.blocks];
        blocks.splice(index + 1, 0, next);
        blocks[index] = { ...block, spans: head };
        pendingCaret.current = { id: next.id, offset: 0 };
        setActiveId(next.id);
        commit({ ...doc, blocks });
      } else {
        addBlockAfter(block.id);
      }
      return;
    }
    // 빈 줄(줄바꿈만 남은 <br> 포함)에서 Backspace — 그 줄을 지웁니다.
    if (event.key === "Backspace" && blockText(block).replace(/\s/g, "") === "" && doc.blocks.length > 1) {
      event.preventDefault();
      removeBlock(block.id);
      return;
    }
    if (event.key === "Tab") event.preventDefault();
  };

  const onPaste = (event: React.ClipboardEvent<HTMLDivElement>, block: DocBlock) => {
    event.preventDefault();
    const text = event.clipboardData.getData("text/plain");
    if (!text) return;
    const node = nodes.current.get(block.id);
    const offset = node ? caretOffset(node) : blockText(block).length;
    const { head, tail } = splitSpans(block.spans, offset);
    const insert = text.replace(/\r\n/g, "\n").split("\n");
    const firstLine: DocSpan[] = insert[0] ? [{ text: insert[0] }] : [];
    const rest = insert.slice(1);
    const merged = normalizeSpans([...head, ...firstLine, ...tail]);
    if (rest.length === 0) {
      patchBlock(block.id, { spans: merged });
      new Promise<void>((resolve) => window.setTimeout(resolve, 0)).then(() => placeCaret(nodes.current.get(block.id) ?? null, head.length + (insert[0]?.length ?? 0)));
      return;
    }
    const index = doc.blocks.findIndex((item) => item.id === block.id);
    const extra: DocBlock[] = rest.map((line) => ({ id: newBlockId(), type: "paragraph", spans: line ? [{ text: line }] : [] }));
    const blocks = [...doc.blocks];
    blocks[index] = { ...block, spans: merged };
    blocks.splice(index + 1, 0, ...extra);
    pendingCaret.current = { id: extra[extra.length - 1]!.id, offset: null };
    setActiveId(extra[extra.length - 1]!.id);
    commit({ ...doc, blocks });
  };

  const setStamp = (kind: "weather" | "mood", value: string) => {
    const current = doc.stamp[kind];
    commit({ ...doc, stamp: { ...doc.stamp, [kind]: current === value ? null : value } });
  };

  const paperStyle = paperBackground(paper);
  const showToolbar = !toolbarOnFocus || focused;
  /* A117(B1): 플레이스홀더는 문서가 완전히 비어 있는 첫 블록에만 — Enter 로 생긴 빈 줄마다 반복하지 않습니다. */
  const showPlaceholder = docShowsPlaceholder(doc);
  /* A126: 이어진 `번호 목록` 블록마다 화면에 자동 번호(1. 2. 3.)를 붙입니다. */
  const numberedAt = new Map<string, number>();
  let runningNumber = 0;
  for (const item of doc.blocks) {
    if (item.type === "numbered") {
      runningNumber += 1;
      numberedAt.set(item.id, runningNumber);
    } else {
      runningNumber = 0;
    }
  }
  return (
    <div
      className={cn("doc-editor", className)}
      data-doc-editor
      data-paper={paper}
      onKeyDown={(event) => {
        /* A126: 입력칸(코드·토글 본문·표 셀·북마크 주소) 안에서도 Ctrl/⌘+Enter 로 즉시 저장 */
        if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
          event.preventDefault();
          event.stopPropagation();
          onSaveRequest?.();
        }
      }}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (promptingRef.current) return;
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        setFocused(false);
        onBlurOutside?.();
      }}
    >
      {/* 스탬프 — 한 번 탭으로 기분·날씨를 찍습니다. */}
      {showStamp ? (
      <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-1.5" data-doc-stamp>
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="mr-0.5 flex-none whitespace-nowrap text-[calc(14px*var(--fs))] font-medium text-ink-400">날씨</span>
          {WEATHER_STAMPS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              data-stamp-weather={emoji}
              aria-pressed={doc.stamp.weather === emoji}
              aria-label={`날씨 ${emoji}`}
              data-tip={`날씨 ${emoji}`}
              onClick={() => setStamp("weather", emoji)}
              className={cn(
                "flex h-9 w-9 items-center justify-center rounded-full text-[calc(19px*var(--fs))] leading-none transition active:scale-95",
                doc.stamp.weather === emoji ? "bg-ink-900/90 ring-1 ring-ink-900" : "bg-paper-200/70 hover:bg-paper-300",
              )}
            >
              {emoji}
            </button>
          ))}
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="mr-0.5 flex-none whitespace-nowrap text-[calc(14px*var(--fs))] font-medium text-ink-400">기분</span>
          {MOOD_STAMPS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              data-stamp-mood={emoji}
              aria-pressed={doc.stamp.mood === emoji}
              aria-label={`기분 ${emoji}`}
              data-tip={`기분 ${emoji}`}
              onClick={() => setStamp("mood", emoji)}
              className={cn(
                "flex h-9 w-9 items-center justify-center rounded-full text-[calc(19px*var(--fs))] leading-none transition active:scale-95",
                doc.stamp.mood === emoji ? "bg-ink-900/90 ring-1 ring-ink-900" : "bg-paper-200/70 hover:bg-paper-300",
              )}
            >
              {emoji}
            </button>
          ))}
        </div>
      </div>
      ) : null}

      {/* 툴바 */}
      {showToolbar ? (
      collapsibleToolbar ? (
      <div
        data-doc-toolbar
        data-doc-toolbar-collapsible="true"
        className={cn(
          "sticky top-0 z-20 mb-1.5 rounded-xl border border-paper-300/80 bg-white/95 backdrop-blur",
          minimal && "border-paper-200/80",
        )}
      >
        {/* 기본 1줄 — 모바일에서도 한 줄로 접힙니다. */}
        <div className="flex flex-nowrap items-center gap-1 overflow-x-auto px-1.5 py-1" data-doc-toolbar-row>
          <DocBlockMenu
            activeBlock={activeBlock}
            open={blockMenuOpen}
            setOpen={setBlockMenuOpen}
            onPick={setBlockType}
            keepSelection={keepSelection}
          />
          <QuickTodoButton
            activeBlock={activeBlock}
            onToggle={() => activeBlock && setBlockType(activeBlock.type === "todo" ? "paragraph" : "todo")}
            keepSelection={keepSelection}
          />
          <span className="h-5 w-px flex-none bg-paper-300" aria-hidden />
          <div className="flex flex-none items-center gap-0.5">
            <ToolButton label="굵게" onClick={() => command("bold")} active={false} bold compact>
              B
            </ToolButton>
            <ToolButton label="기울임" onClick={() => command("italic")} active={false} italic compact>
              I
            </ToolButton>
            <ToolButton label="밑줄" onClick={() => command("underline")} active={false} underline compact>
              U
            </ToolButton>
            <ToolButton label="취소선" onClick={() => command("strikeThrough")} active={false} strike compact>
              S
            </ToolButton>
            <ToolButton label="링크" onClick={openLinkPopover} active={false} compact>
              🔗
            </ToolButton>
          </div>
          <span className="ml-auto flex-none" aria-hidden />
          <button
            type="button"
            onMouseDown={keepSelection}
            onClick={() => setMoreOpen((v) => !v)}
            aria-expanded={moreOpen}
            aria-label="서식 더 보기"
            data-doc-toolbar-more
            className={cn(
              "inline-flex h-7 flex-none items-center gap-0.5 whitespace-nowrap rounded-lg px-2 text-[calc(12.5px*var(--fs))] font-medium transition",
              moreOpen ? "bg-ink-900 text-white" : "text-ink-600 hover:bg-paper-200",
            )}
          >
            더 보기 <span aria-hidden="true" className="text-[0.72em]">{moreOpen ? "▴" : "▾"}</span>
          </button>
        </div>
        {moreOpen ? (
          <div data-doc-toolbar-expanded className="space-y-1.5 border-t border-paper-200 px-1.5 py-1.5">
            <div className="flex flex-wrap items-center gap-1" data-doc-headings>
              <span className="mr-0.5 whitespace-nowrap text-[calc(11.5px*var(--fs))] text-ink-400">제목</span>
              {( [
                { type: "heading1", label: "H1", tip: "대제목" },
                { type: "heading2", label: "H2", tip: "중제목" },
                { type: "heading3", label: "H3", tip: "소제목" },
              ] as { type: DocBlockType; label: string; tip: string }[] ).map((item) => {
                const isActive =
                  activeBlock?.type === item.type || (item.type === "heading2" && activeBlock?.type === "heading");
                return (
                  <button
                    key={item.type}
                    type="button"
                    onMouseDown={keepSelection}
                    onClick={() => setBlockType(isActive ? "paragraph" : item.type)}
                    aria-pressed={isActive}
                    title={item.tip}
                    data-block-type={item.type}
                    className={cn(
                      "h-7 flex-none whitespace-nowrap rounded-md px-1.5 text-[calc(12.5px*var(--fs))] font-semibold transition active:scale-95",
                      isActive ? "bg-ink-900 text-white" : "text-ink-600 hover:bg-paper-200",
                    )}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap items-center gap-1" data-doc-text-colors>
              <span className="mr-0.5 whitespace-nowrap text-[calc(11.5px*var(--fs))] text-ink-400">글자</span>
              {TEXT_COLORS.map((item) => (
                <button
                  key={item.name}
                  type="button"
                  onMouseDown={keepSelection}
                  onClick={() => (item.name === "default" ? clearColor() : applyTextColor(item.name))}
                  aria-label={`글자색 ${item.label}`}
                  data-text-color={item.name}
                  title={`글자색 ${item.label}`}
                  className="h-5 w-5 rounded-full border border-black/10 transition hover:scale-110 active:scale-95"
                  style={{ backgroundColor: item.name === "default" ? "#ffffff" : item.hex }}
                />
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1" data-doc-highlights>
              <span className="mr-0.5 whitespace-nowrap text-[calc(11.5px*var(--fs))] text-ink-400">형광펜</span>
              {HIGHLIGHT_COLORS.map((item) => (
                <button
                  key={item.name}
                  type="button"
                  onMouseDown={keepSelection}
                  onClick={() => applyHighlight(item.name)}
                  aria-label={`형광펜 ${item.label}`}
                  data-highlight={item.name}
                  title={`형광펜 ${item.label}`}
                  className="h-5 w-5 rounded-[5px] border border-black/10 transition hover:scale-110 active:scale-95"
                  style={{ backgroundColor: item.hex }}
                />
              ))}
            </div>
            {activeBlock && (activeBlock.type === "callout" || activeBlock.type === "quote") ? (
              <div className="flex flex-wrap items-center gap-1" data-doc-tones>
                <span className="mr-0.5 whitespace-nowrap text-[calc(11.5px*var(--fs))] text-ink-400">배경</span>
                {TONE_COLORS.map((item) => (
                  <button
                    key={item.name}
                    type="button"
                    onMouseDown={keepSelection}
                    onClick={() => patchBlock(activeBlock.id, { tone: item.name })}
                    aria-label={`배경 ${item.label}`}
                    data-tone={item.name}
                    title={`배경 ${item.label}`}
                    className="h-5 w-5 rounded-full border border-black/10 transition hover:scale-110 active:scale-95"
                    style={{ backgroundColor: item.hex }}
                  />
                ))}
              </div>
            ) : null}
            <div className="flex flex-wrap items-center gap-1" data-doc-more-actions>
              <span className="mr-0.5 whitespace-nowrap text-[calc(11.5px*var(--fs))] text-ink-400">서식</span>
              <button
                type="button"
                onMouseDown={keepSelection}
                onClick={toggleCode}
                aria-label="인라인 코드"
                data-doc-inline-code
                className="h-7 flex-none whitespace-nowrap rounded-md px-1.5 font-mono text-[calc(12px*var(--fs))] text-ink-600 transition hover:bg-paper-200"
              >
                &lt;/&gt;
              </button>
              <button
                type="button"
                onMouseDown={keepSelection}
                onClick={() => command("removeFormat")}
                aria-label="서식 지우기"
                data-doc-clear-format
                className="h-7 flex-none whitespace-nowrap rounded-md px-1.5 text-[calc(12.5px*var(--fs))] text-ink-600 transition hover:bg-paper-200"
              >
                서식 지우기
              </button>
            </div>
          </div>
        ) : null}
      </div>
      ) : (
      <div
        data-doc-toolbar
        className={cn(
          "sticky top-0 z-10 mb-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 rounded-xl border border-paper-300 bg-white/95 backdrop-blur",
          compact ? "px-1.5 py-1" : "mb-2 gap-x-2 gap-y-1.5 px-2 py-1.5",
        )}
      >
        <div className="flex items-center gap-0.5" data-doc-headings>
          {(
            [
              { type: "heading1", label: "H1", tip: "대제목" },
              { type: "heading2", label: "H2", tip: "중제목" },
              { type: "heading3", label: "H3", tip: "소제목" },
            ] as { type: DocBlockType; label: string; tip: string }[]
          ).map((item) => {
            const isActive =
              activeBlock?.type === item.type || (item.type === "heading2" && activeBlock?.type === "heading");
            return (
              <button
                key={item.type}
                type="button"
                onMouseDown={keepSelection}
                onClick={() => setBlockType(isActive ? "paragraph" : item.type)}
                aria-pressed={isActive}
                title={item.tip}
                data-block-type={item.type}
                className={cn(
                  "flex-none whitespace-nowrap rounded-md font-semibold transition active:scale-95",
                  compact ? "h-7 px-1.5 text-[calc(12.5px*var(--fs))]" : "h-8 px-2 text-[calc(13.5px*var(--fs))]",
                  isActive ? "bg-ink-900 text-white" : "text-ink-600 hover:bg-paper-200",
                )}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <span className={cn("w-px bg-paper-300", compact ? "h-5" : "h-6")} aria-hidden />

        <div className="flex items-center gap-0.5">
          <ToolButton label="굵게" onClick={() => command("bold")} active={false} bold compact={compact}>
            B
          </ToolButton>
          <ToolButton label="기울임" onClick={() => command("italic")} active={false} italic compact={compact}>
            I
          </ToolButton>
          <ToolButton label="밑줄" onClick={() => command("underline")} active={false} underline compact={compact}>
            U
          </ToolButton>
          <ToolButton label="취소선" onClick={() => command("strikeThrough")} active={false} strike compact={compact}>
            S
          </ToolButton>
          <ToolButton label="코드" onClick={toggleCode} active={false} compact={compact}>
            <span className="font-mono text-[0.82em]">&lt;/&gt;</span>
          </ToolButton>
          <ToolButton label="링크" onClick={openLinkPopover} active={false} compact={compact}>
            🔗
          </ToolButton>
          <ToolButton label="서식 지우기" onClick={() => command("removeFormat")} active={false} compact={compact}>
            ⌫
          </ToolButton>
        </div>

        <span className={cn("w-px bg-paper-300", compact ? "h-5" : "h-6")} aria-hidden />

        <div className="flex items-center gap-1" data-doc-block-types>
          <DocBlockMenu
            activeBlock={activeBlock}
            open={blockMenuOpen}
            setOpen={setBlockMenuOpen}
            onPick={setBlockType}
            keepSelection={keepSelection}
            compact={compact}
          />
          <QuickTodoButton
            activeBlock={activeBlock}
            onToggle={() => activeBlock && setBlockType(activeBlock.type === "todo" ? "paragraph" : "todo")}
            keepSelection={keepSelection}
            compact={compact}
          />
        </div>

        <span className={cn("w-px bg-paper-300", compact ? "h-5" : "h-6")} aria-hidden />

        <div className="flex items-center gap-1" data-doc-text-colors>
          <span className="mr-0.5 whitespace-nowrap text-[calc(12px*var(--fs))] text-ink-400">글자</span>
          {TEXT_COLORS.map((item) => (
            <button
              key={item.name}
              type="button"
              onMouseDown={keepSelection}
              onClick={() => (item.name === "default" ? clearColor() : applyTextColor(item.name))}
              aria-label={`글자색 ${item.label}`}
              data-tip={`글자색 ${item.label}`}
              data-text-color={item.name}
              title={`글자색 ${item.label}`}
              className={cn(
                "rounded-full border border-black/10 transition hover:scale-110 active:scale-95",
                compact ? "h-5 w-5" : "h-6 w-6",
              )}
              style={{ backgroundColor: item.name === "default" ? "#ffffff" : item.hex }}
            />
          ))}
        </div>

        <span className={cn("w-px bg-paper-300", compact ? "h-5" : "h-6")} aria-hidden />

        <div className="flex items-center gap-1" data-doc-highlights>
          <span className="mr-0.5 whitespace-nowrap text-[calc(12px*var(--fs))] text-ink-400">형광펜</span>
          {HIGHLIGHT_COLORS.map((item) => (
            <button
              key={item.name}
              type="button"
              onMouseDown={keepSelection}
              onClick={() => applyHighlight(item.name)}
              aria-label={`형광펜 ${item.label}`}
              data-tip={`형광펜 ${item.label}`}
              data-highlight={item.name}
              title={`형광펜 ${item.label}`}
              className={cn(
                "rounded-[5px] border border-black/10 transition hover:scale-110 active:scale-95",
                compact ? "h-5 w-5" : "h-6 w-6",
              )}
              style={{ backgroundColor: item.hex }}
            />
          ))}
        </div>

        {activeBlock && (activeBlock.type === "callout" || activeBlock.type === "quote") ? (
          <>
            <span className={cn("w-px bg-paper-300", compact ? "h-5" : "h-6")} aria-hidden />
            <div className="flex items-center gap-1" data-doc-tones>
              <span className="mr-0.5 whitespace-nowrap text-[calc(12px*var(--fs))] text-ink-400">배경</span>
              {TONE_COLORS.map((item) => (
                <button
                  key={item.name}
                  type="button"
                  onMouseDown={keepSelection}
                  onClick={() => patchBlock(activeBlock.id, { tone: item.name })}
                  aria-label={`배경 ${item.label}`}
                  data-tip={`배경 ${item.label}`}
                  data-tone={item.name}
                  title={`배경 ${item.label}`}
                  className={cn(
                    "rounded-full border border-black/10 transition hover:scale-110 active:scale-95",
                    compact ? "h-5 w-5" : "h-6 w-6",
                  )}
                  style={{ backgroundColor: item.hex }}
                />
              ))}
            </div>
          </>
        ) : null}
      </div>
      )
      ) : null}

      {/* A135(W-09): 인라인 링크 입력 팝오버 — 툴바 아래 한 줄 */}
      {linkPopover ? (
        <div
          data-doc-link-popover="true"
          className="mb-1.5 flex flex-wrap items-center gap-1 rounded-xl border border-paper-300 bg-white px-1.5 py-2 shadow-soft"
        >
          <input
            autoFocus
            data-doc-link-input="true"
            type="url"
            inputMode="url"
            aria-label="링크 주소"
            placeholder="https://"
            value={linkPopover.value}
            onChange={(event) => {
              const value = event.target.value;
              setLinkPopover((prev) => (prev ? { ...prev, value } : prev));
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                event.stopPropagation();
                applyLinkValue();
              } else if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                closeLinkPopover();
              }
            }}
            className="h-8 min-w-[9rem] flex-1 rounded-lg border-2 border-paper-300 bg-white px-2 py-1 text-[calc(13.5px*var(--fs))] text-ink-900 outline-none focus:border-ink-500"
          />
          <button
            type="button"
            data-doc-link-apply="true"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => applyLinkValue()}
            className="btn-primary btn-xs flex-none whitespace-nowrap"
          >
            넣기
          </button>
          {linkPopover.hasExisting ? (
            <button
              type="button"
              data-doc-link-remove="true"
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => applyLinkValue("")}
              className="btn-outline btn-xs flex-none whitespace-nowrap"
            >
              링크 풀기
            </button>
          ) : null}
          <button
            type="button"
            data-doc-link-cancel="true"
            onMouseDown={(event) => event.preventDefault()}
            onClick={closeLinkPopover}
            className="btn-outline btn-xs flex-none whitespace-nowrap"
          >
            취소
          </button>
        </div>
      ) : null}

      {/* 블록 */}
      <div
        className={cn(
          minimal
            ? "rounded-none border-0 bg-transparent px-0 py-0.5 transition"
            : "rounded-xl border border-paper-300 bg-white px-3 py-2.5 transition",
          compact ? "text-[calc(15px*var(--fs))]" : "text-[calc(16px*var(--fs))]",
        )}
        style={{ ...paperStyle, minHeight }}
        data-doc-blocks
      >
        {doc.blocks.map((block) => (
          <div key={block.id} className="relative">
            <BlockRow
              block={block}
              number={numberedAt.get(block.id) ?? null}
              active={activeBlock?.id === block.id}
              placeholder={showPlaceholder ? placeholder : ""}
              busy={selectionBusy}
              register={(node) => {
                nodes.current.set(block.id, node);
              }}
              onFocus={() => setActiveId(block.id)}
              onInput={(spans) => handleBlockInput(block, spans)}
              onKeyDown={(event) => onKeyDown(event, block)}
              onPaste={(event) => onPaste(event, block)}
              onToggle={() => patchBlock(block.id, { checked: !block.checked })}
              onEmoji={() => {
                const index = CALLOUT_EMOJIS.indexOf(block.emoji ?? "💡");
                patchBlock(block.id, { emoji: CALLOUT_EMOJIS[(index + 1) % CALLOUT_EMOJIS.length]! });
              }}
              onRemove={() => removeBlock(block.id)}
              patch={(next) => patchBlock(block.id, next)}
            />
            {slash && slash.blockId === block.id ? (
              <SlashMenu
                query={slash.query}
                index={slash.index}
                onHover={(index) => setSlash((prev) => (prev && prev.blockId === block.id ? { ...prev, index } : prev))}
                onPick={(type) => chooseSlash(block.id, type)}
                keepSelection={keepSelection}
              />
            ) : null}
          </div>
        ))}
      </div>
    </div>
  );
}

/** A126: 블록 종류 드롭다운 — 접이식·일반 툴바가 같은 노션 양식 전체 목록을 씁니다.
 * 1줄 툴바가 가로 스크롤(`overflow-x-auto`)이라 메뉴가 잘리지 않게 body 로 포털해 버튼 바로 아래에 띄웁니다. */
function DocBlockMenu({
  activeBlock,
  open,
  setOpen,
  onPick,
  keepSelection,
  compact,
}: {
  activeBlock: DocBlock | null;
  open: boolean;
  setOpen: (next: boolean) => void;
  onPick: (type: DocBlockType) => void;
  keepSelection: (event: React.MouseEvent) => void;
  compact?: boolean;
}) {
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 8, top: 0 });
  const place = () => {
    const rect = buttonRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = 168;
    setPos({ left: Math.max(8, Math.min(rect.left, window.innerWidth - width - 8)), top: rect.bottom + 4 });
  };
  useEffect(() => {
    if (!open) return;
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open]);
  const menu = open ? (
    <div
      role="menu"
      data-doc-block-menu-list
      style={{ position: "fixed", left: pos.left, top: pos.top, zIndex: 80 }}
      className="grid w-max min-w-[9.5rem] max-w-[calc(100vw-1rem)] grid-cols-2 gap-0.5 rounded-xl border border-paper-300 bg-white p-1 shadow-lift"
    >
      {BLOCK_PICKS.map((item) => (
        <button
          key={item.type}
          type="button"
          role="menuitem"
          onMouseDown={keepSelection}
          onClick={() => onPick(item.type)}
          data-block-pick={item.type}
          className={cn(
            "flex items-center whitespace-nowrap rounded-lg px-2 py-1 text-left text-[calc(13px*var(--fs))] transition hover:bg-paper-200",
            activeBlock?.type === item.type ? "bg-ink-900 font-semibold text-white hover:bg-ink-900" : "text-ink-700",
          )}
        >
          {item.label}
        </button>
      ))}
    </div>
  ) : null;
  return (
    <div className="relative flex-none" data-doc-block-menu>
      <button
        ref={buttonRef}
        type="button"
        onMouseDown={keepSelection}
        onClick={() => {
          if (!open) place();
          setOpen(!open);
        }}
        aria-expanded={open}
        aria-label="문단 종류"
        data-doc-block-menu-toggle
        className={cn(
          "inline-flex flex-none items-center gap-0.5 whitespace-nowrap rounded-lg px-2 font-semibold text-ink-700 transition hover:bg-paper-200",
          compact ? "h-7 text-[calc(13px*var(--fs))]" : "h-8 text-[calc(13.5px*var(--fs))]",
        )}
      >
        {blockTypeLabel(activeBlock?.type)}
        <span aria-hidden="true" className="text-[0.72em] text-ink-400">▾</span>
      </button>
      {menu ? createPortal(menu, document.body) : null}
    </div>
  );
}

/** A126: 어느 툴바에서도 한 번에 누르는 체크박스 블록 전환 버튼. */
function QuickTodoButton({
  activeBlock,
  onToggle,
  keepSelection,
  compact,
}: {
  activeBlock: DocBlock | null;
  onToggle: () => void;
  keepSelection: (event: React.MouseEvent) => void;
  compact?: boolean;
}) {
  const on = activeBlock?.type === "todo";
  return (
    <button
      type="button"
      onMouseDown={keepSelection}
      onClick={onToggle}
      aria-pressed={on}
      aria-label="체크박스"
      data-doc-quick-todo
      className={cn(
        "inline-flex flex-none items-center gap-1 whitespace-nowrap rounded-lg px-2 font-medium transition",
        compact ? "h-7 text-[calc(13px*var(--fs))]" : "h-8 text-[calc(13.5px*var(--fs))]",
        on ? "bg-ink-900 text-white" : "text-ink-700 hover:bg-paper-200",
      )}
    >
      ☑ 체크
    </button>
  );
}

/** A126: `/` 를 친 자리 바로 아래에 뜨는 블록 선택 메뉴 — 키보드·터치 모두 지원. */
function SlashMenu({
  query,
  index,
  onHover,
  onPick,
  keepSelection,
}: {
  query: string;
  index: number;
  onHover: (index: number) => void;
  onPick: (type: DocBlockType) => void;
  keepSelection: (event: React.MouseEvent) => void;
}) {
  const options = slashOptions(query);
  return (
    <div
      role="listbox"
      data-slash-menu
      aria-label="블록 고르기"
      className="absolute left-0 top-full z-40 mt-1 max-h-64 w-[min(17rem,calc(100vw-2.5rem))] overflow-y-auto rounded-xl border border-paper-300 bg-white p-1 shadow-lift"
    >
      <p className="px-2 py-1 text-[calc(11.5px*var(--fs))] text-ink-400">
        {query ? `/${query}` : "/"} — 블록 고르기
      </p>
      {options.length === 0 ? (
        <p className="px-2 py-2 text-[calc(12.5px*var(--fs))] text-ink-400">맞는 블록이 없어요</p>
      ) : (
        <div className="grid grid-cols-2 gap-0.5">
          {options.map((item, i) => (
            <button
              key={item.type}
              type="button"
              role="option"
              aria-selected={i === index}
              data-slash-option={item.type}
              onMouseDown={keepSelection}
              onMouseEnter={() => onHover(i)}
              onClick={() => onPick(item.type)}
              className={cn(
                "flex items-center whitespace-nowrap rounded-lg px-2 py-1 text-left text-[calc(13px*var(--fs))] transition",
                i === index ? "bg-ink-900 font-semibold text-white" : "text-ink-700 hover:bg-paper-200",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ToolButton({
  label,
  onClick,
  active,
  children,
  bold,
  italic,
  underline,
  strike,
  compact,
}: {
  label: string;
  onClick: () => void;
  active: boolean;
  children: React.ReactNode;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      aria-label={label}
      aria-pressed={active}
      data-tip={label}
      data-doc-command={label}
      className={cn(
        "flex flex-none items-center justify-center rounded-lg text-ink-600 transition hover:bg-paper-200 active:scale-95",
        compact ? "h-7 min-w-7 px-1 text-[calc(13.5px*var(--fs))]" : "h-9 w-9 text-[calc(16px*var(--fs))]",
        active && "bg-ink-900 text-white",
        bold && "font-bold",
        italic && "italic",
        underline && "underline",
        strike && "line-through",
      )}
    >
      {children}
    </button>
  );
}

function BlockRow({
  block,
  number,
  active,
  placeholder,
  busy,
  register,
  onFocus,
  onInput,
  onKeyDown,
  onPaste,
  onToggle,
  onEmoji,
  onRemove,
  patch,
}: {
  block: DocBlock;
  number: number | null;
  active: boolean;
  placeholder: string;
  busy: boolean;
  register: (node: HTMLDivElement | null) => void;
  onFocus: () => void;
  onInput: (spans: DocSpan[]) => void;
  onKeyDown: (event: React.KeyboardEvent<HTMLDivElement>) => void;
  onPaste: (event: React.ClipboardEvent<HTMLDivElement>) => void;
  onToggle: () => void;
  onEmoji: () => void;
  onRemove: () => void;
  patch: (next: Partial<DocBlock>) => void;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [copied, setCopied] = useState(false);
  const html = spansToHtml(block.spans);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (node.innerHTML === html) return;
    // 타이핑 중인 칸의 HTML 은 건드리지 않습니다(커서가 튀지 않게).
    if (document.activeElement === node) return;
    node.innerHTML = html || "";
  });

  if (block.type === "divider") {
    return (
      <div className="group relative my-2 flex items-center gap-2">
        <hr className="my-2 flex-1 border-paper-300" />
        <button
          type="button"
          onClick={onRemove}
          aria-label="구분선 지우기"
          className="text-[calc(12px*var(--fs))] text-ink-300 opacity-0 transition group-hover:opacity-100 focus:opacity-100"
        >
          ×
        </button>
      </div>
    );
  }

  /* A126: 토글 — 제목 줄(contentEditable) + 펼친 내부 본문(textarea, 줄바꿈 = 문단). */
  if (block.type === "toggle") {
    const open = !block.collapsed;
    return (
      <div
        data-doc-block="toggle"
        data-doc-block-active={active ? "true" : undefined}
        className="group relative px-0.5"
      >
        <div className="flex items-start gap-1.5">
          <button
            type="button"
            onClick={() => patch({ collapsed: !block.collapsed })}
            aria-expanded={open}
            aria-label={open ? "토글 접기" : "토글 펼치기"}
            data-toggle-arrow
            className="mt-[0.15em] flex h-5 w-5 flex-none items-center justify-center rounded text-[calc(12px*var(--fs))] text-ink-500 transition hover:bg-paper-200"
          >
            {open ? "▾" : "▸"}
          </button>
          <div
            ref={(node) => {
              ref.current = node;
              register(node);
            }}
            contentEditable
            suppressContentEditableWarning
            role="textbox"
            aria-multiline
            aria-label="토글 제목"
            data-doc-input="toggle"
            spellCheck={false}
            onFocus={onFocus}
            onInput={() => onInput(spansFromHtml(ref.current))}
            onKeyDown={onKeyDown}
            onPaste={onPaste}
            style={{ lineHeight: "var(--doc-rule)" }}
            className="min-w-0 flex-1 whitespace-pre-wrap break-words font-medium outline-none"
          />
          <button
            type="button"
            onClick={onRemove}
            aria-label="토글 지우기"
            className="flex-none px-1 text-[calc(12px*var(--fs))] text-ink-300 opacity-0 transition hover:text-rose-500 group-hover:opacity-100 focus:opacity-100"
          >
            ×
          </button>
        </div>
        {open ? (
          <textarea
            value={block.childrenText ?? ""}
            onChange={(event) => patch({ childrenText: event.target.value })}
            placeholder="토글 안 내용"
            aria-label="토글 내용"
            data-toggle-body
            rows={Math.max(2, (block.childrenText ?? "").split("\n").length)}
            className="ml-6 mt-1 block w-[calc(100%-1.5rem)] resize-y rounded-lg border border-paper-200 bg-paper-50/70 px-2 py-1 text-[calc(14px*var(--fs))] leading-relaxed text-ink-700 outline-none placeholder:text-ink-300 focus:border-paper-400"
          />
        ) : null}
      </div>
    );
  }

  /* A126: 코드 블록 — 언어 선택·복사 버튼·고정폭 입력. */
  if (block.type === "code") {
    const code = block.spans.map((span) => span.text).join("");
    const languages = Array.from(new Set([block.language || "plain text", ...CODE_LANGUAGES]));
    const copyCode = async () => {
      try {
        await navigator.clipboard.writeText(code);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1200);
      } catch {
        /* 클립보드를 못 쓰면 조용히 넘어갑니다. */
      }
    };
    return (
      <div
        data-doc-block="code"
        data-doc-block-active={active ? "true" : undefined}
        className="group relative my-1.5 rounded-xl border border-paper-300 bg-paper-50 px-2 py-1.5"
      >
        <div className="mb-1 flex items-center gap-1">
          <select
            value={block.language || "plain text"}
            onChange={(event) => patch({ language: event.target.value })}
            aria-label="코드 언어"
            data-code-language
            className="h-6 rounded-md border border-paper-300 bg-white px-1 text-[calc(12px*var(--fs))] text-ink-600 outline-none"
          >
            {languages.map((lang) => (
              <option key={lang} value={lang}>
                {lang}
              </option>
            ))}
          </select>
          <span className="ml-auto" />
          <button
            type="button"
            onClick={() => void copyCode()}
            data-code-copy
            className="flex-none rounded-md px-1.5 py-0.5 text-[calc(12px*var(--fs))] font-medium text-ink-500 transition hover:bg-paper-200"
          >
            {copied ? "복사됨" : "복사"}
          </button>
          <button
            type="button"
            onClick={onRemove}
            aria-label="코드 블록 지우기"
            className="flex-none rounded-md px-1 text-[calc(13px*var(--fs))] text-ink-300 transition hover:text-rose-500"
          >
            ×
          </button>
        </div>
        <textarea
          value={code}
          onChange={(event) => patch({ spans: event.target.value ? [{ text: event.target.value }] : [] })}
          aria-label="코드"
          spellCheck={false}
          data-code-input
          placeholder="코드를 적어 보세요"
          rows={Math.max(2, code.split("\n").length)}
          className="block w-full resize-y rounded-lg border border-paper-200 bg-white/85 px-2 py-1.5 font-mono text-[calc(13px*var(--fs))] leading-relaxed text-ink-800 outline-none placeholder:text-ink-300 focus:border-paper-400"
        />
      </div>
    );
  }

  /* A126: 표 — 2×2 기본, 각 셀 인라인 입력, + 행/열·− 행/열·머리글 전환, 모바일 가로 스크롤. */
  if (block.type === "table") {
    const rows = block.rows && block.rows.length > 0 ? block.rows : [["", ""], ["", ""]];
    const width = Math.max(...rows.map((row) => row.length), 1);
    const header = block.hasColumnHeader !== false;
    const normalize = (source: string[][], nextWidth: number) =>
      source.map((row) => Array.from({ length: nextWidth }, (_, index) => row[index] ?? ""));
    const setCell = (r: number, c: number, value: string) => {
      const next = rows.map((row, ri) =>
        Array.from({ length: width }, (_, ci) => (ri === r && ci === c ? value : row[ci] ?? "")),
      );
      patch({ rows: next, tableWidth: width });
    };
    const addRow = () =>
      patch({ rows: [...normalize(rows, width), Array.from({ length: width }, () => "")], tableWidth: width });
    const addColumn = () =>
      patch({ rows: rows.map((row) => [...Array.from({ length: width }, (_, i) => row[i] ?? ""), ""]), tableWidth: width + 1 });
    const removeRow = () => {
      if (rows.length <= 1) return;
      patch({ rows: normalize(rows.slice(0, -1), width), tableWidth: width });
    };
    const removeColumn = () => {
      if (width <= 1) return;
      patch({ rows: normalize(rows.map((row) => row.slice(0, width - 1)), width - 1), tableWidth: width - 1 });
    };
    return (
      <div
        data-doc-block="table"
        data-doc-block-active={active ? "true" : undefined}
        className="group relative my-1.5 px-0.5"
      >
        <div className="overflow-x-auto rounded-lg border border-paper-300" data-doc-table-scroll>
          <table className="w-full min-w-max border-collapse text-[calc(13.5px*var(--fs))]" data-doc-table>
            <tbody>
              {rows.map((row, r) => (
                <tr key={r}>
                  {Array.from({ length: width }, (_, c) => {
                    const value = row[c] ?? "";
                    const input = (
                      <input
                        value={value}
                        onChange={(event) => setCell(r, c, event.target.value)}
                        aria-label={`표 ${r + 1}행 ${c + 1}열`}
                        data-table-cell={`${r}-${c}`}
                        className="w-full min-w-[5.5rem] bg-transparent px-2 py-1 text-inherit outline-none"
                      />
                    );
                    return header && r === 0 ? (
                      <th key={c} scope="col" className="border border-paper-200 bg-paper-100 p-0 text-left font-semibold text-ink-800">
                        {input}
                      </th>
                    ) : (
                      <td key={c} className="border border-paper-200 p-0 align-top text-ink-700">
                        {input}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1" data-table-controls>
          <TableControl label="+ 행" onClick={addRow} />
          <TableControl label="+ 열" onClick={addColumn} />
          <TableControl label="− 행" onClick={removeRow} disabled={rows.length <= 1} />
          <TableControl label="− 열" onClick={removeColumn} disabled={width <= 1} />
          <TableControl label={header ? "머리글 끄기" : "머리글 켜기"} onClick={() => patch({ hasColumnHeader: !header })} />
          <TableControl label="표 지우기" onClick={onRemove} danger />
        </div>
      </div>
    );
  }

  /* A126: 북마크 — 주소·설명 입력 + 안전한 주소만 새 탭 링크 카드. */
  if (block.type === "bookmark") {
    const href = sanitizeHref(block.url ?? "");
    return (
      <div
        data-doc-block="bookmark"
        data-doc-block-active={active ? "true" : undefined}
        className="group relative my-1.5 rounded-xl border border-paper-300 bg-paper-50 p-2"
      >
        <div className="flex flex-wrap items-center gap-1">
          <input
            value={block.url ?? ""}
            onChange={(event) => patch({ url: event.target.value })}
            placeholder="https://"
            inputMode="url"
            aria-label="북마크 주소"
            data-bookmark-url
            className="min-w-0 flex-1 rounded-lg border border-paper-300 bg-white px-2 py-1 text-[calc(13px*var(--fs))] outline-none focus:border-ink-500"
          />
          <input
            value={block.caption ?? ""}
            onChange={(event) => patch({ caption: event.target.value })}
            placeholder="설명 (선택)"
            aria-label="북마크 설명"
            data-bookmark-caption
            className="w-[8rem] min-w-0 flex-none rounded-lg border border-paper-300 bg-white px-2 py-1 text-[calc(13px*var(--fs))] outline-none focus:border-ink-500"
          />
          <button
            type="button"
            onClick={onRemove}
            aria-label="북마크 지우기"
            className="flex-none px-1 text-[calc(13px*var(--fs))] text-ink-300 transition hover:text-rose-500"
          >
            ×
          </button>
        </div>
        {href ? (
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            data-bookmark-card
            className="mt-1.5 flex items-center gap-2 rounded-lg border border-paper-200 bg-white px-2.5 py-2 transition hover:border-paper-400"
          >
            <span className="flex h-7 w-7 flex-none items-center justify-center rounded-md bg-paper-200 text-[calc(13px*var(--fs))]">🔗</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[calc(13.5px*var(--fs))] font-semibold text-ink-800">{block.caption?.trim() || href}</span>
              <span className="block truncate text-[calc(11.5px*var(--fs))] text-ink-400">{href}</span>
            </span>
          </a>
        ) : (
          <p className="mt-1 text-[calc(12px*var(--fs))] text-ink-400">
            {block.url?.trim() ? "안전한 주소(https:// 등)를 넣어야 링크 카드가 만들어져요" : "주소를 넣으면 새 탭으로 열리는 링크 카드가 됩니다"}
          </p>
        )}
      </div>
    );
  }

  const tone = toneHex(block.tone);

  return (
    <div
      data-doc-block={block.type}
      data-doc-block-active={active ? "true" : undefined}
      data-doc-block-checked={block.type === "todo" ? (block.checked ? "true" : "false") : undefined}
      /* A48: 줄마다 네모 테두리를 치지 않습니다 — 인용구는 왼쪽 선, 강조 박스는 배경만.
         위아래 여백도 두지 않아 줄노트 가로선과 글자 줄이 1:1로 맞습니다. */
      className={cn(
        "group relative flex items-start gap-1.5 px-0.5",
        block.type === "quote" && "border-l-[3px] pl-2.5",
        block.type === "quote" && !tone && "border-paper-400",
        block.type === "callout" && "rounded-md px-2",
        (block.type === "heading" || block.type === "heading1" || block.type === "heading2" || block.type === "heading3") && "pt-1",
      )}
      style={
        block.type === "quote" && tone
          ? { borderColor: tone, backgroundColor: `${tone}55` }
          : block.type === "callout"
            ? { backgroundColor: tone ?? "#f8f2dd" }
            : undefined
      }
    >
      {block.type === "todo" ? (
        <button
          type="button"
          onClick={onToggle}
          aria-label={block.checked ? "체크 해제" : "체크"}
          aria-pressed={!!block.checked}
          data-on={block.checked ? "true" : undefined}
          className={cn(
            "chk mt-[0.28em] flex h-[17px] w-[17px] flex-none items-center justify-center rounded-[4px] border",
            block.checked ? "border-sage-500 bg-sage-500 text-white" : "border-paper-400 hover:border-ink-500",
          )}
        >
          {block.checked ? (
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="m5 13 4 4L19 7" />
            </svg>
          ) : null}
        </button>
      ) : null}

      {block.type === "numbered" ? (
        <span
          data-numbered-index
          className="mt-[0.05em] min-w-[1.15rem] flex-none whitespace-nowrap text-right text-[calc(14.5px*var(--fs))] font-medium tabular-nums leading-[var(--doc-rule)] text-ink-500"
        >
          {number ?? 1}.
        </span>
      ) : null}

      {block.type === "callout" ? (
        <button
          type="button"
          onClick={onEmoji}
          aria-label="강조 아이콘 바꾸기"
          className="mt-[0.1em] flex h-6 w-6 flex-none items-center justify-center rounded-md text-[calc(15px*var(--fs))] transition hover:bg-black/5"
        >
          {block.emoji || "💡"}
        </button>
      ) : null}

      {block.type === "bullet" ? <span className="mt-[0.45em] h-1.5 w-1.5 flex-none rounded-full bg-ink-400" /> : null}

      <div
        ref={(node) => {
          ref.current = node;
          register(node);
        }}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline
        aria-label={block.type === "callout" ? "강조 박스 내용" : block.type === "quote" ? "인용구 내용" : "본문"}
        data-doc-input={block.type}
        data-placeholder={placeholder || undefined}
        spellCheck={false}
        onFocus={onFocus}
        onInput={() => onInput(spansFromHtml(ref.current))}
        onKeyDown={onKeyDown}
        onPaste={onPaste}
        onClick={(event) => {
          // A124: 편집 중에는 Ctrl(⌘)+클릭으로 링크를 새 탭에서 열 수 있게 합니다.
          if (!event.metaKey && !event.ctrlKey) return;
          const anchor = (event.target as HTMLElement | null)?.closest("a");
          if (!anchor) return;
          const href = sanitizeHref(anchor.getAttribute("href"));
          if (!href) return;
          event.preventDefault();
          window.open(href, "_blank", "noopener,noreferrer");
        }}
        style={{ lineHeight: "var(--doc-rule)" }}
        className={cn(
          "min-w-0 flex-1 whitespace-pre-wrap break-words outline-none",
          placeholder && "empty:before:pointer-events-none empty:before:text-ink-300 empty:before:content-[attr(data-placeholder)]",
          block.type === "heading1" && "text-[calc(20px*var(--fs))] font-bold",
          (block.type === "heading" || block.type === "heading2") && "text-[calc(17px*var(--fs))] font-semibold",
          block.type === "heading3" && "text-[calc(15px*var(--fs))] font-semibold text-ink-700",
          block.type === "quote" && "text-ink-700",
          block.type === "todo" && block.checked && "text-ink-400 line-through",
        )}
      />
    </div>
  );
}

function TableControl({
  label,
  onClick,
  disabled,
  danger,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "h-6 flex-none whitespace-nowrap rounded-md border border-paper-300 bg-white px-1.5 text-[calc(11.5px*var(--fs))] font-medium transition disabled:opacity-40",
        danger ? "text-rose-500 hover:border-rose-300 hover:bg-rose-50" : "text-ink-600 hover:border-ink-400 hover:bg-paper-100",
      )}
    >
      {label}
    </button>
  );
}

/* ─────────────────────────── 읽기 전용 보기 ─────────────────────────── */

/** A126: 읽기 화면의 코드 블록 — 복사 버튼 포함. */
function CodeBlockView({ block }: { block: DocBlock }) {
  const [copied, setCopied] = useState(false);
  const code = (block.spans ?? []).map((span) => span.text).join("");
  const copy = async (event: React.MouseEvent) => {
    event.stopPropagation();
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1200);
    } catch {
      /* noop */
    }
  };
  return (
    <div data-doc-view-code className="my-1.5 overflow-hidden rounded-lg border border-paper-300 bg-paper-50">
      <div className="flex items-center justify-between gap-2 border-b border-paper-200 px-2 py-1">
        <span className="text-[calc(11.5px*var(--fs))] font-medium text-ink-400">{block.language || "plain text"}</span>
        <button
          type="button"
          data-code-copy
          onClick={(event) => void copy(event)}
          className="rounded-md px-1.5 py-0.5 text-[calc(11.5px*var(--fs))] font-medium text-ink-500 transition hover:bg-paper-200"
        >
          {copied ? "복사됨" : "복사"}
        </button>
      </div>
      <pre className="overflow-x-auto px-2.5 py-1.5 font-mono text-[calc(13px*var(--fs))] leading-relaxed text-ink-800">
        <code>{code}</code>
      </pre>
    </div>
  );
}

/** 저장된 문서를 상세 화면에서 읽습니다(편집기에 들어가기 전 모양). */
export function DocView({
  doc,
  className,
  onToggleTodo,
}: {
  doc: Doc;
  className?: string;
  /** A126: 읽기 화면에서 체크박스를 누르면 편집 모드 없이 바로 체크 상태를 바꿉니다. */
  onToggleTodo?: (blockId: string, nextChecked: boolean) => void;
}) {
  const [openToggles, setOpenToggles] = useState<Record<string, boolean>>({});
  if (!doc || doc.blocks.length === 0) return null;
  const numbers = new Map<string, number>();
  let running = 0;
  for (const block of doc.blocks) {
    if (block.type === "numbered") {
      running += 1;
      numbers.set(block.id, running);
    } else {
      running = 0;
    }
  }
  return (
    <div
      className={cn("doc-view space-y-0.5", className)}
      data-doc-view
      onClick={(event) => {
        // A124: 링크를 누르면 새 탭으로 열리고, 편집 모드로 들어가지 않게 여기서 버블을 막습니다.
        if ((event.target as HTMLElement | null)?.closest("a")) event.stopPropagation();
      }}
    >
      {/* A48: 저장된 날씨·기분 스탬프도 그대로 — 주간 전체 펼치기에서도 보입니다. */}
      {hasStamp(doc.stamp) ? (
        <p className="mb-0.5 flex items-center gap-1 text-[calc(15px*var(--fs))] leading-none" data-doc-view-stamp>
          {doc.stamp.weather ? <span>{doc.stamp.weather}</span> : null}
          {doc.stamp.mood ? <span>{doc.stamp.mood}</span> : null}
        </p>
      ) : null}
      {doc.blocks.map((block) => {
        /* A124: 읽기 보기에서는 맨 URL 도 자동으로 클릭 가능한 링크로 보여 줍니다. */
        const spans = block.spans.length > 0 ? spansToHtml(block.spans, { autoLink: true }) : "";
        if (block.type === "divider") return <hr key={block.id} className="my-3 border-paper-300" />;
        const body = spans ? <span dangerouslySetInnerHTML={{ __html: spans }} /> : null;
        if (block.type === "todo") {
          const markClass = cn(
            "mt-[0.3em] flex h-[15px] w-[15px] flex-none items-center justify-center rounded-[4px] border text-[calc(10px*var(--fs))]",
            block.checked ? "border-sage-500 bg-sage-500 text-white" : "border-paper-400",
          );
          return (
            <div key={block.id} className="flex items-start gap-2">
              {onToggleTodo ? (
                <button
                  type="button"
                  data-doc-view-todo
                  aria-label={block.checked ? "체크 해제" : "체크"}
                  aria-pressed={!!block.checked}
                  onClick={(event) => {
                    event.stopPropagation();
                    onToggleTodo(block.id, !block.checked);
                  }}
                  className={cn(markClass, !block.checked && "hover:border-ink-500")}
                >
                  {block.checked ? "✓" : ""}
                </button>
              ) : (
                <span className={markClass}>{block.checked ? "✓" : ""}</span>
              )}
              <span className={cn("min-w-0 flex-1", block.checked && "text-ink-400 line-through")}>{body}</span>
            </div>
          );
        }
        if (block.type === "numbered") {
          return (
            <div key={block.id} className="flex items-start gap-2">
              <span className="min-w-[1.2rem] flex-none text-right text-[calc(14px*var(--fs))] tabular-nums text-ink-500">
                {numbers.get(block.id) ?? 1}.
              </span>
              <span className="min-w-0 flex-1">{body}</span>
            </div>
          );
        }
        if (block.type === "toggle") {
          const open = openToggles[block.id] ?? !block.collapsed;
          return (
            <div key={block.id} data-doc-view-toggle>
              <button
                type="button"
                aria-expanded={open}
                onClick={(event) => {
                  event.stopPropagation();
                  setOpenToggles((prev) => ({ ...prev, [block.id]: !open }));
                }}
                className="flex w-full items-start gap-1.5 text-left"
              >
                <span className="mt-[0.15em] flex h-5 w-5 flex-none items-center justify-center rounded text-[calc(12px*var(--fs))] text-ink-500">
                  {open ? "▾" : "▸"}
                </span>
                <span className="min-w-0 flex-1 font-medium">{body}</span>
              </button>
              {open && (block.childrenText ?? "").trim() ? (
                <div className="ml-6 mt-0.5 whitespace-pre-wrap break-words text-ink-700" data-doc-view-toggle-body>
                  {block.childrenText}
                </div>
              ) : null}
            </div>
          );
        }
        if (block.type === "code") {
          return <CodeBlockView key={block.id} block={block} />;
        }
        if (block.type === "bookmark") {
          const href = sanitizeHref(block.url ?? "");
          if (!href) {
            return (
              <p key={block.id} className="text-ink-400">
                {block.caption || block.url}
              </p>
            );
          }
          return (
            <a
              key={block.id}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              data-doc-view-bookmark
              className="my-1 flex items-center gap-2 rounded-lg border border-paper-300 bg-white px-2.5 py-2 transition hover:border-paper-400"
            >
              <span className="flex h-7 w-7 flex-none items-center justify-center rounded-md bg-paper-200 text-[calc(13px*var(--fs))]">🔗</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[calc(13.5px*var(--fs))] font-semibold text-ink-800">{block.caption?.trim() || href}</span>
                <span className="block truncate text-[calc(11.5px*var(--fs))] text-ink-400">{href}</span>
              </span>
            </a>
          );
        }
        if (block.type === "table") {
          const rows = block.rows ?? [];
          const header = block.hasColumnHeader !== false;
          return (
            <div key={block.id} className="my-1.5 overflow-x-auto rounded-lg border border-paper-300" data-doc-view-table>
              <table className="w-full min-w-max border-collapse text-[calc(13.5px*var(--fs))]">
                <tbody>
                  {rows.map((row, r) => (
                    <tr key={r}>
                      {(row ?? []).map((cell, c) =>
                        header && r === 0 ? (
                          <th key={c} scope="col" className="border border-paper-200 bg-paper-100 px-2 py-1 text-left font-semibold text-ink-800">
                            {cell}
                          </th>
                        ) : (
                          <td key={c} className="border border-paper-200 px-2 py-1 align-top text-ink-700">
                            {cell}
                          </td>
                        ),
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        if (block.type === "quote") {
          return (
            <blockquote
              key={block.id}
              className="my-1 border-l-[3px] border-paper-400 pl-2.5 text-ink-700"
              style={toneHex(block.tone) ? { borderColor: toneHex(block.tone) ?? undefined } : undefined}
            >
              {body}
            </blockquote>
          );
        }
        if (block.type === "callout") {
          return (
            <div
              key={block.id}
              className="my-1.5 flex items-start gap-2 rounded-lg px-2 py-1.5"
              style={{ backgroundColor: toneHex(block.tone) ?? "#f8f2dd" }}
            >
              <span className="flex-none">{block.emoji || "💡"}</span>
              <span className="min-w-0 flex-1">{body}</span>
            </div>
          );
        }
        if (block.type === "bullet") {
          return (
            <div key={block.id} className="flex items-start gap-2">
              <span className="mt-[0.55em] h-1.5 w-1.5 flex-none rounded-full bg-ink-400" />
              <span className="min-w-0 flex-1">{body}</span>
            </div>
          );
        }
        if (block.type === "heading1") {
          return (
            <p key={block.id} className="mt-2 text-[calc(19px*var(--fs))] font-bold text-ink-900">
              {body}
            </p>
          );
        }
        if (block.type === "heading" || block.type === "heading2") {
          return (
            <p key={block.id} className="mt-2 text-[calc(16px*var(--fs))] font-semibold text-ink-900">
              {body}
            </p>
          );
        }
        if (block.type === "heading3") {
          return (
            <p key={block.id} className="mt-1.5 text-[calc(15px*var(--fs))] font-semibold text-ink-700">
              {body}
            </p>
          );
        }
        return (
          <p key={block.id} className="leading-[1.78]">
            {body}
          </p>
        );
      })}
    </div>
  );
}
