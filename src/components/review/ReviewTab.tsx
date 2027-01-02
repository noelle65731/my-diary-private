"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useData } from "@/state/store";
import { useUi, useTabReset } from "@/state/ui";
import { useCategoryOptions } from "@/state/categories";
import { useCategoryColors } from "@/state/category-colors";
import { useReviews, readLastReviewType, writeLastReviewType } from "@/state/reviews";
import { TaskDetail } from "@/components/detail/TaskDetail";
import { EventDetail } from "@/components/detail/EventDetail";
import { ReviewExportModal } from "@/components/review/ReviewExportModal";
import { Modal, Segmented, Switch } from "@/components/common/primitives";
import { taskTone } from "@/components/common/tone";
import {
  ArrowUpRightIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  ChevronUpIcon,
  CopyIcon,
  PaletteIcon,
  PinIcon,
  PlusIcon,
  SettingsIcon,
  XIcon,
} from "@/components/icons";
import { PASTELS, type PastelKey } from "@/components/common/pastels";
import {
  REVIEW_MOODS,
  aggregateReviewData,
  createEmptyReview,
  moodEmoji,
  reviewRangeFor,
  weeksOverlappingMonth,
  type ImprovementItem,
  type ReviewMood,
  type ReviewPeriodType,
  type ReviewRecord,
  type ReviewSortBy,
  type ReviewTaskSummary,
} from "@/lib/review";
import { doneDateFor, formatShort, localDayOf, taskPeriodLabel, todayISO, weekdayKo } from "@/lib/date";
import { cn, uid } from "@/lib/utils";
import { useTodayISO } from "@/lib/use-today";

type QuadKey = "completed" | "inProgress" | "improved" | "nextSteps";
const QUAD_COLORS_KEY = "my-diary:review-quad-colors:v1";

function readQuadColors(): Partial<Record<QuadKey, PastelKey>> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(QUAD_COLORS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const validKeys = new Set<string>(PASTELS.map((p) => p.key));
    const out: Partial<Record<QuadKey, PastelKey>> = {};
    for (const k of ["completed", "inProgress", "improved", "nextSteps"] as QuadKey[]) {
      const v = parsed[k];
      if (typeof v === "string" && validKeys.has(v)) out[k] = v as PastelKey;
    }
    return out;
  } catch {
    return {};
  }
}

function quadTokens(custom: PastelKey | undefined, fallbackSlot: 1 | 2 | 3 | 4) {
  if (custom) {
    const n = custom.slice(1); // "c1" -> "1"
    return {
      bg: `var(--pal-${n}-soft)`,
      border: `var(--pal-${n}-line)`,
      dot: `var(--pal-${n})`,
      pill: `var(--pal-${n}-soft)`,
      pillText: `var(--pal-${n}-text)`,
    };
  }
  return {
    bg: `var(--rev-q${fallbackSlot}-bg)`,
    border: `var(--rev-q${fallbackSlot}-border)`,
    dot: `var(--rev-q${fallbackSlot}-dot)`,
    pill: `var(--rev-q${fallbackSlot}-pill)`,
    pillText: `var(--rev-q${fallbackSlot}-pill-text)`,
  };
}

