/**
 * Bounded recurrence helpers for tasks and calendar events.
 * Uses `repeatGroupId` on Notion Projects rows so every occurrence is a real Notion page
 * (full Notion app compatibility, no infinite DB bloat).
 */

import { addDaysISO, addMonthsISO, daysInMonth, fromISO, toISO, todayISO } from "./date";

export type RecurrenceFrequency = "none" | "daily" | "weekly" | "monthly" | "yearly";
export type RecurrenceFreq = RecurrenceFrequency;

export interface RecurrenceRule {
  freq: RecurrenceFreq;
  /** 매주일 때 선택된 요일 (0=일 ~ 6=토) */
  weekdays?: number[];
  /** YYYY-MM-DD (비우면 기본 3개월치 생성) */
  endDate?: string;
}

export const RECURRENCE_OPTIONS: { value: RecurrenceFrequency; label: string }[] = [
  { value: "none", label: "안 함" },
  { value: "daily", label: "매일" },
  { value: "weekly", label: "매주" },
  { value: "monthly", label: "매월" },
  { value: "yearly", label: "매년" },
];

/** A112: 기본 무한 반복 생성 기간 — 3개월치 */
export function defaultRecurrenceEndDate(startISO: string, frequency: RecurrenceFrequency): string {
  const start = /^\d{4}-\d{2}-\d{2}$/.test(startISO) ? startISO : todayISO();
  return frequency === "none" ? start : addMonthsISO(start, 3);
}

/** Generate KST ISO date strings (YYYY-MM-DD) for a bounded recurrence rule (existing API). */
export function expandRecurrenceDates(
  startISO: string,
  frequency: RecurrenceFrequency,
  endISO?: string | null,
  maxOccurrences = 120,
): string[] {
  return expandRecurrenceRule(startISO, { freq: frequency, endDate: endISO || undefined }, maxOccurrences);
}

/** A112: 규칙 객체 기반 반복 날짜 전개 (매주 다중 요일 + 매월 말일 보정 + 기본 3개월치). */
export function expandRecurrenceRule(
  startISO: string,
  rule: RecurrenceRule,
  maxOccurrences = 120,
): string[] {
  const start = /^\d{4}-\d{2}-\d{2}$/.test(startISO) ? startISO : todayISO();
  if (rule.freq === "none") return [start];

  const rawEnd = rule.endDate && /^\d{4}-\d{2}-\d{2}$/.test(rule.endDate) ? rule.endDate : addMonthsISO(start, 3);
  const limit = rawEnd < start ? start : rawEnd;
  const out: string[] = [];

  if (rule.freq === "daily") {
    let cur = start;
    while (cur <= limit && out.length < maxOccurrences) {
      out.push(cur);
      cur = addDaysISO(cur, 1);
    }
    return out.length > 0 ? out : [start];
  }

  if (rule.freq === "weekly") {
    const startDow = fromISO(start).getDay();
    const targetDays = rule.weekdays && rule.weekdays.length > 0 ? new Set(rule.weekdays) : new Set([startDow]);
    let cur = start;
    while (cur <= limit && out.length < maxOccurrences) {
      if (targetDays.has(fromISO(cur).getDay())) out.push(cur);
      cur = addDaysISO(cur, 1);
    }
    return out.length > 0 ? out : [start];
  }

  if (rule.freq === "monthly") {
    const base = fromISO(start);
    const targetDay = base.getDate();
    let offset = 0;
    while (out.length < maxOccurrences) {
      const y = base.getFullYear() + Math.floor((base.getMonth() + offset) / 12);
      const m0 = (base.getMonth() + offset) % 12;
      const last = daysInMonth(y, m0);
      const iso = toISO(new Date(y, m0, Math.min(targetDay, last), 12));
      if (iso > limit) break;
      if (iso >= start) out.push(iso);
      offset += 1;
    }
    return out.length > 0 ? out : [start];
  }

  if (rule.freq === "yearly") {
    const base = fromISO(start);
    const targetMonth0 = base.getMonth();
    const targetDay = base.getDate();
    let year = base.getFullYear();
    while (out.length < maxOccurrences) {
      const last = daysInMonth(year, targetMonth0);
      const iso = toISO(new Date(year, targetMonth0, Math.min(targetDay, last), 12));
      if (iso > limit) break;
      if (iso >= start) out.push(iso);
      year += 1;
    }
    return out.length > 0 ? out : [start];
  }

  return [start];
}

/** Short label explaining the default span shown in the quick-add popover. */
export function recurrenceSpanHint(frequency: RecurrenceFrequency): string {
  return frequency === "none" ? "" : "종료일 비우면 3개월치 생성";
}

/**
 * 시작 시각(`HH:MM`)에 1시간을 더한 종료 시각 제안.
 * A135(W-15): 23시대(23:xx + 1시간)는 같은 날 24시가 없어 예전에는 23:30 → "23:30"(시작=종료)이 됐습니다 —
 * 하루 끝 시각 `23:59` 로 보정합니다(A127 무회귀: 종료 시각 자동 입력은 여전히 사용자가 누를 때만).
 */
export function plusOneHour(hhmm: string): string {
  const [hStr, mStr] = hhmm.split(":");
  const h = Number(hStr);
  const m = Number(mStr);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return "";
  if (h >= 23) return "23:59";
  const nextH = Math.min(23, h + 1);
  return `${String(nextH).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}
