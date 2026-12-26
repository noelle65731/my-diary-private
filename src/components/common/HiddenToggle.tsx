"use client";

/**
 * A119: 개별 항목의 `숨김` 토글 — 글자 없는 자물쇠(전역 프라이버시 버튼)와 구분하기 위해
 * 글자가 붙은 `숨김` 알약으로 통일합니다.
 *
 * 켜면 그 항목에 숨김(`hidden`)이 표시되고, 자물쇠(숨긴 항목 가리기)를 켰을 때 화면에서 가려집니다.
 */

import { LockIcon } from "@/components/icons";
import { cn } from "@/lib/utils";

export function HiddenToggle({
  pressed,
  onClick,
  title,
  ariaLabel,
  size = "md",
  className,
  iconOnly = false,
  ...rest
}: {
  pressed: boolean;
  onClick: () => void;
  title?: string;
  ariaLabel?: string;
  size?: "sm" | "md";
  className?: string;
  /** A126: 프로젝트·루틴 카드처럼 좁은 곳에서는 `숨김` 글자 없이 자물쇠만 보입니다. */
  iconOnly?: boolean;
} & Record<`data-${string}`, string | boolean | undefined>) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={ariaLabel ?? (pressed ? "숨김 해제" : "숨김")}
      title={title ?? (pressed ? "숨김 켜짐 — 누르면 다시 보입니다" : "숨김 — 자물쇠를 켜면 가려집니다")}
      onClick={(event) => {
        event.stopPropagation();
        onClick();
      }}
      className={cn(
        "inline-flex flex-none items-center justify-center whitespace-nowrap rounded-full border font-medium transition",
        iconOnly
          ? size === "sm"
            ? "h-[22px] w-[22px] p-0"
            : "h-7 w-7 p-0"
          : cn(size === "sm" ? "h-[22px] px-1.5 text-[calc(11.5px*var(--fs))]" : "h-7 px-2.5 text-[calc(12.5px*var(--fs))]", "gap-1"),
        pressed
          ? "border-ink-900 bg-ink-900 text-white"
          : "border-paper-300 bg-white text-ink-500 hover:border-ink-500 hover:text-ink-800",
        className,
      )}
      {...rest}
    >
      <LockIcon size={size === "sm" ? 11 : 13} />
      {iconOnly ? null : "숨김"}
    </button>
  );
}
