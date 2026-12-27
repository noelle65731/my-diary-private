/**
 * A105: D-day 표시 기준.
 *
 * - 할 일(projects)은 노션 `마감일`(due) 속성이 있는 것만 D-day에 뜹니다.
 * - 일정(calendar)에는 `마감일` 열이 없습니다(노션 Calendar 기록 스키마).
 *   그래서 기간 일정(endDate)을 마감일처럼 취급하지 않고, 사용자가 일정 상세·편집에서
 *   `D-day로 표시`를 직접 켠 것만 D-day에 뜹니다. 그 표시는 기존 `기타`(메모) 속성 안에
 *   숨김 메타 한 줄 `dday:1`로 저장되고 화면에는 보이지 않습니다.
 */

import { dayRoleOf, diffDays } from "./date";

export const DDAY_FLAG = "dday:1";
export const DDAY_OFF_FLAG = "dday:0";

const FLAG_LINE = /(^|\r?\n)[ \t]*dday:[ \t]*1[ \t]*(?=$|\r?\n)/i;
const OFF_LINE = /(^|\r?\n)[ \t]*dday:[ \t]*0[ \t]*(?=$|\r?\n)/i;

export function hasDdayFlag(memo: string | null | undefined): boolean {
  return FLAG_LINE.test(memo ?? "");
}

export function hasDdayOffFlag(memo: string | null | undefined): boolean {
  return OFF_LINE.test(memo ?? "");
}

/** 화면에 보여 줄 메모에서 `dday:1` / `dday:0` 줄을 뺍니다. */
export function stripDdayFlag(memo: string | null | undefined): string {
  return (memo ?? "")
    .replace(FLAG_LINE, "$1")
    .replace(OFF_LINE, "$1")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/\s+$/, "");
}

/** 메모 끝에 `dday:1` 줄을 붙이거나(`on=true`) `dday:0` 줄을 남깁니다(`on=false`). */
export function withDdayFlag(memo: string, on: boolean): string {
  const clean = stripDdayFlag(memo);
  const flag = on ? DDAY_FLAG : DDAY_OFF_FLAG;
  return clean ? `${clean}\n${flag}` : flag;
}

/** A112: 할 일의 D-day 기준 날짜 — `dday:1`이거나 기존 `마감일(due)`이 있는 항목(명시적으로 끈 `dday:0` 제외). */
export function taskDdayTarget(task: { date?: string | null; due?: string | null; memo?: string | null }): string {
  if (hasDdayOffFlag(task.memo)) return "";
  const due = (task.due ?? "").slice(0, 10);
  const start = (task.date ?? "").slice(0, 10);
  if (hasDdayFlag(task.memo)) return due || start;
  return due;
}

/** 일정의 D-day 기준 날짜 — 명시적으로 표시를 켰을 때만 (기간 일정이면 마지막 날, 아니면 그날). */
export function eventDdayTarget(event: { date?: string | null; endDate?: string | null; memo?: string | null }): string {
  if (!hasDdayFlag(event.memo)) return "";
  const end = (event.endDate ?? "").slice(0, 10);
  const start = (event.date ?? "").slice(0, 10);
  return end || start;
}

/* ───────────────────────── A129: 캘린더 디데이 배지 (주간·월간·일간 공통) ───────────────────────── */

export type DdayBadgeTone = "today" | "overdue" | "soon" | "later" | "done";

export interface DdayBadge {
  text: string;
  tone: DdayBadgeTone;
}

export interface DdayLabelOptions {
  /** A134: 당일 표기가 `D-day` 하나로 통일되어 더 이상 글자를 줄이지 않습니다. 호출부 호환용으로만 남겨 둡니다. */
  compact?: boolean;
}

/** D-3 이하(1~3일 남음)는 `soon` 톤(색은 A136 부터 다른 미완료와 같은 붉은 톤). */
export const DDAY_SOON_DAYS = 3;

