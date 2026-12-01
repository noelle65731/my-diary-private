"use client";

import { useEffect, useRef, useState } from "react";
import { cn, categoryModeOf } from "@/lib/utils";
import type { ModeFilter } from "@/lib/types";
import { PaletteIcon, PlusIcon } from "@/components/icons";
import { CATEGORY_COLOR_CHOICES, useCategoryColors } from "@/state/category-colors";
import { useEventColors } from "@/state/event-colors";
import { useData } from "@/state/store";
import { useUi } from "@/state/ui";

export interface ModeChipsProps {
  mode: ModeFilter;
  onChange: (mode: ModeFilter) => void;
  /** 업무·개인·공부 plus the categories the user added (A7). */
  categories: string[];
  /** 주간 화면 only: shows the 맞춤 chip. */
  showCustom?: boolean;
  onAddCategory?: (name: string) => void;
  /** A16: a long press (or right click) offers 지우기 for that 분류. */
  onRemoveCategory?: (name: string) => void;
  /** A55: 필터 줄 옆에 분류 색깔 팔레트 버튼을 둡니다(캘린더). */
  showColorPalette?: boolean;
  /** 현재 보고 있는 달 (YYYY-MM) — 할일 색상 초기화 범위 선택에 사용 */
  currentMonth?: string;
}

const BASE = [{ value: "all", label: "전체" }] as const;

