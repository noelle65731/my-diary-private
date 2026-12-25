"use client";

import { useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { insertLinkMarkdown, isUrlLike, normalizeUrlInput, spansFromMarkdown, wrapSelection } from "@/lib/richtext";
import { stripDdayFlag } from "@/lib/dday";
import { RichText } from "@/components/common/rich";

export type MemoAccent = "task" | "event" | "neutral";

const ACCENT_STYLE: Record<MemoAccent, { focus: string; activeLink: string }> = {
  task: { focus: "focus:border-[#00492C]", activeLink: "border-[#00492C] bg-[#00492C] text-white" },
  event: { focus: "focus:border-[#F7C600]", activeLink: "border-[#F7C600] bg-[#F7C600] text-[#1F1B16]" },
  neutral: { focus: "focus:border-ink-500", activeLink: "border-ink-900 bg-ink-900 text-white" },
};

const TOOL_BUTTON =
  "flex-none whitespace-nowrap rounded-lg border border-paper-300 bg-white px-2 py-0.5 text-[calc(13px*var(--fs))] text-ink-700 transition hover:border-ink-400 hover:bg-paper-100";

/**
 * A5 / A124: '기타(메모)' editor. 굵게·기울임·밑줄·취소선·코드와 **링크** 버튼을 두고,
 * 선택한 글자(또는 선택한 URL)를 `[글자](주소)`로 바꿉니다. 선택이 없으면 `[링크](주소)`를
 * 넣고 글자 부분을 선택해 바로 이름을 바꿀 수 있게 합니다.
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
  accent = "neutral",
  onSubmit,
  hint,
}: {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
  rows?: number;
  className?: string;
  ariaLabel?: string;
  autoFocus?: boolean;
  toolbarOnFocus?: boolean;
  onBlurOutside?: () => void;
  hint?: React.ReactNode;
  /** 할 일 `#00492C` / 일정 `#F7C600` 포커스 테두리 */
  accent?: MemoAccent;
  /** Ctrl/Cmd+Enter — 빠른 만들기 저장 */
  onSubmit?: () => void;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  const selectionRef = useRef<{ start: number; end: number }>({ start: 0, end: 0 });
  /** A124: 링크 칸을 닫고 textarea 로 포커스를 되돌리는 순간에는 편집 모드를 닫지 않는다. */
  const linkClosingRef = useRef(false);
  const [focused, setFocused] = useState(autoFocus);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkHref, setLinkHref] = useState("https://");

  const apply = (kind: "bold" | "italic" | "underline" | "strike" | "code") => {
    const node = ref.current;
    const start = node?.selectionStart ?? value.length;
    const end = node?.selectionEnd ?? value.length;
    const next = wrapSelection(value, start, end, kind);
    onChange(next.text);
    requestAnimationFrame(() => {
      const field = ref.current;
      if (!field) return;
      field.focus();
      field.setSelectionRange(next.selectionStart, next.selectionEnd);
    });
  };

  const openLinkPanel = () => {
    const node = ref.current;
    const start = node?.selectionStart ?? value.length;
    const end = node?.selectionEnd ?? value.length;
    selectionRef.current = { start, end };
    const selected = value.slice(start, end).trim();
    // A124: 선택한 글자가 이미 URL 이면 주소 칸을 그 주소로 미리 채웁니다.
    setLinkHref(isUrlLike(selected) ? (normalizeUrlInput(selected) ?? selected) : "https://");
    setLinkOpen(true);
  };

  const closeLinkPanel = () => {
    linkClosingRef.current = true;
    setLinkOpen(false);
    requestAnimationFrame(() => ref.current?.focus());
    window.setTimeout(() => {
      linkClosingRef.current = false;
    }, 250);
  };

  const applyLink = () => {
    const { start, end } = selectionRef.current;
    const next = insertLinkMarkdown(value, start, end, linkHref);
    if (!next.applied) return;
    onChange(next.text);
    linkClosingRef.current = true;
    setLinkOpen(false);
    requestAnimationFrame(() => {
      const field = ref.current;
      if (!field) return;
      field.focus();
      field.setSelectionRange(next.selectionStart, next.selectionEnd);
    });
    window.setTimeout(() => {
      linkClosingRef.current = false;
    }, 250);
  };

  const showToolbar = !toolbarOnFocus || focused || linkOpen;
  const lineCount = Math.max(rows, Math.min(10, value.split("\n").length));
  const linkReady = normalizeUrlInput(linkHref) !== null;
  const accentStyle = ACCENT_STYLE[accent];

  return (
    <div
      className={className}
      data-memo-editor="true"
      data-memo-accent={accent}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (linkClosingRef.current) return;
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        setFocused(false);
        setLinkOpen(false);
        onBlurOutside?.();
      }}
    >
      {showToolbar ? (
        <div className="flex flex-wrap items-center gap-1 pb-1" data-memo-toolbar="true">
          <button
            type="button"
            data-memo-format="bold"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => apply("bold")}
            aria-label="굵게"
            title="굵게 (Ctrl+B)"
            className={cn(TOOL_BUTTON, "font-bold")}
          >
            B
          </button>
          <button
            type="button"
            data-memo-format="italic"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => apply("italic")}
            aria-label="기울임"
            title="기울임 (Ctrl+I)"
            className={cn(TOOL_BUTTON, "italic")}
          >
            I
          </button>
          <button
            type="button"
            data-memo-format="underline"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => apply("underline")}
            aria-label="밑줄"
            title="밑줄 (Ctrl+U)"
            className={cn(TOOL_BUTTON, "underline")}
          >
            U
          </button>
          <button
            type="button"
            data-memo-format="strike"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => apply("strike")}
            aria-label="취소선"
            title="취소선 (Ctrl+Shift+S)"
            className={cn(TOOL_BUTTON, "line-through")}
          >
            S
          </button>
          <button
            type="button"
            data-memo-format="code"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => apply("code")}
            aria-label="코드"
            title="인라인 코드"
            className={cn(TOOL_BUTTON, "font-mono text-[calc(12.5px*var(--fs))]")}
          >
            &lt;/&gt;
          </button>
          <button
            type="button"
            data-memo-format="link"
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => (linkOpen ? closeLinkPanel() : openLinkPanel())}
            aria-label="링크 넣기"
            title="선택한 글자에 링크 걸기"
            aria-expanded={linkOpen}
            className={cn(
              "flex-none whitespace-nowrap rounded-lg border px-2 py-0.5 text-[calc(13px*var(--fs))] font-medium transition",
              linkOpen ? accentStyle.activeLink : "border-paper-300 bg-white text-ink-700 hover:border-ink-400 hover:bg-paper-100",
            )}
          >
            🔗 링크
          </button>
          {hint ? <span className="ml-auto whitespace-nowrap text-[calc(11px*var(--fs))] text-ink-400">{hint}</span> : null}
        </div>
      ) : null}

      {linkOpen ? (
        <div className="mb-1 flex items-center gap-1" data-memo-link-row="true">
          <input
            autoFocus
            data-memo-link-input="true"
            value={linkHref}
            onChange={(event) => setLinkHref(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                applyLink();
              } else if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
                closeLinkPanel();
              }
            }}
            aria-label="링크 주소"
            placeholder="https://"
            inputMode="url"
            className={cn(
              "h-8 min-w-0 flex-1 rounded-lg border-2 border-paper-300 bg-white px-2 py-1 text-[calc(13.5px*var(--fs))] text-ink-900 outline-none",
              accentStyle.focus,
            )}
          />
          <button
            type="button"
            data-memo-link-apply="true"
            disabled={!linkReady}
            onMouseDown={(event) => event.preventDefault()}
            onClick={applyLink}
            className="btn-primary btn-xs flex-none whitespace-nowrap disabled:opacity-40"
          >
            넣기
          </button>
        </div>
      ) : null}

      <textarea
        ref={ref}
        data-memo-input="true"
        autoFocus={autoFocus}
        rows={lineCount}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          const mod = event.ctrlKey || event.metaKey;
          const key = event.key.toLowerCase();
          if (event.key === "Escape") {
            event.stopPropagation();
            if (linkOpen) {
              event.preventDefault();
              closeLinkPanel();
            } else {
              setFocused(false);
              onBlurOutside?.();
            }
            return;
          }
          if (mod && event.key === "Enter" && onSubmit) {
            event.preventDefault();
            onSubmit();
            return;
          }
          if (mod && key === "k") {
            event.preventDefault();
            if (linkOpen) closeLinkPanel();
            else openLinkPanel();
            return;
          }
          if (mod && event.shiftKey && key === "s") {
            event.preventDefault();
            apply("strike");
            return;
          }
          if (mod && key === "b") {
            event.preventDefault();
            apply("bold");
          } else if (mod && key === "i") {
            event.preventDefault();
            apply("italic");
          } else if (mod && key === "u") {
            event.preventDefault();
            apply("underline");
          }
        }}
        placeholder={placeholder}
        aria-label={ariaLabel ?? `${label} 입력`}
        className={cn(
          "w-full resize-y rounded-xl border-2 border-paper-300 bg-white px-3 py-2 text-[calc(14px*var(--fs))] leading-relaxed text-ink-900 outline-none placeholder:text-ink-300",
          accentStyle.focus,
        )}
      />
    </div>
  );
}

