/**
 * A105: D-day 표시 기준.
 *
 * - 할 일(projects)은 노션 `마감일`(due) 속성이 있는 것만 D-day에 뜹니다.
 * - 일정(calendar)에는 `마감일` 열이 없습니다(노션 Calendar 기록 스키마).
 *   그래서 기간 일정(endDate)을 마감일처럼 취급하지 않고, 사용자가 일정 상세·편집에서
 *   `D-day로 표시`를 직접 켠 것만 D-day에 뜹니다. 그 표시는 기존 `기타`(메모) 속성 안에
 *   숨김 메타 한 줄 `dday:1`로 저장되고 화면에는 보이지 않습니다.
 */

export const DDAY_FLAG = "dday:1";

const FLAG_LINE = /(^|\r?\n)[ \t]*dday:[ \t]*1[ \t]*(?=$|\r?\n)/i;

export function hasDdayFlag(memo: string | null | undefined): boolean {
  return FLAG_LINE.test(memo ?? "");
}

/** 화면에 보여 줄 메모에서 `dday:1` 줄을 뺍니다. */
export function stripDdayFlag(memo: string | null | undefined): string {
  return (memo ?? "")
    .replace(FLAG_LINE, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/\s+$/, "");
}

/** 메모 끝에 `dday:1` 줄을 붙이거나 뺍니다. */
export function withDdayFlag(memo: string, on: boolean): string {
  const clean = stripDdayFlag(memo);
  if (!on) return clean;
  return clean ? `${clean}\n${DDAY_FLAG}` : DDAY_FLAG;
}

/** A112(2안): 할 일의 D-day 기준 날짜 — `D-day로 표시`(dday:1)를 직접 켰을 때만 (마감일 우선, 없으면 예정일). */
export function taskDdayTarget(task: { date?: string | null; due?: string | null; memo?: string | null }): string {
  if (!hasDdayFlag(task.memo)) return "";
  const due = (task.due ?? "").slice(0, 10);
  const start = (task.date ?? "").slice(0, 10);
  return due || start;
}

/** 일정의 D-day 기준 날짜 — 명시적으로 표시를 켰을 때만 (기간 일정이면 마지막 날, 아니면 그날). */
export function eventDdayTarget(event: { date?: string | null; endDate?: string | null; memo?: string | null }): string {
  if (!hasDdayFlag(event.memo)) return "";
  const end = (event.endDate ?? "").slice(0, 10);
  const start = (event.date ?? "").slice(0, 10);
  return end || start;
}
