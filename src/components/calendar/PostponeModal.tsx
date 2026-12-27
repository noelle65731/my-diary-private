"use client";

import { useEffect, useMemo, useState } from "react";
import { useData } from "@/state/store";
import { useUi } from "@/state/ui";
import { Modal } from "@/components/common/primitives";
import { CheckIcon, ClockIcon, PlayTriIcon } from "@/components/icons";
import { addDaysISO, diffDays, formatClock, formatShort, startOfWeekISO, todayISO, weekdayKo } from "@/lib/date";
import { cn } from "@/lib/utils";
import type { ProjectTask } from "@/lib/types";

export function PostponeModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { data, update, runBatch } = useData();
  const { notify } = useUi();

  const today = todayISO();
  const tomorrow = addDaysISO(today, 1);
  const dayAfter = addDaysISO(today, 2);
  const nextMonday = addDaysISO(startOfWeekISO(today, 1), 7);
  const twoWeeksAgo = addDaysISO(today, -14);

  const projectMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of data.projects) {
      if (item.kind === "프로젝트") map.set(item.id, item.title);
    }
    return map;
  }, [data.projects]);

  const { todayTasks, pastTasks } = useMemo(() => {
    const incomplete = data.projects.filter(
      (item) =>
        item.kind === "할 일" &&
        !item.trash &&
        !item.history &&
        item.status !== "완료" &&
        item.status !== "취소" &&
        Boolean(item.date),
    );
    const t: ProjectTask[] = [];
    const p: ProjectTask[] = [];
    for (const task of incomplete) {
      const d = task.date!;
      if (d === today) t.push(task);
      else if (d >= twoWeeksAgo && d < today) p.push(task);
    }
    t.sort((a, b) => (a.startTime ?? "99:99").localeCompare(b.startTime ?? "99:99"));
    p.sort((a, b) => (b.date ?? "").localeCompare(a.date ?? "") || (a.startTime ?? "99:99").localeCompare(b.startTime ?? "99:99"));
    return { todayTasks: t, pastTasks: p };
  }, [data.projects, today, twoWeeksAgo]);

  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [targetDate, setTargetDate] = useState(tomorrow);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    // 오늘 남은 할 일을 기본으로 모두 체크해 두고, 이전 2주 할 일은 필요 시 추가 선택.
    setSelected(new Set(todayTasks.map((t) => t.id)));
    setTargetDate(tomorrow);
  }, [open, todayTasks, tomorrow]);

  const allTasks = useMemo(() => [...todayTasks, ...pastTasks], [todayTasks, pastTasks]);

  const toggleId = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectOnlyToday = () => setSelected(new Set(todayTasks.map((t) => t.id)));
  const selectAll = () => setSelected(new Set(allTasks.map((t) => t.id)));
  const clearAll = () => setSelected(new Set());

  const handleApply = async () => {
    const chosen = allTasks.filter((t) => selected.has(t.id));
    if (chosen.length === 0 || !targetDate) return;
    setBusy(true);
    try {
      await runBatch(`할 일 ${chosen.length}개 미루기 (${formatShort(targetDate)})`, async () => {
        for (const task of chosen) {
          /* A92: 기간이 있는 할 일은 시작일~마감일 간격을 지킨 채 함께 미룹니다 —
             예전에는 시작일만 옮겨 마감일이 시작일보다 빨라질 수 있었습니다. */
          const span = task.date && task.due && task.due > task.date ? diffDays(task.due, task.date) : 0;
          await update(
            "projects",
            task.id,
            span > 0 ? { date: targetDate, due: addDaysISO(targetDate, span) } : { date: targetDate },
            { silent: true },
          );
        }
      });
      notify(`${chosen.length}개 할 일을 ${formatShort(targetDate)}(${weekdayKo(targetDate)})로 옮겼습니다`, "success");
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const renderRow = (task: ProjectTask, highlight = false) => {
    const checked = selected.has(task.id);
    const projectName = task.projectIds[0] ? projectMap.get(task.projectIds[0]) : null;
    return (
      <li key={task.id}>
        <button
          type="button"
          onClick={() => toggleId(task.id)}
          className={cn(
            "flex w-full items-start gap-2 rounded-xl border px-2.5 py-2 text-left transition",
            checked
              ? highlight
                ? "border-ink-900/30 bg-amber-50/70"
                : "border-ink-900/25 bg-paper-100"
              : "border-paper-200 bg-white hover:bg-paper-50",
          )}
        >
          <span
            className={cn(
              "mt-[2px] flex h-4 w-4 flex-none items-center justify-center rounded-[4px] border transition",
              checked ? "border-ink-900 bg-ink-900 text-white" : "border-paper-400 bg-white",
            )}
          >
            {checked ? <CheckIcon size={10} /> : null}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5">
              {task.status === "진행 중" ? (
                <span className="inline-flex items-center gap-0.5 rounded bg-sky-50 px-1 py-[1px] text-[calc(11px*var(--fs))] font-semibold text-sky-700">
                  <PlayTriIcon size={8} /> 진행 중
                </span>
              ) : null}
              <span className="truncate text-[calc(14.5px*var(--fs))] font-medium text-ink-900">{task.title}</span>
            </span>
            <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[calc(12px*var(--fs))] text-ink-400">
              {task.date && task.date !== today ? (
                <span className="tabular-nums text-rose-500">
                  {formatShort(task.date)}({weekdayKo(task.date)})
                </span>
              ) : null}
              {task.startTime ? (
                <span className="inline-flex items-center gap-0.5 tabular-nums text-ink-500">
                  <ClockIcon size={10} />
                  {formatClock(task.startTime)}
                  {task.endTime ? `–${formatClock(task.endTime)}` : ""}
                </span>
              ) : null}
              {projectName ? <span className="truncate">{projectName}</span> : null}
            </span>
          </span>
        </button>
      </li>
    );
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      title="남은 할 일 미루기"
      subtitle="정해둔 시간이 있는 할 일은 시간 그대로, 날짜만 옮겨집니다"
      footer={
        <div className="flex w-full items-center justify-between gap-2">
          <span className="text-[calc(13px*var(--fs))] text-ink-500">
            {selected.size}개 선택됨
          </span>
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={onClose} className="btn-ghost btn-xs">
              취소
            </button>
            <button
              type="button"
              disabled={busy || selected.size === 0 || !targetDate}
              onClick={() => void handleApply()}
              className="btn-primary btn-xs disabled:opacity-45"
            >
              {busy ? "옮기는 중…" : `${selected.size}개 ${formatShort(targetDate)}로 옮기기`}
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-4" data-postpone-modal="true">
        {/* 옮길 날짜 선택 */}
        <div className="space-y-1.5 rounded-2xl border border-paper-300 bg-paper-50/80 p-3">
          <p className="text-[calc(13px*var(--fs))] font-semibold text-ink-700">어느 날짜로 옮길까요?</p>
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              { label: `내일 (${formatShort(tomorrow)})`, date: tomorrow },
              { label: `모레 (${formatShort(dayAfter)})`, date: dayAfter },
              { label: `다음 주 월 (${formatShort(nextMonday)})`, date: nextMonday },
            ].map((chip) => (
              <button
                key={chip.date}
                type="button"
                onClick={() => setTargetDate(chip.date)}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-[calc(12.5px*var(--fs))] font-medium transition",
                  targetDate === chip.date
                    ? "border-ink-900 bg-ink-900 text-white"
                    : "border-paper-300 bg-white text-ink-600 hover:border-ink-400",
                )}
              >
                {chip.label}
              </button>
            ))}
            <input
              type="date"
              aria-label="옮길 날짜 직접 선택"
              value={targetDate}
              onChange={(event) => setTargetDate(event.target.value)}
              className="input h-8 w-[10rem] py-0 text-[calc(13px*var(--fs))]"
            />
          </div>
        </div>

        {/* 빠른 선택 버튼 */}
        {allTasks.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <button type="button" onClick={selectOnlyToday} className="btn-outline btn-xs bg-white">
              오늘만 ({todayTasks.length})
            </button>
            <button type="button" onClick={selectAll} className="btn-outline btn-xs bg-white">
              이전 2주까지 전체 ({allTasks.length})
            </button>
            <button type="button" onClick={clearAll} className="btn-ghost btn-xs">
              선택 해제
            </button>
          </div>
        ) : null}

        {allTasks.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-paper-300 px-4 py-8 text-center">
            <p className="text-[calc(14.5px*var(--fs))] font-medium text-ink-700">미룰 할 일이 없습니다!</p>
            <p className="mt-1 text-[calc(13px*var(--fs))] text-ink-400">
              오늘과 최근 2주간 남은 할 일이 모두 깔끔하게 정리되어 있어요.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {/* 섹션 1: 오늘 남은 할 일 (강조) */}
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-[calc(13.5px*var(--fs))] font-bold text-ink-900">
                  <span className="h-2 w-2 rounded-full bg-amber-500" />
                  오늘 남은 할 일 ({todayTasks.length})
                </span>
                <span className="text-[calc(12px*var(--fs))] text-ink-400">
                  {formatShort(today)}({weekdayKo(today)})
                </span>
              </div>
              {todayTasks.length === 0 ? (
                <p className="rounded-xl bg-paper-50 px-3 py-2.5 text-[calc(13px*var(--fs))] text-ink-400">
                  오늘 날짜의 남은 할 일은 없습니다.
                </p>
              ) : (
                <ul className="space-y-1.5">{todayTasks.map((t) => renderRow(t, true))}</ul>
              )}
            </div>

            {/* 섹션 2: 최근 2주 이전 미완료 할 일 */}
            {pastTasks.length > 0 ? (
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-[calc(13px*var(--fs))] font-semibold text-ink-600">
                    이전 2주 남은 할 일 ({pastTasks.length})
                  </span>
                  <span className="text-[calc(12px*var(--fs))] text-ink-400">취소·완료 제외</span>
                </div>
                <ul className="space-y-1.5">{pastTasks.map((t) => renderRow(t, false))}</ul>
              </div>
            ) : null}
          </div>
        )}
      </div>
    </Modal>
  );
}
