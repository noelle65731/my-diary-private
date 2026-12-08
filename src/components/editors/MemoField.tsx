"use client";

import { useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { spansFromMarkdown, wrapSelection } from "@/lib/richtext";
import { RichText } from "@/components/common/rich";

/**
 * A5: '기타' editor. A plain textarea plus a small toolbar keeps a partial link and
 * bold on the selected characters (`안내문` becomes `[안내문](주소)`), and the preview
 * below shows exactly what Notion will receive.
 */
export function MemoEditor({
  value,
  onChange,
  label = "기타",
  placeholder = "짧은 설명이나 메모",
  rows = 1,
  className,
  ariaLabel,
  autoFocus = false,
  toolbarOnFocus = true,
  onBlurOutside,
}: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
  rows?: number;
  /** 이전 호환용(미사용) */
  hint?: boolean;
  className?: string;
  ariaLabel?: string;
  autoFocus?: boolean;
  toolbarOnFocus?: boolean;
  onBlurOutside?: () => void;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const [focused, setFocused] = useState(autoFocus);
  const [linkOpen, setLinkOpen] = useState(false);
  const [href, setHref] = useState("https://");

  const apply = (kind: "bold" | "italic" | "underline" | "strike" | "code" | "link", url?: string) => {
    const node = ref.current;
    const start = node?.selectionStart ?? value.length;
    const end = node?.selectionEnd ?? value.length;
    const next = wrapSelection(value, start, end, kind, url);
    onChange(next.text);
    requestAnimationFrame(() => {
      const field = ref.current;
      if (!field) return;
      field.focus();
      field.setSelectionRange(next.selectionStart, next.selectionEnd);
    });
  };

  const showToolbar = !toolbarOnFocus || focused || linkOpen;
  const lineCount = Math.max(rows, Math.min(10, value.split("\n").length));

  return (
    <div
      className={className}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        setFocused(false);
        setLinkOpen(false);
        onBlurOutside?.();
      }}
    >
      {showToolbar ? (
        <div className="flex flex-wrap items-center gap-1 pb-1">
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => apply("bold")}
            aria-label="굵게"
            title="굵게"
            className="flex-none whitespace-nowrap rounded border border-paper-300 bg-white px-1.5 py-0.5 text-[calc(13px*var(--fs))] font-bold text-ink-700 transition hover:border-ink-400 hover:bg-paper-100"
          >
            B
          </button>
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => apply("italic")}
            aria-label="기울임"
            title="기울임"
            className="flex-none whitespace-nowrap rounded border border-paper-300 bg-white px-1.5 py-0.5 text-[calc(13px*var(--fs))] italic text-ink-700 transition hover:border-ink-400 hover:bg-paper-100"
          >
            I
          </button>
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => apply("underline")}
            aria-label="밑줄"
            title="밑줄"
            className="flex-none whitespace-nowrap rounded border border-paper-300 bg-white px-1.5 py-0.5 text-[calc(13px*var(--fs))] underline text-ink-700 transition hover:border-ink-400 hover:bg-paper-100"
          >
            U
          </button>
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => apply("strike")}
            aria-label="취소선"
            title="취소선"
            className="flex-none whitespace-nowrap rounded border border-paper-300 bg-white px-1.5 py-0.5 text-[calc(13px*var(--fs))] line-through text-ink-700 transition hover:border-ink-400 hover:bg-paper-100"
          >
            S
          </button>
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => apply("code")}
            aria-label="코드"
            title="인라인 코드"
            className="flex-none whitespace-nowrap rounded border border-paper-300 bg-white px-1.5 py-0.5 font-mono text-[calc(12.5px*var(--fs))] text-ink-700 transition hover:border-ink-400 hover:bg-paper-100"
          >
            &lt;/&gt;
          </button>
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => setLinkOpen((open) => !open)}
            aria-label="부분 링크"
            title="선택한 글자에 링크 걸기"
            className={cn(
              "flex-none whitespace-nowrap rounded border px-1.5 py-0.5 text-[calc(13px*var(--fs))] transition",
              linkOpen ? "border-accent-400 bg-accent-100 text-accent-700" : "border-paper-300 bg-white text-ink-700 hover:border-ink-400 hover:bg-paper-100",
            )}
          >
            링크
          </button>
        </div>
      ) : null}

      {linkOpen ? (
        <div className="mb-1 flex items-center gap-1">
          <input
            value={href}
            onChange={(event) => setHref(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                apply("link", href.trim() || "https://");
                setLinkOpen(false);
              }
            }}
            aria-label="링크 주소"
            placeholder="https://"
            className="input h-8 flex-1 py-1 text-[calc(14px*var(--fs))]"
          />
          <button
            type="button"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => {
              apply("link", href.trim() || "https://");
              setLinkOpen(false);
            }}
            className="btn-primary btn-xs flex-none whitespace-nowrap"
          >
            넣기
          </button>
        </div>
      ) : null}

      <textarea
        ref={ref}
        autoFocus={autoFocus}
        rows={lineCount}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            setFocused(false);
            setLinkOpen(false);
            onBlurOutside?.();
          }
        }}
        placeholder={placeholder}
        aria-label={ariaLabel ?? `${label} 입력`}
        className="input min-h-[38px] resize-y py-1.5 leading-relaxed"
      />
    </div>
  );
}

/** The same editor, read-first: a click opens it in place (A4). */
export function InlineMemo({
  label,
  value,
  onChange,
  active,
  onActivate,
  onDone,
  placeholder,
  invalid,
  required,
  rows = 3,
  showLabel = true,
  bare = false,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  active: boolean;
  onActivate: () => void;
  onDone: () => void;
  placeholder?: string;
  invalid?: boolean;
  required?: boolean;
  rows?: number;
  /** The detail section already prints the heading, so the caption can be skipped. */
  showLabel?: boolean;
  /** 바깥 테두리 카드 안에 넣을 때 안쪽 점선 밑줄을 생략합니다. */
  bare?: boolean;
}) {
  if (active) {
    return (
      <div>
        {showLabel ? <p className="mb-0.5 text-[calc(13.5px*var(--fs))] text-ink-400">{label}</p> : null}
        <MemoEditor
          value={value}
          onChange={onChange}
          label={label}
          rows={rows}
          placeholder={placeholder}
          autoFocus
          toolbarOnFocus={false}
          onBlurOutside={onDone}
        />
      </div>
    );
  }

  return (
    <div>
      {showLabel ? (
        <p className="text-[calc(13.5px*var(--fs))] text-ink-400">
          {label}
          {required ? <span className={cn("ml-0.5 text-rose-400", invalid && "font-bold text-rose-500")}>*</span> : null}
        </p>
      ) : null}
      <button
        type="button"
        onClick={onActivate}
        aria-label={`${label} 수정`}
        className={cn(
          bare
            ? "w-full rounded-md py-0.5 text-left text-[calc(14.5px*var(--fs))] leading-relaxed text-ink-700 transition hover:text-ink-900"
            : "mt-0.5 w-full rounded-lg border-b border-dashed border-paper-300 px-1 py-1.5 text-left text-[calc(15.5px*var(--fs))] leading-relaxed text-ink-700 transition hover:border-ink-400 hover:bg-paper-100/60",
          !value.trim() && (bare ? "text-[calc(13.5px*var(--fs))] text-ink-400" : "text-[calc(15px*var(--fs))] text-ink-300"),
        )}
      >
        {value.trim() ? <RichText spans={spansFromMarkdown(value)} /> : placeholder ?? "눌러서 쓰기"}
      </button>
    </div>
  );
}
