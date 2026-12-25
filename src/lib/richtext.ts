/**
 * A5: Notion's `rich_text` property keeps formatting per span.
 *
 * The app stores both views of '기타':
 *  - `memo`     plain text (lists, search, week board first line)
 *  - `memoRich` spans with bold/italic/href so a partial link survives a round trip.
 *
 * The editor uses a small Markdown dialect (`**굵게**`, `*기울임*`, `__밑줄__`, `~~취소선~~`,
 * `` `코드` ``, `[글자](주소)`) so a selection in a plain textarea can carry formatting
 * without a heavyweight editor.
 *
 * A124: 서식과 링크를 섞어 써도(`**[글](주소)**`, `[**글**](주소)`) 왕복에서 잃지 않도록
 * 직접 훑는 파서를 쓰고, 괄호가 든 주소·쿼리·해시도 끝까지 읽습니다.
 */

import type { RichTextSpan } from "./types";

/* ─────────────────────────── 스팬 기본 ─────────────────────────── */

export function plainOfSpans(spans: RichTextSpan[] | undefined | null): string {
  return (spans ?? []).map((span) => span.text).join("");
}

export function spansFromPlain(text: string): RichTextSpan[] {
  return text ? [{ text }] : [];
}

/** Tolerant reader for a JSON payload: ignores anything that is not a span. */
export function coerceSpans(value: unknown): RichTextSpan[] {
  if (!Array.isArray(value)) return [];
  const spans: RichTextSpan[] = [];
  for (const raw of value) {
    if (!raw || typeof raw !== "object") continue;
    const item = raw as Record<string, unknown>;
    const text = typeof item.text === "string" ? item.text : "";
    if (!text) continue;
    const href = typeof item.href === "string" && item.href.trim() ? item.href.trim() : undefined;
    spans.push({
      text,
      ...(item.bold === true ? { bold: true } : {}),
      ...(item.italic === true ? { italic: true } : {}),
      ...(item.underline === true ? { underline: true } : {}),
      ...(item.strike === true ? { strike: true } : {}),
      ...(item.code === true ? { code: true } : {}),
      ...(href ? { href } : {}),
    });
  }
  return normalizeSpans(spans);
}

/** Drops empty spans and merges neighbours that carry the same formatting. */
export function normalizeSpans(spans: RichTextSpan[]): RichTextSpan[] {
  const out: RichTextSpan[] = [];
  for (const span of spans) {
    if (!span.text) continue;
    const next: RichTextSpan = {
      text: span.text,
      ...(span.bold ? { bold: true } : {}),
      ...(span.italic ? { italic: true } : {}),
      ...(span.underline ? { underline: true } : {}),
      ...(span.strike ? { strike: true } : {}),
      ...(span.code ? { code: true } : {}),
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
      (last.href ?? "") === (next.href ?? "")
    ) {
      last.text += next.text;
    } else {
      out.push(next);
    }
  }
  return out;
}

/* ─────────────────────────── 링크 주소 안전 규칙 ─────────────────────────── */

