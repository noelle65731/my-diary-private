"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { CalendarEvent, ProjectTask } from "@/lib/types";
import { addDaysISO, diffDays, eventPeriodIncludesDay, formatPeriod, formatShort, taskPeriodIncludesDay, taskPeriodLabel, toISO, todayISO, weekKeyOf, weekdayKo } from "@/lib/date";
import { useTodayISO } from "@/lib/use-today";
import { DDAY_BADGE_CLASS, ddayLabel, ddayTone, eventDdayTarget, taskDdayTarget } from "@/lib/dday";
import { buildDdayDrawer, drawerDoneBadge } from "@/lib/dday-drawer";
import { cn } from "@/lib/utils";
import { useAutoHideScrollbar } from "@/lib/use-auto-hide-scroll";
import { isClosedTask } from "@/lib/order";
import { useSettings } from "@/state/settings";
import { ArrowUpRightIcon, CheckIcon, PencilIcon, PlayTriIcon, TrashIcon } from "@/components/icons";
import { MiniMonth } from "@/components/calendar/MiniMonth";
import { DateStampText } from "@/components/common/DateStampText";
import { RichText } from "@/components/common/rich";

interface WeekPanelProps {
  weekStart: string;
  /** A40: 주 시작 설정 — 목표·메모의 주간 키도 이 기준으로 나눕니다. */
  weekStartsOn?: 0 | 1;
  events: CalendarEvent[];
  tasks: ProjectTask[];
  /** A10: a goal is written and edited right here — no separate window. */
  onCreateGoal: (title: string) => Promise<void> | void;
  /** A29: 엔터로 더한 항목은 목록에 쌓입니다 — 저장이 끝날 때까지 기다립니다. */
  onCreateFavorite: (title: string) => Promise<void> | void;
  /** A29: 목표 줄에서 바로 휴지통으로 보냅니다(휴지통 보기에서 복원 가능). */
  onDeleteGoal: (goal: CalendarEvent) => void;
  /** Creates this week's memo (title from the real writing day) with its first text. */
  onCreateMemo: (text: string) => Promise<string | null>;
  /** A104(RowDay P1-2): 주간 메모 한 줄을 오늘 할 일로 만듭니다 — 성공하면 true. */
  onCreateTaskFromMemo?: (title: string) => Promise<boolean> | boolean | void;
  onOpenEvent: (id: string) => void;
  onOpenTask: (id: string) => void;
  onToggleEventDone: (event: CalendarEvent) => void;
  onToggleTask: (task: ProjectTask) => void;
  onMoveTask?: (taskId: string, date: string) => void;
  onClearTaskDate?: (taskId: string) => void;
  onUpdateEvent: (id: string, patch: Record<string, unknown>) => void;
  onPickDay: (day: string) => void;
  onMonth: (direction: number) => void;
  /** A136(C): 완료 탭 하단 `전체는 프로젝트 탭에서 보기 ›` — 프로젝트 탭으로 이동합니다. */
  onViewAllProjects?: () => void;
}

/** The week a memo belongs to: its `주간 키` / 작성 기준일, else the date it sits on. */
function memoWeekStart(event: CalendarEvent): string {
  if (event.baseDate) return event.baseDate;
  if (event.date) return event.date;
  return "";
}

/**
 * A10: one title that edits where it stands. A click turns the text into an input;
 * leaving the field — Tab, another click, a switch to another tab — keeps the change,
 * and a field that was only read (nothing typed) never writes to Notion.
 */
function InlineTitle({
  value,
  onSave,
  done,
  className,
  editLabel,
}: {
  value: string;
  onSave: (next: string) => void;
  done?: boolean;
  className?: string;
  editLabel: string;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);

  useEffect(() => {
    if (!editing) setDraft(value);
  }, [value, editing]);

  const commit = () => {
    setEditing(false);
    const next = draft.trim();
    if (next && next !== value) onSave(next);
    else setDraft(value);
  };

  if (editing) {
    return (
      <input
        autoFocus
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            commit();
          }
          if (event.key === "Escape") {
            setDraft(value);
            setEditing(false);
          }
        }}
        aria-label={editLabel}
        className="min-w-0 flex-1 rounded-md border border-paper-300 bg-white px-1.5 py-0.5 text-[calc(15px*var(--fs))] text-ink-800 outline-none"
      />
    );
  }

  return (
    <button
      type="button"
      onClick={() => setEditing(true)}
      aria-label={editLabel}
      title="눌러서 바로 고치기"
      className={cn(
        "group/title flex min-w-0 flex-1 items-center gap-1 text-left text-[calc(15px*var(--fs))] text-ink-700",
        done && "text-ink-400 line-through",
        className,
      )}
    >
      <span className="min-w-0 truncate">{value}</span>
      <PencilIcon size={9} className="flex-none text-ink-200 transition group-hover/title:text-ink-400" />
    </button>
  );
}

/**
 * A10: this week's memo is a field on the week screen itself. Typing and leaving writes
 * once; opening it and leaving without a keystroke writes nothing.
 */
