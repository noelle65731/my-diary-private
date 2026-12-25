"use client";

/**
 * A124: 우선순위 배지(`긴급·중요` / `긴급` / `중요`)를 누르면 작은 팝오버 메뉴로
 * `긴급`·`중요` 두 불리언을 한 번에 바꿉니다.
 *
 * - 팝오버는 `document.body` 로 포털해 카드의 `overflow-hidden`·`columns`·스크롤 영역에
 *   잘리지 않고, 화면 오른쪽·아래 경계를 넘으면 안쪽으로 밀거나 위로 뒤집습니다.
 * - 배지 클릭은 `stopPropagation` + `preventDefault` 로 상위 카드/행의 상세 열기를 막습니다.
 * - 실제 `<button>` 안에 들어가는 곳(`variant="dot"`, 주간 캘린더)에서는 `<button>` 대신
 *   `span role="button"` 을 써서 `<button>` 중첩을 만들지 않습니다.
 */

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";
import { PRIORITY_TONES, priorityOf } from "@/components/common/tone";
import {
  PRIORITY_PICKER_CHOICES,
  clampPopoverPosition,
  isSamePriority,
  priorityChoiceOf,
  priorityPatchOf,
  type PriorityChoice,
  type PriorityChoiceKey,
} from "@/lib/priority-picker";
import { useData } from "@/state/store";

const DOT_TRIGGER: Record<PriorityChoiceKey, string> = {
  do: "bg-red-500",
  urgent: "bg-emerald-500",
  plan: "bg-blue-500",
  none: "bg-ink-300",
};

export function PriorityBadgePicker({
  task,
  variant = "badge",
  className,
}: {
  task: { id: string; urgent: boolean; important: boolean };
  /** `badge` = 글자 배지(긴급·중요 …), `dot` = 주간 캘린더의 작은 색 점 */
  variant?: "badge" | "dot";
  className?: string;
}) {
  const { update } = useData();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const choice = priorityChoiceOf(task);

  const close = useCallback(() => setOpen(false), []);

  const place = useCallback(() => {
    const el = triggerRef.current;
    if (!el || typeof window === "undefined") return;
    const rect = el.getBoundingClientRect();
    const menu = menuRef.current;
    const size = menu
      ? { width: menu.offsetWidth, height: menu.offsetHeight }
      : { width: 176, height: 196 };
    const next = clampPopoverPosition({
      trigger: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom },
      menu: size,
      viewport: { width: window.innerWidth, height: window.innerHeight },
    });
    setPos({ left: next.left, top: next.top });
  }, []);

  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node | null;
      if (target && (menuRef.current?.contains(target) || triggerRef.current?.contains(target))) return;
      close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      close();
    };
    const onViewportChange = () => close();
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("scroll", onViewportChange, true);
    window.addEventListener("resize", onViewportChange);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("scroll", onViewportChange, true);
      window.removeEventListener("resize", onViewportChange);
    };
  }, [open, close]);

  const choose = (option: PriorityChoice) => {
    close();
    if (isSamePriority(task, option)) return;
    void update("projects", task.id, priorityPatchOf(option));
  };

  const toggle = (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();
    setPos(null);
    setOpen((value) => !value);
  };

  const tone = PRIORITY_TONES[priorityOf(task)];

  const menu = open ? (
    <div
      ref={menuRef}
      role="menu"
      data-priority-popover={task.id}
      aria-label="우선순위 선택"
      style={{ position: "fixed", left: pos?.left ?? -9999, top: pos?.top ?? -9999, zIndex: 90 }}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
      className="w-[10.8rem] rounded-xl border border-paper-300 bg-white p-1 shadow-lift"
    >
      {PRIORITY_PICKER_CHOICES.slice(0, 3).map((option) => {
        const selected = option.key === choice.key;
        return (
          <button
            key={option.key}
            type="button"
            role="menuitemradio"
            aria-checked={selected}
            data-priority-option={option.key}
            onClick={() => choose(option)}
            className={cn(
              "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[calc(13px*var(--fs))] font-medium transition",
              selected ? "bg-paper-200 text-ink-900" : "text-ink-700 hover:bg-paper-100",
            )}
          >
            <span className={cn("h-2 w-2 flex-none rounded-full", option.dot)} aria-hidden="true" />
            <span className="flex-1 whitespace-nowrap">{option.label}</span>
            {selected ? <span className="text-[calc(11px*var(--fs))] text-ink-400">현재</span> : null}
          </button>
        );
      })}
      <div className="my-1 h-px bg-paper-200" aria-hidden="true" />
      {PRIORITY_PICKER_CHOICES.slice(3).map((option) => {
        const selected = option.key === choice.key;
        return (
          <button
            key={option.key}
            type="button"
            role="menuitemradio"
            aria-checked={selected}
            data-priority-option={option.key}
            onClick={() => choose(option)}
            className={cn(
              "flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-[calc(13px*var(--fs))] font-medium transition",
              selected ? "bg-paper-200 text-ink-900" : "text-ink-600 hover:bg-paper-100",
            )}
          >
            <span className={cn("h-2 w-2 flex-none rounded-full", option.dot)} aria-hidden="true" />
            <span className="flex-1 whitespace-nowrap">{option.label}</span>
            {selected ? <span className="text-[calc(11px*var(--fs))] text-ink-400">현재</span> : null}
          </button>
        );
      })}
    </div>
  ) : null;

  if (variant === "dot") {
    return (
      <>
        <span
          ref={(node) => {
            triggerRef.current = node;
          }}
          role="button"
          tabIndex={-1}
          data-priority-badge={task.id}
          data-priority-value={choice.key}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-label={`우선순위 ${choice.label} — 눌러서 바꾸기`}
          title="우선순위 바꾸기"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={toggle}
          className={cn(
            "inline-flex h-[14px] w-[13px] flex-none cursor-pointer items-center justify-center rounded-full transition hover:bg-paper-200",
            className,
          )}
        >
          <span className={cn("h-[5px] w-[5px] rounded-full", DOT_TRIGGER[choice.key])} aria-hidden="true" />
        </span>
        {typeof document !== "undefined" && menu ? createPortal(menu, document.body) : null}
      </>
    );
  }

  return (
    <>
      <button
        ref={(node) => {
          triggerRef.current = node;
        }}
        type="button"
        data-priority-badge={task.id}
        data-priority-value={choice.key}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`우선순위 ${choice.label} — 눌러서 바꾸기`}
        title="우선순위 바꾸기"
        onPointerDown={(event) => event.stopPropagation()}
        onClick={toggle}
        className={cn(
          "flex-none cursor-pointer rounded px-1 text-[calc(10.5px*var(--fs))] font-medium leading-4 transition hover:ring-1 hover:ring-ink-400/50",
          tone.badge,
          className,
        )}
      >
        {choice.label}
      </button>
      {typeof document !== "undefined" && menu ? createPortal(menu, document.body) : null}
    </>
  );
}
