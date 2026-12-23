"use client";

import { useEffect, useState } from "react";
import { useData } from "@/state/store";
import { useCategoryOptions } from "@/state/categories";
import { useSettings } from "@/state/settings";
import { useReminders } from "@/state/reminders";
import {
  RECURRENCE_OPTIONS,
  expandRecurrenceDates,
  recurrenceSpanHint,
  type RecurrenceFrequency,
} from "@/lib/recurrence";
import {
  formatReminderPresetLabel,
  hasBaseTime,
  resolvePresetRemindAt,
} from "@/lib/reminders";
import { formatShort, todayISO, weekdayKo } from "@/lib/date";
import { cn } from "@/lib/utils";
import { BellIcon, XIcon } from "@/components/icons";
import type { TaskCategory, TaskDraft } from "@/lib/types";
import type { EventDraft } from "@/components/editors/EventEditor";
import { pushToast } from "@/lib/toast-bus";

export type QuickAddKind = "task" | "event" | "record" | "routine";
type PriorityTag = "both" | "important" | "urgent" | "none";

const PRIORITY_TAGS: { value: PriorityTag; label: string }[] = [
  { value: "both", label: "긴급·중요" },
  { value: "important", label: "중요" },
  { value: "urgent", label: "긴급" },
  { value: "none", label: "기타" },
];

/**
 * Compact RowDay-style quick-add popover supporting:
 * - Task / Event / Record (Binder) / Routine
 * - `initialStartTime` preservation from Timeline slots
 * - Bounded recurrence with progress indicator, gentle pacing & partial-error summary
 * - Optional 1-click reminder presets from Settings
 * - Custom `#tag` input + Priority tags
 * - Enter-to-continue fast entry
 */
