"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Portal } from "@/components/common/primitives";
import { CopyIcon, PencilIcon, TrashIcon } from "@/components/icons";
import type { ProjectTask } from "@/lib/types";

export interface TaskContextMenuState {
  task: ProjectTask;
  x: number;
  y: number;
}

/**
 * 할 일 우클릭 메뉴 — `그대로 복사`와 `수정해서 복사` 두 가지로 깔끔하게 나눕니다.
 */
export function TaskContextMenu({
  state,
  onClose,
  onQuickCopy,
  onEditCopy,
  onDelete,
}: {
  state: TaskContextMenuState | null;
  onClose: () => void;
  onQuickCopy: (task: ProjectTask) => void;
  onEditCopy: (task: ProjectTask) => void;
  onDelete?: (task: ProjectTask) => void;
}) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });

  useLayoutEffect(() => {
    if (!state) return;
    const width = menuRef.current?.offsetWidth ?? 176;
    const height = menuRef.current?.offsetHeight ?? 96;
    const margin = 8;
    const left = Math.max(margin, Math.min(state.x, window.innerWidth - width - margin));
    const top = Math.max(margin, Math.min(state.y, window.innerHeight - height - margin));
    setPos({ left, top });
  }, [state]);

  useEffect(() => {
    if (!state) return;
    const onPointerDown = (event: MouseEvent) => {
      if (menuRef.current?.contains(event.target as Node)) return;
      onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    const onDismiss = () => onClose();
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onDismiss, true);
    window.addEventListener("resize", onDismiss);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onDismiss, true);
      window.removeEventListener("resize", onDismiss);
    };
  }, [state, onClose]);

  if (!state) return null;

  return (
    <Portal>
      <div
        ref={menuRef}
        role="menu"
        data-task-context-menu={state.task.id}
        aria-label={`${state.task.title} 메뉴`}
        style={{ left: pos.left, top: pos.top }}
        className="fixed z-[60] min-w-[11rem] animate-pop-in rounded-xl border border-paper-300 bg-white p-1 shadow-lift"
        onContextMenu={(event) => event.preventDefault()}
      >
        <p className="truncate px-2.5 py-1 text-[calc(12px*var(--fs))] text-ink-400">{state.task.title}</p>
        <button
          type="button"
          role="menuitem"
          data-task-ctx-copy="quick"
          onClick={() => {
            const target = state.task;
            onClose();
            onQuickCopy(target);
          }}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[calc(14px*var(--fs))] text-ink-800 transition hover:bg-paper-100"
        >
          <CopyIcon size={14} className="flex-none text-ink-500" />
          그대로 복사
        </button>
        <button
          type="button"
          role="menuitem"
          data-task-ctx-copy="edit"
          onClick={() => {
            const target = state.task;
            onClose();
            onEditCopy(target);
          }}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[calc(14px*var(--fs))] text-ink-800 transition hover:bg-paper-100"
        >
          <PencilIcon size={14} className="flex-none text-ink-500" />
          수정해서 복사
        </button>
        {onDelete ? (
          <>
            <div className="my-1 border-t border-paper-200" />
            <button
              type="button"
              role="menuitem"
              data-task-ctx-delete="true"
              onClick={() => {
                const target = state.task;
                onClose();
                onDelete(target);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[calc(14px*var(--fs))] text-rose-600 transition hover:bg-rose-50"
            >
              <TrashIcon size={14} className="flex-none text-rose-500" />
              삭제
            </button>
          </>
        ) : null}
      </div>
    </Portal>
  );
}
