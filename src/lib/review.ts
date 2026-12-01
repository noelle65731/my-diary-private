import {
  addDaysISO,
  addMonthsISO,
  endOfMonthISO,
  endOfWeekISO,
  formatShort,
  isoWeekNumber,
  startOfMonthISO,
  startOfWeekISO,
  todayISO,
  weekdayKo,
} from "@/lib/date";
import { calendarEventMode, type CalendarEvent, type ProjectTask, type Routine } from "@/lib/types";

export type ReviewPeriodType = "weekly" | "monthly";
export type ReviewMood = "fire" | "smile" | "neutral" | "tired" | null;
export type ReviewSortBy = "date-asc" | "date-desc" | "done-desc" | "due-asc" | "priority";
export type ReviewLayout = "grid" | "list";

export interface ImprovementItem {
  id: string;
  sourceTaskId?: string | null;
  title: string;
  comment: string;
  createdAt: string;
}

export interface ReviewTaskSummary {
  id: string;
  title: string;
  date: string | null;
  due: string | null;
  doneAt: string | null;
  category: string;
  status: string;
  projectId: string | null;
  projectTitle: string | null;
  urgent: boolean;
  important: boolean;
  isCarryover?: boolean;
  isRoutine?: boolean;
  isEvent?: boolean;
}

export interface ReviewStats {
  completedCount: number;
  inProgressCount: number;
  carryoverCount: number;
  completionRate: number | null;
  improvementCount: number;
  nextStepsCount: number;
  routineCheckCount?: number;
}

export interface ReviewSnapshot {
  completed: ReviewTaskSummary[];
  inProgress: ReviewTaskSummary[];
  nextSteps: ReviewTaskSummary[];
  stats: ReviewStats;
  filterProjectId: string | null;
  filterCategories: string[];
  finalizedAt: string;
}

export interface ReviewRecord {
  reviewKey: string;
  periodType: ReviewPeriodType;
  periodStart: string;
  periodEnd: string;
  status: "live" | "finalized";
  mood: ReviewMood;
  completedComment: string;
  inProgressComment: string;
  improvementComment: string;
  nextStepsComment: string;
  freeMemo: string;
  improvementItems: ImprovementItem[];
  pinnedTaskIds: string[];
  snapshot?: ReviewSnapshot | null;
  createdAt: string;
  updatedAt: string;
  finalizedAt?: string | null;
  schemaVersion: 1;
}

export interface ReviewPreferences {
  layout: ReviewLayout;
  limitPerSection: number; // 0 = 전체
  sortBy: ReviewSortBy;
  includeCarryover: boolean;
  excludeRoutines: boolean;
  showNextCompleted: boolean;
  includeEvents: boolean;
}

export const DEFAULT_REVIEW_PREFS: ReviewPreferences = {
  layout: "grid",
  limitPerSection: 10,
  sortBy: "date-asc",
  includeCarryover: true,
  excludeRoutines: false,
  showNextCompleted: false,
  includeEvents: false,
};

export const REVIEW_MOODS: { key: Exclude<ReviewMood, null>; emoji: string; label: string }[] = [
  { key: "fire", emoji: "🔥", label: "최고" },
  { key: "smile", emoji: "🙂", label: "좋음" },
  { key: "neutral", emoji: "😐", label: "보통" },
  { key: "tired", emoji: "😵‍💫", label: "지침" },
];

export function moodEmoji(mood: ReviewMood): string {
  return REVIEW_MOODS.find((item) => item.key === mood)?.emoji ?? "";
}

