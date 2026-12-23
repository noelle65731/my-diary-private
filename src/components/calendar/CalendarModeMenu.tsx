"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { ModeFilter } from "@/lib/types";
import { useCategoryColors } from "@/state/category-colors";
import { taskTone } from "@/components/common/tone";
import { ChevronDownIcon, CheckIcon, PlusIcon, XIcon } from "@/components/icons";
import { cn, categoryModeOf, categoryNameOf } from "@/lib/utils";

/**
 * Compact dropdown version of ModeChips for the 1-row Calendar toolbar.
 * Renders the menu in a fixed-position portal so mobile `overflow-x-auto`
 * toolbars can NEVER clip it vertically or horizontally.
 */
export function CalendarModeMenu({
  mode,
  onChange,
  categories,
  showCustom = false,
  onAddCategory,
  onRemoveCategory,
}: {
  mode: ModeFilter;
  onChange: (next: ModeFilter) => void;
  categories: string[];
  showCustom?: boolean;
  onAddCategory?: (name: string) => void;
  onRemoveCategory?: (name: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const { toneOf } = useCategoryColors();

  const updatePosition = () => {
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const width = 196;
    const maxLeft = Math.max(8, window.innerWidth - width - 8);
    setCoords({
      top: Math.min(rect.bottom + 6, window.innerHeight - 120),
      left: Math.max(8, Math.min(rect.left, maxLeft)),
    });
  };

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const onDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (rootRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
      setAdding(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        setAdding(false);
      }
    };
    const onScrollOrResize = () => updatePosition();
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    window.addEventListener("resize", onScrollOrResize);
    window.addEventListener("scroll", onScrollOrResize, true);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onScrollOrResize);
      window.removeEventListener("scroll", onScrollOrResize, true);
    };
  }, [open]);

  const currentLabel = mode === "all" ? "전체" : mode === "custom" ? "맞춤" : categoryNameOf(mode);
  const activeTone =
    mode !== "all" && mode !== "custom" ? toneOf(categoryNameOf(mode), taskTone(categoryNameOf(mode))) : null;

  const submitAdd = () => {
    const clean = draft.trim().slice(0, 12);
    if (!clean || !onAddCategory) return;
    onAddCategory(clean);
    // A104(B8): 분류는 `cat:이름` 접두사를 붙여 넘깁니다 — `all`·`now`·`custom` 이름의 분류가 필터로 오인되지 않게.
    onChange(categoryModeOf(clean));
    setDraft("");
    setAdding(false);
  };

  const menuContent =
    open && coords && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{ top: coords.top, left: coords.left }}
            className="fixed z-[70] w-[196px] animate-pop-in rounded-2xl border border-paper-300 bg-white p-1.5 shadow-lift"
          >
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onChange("all");
                setOpen(false);
              }}
              className={cn(
                "flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-[calc(14px*var(--fs))] transition",
                mode === "all" ? "bg-paper-200 font-semibold text-ink-900" : "text-ink-700 hover:bg-paper-100",
              )}
            >
              <span className="h-2 w-2 flex-none rounded-full bg-ink-400" aria-hidden="true" />
              <span className="flex-1">전체</span>
              {mode === "all" ? <CheckIcon size={12} /> : null}
            </button>

            {categories.map((cat) => {
              const tone = toneOf(cat, taskTone(cat));
              const selected = mode === categoryModeOf(cat);
              return (
                <div key={cat} className="group flex items-center gap-1 rounded-xl hover:bg-paper-100">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onChange(categoryModeOf(cat));
                      setOpen(false);
                    }}
                    className={cn(
                      "flex min-w-0 flex-1 items-center gap-2 px-2.5 py-1.5 text-left text-[calc(14px*var(--fs))]",
                      selected ? "font-semibold text-ink-900" : "text-ink-700",
                    )}
                  >
                    <span className={cn("h-2 w-2 flex-none rounded-full", tone.dot)} aria-hidden="true" />
                    <span className="min-w-0 flex-1 truncate">{cat}</span>
                    {selected ? <CheckIcon size={12} /> : null}
                  </button>
                  {onRemoveCategory ? (
                    <button
                      type="button"
                      aria-label={`${cat} 분류 삭제`}
                      onClick={(event) => {
                        event.stopPropagation();
                        onRemoveCategory(cat);
                      }}
                      className="mr-1 flex h-5 w-5 flex-none items-center justify-center rounded-full text-ink-300 opacity-0 transition hover:bg-paper-200 hover:text-rose-500 group-hover:opacity-100"
                    >
                      <XIcon size={10} />
                    </button>
                  ) : null}
                </div>
              );
            })}

            {showCustom ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onChange("custom");
                  setOpen(false);
                }}
                className={cn(
                  "flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-[calc(14px*var(--fs))] transition",
                  mode === "custom" ? "bg-paper-200 font-semibold text-ink-900" : "text-ink-700 hover:bg-paper-100",
                )}
              >
                <span className="h-2 w-2 flex-none rounded-full border border-dashed border-ink-400" aria-hidden="true" />
                <span className="flex-1">맞춤 보기</span>
                {mode === "custom" ? <CheckIcon size={12} /> : null}
              </button>
            ) : null}

            {onAddCategory ? (
              <div className="mt-1 border-t border-paper-200 pt-1">
                {adding ? (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      submitAdd();
                    }}
                    className="flex items-center gap-1 px-1"
                  >
                    <input
                      autoFocus
                      value={draft}
                      onChange={(event) => setDraft(event.target.value)}
                      placeholder="새 분류명"
                      className="input h-7 min-w-0 flex-1 px-2 py-0 text-[calc(13px*var(--fs))]"
                    />
                    <button type="submit" disabled={!draft.trim()} className="btn-primary btn-xs px-2">
                      추가
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => setAdding(true)}
                    className="flex w-full items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-left text-[calc(13px*var(--fs))] text-ink-500 transition hover:bg-paper-100 hover:text-ink-900"
                  >
                    <PlusIcon size={12} /> 분류 추가
                  </button>
                )}
              </div>
            ) : null}
          </div>,
          document.body,
        )
      : null;

  return (
    <div ref={rootRef} className="relative flex-none" data-mode-filter="true">
      <button
        ref={triggerRef}
        type="button"
        data-calendar-mode-trigger="true"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        className={cn(
          "inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-[calc(13.5px*var(--fs))] font-medium transition",
          mode === "all"
            ? "border-paper-300 bg-white text-ink-800 hover:border-ink-400"
            : "border-ink-900 bg-ink-900 text-white",
        )}
      >
        {activeTone ? (
          <span className={cn("h-2 w-2 flex-none rounded-full", activeTone.dot)} aria-hidden="true" />
        ) : null}
        <span>{currentLabel}</span>
        <ChevronDownIcon size={11} className={cn("transition", open && "rotate-180")} />
      </button>
      {menuContent}
    </div>
  );
}
