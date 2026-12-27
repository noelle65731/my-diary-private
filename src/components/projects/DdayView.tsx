"use client";

import { useMemo, useState } from "react";
import type { CalendarEvent, ProjectTask } from "@/lib/types";
import { diffDays, formatClock, formatShort, todayISO, weekdayKo } from "@/lib/date";
import { DDAY_BADGE_CLASS, ddayLabel, ddayTone, eventDdayTarget, taskDdayTarget } from "@/lib/dday";
import { useProjectColors } from "@/state/project-colors";
import { cn } from "@/lib/utils";
import { CheckIcon, PlayTriIcon } from "@/components/icons";
import { useTodayISO } from "@/lib/use-today";

interface DdayEntry {
  kind: "task" | "project" | "event";
  id: string;
  title: string;
  target: string;
  daysLeft: number;
  status?: ProjectTask["status"];
  ownerTitle: string;
  ownerLine: string;
  taskRef?: ProjectTask;
}

/** A136(D): `지난 날` 컬럼 기본 접힘 기준 — 프로젝트 카드 기본 노출 7개와 같습니다. */
const DDAY_PAST_PREVIEW = 7;

/**
 * RowDay-style 4-column D-day board:
 *   지난 날 (< 0) | 7일 안 (0..7) | 30일 안 (8..30) | 나중에 (> 30)
 * A104: 마감일(due)이 정해진 할 일/프로젝트만 표시합니다.
 * A105: 일정은 기간(endDate)이 있다고 무조건 D-day로 올리지 않고, 편집에서 `D-day로 표시`를
 *      직접 켠 일정(기타 메모의 숨김 메타 `dday:1`)만 표시합니다.
 */
