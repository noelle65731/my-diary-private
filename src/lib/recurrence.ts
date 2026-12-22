/**
 * Bounded recurrence helpers for tasks and calendar events.
 * Uses `repeatGroupId` on Notion Projects rows so every occurrence is a real Notion page
 * (full Notion app compatibility, no infinite DB bloat).
 */

import { addDaysISO, addMonthsISO, todayISO } from "./date";

export type RecurrenceFrequency = "none" | "daily" | "weekly" | "monthly" | "yearly";

export const RECURRENCE_OPTIONS: { value: RecurrenceFrequency; label: string }[] = [
  { value: "none", label: "안 함" },
  { value: "daily", label: "매일" },
  { value: "weekly", label: "매주" },
  { value: "monthly", label: "매월" },
  { value: "yearly", label: "매년" },
];

/** Default end offset when the user leaves the repeat end date empty. */
export function defaultRecurrenceEndDate(startISO: string, frequency: RecurrenceFrequency): string {
  const start = /^\d{4}-\d{2}-\d{2}$/.test(startISO) ? startISO : todayISO();
  switch (frequency) {
    case "daily":
      return addDaysISO(start, 29); // 30일
    case "weekly":
      return addDaysISO(start, 7 * 11); // 12주
    case "monthly":
      return addMonthsISO(start, 11); // 12개월
    case "yearly":
      return addMonthsISO(start, 24); // 3년
    default:
      return start;
  }
}

/** Generate KST ISO date strings (YYYY-MM-DD) for a bounded recurrence rule. */
export function expandRecurrenceDates(
  startISO: string,
  frequency: RecurrenceFrequency,
  endISO?: string | null,
  maxOccurrences = 60,
): string[] {
  const start = /^\d{4}-\d{2}-\d{2}$/.test(startISO) ? startISO : todayISO();
  if (frequency === "none") return [start];

  const rawEnd = endISO && /^\d{4}-\d{2}-\d{2}$/.test(endISO) ? endISO : defaultRecurrenceEndDate(start, frequency);
  const end = rawEnd < start ? start : rawEnd;
  const out: string[] = [];

  for (let i = 0; i < maxOccurrences; i++) {
    let next: string;
    switch (frequency) {
      case "daily":
        next = addDaysISO(start, i);
        break;
      case "weekly":
        next = addDaysISO(start, i * 7);
        break;
      case "monthly":
        next = addMonthsISO(start, i);
        break;
      case "yearly":
        next = addMonthsISO(start, i * 12);
        break;
      default:
        next = start;
    }
    if (next > end) break;
    out.push(next);
  }

  return out.length > 0 ? out : [start];
}

/** Short label explaining the default span shown in the quick-add popover. */
export function recurrenceSpanHint(frequency: RecurrenceFrequency): string {
  switch (frequency) {
    case "daily":
      return "종료일 비우면 30일치 생성";
    case "weekly":
      return "종료일 비우면 12주치 생성";
    case "monthly":
      return "종료일 비우면 12개월치 생성";
    case "yearly":
      return "종료일 비우면 3년치 생성";
    default:
      return "";
  }
}