export function reviewRangeFor(periodType: ReviewPeriodType, cursorISO: string): {
  reviewKey: string;
  periodStart: string;
  periodEnd: string;
  nextStart: string;
  nextEnd: string;
  prevCursor: string;
  nextCursor: string;
  title: string;
  rangeLabel: string;
} {
  if (periodType === "weekly") {
    // Always Monday–Sunday per spec §4
    const periodStart = startOfWeekISO(cursorISO, 1);
    const periodEnd = endOfWeekISO(periodStart, 1);
    const nextStart = addDaysISO(periodStart, 7);
    const nextEnd = addDaysISO(periodEnd, 7);
    const prevCursor = addDaysISO(periodStart, -7);
    const weekNum = isoWeekNumber(periodStart);
    const year = periodStart.slice(0, 4);
    const rangeLabel = `${formatShort(periodStart)}(${weekdayKo(periodStart)}) – ${formatShort(periodEnd)}(${weekdayKo(periodEnd)})`;
    return {
      reviewKey: `weekly:${periodStart}`,
      periodStart,
      periodEnd,
      nextStart,
      nextEnd,
      prevCursor,
      nextCursor: nextStart,
      title: `${year}년 ${weekNum}주차`,
      rangeLabel,
    };
  }
  const periodStart = startOfMonthISO(cursorISO);
  const periodEnd = endOfMonthISO(periodStart);
  const nextMonthCursor = addMonthsISO(periodStart, 1);
  const nextStart = startOfMonthISO(nextMonthCursor);
  const nextEnd = endOfMonthISO(nextStart);
  const prevCursor = startOfMonthISO(addMonthsISO(periodStart, -1));
  const year = periodStart.slice(0, 4);
  const month = Number(periodStart.slice(5, 7));
  const rangeLabel = `${periodStart.replaceAll("-", ".")} – ${periodEnd.replaceAll("-", ".")}`;
  return {
    reviewKey: `monthly:${periodStart.slice(0, 7)}`,
    periodStart,
    periodEnd,
    nextStart,
    nextEnd,
    prevCursor,
    nextCursor: nextStart,
    title: `${year}년 ${month}월`,
    rangeLabel,
  };
}

export function createEmptyReview(periodType: ReviewPeriodType, periodStart: string, periodEnd: string): ReviewRecord {
  const now = new Date().toISOString();
  const reviewKey = periodType === "weekly" ? `weekly:${periodStart}` : `monthly:${periodStart.slice(0, 7)}`;
  return {
    reviewKey,
    periodType,
    periodStart,
    periodEnd,
    status: "live",
    mood: null,
    completedComment: "",
    inProgressComment: "",
    improvementComment: "",
    nextStepsComment: "",
    freeMemo: "",
    improvementItems: [],
    pinnedTaskIds: [],
    snapshot: null,
    createdAt: now,
    updatedAt: now,
    finalizedAt: null,
    schemaVersion: 1,
  };
}

export function hasReviewContent(record: ReviewRecord): boolean {
  return Boolean(
    record.status === "finalized" ||
      record.mood ||
      record.completedComment.trim() ||
      record.inProgressComment.trim() ||
      record.improvementComment.trim() ||
      record.nextStepsComment.trim() ||
      record.freeMemo.trim() ||
      record.improvementItems.length > 0 ||
      record.pinnedTaskIds.length > 0,
  );
}

/** Calendar basis date for a task: scheduled date first, fallback to due date. */
export function taskCalendarDate(task: ProjectTask): string | null {
  return task.date ?? task.due ?? null;
}

function toSummary(
  task: ProjectTask,
  projectById: Map<string, ProjectTask>,
  isCarryover = false,
): ReviewTaskSummary {
  const pid = task.projectIds[0] ?? null;
  const owner = pid ? projectById.get(pid) : undefined;
  return {
    id: task.id,
    title: task.title,
    date: task.date,
    due: task.due,
    doneAt: task.doneAt,
    category: task.category,
    status: task.status,
    projectId: pid,
    projectTitle: owner?.title ?? null,
    urgent: task.urgent,
    important: task.important,
    isCarryover,
    isRoutine: Boolean(task.repeatGroupId),
  };
}

function priorityScore(item: ReviewTaskSummary): number {
  return (item.urgent ? 2 : 0) + (item.important ? 1 : 0);
}

export function sortSummaries(
  items: ReviewTaskSummary[],
  sortBy: ReviewSortBy,
  pinnedIds?: Set<string>,
): ReviewTaskSummary[] {
  return [...items].sort((a, b) => {
    if (pinnedIds) {
      const ap = pinnedIds.has(a.id) ? 1 : 0;
      const bp = pinnedIds.has(b.id) ? 1 : 0;
      if (ap !== bp) return bp - ap;
    }
    const aDate = a.date ?? a.due ?? "";
    const bDate = b.date ?? b.due ?? "";
    if (sortBy === "date-asc") {
      return aDate.localeCompare(bDate) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id);
    }
    if (sortBy === "date-desc") {
      return bDate.localeCompare(aDate) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id);
    }
    if (sortBy === "done-desc") {
      return (b.doneAt ?? bDate).localeCompare(a.doneAt ?? aDate) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id);
    }
    if (sortBy === "due-asc") {
      const ad = a.due ?? "9999-12-31";
      const bd = b.due ?? "9999-12-31";
      return ad.localeCompare(bd) || a.title.localeCompare(b.title) || a.id.localeCompare(b.id);
    }
    // priority
    const diff = priorityScore(b) - priorityScore(a);
    return diff !== 0 ? diff : aDate.localeCompare(bDate) || a.id.localeCompare(b.id);
  });
}