function MemoLines({
  initial,
  placeholder,
  onCommit,
  onCreateTask,
}: {
  initial: string;
  placeholder: string;
  onCommit: (text: string) => void;
  onCreateTask?: (title: string) => Promise<boolean> | boolean | void;
}) {
  const [text, setText] = useState(initial);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setText(initial);
  }, [initial]);

  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  const commitLines = (next: string[]) => {
    const joined = next.join("\n");
    setText(joined);
    if (joined !== initial) onCommit(joined);
  };

  const addLine = () => {
    const value = draft.replace(/\s+/g, " ").trim();
    if (!value) return;
    setDraft("");
    commitLines([...lines, value]);
  };

  const toTask = async (line: string, index: number) => {
    if (!onCreateTask || busy) return;
    setBusy(true);
    try {
      const ok = await onCreateTask(line);
      if (ok !== false) commitLines(lines.filter((_, i) => i !== index));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-1.5" data-week-memo-lines="true">
      {lines.length === 0 ? (
        <p className="px-1 py-1 text-[calc(13px*var(--fs))] text-ink-400">아직 메모가 없습니다.</p>
      ) : (
        <ul className="space-y-[2px]">
          {lines.map((line, index) => (
            <li key={`${line}-${index}`} className="group/memo flex items-start gap-1 rounded-lg px-1.5 py-1 hover:bg-paper-200/60" data-week-memo-line={line}>
              <span className="mt-[1px] flex-none text-ink-300" aria-hidden>
                ·
              </span>
              <span className="min-w-0 flex-1 break-words text-[calc(14px*var(--fs))] leading-snug text-ink-700">
                <RichText value={line} />
              </span>
              {onCreateTask ? (
                <button
                  type="button"
                  data-week-memo-to-task
                  disabled={busy}
                  onClick={() => void toTask(line, index)}
                  title="오늘 할 일로 만들기"
                  className="flex-none rounded-full bg-paper-200 px-1.5 py-[1px] text-[calc(11px*var(--fs))] font-medium text-ink-500 transition hover:bg-ink-900 hover:text-white disabled:opacity-50"
                >
                  할 일로
                </button>
              ) : null}
              <button
                type="button"
                data-week-memo-remove
                onClick={() => commitLines(lines.filter((_, i) => i !== index))}
                aria-label={`${line} 메모 삭제`}
                title="삭제"
                className="flex-none rounded-full px-1 text-[calc(11px*var(--fs))] text-ink-300 transition hover:bg-rose-50 hover:text-rose-500"
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}
      <textarea
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            addLine();
          }
          if (event.key === "Escape") {
            setDraft("");
            (event.target as HTMLTextAreaElement).blur();
          }
        }}
        rows={1}
        placeholder={placeholder === "저장 중…" ? "저장 중…" : "+ 메모 추가(Enter)"}
        aria-label="주간 메모 추가"
        data-week-memo-input
        className="mt-1 w-full resize-none rounded-xl border border-transparent bg-paper-200/70 px-2.5 py-1.5 text-[calc(14px*var(--fs))] leading-snug text-ink-700 outline-none transition focus:border-paper-400 focus:bg-white"
      />
    </div>
  );
}

export function WeekPanel({
  weekStart,
  weekStartsOn = 1,
  events,
  tasks,
  onCreateGoal,
  onCreateFavorite,
  onDeleteGoal,
  onCreateMemo,
  onCreateTaskFromMemo,
  onOpenEvent,
  onOpenTask,
  onToggleEventDone,
  onToggleTask,
  onMoveTask,
  onClearTaskDate,
  onUpdateEvent,
  onPickDay,
  onMonth,
  onViewAllProjects,
}: WeekPanelProps) {
  const { settings } = useSettings();
  const weekEnd = addDaysISO(weekStart, 6);
  const weekKey = weekKeyOf(weekStart, weekStartsOn);
  const inWeek = (date: string | null) => !!date && date >= weekStart && date <= weekEnd;
  /** A92: 기간(`start`~`end`)이 이 주와 겹치는지 — 일주일을 넘게 이어지는 일정·할 일도 빠지지 않게. */
  const rangeInWeek = (start: string | null | undefined, end: string | null | undefined) => {
    const first = start || end;
    if (!first) return false;
    const last = end && end > first ? end : first;
    return first <= weekEnd && last >= weekStart;
  };
  const visible = <T extends { hidden: boolean; trash: boolean }>(item: T) => !item.trash && !item.hidden;
  const createdOn = (iso: string) => {
    const parsed = new Date(iso);
    return Number.isNaN(parsed.getTime()) ? "" : toISO(parsed);
  };

  const favorites = (() => {
    const seen = new Set<string>();
    const out: { kind: "event" | "task"; item: CalendarEvent | ProjectTask }[] = [];
    const push = (kind: "event" | "task", item: CalendarEvent | ProjectTask) => {
      const key = `${kind}:${item.id}`;
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ kind, item });
    };

    for (const event of events) {
      // A104/A112: 취소한 일정은 이번 주 꼭에 남기지 않습니다.
      if (!event.favorite || event.trash || event.canceled) continue;
      if (rangeInWeek(event.date, event.endDate)) push("event", event);
    }

    for (const task of tasks) {
      if (task.trash || task.kind !== "할 일") continue;
      const date = task.date ?? task.due;
      const due = task.due ?? task.date;
      const isDueThisWeek = Boolean(task.due && task.due >= weekStart && task.due <= weekEnd);
      const isUrgentImportant = Boolean(task.urgent && task.important);
      const isOpen = task.status !== "완료" && task.status !== "취소";
      if (isOpen && (isDueThisWeek || (isUrgentImportant && (!date || rangeInWeek(date, due))))) {
        push("task", task);
      }
    }

    return out;
  })();

  const goals = events.filter(
    (event) => event.kind === "주간 목표" && visible(event) && (event.weekKey === weekKey || inWeek(event.date)),
  );

  /** A8: every weekly memo, newest week first — the current week's sits on top. */
  const memos = useMemo(
    () =>
      events
        .filter((event) => event.kind === "주간 메모" && !event.trash && !event.hidden)
        .sort((a, b) => memoWeekStart(b).localeCompare(memoWeekStart(a)) || String(b.createdAt).localeCompare(String(a.createdAt))),
    [events],
  );
  const currentMemo = memos.find((event) => event.weekKey === weekKey || inWeek(event.date)) ?? null;
  const [selectedMemoId, setSelectedMemoId] = useState<string | null>(null);
  const [favoriteDraft, setFavoriteDraft] = useState("");
  const [goalDraft, setGoalDraft] = useState("");
  const [savingMemo, setSavingMemo] = useState(false);
  const [goalBusy, setGoalBusy] = useState(false);
  /* A136(C · B안): 알약 탭 3개 — 이번 주 꼭 | 밀림 | 완료 */
  const [focusTab, setFocusTab] = useState<"must" | "overdue" | "done">("must");
  const [selectMode, setSelectMode] = useState(false);
  const [selectedOverdue, setSelectedOverdue] = useState<string[]>([]);
  const [overdueExpanded, setOverdueExpanded] = useState(false);
  const [customMoveId, setCustomMoveId] = useState<string | null>(null);
  const [customMoveDate, setCustomMoveDate] = useState(todayISO());
  const [bulkDateOpen, setBulkDateOpen] = useState(false);
  const [bulkMoveDate, setBulkMoveDate] = useState(todayISO());
  const [bulkMoving, setBulkMoving] = useState(false);
  /** A97: 미룬 횟수 및 '다시 묻지 않기' 목록 (기기별 localStorage 유지). */
  const [deferCounts, setDeferCounts] = useState<Record<string, number>>({});
  const [dismissedIds, setDismissedIds] = useState<string[]>([]);
  const today = useTodayISO();
  /**
   * A135(#1 · W-22): 월간 서랍(MonthSidePanel)과 같은 공용 기준(`buildDdayDrawer`)으로 이번 주 범위의
   * 마감일이 있는 **완료된 할 일**(취소 제외)을 모읍니다 — 아래 구분선(`완료`) 뒤에 흐린 색 +
   * 체크 표시 + 취소선 + 배지 `완료`로 보여 줍니다.
   */
  const weekDrawer = useMemo(
    () => buildDdayDrawer(tasks, events, { from: weekStart, to: weekEnd }, today),
    [events, tasks, today, weekEnd, weekStart],
  );
  /** A136(C · B안): `완료` 탭은 완료·취소 중 최근 4건만. */
  const doneThisWeek = weekDrawer.completed;
  const DONE_PREVIEW_LIMIT = 4;
  const shownDoneThisWeek = doneThisWeek.slice(0, DONE_PREVIEW_LIMIT);

  useEffect(() => {
    try {
      const rawCounts = window.localStorage.getItem("my-diary:overdue-defer-counts:v1");
      if (rawCounts) {
        const parsed = JSON.parse(rawCounts);
        if (parsed && typeof parsed === "object") setDeferCounts(parsed as Record<string, number>);
      }
      const rawDismissed = window.localStorage.getItem("my-diary:overdue-dismissed:v1");
      if (rawDismissed) {
        const parsed = JSON.parse(rawDismissed);
        if (Array.isArray(parsed)) setDismissedIds(parsed.filter((v): v is string => typeof v === "string"));
      }
    } catch {
      /* ignore */
    }
  }, []);

  const incrementDeferCount = (ids: string[]) => {
    if (ids.length === 0) return;
    setDeferCounts((prev) => {
      const next = { ...prev };
      for (const id of ids) next[id] = (next[id] ?? 0) + 1;
      try {
        window.localStorage.setItem("my-diary:overdue-defer-counts:v1", JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };

  const dismissOverdueTask = (id: string) => {
    setDismissedIds((prev) => {
      if (prev.includes(id)) return prev;
      const next = [...prev, id];
      try {
        window.localStorage.setItem("my-diary:overdue-dismissed:v1", JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
    setSelectedOverdue((cur) => cur.filter((x) => x !== id));
  };

  const restoreDismissedOverdue = () => {
    setDismissedIds([]);
    try {
      window.localStorage.removeItem("my-diary:overdue-dismissed:v1");
    } catch {
      /* ignore */
    }
  };

  const allOverdueTasks = useMemo(
    () =>
      tasks
        .filter((task) => {
          if (task.kind !== "할 일" || task.trash || task.history) return false;
          if (task.status === "완료" || task.status === "취소") return false;
          const anchor = (task.due || task.date || "").slice(0, 10);
          return Boolean(anchor && anchor < today);
        })
        .sort((a, b) => (b.due || b.date || "").localeCompare(a.due || a.date || "")),
    [tasks, today],
  );

  const overdueTasks = useMemo(
    () => allOverdueTasks.filter((task) => !dismissedIds.includes(task.id)),
    [allOverdueTasks, dismissedIds],
  );
  const dismissedOverdueCount = allOverdueTasks.length - overdueTasks.length;

  const moveManyTasks = async (ids: string[], targetDate: string) => {
    if (!onMoveTask || ids.length === 0 || bulkMoving) return;
    setBulkMoving(true);
    try {
      for (const id of ids) {
        onMoveTask(id, targetDate);
        await new Promise((resolve) => setTimeout(resolve, 90));
      }
      incrementDeferCount(ids);
      setSelectedOverdue([]);
      setSelectMode(false);
      setBulkDateOpen(false);
    } finally {
      setBulkMoving(false);
    }
  };
  /** A29: 같은 제목을 연달아 두 번 보내도 한 번만 저장하도록 저장 중인 제목을 기억합니다. */
  const pendingFavorites = useRef<Set<string>>(new Set());
  /** A29: 항목이 늘어나도 패널 높이는 그대로 — 목록만 스크롤되고 스크롤바는 움직일 때만 보입니다. */
  const favoriteBar = useAutoHideScrollbar();

  useEffect(() => {
    setSelectedMemoId(null);
    setGoalDraft("");
  }, [weekStart]);

  const activeMemo = (selectedMemoId ? memos.find((event) => event.id === selectedMemoId) : null) ?? currentMemo ?? null;

  const marks: Record<string, boolean> = {};
  for (const event of events) {
    if (event.trash || !event.date) continue;
    /* A92: 여러 날 일정은 시작일뿐 아니라 기간의 모든 날에 점을 찍습니다. */
    const end = event.endDate && event.endDate > event.date ? event.endDate : event.date;
    let cur = event.date;
    let guard = 0;
    while (cur <= end && guard < 366) {
      marks[cur] = true;
      cur = addDaysISO(cur, 1);
      guard += 1;
    }
  }
  for (const task of tasks) {
    if (task.trash) continue;
    if (task.date) marks[task.date] = true;
    if (task.due) marks[task.due] = true;
  }

  const addFavorite = () => {
    const title = favoriteDraft.trim();
    if (!title) return;
    // A29: 저장 중인 같은 제목은 다시 보내지 않습니다(엔터 두 번·연타 방지).
    if (pendingFavorites.current.has(title)) return;
    pendingFavorites.current.add(title);
    setFavoriteDraft("");
    void Promise.resolve(onCreateFavorite(title)).finally(() => pendingFavorites.current.delete(title));
  };

  const addGoal = async () => {
    const title = goalDraft.trim();
    if (!title || goalBusy) return;
    setGoalBusy(true);
    setGoalDraft("");
    try {
      await onCreateGoal(title);
    } finally {
      setGoalBusy(false);
    }
  };

  const commitMemo = async (text: string) => {
    if (activeMemo) {
      onUpdateEvent(activeMemo.id, { memo: text });
      return;
    }
    if (!text.trim()) return;
    setSavingMemo(true);
    try {
      const id = await onCreateMemo(text);
      if (id) setSelectedMemoId(id);
    } finally {
      setSavingMemo(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <div className="min-w-0">
        <MiniMonth
          cursor={addDaysISO(weekStart, 3)}
          weekStart={weekStart}
          weekStartsOn={weekStartsOn}
          marks={marks}
          onPick={onPickDay}
          onMonth={onMonth}
          weekMode
        />
      </div>

      <div className="flex min-h-0 min-w-0 flex-col gap-3">
        <section className="border-t border-paper-300 pt-2.5">
        {/* A136(C · B안): 알약 탭 3개 — 이번 주 꼭 | 밀림 | 완료 (건수 작게, 밀림에 밀린 할 일 있으면 빨간 점).
            A135 안내 문구와 `완료 · N` 구분선은 제거했습니다. */}
        <header className="flex min-h-[1.6rem] items-center">
          <div
            role="tablist"
            aria-label="이번 주 보기"
            data-week-tabs="true"
            className="inline-flex max-w-full flex-none items-center gap-0.5 rounded-full bg-paper-200 p-0.5"
          >
            {([
              { key: "must", label: "이번 주 꼭", count: favorites.length },
              { key: "overdue", label: "밀림", count: overdueTasks.length },
              { key: "done", label: "완료", count: doneThisWeek.length },
            ] as const).map((tabItem) => {
              const active = focusTab === tabItem.key;
              return (
                <button
                  key={tabItem.key}
                  type="button"
                  data-week-must-tab={tabItem.key === "must" ? "true" : undefined}
                  data-week-overdue-tab={tabItem.key === "overdue" ? "true" : undefined}
                  data-week-done-tab={tabItem.key === "done" ? "true" : undefined}
                  data-week-focus-tab={tabItem.key}
                  aria-pressed={active}
                  onClick={() => setFocusTab(tabItem.key)}
                  className={cn(
                    "relative inline-flex flex-none items-center gap-0.5 whitespace-nowrap rounded-full px-2 py-[2px] text-[calc(12.5px*var(--fs))] font-semibold leading-[1.5] transition",
                    active ? "bg-ink-900 text-white shadow-[0_1px_2px_rgba(17,24,39,0.12)]" : "text-ink-500 hover:text-ink-900",
                  )}
                >
                  {tabItem.label}
                  <span
                    data-week-tab-count={tabItem.key}
                    className={cn(
                      "text-[calc(10.5px*var(--fs))] font-medium tabular-nums",
                      active ? "text-white/80" : "text-ink-400",
                    )}
                  >
                    {tabItem.count}
                  </span>
                  {tabItem.key === "overdue" && overdueTasks.length > 0 ? (
                    <span className="ml-[1px] h-1.5 w-1.5 flex-none rounded-full bg-rose-500" aria-hidden="true" />
                  ) : null}
                </button>
              );
            })}
          </div>
        </header>

        {focusTab === "overdue" && overdueTasks.length > 0 && onMoveTask ? (
          <div className="mt-1.5 flex items-center justify-end gap-1">
            <button
              type="button"
              onClick={() => {
                setSelectMode((cur) => {
                  if (cur) {
                    setSelectedOverdue([]);
                    setBulkDateOpen(false);
                  }
                  return !cur;
                });
              }}
              className={cn(
                "whitespace-nowrap rounded-full border px-2 py-0.5 text-[calc(11px*var(--fs))] font-medium transition",
                selectMode ? "border-ink-900 bg-paper-200 text-ink-900" : "border-paper-300 bg-white text-ink-600 hover:border-ink-400",
              )}
            >
              {selectMode ? "취소" : "골라서"}
            </button>
            {!selectMode ? (
              <button
                type="button"
                disabled={bulkMoving}
                onClick={() => {
                  void moveManyTasks(
                    overdueTasks.map((t) => t.id),
                    today,
                  );
                }}
                className="whitespace-nowrap rounded-full bg-ink-900 px-2 py-0.5 text-[calc(11px*var(--fs))] font-medium text-white transition hover:bg-ink-800 disabled:opacity-40"
              >
                {bulkMoving ? "이동 중…" : "모두 오늘로"}
              </button>
            ) : null}
          </div>
        ) : null}

        {focusTab === "overdue" ? (
          <div className="mt-1 flex max-h-[196px] flex-col">
            {overdueTasks.length === 0 ? (
              <div className="py-2">
                <p className="text-[calc(13.5px*var(--fs))] leading-snug text-ink-300">밀린 할 일이 없습니다.</p>
                {dismissedOverdueCount > 0 ? (
                  <button
                    type="button"
                    onClick={restoreDismissedOverdue}
                    className="mt-1 text-[calc(12px*var(--fs))] text-ink-500 underline hover:text-ink-800"
                  >
                    숨긴 {dismissedOverdueCount}개 다시 보기
                  </button>
                ) : null}
              </div>
            ) : (
              <>
                <ul className="min-h-0 flex-1 divide-y divide-paper-300/60 overflow-y-auto overscroll-contain">
                  {(overdueExpanded ? overdueTasks : overdueTasks.slice(0, 5)).map((task) => {
                    const rawDate = (task.due || task.date || "").slice(0, 10);
                    const stamp = rawDate ? `${formatShort(rawDate)} ${weekdayKo(rawDate)}` : "";
                    const checked = selectedOverdue.includes(task.id);
                    const deferCount = deferCounts[task.id] ?? 0;
                    return (
                      <li key={task.id} className="py-[4px]">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {selectMode ? (
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() =>
                                setSelectedOverdue((cur) =>
                                  cur.includes(task.id) ? cur.filter((id) => id !== task.id) : [...cur, task.id],
                                )
                              }
                              aria-label={`${task.title} 선택`}
                              className="h-3.5 w-3.5 flex-none accent-ink-900"
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => onToggleTask(task)}
                              aria-label="완료"
                              className="flex h-[15px] w-[15px] flex-none items-center justify-center rounded-[4px] border border-ink-300 hover:border-ink-500"
                            />
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              if (selectMode) {
                                setSelectedOverdue((cur) =>
                                  cur.includes(task.id) ? cur.filter((id) => id !== task.id) : [...cur, task.id],
                                );
                              } else {
                                onOpenTask(task.id);
                              }
                            }}
                            className="min-w-0 flex-1 truncate text-left text-[calc(13.5px*var(--fs))] text-ink-700 hover:underline"
                          >
                            {task.title}
                          </button>
                          {deferCount > 0 && settings.showDeferCount ? (
                            <span
                              className="flex-none whitespace-nowrap rounded-full bg-paper-200 px-1.5 py-[1px] text-[calc(10.5px*var(--fs))] font-medium tabular-nums text-ink-500"
                              title={`${deferCount}번 미뤘어요`}
                            >
                              {deferCount}회
                            </span>
                          ) : null}
                          <span className="flex-none whitespace-nowrap text-[calc(11.5px*var(--fs))] font-medium tabular-nums text-rose-500">
                            {stamp}
                          </span>
                          {onMoveTask && !selectMode ? (
                            <span className="inline-flex flex-none items-center gap-1" data-overdue-quick-actions="true">
                              <button
                                type="button"
                                data-overdue-quick="today"
                                onClick={() => {
                                  onMoveTask(task.id, today);
                                  incrementDeferCount([task.id]);
                                }}
                                className="rounded-full border border-paper-300 bg-white px-1.5 py-[1px] text-[calc(10.5px*var(--fs))] font-medium leading-[1.5] text-ink-600 transition hover:border-ink-500 hover:text-ink-900"
                              >
                                오늘
                              </button>
                              <button
                                type="button"
                                data-overdue-quick="tomorrow"
                                onClick={() => {
                                  onMoveTask(task.id, addDaysISO(today, 1));
                                  incrementDeferCount([task.id]);
                                }}
                                className="rounded-full border border-paper-300 bg-white px-1.5 py-[1px] text-[calc(10.5px*var(--fs))] font-medium leading-[1.5] text-ink-600 transition hover:border-ink-500 hover:text-ink-900"
                              >
                                내일
                              </button>
                            </span>
                          ) : null}
                          {onMoveTask && !selectMode ? (
                            <select
                              aria-label={`${task.title} 옮기기`}
                              value=""
                              onChange={(event) => {
                                const choice = event.target.value;
                                if (!choice) return;
                                if (choice === "dismiss") {
                                  dismissOverdueTask(task.id);
                                  return;
                                }
                                if (choice === "clear") {
                                  onClearTaskDate?.(task.id);
                                  return;
                                }
                                if (choice === "custom") {
                                  setCustomMoveId(task.id);
                                  setCustomMoveDate(today);
                                  return;
                                }
                                const target =
                                  choice === "today"
                                    ? today
                                    : choice === "tomorrow"
                                      ? addDaysISO(today, 1)
                                      : addDaysISO(today, 7);
                                onMoveTask(task.id, target);
                                incrementDeferCount([task.id]);
                              }}
                              className="h-5 w-[3.4rem] flex-none appearance-none rounded-full border border-paper-300 bg-white px-1 text-center text-[calc(10.5px*var(--fs))] font-medium text-ink-600 transition hover:border-ink-500"
                            >
                              <option value="">옮기기</option>
                              <option value="today">오늘</option>
                              <option value="tomorrow">내일</option>
                              <option value="nextweek">다음 주</option>
                              <option value="custom">날짜 선택…</option>
                              {onClearTaskDate ? <option value="clear">날짜 비우기</option> : null}
                              <option value="dismiss">다시 묻지 않기</option>
                            </select>
                          ) : null}
                        </div>
                        {customMoveId === task.id && onMoveTask ? (
                          <div className="mt-1.5 flex items-center gap-1.5 pl-5">
                            <input
                              type="date"
                              value={customMoveDate}
                              onChange={(event) => setCustomMoveDate(event.target.value)}
                              className="input h-7 flex-1 text-[calc(12px*var(--fs))] tabular-nums"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                if (customMoveDate) {
                                  onMoveTask(task.id, customMoveDate);
                                  incrementDeferCount([task.id]);
                                }
                                setCustomMoveId(null);
                              }}
                              className="btn-primary btn-xs px-2"
                            >
                              이동
                            </button>
                            <button
                              type="button"
                              onClick={() => setCustomMoveId(null)}
                              className="btn-ghost btn-xs px-1.5"
                            >
                              취소
                            </button>
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
                {selectMode ? (
                  <div className="mt-2 rounded-xl border border-paper-300 bg-paper-100/90 p-2" data-overdue-bulk-bar="true">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="mr-auto text-[calc(12px*var(--fs))] font-semibold tabular-nums text-ink-700">
                        {selectedOverdue.length === 0 ? "항목을 고르세요" : `${selectedOverdue.length}개 선택`}
                      </span>
                      <button
                        type="button"
                        disabled={bulkMoving || selectedOverdue.length === 0}
                        onClick={() => void moveManyTasks(selectedOverdue, today)}
                        className="rounded-full bg-ink-900 px-2.5 py-0.5 text-[calc(11.5px*var(--fs))] font-medium text-white transition hover:bg-ink-800 disabled:opacity-40"
                      >
                        오늘로
                      </button>
                      <button
                        type="button"
                        disabled={bulkMoving || selectedOverdue.length === 0}
                        onClick={() => void moveManyTasks(selectedOverdue, addDaysISO(today, 1))}
                        className="rounded-full border border-paper-300 bg-white px-2.5 py-0.5 text-[calc(11.5px*var(--fs))] font-medium text-ink-700 transition hover:border-ink-500 disabled:opacity-40"
                      >
                        내일
                      </button>
                      <button
                        type="button"
                        disabled={bulkMoving || selectedOverdue.length === 0}
                        onClick={() => {
                          setBulkMoveDate(today);
                          setBulkDateOpen((cur) => !cur);
                        }}
                        className={cn(
                          "rounded-full border px-2.5 py-0.5 text-[calc(11.5px*var(--fs))] font-medium transition disabled:opacity-40",
                          bulkDateOpen ? "border-ink-900 bg-ink-900 text-white" : "border-paper-300 bg-white text-ink-700 hover:border-ink-500",
                        )}
                      >
                        날짜
                      </button>
                    </div>
                    {bulkDateOpen && selectedOverdue.length > 0 ? (
                      <div className="mt-2 flex items-center gap-1.5">
                        <input
                          type="date"
                          value={bulkMoveDate}
                          onChange={(event) => setBulkMoveDate(event.target.value)}
                          className="input h-7 flex-1 text-[calc(12px*var(--fs))] tabular-nums"
                        />
                        <button
                          type="button"
                          disabled={bulkMoving || !bulkMoveDate}
                          onClick={() => void moveManyTasks(selectedOverdue, bulkMoveDate)}
                          className="btn-primary btn-xs px-2.5"
                        >
                          {bulkMoving ? "이동 중…" : "적용"}
                        </button>
                      </div>
                    ) : null}
                  </div>
                ) : null}
                {overdueTasks.length > 5 ? (
                  <button
                    type="button"
                    onClick={() => setOverdueExpanded((cur) => !cur)}
                    className="mt-1 w-full rounded py-1 text-center text-[calc(12.5px*var(--fs))] text-ink-500 transition hover:bg-paper-100 hover:text-ink-800"
                  >
                    {overdueExpanded ? "접기" : `▸ ${overdueTasks.length - 5}개 더 보기`}
                  </button>
                ) : null}
                {dismissedOverdueCount > 0 ? (
                  <button
                    type="button"
                    onClick={restoreDismissedOverdue}
                    className="mt-1 w-full text-center text-[calc(11.5px*var(--fs))] text-ink-400 hover:text-ink-700 hover:underline"
                  >
                    숨긴 밀린 할 일 {dismissedOverdueCount}개 다시 보기
                  </button>
                ) : null}
              </>
            )}
          </div>
        ) : focusTab === "done" ? (
          <div className="mt-1 flex max-h-[196px] flex-col" data-week-done-list="true">
            {doneThisWeek.length === 0 ? (
              <p className="py-2 text-[calc(13.5px*var(--fs))] leading-snug text-ink-300">이번 주에 완료한 마감이 없습니다.</p>
            ) : (
              <ul className="min-h-0 flex-1 divide-y divide-paper-300/60 overflow-y-auto overscroll-contain">
                {shownDoneThisWeek.map((entry) => {
                  const task = tasks.find((candidate) => candidate.id === entry.id);
                  if (!task) return null;
                  /* A136(B): 완료 = 회색 `D+N`/`D-day`/`D-N`, 취소 = 회색 `취소`. */
                  const badge = drawerDoneBadge(entry);
                  const period = taskPeriodLabel(task, { weekday: true });
                  return (
                    <li
                      key={`done-${entry.kind}-${entry.id}`}
                      data-week-favorite-done={task.id}
                      data-dday-state={entry.canceled ? "canceled" : "completed"}
                      data-dday-done="true"
                      className="flex items-center gap-1.5 py-[4px]"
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
                      {entry.canceled ? (
                        <span
                          aria-label="취소한 항목"
                          className="flex h-[15px] w-[15px] flex-none items-center justify-center rounded-[4px] border border-ink-300 bg-ink-900/[0.12] text-[calc(9px*var(--fs))] font-bold leading-none text-ink-500"
                        >
                          ×
                        </span>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onToggleTask(task)}
                          aria-label="완료 해제"
                          aria-pressed={true}
                          className="flex h-[15px] w-[15px] flex-none items-center justify-center rounded-[4px] border border-ink-900 bg-ink-900 text-white transition"
                        >
                          <CheckIcon size={9} />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenTask(entry.id)}
                        className="min-w-0 flex-1 truncate text-left text-[calc(14.5px*var(--fs))] leading-[1.3] text-ink-400 line-through transition hover:text-ink-600"
                      >
                        {entry.title}
                      </button>
                      {period ? (
                        <span className="flex-none whitespace-nowrap text-[calc(12.5px*var(--fs))] tabular-nums text-ink-300">
                          <DateStampText
                            text={period}
                            iso={task.due ?? task.date}
                            showDday={false}
                            isToday={false}
                          />
                        </span>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
            {onViewAllProjects ? (
              <button
                type="button"
                data-week-view-all-projects="true"
                onClick={onViewAllProjects}
                className="mt-1 inline-flex items-center gap-0.5 self-start text-[calc(12px*var(--fs))] text-ink-500 transition hover:text-ink-900"
              >
                전체는 프로젝트 탭에서 보기 ›
              </button>
            ) : null}
          </div>
        ) : (
          <div className="mt-1 flex max-h-[196px] flex-col">
        {favorites.length === 0 ? (
          <p className="mt-1 text-[calc(13.5px*var(--fs))] leading-snug text-ink-300">아직 없습니다.</p>
        ) : (
          <ul
            onScroll={favoriteBar.onScroll}
            className={cn(
              "mt-1 min-h-0 flex-1 divide-y divide-paper-300/60 overflow-y-auto overscroll-contain",
              favoriteBar.className,
            )}
            data-week-favorites
          >
            {favorites.map(({ kind, item }) => {
              const done = kind === "event" ? (item as CalendarEvent).done : (item as ProjectTask).status === "완료";
              /* A129: 완료된 일정은 D-day 배지를 숨깁니다(DdayView·MonthSidePanel 과 같은 기준). */
              const ddayTarget =
                kind === "event"
                  ? done
                    ? ""
                    : eventDdayTarget(item as CalendarEvent)
                  : !isClosedTask(item as ProjectTask)
                    ? taskDdayTarget(item as ProjectTask)
                    : "";
              const ddayDelta = ddayTarget ? diffDays(ddayTarget, today) : null;
              /* A129/A134/A135: 캘린더 디데이 배지와 같은 글자·색 톤(좁은 칸에서도 당일은 `D-day` 로 통일). */
              const ddayLabelText = ddayDelta === null ? null : ddayLabel(ddayDelta, kind, { compact: true });
              const ddayToneKey = ddayDelta === null ? null : ddayTone(ddayDelta);
              /* A112: 괄호 없이 "12/26 토" 형식 */
              const period =
                kind === "event"
                  ? (() => {
                      const event = item as CalendarEvent;
                      return formatPeriod(event.date, event.endDate, event.allDay ? null : event.startTime, event.allDay ? null : event.endTime, {
                        weekday: true,
                      });
                    })()
                  : taskPeriodLabel(item as ProjectTask, { weekday: true });
              return (
                <li key={`${kind}-${item.id}`} className="flex items-center gap-1.5 py-[4px]">
                  {ddayLabelText && ddayToneKey ? (
                    <span
                      data-dday-tone={ddayToneKey}
                      data-dday-text={ddayLabelText}
                      className={cn(
                        /* A134: `D-day`가 줄바꿈·잘림 없이 알약 안에 균일하게 들어가도록 최소 폭 확보. */
                        "min-w-[2.85rem] flex-none whitespace-nowrap rounded-full px-1.5 py-[1px] text-center text-[calc(10.5px*var(--fs))] font-semibold tabular-nums",
                        DDAY_BADGE_CLASS[ddayToneKey],
                      )}
                    >
                      {ddayLabelText}
                    </span>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => (kind === "event" ? onToggleEventDone(item as CalendarEvent) : onToggleTask(item as ProjectTask))}
                    aria-label={done ? "완료 해제" : "완료"}
                    className={cn(
                      "flex h-[15px] w-[15px] flex-none items-center justify-center rounded-[4px] border transition",
                      done
                        ? "border-ink-900 bg-ink-900 text-white"
                        : kind === "task" && (item as ProjectTask).status === "진행 중"
                          ? "border-sky-500 bg-sky-50 text-sky-600"
                          : "border-ink-300 hover:border-ink-500",
                    )}
                  >
                    {done ? (
                      <CheckIcon size={9} />
                    ) : kind === "task" && (item as ProjectTask).status === "진행 중" ? (
                      <PlayTriIcon size={8} />
                    ) : null}
                  </button>
                  <button
                    type="button"
                    onClick={() => (kind === "event" ? onOpenEvent(item.id) : onOpenTask(item.id))}
                    className={cn(
                      "min-w-0 flex-1 truncate text-left text-[calc(14.5px*var(--fs))] leading-[1.3] text-ink-700",
                      done && "text-ink-400 line-through",
                    )}
                  >
                    {item.title}
                  </button>
                  {period ? (
                    <span className="flex-none whitespace-nowrap text-[calc(12.5px*var(--fs))] tabular-nums text-ink-400">
                      <DateStampText
                        text={period}
                        iso={kind === "event" ? (item as CalendarEvent).date : ((item as ProjectTask).due ?? (item as ProjectTask).date)}
                        showDday={false}
                        isToday={false}
                      />
                    </span>
                  ) : (
                    <span className="flex-none text-[calc(12.5px*var(--fs))] text-ink-300">index</span>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        <form
          onSubmit={(event) => {
            event.preventDefault();
            addFavorite();
          }}
          className="mt-1.5"
        >
          <input
            value={favoriteDraft}
            onChange={(event) => setFavoriteDraft(event.target.value)}
            placeholder="+ 이번 주 꼭 (Enter)"
            className="w-full rounded-lg border border-transparent bg-paper-200/70 px-2.5 py-1 text-[calc(14.5px*var(--fs))] text-ink-900 placeholder:text-ink-400 focus:border-paper-400 focus:bg-white focus:outline-none"
          />
        </form>
          </div>
        )}
        </section>

        {/* A98: 주간 메모와 이번 주 목표는 탭 안에 숨기지 않고 하단에 늘 펼쳐 둡니다. */}
        <section className="space-y-3 border-t border-paper-300 pt-2.5" data-week-memo-section="true">
            <div>
              <div className="flex items-center justify-between gap-2">
                <p className="text-[calc(13.5px*var(--fs))] font-semibold text-ink-800">주간 메모</p>
                {memos.length > 0 ? <span className="text-[calc(12.5px*var(--fs))] text-ink-400">이전 {memos.length}개</span> : null}
              </div>
              {memos.length > 0 ? (
                <select
                  value={activeMemo?.id ?? ""}
                  onChange={(event) => setSelectedMemoId(event.target.value || null)}
                  aria-label="주간 메모 기록 선택"
                  className="mt-1.5 w-full rounded-lg border border-line bg-white px-2 py-1 text-[calc(13.5px*var(--fs))] text-ink-700 focus:border-paper-400 focus:outline-none"
                >
                  {!currentMemo ? <option value="">이번 주 메모 없음</option> : null}
                  {memos.map((memo) => (
                    <option key={memo.id} value={memo.id}>
                      {memo.title || `${memoWeekStart(memo)} 주간 메모`}
                      {memo.id === currentMemo?.id ? " (이번 주)" : ""}
                    </option>
                  ))}
                </select>
              ) : null}
              <MemoLines
                key={`${activeMemo?.id ?? "new"}-${weekKey}`}
                initial={activeMemo?.memo ?? ""}
                placeholder={savingMemo ? "저장 중…" : "이번 주 메모"}
                onCommit={(text) => void commitMemo(text)}
                onCreateTask={onCreateTaskFromMemo}
              />
            </div>

            <div className="border-t border-paper-200 pt-2.5" data-week-goals-section="true">
              <div className="flex items-center justify-between">
                <p className="text-[calc(13.5px*var(--fs))] font-semibold text-ink-800">이번 주 목표</p>
                <span className="text-[calc(12.5px*var(--fs))] text-ink-400">
                  {goals.filter((goal) => goal.done).length}/{goals.length}
                </span>
              </div>
              <ul className="mt-1.5 space-y-[3px]">
                {goals.map((goal) => (
                  <li key={goal.id} className="group/goal flex items-center gap-2 leading-[1.3]">
                    <button
                      type="button"
                      onClick={() => onToggleEventDone(goal)}
                      aria-label={goal.done ? "목표 완료 해제" : "목표 완료"}
                      className={cn(
                        "flex h-[15px] w-[15px] flex-none items-center justify-center rounded-full border transition",
                        goal.done ? "border-ink-900 bg-ink-900 text-white" : "border-ink-300 hover:border-ink-500",
                      )}
                    >
                      {goal.done ? <CheckIcon size={9} /> : null}
                    </button>
                    <InlineTitle
                      value={goal.title}
                      done={goal.done}
                      editLabel="목표 고치기"
                      onSave={(next) => onUpdateEvent(goal.id, { title: next })}
                    />
                    <button
                      type="button"
                      onClick={() => onOpenEvent(goal.id)}
                      aria-label={`${goal.title} 상세 열기`}
                      title="상세 열기"
                      className="flex-none rounded p-[3px] text-ink-400 opacity-100 transition hover:bg-paper-200 hover:text-ink-800 sm:opacity-0 sm:group-hover/goal:opacity-100"
                    >
                      <ArrowUpRightIcon size={13} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteGoal(goal)}
                      aria-label={`${goal.title} 삭제`}
                      title="삭제 (휴지통으로 보내기)"
                      className="flex-none rounded p-[3px] text-ink-400 opacity-100 transition hover:bg-rose-50 hover:text-rose-500 sm:opacity-0 sm:group-hover/goal:opacity-100"
                    >
                      <TrashIcon size={13} />
                    </button>
                  </li>
                ))}
                {goals.length === 0 ? <li className="text-[calc(13.5px*var(--fs))] text-ink-400">아직 목표가 없습니다.</li> : null}
              </ul>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void addGoal();
                }}
                className="mt-1.5"
              >
                <input
                  value={goalDraft}
                  onChange={(event) => setGoalDraft(event.target.value)}
                  onBlur={() => {
                    if (goalDraft.trim()) void addGoal();
                  }}
                  placeholder="+ 목표 추가 (Enter)"
                  aria-label="주간 목표 추가"
                  disabled={goalBusy}
                  className="w-full rounded-lg border border-transparent bg-paper-200/70 px-2.5 py-1 text-[calc(14px*var(--fs))] text-ink-900 placeholder:text-ink-400 focus:border-paper-400 focus:bg-white focus:outline-none disabled:opacity-60"
                />
              </form>
            </div>
        </section>
      </div>
    </div>
  );
}