function AutoTextarea({
  value,
  onChange,
  placeholder,
  disabled,
  ariaLabel,
  minRows = 2,
  className,
}: {
  value: string;
  onChange: (next: string) => void;
  placeholder: string;
  disabled?: boolean;
  ariaLabel: string;
  minRows?: number;
  className?: string;
}) {
  const ref = useRef<HTMLTextAreaElement | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.max(el.scrollHeight, minRows * 24 + 16)}px`;
  }, [value, minRows]);

  return (
    <textarea
      ref={ref}
      rows={minRows}
      value={value}
      disabled={disabled}
      aria-label={ariaLabel}
      placeholder={placeholder}
      onChange={(event) => onChange(event.target.value)}
      className={cn(
        "w-full resize-none overflow-hidden rounded-xl border border-paper-300 bg-white/75 px-3 py-2 text-[calc(14px*var(--fs))] leading-relaxed text-ink-800 outline-none transition placeholder:text-ink-400 focus:border-ink-500 focus:bg-white disabled:bg-white/50 disabled:text-ink-500",
        className,
      )}
    />
  );
}

export function ReviewTab() {
  /** A122: 자정이 지나면 회고의 오늘 기준을 다시 잡습니다. */
  const today = useTodayISO();
  const { data, create, update } = useData();
  const { notify } = useUi();
  const categories = useCategoryOptions();
  const categoryColor = useCategoryColors();
  const {
    reviews,
    archiveList,
    prefsByType,
    saveStatus,
    saveReview,
    retrySave,
    syncKeyFromNotion,
    updatePrefs,
    resetPrefs,
  } = useReviews();

  const [periodType, setPeriodType] = useState<ReviewPeriodType>("weekly");
  const [cursor, setCursor] = useState<string>(todayISO());
  const [filterProjectId, setFilterProjectId] = useState<string | null>(null);
  const [filterCategories, setFilterCategories] = useState<string[]>([]);
  const [expanded, setExpanded] = useState<Record<"completed" | "inProgress" | "nextSteps", boolean>>({
    completed: false,
    inProgress: false,
    nextSteps: false,
  });
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  /** A120: 모바일(<sm) 헤더를 2~3줄로 줄이기 위한 도구 더보기 시트 */
  const [moreOpen, setMoreOpen] = useState(false);
  const [prevPlanOpen, setPrevPlanOpen] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");
  const [manualTitle, setManualTitle] = useState("");
  const [openTaskId, setOpenTaskId] = useState<string | null>(null);
  const [openEventId, setOpenEventId] = useState<string | null>(null);
  const [confirmUnfinalize, setConfirmUnfinalize] = useState(false);
  const [quadColors, setQuadColors] = useState<Partial<Record<QuadKey, PastelKey>>>({});
  const [lastQuadColor, setLastQuadColor] = useState<PastelKey | null>(null);
  const [colorPickerFor, setColorPickerFor] = useState<QuadKey | null>(null);

  useEffect(() => {
    const loaded = readQuadColors();
    setQuadColors(loaded);
    const first = loaded.completed ?? loaded.inProgress ?? loaded.improved ?? loaded.nextSteps ?? null;
    setLastQuadColor(first);
  }, []);

  /* A145: 설정·칸 색깔·내보내기 팝오버 Escape 닫기 */
  useEffect(() => {
    if (!settingsOpen && !colorPickerFor && !exportOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setSettingsOpen(false);
      setColorPickerFor(null);
      setExportOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [settingsOpen, colorPickerFor, exportOpen]);

  const setQuadColor = (key: QuadKey, color: PastelKey | null) => {
    setQuadColors((current) => {
      const next = { ...current };
      if (!color) delete next[key];
      else next[key] = color;
      try {
        window.localStorage.setItem(QUAD_COLORS_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      setLastQuadColor(
        color ?? next.completed ?? next.inProgress ?? next.improved ?? next.nextSteps ?? null,
      );
      return next;
    });
    setColorPickerFor(null);
  };

  const renderQuadPalette = (key: QuadKey) => {
    const chosen = quadColors[key] ?? null;
    const open = colorPickerFor === key;
    return (
      <div className="relative print:hidden">
        <button
          type="button"
          data-review-quad-palette={key}
          onClick={() => setColorPickerFor((cur) => (cur === key ? null : key))}
          aria-expanded={open}
          aria-label="칸 색깔 설정"
          title="이 칸 색깔 바꾸기"
          className={cn(
            "flex h-6 w-6 items-center justify-center rounded-full transition",
            open ? "bg-ink-900 text-white" : "text-ink-400 hover:bg-white/70 hover:text-ink-800",
          )}
        >
          <PaletteIcon size={12} />
        </button>
        {open ? (
          <div
            role="dialog"
            aria-label="칸 색깔 선택"
            className="absolute right-0 top-full z-30 mt-1.5 w-52 rounded-xl border border-paper-300 bg-white p-2 shadow-lift"
          >
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-[calc(12px*var(--fs))] font-medium text-ink-600">칸 색깔</span>
              <button
                type="button"
                onClick={() => setQuadColor(key, null)}
                className="rounded-full px-1.5 py-0.5 text-[calc(11.5px*var(--fs))] text-ink-400 hover:bg-paper-200 hover:text-ink-800"
              >
                기본색
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {PASTELS.map((pastel) => {
                const active = chosen === pastel.key;
                return (
                  <button
                    key={pastel.key}
                    type="button"
                    onClick={() => setQuadColor(key, pastel.key)}
                    aria-label={pastel.label}
                    aria-pressed={active}
                    title={pastel.label}
                    className={cn(
                      "h-5 w-5 rounded-full border border-black/10 transition",
                      pastel.dot,
                      active ? "ring-2 ring-ink-900 ring-offset-1" : "hover:scale-110",
                    )}
                  />
                );
              })}
            </div>
          </div>
        ) : null}
      </div>
    );
  };

  const q1 = quadTokens(quadColors.completed, 1);
  const q2 = quadTokens(quadColors.inProgress, 2);
  const q3 = quadTokens(quadColors.improved, 3);
  const q4 = quadTokens(quadColors.nextSteps, 4);
  const memoTone = lastQuadColor
    ? { bg: `var(--pal-${lastQuadColor.slice(1)}-soft)`, border: `var(--pal-${lastQuadColor.slice(1)}-line)` }
    : { bg: "var(--pal-3-soft)", border: "var(--pal-3-line)" };

  // Restore last selected view mode (weekly vs monthly)
  useEffect(() => {
    setPeriodType(readLastReviewType());
  }, []);

  const switchPeriodType = (next: ReviewPeriodType) => {
    setPeriodType(next);
    writeLastReviewType(next);
    setExpanded({ completed: false, inProgress: false, nextSteps: false });
    setConfirmUnfinalize(false);
  };

  useTabReset("review", () => {
    /* A122: 재탭(더블탭) — 오늘 + 프로젝트/분류 필터를 초기화합니다. */
    setCursor(today);
    setFilterProjectId(null);
    setFilterCategories([]);
    setExpanded({ completed: false, inProgress: false, nextSteps: false });
  });

  const range = useMemo(() => reviewRangeFor(periodType, cursor), [periodType, cursor]);
  const prevRange = useMemo(() => reviewRangeFor(periodType, range.prevCursor), [periodType, range.prevCursor]);
  const prefs = prefsByType[periodType];

  // Hydrate current & previous review from Notion if present
  useEffect(() => {
    void syncKeyFromNotion(range.reviewKey);
    void syncKeyFromNotion(prevRange.reviewKey);
  }, [prevRange.reviewKey, range.reviewKey, syncKeyFromNotion]);

  const record: ReviewRecord = useMemo(
    () => reviews[range.reviewKey] ?? createEmptyReview(periodType, range.periodStart, range.periodEnd),
    [periodType, range.periodEnd, range.periodStart, range.reviewKey, reviews],
  );
  const prevRecord = reviews[prevRange.reviewKey] ?? null;
  const isFinalized = record.status === "finalized" && Boolean(record.snapshot);

  const liveAgg = useMemo(
    () =>
      aggregateReviewData({
        allProjects: data.projects,
        allEvents: data.calendar,
        allRoutines: data.routines,
        periodStart: range.periodStart,
        periodEnd: range.periodEnd,
        nextStart: range.nextStart,
        nextEnd: range.nextEnd,
        prefs,
        filterProjectId,
        filterCategories,
        pinnedTaskIds: record.pinnedTaskIds,
        improvementCount: record.improvementItems.length,
        isFinalized,
      }),
    [
      data.calendar,
      data.projects,
      data.routines,
      filterCategories,
      filterProjectId,
      isFinalized,
      prefs,
      range.nextEnd,
      range.nextStart,
      range.periodEnd,
      range.periodStart,
      record.improvementItems.length,
      record.pinnedTaskIds,
    ],
  );

  const completed = isFinalized && record.snapshot ? record.snapshot.completed : liveAgg.completed;
  const inProgress = isFinalized && record.snapshot ? record.snapshot.inProgress : liveAgg.inProgress;
  const nextSteps = isFinalized && record.snapshot ? record.snapshot.nextSteps : liveAgg.nextSteps;
  const stats = isFinalized && record.snapshot ? record.snapshot.stats : liveAgg.stats;

  const projects = useMemo(
    () => data.projects.filter((item) => item.kind === "프로젝트" && !item.trash),
    [data.projects],
  );
  const existingTaskIds = useMemo(() => new Set(data.projects.filter((t) => !t.trash).map((t) => t.id)), [data.projects]);
  const existingEventIds = useMemo(() => new Set(data.calendar.filter((e) => !e.trash).map((e) => e.id)), [data.calendar]);

  const patchRecord = (patch: Partial<ReviewRecord>, immediate = false) => {
    if (isFinalized && patch.status !== "live") return;
    saveReview({ ...record, ...patch }, immediate);
  };

  const togglePin = (taskId: string) => {
    if (isFinalized) return;
    const has = record.pinnedTaskIds.includes(taskId);
    const nextPinned = has
      ? record.pinnedTaskIds.filter((id) => id !== taskId)
      : [taskId, ...record.pinnedTaskIds];
    patchRecord({ pinnedTaskIds: nextPinned }, true);
  };

  const toggleImprovementTask = (task: ReviewTaskSummary) => {
    if (isFinalized) return;
    const exists = record.improvementItems.some((item) => item.sourceTaskId === task.id);
    if (exists) {
      patchRecord(
        { improvementItems: record.improvementItems.filter((item) => item.sourceTaskId !== task.id) },
        true,
      );
      return;
    }
    const nextItem: ImprovementItem = {
      id: uid("imp"),
      sourceTaskId: task.id,
      title: task.title,
      comment: "",
      createdAt: new Date().toISOString(),
    };
    patchRecord({ improvementItems: [...record.improvementItems, nextItem] }, true);
  };

  const addManualImprovement = () => {
    if (isFinalized || !manualTitle.trim()) return;
    const nextItem: ImprovementItem = {
      id: uid("imp"),
      sourceTaskId: null,
      title: manualTitle.trim(),
      comment: "",
      createdAt: new Date().toISOString(),
    };
    patchRecord({ improvementItems: [...record.improvementItems, nextItem] }, true);
    setManualTitle("");
  };

  const updateImprovementComment = (id: string, comment: string) => {
    patchRecord({
      improvementItems: record.improvementItems.map((item) => (item.id === id ? { ...item, comment } : item)),
    });
  };

  const removeImprovement = (id: string) => {
    if (isFinalized) return;
    patchRecord(
      { improvementItems: record.improvementItems.filter((item) => item.id !== id) },
      true,
    );
  };

  /** Optional 1-click manual promotion of an improvement item into a Next Period task. */
  const promoteImprovementToNextTask = async (item: ImprovementItem) => {
    const created = await create("projects", {
      title: item.title,
      kind: "할 일",
      category: filterCategories[0] ?? "개인",
      status: "미완료",
      date: range.nextStart,
      memo: item.comment.trim() ? `[회고 개선에서 추가] ${item.comment.trim()}` : "[회고 개선에서 추가]",
      projectIds: filterProjectId ? [filterProjectId] : [],
    });
    if (created) {
      notify(`'${item.title}'을(를) 다음 기간(${formatShort(range.nextStart)}) 할 일로 추가했습니다`, "success");
    }
  };

  const finalizeReview = () => {
    const now = new Date().toISOString();
    saveReview(
      {
        ...record,
        status: "finalized",
        finalizedAt: now,
        snapshot: {
          completed,
          inProgress,
          nextSteps,
          stats,
          filterProjectId,
          filterCategories: [...filterCategories],
          finalizedAt: now,
        },
      },
      true,
    );
    notify("회고를 확정하고 스냅샷을 저장했습니다", "success");
  };

  const unfinalizeReview = () => {
    saveReview(
      {
        ...record,
        status: "live",
        finalizedAt: null,
        snapshot: null,
      },
      true,
    );
    setConfirmUnfinalize(false);
    notify("확정을 해제해 실시간 회고로 돌아왔습니다");
  };

  const toggleCategoryFilter = (cat: string) => {
    setFilterCategories((cur) => (cur.includes(cat) ? cur.filter((c) => c !== cat) : [...cur, cat]));
  };

  const sliceFor = <T,>(items: T[], key: "completed" | "inProgress" | "nextSteps"): { visible: T[]; hidden: number } => {
    const limit = prefs.limitPerSection;
    if (limit <= 0 || expanded[key] || items.length <= limit) return { visible: items, hidden: 0 };
    return { visible: items.slice(0, limit), hidden: items.length - limit };
  };

  const completedView = sliceFor(completed, "completed");
  const inProgressView = sliceFor(inProgress, "inProgress");
  const nextStepsView = sliceFor(nextSteps, "nextSteps");

  const pickerCandidates = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    return liveAgg.periodAllTasks.filter((t) => !q || t.title.toLowerCase().includes(q));
  }, [liveAgg.periodAllTasks, pickerQuery]);

  // Monthly view: overlapping weekly reviews
  const overlappingWeeks = useMemo(
    () => (periodType === "monthly" ? weeksOverlappingMonth(range.periodStart.slice(0, 7)) : []),
    [periodType, range.periodStart],
  );

  useEffect(() => {
    if (periodType !== "monthly") return;
    for (const w of overlappingWeeks) void syncKeyFromNotion(w.reviewKey);
  }, [overlappingWeeks, periodType, syncKeyFromNotion]);

  const importWeeklyMemoToMonthly = (weekTitle: string, text: string) => {
    if (isFinalized || !text.trim()) return;
    const addition = `[${weekTitle}]\n${text.trim()}`;
    const nextMemo = record.freeMemo.trim() ? `${record.freeMemo.trim()}\n\n${addition}` : addition;
    patchRecord({ freeMemo: nextMemo }, true);
    notify(`${weekTitle} 메모를 월간 자유 메모에 이어 붙였습니다`, "success");
  };

  const renderTaskRow = (
    item: ReviewTaskSummary,
    section: "completed" | "inProgress" | "nextSteps",
  ) => {
    const pinned = record.pinnedTaskIds.includes(item.id);
    const exists = item.isEvent ? existingEventIds.has(item.id) : existingTaskIds.has(item.id);
    const tone = categoryColor.toneOf(item.category, taskTone(item.category));
    /* A63: 할 일은 시작일~마감일을 기간으로 적습니다(회고 요약에는 시각이 없습니다). */
    const displayPeriod = taskPeriodLabel(item, { weekday: false });

    return (
      <li
        key={item.id}
        data-review-task={item.id}
        className={cn(
          "group flex items-start gap-2 rounded-xl px-2 py-1.5 transition hover:bg-white/75",
          section === "completed" && pinned && "bg-white/85 ring-1 ring-amber-300/70",
        )}
      >
        {section === "inProgress" && !isFinalized && exists ? (
          <button
            type="button"
            onClick={() =>
              item.isEvent
                ? void update("calendar", item.id, { done: true })
                : void update("projects", item.id, {
                    status: "완료",
                    doneAt: doneDateFor(item as unknown as { date?: string | null; due?: string | null }),
                  })
            }
            title="완료 처리"
            aria-label={`${item.title} 완료 처리`}
            className="mt-1 flex h-4 w-4 flex-none items-center justify-center rounded border border-ink-300 text-transparent transition hover:border-sage-500 hover:text-sage-500"
          >
            <CheckIcon size={10} />
          </button>
        ) : section === "completed" ? (
          <span className="mt-1 flex h-4 w-4 flex-none items-center justify-center rounded bg-sage-400 text-white">
            <CheckIcon size={10} />
          </span>
        ) : (
          <span className="mt-2 h-1.5 w-1.5 flex-none rounded-full bg-ink-300" />
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            {exists ? (
              <button
                type="button"
                onClick={() => (item.isEvent ? setOpenEventId(item.id) : setOpenTaskId(item.id))}
                className="min-w-0 truncate text-left text-[calc(14px*var(--fs))] font-medium text-ink-800 hover:text-ink-950 hover:underline"
              >
                {item.title}
              </button>
            ) : (
              <span className="min-w-0 truncate text-[calc(14px*var(--fs))] text-ink-500">
                {item.title} <span className="text-[calc(11.5px*var(--fs))] text-ink-400">(원본 삭제됨)</span>
              </span>
            )}
            {item.isEvent ? (
              <span className="flex-none rounded bg-white/80 px-1 py-[1px] text-[calc(11px*var(--fs))] font-medium text-ink-500 ring-1 ring-paper-300">
                일정
              </span>
            ) : null}
            {item.isCarryover ? (
              <span className="flex-none rounded bg-amber-100 px-1 py-[1px] text-[calc(11px*var(--fs))] font-medium text-amber-700">
                이월
              </span>
            ) : null}
            {item.urgent || item.important ? (
              <span className="flex-none rounded bg-rose-50 px-1 py-[1px] text-[calc(11px*var(--fs))] font-medium text-rose-600">
                {item.urgent && item.important ? "꼭" : item.urgent ? "긴급" : "중요"}
              </span>
            ) : null}
          </div>

          <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[calc(12px*var(--fs))] text-ink-400">
            {item.projectTitle ? (
              <span className="rounded bg-paper-200/80 px-1.5 py-[0.5px] text-ink-600">{item.projectTitle}</span>
            ) : null}
            <span className={cn("rounded px-1.5 py-[0.5px]", tone.soft, tone.text)}>{item.category}</span>
            {displayPeriod ? <span className="tabular-nums">{displayPeriod}</span> : null}
            {section === "completed" && item.doneAt && item.doneAt !== item.date ? (
              <span className="tabular-nums text-sage-600">완료 {formatShort(item.doneAt)}</span>
            ) : null}
            {section === "inProgress" && item.status === "대기 중" ? (
              <span className="text-amber-600">대기 중</span>
            ) : null}
          </div>
        </div>

        {section === "completed" && !isFinalized ? (
          <button
            type="button"
            data-review-pin={item.id}
            onClick={() => togglePin(item.id)}
            aria-pressed={pinned}
            title={pinned ? "핵심 성과 고정 해제" : "핵심 성과로 상단 고정"}
            className={cn(
              "mt-0.5 flex h-6 w-6 flex-none items-center justify-center rounded-full transition",
              pinned ? "bg-amber-100 text-amber-600" : "text-ink-300 opacity-60 hover:bg-paper-200 hover:text-ink-700 hover:opacity-100",
            )}
          >
            <PinIcon size={12} />
          </button>
        ) : null}
      </li>
    );
  };

  /** A120: 필터 바(프로젝트 + 분류) — 데스크톱은 그대로, 모바일은 ⋯ 시트 안에 표시 */
  const reviewFilterBody = (
    <div className="flex flex-wrap items-center gap-1.5">
          <select
            aria-label="프로젝트 필터"
            value={filterProjectId ?? ""}
            onChange={(event) => setFilterProjectId(event.target.value || null)}
            className="rounded-full border border-paper-300 bg-white px-2.5 py-1 text-[calc(13px*var(--fs))] text-ink-700 outline-none"
          >
            <option value="">전체 프로젝트</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={() => setFilterCategories([])}
            className={cn(
              "rounded-full px-2.5 py-1 text-[calc(13px*var(--fs))] font-medium transition",
              filterCategories.length === 0 ? "bg-ink-900 text-white" : "bg-paper-200 text-ink-600 hover:bg-paper-300",
            )}
          >
            전체 분류
          </button>
          {categories.map((cat) => {
            const active = filterCategories.includes(cat);
            return (
              <button
                key={cat}
                type="button"
                onClick={() => toggleCategoryFilter(cat)}
                className={cn(
                  "rounded-full px-2.5 py-1 text-[calc(13px*var(--fs))] font-medium transition",
                  active ? "bg-ink-900 text-white" : "bg-paper-200 text-ink-600 hover:bg-paper-300",
                )}
              >
                {cat}
              </button>
            );
          })}
    </div>
  );

  /** A120: 회고 설정 내용 — 데스크톱 팝오버와 모바일 ⋯ 시트가 같은 내용을 씁니다. */
  const reviewSettingsBody = (
    <>
                <div className="flex items-center justify-between">
                  <p className="text-[calc(13.5px*var(--fs))] font-semibold text-ink-900">
                    {periodType === "weekly" ? "주간" : "월간"} 회고 설정
                  </p>
                  <button
                    type="button"
                    onClick={() => resetPrefs(periodType)}
                    className="text-[calc(12px*var(--fs))] text-ink-400 hover:text-ink-800"
                  >
                    초기화
                  </button>
                </div>

                <div>
                  <p className="mb-1 text-[calc(12.5px*var(--fs))] text-ink-500">레이아웃</p>
                  <Segmented<"grid" | "list">
                    value={prefs.layout}
                    onChange={(layout) => updatePrefs(periodType, { layout })}
                    size="sm"
                    options={[
                      { value: "grid", label: "2×2 4분면" },
                      { value: "list", label: "세로 목록" },
                    ]}
                  />
                </div>

                <div>
                  <p className="mb-1 text-[calc(12.5px*var(--fs))] text-ink-500">영역별 기본 표시 개수</p>
                  <div className="flex flex-wrap gap-1">
                    {[
                      { value: 5, label: "5개" },
                      { value: 10, label: "10개" },
                      { value: 20, label: "20개" },
                      { value: 0, label: "전체" },
                    ].map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => updatePrefs(periodType, { limitPerSection: opt.value })}
                        className={cn(
                          "rounded-full px-2.5 py-0.5 text-[calc(12.5px*var(--fs))]",
                          prefs.limitPerSection === opt.value
                            ? "bg-ink-900 text-white"
                            : "bg-paper-200 text-ink-600 hover:bg-paper-300",
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="mb-1 text-[calc(12.5px*var(--fs))] text-ink-500">정렬 방식</p>
                  <select
                    value={prefs.sortBy}
                    onChange={(event) => updatePrefs(periodType, { sortBy: event.target.value as ReviewSortBy })}
                    className="input h-8 w-full py-0 text-[calc(13px*var(--fs))]"
                  >
                    <option value="date-asc">날짜 오름차순</option>
                    <option value="date-desc">날짜 내림차순</option>
                    <option value="done-desc">최근 완료일순</option>
                    <option value="due-asc">마감일 임박순</option>
                    <option value="priority">우선순위순</option>
                  </select>
                </div>

                <div className="space-y-1.5 border-t border-paper-200 pt-2">
                  {(
                    [
                      ["includeCarryover", "이전 기간 시작 전·진행 중 이월 업무 포함"],
                      ["excludeRoutines", "반복 업무(루틴) 제외"],
                      ["showNextCompleted", "다음 기간 완료된 업무도 표시"],
                    ] as const
                  ).map(([key, label]) => (
                    <label key={key} className="flex cursor-pointer items-center gap-2 text-[calc(13px*var(--fs))] text-ink-700">
                      <input
                        type="checkbox"
                        checked={Boolean(prefs[key])}
                        onChange={() => updatePrefs(periodType, { [key]: !prefs[key] })}
                        className="h-3.5 w-3.5 accent-ink-900"
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
    </>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 pb-8" data-review-tab="true">
      {/* ── 상단 컨트롤 바 ── */}
      <div className="flex flex-wrap items-center gap-2 print:hidden">
        <Segmented<ReviewPeriodType>
          value={periodType}
          onChange={switchPeriodType}
          size="sm"
          className="order-1 sm:order-none"
          options={[
            { value: "weekly", label: "주간" },
            { value: "monthly", label: "월간" },
          ]}
        />

        <div className="order-2 flex items-center gap-0.5 rounded-full bg-paper-200 p-0.5 sm:order-none">
          <button
            type="button"
            data-review-prev="true"
            onClick={() => setCursor(range.prevCursor)}
            className="icon-btn h-7 w-7"
            aria-label={periodType === "weekly" ? "이전 주" : "이전 달"}
          >
            <ChevronLeftIcon size={14} />
          </button>
          <button
            type="button"
            data-review-today="true"
            onClick={() => setCursor(today)}
            className="px-2 py-1 text-[calc(13.5px*var(--fs))] font-medium text-ink-700 hover:text-ink-900"
          >
            {periodType === "weekly" ? "이번 주" : "이번 달"}
          </button>
          <button
            type="button"
            data-review-next="true"
            onClick={() => setCursor(range.nextCursor)}
            className="icon-btn h-7 w-7"
            aria-label={periodType === "weekly" ? "다음 주" : "다음 달"}
          >
            <ChevronRightIcon size={14} />
          </button>
        </div>

        <div className="order-4 flex min-w-0 items-baseline gap-1.5 sm:order-none sm:flex-none">
          <h1 className="truncate text-[calc(18px*var(--fs))] font-semibold tracking-tight text-ink-900" data-review-title="true">
            {range.title}
          </h1>
          <span className="hidden text-[calc(13px*var(--fs))] tabular-nums text-ink-400 sm:inline">{range.rangeLabel}</span>
        </div>

        {/* 직접 날짜/월 선택 */}
        {periodType === "weekly" ? (
          <input
            type="date"
            aria-label="날짜로 주차 선택"
            value={cursor}
            onChange={(event) => event.target.value && setCursor(event.target.value)}
            className="order-5 rounded-lg bg-paper-200 px-2 py-1 text-[calc(12.5px*var(--fs))] tabular-nums text-ink-700 outline-none focus:bg-white focus:ring-1 focus:ring-ink-400 sm:order-none"
          />
        ) : (
          <input
            type="month"
            aria-label="연도 및 월 선택"
            value={cursor.slice(0, 7)}
            onChange={(event) => event.target.value && setCursor(`${event.target.value}-01`)}
            className="order-5 rounded-lg bg-paper-200 px-2 py-1 text-[calc(12.5px*var(--fs))] tabular-nums text-ink-700 outline-none focus:bg-white focus:ring-1 focus:ring-ink-400 sm:order-none"
          />
        )}

        {/* 우측 도구: 저장 상태 · 컨디션 · 아카이브 · 확정 · 내보내기 · 설정 */}
        <div className="order-3 ml-auto flex flex-wrap items-center gap-1.5 sm:order-none">
          {saveStatus === "saving" ? (
            <span className="hidden text-[calc(12px*var(--fs))] text-ink-400 sm:inline">저장 중…</span>
          ) : saveStatus === "saved" ? (
            <span className="hidden text-[calc(12px*var(--fs))] text-sage-600 sm:inline">저장 완료</span>
          ) : saveStatus === "error" ? (
            <button
              type="button"
              onClick={retrySave}
              className="hidden rounded-full bg-rose-50 px-2 py-0.5 text-[calc(12px*var(--fs))] font-medium text-rose-600 hover:bg-rose-100 sm:inline-flex"
            >
              저장 실패 · 재시도
            </button>
          ) : null}

          {/* 일정 함께 보기 ON/OFF 슬라이드 토글 */}
          <button
            type="button"
            data-review-events-toggle="true"
            onClick={() => updatePrefs(periodType, { includeEvents: !prefs.includeEvents })}
            aria-pressed={prefs.includeEvents}
            aria-label={prefs.includeEvents ? "일정 함께 보기 끄기" : "일정 함께 보기 켜기"}
            title="켜면 캘린더 일정도 회고에 함께 불러옵니다"
            className={cn(
              "hidden h-7 items-center gap-1.5 rounded-full px-2.5 text-[calc(13px*var(--fs))] font-medium transition sm:inline-flex",
              prefs.includeEvents
                ? "bg-ink-900 text-white"
                : "bg-paper-200 text-ink-600 hover:bg-paper-300/70 hover:text-ink-900",
            )}
          >
            일정
            <span
              className={cn(
                "relative h-[16px] w-[28px] rounded-full transition",
                prefs.includeEvents ? "bg-white/30" : "bg-paper-300",
              )}
            >
              <span
                className={cn(
                  "absolute top-[2px] h-[12px] w-[12px] rounded-full bg-white transition-all",
                  prefs.includeEvents ? "left-[14px]" : "left-[2px]",
                )}
              />
            </span>
          </button>

          {/* 1클릭 컨디션 이모지 */}
          <div className="hidden items-center gap-0.5 rounded-full border border-paper-300 bg-white px-1 py-0.5 sm:flex">
            {REVIEW_MOODS.map((m) => (
              <button
                key={m.key}
                type="button"
                disabled={isFinalized}
                onClick={() => patchRecord({ mood: record.mood === m.key ? null : (m.key as ReviewMood) }, true)}
                title={`컨디션: ${m.label}`}
                aria-pressed={record.mood === m.key}
                className={cn(
                  "flex h-6 w-6 items-center justify-center rounded-full text-[calc(13px*var(--fs))] transition",
                  record.mood === m.key ? "bg-ink-900/10 ring-1 ring-ink-700" : "opacity-55 hover:opacity-100",
                )}
              >
                {m.emoji}
              </button>
            ))}
          </div>

          {/* 지난 회고 아카이브 드롭다운 */}
          <div className="relative hidden sm:block">
            <button
              type="button"
              onClick={() => {
                setArchiveOpen((o) => !o);
                setSettingsOpen(false);
              }}
              className="btn-outline btn-xs"
            >
              회고 목록 ({archiveList.length})
            </button>
            {archiveOpen ? (
              <div className="absolute right-0 top-full z-40 mt-1.5 max-h-72 w-64 overflow-y-auto rounded-2xl border border-paper-300 bg-white p-1.5 shadow-lift">
                <p className="px-2 py-1 text-[calc(12px*var(--fs))] font-medium text-ink-400">작성·확정된 회고</p>
                {archiveList.length === 0 ? (
                  <p className="px-2 py-3 text-center text-[calc(13px*var(--fs))] text-ink-400">저장된 회고가 아직 없습니다</p>
                ) : (
                  archiveList.map((item) => {
                    const info = reviewRangeFor(item.periodType, item.periodStart);
                    return (
                      <button
                        key={item.reviewKey}
                        type="button"
                        onClick={() => {
                          setPeriodType(item.periodType);
                          setCursor(item.periodStart);
                          setArchiveOpen(false);
                        }}
                        className={cn(
                          "flex w-full items-center gap-1.5 rounded-xl px-2 py-1.5 text-left text-[calc(13px*var(--fs))] transition hover:bg-paper-100",
                          item.reviewKey === range.reviewKey && "bg-paper-200/80 font-medium",
                        )}
                      >
                        <span className="w-4 text-center">{item.mood ? moodEmoji(item.mood) : "•"}</span>
                        <span className="min-w-0 flex-1 truncate text-ink-800">{info.title}</span>
                        {item.status === "finalized" ? (
                          <span className="rounded bg-sage-100 px-1 text-[calc(11px*var(--fs))] text-sage-600">확정</span>
                        ) : null}
                      </button>
                    );
                  })
                )}
              </div>
            ) : null}
          </div>

          {/* 확정 / 확정 해제 */}
          {isFinalized ? (
            confirmUnfinalize ? (
              <div className="flex items-center gap-1">
                <button type="button" onClick={unfinalizeReview} className="btn-primary btn-xs">
                  확정 해제 확인
                </button>
                <button type="button" onClick={() => setConfirmUnfinalize(false)} className="btn-ghost btn-xs">
                  취소
                </button>
              </div>
            ) : (
              <button
                type="button"
                data-review-unfinalize="true"
                onClick={() => setConfirmUnfinalize(true)}
                className="rounded-full bg-sage-100 px-2.5 py-1 text-[calc(12.5px*var(--fs))] font-medium text-sage-700 hover:bg-sage-200"
                title="확정된 스냅샷을 해제하고 실시간 편집으로 전환"
              >
                ✓ 확정됨 · 해제
              </button>
            )
          ) : (
            <button
              type="button"
              data-review-finalize="true"
              onClick={finalizeReview}
              className="btn-primary btn-xs"
              title="현재 회고 내용을 스냅샷으로 보존합니다"
            >
              회고 확정
            </button>
          )}

          {/* 내보내기 */}
          <button
            type="button"
            data-review-export="true"
            onClick={() => setExportOpen(true)}
            className="btn-outline btn-xs hidden items-center gap-1 sm:inline-flex"
          >
            <CopyIcon size={12} /> 내보내기
          </button>

          {/* 개인화 설정 */}
          <div className="relative hidden sm:block">
            <button
              type="button"
              data-review-settings="true"
              onClick={() => {
                setSettingsOpen((o) => !o);
                setArchiveOpen(false);
              }}
              aria-label="회고 화면 설정"
              className="icon-btn bg-paper-200 hover:bg-paper-300/70"
            >
              <SettingsIcon size={15} />
            </button>
            {settingsOpen ? (
              <div className="absolute right-0 top-full z-40 mt-1.5 w-72 space-y-3 rounded-2xl border border-paper-300 bg-white p-3 shadow-lift">
                {reviewSettingsBody}
              </div>
            ) : null}
          </div>
          <button
            type="button"
            data-review-more="true"
            aria-label="회고 도구 더보기"
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen(true)}
            className="icon-btn bg-paper-200 hover:bg-paper-300/70 sm:hidden"
          >
            ⋯
          </button>
        </div>
      </div>

      {/* A120: 모바일 ⋯ 시트 — 일정 · 컨디션 · 필터 · 회고 목록 · 내보내기 · 확정 · 설정 */}
      {moreOpen ? (
        <Modal open onClose={() => setMoreOpen(false)} title="회고 도구" size="sm">
          <div className="space-y-3" data-review-more-sheet="true">
            <Switch
              checked={prefs.includeEvents}
              onChange={(next) => updatePrefs(periodType, { includeEvents: next })}
              label="일정 함께 보기"
            >
              일정 함께 보기
            </Switch>
            <div className="flex items-center justify-between gap-2 rounded-xl border border-paper-300 bg-white px-3 py-2">
              <span className="flex-none text-[calc(14px*var(--fs))] text-ink-500">컨디션</span>
              <div className="flex items-center gap-1">
                {REVIEW_MOODS.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    disabled={isFinalized}
                    onClick={() => patchRecord({ mood: record.mood === m.key ? null : (m.key as ReviewMood) }, true)}
                    title={`컨디션: ${m.label}`}
                    aria-pressed={record.mood === m.key}
                    className={cn(
                      "flex h-8 w-8 items-center justify-center rounded-full text-[calc(15px*var(--fs))] transition",
                      record.mood === m.key ? "bg-ink-900/10 ring-1 ring-ink-700" : "opacity-60 hover:opacity-100",
                    )}
                  >
                    {m.emoji}
                  </button>
                ))}
              </div>
            </div>
            {!isFinalized ? reviewFilterBody : null}
            <div className="rounded-xl border border-paper-200 p-2">
              <p className="px-1 pb-1 text-[calc(12.5px*var(--fs))] font-medium text-ink-400">회고 목록 ({archiveList.length})</p>
              {archiveList.length === 0 ? (
                <p className="px-1 py-2 text-center text-[calc(13px*var(--fs))] text-ink-400">저장된 회고가 아직 없습니다</p>
              ) : (
                <div className="max-h-48 overflow-y-auto">
                  {archiveList.map((item) => {
                    const info = reviewRangeFor(item.periodType, item.periodStart);
                    return (
                      <button
                        key={item.reviewKey}
                        type="button"
                        onClick={() => {
                          setPeriodType(item.periodType);
                          setCursor(item.periodStart);
                          setMoreOpen(false);
                        }}
                        className={cn(
                          "flex w-full items-center gap-1.5 rounded-xl px-2 py-1.5 text-left text-[calc(13.5px*var(--fs))] transition hover:bg-paper-100",
                          item.reviewKey === range.reviewKey && "bg-paper-200/80 font-medium",
                        )}
                      >
                        <span className="w-4 text-center">{item.mood ? moodEmoji(item.mood) : "•"}</span>
                        <span className="min-w-0 flex-1 truncate text-ink-800">{info.title}</span>
                        {item.status === "finalized" ? (
                          <span className="rounded bg-sage-100 px-1 text-[calc(11.5px*var(--fs))] text-sage-600">확정</span>
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  setExportOpen(true);
                }}
                className="btn-outline btn-sm"
              >
                <CopyIcon size={12} /> 내보내기
              </button>
            </div>
            <div className="rounded-xl border border-paper-200 p-2">
              <p className="px-1 pb-1 text-[calc(12.5px*var(--fs))] font-medium text-ink-400">
                {periodType === "weekly" ? "주간" : "월간"} 회고 설정
              </p>
              <div className="space-y-3">{reviewSettingsBody}</div>
            </div>
          </div>
        </Modal>
      ) : null}

      {/* 인쇄용 헤더 */}
      <div className="hidden print:block">
        <h1 className="text-xl font-bold text-ink-900">
          {range.title} 회고 ({range.rangeLabel}) {record.mood ? moodEmoji(record.mood) : ""}
        </h1>
      </div>

      {/* ── 필터 바 (프로젝트 + 카테고리) — A120: 모바일은 ⋯ 시트 안 ── */}
      {!isFinalized ? <div className="hidden sm:block">{reviewFilterBody}</div> : null}

      {/* ── 상단 요약 통계 ── */}
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6" data-review-stats="true">
        {[
          { label: "완료", value: `${stats.completedCount}건`, tone: "text-sage-600" },
          {
            label: "진행 중",
            value: `${stats.inProgressCount}건`,
            sub: stats.carryoverCount > 0 ? `이월 +${stats.carryoverCount}` : undefined,
            tone: "text-amber-600",
          },
          {
            label: "완료율",
            value: stats.completionRate === null ? "-" : `${stats.completionRate}%`,
            tone: "text-ink-900",
          },
          { label: "개선 항목", value: `${stats.improvementCount}건`, tone: "text-rose-600" },
          { label: "다음 예정", value: `${stats.nextStepsCount}건`, tone: "text-blue-600" },
          { label: "루틴 체크", value: `${stats.routineCheckCount ?? 0}회`, tone: "text-ink-700" },
        ].map((stat) => (
          <div key={stat.label} data-review-stat={stat.label} className="rounded-2xl border-2 border-paper-400 bg-white px-3.5 py-2.5">
            <p className="text-[calc(12.5px*var(--fs))] text-ink-400">{stat.label}</p>
            <div className="mt-0.5 flex items-baseline gap-1.5">
              <span className={cn("text-[calc(18px*var(--fs))] font-semibold tabular-nums", stat.tone)}>
                {stat.value}
              </span>
              {stat.sub ? <span className="text-[calc(11.5px*var(--fs))] text-ink-400">{stat.sub}</span> : null}
            </div>
          </div>
        ))}
      </div>

      {/* 과거 회고 재구성 안내 / 확정 스냅샷 안내 */}
      {liveAgg.isPastReconstructed ? (
        <p className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-[calc(13px*var(--fs))] text-amber-800">
          기존 기록을 바탕으로 재구성한 회고입니다. 일부 업무의 당시 진행 상태는 실제와 다를 수 있습니다.
        </p>
      ) : null}
      {isFinalized && record.finalizedAt ? (
        <p className="rounded-xl border border-sage-200 bg-sage-50/70 px-3 py-2 text-[calc(13px*var(--fs))] text-sage-700">
          확정된 스냅샷 회고입니다 ({formatShort(localDayOf(record.finalizedAt))} 확정). 원본 업무가 바뀌어도 이 기록은 그대로 보존됩니다.
        </p>
      ) : null}

      {/* 지난 기간 Next Steps 계획 메모 참고 박스 (접이식) */}
      {prevRecord?.nextStepsComment.trim() ? (
        <div className="rounded-2xl border border-paper-300 bg-paper-100/60 px-3.5 py-2 print:hidden">
          <button
            type="button"
            onClick={() => setPrevPlanOpen((o) => !o)}
            className="flex w-full items-center justify-between text-left text-[calc(13.5px*var(--fs))] font-medium text-ink-700"
          >
            <span>📌 {prevRange.title}에 세웠던 다음 기간 계획 메모 보기</span>
            {prevPlanOpen ? <ChevronUpIcon size={14} /> : <ChevronDownIcon size={14} />}
          </button>
          {prevPlanOpen ? (
            <p className="mt-2 whitespace-pre-wrap border-t border-paper-300/70 pt-2 text-[calc(13.5px*var(--fs))] leading-relaxed text-ink-600">
              {prevRecord.nextStepsComment}
            </p>
          ) : null}
        </div>
      ) : null}

      {/* ── 4분면 (Completed / In Progress / To Be Improved / Next Steps) ── */}
      <div
        className={cn(
          "grid gap-4",
          prefs.layout === "grid" ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1",
        )}
      >
        {/* 1. Completed — 테마 세이지 틴트 */}
        <section
          className="flex flex-col gap-3 rounded-2xl border-[3px] bg-white p-4 shadow-soft"
          style={{ borderColor: q1.border }}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-[calc(15px*var(--fs))] font-semibold text-ink-900">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: q1.dot }} />
              완료 · 이번 기간 완료
            </h2>
            <div className="flex items-center gap-1">
              {renderQuadPalette("completed")}
              <span
                className="rounded-full px-2 py-0.5 text-[calc(12.5px*var(--fs))] font-medium tabular-nums"
                style={{ backgroundColor: q1.pill, color: q1.pillText }}
              >
                {completed.length}
              </span>
            </div>
          </div>

          {completedView.visible.length === 0 ? (
            <p className="rounded-xl bg-white/60 px-3 py-6 text-center text-[calc(13.5px*var(--fs))] text-ink-400">
              이번 기간 완료된 업무가 아직 없습니다.
            </p>
          ) : (
            <ul className="space-y-1">
              {completedView.visible.map((item) => renderTaskRow(item, "completed"))}
            </ul>
          )}

          {completedView.hidden > 0 ? (
            <button
              type="button"
              onClick={() => setExpanded((e) => ({ ...e, completed: true }))}
              className="btn-ghost btn-xs self-start text-ink-500"
            >
              +{completedView.hidden}개 더 보기
            </button>
          ) : expanded.completed && prefs.limitPerSection > 0 && completed.length > prefs.limitPerSection ? (
            <button
              type="button"
              onClick={() => setExpanded((e) => ({ ...e, completed: false }))}
              className="btn-ghost btn-xs self-start text-ink-500"
            >
              접기
            </button>
          ) : null}

          <div className="mt-auto pt-1">
            <AutoTextarea
              value={record.completedComment}
              disabled={isFinalized}
              ariaLabel="완료 영역 코멘트"
              placeholder="이번 기간 가장 의미 있었던 성과나 목표 달성 내용을 남겨보세요 (선택)"
              onChange={(completedComment) => patchRecord({ completedComment })}
            />
          </div>
        </section>

        {/* 2. In Progress — 테마 앰버 틴트 */}
        <section
          className="flex flex-col gap-3 rounded-2xl border-[3px] bg-white p-4 shadow-soft"
          style={{ borderColor: q2.border }}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-[calc(15px*var(--fs))] font-semibold text-ink-900">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: q2.dot }} />
              진행 중 · 현재 진행 중
            </h2>
            <div className="flex items-center gap-1">
              {renderQuadPalette("inProgress")}
              <span
                className="rounded-full px-2 py-0.5 text-[calc(12.5px*var(--fs))] font-medium tabular-nums"
                style={{ backgroundColor: q2.pill, color: q2.pillText }}
              >
                {inProgress.length}
              </span>
            </div>
          </div>

          {inProgressView.visible.length === 0 ? (
            <p className="rounded-xl bg-white/60 px-3 py-6 text-center text-[calc(13.5px*var(--fs))] text-ink-400">
              시작 전·진행 중인 업무가 없습니다.
            </p>
          ) : (
            <ul className="space-y-1">
              {inProgressView.visible.map((item) => renderTaskRow(item, "inProgress"))}
            </ul>
          )}

          {inProgressView.hidden > 0 ? (
            <button
              type="button"
              onClick={() => setExpanded((e) => ({ ...e, inProgress: true }))}
              className="btn-ghost btn-xs self-start text-ink-500"
            >
              +{inProgressView.hidden}개 더 보기
            </button>
          ) : expanded.inProgress && prefs.limitPerSection > 0 && inProgress.length > prefs.limitPerSection ? (
            <button
              type="button"
              onClick={() => setExpanded((e) => ({ ...e, inProgress: false }))}
              className="btn-ghost btn-xs self-start text-ink-500"
            >
              접기
            </button>
          ) : null}

          <div className="mt-auto pt-1">
            <AutoTextarea
              value={record.inProgressComment}
              disabled={isFinalized}
              ariaLabel="진행 중 영역 코멘트"
              placeholder="현재 진행 상황, 완료하지 못한 이유, 일정 변경 필요 사항 등 (선택)"
              onChange={(inProgressComment) => patchRecord({ inProgressComment })}
            />
          </div>
        </section>

        {/* 3. To Be Improved — 테마 로즈 틴트 */}
        <section
          className="flex flex-col gap-3 rounded-2xl border-[3px] bg-white p-4 shadow-soft"
          style={{ borderColor: q3.border }}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-[calc(15px*var(--fs))] font-semibold text-ink-900">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: q3.dot }} />
              개선 필요 · 개선 및 지원 필요
            </h2>
            <div className="flex items-center gap-1 print:hidden">
              {!isFinalized ? (
                <button
                  type="button"
                  data-review-pick-improvement="true"
                  onClick={() => setPickerOpen((o) => !o)}
                  className="btn-outline btn-xs inline-flex items-center gap-1 bg-white/80"
                >
                  <PlusIcon size={11} /> 기존 업무 담기
                </button>
              ) : null}
              {renderQuadPalette("improved")}
              <span
                className="rounded-full px-2 py-0.5 text-[calc(12.5px*var(--fs))] font-medium tabular-nums"
                style={{ backgroundColor: q3.pill, color: q3.pillText }}
              >
                {record.improvementItems.length}
              </span>
            </div>
          </div>

          {/* 현재 기간 업무 원클릭 선택 패널 */}
          {pickerOpen && !isFinalized ? (
            <div className="space-y-2 rounded-xl border border-paper-300 bg-white/85 p-2.5 print:hidden">
              <div className="flex items-center gap-2">
                <input
                  value={pickerQuery}
                  onChange={(event) => setPickerQuery(event.target.value)}
                  placeholder="이번 기간 업무 검색 (완료 포함)"
                  className="input h-7 flex-1 py-0 text-[calc(13px*var(--fs))]"
                />
                <button type="button" onClick={() => setPickerOpen(false)} className="btn-ghost btn-xs">
                  닫기
                </button>
              </div>
              <div className="max-h-40 space-y-1 overflow-y-auto">
                {pickerCandidates.length === 0 ? (
                  <p className="py-2 text-center text-[calc(12.5px*var(--fs))] text-ink-400">선택할 수 있는 업무가 없습니다</p>
                ) : (
                  pickerCandidates.map((task) => {
                    const picked = record.improvementItems.some((i) => i.sourceTaskId === task.id);
                    return (
                      <label
                        key={task.id}
                        className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1 text-[calc(13px*var(--fs))] hover:bg-paper-100"
                      >
                        <input
                          type="checkbox"
                          checked={picked}
                          onChange={() => toggleImprovementTask(task)}
                          className="h-3.5 w-3.5 accent-ink-900"
                        />
                        <span className="min-w-0 flex-1 truncate text-ink-800">{task.title}</span>
                        <span className="flex-none text-[calc(11px*var(--fs))] text-ink-400">{task.status}</span>
                      </label>
                    );
                  })
                )}
              </div>
            </div>
          ) : null}

          {record.improvementItems.length === 0 ? (
            <p className="rounded-xl bg-white/60 px-3 py-5 text-center text-[calc(13.5px*var(--fs))] text-ink-400">
              개선이 필요한 업무를 담거나 아래에서 직접 추가해 보세요.
            </p>
          ) : (
            <ul className="space-y-2">
              {record.improvementItems.map((item) => (
                <li key={item.id} className="space-y-1.5 rounded-xl border border-paper-300/80 bg-white/75 p-2.5">
                  <div className="flex items-center gap-1.5">
                    <span className="min-w-0 flex-1 truncate text-[calc(14px*var(--fs))] font-medium text-ink-800">
                      {item.title}
                    </span>
                    {!isFinalized ? (
                      <>
                        <button
                          type="button"
                          onClick={() => void promoteImprovementToNextTask(item)}
                          title="이 개선 항목을 다음 기간 할 일로 등록"
                          className="inline-flex flex-none items-center gap-0.5 rounded-full bg-white px-2 py-0.5 text-[calc(11.5px*var(--fs))] text-ink-600 ring-1 ring-paper-300 transition hover:bg-ink-900 hover:text-white print:hidden"
                        >
                          <ArrowUpRightIcon size={11} /> 다음 할 일로
                        </button>
                        <button
                          type="button"
                          onClick={() => removeImprovement(item.id)}
                          aria-label={`${item.title} 제거`}
                          className="flex h-6 w-6 flex-none items-center justify-center rounded-full text-ink-400 hover:bg-paper-200 hover:text-rose-600 print:hidden"
                        >
                          <XIcon size={12} />
                        </button>
                      </>
                    ) : null}
                  </div>
                  <AutoTextarea
                    value={item.comment}
                    disabled={isFinalized}
                    minRows={1}
                    ariaLabel={`${item.title} 개선 코멘트`}
                    placeholder="문제점, 개선 방향, 필요한 지원 등 (선택)"
                    onChange={(text) => updateImprovementComment(item.id, text)}
                  />
                </li>
              ))}
            </ul>
          )}

          {/* 직접 개선 항목 추가 */}
          {!isFinalized ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                addManualImprovement();
              }}
              className="flex items-center gap-1.5 rounded-xl border border-paper-300/80 bg-white/75 px-2 py-1 print:hidden"
            >
              <PlusIcon size={13} className="flex-none text-ink-400" />
              <input
                value={manualTitle}
                onChange={(event) => setManualTitle(event.target.value)}
                placeholder="개선 사항 직접 추가 (회고 전용)"
                className="min-w-0 flex-1 bg-transparent text-[calc(13.5px*var(--fs))] outline-none placeholder:text-ink-400"
              />
              <button type="submit" disabled={!manualTitle.trim()} className="btn-outline btn-xs flex-none bg-white">
                추가
              </button>
            </form>
          ) : null}

          <div className="mt-auto pt-1">
            <AutoTextarea
              value={record.improvementComment}
              disabled={isFinalized}
              ariaLabel="개선 영역 종합 코멘트"
              placeholder="개선 및 지원 필요 영역에 대한 종합 코멘트 (선택)"
              onChange={(improvementComment) => patchRecord({ improvementComment })}
            />
          </div>
        </section>

        {/* 4. Next Steps — 테마 스카이 틴트 */}
        <section
          className="flex flex-col gap-3 rounded-2xl border-[3px] bg-white p-4 shadow-soft"
          style={{ borderColor: q4.border }}
        >
          <div className="flex items-center justify-between gap-2">
            <h2 className="flex items-center gap-2 text-[calc(15px*var(--fs))] font-semibold text-ink-900">
              <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: q4.dot }} />
              다음 계획 · 다음 기간 계획
            </h2>
            <div className="flex items-center gap-1">
              {renderQuadPalette("nextSteps")}
              <span
                className="rounded-full px-2 py-0.5 text-[calc(12.5px*var(--fs))] font-medium tabular-nums"
                style={{ backgroundColor: q4.pill, color: q4.pillText }}
              >
                {nextSteps.length}
              </span>
            </div>
          </div>

          {nextStepsView.visible.length === 0 ? (
            <p className="rounded-xl bg-white/60 px-3 py-6 text-center text-[calc(13.5px*var(--fs))] text-ink-400">
              다음 기간({formatShort(range.nextStart)} ~ {formatShort(range.nextEnd)})에 예정된 업무가 없습니다.
            </p>
          ) : (
            <ul className="space-y-1">
              {nextStepsView.visible.map((item) => renderTaskRow(item, "nextSteps"))}
            </ul>
          )}

          {nextStepsView.hidden > 0 ? (
            <button
              type="button"
              onClick={() => setExpanded((e) => ({ ...e, nextSteps: true }))}
              className="btn-ghost btn-xs self-start text-ink-500"
            >
              +{nextStepsView.hidden}개 더 보기
            </button>
          ) : expanded.nextSteps && prefs.limitPerSection > 0 && nextSteps.length > prefs.limitPerSection ? (
            <button
              type="button"
              onClick={() => setExpanded((e) => ({ ...e, nextSteps: false }))}
              className="btn-ghost btn-xs self-start text-ink-500"
            >
              접기
            </button>
          ) : null}

          <div className="mt-auto pt-1">
            <AutoTextarea
              value={record.nextStepsComment}
              disabled={isFinalized}
              ariaLabel="다음 기간 계획 메모"
              placeholder="다음 주·다음 달 핵심 목표, 우선 처리할 업무, 주의할 일정 등 (선택)"
              onChange={(nextStepsComment) => patchRecord({ nextStepsComment })}
            />
          </div>
        </section>
      </div>

      {/* ── 자유 회고 메모 (테마·선택된 회고 칸 색과 자동 동기화) ── */}
      <section
        className="rounded-2xl border-2 bg-white p-4 shadow-soft transition-colors"
        style={{ borderColor: memoTone.border }}
      >
        <h2 className="mb-2 text-[calc(15px*var(--fs))] font-semibold text-ink-900">자유 회고 메모</h2>
        <AutoTextarea
          value={record.freeMemo}
          disabled={isFinalized}
          minRows={3}
          ariaLabel="자유 회고 메모"
          placeholder="이번 기간에 배운 점, 잘했던 점, 아쉬웠던 점, 일상과 개인적인 생각을 자유롭게 기록해 보세요."
          onChange={(freeMemo) => patchRecord({ freeMemo })}
        />
      </section>

      {/* ── 월간 회고 전용: 주간 회고 모아보기 ── */}
      {periodType === "monthly" ? (
        <section className="rounded-2xl border border-paper-300 bg-white p-4">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-[calc(15px*var(--fs))] font-semibold text-ink-900">주간 회고 모아보기</h2>
            <span className="text-[calc(12.5px*var(--fs))] text-ink-400">
              월간 통계는 주간 합산이 아닌 월간 고유 업무 기준으로 별도 집계됩니다
            </span>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            {overlappingWeeks.map((week) => {
              const wkRec = reviews[week.reviewKey];
              const wkAgg = aggregateReviewData({
                allProjects: data.projects,
                periodStart: week.periodStart,
                periodEnd: week.periodEnd,
                nextStart: week.periodEnd,
                nextEnd: week.periodEnd,
                prefs: prefsByType.weekly,
                filterProjectId,
                filterCategories,
                pinnedTaskIds: wkRec?.pinnedTaskIds ?? [],
                improvementCount: wkRec?.improvementItems.length ?? 0,
                isFinalized: wkRec?.status === "finalized",
              });
              const snippet = [wkRec?.completedComment, wkRec?.freeMemo].filter(Boolean).join("\n").trim();
              return (
                <div key={week.reviewKey} className="flex flex-col gap-2 rounded-xl border border-paper-300/80 bg-paper-50/50 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-[calc(14px*var(--fs))] font-semibold text-ink-900">
                        {wkRec?.mood ? `${moodEmoji(wkRec.mood)} ` : ""}
                        {week.title}
                      </p>
                      <p className="text-[calc(12px*var(--fs))] tabular-nums text-ink-400">{week.rangeLabel}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setPeriodType("weekly");
                        setCursor(week.periodStart);
                      }}
                      className="btn-outline btn-xs print:hidden"
                    >
                      주간 보기
                    </button>
                  </div>
                  <p className="text-[calc(12.5px*var(--fs))] text-ink-600">
                    완료 {wkAgg.stats.completedCount} · 진행 {wkAgg.stats.inProgressCount}
                    {wkRec?.pinnedTaskIds.length ? ` · 핵심 성과 ${wkRec.pinnedTaskIds.length}` : ""}
                    {wkRec?.improvementItems.length ? ` · 개선 ${wkRec.improvementItems.length}` : ""}
                  </p>
                  {snippet ? (
                    <p className="line-clamp-3 whitespace-pre-wrap text-[calc(13px*var(--fs))] text-ink-600">{snippet}</p>
                  ) : (
                    <p className="text-[calc(12.5px*var(--fs))] text-ink-400">작성된 주간 코멘트 없음</p>
                  )}
                  {snippet && !isFinalized ? (
                    <button
                      type="button"
                      onClick={() => importWeeklyMemoToMonthly(week.title, snippet)}
                      className="btn-ghost btn-xs self-start text-ink-600 print:hidden"
                    >
                      + 월간 메모로 가져오기
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        </section>
      ) : null}

      <TaskDetail
        open={openTaskId !== null}
        taskId={openTaskId}
        onBack={() => setOpenTaskId(null)}
        onCloseDetail={() => setOpenTaskId(null)}
        onSelectTask={(id) => setOpenTaskId(id)}
      />

      <EventDetail
        open={openEventId !== null}
        eventId={openEventId}
        onBack={() => setOpenEventId(null)}
        onCloseDetail={() => setOpenEventId(null)}
      />

      <ReviewExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        title={range.title}
        rangeLabel={range.rangeLabel}
        record={record}
        completed={completed}
        inProgress={inProgress}
        nextSteps={nextSteps}
        stats={stats}
      />
    </div>
  );
}