export interface AggregatedReview {
  completed: ReviewTaskSummary[];
  inProgress: ReviewTaskSummary[];
  nextSteps: ReviewTaskSummary[];
  periodAllTasks: ReviewTaskSummary[];
  stats: ReviewStats;
  isPastReconstructed: boolean;
}

export function aggregateReviewData(params: {
  allProjects: ProjectTask[];
  allEvents?: CalendarEvent[];
  allRoutines?: Routine[];
  periodStart: string;
  periodEnd: string;
  nextStart: string;
  nextEnd: string;
  prefs: ReviewPreferences;
  filterProjectId: string | null;
  filterCategories: string[];
  pinnedTaskIds: string[];
  improvementCount: number;
  isFinalized: boolean;
}): AggregatedReview {
  const {
    allProjects,
    allEvents = [],
    allRoutines = [],
    periodStart,
    periodEnd,
    nextStart,
    nextEnd,
    prefs,
    filterProjectId,
    filterCategories,
    pinnedTaskIds,
    improvementCount,
    isFinalized,
  } = params;

  const projectById = new Map<string, ProjectTask>();
  for (const item of allProjects) {
    if (item.kind === "프로젝트" && !item.trash) projectById.set(item.id, item);
  }

  const seen = new Set<string>();
  const tasks: ProjectTask[] = [];
  for (const item of allProjects) {
    if (item.kind !== "할 일" || item.trash || item.status === "취소") continue;
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    if (prefs.excludeRoutines && item.repeatGroupId) continue;
    if (filterProjectId && !item.projectIds.includes(filterProjectId)) continue;
    if (filterCategories.length > 0 && !filterCategories.includes(item.category)) continue;
    tasks.push(item);
  }

  const completedRaw: ReviewTaskSummary[] = [];
  const inProgressPeriodRaw: ReviewTaskSummary[] = [];
  const carryoverRaw: ReviewTaskSummary[] = [];
  const nextStepsRaw: ReviewTaskSummary[] = [];
  const periodAllTasks: ReviewTaskSummary[] = [];

  for (const task of tasks) {
    const d = taskCalendarDate(task);
    if (!d) continue;
    const inPeriod = d >= periodStart && d <= periodEnd;
    const inNext = d >= nextStart && d <= nextEnd;

    if (inPeriod) {
      const summary = toSummary(task, projectById, false);
      periodAllTasks.push(summary);
      if (task.status === "완료") {
        completedRaw.push(summary);
      } else {
        inProgressPeriodRaw.push(summary);
      }
    } else if (d < periodStart && task.status !== "완료" && prefs.includeCarryover) {
      carryoverRaw.push(toSummary(task, projectById, true));
    }

    if (inNext) {
      if (prefs.showNextCompleted || task.status !== "완료") {
        nextStepsRaw.push(toSummary(task, projectById, false));
      }
    }
  }

  // Optional calendar events when `includeEvents` toggle is ON
  if (prefs.includeEvents) {
    const seenEvents = new Set<string>();
    for (const event of allEvents) {
      if (event.kind !== "일정" || event.trash || event.canceled) continue;
      if (seenEvents.has(event.id)) continue;
      seenEvents.add(event.id);
      const cat = calendarEventMode(event.category);
      if (filterProjectId && !event.projectIds.includes(filterProjectId)) continue;
      if (filterCategories.length > 0 && !filterCategories.includes(cat)) continue;
      const start = event.date;
      const end = event.endDate ?? event.date;
      if (!start) continue;

      const pid = event.projectIds[0] ?? null;
      const owner = pid ? projectById.get(pid) : undefined;
      const summary: ReviewTaskSummary = {
        id: event.id,
        title: event.title,
        date: event.date,
        due: event.endDate,
        doneAt: event.done ? event.date : null,
        category: cat,
        status: event.done ? "완료" : "미완료",
        projectId: pid,
        projectTitle: owner?.title ?? null,
        urgent: false,
        important: event.favorite,
        isCarryover: false,
        isRoutine: false,
        isEvent: true,
      };

      const overlapsPeriod = start <= periodEnd && end >= periodStart;
      const overlapsNext = start <= nextEnd && end >= nextStart;

      if (overlapsPeriod) {
        periodAllTasks.push(summary);
        if (event.done) completedRaw.push(summary);
        else inProgressPeriodRaw.push(summary);
      }
      if (overlapsNext && (prefs.showNextCompleted || !event.done)) {
        nextStepsRaw.push(summary);
      }
    }
  }

  // Simple routine check-in count for this period
  let routineCheckCount = 0;
  for (const routine of allRoutines) {
    if (routine.kind !== "날짜별 체크" || routine.trash || !routine.date) continue;
    if (routine.date >= periodStart && routine.date <= periodEnd && (routine.execCount ?? 0) > 0) {
      routineCheckCount += routine.execCount ?? 1;
    }
  }

  const pinnedSet = new Set(pinnedTaskIds);
  const completed = sortSummaries(completedRaw, prefs.sortBy, pinnedSet);
  const inProgress = [
    ...sortSummaries(inProgressPeriodRaw, prefs.sortBy),
    ...sortSummaries(carryoverRaw, prefs.sortBy),
  ];
  const nextSteps = sortSummaries(nextStepsRaw, prefs.sortBy);

  const periodTotal = completedRaw.length + inProgressPeriodRaw.length;
  const completionRate = periodTotal > 0 ? Math.round((completedRaw.length / periodTotal) * 100) : null;

  const stats: ReviewStats = {
    completedCount: completedRaw.length,
    inProgressCount: inProgressPeriodRaw.length,
    carryoverCount: carryoverRaw.length,
    completionRate,
    improvementCount,
    nextStepsCount: nextSteps.length,
    routineCheckCount,
  };

  const today = todayISO();
  const isPastReconstructed = !isFinalized && periodEnd < today;

  return {
    completed,
    inProgress,
    nextSteps,
    periodAllTasks: sortSummaries(periodAllTasks, "date-asc"),
    stats,
    isPastReconstructed,
  };
}

