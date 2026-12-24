"use client";

import { useMemo, useState } from "react";
import type { ProjectTask } from "@/lib/types";
import {
  addDaysISO,
  addMonthsISO,
  diffDays,
  formatMonthKo,
  formatShort,
  monthMatrix,
  startOfWeekISO,
  todayISO,
  weekDays,
  weekdayKo,
} from "@/lib/date";
import { taskDdayTarget } from "@/lib/dday";
import { useSettings } from "@/state/settings";
import { useProjectColors } from "@/state/project-colors";
import { cn } from "@/lib/utils";
import { CheckIcon, ChevronLeftIcon, ChevronRightIcon, PlayTriIcon } from "@/components/icons";

/**
 * A113 (B안 확장): 프로젝트 서랍 안쪽에서 펼쳐지는 주간/월간 캘린더.
 * - 완료된 할 일은 `doneAt`(완료일) 하루에만 표시해 미래 칸 중복 취소선을 막습니다.
 * - 미완료 할 일은 `예정일 ~ 마감일` 기간(또는 단일 날짜)으로 표시합니다.
 */
export function ProjectCalendarPanel({
  project,
  tasks,
  mode,
  onModeChange,
  onBackToList,
  onOpenTask,
  onToggleTask,
}: {
  project: ProjectTask | null;
  tasks: ProjectTask[];
  mode: "week" | "month";
  onModeChange: (next: "week" | "month") => void;
  onBackToList?: () => void;
  onOpenTask: (id: string) => void;
  onToggleTask: (task: ProjectTask) => void;
}) {
  const { settings } = useSettings();
  const { pastelOf } = useProjectColors();
  const today = todayISO();
  const weekStartsOn = settings.weekStartsOn;
  const [cursor, setCursor] = useState(today);

  const projLine = project ? pastelOf(project.id).line : "#2563eb";
  const weekStart = startOfWeekISO(cursor, weekStartsOn);
  const days = useMemo(() => weekDays(weekStart, weekStartsOn), [weekStart, weekStartsOn]);
  const monthRows = useMemo(
    () => monthMatrix(Number(cursor.slice(0, 4)), Number(cursor.slice(5, 7)) - 1, weekStartsOn),
    [cursor, weekStartsOn],
  );
  const monthPrefix = cursor.slice(0, 7);

  const activeTasks = useMemo(
    () => tasks.filter((t) => !t.trash && t.status !== "취소"),
    [tasks],
  );
  const undatedTasks = useMemo(
    () => activeTasks.filter((t) => !t.date && !t.due && !(t.status === "완료" && t.doneAt)),
    [activeTasks],
  );

  const tasksOnDay = (day: string) =>
    activeTasks.filter((t) => {
      const start = (t.date || "").slice(0, 10);
      const due = (t.due || "").slice(0, 10);
      /* A114: 완료 항목은 예정일(date)이 있으면 예정일에 표시(맛찌네 12/10 유지),
         예정일이 없고 완료일(doneAt)만 있을 때 완료일에 표시(본아이에프 12/24). */
      if (t.status === "완료") {
        if (start) return start === day;
        if (t.doneAt) return t.doneAt.slice(0, 10) === day;
        return due === day;
      }
      const first = start || due;
      const last = due || start;
      if (!first) return false;
      return day >= first && day <= (last >= first ? last : first);
    });

  const shift = (dir: -1 | 1) => {
    setCursor((cur) => (mode === "week" ? addDaysISO(cur, dir * 7) : addMonthsISO(cur, dir)));
  };

  const weekdayHeaders =
    weekStartsOn === 0 ? ["일", "월", "화", "수", "목", "금", "토"] : ["월", "화", "수", "목", "금", "토", "일"];

  const renderTaskChip = (task: ProjectTask) => {
    const done = task.status === "완료";
    const inProg = task.status === "진행 중";
    const ddayTarget = !done ? taskDdayTarget(task) : "";
    const ddayDelta = ddayTarget ? diffDays(ddayTarget, today) : null;
    const ddayBadge =
      ddayDelta === null ? null : ddayDelta === 0 ? "오늘" : ddayDelta > 0 ? `D-${ddayDelta}` : `D+${Math.abs(ddayDelta)}`;
    return (
      <div
        key={task.id}
        className="flex items-start gap-1 rounded-md px-1 py-0.5 text-left transition hover:bg-paper-200/70"
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleTask(task);
          }}
          aria-label={done ? "시작 전으로" : inProg ? "완료" : "진행 중"}
          className={cn(
            "mt-[2px] flex h-[13px] w-[13px] flex-none items-center justify-center rounded-[3px] border transition",
            done
              ? "border-transparent text-white"
              : inProg
                ? "border-sky-500 bg-sky-50 text-sky-600"
                : "bg-white hover:opacity-80",
          )}
          style={
            !inProg
              ? done
                ? { backgroundColor: projLine, borderColor: projLine }
                : { borderColor: projLine }
              : undefined
          }
        >
          {done ? <CheckIcon size={8} /> : inProg ? <PlayTriIcon size={7} /> : null}
        </button>
        <button
          type="button"
          onClick={() => onOpenTask(task.id)}
          title={task.title}
          className={cn(
            "min-w-0 flex-1 truncate text-left text-[calc(13.5px*var(--fs))] leading-snug text-ink-900 hover:underline",
            done && "text-ink-400 line-through",
          )}
        >
          {task.title}
        </button>
        {ddayBadge ? (
          <span
            className={cn(
              "flex-none rounded px-1 text-[10px] font-semibold tabular-nums",
              ddayDelta !== null && ddayDelta <= 1 ? "bg-rose-100 text-rose-700" : "bg-paper-200 text-ink-600",
            )}
          >
            {ddayBadge}
          </span>
        ) : null}
      </div>
    );
  };

  return (
    <div data-project-drawer-calendar="true" className="flex h-full min-h-[24rem] flex-col">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <div className="seg-track inline-flex">
            <button
              type="button"
              onClick={() => onModeChange("week")}
              className={cn("seg-item text-[12px]", mode === "week" && "seg-item-active")}
            >
              주간
            </button>
            <button
              type="button"
              onClick={() => onModeChange("month")}
              className={cn("seg-item text-[12px]", mode === "month" && "seg-item-active")}
            >
              월간
            </button>
          </div>
          {onBackToList ? (
            <button
              type="button"
              onClick={onBackToList}
              className="rounded-full border border-paper-300 bg-white px-2.5 py-1 text-[12px] font-medium text-ink-700 hover:bg-paper-100"
            >
              목록으로
            </button>
          ) : null}
        </div>
        <div className="flex items-center gap-1">
          <button type="button" onClick={() => shift(-1)} className="icon-btn h-7 w-7" aria-label="이전">
            <ChevronLeftIcon size={15} />
          </button>
          <button
            type="button"
            onClick={() => setCursor(today)}
            className="rounded-full border border-paper-300 px-2.5 py-0.5 text-[12px] font-medium text-ink-700 hover:bg-paper-100"
          >
            {mode === "week" ? `${formatShort(days[0]!)} ~ ${formatShort(days[6]!)}` : formatMonthKo(cursor)}
          </button>
          <button type="button" onClick={() => shift(1)} className="icon-btn h-7 w-7" aria-label="다음">
            <ChevronRightIcon size={15} />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {mode === "week" ? (
          <div className="grid min-h-[22rem] grid-cols-8 divide-x divide-paper-200 rounded-xl border border-paper-300">
            {days.map((day) => {
              const isToday = day === today;
              const dow = new Date(`${day}T12:00:00`).getDay();
              const list = tasksOnDay(day);
              return (
                <div
                  key={day}
                  className={cn(
                    "flex min-w-0 flex-col p-1.5",
                    isToday && "bg-amber-50/70 ring-2 ring-inset ring-ink-900/20",
                  )}
                >
                  <div className="mb-1.5 flex items-center justify-between border-b border-paper-200/70 pb-1">
                    <span
                      className={cn(
                        "text-[11.5px] font-semibold tabular-nums",
                        isToday
                          ? "rounded-full bg-ink-900 px-1.5 py-0.5 text-white"
                          : dow === 0
                            ? "text-rose-500"
                            : dow === 6
                              ? "text-blue-500"
                              : "text-ink-700",
                      )}
                    >
                      {weekdayKo(day)} {Number(day.slice(8, 10))}
                    </span>
                    {isToday ? <span className="text-[10px] font-semibold text-ink-600">오늘</span> : null}
                  </div>
                  <div className="space-y-1">{list.map(renderTaskChip)}</div>
                </div>
              );
            })}
            <div className="flex min-w-0 flex-col bg-paper-50/60 p-1.5">
              <div className="mb-1.5 border-b border-paper-200/70 pb-1 text-[11.5px] font-semibold text-ink-500">
                날짜 없음
              </div>
              <div className="space-y-1">{undatedTasks.map(renderTaskChip)}</div>
            </div>
          </div>
        ) : (
          <div className="flex min-h-[24rem] flex-col rounded-xl border border-paper-300">
            <div className="grid grid-cols-7 border-b border-paper-200 text-center">
              {weekdayHeaders.map((lbl) => (
                <div
                  key={lbl}
                  className={cn(
                    "py-1.5 text-[12px] font-semibold",
                    lbl === "일" ? "text-rose-500" : lbl === "토" ? "text-blue-500" : "text-ink-500",
                  )}
                >
                  {lbl}
                </div>
              ))}
            </div>
            <div className="grid flex-1 grid-rows-6 divide-y divide-paper-200">
              {monthRows.map((row, rIdx) => (
                <div key={rIdx} className="grid grid-cols-7 divide-x divide-paper-200">
                  {row.map((day) => {
                    const inMonth = day.slice(0, 7) === monthPrefix;
                    const isToday = day === today;
                    const dow = new Date(`${day}T12:00:00`).getDay();
                    const list = tasksOnDay(day);
                    return (
                      <div
                        key={day}
                        className={cn(
                          "flex min-w-0 flex-col p-1",
                          !inMonth && "bg-paper-100/50",
                          isToday && "bg-amber-50/75 ring-2 ring-inset ring-ink-900/25",
                        )}
                      >
                        <span
                          className={cn(
                            "mb-0.5 self-start text-[11.5px] font-medium tabular-nums",
                            isToday
                              ? "rounded-full bg-ink-900 px-1.5 text-white"
                              : !inMonth
                                ? "text-ink-300"
                                : dow === 0
                                  ? "text-rose-500"
                                  : dow === 6
                                    ? "text-blue-500"
                                    : "text-ink-700",
                          )}
                        >
                          {Number(day.slice(8, 10))}
                        </span>
                        <div className="space-y-0.5 overflow-hidden">{list.slice(0, 3).map(renderTaskChip)}</div>
                        {list.length > 3 ? (
                          <span className="mt-0.5 pl-1 text-[10px] text-ink-500">+{list.length - 3}</span>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
