"use client";

import { ContextMenu, type CtxChipRow, type CtxMenuEntry } from "@/components/common/ContextMenu";
import { CopyIcon, PencilIcon, TrashIcon } from "@/components/icons";
import { useData } from "@/state/store";
import { addDaysISO, doneDateFor, todayISO } from "@/lib/date";
import type { CalendarEvent, ProjectTask, TaskStatus } from "@/lib/types";

export type CalendarCtxState =
  | { kind: "event"; item: CalendarEvent; x: number; y: number }
  | { kind: "task"; item: ProjectTask; x: number; y: number };

const TASK_STATUSES: { status: TaskStatus; label: string; tone?: "default" | "warn" }[] = [
  { status: "미완료", label: "미완료" },
  { status: "진행 중", label: "진행 중" },
  { status: "완료", label: "완료" },
  { status: "취소", label: "취소", tone: "warn" },
];

function eventStatusKey(ev: CalendarEvent): "scheduled" | "done" | "canceled" {
  if (ev.canceled) return "canceled";
  if (ev.done) return "done";
  return "scheduled";
}

/**
 * A131: 월간·주간 캘린더(일정·할 일) 공용 우클릭 메뉴
 * - 상태 칩(현재 상태 = 눌린 표시) + 미루기 칩
 * - 열기 · 복사 · 삭제 (취소/삭제는 확인 후 실행)
 */
export function CalendarItemContextMenu({
  state,
  onClose,
  onOpenEvent,
  onOpenTask,
}: {
  state: CalendarCtxState | null;
  onClose: () => void;
  onOpenEvent: (id: string) => void;
  onOpenTask: (id: string) => void;
}) {
  const { update, remove, create } = useData();
  if (!state) return null;

  const today = todayISO();
  const item = state.item;
  const baseDate = item.date || today;

  const moveEventDate = (ev: CalendarEvent, nextDate: string) => {
    let nextEnd = ev.endDate;
    if (ev.date && ev.endDate && ev.endDate > ev.date) {
      const spanMs = new Date(`${ev.endDate}T12:00:00`).getTime() - new Date(`${ev.date}T12:00:00`).getTime();
      const spanDays = Math.round(spanMs / 86400000);
      nextEnd = addDaysISO(nextDate, spanDays);
    } else if (ev.endDate === ev.date) {
      nextEnd = nextDate;
    }
    void update("calendar", ev.id, { date: nextDate, endDate: nextEnd });
  };

  const chipRows: CtxChipRow[] = [];
  if (state.kind === "task") {
    const task = state.item;
    chipRows.push({
      key: "status",
      label: "상태",
      options: TASK_STATUSES.map((opt) => ({
        label: opt.label,
        active: task.status === opt.status,
        tone: opt.tone,
        onClick: () => {
          if (opt.status === "취소" && task.status !== "취소") {
            if (!window.confirm(`‘${task.title}’ 할 일을 취소 처리할까요?`)) return;
          }
          void update("projects", task.id, {
            status: opt.status,
            doneAt: opt.status === "완료" ? doneDateFor(task) : "",
          });
        },
      })),
    });
    chipRows.push({
      key: "date",
      label: "미루기",
      dividerBefore: true,
      options: [
        { label: "오늘", active: task.date === today, onClick: () => void update("projects", task.id, { date: today }) },
        { label: "내일", onClick: () => void update("projects", task.id, { date: addDaysISO(baseDate, 1) }) },
        { label: "+3일", onClick: () => void update("projects", task.id, { date: addDaysISO(baseDate, 3) }) },
        { label: "다음 주", onClick: () => void update("projects", task.id, { date: addDaysISO(baseDate, 7) }) },
      ],
    });
  } else {
    const ev = state.item;
    const cur = eventStatusKey(ev);
    chipRows.push({
      key: "status",
      label: "상태",
      options: [
        {
          label: "예정",
          active: cur === "scheduled",
          onClick: () => void update("calendar", ev.id, { done: false, canceled: false }),
        },
        {
          label: "완료",
          active: cur === "done",
          onClick: () => void update("calendar", ev.id, { done: true, canceled: false }),
        },
        {
          label: "취소",
          active: cur === "canceled",
          tone: "warn",
          onClick: () => {
            if (cur !== "canceled" && !window.confirm(`‘${ev.title}’ 일정을 취소 처리할까요?`)) return;
            void update("calendar", ev.id, { done: false, canceled: true });
          },
        },
      ],
    });
    chipRows.push({
      key: "date",
      label: "미루기",
      dividerBefore: true,
      options: [
        { label: "오늘", active: ev.date === today, onClick: () => moveEventDate(ev, today) },
        { label: "내일", onClick: () => moveEventDate(ev, addDaysISO(baseDate, 1)) },
        { label: "+3일", onClick: () => moveEventDate(ev, addDaysISO(baseDate, 3)) },
        { label: "다음 주", onClick: () => moveEventDate(ev, addDaysISO(baseDate, 7)) },
      ],
    });
  }

  const items: CtxMenuEntry[] = [
    {
      key: "open",
      label: "상세 열기",
      icon: <PencilIcon size={14} className="text-ink-500" />,
      dividerBefore: true,
      onClick: () => (state.kind === "task" ? onOpenTask(item.id) : onOpenEvent(item.id)),
    },
    {
      key: "copy",
      label: "그대로 복사",
      icon: <CopyIcon size={14} className="text-ink-500" />,
      onClick: () => {
        if (state.kind === "task") {
          const t = state.item;
          void create("projects", {
            title: t.title,
            kind: "할 일",
            category: t.category,
            projectIds: t.projectIds,
            status: "미완료",
            date: t.date,
            due: t.due,
            dueTime: t.dueTime,
            startTime: t.startTime,
            endTime: t.endTime,
            urgent: t.urgent,
            important: t.important,
            memo: t.memo,
            memoRich: t.memoRich,
          });
        } else {
          const e = state.item;
          void create("calendar", {
            title: e.title,
            kind: e.kind,
            category: e.category,
            date: e.date,
            endDate: e.endDate,
            startTime: e.startTime,
            endTime: e.endTime,
            allDay: e.allDay,
            memo: e.memo,
            memoRich: e.memoRich,
          });
        }
      },
    },
    {
      key: "delete",
      label: "삭제",
      icon: <TrashIcon size={14} className="text-rose-500" />,
      tone: "danger",
      dividerBefore: true,
      onClick: () => {
        if (!window.confirm(`‘${item.title}’ 항목을 휴지통으로 삭제할까요?`)) return;
        void remove(state.kind === "task" ? "projects" : "calendar", item.id);
      },
    },
  ];

  return (
    <ContextMenu
      open={!!state}
      x={state.x}
      y={state.y}
      title={item.title}
      dataTestId={`cal-${state.kind}-${item.id}`}
      onClose={onClose}
      chipRows={chipRows}
      items={items}
    />
  );
}