/** Returns all Monday-Sunday weeks that overlap a given month (YYYY-MM). */
export function weeksOverlappingMonth(monthKey: string): {
  reviewKey: string;
  periodStart: string;
  periodEnd: string;
  title: string;
  rangeLabel: string;
}[] {
  const firstDay = `${monthKey}-01`;
  const lastDay = endOfMonthISO(firstDay);
  const out: { reviewKey: string; periodStart: string; periodEnd: string; title: string; rangeLabel: string }[] = [];
  let cursor = startOfWeekISO(firstDay, 1);
  while (cursor <= lastDay) {
    const info = reviewRangeFor("weekly", cursor);
    out.push({
      reviewKey: info.reviewKey,
      periodStart: info.periodStart,
      periodEnd: info.periodEnd,
      title: info.title,
      rangeLabel: info.rangeLabel,
    });
    cursor = addDaysISO(cursor, 7);
  }
  return out;
}

export interface ExportOptions {
  includeCompleted: boolean;
  includeInProgress: boolean;
  includeImprovements: boolean;
  includeNextSteps: boolean;
  includeSectionComments: boolean;
  includeItemComments: boolean;
  includeFreeMemo: boolean;
  includeStats: boolean;
  includeProject: boolean;
  includeDates: boolean;
  maxItems: number; // 0 = all
}

export const DEFAULT_EXPORT_OPTIONS: ExportOptions = {
  includeCompleted: true,
  includeInProgress: true,
  includeImprovements: true,
  includeNextSteps: true,
  includeSectionComments: true,
  includeItemComments: true,
  includeFreeMemo: false, // §19: 개인 메모는 외부 공유 시 기본 제외
  includeStats: true,
  includeProject: true,
  includeDates: true,
  maxItems: 0,
};