export function DdayView({
  items,
  projects,
  events = [],
  onOpenTask,
  onOpenProject,
  onOpenEvent,
  onToggle,
}: {
  items: ProjectTask[];
  projects: ProjectTask[];
  events?: CalendarEvent[];
  onOpenTask: (id: string) => void;
  onOpenProject: (id: string) => void;
  onOpenEvent?: (id: string) => void;
  onToggle: (task: ProjectTask) => void;
}) {
  const today = useTodayISO();
  const { pastelOf } = useProjectColors();
  const projectById = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  /** A136(D): `지난 날` 컬럼은 7개까지 펼쳐 두고 나머지는 `더 보기` — 프로젝트 카드 기본 노출(7)과 맞춤. */
  const pastExpandedLimit = DDAY_PAST_PREVIEW;
  const [pastExpanded, setPastExpanded] = useState(false);

  const columns = useMemo(() => {
    const entries: DdayEntry[] = [];

    for (const item of items) {
      if (item.trash || item.history) continue;
      if (item.status === "완료" || item.status === "취소") continue;
      /* A112(2안): 할 일·프로젝트도 `D-day로 표시`(dday:1)를 직접 켠 항목만 D-day에 표시합니다. */
      const due = taskDdayTarget(item);
      if (!due) continue;
      const owner = item.kind === "할 일" && item.projectIds[0] ? projectById.get(item.projectIds[0]) : undefined;
      const pastel = owner ? pastelOf(owner.id) : null;
      entries.push({
        kind: item.kind === "프로젝트" ? "project" : "task",
        id: item.id,
        title: item.title,
        target: due,
        daysLeft: diffDays(due, today),
        status: item.status,
        ownerTitle: owner ? owner.title : item.kind === "프로젝트" ? "프로젝트" : "index",
        ownerLine: pastel ? pastel.line : "rgb(var(--c-ink-300))",
        taskRef: item,
      });
    }

    for (const event of events) {
      if (event.trash || event.done || event.canceled) continue;
      if (event.kind !== "일정") continue;
      /* A105: 명시적으로 D-day로 표시한 일정만 (기간 일정이면 마지막 날 기준). */
      const target = eventDdayTarget(event);
      if (!target) continue;
      entries.push({
        kind: "event",
        id: event.id,
        title: event.title,
        target,
        daysLeft: diffDays(target, today),
        ownerTitle: `일정 · ${event.category}`,
        ownerLine: "rgb(var(--c-ink-500))",
      });
    }

    entries.sort((a, b) => a.daysLeft - b.daysLeft || a.title.localeCompare(b.title, "ko"));

    return [
      { key: "past", label: "지난 날", rows: entries.filter((e) => e.daysLeft < 0) },
      { key: "week", label: "7일 안", rows: entries.filter((e) => e.daysLeft >= 0 && e.daysLeft <= 7) },
      { key: "month", label: "30일 안", rows: entries.filter((e) => e.daysLeft >= 8 && e.daysLeft <= 30) },
      { key: "later", label: "나중에", rows: entries.filter((e) => e.daysLeft > 30) },
    ];
  }, [events, items, pastelOf, projectById, today]);

  /* A134: 캘린더 디데이 배지와 같은 규칙 — 당일은 `D-day`, 색 톤도 DDAY_BADGE_CLASS 하나로 통일. */
  const badgeOf = (daysLeft: number) => {
    const tone = ddayTone(daysLeft);
    return { text: ddayLabel(daysLeft, "task"), cls: DDAY_BADGE_CLASS[tone], tone };
  };

  return (
    <div
      className="mt-4 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4 lg:gap-5"
      data-dday-view="true"
    >
      {columns.map((col) => (
        <section key={col.key} data-dday-col={col.key} className="min-w-0">
          <header className="flex items-baseline gap-1.5 border-b-2 border-ink-900 pb-1.5">
            <h3 className="text-[calc(14.5px*var(--fs))] font-semibold text-ink-900">{col.label}</h3>
            {col.rows.length > 0 ? (
              <span className="text-[calc(13px*var(--fs))] tabular-nums text-ink-400">{col.rows.length}</span>
            ) : null}
          </header>

          {col.rows.length === 0 ? (
            <p className="py-3 text-[calc(13.5px*var(--fs))] text-ink-300">없음</p>
          ) : (
            <>
              <ul className="divide-y divide-paper-200">
                {(col.key === "past" && !pastExpanded ? col.rows.slice(0, pastExpandedLimit) : col.rows).map((entry) => {
                  const badge = badgeOf(entry.daysLeft);
                  const inProgress = entry.status === "진행 중";
                  const dateStamp = `${formatShort(entry.target)}(${weekdayKo(entry.target)})${
                    entry.kind === "task" && entry.taskRef?.dueTime ? ` ${formatClock(entry.taskRef.dueTime)}` : ""
                  }`;
                  return (
                    <li key={`${entry.kind}-${entry.id}`} className="flex items-center gap-2 py-2.5">
                      <span
                        data-dday-tone={badge.tone}
                        data-dday-text={badge.text}
                        className={cn(
                          "flex min-w-[3.4rem] flex-none items-center justify-center whitespace-nowrap rounded-full px-2 py-0.5 text-[calc(11.5px*var(--fs))] font-semibold tabular-nums",
                          badge.cls,
                        )}
                      >
                        {badge.text}
                      </span>

                      {entry.kind === "task" && entry.taskRef ? (
                        <button
                          type="button"
                          onClick={() => onToggle(entry.taskRef!)}
                          aria-label={inProgress ? "진행 중 · 눌러서 완료" : "완료"}
                          className={cn(
                            "flex h-[15px] w-[15px] flex-none items-center justify-center rounded-[4px] border transition",
                            inProgress ? "border-sky-500 bg-sky-50 text-sky-600" : "border-paper-400 hover:border-ink-600",
                          )}
                        >
                          {inProgress ? <PlayTriIcon size={8} /> : entry.status === "완료" ? <CheckIcon size={9} /> : null}
                        </button>
                      ) : null}

                      <button
                        type="button"
                        onClick={() => {
                          if (entry.kind === "project") onOpenProject(entry.id);
                          else if (entry.kind === "event") onOpenEvent?.(entry.id);
                          else onOpenTask(entry.id);
                        }}
                        className="min-w-0 flex-1 text-left"
                      >
                        <span className="block truncate text-[calc(14px*var(--fs))] font-medium text-ink-900 hover:underline">
                          {entry.title}
                        </span>
                        <span className="mt-0.5 flex items-center gap-1.5 truncate text-[calc(12px*var(--fs))] font-medium text-ink-600">
                          <span
                            className="h-2 w-2 flex-none rounded-full ring-1 ring-black/10"
                            style={{ backgroundColor: entry.ownerLine }}
                          />
                          <span className="truncate">{entry.ownerTitle}</span>
                        </span>
                      </button>

                      <span className="flex-none whitespace-nowrap text-[calc(12px*var(--fs))] tabular-nums text-ink-500">
                        {dateStamp}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {col.key === "past" && col.rows.length > pastExpandedLimit ? (
                <button
                  type="button"
                  onClick={() => setPastExpanded((cur) => !cur)}
                  className="mt-1 w-full rounded py-1 text-center text-[calc(12.5px*var(--fs))] text-ink-500 transition hover:bg-paper-100 hover:text-ink-800"
                >
                  {pastExpanded ? "접기" : `▸ ${col.rows.length - pastExpandedLimit}개 더 보기`}
                </button>
              ) : null}
            </>
          )}
        </section>
      ))}
    </div>
  );
}
