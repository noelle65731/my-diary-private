"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { CheckIcon, SearchIcon, TrashIcon, XIcon } from "@/components/icons";

/**
 * A148: 프로젝트 · Inbox · 일정 서랍 3곳이 함께 쓰는 검색·필터·다중 선택 툴바와
 * 하단 일괄 작업 바. `Shift + 클릭` 범위 선택, `/`(또는 `Ctrl+F`) 검색 포커스,
 * `Esc` 단계별 해제(선택/검색 먼저 해제 → 한 번 더 누르면 서랍 닫기)를 지원합니다.
 */

export function useDrawerSelection(orderedIds: string[]) {
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const lastClickedRef = useRef<string | null>(null);

  /** 필터가 바뀌어 사라진 항목은 선택 집합에서 정리합니다. */
  useEffect(() => {
    setSelected((current) => {
      if (current.size === 0) return current;
      const alive = new Set(orderedIds);
      let changed = false;
      const next = new Set<string>();
      for (const id of current) {
        if (alive.has(id)) next.add(id);
        else changed = true;
      }
      return changed ? next : current;
    });
  }, [orderedIds]);

  const toggle = useCallback(
    (id: string, shiftKey = false) => {
      setSelected((current) => {
        const next = new Set(current);
        if (shiftKey && lastClickedRef.current && lastClickedRef.current !== id) {
          const from = orderedIds.indexOf(lastClickedRef.current);
          const to = orderedIds.indexOf(id);
          if (from >= 0 && to >= 0) {
            const [start, end] = from < to ? [from, to] : [to, from];
            for (let i = start; i <= end; i += 1) {
              const targetId = orderedIds[i];
              if (targetId) next.add(targetId);
            }
            lastClickedRef.current = id;
            return next;
          }
        }
        if (next.has(id)) next.delete(id);
        else next.add(id);
        lastClickedRef.current = id;
        return next;
      });
    },
    [orderedIds],
  );

  const selectAll = useCallback(() => {
    setSelected(new Set(orderedIds));
  }, [orderedIds]);

  const invert = useCallback(() => {
    setSelected((current) => {
      const next = new Set<string>();
      for (const id of orderedIds) {
        if (!current.has(id)) next.add(id);
      }
      return next;
    });
  }, [orderedIds]);

  const clear = useCallback(() => {
    setSelected(new Set());
    lastClickedRef.current = null;
  }, []);

  const exit = useCallback(() => {
    setSelecting(false);
    setSelected(new Set());
    lastClickedRef.current = null;
  }, []);

  return {
    selecting,
    setSelecting,
    selected,
    selectedIds: Array.from(selected),
    toggle,
    selectAll,
    invert,
    clear,
    exit,
  };
}