/**
 * A136(B): 디데이 배지 색 — 모든 캘린더 화면 공통.
 *  - 미완료(D-N · D-day · D+N): 얼마나 남았든 **전부 약간 붉은 톤**(`bg-rose-100 text-rose-700`) 하나로 통일.
 *  - 완료: 회색 `done` — 글자는 기준일 대비 `D+N` / `D-day` / `D-N`.
 *  - 취소: 회색 `done` — 글자는 `취소`.
 *  다크 테마는 globals.css 의 rose 변수를 따릅니다.
 */
export const DDAY_BADGE_CLASS: Record<DdayBadgeTone, string> = {
  today: "bg-rose-100 text-rose-700",
  overdue: "bg-rose-100 text-rose-700",
  soon: "bg-rose-100 text-rose-700",
  later: "bg-rose-100 text-rose-700",
  done: "bg-ink-900/[0.08] text-ink-500",
};

/**
 * A134: 남은 일수(delta = 기준일 − 오늘) → 배지 글자.
 *  - 당일(delta === 0): 할 일·일정·좁은 칸(compact) 모두 **`D-day`** 하나로 통일합니다.
 *  - 남은 날: `D-N` · 지난 날: `D+N`
 */
export function ddayLabel(delta: number, _kind: "task" | "event", _options: DdayLabelOptions = {}): string {
  if (delta === 0) return "D-day";
  return delta > 0 ? `D-${delta}` : `D+${Math.abs(delta)}`;
}

/** A129/A136: 남은 일수 → 배지 색 톤. 미완료는 지남·오늘·3일 이내·여유 모두 같은 붉은 톤(`DDAY_BADGE_CLASS`)입니다. */
export function ddayTone(delta: number): DdayBadgeTone {
  if (delta === 0) return "today";
  if (delta < 0) return "overdue";
  return delta <= DDAY_SOON_DAYS ? "soon" : "later";
}

export interface DateStampBadge {
  label: string;
  className: string;
}

/**
 * A138(#3): `DateStampText` 배지 규칙 — A136 배지 통일.
 *  - mode `dday`(프로젝트 할 일): 미완료는 `D-N` · `D-day`(오늘도 `오늘` 대신 `D-day`) · `D+N` 모두 붉은 톤
 *    (`DDAY_BADGE_CLASS`). 완료·취소(`closed`)는 회색 `done` 톤(호출처가 `showDday` 로 배지를 켠 경우에만).
 *  - mode `today`(기존 · 프로젝트 일정 카드 등): `isToday` 면 검정 `오늘` 배지, 아니면 기존 `D±N` 배지
 *    (지난 날·긴급·중요만 rose).
 * `delta` = 기준일 − 오늘 (날짜를 읽을 수 없거나 글자에 이미 `D±N` 이 있으면 null).
 */
export function dateStampBadge(options: {
  mode?: "today" | "dday";
  isToday?: boolean;
  showDday?: boolean;
  closed?: boolean;
  urgentImportant?: boolean;
  delta: number | null;
}): DateStampBadge | null {
  const { mode = "today", isToday = false, showDday = true, closed = false, urgentImportant = false, delta } = options;
  if (mode === "dday") {
    if (closed) {
      if (!showDday || delta === null) return null;
      return { label: ddayLabel(delta, "task"), className: DDAY_BADGE_CLASS.done };
    }
    if (isToday) return { label: ddayLabel(0, "task"), className: DDAY_BADGE_CLASS.today };
    if (!showDday || delta === null) return null;
    return { label: ddayLabel(delta, "task"), className: DDAY_BADGE_CLASS[ddayTone(delta)] };
  }
  if (isToday) return { label: "오늘", className: "bg-ink-900 text-white" };
  if (!showDday || delta === null || delta === 0) return null;
  const label = delta > 0 ? `D-${delta}` : `D+${Math.abs(delta)}`;
  const className =
    urgentImportant || delta < 0
      ? "bg-rose-100 font-bold text-rose-700"
      : "bg-ink-900/[0.12] font-semibold text-ink-800";
  return { label, className };
}

