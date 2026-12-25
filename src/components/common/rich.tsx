"use client";

import { Fragment } from "react";
import { cn } from "@/lib/utils";
import { linkifyText, normalizeSpans, sanitizeHref, spansFromPlain } from "@/lib/richtext";
import type { RichTextSpan } from "@/lib/types";

/**
 * A5: renders a Notion `rich_text` value with its own line breaks, bold/italic and
 * partial links. `links={false}` keeps the styling but drops <a>, for places where the
 * text sits inside a button or a card whose whole surface is clickable.
 *
 * A124:
 *  - href 없는 일반 글 안의 맨 URL(`https://…`, `http://…`, `www.…`)도 읽기 화면에서
 *    클릭 가능한 링크로 바꿉니다(코드 스팬·`links={false}` 제외, 위험한 스킴 차단).
 *  - `dday:1`/`dday:0` 숨김 표시는 메모 어디서나 화면에 새지 않게 걸러 냅니다.
 */

/** A124: 화면에 내보내기 전에 숨김 `dday:1`/`dday:0` 줄만 걷어 냅니다.
 *  스팬마다 `stripDdayFlag` 를 쓰면 링크 앞 공백까지 잘려 `셋째 줄노션 링크`처럼 붙어 버려서,
 *  줄 표시만 정확히 지우고 나머지 공백은 건드리지 않습니다. */
const DDAY_FLAG_LINE = /(^|\r?\n)[ \t]*dday:[ \t]*[01][ \t]*(?=$|\r?\n)/gi;

function cleanSpans(spans: RichTextSpan[]): RichTextSpan[] {
  const out: RichTextSpan[] = [];
  for (const span of spans) {
    const text = span.text.replace(DDAY_FLAG_LINE, "$1");
    if (text) out.push(text === span.text ? span : { ...span, text });
  }
  // 표시용이라 스팬 경계에서 남은 앞뒤 빈 줄만 정리합니다.
  if (out.length > 0) {
    const first = out[0]!;
    const trimmedLead = first.text.replace(/^\n+/, "");
    if (trimmedLead !== first.text) {
      if (trimmedLead) out[0] = { ...first, text: trimmedLead };
      else out.shift();
    }
    const last = out[out.length - 1];
    if (last) {
      const trimmedTail = last.text.replace(/\s+$/, "");
      if (trimmedTail !== last.text) {
        if (trimmedTail) out[out.length - 1] = { ...last, text: trimmedTail };
        else out.pop();
      }
    }
  }
  return normalizeSpans(out);
}

export function RichText({
  value,
  spans,
  className,
  linkClassName,
  links = true,
}: {
  value?: string;
  spans?: RichTextSpan[];
  className?: string;
  linkClassName?: string;
  links?: boolean;
}) {
  const list = cleanSpans(normalizeSpans(spans && spans.length > 0 ? spans : spansFromPlain(value ?? "")));
  if (list.length === 0) return null;

  const anchorClass = cn("text-accent-600 underline decoration-accent-300 underline-offset-2 hover:text-accent-700", linkClassName);

  return (
    <span className={cn("whitespace-pre-wrap break-words", className)}>
      {list.map((span, index) => {
        let inner: React.ReactNode;
        const href = sanitizeHref(span.href);
        const codeNode = span.code ? (
          <code className="rounded bg-paper-200/80 px-1 py-[1px] font-mono text-[0.9em] text-rose-600">{span.text}</code>
        ) : null;
        if (href) {
          // 명시적인 링크 스팬 — 주소가 위험하면 앵커 없이 글자만 보여 줍니다.
          inner = links ? (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(event) => event.stopPropagation()}
              className={anchorClass}
            >
              {codeNode ?? span.text}
            </a>
          ) : (
            <span className={cn("text-accent-600 underline decoration-accent-300 underline-offset-2", linkClassName)}>{codeNode ?? span.text}</span>
          );
        } else if (span.code) {
          // 코드 안의 URL 은 링크로 바꾸지 않습니다.
          inner = codeNode;
        } else if (links) {
          // A124: 맨 URL 자동 링크 — 문장 끝 구두점·짝 안 맞는 괄호는 주소에서 뗍니다.
          const pieces = linkifyText(span.text);
          inner =
            pieces.length === 1 && !pieces[0]!.href ? (
              span.text
            ) : (
              <>
                {pieces.map((piece, pieceIndex) =>
                  piece.href ? (
                    <a
                      key={`${index}-${pieceIndex}`}
                      href={piece.href}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={(event) => event.stopPropagation()}
                      className={anchorClass}
                    >
                      {piece.text}
                    </a>
                  ) : (
                    <Fragment key={`${index}-${pieceIndex}`}>{piece.text}</Fragment>
                  ),
                )}
              </>
            );
        } else {
          inner = span.text;
        }
        if (span.strike) inner = <s className="line-through opacity-75">{inner}</s>;
        if (span.underline) inner = <u className="underline underline-offset-2">{inner}</u>;
        if (span.italic) inner = <em className="italic">{inner}</em>;
        if (span.bold) inner = <strong className="font-semibold">{inner}</strong>;
        return <Fragment key={index}>{inner}</Fragment>;
      })}
    </span>
  );
}