export function DrawerSearchToolbar({
  query,
  onQuery,
  filterOpen,
  onToggleFilter,
  activeFilterCount,
  onResetFilters,
  summaryText,
  selecting,
  onToggleSelecting,
  selectedCount,
  onSelectAll,
  onInvert,
  onClearSelection,
  filterPanel,
  onRequestClose,
}: {
  query: string;
  onQuery: (next: string) => void;
  filterOpen: boolean;
  onToggleFilter: () => void;
  activeFilterCount: number;
  onResetFilters: () => void;
  summaryText: string;
  selecting: boolean;
  onToggleSelecting: () => void;
  selectedCount: number;
  onSelectAll: () => void;
  onInvert: () => void;
  onClearSelection: () => void;
  filterPanel: ReactNode;
  onRequestClose?: () => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  /** A148: PC 단축키 — `/`·`Ctrl+F` 검색창 포커스, `A`(선택 모드) 전체 선택, `Esc` 단계별 해제 */
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;

      if ((event.key === "f" || event.key === "F") && (event.ctrlKey || event.metaKey)) {
        event.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
        return;
      }
      if (event.key === "/" && !typing) {
        event.preventDefault();
        inputRef.current?.focus();
        return;
      }
      if (event.key === "Escape") {
        if (selecting) {
          event.stopPropagation();
          onToggleSelecting();
          return;
        }
        if (query) {
          event.stopPropagation();
          onQuery("");
          return;
        }
        if (filterOpen) {
          event.stopPropagation();
          onToggleFilter();
          return;
        }
        void onRequestClose;
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [selecting, query, filterOpen, onToggleSelecting, onQuery, onToggleFilter, onRequestClose]);

  const hasFilter = activeFilterCount > 0 || query.trim().length > 0;

  return (
    <div className="space-y-2" data-drawer-search-toolbar="true">
      <div className="flex flex-wrap items-center gap-1.5">
        <div className="relative min-w-[9rem] flex-1">
          <SearchIcon
            size={13}
            className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-ink-400"
          />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(event) => onQuery(event.target.value)}
            placeholder="제목·메모 검색 (/)"
            aria-label="서랍 검색"
            data-drawer-search-input="true"
            className="input h-8 w-full py-0 pl-8 pr-7 text-[calc(13.5px*var(--fs))]"
          />
          {query ? (
            <button
              type="button"
              onClick={() => onQuery("")}
              aria-label="검색어 지우기"
              className="absolute right-1.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-ink-400 hover:bg-paper-200 hover:text-ink-800"
            >
              <XIcon size={11} />
            </button>
          ) : null}
        </div>
        <button
          type="button"
          data-drawer-filter-toggle="true"
          onClick={onToggleFilter}
          aria-expanded={filterOpen}
          className={cn(
            "inline-flex h-8 flex-none items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 text-[calc(13px*var(--fs))] font-medium transition",
            filterOpen || activeFilterCount > 0
              ? "border-ink-900 bg-ink-900/5 text-ink-900"
              : "border-paper-300 bg-white text-ink-600 hover:border-ink-400 hover:text-ink-900",
          )}
        >
          필터
          {activeFilterCount > 0 ? (
            <span className="inline-flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-ink-900 px-1 text-[calc(10.5px*var(--fs))] font-semibold text-white">
              {activeFilterCount}
            </span>
          ) : null}
          <span aria-hidden="true" className="text-[calc(11px*var(--fs))]">
            {filterOpen ? "▴" : "▾"}
          </span>
        </button>
        <button
          type="button"
          data-drawer-select-toggle="true"
          onClick={onToggleSelecting}
          aria-pressed={selecting}
          className={cn(
            "inline-flex h-8 flex-none items-center gap-1 whitespace-nowrap rounded-lg border px-2.5 text-[calc(13px*var(--fs))] font-medium transition",
            selecting
              ? "border-ink-900 bg-ink-900 text-white"
              : "border-paper-300 bg-white text-ink-600 hover:border-ink-400 hover:text-ink-900",
          )}
        >
          {selecting ? "선택 종료" : "선택"}
        </button>
      </div>

      {filterOpen ? (
        <div
          data-drawer-filter-panel="true"
          className="space-y-2 rounded-xl border border-paper-300 bg-paper-50/70 p-2.5 text-[calc(12.5px*var(--fs))]"
        >
          {filterPanel}
        </div>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 text-[calc(12px*var(--fs))] text-ink-500">
        <span data-drawer-filter-summary="true">{summaryText}</span>
        {hasFilter ? (
          <button
            type="button"
            data-drawer-filter-reset="true"
            onClick={onResetFilters}
            className="font-medium text-ink-600 underline decoration-paper-400 underline-offset-2 hover:text-ink-900"
          >
            필터 초기화
          </button>
        ) : null}
      </div>

      {selecting ? (
        <div
          data-drawer-select-helpers="true"
          className="flex flex-wrap items-center gap-1.5 rounded-lg border border-ink-200 bg-paper-100/80 px-2.5 py-1.5 text-[calc(12px*var(--fs))]"
        >
          <span className="font-semibold text-ink-900">{selectedCount}건 선택됨</span>
          <span className="hidden text-ink-400 sm:inline">· Shift+클릭 범위 선택</span>
          <div className="ml-auto flex items-center gap-1">
            <button
              type="button"
              onClick={onSelectAll}
              className="rounded-md bg-white px-2 py-0.5 font-medium text-ink-700 ring-1 ring-paper-300 hover:bg-paper-200"
            >
              전체
            </button>
            <button
              type="button"
              onClick={onInvert}
              className="rounded-md bg-white px-2 py-0.5 font-medium text-ink-700 ring-1 ring-paper-300 hover:bg-paper-200"
            >
              반전
            </button>
            <button
              type="button"
              onClick={onClearSelection}
              className="rounded-md bg-white px-2 py-0.5 font-medium text-ink-500 ring-1 ring-paper-300 hover:bg-paper-200"
            >
              해제
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function DrawerSelectCheckbox({
  checked,
  label,
  onClick,
}: {
  checked: boolean;
  label: string;
  onClick: (shiftKey: boolean) => void;
}) {
  return (
    <button
      type="button"
      data-drawer-select-check="true"
      aria-label={`${label} 선택`}
      aria-pressed={checked}
      onClick={(event) => {
        event.stopPropagation();
        onClick(event.shiftKey);
      }}
      className={cn(
        "mt-0.5 flex h-4 w-4 flex-none items-center justify-center rounded-[4px] border transition",
        checked
          ? "border-ink-900 bg-ink-900 text-white"
          : "border-ink-400 bg-white hover:border-ink-900",
      )}
    >
      {checked ? <CheckIcon size={10} /> : null}
    </button>
  );
}

export interface BulkActionTab {
  id: string;
  label: string;
  panel: ReactNode;
}

export function DrawerBulkActionBar({
  count,
  tabs,
  onCopyTitles,
  onDelete,
  onCancel,
}: {
  count: number;
  tabs: BulkActionTab[];
  onCopyTitles: () => void;
  onDelete: () => void;
  onCancel: () => void;
}) {
  const [activeTab, setActiveTab] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    if (count === 0) {
      setActiveTab(null);
      setConfirmDelete(false);
    }
  }, [count]);

  const current = tabs.find((tab) => tab.id === activeTab) ?? null;

  return (
    <div
      data-drawer-bulk-bar="true"
      className="sticky bottom-0 z-30 -mx-1 mt-3 space-y-2 rounded-xl border border-ink-300 bg-white/95 p-2.5 shadow-lift backdrop-blur"
    >
      {current ? (
        <div className="rounded-lg border border-paper-200 bg-paper-50 p-2">
          {current.panel}
        </div>
      ) : null}

      {confirmDelete ? (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[calc(12.5px*var(--fs))] text-rose-700">
          <span>선택한 {count}건을 휴지통으로 옮길까요?</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="rounded-md bg-white px-2 py-0.5 text-ink-600 ring-1 ring-paper-300"
            >
              아니오
            </button>
            <button
              type="button"
              data-drawer-bulk-confirm-delete="true"
              onClick={() => {
                setConfirmDelete(false);
                onDelete();
              }}
              className="rounded-md bg-rose-600 px-2 py-0.5 font-medium text-white hover:bg-rose-700"
            >
              삭제
            </button>
          </div>
        </div>
      ) : null}

      <div className="flex flex-wrap items-center gap-1">
        <span className="mr-1 text-[calc(12px*var(--fs))] font-semibold text-ink-900">
          {count}건
        </span>
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            data-drawer-bulk-tab={tab.id}
            disabled={count === 0}
            onClick={() => {
              setConfirmDelete(false);
              setActiveTab((cur) => (cur === tab.id ? null : tab.id));
            }}
            className={cn(
              "rounded-md px-1.5 py-0.5 text-[calc(11.5px*var(--fs))] font-medium transition disabled:opacity-40",
              activeTab === tab.id
                ? "bg-ink-900 text-white"
                : "bg-paper-100 text-ink-700 hover:bg-paper-200",
            )}
          >
            {tab.label}
          </button>
        ))}
        <button
          type="button"
          disabled={count === 0}
          onClick={onCopyTitles}
          className="rounded-md bg-paper-100 px-1.5 py-0.5 text-[calc(11.5px*var(--fs))] font-medium text-ink-700 transition hover:bg-paper-200 disabled:opacity-40"
        >
          제목 복사
        </button>
        <button
          type="button"
          data-drawer-bulk-delete="true"
          disabled={count === 0}
          onClick={() => {
            setActiveTab(null);
            setConfirmDelete((cur) => !cur);
          }}
          className="inline-flex items-center gap-0.5 rounded-md bg-rose-50 px-1.5 py-0.5 text-[calc(11.5px*var(--fs))] font-medium text-rose-600 transition hover:bg-rose-100 disabled:opacity-40"
        >
          <TrashIcon size={11} /> 삭제
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="ml-auto rounded-md px-1.5 py-0.5 text-[calc(11.5px*var(--fs))] text-ink-400 hover:bg-paper-200 hover:text-ink-800"
        >
          취소
        </button>
      </div>
    </div>
  );
}

/** 작은 필터 칩 버튼 */
export function DrawerFilterChip({
  active,
  label,
  onClick,
}: {
  active: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-full px-2 py-0.5 text-[calc(12px*var(--fs))] font-medium transition",
        active
          ? "bg-ink-900 text-white"
          : "bg-white text-ink-600 ring-1 ring-paper-300 hover:text-ink-900",
      )}
    >
      {label}
    </button>
  );
}