/**
 * A129/A135/A136: 할 일 배지 — `할 일` 종류가 **마감일 칸**(`dayRoleOf === "due"`, 또는 날짜 === 마감일인 하루짜리 `only`)에
 * 놓일 때만.
 *  - 미완료: D-N · D-day · D+N (색은 전부 붉은 톤 — `DDAY_BADGE_CLASS`)
 *  - 완료: 기준일 대비 `D+N` / `D-day` / `D-N` 글자 + 회색 `done` (A136: 예전 고정 `마감` 대신)
 *  - 취소: 글자 `취소` + 회색 `done` (A136: 예전 고정 `마감` 대신)
 *  - A135(#2 · W-02): 마감일 없이 `dday:1`만 켠 할 일은 `taskDdayTarget` 과 같은 기준으로 시작일 칸에도 배지
 *  - 프로젝트(`kind === "프로젝트"`)·시작일 칸(마감일이 따로 있을 때)·`dday:0`(수동 끔): 배지 없음
 */
export function taskDdayBadge(
  task: { kind?: string | null; date?: string | null; due?: string | null; status?: string | null; memo?: string | null },
  day: string,
  today: string,
  options: DdayLabelOptions = {},
): DdayBadge | null {
  if (task.kind !== "할 일") return null;
  /* A135(#2): 수동으로 끈 `dday:0` 은 마감일 칸이라도 배지를 붙이지 않습니다. */
  if (hasDdayOffFlag(task.memo)) return null;
  const due = (task.due ?? "").slice(0, 10);
  const start = (task.date ?? "").slice(0, 10);
  const dayKey = (day ?? "").slice(0, 10);
  const role = dayRoleOf(task, day);
  /* A135(#2): 날짜 === 마감일(`only`)도 마감일 칸과 같은 배지를 붙입니다 — 예: 최순옥 1/1·감칠 1/3. */
  const isDueCell = role === "due" || (role === "only" && !!due && start === due);
  /* A135(#2): 마감일 없이 `dday:1`만 켠 할 일은 시작일 칸에 배지(taskDdayTarget 과 같은 기준). */
  const isStartDdayCell = !due && !hasDdayOffFlag(task.memo) && hasDdayFlag(task.memo) && role === "only" && start === dayKey;
  if (!isDueCell && !isStartDdayCell) return null;
  const target = isDueCell ? due : start;
  if (!target) return null;
  const delta = diffDays(target, today);
  /* A136(B): 취소 = 글자 `취소` + 회색. 취소 항목은 미완료(`진행`) 목록에 절대 섞지 않습니다. */
  if (task.status === "취소") return { text: "취소", tone: "done" };
  /* A136(B): 완료 = 기준일(마감일 등) 대비 D+N / D-day / D-N 글자 + 회색. */
  if (task.status === "완료") return { text: ddayLabel(delta, "task", options), tone: "done" };
  return { text: ddayLabel(delta, "task", options), tone: ddayTone(delta) };
}

/**
 * A129: 일정 배지 — `dday:1`(D-day로 표시)을 **직접 켠** 일정만, 기준 날짜(기간 일정이면 마지막 날) 칸에.
 *  - `dday:1`이 없는 일반 일정(요가 등)에는 절대 붙이지 않습니다(A112 규칙).
 *  - 취소·삭제·완료된 일정은 배지 없음(DdayView·MonthSidePanel·MiniWindow 와 같은 기준).
 *  - 표기: D-N · D-day · D+N
 */
export function eventDdayBadge(
  event: {
    kind?: string | null;
    date?: string | null;
    endDate?: string | null;
    memo?: string | null;
    done?: boolean;
    canceled?: boolean;
    trash?: boolean;
  },
  day: string,
  today: string,
  options: DdayLabelOptions = {},
): DdayBadge | null {
  if (event.kind !== "일정") return null;
  if (event.trash || event.canceled || event.done) return null;
  const target = eventDdayTarget(event);
  if (!target || target !== (day ?? "").slice(0, 10)) return null;
  const delta = diffDays(target, today);
  return { text: ddayLabel(delta, "event", options), tone: ddayTone(delta) };
}
