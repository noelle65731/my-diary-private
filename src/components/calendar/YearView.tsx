"use client";

import { useMemo } from "react";
import type { CalendarEvent, ProjectTask } from "@/lib/types";
import { monthMatrix, todayISO, WEEKDAYS_KO, WEEKDAYS_MON } from "@/lib/date";
import { holidayName } from "@/lib/holidays";
import { cn } from "@/lib/utils";
import { useTodayISO } from "@/lib/use-today";

interface YearViewProps {
  year: number;
  events: CalendarEvent[];
  tasks: ProjectTask[];
  hiddenIncluded: boolean;
  /** A63(B6): 연간 보기도 설정의 주 시작(일요일/월요일)을 따릅니다. */
  weekStartsOn?: 0 | 1;
  onPickDay: (day: string) => void;
  /** A21: 월 이름을 누르면 그 달의 월간 보기로 갑니다. */
  onPickMonth?: (monthKey: string) => void;
  /** A122: `오늘` 버튼으로 중앙 스크롤된 직후 오늘 날짜에 0.8초 반짝임 */
  todayPulse?: boolean;
}

const MONTH_NAMES = ["1월", "2월", "3월", "4월", "5월", "6월", "7월", "8월", "9월", "10월", "11월", "12월"];

export function YearView({ year, events, tasks, hiddenIncluded, weekStartsOn = 1, onPickDay, onPickMonth, todayPulse = false }: YearViewProps) {
  const today = useTodayISO();

  const counts = useMemo(() => {
    const map = new Map<string, number>();
    for (const event of events) {
      if (event.kind !== "일정" || event.trash || (event.hidden && !hiddenIncluded)) continue;
      if (!event.date) continue;
      const end = event.endDate && event.endDate > event.date ? event.endDate : event.date;
      for (let day = event.date; day <= end; day = next(day)) {
        map.set(day, (map.get(day) ?? 0) + 1);
        if (map.size > 8000) break;
      }
    }
    for (const task of tasks) {
      if (task.trash || (task.hidden && !hiddenIncluded)) continue;
      /* A63(B6): 마감일만 있는 할 일도 점이 찍히고, 기간이면 걸친 날 모두에 찍힙니다. */
      const start = task.date ?? task.due;
      if (!start) continue;
      const end = task.date && task.due && task.due > task.date ? task.due : start;
      for (let day = start; day <= end; day = next(day)) {
        map.set(day, (map.get(day) ?? 0) + 1);
        if (map.size > 8000) break;
      }
    }
    return map;
  }, [events, tasks, hiddenIncluded]);

  /* A12: all twelve months sit on one screen — four columns on a laptop, no page scroll.
     The days of one month sit close together as a single block, and the months
     themselves are held apart, so 3월 and 7월 (or 8월 and 12월) read as separate months. */
  return (
    <div className="year-grid grid grid-cols-2 gap-x-4 gap-y-7 sm:grid-cols-3 sm:gap-x-6 sm:gap-y-8 lg:gap-x-8 lg:gap-y-9 xl:grid-cols-4 xl:gap-x-10 xl:gap-y-10">
      {Array.from({ length: 12 }, (_, month0) => (
        <MonthMini
          key={month0}
          year={year}
          month0={month0}
          today={today}
          counts={counts}
          weekStartsOn={weekStartsOn}
          todayPulse={todayPulse}
          onPickDay={onPickDay}
          onPickMonth={onPickMonth}
        />
      ))}
    </div>
  );
}

function MonthMini({
  year,
  month0,
  today,
  counts,
  weekStartsOn,
  todayPulse = false,
  onPickDay,
  onPickMonth,
}: {
  year: number;
  month0: number;
  today: string;
  counts: Map<string, number>;
  weekStartsOn: 0 | 1;
  todayPulse?: boolean;
  onPickDay: (day: string) => void;
  onPickMonth?: (monthKey: string) => void;
}) {
  const matrix = monthMatrix(year, month0, weekStartsOn);
  const weekdayLabels = weekStartsOn === 1 ? WEEKDAYS_MON : WEEKDAYS_KO;
  const monthKey = `${year}-${String(month0 + 1).padStart(2, "0")}`;

  return (
    <div className="group/month flex min-w-0 flex-col md:items-center">
      <button
        type="button"
        data-year-month={monthKey}
        onClick={() => onPickMonth?.(monthKey)}
        title={`${MONTH_NAMES[month0]} 월간 보기`}
        aria-label={`${MONTH_NAMES[month0]} 월간 보기`}
        className="-mx-1 mb-0.5 flex w-[calc(100%+0.5rem)] items-baseline gap-1 rounded px-1 text-left text-[length:var(--yr-month)] font-semibold leading-none text-ink-900 transition hover:bg-paper-200/70 md:w-[calc(var(--yr-cluster)+0.5rem)]"
      >
        {MONTH_NAMES[month0]}
        <span aria-hidden className="text-[calc(11px*var(--fs))] font-normal text-ink-300 opacity-0 transition group-hover/month:opacity-100">
          월간 ›
        </span>
      </button>
      {/* --yr-cluster keeps the seven day columns a hair apart instead of spreading
          them across the whole month width */}
      <div className="grid w-full grid-cols-7 gap-y-[2px] text-center md:w-[var(--yr-cluster)]">
        {weekdayLabels.map((label, index) => (
          <span
            key={label}
            className={cn(
              "pb-0.5 text-[length:var(--yr-weekday)] font-medium leading-none",
              label === "일" ? "text-red-600" : label === "토" ? "text-blue-700" : "text-ink-600",
            )}
          >
            {label}
          </span>
        ))}
        {matrix.flat().map((day) => {
          const inMonth = day.startsWith(monthKey);
          const count = counts.get(day) ?? 0;
          const holiday = holidayName(day);
          const isToday = day === today;
          const dow = new Date(`${day}T12:00:00`).getDay();
          if (!inMonth) return <span key={day} className="h-[var(--yr-cell)]" />;
          return (
            <button
              key={day}
              type="button"
              data-today-anchor={isToday ? day : undefined}
              onClick={() => onPickDay(day)}
              className={cn(
                "relative mx-auto flex h-[var(--yr-cell)] w-[var(--yr-cell)] items-center justify-center rounded-full text-[length:var(--yr-day)] font-medium leading-none tabular-nums transition hover:bg-paper-200",
                isToday && "bg-ink-900 font-semibold text-white hover:bg-ink-800",
                isToday && todayPulse && "today-pulse",
                !isToday && (holiday || dow === 0) && "text-red-600",
                !isToday && dow === 6 && "text-blue-700",
                !isToday && !holiday && dow !== 0 && dow !== 6 && "text-ink-800",
              )}
              title={holiday ? `${day} ${holiday}` : day}
            >
              {Number(day.slice(8, 10))}
              {count > 0 && !isToday ? <span className="absolute bottom-[2px] h-[3px] w-[3px] rounded-full bg-sky-500" /> : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function next(day: string): string {
  const date = new Date(`${day}T12:00:00`);
  date.setDate(date.getDate() + 1);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}