export function QuickAddPopover({
  open,
  initialKind = "event",
  initialDate,
  initialStartTime,
  initialProjectId,
  initialCategory,
  onClose,
  onOpenFullEvent,
  onOpenFullTask,
  onOpenFullRoutine,
}: {
  open: boolean;
  initialKind?: QuickAddKind;
  initialDate?: string | null;
  initialStartTime?: string | null;
  initialProjectId?: string;
  initialCategory?: TaskCategory;
  onClose: () => void;
  onOpenFullEvent?: (draft: EventDraft) => void;
  onOpenFullTask?: (draft: TaskDraft) => void;
  onOpenFullRoutine?: () => void;
}) {
  const { data, create } = useData();
  const { settings } = useSettings();
  const { addReminder } = useReminders();
  const categories = useCategoryOptions();

  const [kind, setKind] = useState<QuickAddKind>(initialKind);
  const [title, setTitle] = useState("");
  const [memo, setMemo] = useState("");
  const [date, setDate] = useState(initialDate || todayISO());
  const [startTime, setStartTime] = useState(initialStartTime || "");
  const [due, setDue] = useState("");
  const [category, setCategory] = useState<TaskCategory>(initialCategory || "개인");
  const [projectId, setProjectId] = useState(initialProjectId || "");
  /** A105: 프로젝트를 고르면 그 프로젝트의 분류를 물려받되, 사용자가 분류를 직접 고른 뒤에는 덮어쓰지 않습니다. */
  const [categoryTouched, setCategoryTouched] = useState(false);
  const [frequency, setFrequency] = useState<RecurrenceFrequency>("none");
  const [repeatEnd, setRepeatEnd] = useState("");
  const [priority, setPriority] = useState<PriorityTag>("none");
  const [customTag, setCustomTag] = useState("");
  const [selectedPresetIds, setSelectedPresetIds] = useState<string[]>([]);
  const [progressText, setProgressText] = useState("");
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
    setStartTime(initialStartTime || "");
    setDue("");
    setCategory(initialCategory || categories[0] || "개인");
    setProjectId(initialProjectId || "");
    setCategoryTouched(false);
    setFrequency("none");
    setRepeatEnd("");
    setPriority("none");
    setCustomTag("");
    setSelectedPresetIds([]);
    setProgressText("");
  }, [open, initialKind, initialDate, initialStartTime, initialProjectId, initialCategory, categories]);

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
  const timeAvailable = hasBaseTime(date, startTime || null);

  const togglePreset = (presetId: string, needsTime: boolean) => {
    if (needsTime) {
      pushToast("시작 시간을 먼저 설정해 주세요");
      return;
    }
    setSelectedPresetIds((cur) =>
      cur.includes(presetId) ? cur.filter((id) => id !== presetId) : [...cur, presetId],
    );
  };

  const attachSelectedReminders = (
    targetResource: "calendar" | "projects",
    targetId: string,
    targetTitle: string,
    targetDate: string,
    targetTime: string | null,
  ) => {
    for (const presetId of selectedPresetIds) {
      const preset = settings.reminderPresets.find((p) => p.id === presetId);
      if (!preset) continue;
      const remindAt = resolvePresetRemindAt(targetDate, targetTime, preset);
      if (!remindAt) continue;
      addReminder({ targetResource, targetId, targetTitle, remindAt });
    }
  };

  const save = async (keepOpen = false) => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      if (keepOpen) onClose();
      return;
    }
    if (busy) return;
    setBusy(true);
    try {
      const cleanTag = customTag.trim().replace(/^#/, "");
      const finalMemo = [memo.trim(), cleanTag ? `#${cleanTag}` : ""].filter(Boolean).join(" ");

      if (kind === "routine") {
        await create("routines", {
          title: cleanTitle,
          kind: "루틴",
          category,
          repeatDays: [],
          targetCount: 1,
        });
        pushToast(`루틴 ‘${cleanTitle}’을(를) 추가했습니다`, "success");
      } else if (kind === "record") {
        /* A104(B3): 빠른 추가의 기록은 본문은 `기록 데이터`(body)에, 프로젝트 연결은 `태그`의 `proj:<id>` 규칙으로
           저장됩니다(일기·노트 DB에는 프로젝트 relation 열이 없어 이 규칙을 씁니다). 예전처럼 `memo`로 보내면
           바인더 DB에 `기타` 열이 없어 메모가 조용히 버려졌습니다. */
        await create("binder", {
          title: cleanTitle,
          kind: "일기",
          date: date || todayISO(),
          body: memo.trim(),
          tags: cleanTag ? [cleanTag] : [],
          projectIds: projectId ? [projectId] : [],
        });
        pushToast(`기록 ‘${cleanTitle}’을(를) 바인더에 추가했습니다`, "success");
      } else {
        /* A105: 할 일은 진행일(실행일)을 비워도 만들어집니다 — 마감일만 있는 ‘아직 언제 할지 모르는 할 일’도 그대로 저장.
           일정·기록은 날짜가 필요해서 비어 있으면 오늘로 채웁니다. 반복은 시작일이 있어야 펼치므로 오늘 기준. */
        const baseDate = date || (kind === "task" ? null : todayISO());
        const dates: (string | null)[] =
          frequency !== "none" ? expandRecurrenceDates(baseDate || todayISO(), frequency, repeatEnd || null) : [baseDate];
        const groupId =
          frequency !== "none" && dates.length > 1
            ? `rep-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
            : "";

        let createdCount = 0;
        let failedCount = 0;

        for (let i = 0; i < dates.length; i++) {
          const d = dates[i];
          if (dates.length > 1) setProgressText(`${i + 1}/${dates.length} 생성 중…`);

          try {
            if (kind === "event") {
              const day = d || todayISO();
              const created = await create(
                "calendar",
                {
                  title: cleanTitle,
                  kind: "일정",
                  category,
                  date: day,
                  allDay: !startTime,
                  startTime: startTime || null,
                  memo: finalMemo,
                  projectIds: projectId ? [projectId] : [],
                },
                { silent: dates.length > 1 },
              );
              if (created) {
                createdCount += 1;
                if (selectedPresetIds.length > 0) {
                  attachSelectedReminders("calendar", created.id, cleanTitle, day, startTime || null);
                }
              } else {
                failedCount += 1;
              }
            } else {
              const urgent = priority === "both" || priority === "urgent";
              const important = priority === "both" || priority === "important";
              const created = await create(
                "projects",
                {
                  title: cleanTitle,
                  kind: "할 일",
                  category,
                  status: "미완료",
                  /* 진행일은 비울 수 있습니다 — 비우면 날짜 없이 마감일만 저장됩니다. */
                  date: d,
                  startTime: d && startTime ? startTime : null,
                  due: frequency === "none" ? due || null : null,
                  memo: finalMemo,
                  urgent,
                  important,
                  projectIds: projectId ? [projectId] : [],
                  repeatGroupId: groupId,
                },
                { silent: dates.length > 1 },
              );
              if (created) {
                createdCount += 1;
                if (selectedPresetIds.length > 0) {
                  attachSelectedReminders("projects", created.id, cleanTitle, d || due || todayISO(), d ? startTime || null : null);
                }
              } else {
                failedCount += 1;
              }
            }
          } catch {
            failedCount += 1;
          }

          if (dates.length > 1 && i < dates.length - 1) {
            await new Promise((resolve) => setTimeout(resolve, 110));
          }
        }

        if (dates.length > 1) {
          if (failedCount > 0) {
            pushToast(`${createdCount}건 생성, ${failedCount}건 실패했습니다`, "error");
          } else {
            pushToast(
              `반복 ${kind === "event" ? "일정" : "할 일"} ‘${cleanTitle}’ ${createdCount}건을 추가했습니다`,
              "success",
            );
          }
        }
      }

      setProgressText("");
      if (keepOpen) {
        setTitle("");
        setMemo("");
        setCustomTag("");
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
        date: date || null,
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/10 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
    >
      <div
        role="dialog"
        aria-label="간략 추가"
        data-quick-add-popover="true"
        className="flex max-h-[82dvh] min-h-[26rem] w-full max-w-[24rem] animate-pop-in flex-col overflow-y-auto rounded-2xl border border-paper-300 bg-white p-3.5 shadow-lift"
      >
        {/* Header */}
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <span className="truncate text-[calc(14.5px*var(--fs))] font-semibold text-ink-900">
              {kind === "routine"
                ? "새 루틴"
                : kind === "record"
                  ? "새 기록"
                  : projectObj
                    ? projectObj.title
                    : kind === "event"
                      ? "새 일정"
                      : "새 할 일"}
            </span>
            {kind !== "routine" && dateLabel ? (
              <span className="flex-none text-[calc(12.5px*var(--fs))] tabular-nums text-ink-400">
                {dateLabel}
                {startTime ? ` ${startTime}` : ""}
              </span>
            ) : null}
          </div>
          <div className="flex flex-none items-center gap-1.5">
            {kind !== "record" ? (
              <button
                type="button"
                onClick={openFull}
                className="rounded-full px-2 py-0.5 text-[calc(12px*var(--fs))] text-ink-400 transition hover:bg-paper-100 hover:text-ink-800"
              >
                자세히
              </button>
            ) : null}
            <button
              type="button"
              disabled={!title.trim() || busy}
              onClick={() => void save(false)}
              className="btn-primary btn-xs px-3 disabled:opacity-40"
            >
              {busy ? progressText || "저장…" : "저장"}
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
                : kind === "record"
                  ? "오늘의 기록 제목 (Enter 저장)"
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

          {/* Date / Time / Category / Project — A105: 아이폰 사파리엔 지우기 버튼이 없어 ×로 직접 비웁니다. */}
          <div className="grid grid-cols-2 gap-2">
            {kind !== "routine" ? (
              <span className="relative block">
                <input
                  type="date"
                  aria-label={kind === "task" ? "진행일" : "날짜"}
                  value={date}
                  onChange={(event) => setDate(event.target.value)}
                  className="input h-8 w-full pr-7 text-[calc(13px*var(--fs))] tabular-nums"
                />
                {date ? (
                  <button
                    type="button"
                    data-quick-clear="date"
                    aria-label={kind === "task" ? "진행일 비우기" : "날짜 비우기"}
                    title={kind === "task" ? "진행일 비우기" : "날짜 비우기"}
                    onClick={() => setDate("")}
                    className="absolute right-1 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-[calc(14px*var(--fs))] leading-none text-ink-400 transition hover:bg-paper-200 hover:text-ink-800"
                  >
                    ×
                  </button>
                ) : null}
              </span>
            ) : null}
            {kind === "event" || kind === "task" ? (
              <span className="relative block">
                <input
                  type="time"
                  aria-label="시작 시각"
                  value={startTime}
                  onChange={(event) => setStartTime(event.target.value)}
                  className="input h-8 w-full pr-7 text-[calc(13px*var(--fs))] tabular-nums"
                />
                {startTime ? (
                  <button
                    type="button"
                    data-quick-clear="time"
                    aria-label="시작 시각 비우기"
                    title="시작 시각 비우기"
                    onClick={() => setStartTime("")}
                    className="absolute right-1 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-[calc(14px*var(--fs))] leading-none text-ink-400 transition hover:bg-paper-200 hover:text-ink-800"
                  >
                    ×
                  </button>
                ) : null}
              </span>
            ) : null}
            {kind !== "record" ? (
              <select
                aria-label="분류"
                value={category}
                onChange={(event) => {
                  setCategoryTouched(true);
                  setCategory(event.target.value);
                }}
                className="input h-8 text-[calc(13px*var(--fs))]"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            ) : null}
            {kind !== "routine" ? (
              <select
                aria-label="프로젝트"
                value={projectId}
                onChange={(event) => {
                  const nextId = event.target.value;
                  setProjectId(nextId);
                  if (!categoryTouched) {
                    const picked = projects.find((p) => p.id === nextId);
                    if (picked) setCategory(picked.category as TaskCategory);
                  }
                }}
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
              <span className="w-10 flex-none">마감일</span>
              <span className="relative block flex-1">
                <input
                  type="date"
                  aria-label="마감일"
                  value={due}
                  onChange={(event) => setDue(event.target.value)}
                  className="input h-8 w-full pr-7 text-[calc(13px*var(--fs))] tabular-nums"
                />
                {due ? (
                  <button
                    type="button"
                    data-quick-clear="due"
                    aria-label="마감일 비우기"
                    title="마감일 비우기"
                    onClick={(event) => {
                      event.preventDefault();
                      setDue("");
                    }}
                    className="absolute right-1 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-[calc(14px*var(--fs))] leading-none text-ink-400 transition hover:bg-paper-200 hover:text-ink-800"
                  >
                    ×
                  </button>
                ) : null}
              </span>
            </label>
          ) : null}

          {/* Quick reminders (event & task) */}
          {(kind === "event" || kind === "task") && settings.reminderPresets.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1">
              <BellIcon size={12} className="mr-0.5 flex-none text-ink-400" />
              {settings.reminderPresets.map((preset) => {
                const needsTime = preset.kind === "before" && !timeAvailable;
                const active = selectedPresetIds.includes(preset.id);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => togglePreset(preset.id, needsTime)}
                    className={cn(
                      "rounded-full border px-2 py-0.5 text-[calc(11.5px*var(--fs))] transition",
                      active
                        ? "border-amber-500 bg-amber-500 font-medium text-white"
                        : needsTime
                          ? "border-dashed border-paper-300 bg-paper-50/60 text-ink-300"
                          : "border-paper-300 bg-white text-ink-600 hover:border-ink-400",
                    )}
                  >
                    {formatReminderPresetLabel(preset)}
                  </button>
                );
              })}
            </div>
          ) : null}

          {/* Recurrence (반복) */}
          {kind === "event" || kind === "task" ? (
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

          {/* Priority Tags (Task) & Custom Tag (Task/Event/Record) */}
          {kind === "task" ? (
            <div className="space-y-1">
              <p className="text-[calc(12px*var(--fs))] font-medium text-ink-500">우선순위</p>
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

          {kind !== "routine" ? (
            <input
              value={customTag}
              onChange={(event) => setCustomTag(event.target.value)}
              placeholder="+ 새 태그 (선택, 예: 확인필요)"
              className="input h-7 w-full text-[calc(12.5px*var(--fs))]"
            />
          ) : null}
        </div>

        {/* Bottom switcher: 할 일 / 일정 / 기록 / 루틴 */}
        <div className="mt-3 flex gap-1 rounded-xl border border-paper-300 bg-paper-50 p-0.5">
          {(
            [
              { value: "task", label: "할 일" },
              { value: "event", label: "일정" },
              { value: "record", label: "기록" },
              { value: "routine", label: "루틴" },
            ] as { value: QuickAddKind; label: string }[]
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
