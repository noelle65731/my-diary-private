"use client";

import { useMemo } from "react";
import type { ProjectTask } from "@/lib/types";
import { diffDays, formatPeriod, todayISO } from "@/lib/date";
import { useProjectColors } from "@/state/project-colors";
import { cn } from "@/lib/utils";
import { CheckIcon, PlayTriIcon } from "@/components/icons";

/**
 * RowDay-inspired D-day tab showing all open tasks & projects with a target date,
 * ordered by remaining days (overdue -> D-day -> upcoming).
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

  const rows = useMemo(() => {
    return items
      .filter((item) => {
        if (item.trash || item.history) return false;
        if (item.status === "완료" || item.status === "취소") return false;
        return Boolean((item.due || item.date || "").slice(0, 10));
      })
      .map((item) => {
        const isDue = Boolean((item.due || "").slice(0, 10));
        const target = (item.due || item.date || "").slice(0, 10);
        const daysLeft = diffDays(today, target);
        return { item, target, daysLeft, isDue };
      })
      .sort((a, b) => a.daysLeft - b.daysLeft || Number(b.isDue) - Number(a.isDue) || a.item.title.localeCompare(b.item.title, "ko"));
  }, [items, today]);

  const badgeOf = (daysLeft: number, isDue: boolean) => {
    if (!isDue) {
      if (daysLeft < 0) return { text: `지난 ${Math.abs(daysLeft)}일`, cls: "bg-paper-200 text-ink-500" };
      if (daysLeft === 0) return { text: "오늘 예정", cls: "bg-sky-100 text-sky-700" };
      return { text: `${daysLeft}일 뒤`, cls: "bg-paper-100 text-ink-600" };
    }
    if (daysLeft < 0) return { text: `D+${Math.abs(daysLeft)}`, cls: "bg-rose-100 text-rose-700" };
    if (daysLeft === 0) return { text: "D-day", cls: "bg-ink-900 text-white" };
    if (daysLeft <= 3) return { text: `D-${daysLeft}`, cls: "bg-amber-100 text-amber-800" };
    return { text: `D-${daysLeft}`, cls: "bg-paper-200 text-ink-700" };
  };

  if (rows.length === 0) {
    return (
      <div className="mt-4 rounded-2xl border border-dashed border-paper-300 px-4 py-12 text-center text-[calc(14.5px*var(--fs))] text-ink-400">
        마감일·예정일이 지정된 남은 항목이 없습니다.
      </div>
    );
  }

  return (
    <div className="mt-4 rounded-2xl border border-paper-300 bg-white" data-dday-view="true">
      <ul className="divide-y divide-paper-200">
        {rows.map(({ item, target, daysLeft, isDue }) => {
          const badge = badgeOf(daysLeft, isDue);
          const owner = item.kind === "할 일" && item.projectIds[0] ? projectById.get(item.projectIds[0]) : undefined;
          const pastel = owner ? pastelOf(owner.id) : null;
          const inProgress = item.status === "진행 중";
          return (
            <li key={item.id} className="flex items-center gap-2.5 px-3.5 py-2.5 transition hover:bg-paper-50">
              <span
                className={cn(
                  "flex w-[4.1rem] flex-none items-center justify-center rounded-full px-2 py-0.5 text-[calc(12.5px*var(--fs))] font-semibold tabular-nums",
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
                    "flex h-[16px] w-[16px] flex-none items-center justify-center rounded-[4px] border transition",
                    inProgress ? "border-sky-500 bg-sky-50 text-sky-600" : "border-paper-400 hover:border-ink-600",
                  )}
                >
                  {inProgress ? <PlayTriIcon size={8} /> : item.status === "완료" ? <CheckIcon size={9} /> : null}
                </button>
              ) : (
                <span className="flex-none rounded bg-paper-200 px-1.5 py-[1px] text-[calc(11px*var(--fs))] font-medium text-ink-600">
                  프로젝트
                </span>
              )}

              <button
                type="button"
                onClick={() => (item.kind === "프로젝트" ? onOpenProject(item.id) : onOpenTask(item.id))}
                className="min-w-0 flex-1 truncate text-left text-[calc(14.5px*var(--fs))] font-medium text-ink-900 hover:underline"
              >
                {item.title}
              </button>

              {owner && pastel ? (
                <span
                  className={cn(
                    "hidden flex-none items-center gap-1 rounded-full px-2 py-0.5 text-[calc(12px*var(--fs))] font-medium text-ink-700 sm:inline-flex",
                    pastel.bg,
                  )}
                >
                  <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: pastel.line }} />
                  <span className="max-w-[7rem] truncate">{owner.title}</span>
                </span>
              ) : null}

              <span className="flex-none text-[calc(12.5px*var(--fs))] tabular-nums text-ink-400">
                {formatPeriod(target, null, null, null)}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