const HTTP_SCHEME = /^https?:\/\//i;
const OTHER_SAFE_SCHEME = /^(mailto:|tel:)/i;
const ANY_SCHEME = /^[a-z][a-z0-9+.-]*:/i;
const BARE_HOST = /^(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:[/?#].*)?$/i;

/**
 * A124: 화면에 `<a href>`로 내보내도 되는 주소만 돌려줍니다.
 * `https://`·`http://`·`mailto:`·`tel:`만 허용하고 `javascript:`·`data:` 등은 null 입니다.
 * 스킴이 빠진 `www.…` · `example.com/…` 는 `https://`를 붙여 살립니다.
 */
export function sanitizeHref(raw: string | null | undefined): string | null {
  const value = (raw ?? "").trim();
  if (!value) return null;
  if (/[\u0000-\u001f\u007f\s]/.test(value)) return null;
  if (HTTP_SCHEME.test(value)) {
    try {
      const parsed = new URL(value);
      return parsed.hostname ? value : null;
    } catch {
      return null;
    }
  }
  if (OTHER_SAFE_SCHEME.test(value)) {
    const colon = value.indexOf(":");
    return colon >= 0 && value.slice(colon + 1).trim() ? value : null;
  }
  if (ANY_SCHEME.test(value)) return null;
  if (BARE_HOST.test(value)) return `https://${value}`;
  return null;
}

/** 선택한 글자가 주소처럼 보이는지 — 링크 걸기 전에 주소 칸을 미리 채울 때 씁니다. */
export function isUrlLike(text: string | null | undefined): boolean {
  const value = (text ?? "").trim();
  return /^(?:https?:\/\/|www\.)\S+$/i.test(value) && sanitizeHref(value) !== null;
}

/** 사용자가 링크 칸에 적은 값을 정리합니다. 위험한 스킴이거나 빈 `https://` 면 null. */
export function normalizeUrlInput(raw: string | null | undefined): string | null {
  const value = (raw ?? "").trim();
  if (!value) return null;
  const direct = sanitizeHref(value);
  if (direct) return direct;
  if (!ANY_SCHEME.test(value) && /^[^\s]+\.[^\s]+$/.test(value)) return sanitizeHref(`https://${value}`);
  return null;
}

/* ─────────────────────────── 맨 URL 자동 링크 ─────────────────────────── */

export interface LinkifiedPiece {
  text: string;
  href?: string;
}

const URL_CANDIDATE = /(?:https?:\/\/|www\.)[^\s<>"']+/gi;
const URL_TAIL_PUNCT = /[.,;:!?'"`\u2018\u2019\u201c\u201d\u2026]/;

function trimUrlTail(candidate: string): string {
  let end = candidate.length;
  const pairs: Record<string, string> = { ")": "(", "]": "[", "}": "{" };
  for (;;) {
    if (end <= 0) break;
    const ch = candidate[end - 1]!;
    if (URL_TAIL_PUNCT.test(ch)) {
      end -= 1;
      continue;
    }
    const opener = pairs[ch];
    if (opener) {
      const slice = candidate.slice(0, end);
      const opens = slice.split(opener).length - 1;
      const closes = slice.split(ch).length - 1;
      if (closes > opens) {
        end -= 1;
        continue;
      }
    }
    break;
  }
  return candidate.slice(0, end);
}

/**
 * A124: 일반 글 안의 맨 URL(`https://…`, `http://…`, `www.…`)을 조각으로 나눕니다.
 * 문장 끝 구두점과 짝이 맞지 않는 닫는 괄호는 주소에서 뗍니다.
 * 짝이 맞는 괄호(`…/마케팅_(경영)`)는 주소의 일부로 남습니다.
 */
export function linkifyText(text: string): LinkifiedPiece[] {
  const out: LinkifiedPiece[] = [];
  if (!text) return out;
  const pattern = new RegExp(URL_CANDIDATE.source, "gi");
  let last = 0;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(text)) !== null) {
    const start = match.index;
    const prev = start > 0 ? text[start - 1]! : "";
    if (prev && /[A-Za-z0-9@._%/-]/.test(prev)) continue;
    const rawCandidate = match[0];
    if (/^www\./i.test(rawCandidate) && !/^www\.[a-z0-9-]+(?:\.[a-z0-9-]+)+/i.test(rawCandidate)) continue;
    const trimmed = trimUrlTail(rawCandidate);
    if (trimmed.length < 4) continue;
    const href = sanitizeHref(trimmed);
    if (!href) continue;
    if (start > last) out.push({ text: text.slice(last, start) });
    out.push({ text: trimmed, href });
    last = start + trimmed.length;
    pattern.lastIndex = last;
  }
  if (last < text.length) out.push({ text: text.slice(last) });
  return out;
}

/* ─────────────────────────── 마크다운 인라인 파서 ─────────────────────────── */

interface InlineStyle {
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  code?: boolean;
  href?: string;
}

const ESCAPABLE = /[\\`*_~[\]]/;

interface LinkMatch {
  label: string;
  url: string;
  end: number;
}

function addSpan(out: RichTextSpan[], text: string, style: InlineStyle): void {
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

/** 여는 표식 뒤에서 같은 표식의 닫는 자리를 찾습니다. `\`로 이스케이프한 글자는 건너뜁니다. */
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
      // `**굵게 *기울임***` 처럼 굵게 안의 기울임이 닫히는 세 번째 `*` 는 굵게의 닫기로 봅니다.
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

/** `[글자](주소)` — 글자 안의 대괄호와 주소 안의 짝 맞는 괄호를 함께 셉니다. */
function matchLink(text: string, start: number): LinkMatch | null {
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

function parseInlineInto(text: string, style: InlineStyle, out: RichTextSpan[]): void {
  let i = 0;
  let buf = "";
  const flush = () => {
    if (buf) {
      addSpan(out, buf, style);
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
        addSpan(out, text.slice(i + 1, close), { ...style, code: true });
        i = close + 1;
        continue;
      }
      buf += ch;
      i += 1;
      continue;
    }
    if (ch === "[") {
      const link = matchLink(text, i);
      if (link) {
        const href = style.href ? null : sanitizeHref(link.url);
        if (href) {
          flush();
          parseInlineInto(link.label, { ...style, href }, out);
          i = link.end;
          continue;
        }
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

/** `**굵게**`, `*기울임*`, `[글자](주소)` — 줄바꿈은 그대로 남깁니다. */
export function spansFromMarkdown(text: string): RichTextSpan[] {
  const out: RichTextSpan[] = [];
  parseInlineInto(text ?? "", {}, out);
  return normalizeSpans(out);
}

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
 * 스팬 → 마크다운. 서식과 링크는 `[**글자**](주소)` 모양으로 쓰고, 앞뒤 공백은 표식 밖에
 * 둡니다(`글**굵게**` 처럼 붙어도 다시 읽히도록).
 */
export function markdownOfSpans(spans: RichTextSpan[] | undefined | null): string {
  return (spans ?? [])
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

/** The editable form of a '기타' value: formatting expressed as Markdown. */
export function editableMemo(item: { memo: string; memoRich?: RichTextSpan[] }): string {
  if (item.memoRich && item.memoRich.length > 0) return markdownOfSpans(item.memoRich);
  return item.memo;
}

/* ─────────────────────────── 툴바 도우미 ─────────────────────────── */

function clampRange(value: string, start: number, end: number): [number, number] {
  const from = Math.max(0, Math.min(start, value.length));
  const to = Math.max(from, Math.min(end, value.length));
  return [from, to];
}

/** 선택한 글자에 `[글자](주소)`를 씌웁니다. 주소가 위험하거나 비면 아무것도 하지 않습니다. */
export function insertLinkMarkdown(
  value: string,
  start: number,
  end: number,
  rawHref: string,
  rawLabel?: string,
): { text: string; selectionStart: number; selectionEnd: number; applied: boolean } {
  const [from, to] = clampRange(value, start, end);
  const href = normalizeUrlInput(rawHref);
  if (!href) return { text: value, selectionStart: from, selectionEnd: to, applied: false };
  const selected = value.slice(from, to);
  const selectedUrl = isUrlLike(selected);
  const label = rawLabel ?? (selected.trim() && !selectedUrl ? selected : selected.trim() || "링크");
  const inserted = `[${label}](${href})`;
  const labelStart = from + 1;
  return {
    text: value.slice(0, from) + inserted + value.slice(to),
    selectionStart: labelStart,
    selectionEnd: labelStart + label.length,
    applied: true,
  };
}

/** Wraps the current selection of a textarea (or inserts a template) for the toolbar. */
export function wrapSelection(
  value: string,
  start: number,
  end: number,
  kind: "bold" | "italic" | "underline" | "strike" | "code" | "link",
  href?: string,
): { text: string; selectionStart: number; selectionEnd: number } {
  if (kind === "link") {
    const linked = insertLinkMarkdown(value, start, end, href ?? "");
    return { text: linked.text, selectionStart: linked.selectionStart, selectionEnd: linked.selectionEnd };
  }
  const [from, to] = clampRange(value, start, end);
  const selected = value.slice(from, to);
  const body =
    selected ||
    (kind === "code" ? "코드" : kind === "underline" ? "밑줄" : kind === "strike" ? "취소선" : kind === "italic" ? "기울임" : "굵게");
  const marker = kind === "bold" ? "**" : kind === "italic" ? "*" : kind === "underline" ? "__" : kind === "strike" ? "~~" : "`";
  const inserted = `${marker}${body}${marker}`;
  return {
    text: value.slice(0, from) + inserted + value.slice(to),
    selectionStart: from + marker.length,
    selectionEnd: from + marker.length + body.length,
  };
}
