"use client";

/**
 * A45: 서식 있는 본문 편집기 — 일기·노트·아카이브가 함께 씁니다.
 *
 * 블록(문단·인용구·강조 박스·체크리스트)마다 contenteditable 한 칸을 두고, 툴바는 그 칸의
 * 선택 영역에 노션과 같은 서식(굵게·밑줄·취소선·글자색·파스텔 형광펜)을 겁니다. 화면의
 * HTML 은 `doc.ts` 의 스팬으로, 다시 노션 블록으로 저장됩니다. PC·모바일 모두 같은 조작입니다.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { paperBackground, type PaperStyle } from "@/lib/paper";
import { isUrlLike, linkifyText, normalizeUrlInput, sanitizeHref } from "@/lib/richtext";
import {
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

/** A118: 접이식 툴바의 기본 1줄 메뉴에 보이는 문단 종류 이름. */
const BLOCK_PICKS: { type: DocBlockType; label: string }[] = [
  { type: "paragraph", label: "본문" },
  { type: "todo", label: "체크" },
  { type: "bullet", label: "목록" },
  { type: "quote", label: "인용" },
  { type: "callout", label: "강조" },
];

function blockTypeLabel(type: DocBlockType | undefined): string {
  if (type === "heading1") return "제목1";
  if (type === "heading" || type === "heading2") return "제목2";
  if (type === "heading3") return "제목3";
  if (type === "todo") return "체크";
  if (type === "bullet") return "목록";
  if (type === "quote") return "인용";
  if (type === "callout") return "강조";
  if (type === "divider") return "구분선";
  return "본문";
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
}) {
  const [activeId, setActiveId] = useState<string | null>(doc.blocks[0]?.id ?? null);
  const [focused, setFocused] = useState(autoFocus);
  const [selectionBusy, setSelectionBusy] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [blockMenuOpen, setBlockMenuOpen] = useState(false);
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
  const addLink = () => {
    const selection = window.getSelection();
    const node = activeId ? nodes.current.get(activeId) : null;
    let existing: HTMLAnchorElement | null = null;
    let selectedText = "";
    if (selection && selection.rangeCount > 0) {
      selectedText = selection.toString().trim();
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
    }
    const initial = existing
      ? sanitizeHref(existing.getAttribute("href")) ?? existing.getAttribute("href") ?? "https://"
      : isUrlLike(selectedText)
        ? normalizeUrlInput(selectedText) ?? "https://"
        : "https://";
    promptingRef.current = true;
    const raw = window.prompt("링크 주소를 넣어 주세요 (비우고 확인하면 링크를 풉니다)", initial);
    promptingRef.current = false;
    if (raw === null || !activeId || !node) return;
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
    const next: DocBlock = {
      ...block,
      type,
      ...(type === "callout" ? { emoji: block.emoji ?? "💡", tone: block.tone ?? ("yellow" as DocColor) } : {}),
      ...(type === "quote" ? { tone: block.tone ?? ("gray" as DocColor) } : {}),
      ...(type === "todo" ? { checked: block.checked ?? false } : {}),
    };
    patchBlock(block.id, next);
    setActiveId(block.id);
  };

  const addBlockAfter = (id: string, tail: DocSpan[] = []) => {
    const index = doc.blocks.findIndex((block) => block.id === id);
    const source = doc.blocks[index];
    const next: DocBlock = {
      id: newBlockId(),
      type: "paragraph",
      spans: tail,
      // 체크리스트 안에서 Enter 를 누르면 다음 줄도 체크리스트로 이어집니다.
      ...(source?.type === "todo" ? { type: "todo" as DocBlockType, checked: false } : {}),
      ...(source?.type === "bullet" ? { type: "bullet" as DocBlockType } : {}),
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

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>, block: DocBlock) => {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      const node = nodes.current.get(block.id);
      const offset = node ? caretOffset(node) : blockText(block).length;
      const { head, tail } = splitSpans(block.spans, offset);
      if (tail.length > 0) {
        const index = doc.blocks.findIndex((item) => item.id === block.id);
        const next: DocBlock = {
          id: newBlockId(),
          type: block.type === "todo" ? "todo" : block.type === "bullet" ? "bullet" : "paragraph",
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
  return (
    <div
      className={cn("doc-editor", className)}
      data-doc-editor
      data-paper={paper}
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
          <div className="relative flex-none" data-doc-block-menu>
            <button
              type="button"
              onMouseDown={keepSelection}
              onClick={() => setBlockMenuOpen((v) => !v)}
              aria-expanded={blockMenuOpen}
              aria-label="문단 종류"
              data-doc-block-menu-toggle
              className="inline-flex h-7 flex-none items-center gap-0.5 whitespace-nowrap rounded-lg px-2 text-[calc(13px*var(--fs))] font-semibold text-ink-700 transition hover:bg-paper-200"
            >
              {blockTypeLabel(activeBlock?.type)}
              <span aria-hidden="true" className="text-[0.72em] text-ink-400">▾</span>
            </button>
            {blockMenuOpen ? (
              <div
                role="menu"
                data-doc-block-menu-list
                className="absolute left-0 top-full z-30 mt-1 flex min-w-[6.5rem] flex-col gap-0.5 rounded-xl border border-paper-300 bg-white p-1 shadow-lift"
              >
                {BLOCK_PICKS.map((item) => (
                  <button
                    key={item.type}
                    type="button"
                    role="menuitem"
                    onMouseDown={keepSelection}
                    onClick={() => {
                      setBlockType(item.type);
                      setBlockMenuOpen(false);
                    }}
                    className={cn(
                      "flex items-center whitespace-nowrap rounded-lg px-2 py-1 text-left text-[calc(13px*var(--fs))] transition hover:bg-paper-200",
                      activeBlock?.type === item.type ? "bg-ink-900 font-semibold text-white hover:bg-ink-900" : "text-ink-700",
                    )}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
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
            <ToolButton label="링크" onClick={addLink} active={false} compact>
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
          <ToolButton label="링크" onClick={addLink} active={false} compact={compact}>
            🔗
          </ToolButton>
          <ToolButton label="서식 지우기" onClick={() => command("removeFormat")} active={false} compact={compact}>
            ⌫
          </ToolButton>
        </div>

        <span className={cn("w-px bg-paper-300", compact ? "h-5" : "h-6")} aria-hidden />

        <div className="flex items-center gap-1" data-doc-block-types>
          {(
            [
              { type: "paragraph", label: "본문" },
              { type: "todo", label: "체크" },
              { type: "bullet", label: "목록" },
              { type: "quote", label: "인용" },
              { type: "callout", label: "강조" },
            ] as { type: DocBlockType; label: string }[]
          ).map((item) => (
            <button
              key={item.type}
              type="button"
              onMouseDown={keepSelection}
              onClick={() => setBlockType(item.type)}
              aria-pressed={activeBlock?.type === item.type}
              data-tip={item.label}
              data-block-type={item.type}
              className={cn(
                "flex-none whitespace-nowrap rounded-full font-medium transition active:scale-95",
                compact ? "px-2 py-0.5 text-[calc(12.5px*var(--fs))]" : "px-3 py-1.5 text-[calc(14px*var(--fs))]",
                activeBlock?.type === item.type ? "bg-ink-900 text-white" : "text-ink-500 hover:bg-paper-200",
              )}
            >
              {item.label}
            </button>
          ))}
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
          <BlockRow
            key={block.id}
            block={block}
            active={activeBlock?.id === block.id}
            placeholder={showPlaceholder ? placeholder : ""}
            busy={selectionBusy}
            register={(node) => {
              nodes.current.set(block.id, node);
            }}
            onFocus={() => setActiveId(block.id)}
            onInput={(spans) => patchBlock(block.id, { spans })}
            onKeyDown={(event) => onKeyDown(event, block)}
            onPaste={(event) => onPaste(event, block)}
            onToggle={() => patchBlock(block.id, { checked: !block.checked })}
            onEmoji={() => {
              const index = CALLOUT_EMOJIS.indexOf(block.emoji ?? "💡");
              patchBlock(block.id, { emoji: CALLOUT_EMOJIS[(index + 1) % CALLOUT_EMOJIS.length]! });
            }}
            onRemove={() => removeBlock(block.id)}
          />
        ))}
      </div>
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
}: {
  block: DocBlock;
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
}) {
  const ref = useRef<HTMLDivElement | null>(null);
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
          className="text-[calc(12px*var(--fs))] text-ink-300 opacity-0 transition group-hover:opacity-100"
        >
          ×
        </button>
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

/* ─────────────────────────── 읽기 전용 보기 ─────────────────────────── */

/** 저장된 문서를 상세 화면에서 읽습니다(편집기에 들어가기 전 모양). */
export function DocView({ doc, className }: { doc: Doc; className?: string }) {
  if (!doc || doc.blocks.length === 0) return null;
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
          return (
            <div key={block.id} className="flex items-start gap-2">
              <span
                className={cn(
                  "mt-[0.3em] flex h-[15px] w-[15px] flex-none items-center justify-center rounded-[4px] border text-[calc(10px*var(--fs))]",
                  block.checked ? "border-sage-500 bg-sage-500 text-white" : "border-paper-400",
                )}
              >
                {block.checked ? "✓" : ""}
              </span>
              <span className={cn("min-w-0 flex-1", block.checked && "text-ink-400 line-through")}>{body}</span>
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
