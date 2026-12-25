"use client";

import { useMemo, useRef, useState } from "react";
import type { Routine } from "@/lib/types";
import { daysInMonth, formatMonthKo, isSameISO, todayISO, weekdayKo } from "@/lib/date";
import { cn } from "@/lib/utils";
import { routineTone } from "@/components/common/tone";
import { routineCountForDay } from "@/components/calendar/calendar-utils";
import { RoutineMemoModal, createLongPressTracker } from "@/components/calendar/RoutineMemoModal";
import { PencilIcon } from "@/components/icons";

interface HabitViewProps {
  cursor: string;
  routines: Routine[];
  hiddenIncluded: boolean;
  onRoutineCount: (routine: Routine, date: string, count: number) => void;
  /** A105: 주간·3일 보드와 같은 루틴 한 줄 메모 — 그날 `날짜별 체크` 레코드 기타에 저장합니다. */
  onRoutineMemo?: (routine: Routine, date: string, memo: string) => void;
  onOpenRoutine: (id: string) => void;
  onCreateRoutine: () => void;
}

export function HabitView({ cursor, routines, hiddenIncluded, onRoutineCount, onRoutineMemo, onOpenRoutine, onCreateRoutine }: HabitViewProps) {
  const today = todayISO();
  /** A105: 그날 메모 편집 창 — 주간·3일 보드와 같은 창을 그대로 씁니다. */
  const [memoEdit, setMemoEdit] = useState<{ routine: Routine; day: string; draft: string } | null>(null);
  const lpRef = useRef<ReturnType<typeof createLongPressTracker> | null>(null);
  if (lpRef.current === null) lpRef.current = createLongPressTracker();
  const longPress = lpRef.current;
  const year = Number(cursor.slice(0, 4));
  const month0 = Number(cursor.slice(5, 7)) - 1;
  const monthKey = cursor.slice(0, 7);
  const total = daysInMonth(year, month0);
  const days = useMemo(
    () => Array.from({ length: total }, (_, i) => `${monthKey}-${String(i + 1).padStart(2, "0")}`),
    [monthKey, total],
  );
  const visibleRoutines = routines.filter((routine) => routine.kind === "루틴" && !routine.trash && (hiddenIncluded || !routine.hidden));

  const todayProgress = visibleRoutines.reduce(
    (acc, routine) => {
      const target = routine.targetCount ?? 1;
      const count = routineCountForDay(routines, routine, today);
      return { done: acc.done + Math.min(count, target), target: acc.target + target };
    },
    { done: 0, target: 0 },
  );

  const percent = todayProgress.target > 0 ? Math.round((todayProgress.done / todayProgress.target) * 100) : 0;

  let monthDone = 0;
  let monthScheduled = 0;
  for (const routine of visibleRoutines) {
    const target = routine.targetCount ?? 1;
    for (const day of days) {
      if (day > today) continue;
      if (routine.repeatDays.length > 0 && !routine.repeatDays.includes(weekdayKo(day))) continue;
      monthScheduled += 1;
      if (routineCountForDay(routines, routine, day) >= target) monthDone += 1;
    }
  }
  const monthPercent = monthScheduled > 0 ? Math.round((monthDone / monthScheduled) * 100) : 0;

  return (
    <div>
      <div className="grid grid-cols-3 divide-x divide-paper-300 border-b border-paper-300 pb-3">
        <div className="pr-4">
          <p className="text-[calc(14px*var(--fs))] text-ink-400">이번 달</p>
          <p className="mt-1 whitespace-nowrap text-[calc(16px*var(--fs))] font-semibold text-ink-900">{formatMonthKo(cursor)}</p>
          <p className="text-[calc(14px*var(--fs))] text-ink-400">루틴 {visibleRoutines.length}개</p>
        </div>
        <div className="px-4">
          <p className="text-[calc(14px*var(--fs))] text-ink-400">오늘 달성</p>
          <p className="mt-1 text-[calc(16px*var(--fs))] font-semibold text-ink-900">
            {todayProgress.done}
            <span className="text-[calc(14.5px*var(--fs))] font-normal text-ink-400">/{todayProgress.target}</span>
          </p>
          <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-paper-200">
            <div className="h-full rounded-full bg-sage-400 transition-all" style={{ width: `${percent}%` }} />
          </div>
        </div>
        <div className="flex items-center justify-between gap-2 pl-4">
          <div>
            <p className="text-[calc(14px*var(--fs))] text-ink-400">이번 달 달성</p>
            <p className="mt-0.5 text-[calc(16px*var(--fs))] font-semibold text-ink-900">
              {monthScheduled > 0 ? `${monthPercent}%` : "-"}
              <span className="ml-1 text-[calc(13.5px*var(--fs))] font-normal text-ink-400">
                {monthDone}/{monthScheduled}
              </span>
            </p>
          </div>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-2">
        <h3 className="flex-none whitespace-nowrap break-keep text-[calc(15px*var(--fs))] font-semibold text-ink-900">월간 체크</h3>
        <span className="min-w-0 text-right text-[calc(12px*var(--fs))] text-ink-400">
          <span className="whitespace-nowrap break-keep">칸을 누르면 +1</span> · <span className="whitespace-nowrap break-keep">목표에 닿으면 0</span>
        </span>
      </div>

      {visibleRoutines.length === 0 ? (
        <div className="mt-3 rounded-2xl border border-dashed border-paper-300 px-4 py-10 text-center">
          <p className="text-[calc(15px*var(--fs))] text-ink-500">아직 루틴이 없습니다.</p>
          <button type="button" onClick={onCreateRoutine} className="btn-outline btn-xs mt-2">
            첫 루틴 만들기
          </button>
        </div>
      ) : (
        <div className="mt-2 overflow-x-auto">
        <table className="w-full border-collapse text-[calc(14px*var(--fs))]">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 min-w-[7rem] border-b border-paper-300 bg-white px-2 py-1.5 text-left font-medium text-ink-500">
                루틴
              </th>
              {days.map((day) => (
                <th
                  key={day}
                  className={cn(
                    "min-w-[1.5rem] border-b border-paper-300 py-1 text-center font-normal",
                    isSameISO(day, today) ? "bg-paper-200 text-ink-900" : "text-ink-400",
                  )}
                >
                  <span className="block text-[calc(13px*var(--fs))] tabular-nums">{Number(day.slice(8, 10))}</span>
                  <span
                    className={cn(
                      "block text-[calc(11px*var(--fs))]",
                      new Date(`${day}T12:00:00`).getDay() === 6 ? "text-blue-500" : new Date(`${day}T12:00:00`).getDay() === 0 ? "text-red-400" : "opacity-70",
                    )}
                  >
                    {weekdayKo(day)}
                  </span>
                </th>
              ))}
              <th className="min-w-[3rem] border-b border-paper-300 px-1 py-1 text-center font-normal text-ink-400">달성</th>
            </tr>
          </thead>
          <tbody>
            {visibleRoutines.map((routine, index) => {
              const target = routine.targetCount ?? 1;
              const tone = routineTone(index);
              let doneDays = 0;
              let scheduled = 0;
              for (const day of days) {
                if (routine.repeatDays.length > 0 && !routine.repeatDays.includes(weekdayKo(day))) continue;
                if (day > today) continue;
                scheduled += 1;
                if (routineCountForDay(routines, routine, day) >= target) doneDays += 1;
              }
              const rate = scheduled > 0 ? Math.round((doneDays / scheduled) * 100) : 0;
              return (
                <tr key={routine.id}>
                  <td className="sticky left-0 z-10 border-b border-paper-300/60 bg-white px-2 py-1">
                    <button type="button" onClick={() => onOpenRoutine(routine.id)} className="max-w-[9rem] truncate text-left">
                      <span className="flex items-center gap-1.5">
                        <span className={cn("h-[5px] w-[5px] flex-none rounded-full", tone.dot)} />
                        <span className="truncate text-[calc(14.5px*var(--fs))] text-ink-800">{routine.title}</span>
                      </span>
                      <span className="block pl-3 text-[calc(12px*var(--fs))] text-ink-400">
                        {routine.category} · 목표 {target}
                        {routine.unit ? ` ${routine.unit}` : ""}
                      </span>
                    </button>
                  </td>
                  {days.map((day) => {
                    const count = routineCountForDay(routines, routine, day);
                    const done = count >= target;
                    const scheduledDay = routine.repeatDays.length === 0 || routine.repeatDays.includes(weekdayKo(day));
                    const checkRecord = routines.find(
                      (item) => item.kind === "날짜별 체크" && item.date === day && item.routineIds.includes(routine.id),
                    );
                    const memoText = (checkRecord?.memo ?? "").split(/\r?\n/)[0]?.trim() ?? "";
                    const openMemo = () => setMemoEdit({ routine, day, draft: checkRecord?.memo ?? "" });
                    return (
                      <td
                        key={day}
                        className={cn("group/cell relative border-b border-paper-300/50 p-0.5 text-center", isSameISO(day, today) && "bg-paper-200/50")}
                      >
                        <button
                          type="button"
                          disabled={!scheduledDay}
                          onPointerDown={(event) => {
                            if (scheduledDay) longPress.start(event, openMemo);
                          }}
                          onPointerUp={longPress.cancel}
                          onPointerLeave={longPress.cancel}
                          onPointerCancel={longPress.cancel}
                          onClick={() => {
                            if (longPress.consume()) return;
                            onRoutineCount(routine, day, done ? 0 : count + 1);
                          }}
                          onDoubleClick={(event) => {
                            if (!scheduledDay) return;
                            event.stopPropagation();
                            openMemo();
                          }}
                          className={cn(
                            "mx-auto flex h-[18px] w-[18px] items-center justify-center rounded-[5px] text-[calc(11px*var(--fs))] transition",
                            !scheduledDay
                              ? "cursor-default bg-transparent text-transparent"
                              : done
                                ? cn(tone.solid, "font-semibold", tone.solidText)
                                : count > 0
                                  ? cn(tone.soft, tone.text)
                                  : "border border-paper-300 bg-white text-ink-500 hover:border-ink-400 hover:bg-paper-200",
                          )}
                          title={`${routine.title} · ${day} · ${count}/${target}${memoText ? ` · 메모: ${memoText}` : ""}`}
                        >
                          {scheduledDay ? count || "" : ""}
                        </button>
                        {scheduledDay && memoText ? (
                          <button
                            type="button"
                            data-habit-memo-dot={day}
                            onClick={(event) => {
                              event.stopPropagation();
                              openMemo();
                            }}
                            title={`메모: ${memoText} · 눌러서 수정`}
                            aria-label={`${routine.title} ${day} 메모: ${memoText} · 눌러서 수정`}
                            className="absolute right-[1px] top-[1px] flex h-[13px] w-[13px] items-center justify-center rounded-full transition hover:bg-paper-200"
                          >
                            <span className="h-[4px] w-[4px] rounded-full bg-accent-500" aria-hidden="true" />
                          </button>
                        ) : null}
                        {scheduledDay && onRoutineMemo ? (
                          <button
                            type="button"
                            data-habit-memo-edit={day}
                            onClick={(event) => {
                              event.stopPropagation();
                              openMemo();
                            }}
                            title={memoText ? "메모 수정" : "한 줄 메모"}
                            aria-label={`${routine.title} ${day} 메모 ${memoText ? "수정" : "추가"}`}
                            className="absolute right-[1px] top-[1px] flex h-[13px] w-[13px] items-center justify-center rounded text-ink-400 opacity-0 transition hover:bg-paper-200 hover:text-ink-700 focus-visible:opacity-100 group-hover/cell:opacity-100 [@media(hover:none)]:hidden [@media(hover:none)]:group-hover/cell:hidden"
                          >
                            <PencilIcon size={8} />
                          </button>
                        ) : null}
                      </td>
                    );
                  })}
                  <td className="border-b border-paper-300/50 px-1 text-center text-[calc(13px*var(--fs))] tabular-nums text-ink-500">{rate}%</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      )}
      {memoEdit ? (
        <RoutineMemoModal
          routine={memoEdit.routine}
          day={memoEdit.day}
          initial={memoEdit.draft}
          onSave={(memo) => onRoutineMemo?.(memoEdit.routine, memoEdit.day, memo)}
          onClose={() => setMemoEdit(null)}
        />
      ) : null}
    </div>
  );
}