export function buildReviewText(params: {
  format: "markdown" | "plain";
  title: string;
  rangeLabel: string;
  record: ReviewRecord;
  completed: ReviewTaskSummary[];
  inProgress: ReviewTaskSummary[];
  nextSteps: ReviewTaskSummary[];
  stats: ReviewStats;
  opts: ExportOptions;
}): string {
  const { format, title, rangeLabel, record, completed, inProgress, nextSteps, stats, opts } = params;
  const md = format === "markdown";
  const lines: string[] = [];
  const h1 = (t: string) => (md ? `# ${t}` : `[${t}]`);
  const h2 = (t: string) => (md ? `## ${t}` : `\n■ ${t}`);
  const bullet = (t: string) => (md ? `- ${t}` : `• ${t}`);
  const cap = <T,>(arr: T[]) => (opts.maxItems > 0 ? arr.slice(0, opts.maxItems) : arr);

  const moodStr = record.mood ? ` ${moodEmoji(record.mood)}` : "";
  lines.push(h1(`${title} 회고 (${rangeLabel})${moodStr}`));

  if (opts.includeStats) {
    const rate = stats.completionRate === null ? "-" : `${stats.completionRate}%`;
    lines.push(
      md
        ? `> 완료 ${stats.completedCount} · 진행 중 ${stats.inProgressCount}${stats.carryoverCount > 0 ? ` (이월 ${stats.carryoverCount})` : ""} · 완료율 ${rate} · 개선 ${stats.improvementCount} · 다음 예정 ${stats.nextStepsCount}`
        : `요약: 완료 ${stats.completedCount} / 진행 중 ${stats.inProgressCount}${stats.carryoverCount > 0 ? ` (이월 ${stats.carryoverCount})` : ""} / 완료율 ${rate} / 개선 ${stats.improvementCount} / 다음 예정 ${stats.nextStepsCount}`,
    );
  }

  const formatTaskLine = (t: ReviewTaskSummary, extra = "") => {
    const meta: string[] = [];
    if (opts.includeProject && t.projectTitle) meta.push(t.projectTitle);
    if (opts.includeDates && (t.date || t.due)) meta.push(formatShort(t.date ?? t.due ?? ""));
    if (t.isCarryover) meta.push("이월");
    const suffix = meta.length > 0 ? ` (${meta.join(" · ")})` : "";
    return bullet(`${extra}${t.title}${suffix}`);
  };

  if (opts.includeCompleted) {
    lines.push("", h2("Completed · 이번 기간 완료"));
    const list = cap(completed);
    if (list.length === 0) lines.push(bullet("완료된 업무 없음"));
    else {
      const pinned = new Set(record.pinnedTaskIds);
      for (const item of list) lines.push(formatTaskLine(item, pinned.has(item.id) ? "★ " : ""));
    }
    if (opts.includeSectionComments && record.completedComment.trim()) {
      lines.push("", record.completedComment.trim());
    }
  }

  if (opts.includeInProgress) {
    lines.push("", h2("In Progress · 현재 진행 중"));
    const list = cap(inProgress);
    if (list.length === 0) lines.push(bullet("진행 중인 업무 없음"));
    else {
      for (const item of list) lines.push(formatTaskLine(item));
    }
    if (opts.includeSectionComments && record.inProgressComment.trim()) {
      lines.push("", record.inProgressComment.trim());
    }
  }

  if (opts.includeImprovements) {
    lines.push("", h2("To Be Improved · 개선 및 지원 필요"));
    const list = cap(record.improvementItems);
    if (list.length === 0) lines.push(bullet("등록된 개선 항목 없음"));
    else {
      for (const item of list) {
        lines.push(bullet(item.title));
        if (opts.includeItemComments && item.comment.trim()) {
          lines.push(`  - ${item.comment.trim()}`);
        }
      }
    }
    if (opts.includeSectionComments && record.improvementComment.trim()) {
      lines.push("", record.improvementComment.trim());
    }
  }

  if (opts.includeNextSteps) {
    lines.push("", h2("Next Steps · 다음 기간 계획"));
    const list = cap(nextSteps);
    if (list.length === 0) lines.push(bullet("예정된 다음 기간 업무 없음"));
    else {
      for (const item of list) lines.push(formatTaskLine(item));
    }
    if (opts.includeSectionComments && record.nextStepsComment.trim()) {
      lines.push("", record.nextStepsComment.trim());
    }
  }

  if (opts.includeFreeMemo && record.freeMemo.trim()) {
    lines.push("", h2("자유 회고 메모"), record.freeMemo.trim());
  }

  return lines.join("\n").trim();
}
