"use client";

import { useEffect, useState } from "react";
import { useData } from "@/state/store";
import { useCategoryOptions } from "@/state/categories";
import {
  RECURRENCE_OPTIONS,
  expandRecurrenceDates,
  recurrenceSpanHint,
  type RecurrenceFrequency,
} from "@/lib/recurrence";
import { formatShort, todayISO, weekdayKo } from "@/lib/date";
import { cn } from "@/lib/utils";
import { XIcon } from "@/components/icons";
import type { TaskCategory, TaskDraft } from "@/lib/types";
import type { EventDraft } from "@/components/editors/EventEditor";
import { pushToast } from "@/lib/toast-bus";

type QuickKind = "task" | "event" | "routine";
type PriorityTag = "both" | "important" | "urgent" | "none";

const PRIORITY_TAGS: { value: PriorityTag; label: string }[] = [
  { value: "both", label: "긴급·중요" },
  { value: "important", label: "중요" },
  { value: "urgent", label: "긴급" },
  { value: "none", label: "기타" },
];

/**
 * Compact RowDay-style quick-add popover supporting Task / Event / Routine,
 * bounded recurrence (daily/weekly/monthly/yearly grouped by repeatGroupId),
 * priority tags, and Enter-to-continue fast entry.
 */
export function QuickAddPopover({
  open,
  initialKind = "event",
  initialDate,
  initialProjectId,
  initialCategory,
  onClose,
  onOpenFullEvent,
  onOpenFullTask,
  onOpenFullRoutine,
}: {
  open: boolean;
  initialKind?: QuickKind;
  initialDate?: string | null;
  initialProjectId?: string;
  initialCategory?: TaskCategory;
  onClose: () => void;
  onOpenFullEvent?: (draft: EventDraft) => void;
  onOpenFullTask?: (draft: TaskDraft) => void;
  onOpenFullRoutine?: () => void;
}) {
  const { data, create } = useData();
  const categories = useCategoryOptions();
  const [kind, setKind] = useState<QuickKind>(initialKind);
  const [title, setTitle] = useState("");
  const [memo, setMemo] = useState("");
  const [date, setDate] = useState(initialDate || todayISO());
  const [startTime, setStartTime] = useState("");
  const [due, setDue] = useState("");
  const [category, setCategory] = useState<TaskCategory>(initialCategory || "개인");
  const [projectId, setProjectId] = useState(initialProjectId || "");
  const [frequency, setFrequency] = useState<RecurrenceFrequency>("none");
  const [repeatEnd, setRepeatEnd] = useState("");
  const [priority, setPriority] = useState<PriorityTag>("none");
  const [busy, setBusy] = useState(false);

  const projects = data.projects.filter(
    (item) => item.kind === "프로젝트" && !item.trash && !item.history,
  );

  useEffect(() => {
    if (!open) return;
    setKind(initialKind);
    setTitle("");
    setMemo("");
    setDate(initialDate || todayISO());
    setStartTime("");
    setDue("");
    setCategory(initialCategory || categories[0] || "개인");
    setProjectId(initialProjectId || "");
    setFrequency("none");
    setRepeatEnd("");
    setPriority("none");
  }, [open, initialKind, initialDate, initialProjectId, initialCategory, categories]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const projectObj = projectId ? projects.find((p) => p.id === projectId) : undefined;
  const dateLabel = date ? `${formatShort(date)} ${weekdayKo(date)}` : "";

  const save = async (keepOpen = false) => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      if (keepOpen) onClose();
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      if (kind === "routine") {
        await create("routines", {
          title: cleanTitle,
          kind: "루틴",
          category,
          repeatDays: [],
          targetCount: 1,
        });
        pushToast(`루틴 ‘${cleanTitle}’을(를) 추가했습니다`, "success");
      } else {
        const dates = expandRecurrenceDates(date || todayISO(), frequency, repeatEnd || null);
        const groupId = frequency !== "none" && dates.length > 1 ? `rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}` : "";

        if (kind === "event") {
          for (const d of dates) {
            await create(
              "calendar",
              {
                title: cleanTitle,
                kind: "일정",
                category,
                date: d,
                allDay: !startTime,
                startTime: startTime || null,
                memo: memo.trim(),
                projectIds: projectId ? [projectId] : [],
              },
              { silent: dates.length > 1 },
            );
          }
          if (dates.length > 1) {
            pushToast(`반복 일정 ‘${cleanTitle}’ ${dates.length}건을 추가했습니다`, "success");
          }
        } else {
          const urgent = priority === "both" || priority === "urgent";
          const important = priority === "both" || priority === "important";
          for (const d of dates) {
            await create(
              "projects",
              {
                title: cleanTitle,
                kind: "할 일",
                category,
                status: "미완료",
                date: d,
                startTime: startTime || null,
                due: frequency === "none" ? due || null : null,
                memo: memo.trim(),
                urgent,
                important,
                projectIds: projectId ? [projectId] : [],
                repeatGroupId: groupId,
              },
              { silent: dates.length > 1 },
            );
          }
          if (dates.length > 1) {
            pushToast(`반복 할 일 ‘${cleanTitle}’ ${dates.length}건을 추가했습니다`, "success");
          }
        }
      }

      if (keepOpen) {
        setTitle("");
        setMemo("");
      } else {
        onClose();
      }
    } finally {
      setBusy(false);
    }
  };

  const openFull = () => {
    onClose();
    if (kind === "event") {
      onOpenFullEvent?.({
        date: date || todayISO(),
        allDay: !startTime,
        startTime: startTime || null,
      });
    } else if (kind === "task") {
      onOpenFullTask?.({
        kind: "할 일",
        title: title.trim() || undefined,
        date: date || todayISO(),
        startTime: startTime || null,
        due: due || null,
        category,
        projectId: projectId || undefined,
        urgent: priority === "both" || priority === "urgent",
        important: priority === "both" || priority === "important",
        memo: memo.trim() || undefined,
      });
    } else {
      onOpenFullRoutine?.();
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/20 p-4 backdrop-blur-[1px]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-label="간략 추가"
        data-quick-add-popover="true"
        className="w-full max-w-[23rem] animate-pop-in rounded-2xl border border-paper-300 bg-white p-3.5 shadow-lift"
      >
        {/* Header */}
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-[calc(14.5px*var(--fs))] font-semibold text-ink-900">
              {kind === "routine" ? "새 루틴" : projectObj ? projectObj.title : kind === "event" ? "새 일정" : "새 할 일"}
            </span>
            {kind !== "routine" && dateLabel ? (
              <span className="flex-none text-[calc(12.5px*var(--fs))] tabular-nums text-ink-400">{dateLabel}</span>
            ) : null}
          </div>
          <div className="flex flex-none items-center gap-1.5">
            <button
              type="button"
              onClick={openFull}
              className="rounded-full px-2 py-0.5 text-[calc(12px*var(--fs))] text-ink-400 transition hover:bg-paper-100 hover:text-ink-800"
            >
              자세히
            </button>
            <button
              type="button"
              disabled={!title.trim() || busy}
              onClick={() => void save(false)}
              className="btn-primary btn-xs px-3 disabled:opacity-40"
            >
              {busy ? "저장…" : "저장"}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="닫기"
              className="flex h-6 w-6 items-center justify-center rounded-full text-ink-400 hover:bg-paper-200 hover:text-ink-800"
            >
              <XIcon size={13} />
            </button>
          </div>
        </div>

        {/* Title & memo */}
        <div className="space-y-2">
          <input
            autoFocus
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void save(true);
              }
            }}
            placeholder={
              kind === "event"
                ? "일정을 엔터 눌러서 간단히 입력"
                : kind === "routine"
                  ? "루틴 이름을 엔터 눌러서 입력"
                  : "할 일을 엔터 눌러서 간단히 입력"
            }
            className="input h-9 w-full text-[calc(14.5px*var(--fs))]"
          />

          {kind !== "routine" ? (
            <input
              value={memo}
              onChange={(event) => setMemo(event.target.value)}
              placeholder="메모 (선택)"
              className="input h-8 w-full text-[calc(13.5px*var(--fs))]"
            />
          ) : null}

          {/* Date / Time / Category */}
          <div className="grid grid-cols-2 gap-2">
            {kind !== "routine" ? (
              <input
                type="date"
                aria-label="날짜"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                className="input h-8 text-[calc(13px*var(--fs))] tabular-nums"
              />
            ) : null}
            {kind !== "routine" ? (
              <input
                type="time"
                aria-label="시작 시각"
                value={startTime}
                onChange={(event) => setStartTime(event.target.value)}
                className="input h-8 text-[calc(13px*var(--fs))] tabular-nums"
              />
            ) : null}
            <select
              aria-label="분류"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
              className="input h-8 text-[calc(13px*var(--fs))]"
            >
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
            {kind !== "routine" ? (
              <select
                aria-label="프로젝트"
                value={projectId}
                onChange={(event) => setProjectId(event.target.value)}
                className="input h-8 text-[calc(13px*var(--fs))]"
              >
                <option value="">index (미분류)</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
            ) : null}
          </div>

          {kind === "task" && frequency === "none" ? (
            <label className="flex items-center gap-2 text-[calc(12.5px*var(--fs))] text-ink-500">
              <span className="w-8 flex-none">마감</span>
              <input
                type="date"
                value={due}
                onChange={(event) => setDue(event.target.value)}
                className="input h-8 flex-1 text-[calc(13px*var(--fs))] tabular-nums"
              />
            </label>
          ) : null}

          {/* Recurrence (반복) */}
          {kind !== "routine" ? (
            <div className="space-y-1.5">
              <p className="text-[calc(12px*var(--fs))] font-medium text-ink-500">반복</p>
              <div className="flex flex-wrap gap-1 rounded-xl bg-paper-200/70 p-0.5">
                {RECURRENCE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    data-quick-repeat={opt.value}
                    onClick={() => setFrequency(opt.value)}
                    className={cn(
                      "flex-1 whitespace-nowrap rounded-lg px-2 py-1 text-[calc(12px*var(--fs))] font-medium transition",
                      frequency === opt.value ? "bg-white text-ink-900 shadow-sm" : "text-ink-500 hover:text-ink-800",
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              {frequency !== "none" ? (
                <div className="flex items-center gap-2">
                  <span className="flex-none text-[calc(12px*var(--fs))] text-ink-500">종료일</span>
                  <input
                    type="date"
                    aria-label="반복 종료일"
                    value={repeatEnd}
                    min={date || todayISO()}
                    onChange={(event) => setRepeatEnd(event.target.value)}
                    className="input h-7 flex-1 text-[calc(12.5px*var(--fs))] tabular-nums"
                  />
                </div>
              ) : null}
              {frequency !== "none" ? (
                <p className="text-[calc(11.5px*var(--fs))] text-ink-400">
                  {repeatEnd ? `${date || todayISO()} ~ ${repeatEnd} 반복 생성` : recurrenceSpanHint(frequency)}
                </p>
              ) : null}
            </div>
          ) : null}

          {/* Priority Tags (Task only) */}
          {kind === "task" ? (
            <div className="space-y-1">
              <p className="text-[calc(12px*var(--fs))] font-medium text-ink-500">태그</p>
              <div className="flex flex-wrap gap-1.5">
                {PRIORITY_TAGS.map((tag) => (
                  <button
                    key={tag.value}
                    type="button"
                    onClick={() => setPriority(tag.value)}
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-[calc(12px*var(--fs))] font-medium transition",
                      priority === tag.value
                        ? "border-ink-900 bg-ink-900 text-white"
                        : "border-paper-300 bg-white text-ink-600 hover:border-ink-400",
                    )}
                  >
                    {tag.label}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>

        {/* Bottom switcher: 할 일 / 일정 / 루틴 */}
        <div className="mt-3 flex gap-1 rounded-xl border border-paper-300 bg-paper-50 p-0.5">
          {(
            [
              { value: "task", label: "할 일" },
              { value: "event", label: "일정" },
              { value: "routine", label: "루틴" },
            ] as { value: QuickKind; label: string }[]
          ).map((item) => (
            <button
              key={item.value}
              type="button"
              data-quick-kind={item.value}
              onClick={() => setKind(item.value)}
              className={cn(
                "flex-1 rounded-lg py-1 text-[calc(13px*var(--fs))] font-medium transition",
                kind === item.value ? "bg-white text-ink-900 shadow-sm" : "text-ink-500 hover:text-ink-800",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        <p className="mt-2 text-center text-[calc(11px*var(--fs))] text-ink-400">
          Enter 저장 · 빈 칸 Enter 닫기 · ESC 취소
        </p>
      </div>
    </div>
  );
}
