"use client";

import { useEffect, useRef, useState } from "react";
import type { ModeFilter } from "@/lib/types";
import { useCategoryColors } from "@/state/category-colors";
import { taskTone } from "@/components/common/tone";
import { ChevronDownIcon, CheckIcon, PlusIcon, XIcon } from "@/components/icons";
import { cn } from "@/lib/utils";

/**
 * Compact dropdown version of ModeChips for the 1-row Calendar toolbar.
 * Keeps PC/mobile toolbars clean while exposing all categories, custom view, and add/remove.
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
  const rootRef = useRef<HTMLDivElement | null>(null);
  const { toneOf } = useCategoryColors();

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
        setAdding(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        setAdding(false);
      }
    };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const currentLabel = mode === "all" ? "전체" : mode === "custom" ? "맞춤" : mode;
  const activeTone =
    mode !== "all" && mode !== "custom" ? toneOf(mode, taskTone(mode)) : null;

  const submitAdd = () => {
    const clean = draft.trim().slice(0, 12);
    if (!clean || !onAddCategory) return;
    onAddCategory(clean);
    onChange(clean);
    setDraft("");
    setAdding(false);
  };

  return (
    <div ref={rootRef} className="relative flex-none" data-mode-filter="true">
      <button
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

      {open ? (
        <div
          role="menu"
          className="absolute left-0 top-[calc(100%+6px)] z-50 w-48 animate-pop-in rounded-2xl border border-paper-300 bg-white p-1.5 shadow-lift"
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
            const selected = mode === cat;
            return (
              <div key={cat} className="group flex items-center gap-1 rounded-xl hover:bg-paper-100">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    onChange(cat);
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
        </div>
      ) : null}
    </div>
  );
}