/**
 * A5 / A124: read-first memo. 읽기 모드에서는 서식과 링크를 그대로 보여 주고
 * (링크를 누르면 새 탭으로 열리고 편집 모드로 들어가지 않습니다), 글자·빈 공간을 누르면
 * 그 자리에서 MemoEditor 로 바뀝니다.
 *
 * **주의**: 읽기 모드를 `<button>` 으로 감싸면 안에 있는 `<a>` 가 눌리지 않습니다.
 * 그래서 `div role="button" tabIndex={0}` 로 두고, 클릭 대상이 `<a>` 면 편집 모드를 열지 않습니다.
 */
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
  accent = "neutral",
  hint,
  onSubmit,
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
  accent?: MemoAccent;
  hint?: React.ReactNode;
  onSubmit?: () => void;
}) {
  if (active) {
    return (
      <div data-inline-memo-editor="true">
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
          accent={accent}
          hint={hint}
          onSubmit={onSubmit}
        />
      </div>
    );
  }

  const shown = stripDdayFlag(value);
  return (
    <div>
      {showLabel ? (
        <p className="text-[calc(13.5px*var(--fs))] text-ink-400">
          {label}
          {required ? <span className={cn("ml-0.5 text-rose-400", invalid && "font-bold text-rose-500")}>*</span> : null}
        </p>
      ) : null}
      <div
        role="button"
        tabIndex={0}
        data-inline-memo-view="true"
        data-memo-accent={accent}
        aria-label={`${label} 수정`}
        onClick={(event) => {
          const target = event.target as HTMLElement | null;
          if (target?.closest("a")) return;
          onActivate();
        }}
        onKeyDown={(event) => {
          if (event.key !== "Enter" && event.key !== " ") return;
          if ((event.target as HTMLElement | null)?.closest("a")) return;
          event.preventDefault();
          onActivate();
        }}
        className={cn(
          "cursor-text transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-paper-300",
          bare
            ? "w-full rounded-md px-0.5 py-0.5 text-left text-[calc(14.5px*var(--fs))] leading-relaxed text-ink-700 hover:text-ink-900"
            : "mt-0.5 min-h-[4.4em] w-full rounded-xl border-2 border-paper-300 bg-white px-3 py-2 text-left text-[calc(14px*var(--fs))] leading-relaxed text-ink-900 hover:border-paper-400",
        )}
      >
        {shown.trim() ? (
          <RichText spans={spansFromMarkdown(shown)} />
        ) : (
          <span className={cn("text-[calc(14px*var(--fs))] text-ink-300", bare && "text-[calc(13.5px*var(--fs))]")}>
            {placeholder ?? "눌러서 쓰기"}
          </span>
        )}
      </div>
    </div>
  );
}
