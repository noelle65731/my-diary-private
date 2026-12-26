"use client";

/**
 * A118: 안 B(초미니멀 읽기 중심형) 상세 모달의 공용 조각.
 * 아카이브(버건디 #6B1D2A)·바인더(웜 브라운 #5C4332) 상세/새 담기가 같은 문법을 씁니다.
 */
import type { ButtonHTMLAttributes, ReactNode } from "react";
import { cn } from "@/lib/utils";

/** 상단 6px 도메인 색 바. */
export function SheetBar({ color, kind }: { color: string; kind?: string }) {
  return (
    <div
      data-entry-bar={kind ?? color}
      className="h-[6px] w-full flex-none"
      style={{ backgroundColor: color }}
      aria-hidden="true"
    />
  );
}

/** 한 줄 메타 행의 칩 — 날짜·별점·고정·링크 등. */
export function MetaChip({
  active,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      {...rest}
      className={cn(
        "inline-flex flex-none items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-[3px] text-[calc(12.5px*var(--fs))] font-medium leading-5 transition",
        active
          ? "border-ink-900 bg-ink-900 text-paper-50"
          : "border-paper-300 bg-white/80 text-ink-600 hover:border-ink-400 hover:text-ink-900",
        className,
      )}
    >
      {children}
    </button>
  );
}

/** `+ 링크` `+ 사진` `+ 태그` `+ 보내기` 캡슐. */
export function CapsuleButton({
  active,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { active?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      {...rest}
      className={cn(
        "inline-flex flex-none items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-1 text-[calc(12.5px*var(--fs))] font-medium transition",
        active
          ? "border-solid border-ink-900 bg-paper-200 text-ink-900"
          : "border-dashed border-paper-400 text-ink-600 hover:border-ink-700 hover:text-ink-900",
        className,
      )}
    >
      {children}
    </button>
  );
}

/** 상세 헤더 줄 — 왼쪽 배지(누르면 변경) + 오른쪽 저장 상태 + 닫기 ✕ 하나. */
export function SheetHeaderRow({
  left,
  saveLabel,
  saveTone = "muted",
  onClose,
}: {
  left: ReactNode;
  saveLabel?: ReactNode;
  saveTone?: "muted" | "info" | "danger";
  onClose: () => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <div className="flex min-w-0 flex-1 items-center gap-1.5">{left}</div>
      <div className="flex flex-none items-center gap-1.5">
        {saveLabel ? (
          <span
            data-entry-save-state
            className={cn(
              "whitespace-nowrap text-[calc(12px*var(--fs))]",
              saveTone === "danger" ? "text-rose-500" : saveTone === "info" ? "text-ink-700" : "text-ink-400",
            )}
          >
            {saveLabel}
          </span>
        ) : null}
        <button
          type="button"
          onClick={onClose}
          data-detail-close="true"
          aria-label="닫기"
          title="닫기"
          className="icon-btn -mr-1"
        >
          ✕
        </button>
      </div>
    </div>
  );
}

/** 큰 제목 입력 — 밑줄 없는 읽기형. */
export function SheetTitleInput({
  value,
  onChange,
  placeholder = "제목 없음",
  autoFocus,
  invalid,
  className,
  onEnter,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  autoFocus?: boolean;
  invalid?: boolean;
  className?: string;
  /** A126: 한 줄 제목에서 Enter — 즉시 저장(한글 IME 조합 중에는 무시) */
  onEnter?: () => void;
}) {
  return (
    <input
      autoFocus={autoFocus}
      aria-label="제목"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === "Enter" && !event.nativeEvent.isComposing) {
          event.preventDefault();
          onEnter?.();
        }
      }}
      placeholder={placeholder}
      className={cn(
        "mt-1 w-full border-0 bg-transparent px-0 py-0.5 text-[calc(23px*var(--fs))] font-bold leading-snug tracking-tight text-ink-900 outline-none placeholder:text-ink-300",
        invalid && "placeholder:text-rose-400",
        className,
      )}
    />
  );
}

/** 하단 sticky 액션 바 버튼. */
export function SheetActionButton({
  tone = "muted",
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { tone?: "muted" | "danger" }) {
  return (
    <button
      type="button"
      {...rest}
      className={cn(
        "inline-flex flex-none items-center gap-1 whitespace-nowrap rounded-full px-2 py-1 text-[calc(13px*var(--fs))] font-medium transition",
        tone === "danger"
          ? "text-rose-500 hover:bg-rose-50 hover:text-rose-600"
          : "text-ink-500 hover:bg-paper-200 hover:text-ink-900",
        className,
      )}
    >
      {children}
    </button>
  );
}
