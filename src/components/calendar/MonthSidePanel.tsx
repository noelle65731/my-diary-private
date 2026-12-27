"use client";

import { useMemo, useState } from "react";
import type { CalendarEvent, ProjectTask, Routine } from "@/lib/types";
import { daysInMonth, formatShort, weekdayKo } from "@/lib/date";
import { useTodayISO } from "@/lib/use-today";
import { DDAY_BADGE_CLASS, ddayLabel, ddayTone } from "@/lib/dday";
import { buildDdayDrawer, drawerDoneBadge, type DdayDrawerEntry } from "@/lib/dday-drawer";
import { routineCountForDay } from "@/components/calendar/calendar-utils";
import { CheckIcon } from "@/components/icons";
import { cn } from "@/lib/utils";
import { routineTone } from "@/components/common/tone";

/** A134: `진행` 탭 한 화면에 보여 줄 최대 줄 수 — 12건. */
const DDAY_DRAWER_LIMIT = 12;
/** A136(C · B안): `완료` 탭은 최근 4건만 — 나머지는 프로젝트 탭에서 봅니다. */
const DDAY_DONE_PREVIEW = 4;

type MonthDrawerTab = "progress" | "done";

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
  /** A136(C): 완료 탭 하단 `전체는 프로젝트 탭에서 보기 ›` — 프로젝트 탭으로 이동합니다. */
  onViewAllProjects?: () => void;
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
  onViewAllProjects,
}: MonthSidePanelProps) {
  const today = useTodayISO();
  const year = Number(cursor.slice(0, 4));
  const month0 = Number(cursor.slice(5, 7)) - 1;
  const monthPrefix = cursor.slice(0, 7);
  const totalDays = daysInMonth(year, month0);
  /** A136(C · B안): 알약 탭 — 기본은 `진행`. */
  const [tab, setTab] = useState<MonthDrawerTab>("progress");

  const monthDays = useMemo(
    () =>
      Array.from({ length: totalDays }, (_, i) => {
        return `${monthPrefix}-${String(i + 1).padStart(2, "0")}`;
      }),
    [monthPrefix, totalDays],
  );

  /**
   * A135(#1 · W-22) · A136(B · C): 월간 `마감·디데이` 서랍은 주간 우측 패널(WeekPanel)과 같은 공용 기준
   * (`buildDdayDrawer`)을 씁니다.
   *  - `진행` = 미완료(다가오는 것 → 지난 것), 12건 제한, 모두 붉은 톤 D-N · D-day · D+N.
   *  - `완료` = 완료·취소 최근 4건 — 완료는 회색 D+N · D-day · D-N, 취소는 회색 `취소`.
   *    취소 항목은 `진행` 목록에 절대 섞이지 않습니다.
   */
  const ddayItems = useMemo(() => {
    const lastDay = `${monthPrefix}-${String(totalDays).padStart(2, "0")}`;
    return buildDdayDrawer(tasks, events, { from: `${monthPrefix}-01`, to: lastDay }, today);
  }, [events, monthPrefix, tasks, today, totalDays]);

  const progressItems = [...ddayItems.upcoming, ...ddayItems.past];
  const doneItems = ddayItems.completed;
  const progressCount = progressItems.length;
  const doneCount = doneItems.length;

  /* A136(C): 진행 탭은 12건까지 — 다가오는 것 먼저, 남는 자리에 지난 것. */
  const shownProgress = progressItems.slice(0, DDAY_DRAWER_LIMIT);
  const hiddenProgress = Math.max(0, progressCount - shownProgress.length);
  /* A136(C · B안): 완료 탭은 최근 4건만. */
  const shownDone = doneItems.slice(0, DDAY_DONE_PREVIEW);

  const renderProgressRow = (item: DdayDrawerEntry) => {
    const badge = ddayLabel(item.daysLeft, item.kind, { compact: true });
    const tone = ddayTone(item.daysLeft);
    const canToggle = (item.kind === "task" && onToggleTask) || (item.kind === "event" && onToggleEventDone);
    return (
      <li
        key={`${item.kind}-${item.id}`}
        data-dday-drawer-item={`${item.kind}-${item.id}`}
        data-dday-state={item.daysLeft >= 0 ? "upcoming" : "past"}
        className="flex items-center gap-1.5 py-[5px]"
      >
        <span
          data-dday-tone={tone}
          data-dday-text={badge}
          className={cn(
            "min-w-[2.85rem] flex-none whitespace-nowrap rounded-full px-1.5 py-[1px] text-center text-[calc(10.5px*var(--fs))] font-semibold tabular-nums",
            DDAY_BADGE_CLASS[tone],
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
            aria-label="완료"
            aria-pressed={false}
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
        <span className="flex-none whitespace-nowrap text-[calc(11px*var(--fs))] tabular-nums text-ink-400">
          {formatShort(item.date)} {weekdayKo(item.date)}
        </span>
      </li>
    );
  };

  const renderDoneRow = (item: DdayDrawerEntry) => {
    /* A136(B): 완료 = 회색 `D+N`/`D-day`/`D-N`, 취소 = 회색 `취소`. 둘 다 `done` 톤 + 취소선. */
    const badge = drawerDoneBadge(item);
    const isCanceled = item.canceled;
    const canToggle = !isCanceled && ((item.kind === "task" && onToggleTask) || (item.kind === "event" && onToggleEventDone));
    return (
      <li
        key={`${item.kind}-${item.id}`}
        data-dday-drawer-item={`${item.kind}-${item.id}`}
        data-dday-state={isCanceled ? "canceled" : "completed"}
        data-dday-done="true"
        className="flex items-center gap-1.5 py-[5px]"
      >
        <span
          data-dday-tone={badge.tone}
          data-dday-text={badge.text}
          className={cn(
            "min-w-[2.85rem] flex-none whitespace-nowrap rounded-full px-1.5 py-[1px] text-center text-[calc(10.5px*var(--fs))] font-semibold tabular-nums",
            DDAY_BADGE_CLASS[badge.tone],
          )}
        >
          {badge.text}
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
            aria-label="완료 해제"
            aria-pressed={true}
            className="flex h-[15px] w-[15px] flex-none items-center justify-center rounded-[4px] border border-ink-900 bg-ink-900 text-white transition"
          >
            <CheckIcon size={9} />
          </button>
        ) : (
          <span
            aria-label="취소한 항목"
            className="flex h-[15px] w-[15px] flex-none items-center justify-center rounded-[4px] border border-ink-300 bg-ink-900/[0.12] text-[calc(9px*var(--fs))] font-bold leading-none text-ink-500"
          >
            ×
          </span>
        )}
        <button
          type="button"
          onClick={() => (item.kind === "task" ? onOpenTask(item.id) : onOpenEvent(item.id))}
          className="min-w-0 flex-1 truncate text-left text-[calc(13.5px*var(--fs))] text-ink-400 line-through hover:underline"
        >
          {item.title}
        </button>
        <span className="flex-none whitespace-nowrap text-[calc(11px*var(--fs))] tabular-nums text-ink-300">
          {formatShort(item.date)} {weekdayKo(item.date)}
        </span>
      </li>
    );
  };

  const activeRoutines = useMemo(
    () => routines.filter((r) => r.kind === "루틴" && !r.history && !r.trash),
    [routines],
  );

  const tabButton = (key: MonthDrawerTab, label: string, count: number) => {
    const active = tab === key;
    return (
      <button
        type="button"
        data-month-drawer-tab={key}
        aria-pressed={active}
        onClick={() => setTab(key)}
        className={cn(
          "inline-flex items-center gap-0.5 whitespace-nowrap rounded-full px-2 py-[2px] text-[calc(12px*var(--fs))] font-semibold leading-[1.5] transition",
          active ? "bg-ink-900 text-white shadow-[0_1px_2px_rgba(17,24,39,0.12)]" : "text-ink-500 hover:text-ink-900",
        )}
      >
        {label}
        <span
          data-month-drawer-count={key}
          className={cn("text-[calc(11px*var(--fs))] font-medium tabular-nums", active ? "text-white/80" : "text-ink-400")}
        >
          {count}
        </span>
      </button>
    );
  };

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
      <section data-month-drawer-active={tab}>
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[calc(14px*var(--fs))] font-semibold text-ink-800">마감·디데이</h2>
          {/* A136(C · B안): 알약 탭 — 진행 N | 완료 M */}
          <div
            data-month-drawer-tabs="true"
            role="tablist"
            aria-label="마감·디데이 보기"
            className="inline-flex flex-none items-center gap-0.5 rounded-full bg-paper-200 p-0.5"
          >
            {tabButton("progress", "진행", progressCount)}
            {tabButton("done", "완료", doneCount)}
          </div>
        </div>

        {tab === "progress" ? (
          progressCount === 0 ? (
            <p className="mt-2 text-[calc(13px*var(--fs))] text-ink-400">이번 달 진행 중인 마감이 없습니다.</p>
          ) : (
            <>
              <ul className="mt-1.5 divide-y divide-paper-200/70" data-month-drawer-list="progress">
                {shownProgress.map((item) => renderProgressRow(item))}
              </ul>
              {hiddenProgress > 0 ? (
                <p className="mt-1 text-[calc(11.5px*var(--fs))] text-ink-400">
                  외{" "}
                  {onViewAllDday ? (
                    <button
                      type="button"
                      onClick={onViewAllDday}
                      className="font-medium text-ink-600 underline-offset-2 hover:underline"
                    >
                      {hiddenProgress}건 더 보기
                    </button>
                  ) : (
                    <span>{hiddenProgress}건</span>
                  )}
                </p>
              ) : null}
              {onViewAllDday ? (
                <button
                  type="button"
                  onClick={onViewAllDday}
                  className="mt-1.5 inline-flex items-center gap-0.5 text-[calc(12px*var(--fs))] text-ink-400 transition hover:text-ink-700"
                >
                  마감 모아보기 ›
                </button>
              ) : null}
            </>
          )
        ) : doneCount === 0 ? (
          <p className="mt-2 text-[calc(13px*var(--fs))] text-ink-400">이번 달 완료한 마감이 없습니다.</p>
        ) : (
          <>
            <ul className="mt-1.5 divide-y divide-paper-200/70" data-month-drawer-list="done">
              {shownDone.map((item) => renderDoneRow(item))}
            </ul>
            <button
              type="button"
              data-month-view-all-projects="true"
              onClick={onViewAllProjects}
              disabled={!onViewAllProjects}
              className="mt-1.5 inline-flex items-center gap-0.5 text-[calc(12px*var(--fs))] text-ink-500 transition hover:text-ink-900 disabled:opacity-60"
            >
              전체는 프로젝트 탭에서 보기 ›
            </button>
          </>
        )}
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
