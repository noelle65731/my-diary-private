"use client";

import { useMemo } from "react";
import type { CalendarEvent, ProjectTask, Routine } from "@/lib/types";
import { daysInMonth, diffDays, formatShort, todayISO, weekdayKo } from "@/lib/date";
import { useTodayISO } from "@/lib/use-today";
import { eventDdayTarget, taskDdayTarget } from "@/lib/dday";
import { routineCountForDay } from "@/components/calendar/calendar-utils";
import { cn } from "@/lib/utils";
import { routineTone } from "@/components/common/tone";

interface MonthSidePanelProps {
  cursor: string;
  events: CalendarEvent[];
  tasks: ProjectTask[];
  routines: Routine[];
  hideRoutines?: boolean;
  onOpenTask: (id: string) => void;
  onOpenEvent: (id: string) => void;
  onOpenRoutine: (id: string) => void;
  onToggleTask?: (task: ProjectTask) => void;
  onToggleEventDone?: (event: CalendarEvent) => void;
  onViewAllDday?: () => void;
}

export function MonthSidePanel({
  cursor,
  events,
  tasks,
  routines,
  hideRoutines = false,
  onOpenTask,
  onOpenEvent,
  onOpenRoutine,
  onToggleTask,
  onToggleEventDone,
  onViewAllDday,
}: MonthSidePanelProps) {
  const today = useTodayISO();
  const year = Number(cursor.slice(0, 4));
  const month0 = Number(cursor.slice(5, 7)) - 1;
  const monthPrefix = cursor.slice(0, 7);
  const totalDays = daysInMonth(year, month0);

  const monthDays = useMemo(
    () =>
      Array.from({ length: totalDays }, (_, i) => {
        return `${monthPrefix}-${String(i + 1).padStart(2, "0")}`;
      }),
    [monthPrefix, totalDays],
  );

  const ddayItems = useMemo(() => {
    const out: Array<{
      kind: "task" | "event";
      id: string;
      title: string;
      date: string;
      daysLeft: number;
    }> = [];

    for (const task of tasks) {
      if (task.kind !== "할 일" || task.trash || task.history) continue;
      if (task.status === "완료" || task.status === "취소") continue;
      /* A112(2안): D-day 표시(dday:1)를 켠 할 일만 마감·디데이에 모읍니다. */
      const target = taskDdayTarget(task);
      if (!target || !target.startsWith(monthPrefix)) continue;
      out.push({
        kind: "task",
        id: task.id,
        title: task.title,
        date: target,
        daysLeft: diffDays(target, today),
      });
    }

    for (const event of events) {
      if (event.trash || event.canceled || event.done) continue;
      if (event.kind !== "일정") continue;
      /* A112(2안): 종료일(endDate)이 있어도 D-day 표시(dday:1)를 켠 일정만 표시 — 요가 등 일반 일정 오노출 해결. */
      const target = eventDdayTarget(event);
      if (!target || !target.startsWith(monthPrefix)) continue;
      out.push({
        kind: "event",
        id: event.id,
        title: event.title,
        date: target,
        daysLeft: diffDays(target, today),
      });
    }

    return out.sort((a, b) => a.date.localeCompare(b.date));
  }, [events, monthPrefix, tasks, today]);

  const activeRoutines = useMemo(
    () => routines.filter((r) => r.kind === "루틴" && !r.history && !r.trash),
    [routines],
  );

  return (
    <aside
      data-month-side-panel="true"
      className={cn(
        "flex min-h-0 flex-col gap-4 overflow-y-auto",
        hideRoutines
          ? "w-full"
          : "h-full rounded-2xl border border-paper-300 bg-white/95 p-3.5 shadow-soft xl:w-[19rem] xl:flex-none xl:border-0 xl:border-l xl:border-paper-200 xl:bg-transparent xl:pl-4 xl:pr-0 xl:pt-1 xl:shadow-none",
      )}
    >
      <section>
        <div className="flex items-center justify-between">
          <h2 className="text-[calc(14px*var(--fs))] font-semibold text-ink-800">마감·디데이</h2>
          <span className="text-[calc(12px*var(--fs))] tabular-nums text-ink-400">{ddayItems.length}건</span>
        </div>
        {ddayItems.length === 0 ? (
          <p className="mt-2 text-[calc(13px*var(--fs))] text-ink-400">이번 달 마감이 없습니다.</p>
        ) : (
          <ul className="mt-2 divide-y divide-paper-200/70">
            {ddayItems.slice(0, 12).map((item) => {
              const badge =
                item.daysLeft === 0
                  ? "오늘"
                  : item.daysLeft > 0
                    ? `D-${item.daysLeft}`
                    : `D+${Math.abs(item.daysLeft)}`;
              const urgent = item.daysLeft <= 1;
              return (
                <li key={`${item.kind}-${item.id}`} className="flex items-center gap-1.5 py-1.5">
                  <span
                    className={cn(
                      "w-[2.4rem] flex-none rounded-full px-1 py-[1px] text-center text-[10.5px] font-semibold tabular-nums",
                      urgent ? "bg-rose-100 text-rose-700" : "bg-paper-200 text-ink-600",
                    )}
                  >
                    {badge}
                  </span>
                  {(item.kind === "task" && onToggleTask) || (item.kind === "event" && onToggleEventDone) ? (
                    <button
                      type="button"
                      onClick={() => {
                        if (item.kind === "task" && onToggleTask) {
                          const found = tasks.find((t) => t.id === item.id);
                          if (found) onToggleTask(found);
                        } else if (item.kind === "event" && onToggleEventDone) {
                          const found = events.find((e) => e.id === item.id);
                          if (found) onToggleEventDone(found);
                        }
                      }}
                      aria-label="완료"
                      className="flex h-[15px] w-[15px] flex-none items-center justify-center rounded-[4px] border border-ink-300 transition hover:border-ink-600"
                    />
                  ) : null}
                  <button
                    type="button"
                    onClick={() => (item.kind === "task" ? onOpenTask(item.id) : onOpenEvent(item.id))}
                    className="min-w-0 flex-1 truncate text-left text-[calc(13.5px*var(--fs))] text-ink-700 hover:underline"
                  >
                    {item.title}
                  </button>
                  <span className="flex-none whitespace-nowrap text-[11px] tabular-nums text-ink-400">
                    {formatShort(item.date)} {weekdayKo(item.date)}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
        {ddayItems.length > 12 ? (
          <p className="mt-1.5 text-[11.5px] text-ink-400">
            외{" "}
            {onViewAllDday ? (
              <button
                type="button"
                onClick={onViewAllDday}
                className="font-medium text-ink-600 underline-offset-2 hover:underline"
              >
                {ddayItems.length - 12}건 더 보기
              </button>
            ) : (
              <span>{ddayItems.length - 12}건</span>
            )}
          </p>
        ) : null}
        {onViewAllDday ? (
          <button
            type="button"
            onClick={onViewAllDday}
            className="mt-2 inline-flex items-center gap-0.5 text-[calc(12.5px*var(--fs))] text-ink-400 transition hover:text-ink-700"
          >
            마감 모아보기 ›
          </button>
        ) : null}
      </section>

      {hideRoutines ? null : (
      <section className="border-t border-paper-200 pt-3">
        <div className="flex items-center justify-between">
          <h2 className="text-[calc(14px*var(--fs))] font-semibold text-ink-800">이번 달 루틴</h2>
          <span className="text-[calc(12px*var(--fs))] tabular-nums text-ink-400">{activeRoutines.length}개</span>
        </div>
        {activeRoutines.length === 0 ? (
          <p className="mt-2 text-[calc(13px*var(--fs))] text-ink-400">등록된 루틴이 없습니다.</p>
        ) : (
          <ul className="mt-2.5 space-y-2.5">
            {activeRoutines.map((routine, idx) => {
              const doneDays = monthDays.reduce(
                (acc, day) => acc + (routineCountForDay(routines, routine, day) > 0 ? 1 : 0),
                0,
              );
              const pct = totalDays > 0 ? Math.min(100, Math.round((doneDays / totalDays) * 100)) : 0;
              const tone = routineTone(idx);
              return (
                <li key={routine.id}>
                  <button
                    type="button"
                    onClick={() => onOpenRoutine(routine.id)}
                    className="w-full text-left"
                  >
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <span className="truncate text-[calc(13px*var(--fs))] font-medium text-ink-700">
                        {routine.title}
                      </span>
                      <span className="flex-none text-[11.5px] tabular-nums text-ink-500">
                        {doneDays}/{totalDays}일
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-paper-200">
                      <div
                        className={cn("h-full rounded-full transition-all", tone.solid)}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
      )}
    </aside>
  );
}