/** A6: 전체(all) · NOW · 분류 · 주간 맞춤(custom) chips, shared by both tabs. */
export function ModeChips({
  mode,
  onChange,
  categories,
  showCustom,
  onAddCategory,
  onRemoveCategory,
  showColorPalette,
  currentMonth,
}: ModeChipsProps) {
  const [adding, setAdding] = useState(false);
  const [draft, setDraft] = useState("");
  /** A16: which 분류 is waiting for a 지우기 confirmation. A19: its 색깔도 여기서 바로 고릅니다. */
  const [removeTarget, setRemoveTarget] = useState<string | null>(null);
  /** A55: 캘린더 필터 줄에서 여는 분류 색깔 팔레트. */
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [resetPopupOpen, setResetPopupOpen] = useState(false);
  const paletteRef = useRef<HTMLDivElement | null>(null);
  const { colorOf, setColor } = useCategoryColors();
  const { taskColors, resetTaskColors } = useEventColors();
  const { data } = useData();
  const { notify } = useUi();
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (pressTimer.current) clearTimeout(pressTimer.current);
  }, []);

  /* A55: 팔레트는 바깥을 누르거나 Esc 로 닫습니다. */
  useEffect(() => {
    if (!paletteOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (paletteRef.current && !paletteRef.current.contains(event.target as Node)) setPaletteOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPaletteOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [paletteOpen]);

  const startPress = (name: string) => {
    if (pressTimer.current) clearTimeout(pressTimer.current);
    pressTimer.current = setTimeout(() => {
      pressTimer.current = null;
      setRemoveTarget(name);
    }, 500);
  };
  const cancelPress = () => {
    if (pressTimer.current) clearTimeout(pressTimer.current);
    pressTimer.current = null;
  };

  const submit = () => {
    const name = draft.trim();
    if (name && onAddCategory) onAddCategory(name);
    setDraft("");
    setAdding(false);
  };

  return (
    <div className="relative flex flex-wrap items-center gap-1.5" data-mode-chips="true">
      {BASE.map((item) => (
        <button
          key={item.value}
          type="button"
          data-mode-chip={item.value}
          onClick={() => onChange(item.value)}
          aria-label={item.label}
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[calc(15px*var(--fs))] font-medium transition",
            mode === item.value ? "bg-ink-900 text-white" : "bg-paper-200 text-ink-500 hover:bg-paper-300/70 hover:text-ink-800",
          )}
        >
          {/* A10: NOW is written once — no lowercase duplicate next to it. */}
          {item.label}
        </button>
      ))}
      {categories.map((category) => {
        const value = categoryModeOf(category);
        const active = mode === value;
        if (removeTarget === category) {
          const current = colorOf(category);
          return (
            <span
              key={category}
              data-category-color-panel={category}
              className="flex w-full flex-wrap items-center gap-1.5 rounded-xl border border-paper-300 bg-white px-2 py-1.5"
            >
              <span className="mr-1 text-[calc(13.5px*var(--fs))] font-medium text-ink-700">{category} 색깔</span>
              {CATEGORY_COLOR_CHOICES.map((choice) => (
                <button
                  key={choice.key}
                  type="button"
                  data-category-color={`${category}:${choice.key}`}
                  aria-label={`${category} ${choice.label}`}
                  aria-pressed={current === choice.key}
                  title={choice.label}
                  onClick={() => setColor(category, choice.key)}
                  className={cn(
                    "h-5 w-5 rounded-full transition",
                    choice.swatch,
                    current === choice.key ? "ring-2 ring-ink-900 ring-offset-1" : "hover:scale-110",
                  )}
                />
              ))}
              {onRemoveCategory ? (
                <button
                  type="button"
                  onClick={() => {
                    onRemoveCategory(category);
                    setRemoveTarget(null);
                  }}
                  className="ml-1 rounded-full bg-rose-50 px-2 py-0.5 text-[calc(13px*var(--fs))] font-medium text-rose-600 transition hover:bg-rose-100"
                  aria-label={`${category} 분류 지우기`}
                >
                  지우기
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setRemoveTarget(null)}
                className="rounded-full px-1 text-[calc(13px*var(--fs))] text-ink-400 hover:text-ink-700"
                aria-label="지우기 취소"
              >
                닫기
              </button>
            </span>
          );
        }
        return (
          <button
            key={category}
            type="button"
            data-mode-chip={value}
            onClick={() => onChange(value)}
            onPointerDown={() => startPress(category)}
            onPointerUp={cancelPress}
            onPointerLeave={cancelPress}
            onPointerCancel={cancelPress}
            onContextMenu={(event) => {
              event.preventDefault();
              setRemoveTarget(category);
            }}
            title="길게 누르면 이 분류의 색깔을 고르거나 지울 수 있어요"
            className={cn(
              "rounded-full px-3 py-1 text-[calc(15px*var(--fs))] font-medium transition",
              active ? "bg-ink-900 text-white" : "bg-paper-200 text-ink-500 hover:bg-paper-300/70 hover:text-ink-800",
            )}
          >
            {category}
          </button>
        );
      })}
      {showCustom ? (
        <button
          type="button"
          onClick={() => onChange("custom")}
          className={cn(
            "rounded-full px-3 py-1 text-[calc(15px*var(--fs))] font-medium transition",
            mode === "custom" ? "bg-ink-900 text-white" : "bg-paper-200 text-ink-500 hover:bg-paper-300/70 hover:text-ink-800",
          )}
        >
          맞춤
        </button>
      ) : null}
      {onAddCategory ? (
        adding ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-white px-2 py-0.5 ring-1 ring-paper-400">
            <input
              autoFocus
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") submit();
                if (event.key === "Escape") setAdding(false);
              }}
              onBlur={submit}
              placeholder="분류 이름"
              aria-label="새 분류 이름"
              className="w-[6.5rem] bg-transparent text-[calc(14.5px*var(--fs))] outline-none"
            />
          </span>
        ) : (
          <button
            type="button"
            onClick={() => setAdding(true)}
            className="inline-flex h-6 w-6 items-center justify-center rounded-full text-ink-400 transition hover:bg-paper-200 hover:text-ink-700"
            aria-label="분류 추가"
            title="분류 추가"
          >
            <PlusIcon size={12} />
          </button>
        )
      ) : null}
      {/* A55: 분류 색깔 팔레트 — 캘린더에서 바로 업무·개인·공부 색을 바꿉니다. */}
      {showColorPalette ? (
        <button
          type="button"
          data-category-palette-toggle="true"
          aria-expanded={paletteOpen}
          aria-haspopup="dialog"
          aria-label="분류 색깔"
          title="분류 색깔 바꾸기"
          onClick={() => setPaletteOpen((open) => !open)}
          className={cn(
            "inline-flex h-6 w-6 flex-none items-center justify-center rounded-full transition",
            paletteOpen ? "bg-ink-900 text-white" : "text-ink-400 hover:bg-paper-200 hover:text-ink-700",
          )}
        >
          <PaletteIcon size={13} />
        </button>
      ) : null}

      {showColorPalette && paletteOpen ? (
        <div
          ref={paletteRef}
          role="dialog"
          aria-label="분류 색깔"
          data-category-palette-panel="true"
          className="absolute left-0 top-full z-50 mt-1.5 max-h-[70vh] w-[min(21rem,calc(100vw-2rem))] overflow-auto rounded-xl border border-paper-300 bg-white p-2 shadow-lg"
        >
          <div className="mb-1.5 flex items-center gap-1.5 px-0.5">
            <p className="text-[calc(13.5px*var(--fs))] font-medium text-ink-800">분류 색깔</p>
            <button
              type="button"
              data-task-color-reset-open="true"
              onClick={() => setResetPopupOpen((open) => !open)}
              className="rounded-full bg-paper-200 px-2 py-0.5 text-[calc(12px*var(--fs))] font-medium text-ink-600 transition hover:bg-paper-300 hover:text-ink-900"
              title="개별적으로 색을 지정한 할 일을 프로젝트·분류 기본색으로 되돌립니다"
            >
              할일 색상 초기화
            </button>
            <button
              type="button"
              onClick={() => {
                setResetPopupOpen(false);
                setPaletteOpen(false);
              }}
              className="ml-auto rounded-full px-1.5 py-0.5 text-[calc(12.5px*var(--fs))] text-ink-400 transition hover:text-ink-800"
              aria-label="색깔 팔레트 닫기"
            >
              닫기
            </button>
          </div>
          {resetPopupOpen ? (() => {
            const allColoredIds = Object.keys(taskColors);
            const monthKey = currentMonth ?? "";
            const monthColoredIds = monthKey
              ? data.projects
                  .filter(
                    (task) =>
                      task.kind === "할 일" &&
                      !task.trash &&
                      Boolean(taskColors[task.id]) &&
                      ((task.date && task.date.startsWith(monthKey)) || (task.due && task.due.startsWith(monthKey))),
                  )
                  .map((task) => task.id)
              : [];
            const monthNum = monthKey ? Number(monthKey.slice(5, 7)) : null;
            return (
              <div
                data-task-color-reset-popup="true"
                className="mb-2 space-y-1.5 rounded-lg border border-paper-300 bg-paper-50 p-2"
              >
                <p className="text-[calc(12.5px*var(--fs))] font-medium text-ink-800">
                  개별 지정된 할 일 색상을 기본색으로 되돌릴까요?
                </p>
                <p className="text-[calc(11.5px*var(--fs))] text-ink-400">
                  초기화하면 각 할 일은 프로젝트·분류 기본색을 따릅니다.
                </p>
                <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                  {monthKey ? (
                    <button
                      type="button"
                      data-task-color-reset="month"
                      disabled={monthColoredIds.length === 0}
                      onClick={() => {
                        const count = resetTaskColors(monthColoredIds);
                        setResetPopupOpen(false);
                        notify(
                          count > 0
                            ? `${monthNum}월 할 일 ${count}개의 색상을 초기화했습니다`
                            : `${monthNum}월에 개별 지정된 할 일 색상이 없습니다`,
                          count > 0 ? "success" : "info",
                        );
                      }}
                      className="btn-outline btn-xs disabled:opacity-40"
                    >
                      {monthNum}월만 ({monthColoredIds.length}개)
                    </button>
                  ) : null}
                  <button
                    type="button"
                    data-task-color-reset="all"
                    disabled={allColoredIds.length === 0}
                    onClick={() => {
                      const count = resetTaskColors();
                      setResetPopupOpen(false);
                      notify(
                        count > 0
                          ? `전체 할 일 ${count}개의 색상을 초기화했습니다`
                          : "개별 지정된 할 일 색상이 없습니다",
                        count > 0 ? "success" : "info",
                      );
                    }}
                    className="btn-primary btn-xs disabled:opacity-40"
                  >
                    전체 기간 ({allColoredIds.length}개)
                  </button>
                  <button
                    type="button"
                    onClick={() => setResetPopupOpen(false)}
                    className="btn-ghost btn-xs ml-auto"
                  >
                    취소
                  </button>
                </div>
              </div>
            );
          })() : null}
          <ul className="space-y-1">
            {categories.map((category) => {
              const current = colorOf(category);
              return (
                <li key={category} className="flex flex-wrap items-center gap-x-1.5 gap-y-1 rounded-lg px-0.5 py-1">
                  <span className="w-[2.9rem] flex-none truncate text-[calc(13px*var(--fs))] font-medium text-ink-700">
                    {category}
                  </span>
                  {CATEGORY_COLOR_CHOICES.filter((choice) => choice.key !== "default").map((choice) => (
                    <button
                      key={choice.key}
                      type="button"
                      data-category-palette-color={`${category}:${choice.key}`}
                      aria-label={`${category} ${choice.label}`}
                      aria-pressed={current === choice.key}
                      title={choice.label}
                      onClick={() => setColor(category, choice.key)}
                      className={cn(
                        "h-5 w-5 flex-none rounded-full transition",
                        choice.swatch,
                        current === choice.key ? "ring-2 ring-ink-900 ring-offset-1" : "hover:scale-110",
                      )}
                    />
                  ))}
                  <button
                    type="button"
                    data-category-palette-reset={category}
                    onClick={() => setColor(category, "default")}
                    className={cn(
                      "ml-auto rounded-full px-1.5 py-0.5 text-[calc(12px*var(--fs))] transition",
                      current === "default" ? "text-ink-300" : "text-ink-400 hover:bg-paper-200 hover:text-ink-700",
                    )}
                  >
                    기본색으로
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
