"use client";

import { useMemo } from "react";
import type { CalendarEvent, ProjectTask, Routine } from "@/lib/types";
import { daysInMonth, formatShort, todayISO, weekdayKo } from "@/lib/date";
import { useTodayISO } from "@/lib/use-today";
import { DDAY_BADGE_CLASS, ddayLabel, ddayTone } from "@/lib/dday";
import { buildDdayDrawer, DRAWER_DONE_BADGE, type DdayDrawerEntry } from "@/lib/dday-drawer";
import { routineCountForDay } from "@/components/calendar/calendar-utils";
import { CheckIcon } from "@/components/icons";
import { cn } from "@/lib/utils";
import { routineTone } from "@/components/common/tone";

/** A134: 서랍 한 화면에 보여 줄 최대 줄 수 — 12건. */
const DDAY_DRAWER_LIMIT = 12;

type DrawerRowState = "upcoming" | "past" | "completed";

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

  /**
   * A135(#1 · W-22): 월간 `마감·디데이` 서랍은 주간 우측 패널(WeekPanel)과 같은 공용 기준
   * (`buildDdayDrawer`)을 씁니다. 완료된 할 일도 마감일 기준으로 함께 보여 주고(취소 제외),
   * 위 = 다가오는 미완료 / 아래 구분선 = 지난 디데이(미완료) + 완료 항목.
   */
  const ddayItems = useMemo(() => {
    const lastDay = `${monthPrefix}-${String(totalDays).padStart(2, "0")}`;
    return buildDdayDrawer(tasks, events, { from: `${monthPrefix}-01`, to: lastDay }, today);
  }, [events, monthPrefix, tasks, today, totalDays]);

  /* A134: 12건 자를 때 다가오는 항목이 밀리지 않도록 다가오는 것 → 지난 것 → 완료 순으로 채웁니다. 전체 개수는 그대로 표시. */
  const shownUpcoming = ddayItems.upcoming.slice(0, DDAY_DRAWER_LIMIT);
  const shownPast = ddayItems.past.slice(0, Math.max(0, DDAY_DRAWER_LIMIT - shownUpcoming.length));
  const shownCompleted = ddayItems.completed.slice(0, Math.max(0, DDAY_DRAWER_LIMIT - shownUpcoming.length - shownPast.length));
  const shownCount = shownUpcoming.length + shownPast.length + shownCompleted.length;
  const totalDdayCount = ddayItems.all.length;

  const renderDdayRow = (item: DdayDrawerEntry, state: DrawerRowState) => {
    /* A129/A134/A135: 글자·색 톤은 캘린더 디데이 배지와 같은 규칙 — 당일은 `D-day`, 완료는 고정 `완료`. */
    const badge = state === "completed" ? DRAWER_DONE_BADGE.text : ddayLabel(item.daysLeft, item.kind, { compact: true });
    const tone = state === "completed" ? DRAWER_DONE_BADGE.tone : ddayTone(item.daysLeft);
    const isPast = state === "past";
    const isDone = state === "completed";
    const canToggle = (item.kind === "task" && onToggleTask) || (item.kind === "event" && onToggleEventDone);
    return (
      <li
        key={`${item.kind}-${item.id}`}
        data-dday-drawer-item={`${item.kind}-${item.id}`}
        data-dday-state={state}
        data-dday-done={isDone ? "true" : undefined}
        className="flex items-center gap-1.5 py-1.5"
      >
        <span
          data-dday-tone={tone}
          data-dday-text={badge}
          className={cn(
            "min-w-[2.85rem] flex-none whitespace-nowrap rounded-full px-1.5 py-[1px] text-center text-[calc(10.5px*var(--fs))] font-semibold tabular-nums",
            /* A134: 지난 디데이는 중립 회색 저대비로 — 다가오는 것보다 분명히 흐리게. */
            isPast ? "bg-ink-900/[0.05] text-ink-400" : isDone ? DDAY_BADGE_CLASS.done : DDAY_BADGE_CLASS[tone],
          )}
        >
          {badge}
        </span>
        {canToggle ? (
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
            aria-label={isDone ? "완료 해제" : "완료"}
            aria-pressed={isDone}
            className={cn(
              "flex h-[15px] w-[15px] flex-none items-center justify-center rounded-[4px] border transition hover:border-ink-600",
              isDone
                ? "border-ink-900 bg-ink-900 text-white"
                : isPast
                  ? "border-ink-300 opacity-60"
                  : "border-ink-300",
            )}
          >
            {isDone ? <CheckIcon size={9} /> : null}
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => (item.kind === "task" ? onOpenTask(item.id) : onOpenEvent(item.id))}
          className={cn(
            "min-w-0 flex-1 truncate text-left text-[calc(13.5px*var(--fs))] hover:underline",
            isPast ? "text-ink-400" : isDone ? "text-ink-400 line-through" : "text-ink-700",
          )}
        >
          {item.title}
        </button>
        <span
          className={cn(
            "flex-none whitespace-nowrap text-[calc(11px*var(--fs))] tabular-nums",
            isPast || isDone ? "text-ink-300" : "text-ink-400",
          )}
        >
          {formatShort(item.date)} {weekdayKo(item.date)}
        </span>
      </li>
    );
  };

  const activeRoutines = useMemo(
    () => routines.filter((r) => r.kind === "루틴" && !r.history && !r.trash),
    [routines],
  );

  const hasBelowDivider = shownPast.length + shownCompleted.length > 0;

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
          <span data-dday-total-count="true" className="text-[calc(12px*var(--fs))] tabular-nums text-ink-400">{totalDdayCount}건</span>
        </div>
        {totalDdayCount === 0 ? (
          <p className="mt-2 text-[calc(13px*var(--fs))] text-ink-400">이번 달 마감이 없습니다.</p>
        ) : (
          <ul className="mt-2 divide-y divide-paper-200/70">
            {shownUpcoming.map((item) => renderDdayRow(item, item.done ? "completed" : "upcoming"))}
            {hasBelowDivider ? (
              <li
                aria-hidden="true"
                data-dday-past-divider="true"
                className="flex items-center gap-2 py-1.5"
              >
                <span className="h-px flex-1 bg-paper-300/70" />
                <span className="flex-none text-[calc(11.5px*var(--fs))] font-medium text-ink-400">
                  지난 디데이 · {ddayItems.past.length}
                  {ddayItems.completed.length > 0 ? ` · 완료 ${ddayItems.completed.length}` : ""}
                </span>
                <span className="h-px flex-1 bg-paper-300/70" />
              </li>
            ) : null}
            {shownPast.map((item) => renderDdayRow(item, "past"))}
            {shownCompleted.map((item) => renderDdayRow(item, "completed"))}
          </ul>
        )}
        {totalDdayCount > shownCount ? (
          <p className="mt-1.5 text-[calc(11.5px*var(--fs))] text-ink-400">
            외{" "}
            {onViewAllDday ? (
              <button
                type="button"
                onClick={onViewAllDday}
                className="font-medium text-ink-600 underline-offset-2 hover:underline"
              >
                {totalDdayCount - shownCount}건 더 보기
              </button>
            ) : (
              <span>{totalDdayCount - shownCount}건</span>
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
                      <span className="flex-none text-[calc(11.5px*var(--fs))] tabular-nums text-ink-500">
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
