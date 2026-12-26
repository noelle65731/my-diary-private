"use client";

import { ContextMenu, type CtxChipRow, type CtxMenuEntry } from "@/components/common/ContextMenu";
import { CopyIcon, PencilIcon, TrashIcon } from "@/components/icons";
import { addDaysISO, todayISO } from "@/lib/date";
import type { ProjectTask, TaskStatus } from "@/lib/types";

export interface TaskContextMenuState {
  task: ProjectTask;
  x: number;
  y: number;
}

const STATUS_OPTIONS: { status: TaskStatus; label: string; tone?: "default" | "warn" }[] = [
  { status: "미완료", label: "미완료" },
  { status: "진행 중", label: "진행 중" },
  { status: "완료", label: "완료" },
  { status: "취소", label: "취소", tone: "warn" },
];

/**
 * A131: 할 일 우클릭 메뉴
 * - 상태 칩(현재 상태 = 눌린 표시) · 날짜 미루기 칩
 * - 그대로 복사 · 수정해서 복사 · 삭제(휴지통)
 */
export function TaskContextMenu({
  state,
  onClose,
  onQuickCopy,
  onEditCopy,
  onSetStatus,
  onMoveDate,
  onDelete,
}: {
  state: TaskContextMenuState | null;
  onClose: () => void;
  onQuickCopy: (task: ProjectTask) => void;
  onEditCopy: (task: ProjectTask) => void;
  onSetStatus?: (task: ProjectTask, status: TaskStatus) => void;
  onMoveDate?: (task: ProjectTask, nextDate: string) => void;
  onDelete?: (task: ProjectTask) => void;
}) {
  if (!state) return null;
  const task = state.task;
  const today = todayISO();

  const chipRows: CtxChipRow[] = [];
  if (onSetStatus) {
    chipRows.push({
      key: "status",
      label: "상태",
      options: STATUS_OPTIONS.map((opt) => ({
        label: opt.label,
        active: task.status === opt.status,
        tone: opt.tone,
        onClick: () => onSetStatus(task, opt.status),
      })),
    });
  }
  if (onMoveDate) {
    const base = task.date || today;
    chipRows.push({
      key: "date",
      label: "날짜",
      dividerBefore: chipRows.length > 0,
      options: [
        { label: "오늘", active: task.date === today, onClick: () => onMoveDate(task, today) },
        { label: "내일", onClick: () => onMoveDate(task, addDaysISO(base, 1)) },
        { label: "+3일", onClick: () => onMoveDate(task, addDaysISO(base, 3)) },
        { label: "다음 주", onClick: () => onMoveDate(task, addDaysISO(base, 7)) },
      ],
    });
  }

  const items: CtxMenuEntry[] = [
    {
      key: "quick-copy",
      dataAttr: "task-ctx-copy-quick",
      label: "그대로 복사",
      icon: <CopyIcon size={14} className="text-ink-500" />,
      dividerBefore: chipRows.length > 0,
      onClick: () => onQuickCopy(task),
    },
    {
      key: "edit-copy",
      dataAttr: "task-ctx-copy-edit",
      label: "수정해서 복사",
      icon: <PencilIcon size={14} className="text-ink-500" />,
      onClick: () => onEditCopy(task),
    },
  ];

  if (onDelete) {
    items.push({
      key: "delete",
      dataAttr: "task-ctx-delete",
      label: "삭제",
      icon: <TrashIcon size={14} className="text-rose-500" />,
      tone: "danger",
      dividerBefore: true,
      onClick: () => onDelete(task),
    });
  }

  return (
    <ContextMenu
      open={!!state}
      x={state.x}
      y={state.y}
      title={task.title}
      dataTestId={`task-${task.id}`}
      onClose={onClose}
      chipRows={chipRows}
      items={items}
    />
  );
}
