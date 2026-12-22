"use client";

import { useMemo, useState } from "react";
import type { ProjectTask } from "@/lib/types";
import { diffDays, formatShort, todayISO, weekdayKo } from "@/lib/date";
import { useProjectColors } from "@/state/project-colors";
import { cn } from "@/lib/utils";
import { CheckIcon, PlayTriIcon } from "@/components/icons";

interface DdayEntry {
  item: ProjectTask;
  target: string;
  daysLeft: number;
  isDue: boolean;
}

/**
 * RowDay-style 4-column D-day board:
 *   지난 날 (< 0) | 7일 안 (0..7) | 30일 안 (8..30) | 나중에 (> 30)
 */
export function DdayView({
  items,
  projects,
  onOpenTask,
  onOpenProject,
  onToggle,
}: {
  items: ProjectTask[];
  projects: ProjectTask[];
  onOpenTask: (id: string) => void;
  onOpenProject: (id: string) => void;
  onToggle: (task: ProjectTask) => void;
}) {
  const today = todayISO();
  const { pastelOf } = useProjectColors();
  const projectById = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const [pastExpanded, setPastExpanded] = useState(false);

  const columns = useMemo(() => {
    const entries: DdayEntry[] = items
      .filter((item) => {
        if (item.trash || item.history) return false;
        if (item.status === "완료" || item.status === "취소") return false;
        return Boolean((item.due || item.date || "").slice(0, 10));
      })
      .map((item) => {
        const isDue = Boolean((item.due || "").slice(0, 10));
        const target = (item.due || item.date || "").slice(0, 10);
        const daysLeft = diffDays(target, today);
        return { item, target, daysLeft, isDue };
      })
      .sort((a, b) => a.daysLeft - b.daysLeft || Number(b.isDue) - Number(a.isDue) || a.item.title.localeCompare(b.item.title, "ko"));

    return [
      { key: "past", label: "지난 날", rows: entries.filter((e) => e.daysLeft < 0) },
      { key: "week", label: "7일 안", rows: entries.filter((e) => e.daysLeft >= 0 && e.daysLeft <= 7) },
      { key: "month", label: "30일 안", rows: entries.filter((e) => e.daysLeft >= 8 && e.daysLeft <= 30) },
      { key: "later", label: "나중에", rows: entries.filter((e) => e.daysLeft > 30) },
    ];
  }, [items, today]);

  const badgeOf = (daysLeft: number, isDue: boolean) => {
    if (!isDue) {
      if (daysLeft < 0) return { text: `D+${Math.abs(daysLeft)}`, cls: "bg-paper-200 text-ink-500" };
      if (daysLeft === 0) return { text: "오늘 예정", cls: "bg-sky-100 text-sky-700" };
      return { text: `D-${daysLeft}`, cls: "bg-paper-100 text-ink-600" };
    }
    if (daysLeft < 0) return { text: `D+${Math.abs(daysLeft)}`, cls: "bg-rose-100 text-rose-700" };
    if (daysLeft === 0) return { text: "오늘 마감", cls: "bg-rose-100 text-rose-700" };
    if (daysLeft <= 3) return { text: `D-${daysLeft}`, cls: "bg-rose-50 text-rose-600" };
    return { text: `D-${daysLeft}`, cls: "bg-paper-200/80 text-ink-700" };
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
                {(col.key === "past" && !pastExpanded ? col.rows.slice(0, 5) : col.rows).map(({ item, target, daysLeft, isDue }) => {
                  const badge = badgeOf(daysLeft, isDue);
                  const owner = item.kind === "할 일" && item.projectIds[0] ? projectById.get(item.projectIds[0]) : undefined;
                  const pastel = owner ? pastelOf(owner.id) : null;
                  const inProgress = item.status === "진행 중";
                  const dateStamp = `${formatShort(target)}(${weekdayKo(target)})`;
                  return (
                    <li key={item.id} className="flex items-center gap-2 py-2.5">
                      <span
                        className={cn(
                          "flex min-w-[3.2rem] flex-none items-center justify-center rounded-full px-2 py-0.5 text-[calc(11.5px*var(--fs))] font-semibold tabular-nums",
                          badge.cls,
                        )}
                      >
                        {badge.text}
                      </span>

                      {item.kind === "할 일" ? (
                        <button
                          type="button"
                          onClick={() => onToggle(item)}
                          aria-label={inProgress ? "진행 중 · 눌러서 완료" : "완료"}
                          className={cn(
                            "flex h-[15px] w-[15px] flex-none items-center justify-center rounded-[4px] border transition",
                            inProgress ? "border-sky-500 bg-sky-50 text-sky-600" : "border-paper-400 hover:border-ink-600",
                          )}
                        >
                          {inProgress ? <PlayTriIcon size={8} /> : item.status === "완료" ? <CheckIcon size={9} /> : null}
                        </button>
                      ) : null}

                      <button
                        type="button"
                        onClick={() => (item.kind === "프로젝트" ? onOpenProject(item.id) : onOpenTask(item.id))}
                        className="min-w-0 flex-1 text-left"
                      >
                        <span className="block truncate text-[calc(14px*var(--fs))] font-medium text-ink-900 hover:underline">
                          {item.title}
                        </span>
                        <span className="mt-0.5 flex items-center gap-1 truncate text-[calc(12px*var(--fs))] text-ink-400">
                          <span
                            className="h-1.5 w-1.5 flex-none rounded-full"
                            style={{ backgroundColor: pastel ? pastel.line : "#9ca3af" }}
                          />
                          <span className="truncate">{owner ? owner.title : item.kind === "프로젝트" ? "프로젝트" : "index"}</span>
                        </span>
                      </button>

                      <span className="flex-none whitespace-nowrap text-[calc(12px*var(--fs))] tabular-nums text-ink-400">
                        {dateStamp}
                      </span>
                    </li>
                  );
                })}
              </ul>
              {col.key === "past" && col.rows.length > 5 ? (
                <button
                  type="button"
                  onClick={() => setPastExpanded((cur) => !cur)}
                  className="mt-1 w-full rounded py-1 text-center text-[calc(12.5px*var(--fs))] text-ink-500 transition hover:bg-paper-100 hover:text-ink-800"
                >
                  {pastExpanded ? "접기" : `▸ ${col.rows.length - 5}개 더 보기`}
                </button>
              ) : null}
            </>
          )}
        </section>
      ))}
    </div>
  );
}
