/**
 * A135(#1 · W-22): 월간 `마감·디데이` 서랍(MonthSidePanel)과 주간 우측 패널(WeekPanel)이 함께 쓰는
 * 디데이 목록 기준.
 *
 * - 범위(월: 1일~말일 / 주: 주 시작~주 끝) 안의 **기준 날짜**(할 일은 `taskDdayTarget`, 일정은
 *   `eventDdayTarget`)를 가진 항목만 모읍니다.
 * - **취소 항목은 제외**하고, **완료된 할 일**(status === "완료")도 함께 보여 줍니다.
 * - 배치: 위 = 다가오는 미완료(daysLeft >= 0) / 아래 = 지난 디데이(미완료, daysLeft < 0)와 완료 항목.
 *   완료 항목은 흐린 색 + 체크 표시 + 취소선 + 배지 `완료`로 그립니다(개별 컴포넌트 공통 규칙).
 * - 일정은 기존처럼 완료·취소·삭제된 것을 빼고 미완료만(완료된 일정에는 D-day 배지를 붙이지 않는 A129 규칙 유지).
 */
import { diffDays } from "./date";
import { eventDdayTarget, taskDdayTarget, type DdayBadge } from "./dday";

export interface DdayDrawerTask {
  id: string;
  title: string;
  kind?: string | null;
  status?: string | null;
  date?: string | null;
  due?: string | null;
  memo?: string | null;
  trash?: boolean;
  history?: boolean;
}

export interface DdayDrawerEvent {
  id: string;
  title: string;
  kind?: string | null;
  date?: string | null;
  endDate?: string | null;
  memo?: string | null;
  trash?: boolean;
  canceled?: boolean;
  done?: boolean;
}

export interface DdayDrawerEntry {
  kind: "task" | "event";
  id: string;
  title: string;
  /** 기준 날짜(YYYY-MM-DD) */
  date: string;
  /** 기준 날짜 − 오늘 (양수: 남음, 0: 오늘, 음수: 지남) */
  daysLeft: number;
  /** 완료된 할 일인지 */
  done: boolean;
}

export interface DdayDrawerData {
  upcoming: DdayDrawerEntry[];
  past: DdayDrawerEntry[];
  completed: DdayDrawerEntry[];
  all: DdayDrawerEntry[];
}

export interface DdayDrawerRange {
  /** 범위 시작일(포함) YYYY-MM-DD */
  from: string;
  /** 범위 끝일(포함) YYYY-MM-DD */
  to: string;
}

function inRange(date: string, range: DdayDrawerRange): boolean {
  return date >= range.from && date <= range.to;
}

function byUpcoming(a: DdayDrawerEntry, b: DdayDrawerEntry): number {
  return a.daysLeft - b.daysLeft || a.date.localeCompare(b.date) || a.title.localeCompare(b.title, "ko");
}

function byPast(a: DdayDrawerEntry, b: DdayDrawerEntry): number {
  return b.daysLeft - a.daysLeft || b.date.localeCompare(a.date) || a.title.localeCompare(b.title, "ko");
}

/** 월간 서랍은 `{from: YYYY-MM-01, to: YYYY-MM-말일}`, 주간 패널은 `{from: 주 시작, to: 주 끝}`. */
export function buildDdayDrawer(
  tasks: readonly DdayDrawerTask[],
  events: readonly DdayDrawerEvent[],
  range: DdayDrawerRange,
  today: string,
): DdayDrawerData {
  const upcoming: DdayDrawerEntry[] = [];
  const past: DdayDrawerEntry[] = [];
  const completed: DdayDrawerEntry[] = [];

  for (const task of tasks) {
    if (task.kind !== "할 일" || task.trash || task.history) continue;
    if (task.status === "취소") continue;
    /* A112: D-day 표시(dday:1)를 켠 할 일, 또는 마감일(due)이 있는 할 일만(명시적 끔 dday:0 제외). */
    const target = taskDdayTarget(task);
    if (!target || !inRange(target, range)) continue;
    const entry: DdayDrawerEntry = {
      kind: "task",
      id: task.id,
      title: task.title,
      date: target,
      daysLeft: diffDays(target, today),
      done: task.status === "완료",
    };
    if (entry.done) {
      completed.push(entry);
    } else if (entry.daysLeft >= 0) {
      upcoming.push(entry);
    } else {
      past.push(entry);
    }
  }

  for (const event of events) {
    if (event.trash || event.canceled || event.done) continue;
    if (event.kind !== "일정") continue;
    /* A112(2안): 종료일(endDate)이 있어도 D-day 표시(dday:1)를 켠 일정만 — 요가 등 일반 일정 오노출 해결. */
    const target = eventDdayTarget(event);
    if (!target || !inRange(target, range)) continue;
    const entry: DdayDrawerEntry = {
      kind: "event",
      id: event.id,
      title: event.title,
      date: target,
      daysLeft: diffDays(target, today),
      done: false,
    };
    (entry.daysLeft >= 0 ? upcoming : past).push(entry);
  }

  upcoming.sort(byUpcoming);
  past.sort(byPast);
  completed.sort((a, b) => b.daysLeft - a.daysLeft || b.date.localeCompare(a.date) || a.title.localeCompare(b.title, "ko"));
  return { upcoming, past, completed, all: [...upcoming, ...past, ...completed] };
}

/** 완료 항목 배지 — 글자는 `완료`, 색 톤은 기존 `done`(중립 회색). */
export const DRAWER_DONE_BADGE: DdayBadge = { text: "완료", tone: "done" };
