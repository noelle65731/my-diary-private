import type { CalendarEvent, ProjectTask, Routine } from "@/lib/types";
import { diffDays, formatClock, timeRangeLabel, timeToMinutes, weekdayIndexMon, weekdayKo } from "@/lib/date";

export function eventCoversDay(event: CalendarEvent, day: string): boolean {
  if (!event.date) return false;
  const end = event.endDate && event.endDate > event.date ? event.endDate : event.date;
  return day >= event.date && day <= end;
}

export function eventStartMinutes(event: CalendarEvent): number {
  return event.startTime ? timeToMinutes(event.startTime) : 0;
}

export function eventEndMinutes(event: CalendarEvent): number {
  if (event.endTime) return Math.max(timeToMinutes(event.endTime), eventStartMinutes(event) + 15);
  return eventStartMinutes(event) + 60;
}

export interface LaidOutEvent {
  event: CalendarEvent;
  start: number;
  end: number;
  lane: number;
  lanes: number;
}

/**
 * A63: 여러 날 일정에서 그 날이 어느 쪽 끝인지 — 시작일·중간·마지막·하루.
 * 예전에는 `12/07 14:00 ~ 12/09 18:00` 일정이 12/08 에도 `14:00~18:00` 으로 그려져,
 * 마지막 날 종료 시각이 아닌 값이 매일 반복됐습니다.
 */
export type EventDayRole = "start" | "middle" | "end" | "only";

export function eventDayRole(event: CalendarEvent, day: string): EventDayRole {
  const start = event.date;
  const end = event.endDate && event.endDate > event.date ? event.endDate : event.date;
  if (start === end) return "only";
  if (day <= start) return "start";
  if (day >= end) return "end";
  return "middle";
}

const DAY_END_MINUTES = 24 * 60;

/** 그 날 안에서 일정이 차지하는 시간 범위 — 시작일은 14:00~끝까지, 마지막 날은 처음~18:00. */
export function eventDayBounds(event: CalendarEvent, day: string): { start: number; end: number } {
  const role = eventDayRole(event, day);
  if (role === "only") return { start: eventStartMinutes(event), end: eventEndMinutes(event) };
  if (role === "start") return { start: eventStartMinutes(event), end: DAY_END_MINUTES };
  // 마지막 날: 끝 시각이 없으면 그 날 언젠가 끝나는 일정으로 보고 하루를 다 덮습니다.
  if (role === "end") return { start: 0, end: event.endTime ? eventEndMinutes(event) : DAY_END_MINUTES };
  return { start: 0, end: DAY_END_MINUTES };
}

/** 시간표·주간 칸의 시간 글자 — `14:00~` / `이어짐` / `~18:00` / `14:00~15:30`. */
export function eventTimeLabelForDay(event: CalendarEvent, day: string): string {
  if (event.allDay || !event.startTime) return "";
  const role = eventDayRole(event, day);
  if (role === "only") return timeRangeLabel(event.startTime, event.endTime);
  if (role === "start") return `${formatClock(event.startTime)}~`;
  if (role === "end") return event.endTime ? `~${formatClock(event.endTime)}` : "이어짐";
  return "이어짐";
}

/** Assigns overlapping events into side-by-side lanes (per overlap cluster). */
export function layoutDayEvents(events: CalendarEvent[], day?: string): LaidOutEvent[] {
  const sorted = events
    .map((event) => {
      const span = day ? eventDayBounds(event, day) : { start: eventStartMinutes(event), end: eventEndMinutes(event) };
      return { event, start: span.start, end: span.end };
    })
    .sort((a, b) => a.start - b.start || b.end - a.end);

  const result: LaidOutEvent[] = [];
  let cluster: { event: CalendarEvent; start: number; end: number; lane: number }[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = -1;

  const flush = () => {
    const lanes = laneEnds.length || 1;
    for (const item of cluster) {
      result.push({ event: item.event, start: item.start, end: item.end, lane: item.lane, lanes });
    }
    cluster = [];
    laneEnds = [];
    clusterEnd = -1;
  };

  for (const item of sorted) {
    if (cluster.length > 0 && item.start >= clusterEnd) flush();
    let lane = laneEnds.findIndex((end) => end <= item.start);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(item.end);
    } else {
      laneEnds[lane] = item.end;
    }
    cluster.push({ ...item, lane });
    clusterEnd = Math.max(clusterEnd, item.end);
  }
  flush();
  return result;
}

export function timedEventsForDay(events: CalendarEvent[], day: string): CalendarEvent[] {
  return events.filter((event) => event.kind === "일정" && !event.allDay && eventCoversDay(event, day));
}

export function allDayEventsForDay(events: CalendarEvent[], day: string): CalendarEvent[] {
  return events.filter((event) => event.kind === "일정" && event.allDay && eventCoversDay(event, day));
}

export function tasksForDay(tasks: ProjectTask[], day: string): ProjectTask[] {
  return tasks.filter((task) => task.date === day || task.due === day);
}

export function routinesForDay(routines: Routine[], day: string): Routine[] {
  const label = weekdayKo(day);
  return routines.filter(
    (routine) => routine.kind === "루틴" && (routine.repeatDays.length === 0 || routine.repeatDays.includes(label)),
  );
}

export function routineCheckForDay(routines: Routine[], routineId: string, day: string): Routine | undefined {
  return routines.find(
    (item) => item.kind === "날짜별 체크" && item.date === day && item.routineIds.includes(routineId),
  );
}

export function routineCountForDay(routines: Routine[], routine: Routine, day: string): number {
  const check = routineCheckForDay(routines, routine.id, day);
  if (check) return check.execCount ?? 0;
  if (routine.date === day) return routine.execCount ?? 0;
  return 0;
}

export function weekdayInitial(day: string): string {
  return weekdayKo(day);
}

export function weekdayMonIndex(day: string): number {
  return weekdayIndexMon(day);
}

/** Number of days from the start of an event to a given day (for multi-day bars). */
export function dayOffset(event: CalendarEvent, day: string): number {
  return event.date ? diffDays(day, event.date) : 0;
}

export function taskIsOpen(task: ProjectTask): boolean {
  return task.status !== "완료" && task.status !== "취소";
}

export function totalRoutineTarget(routines: Routine[], day: string): { done: number; target: number } {
  let done = 0;
  let target = 0;
  for (const routine of routinesForDay(routines, day)) {
    const count = routineCountForDay(routines, routine, day);
    done += Math.min(count, routine.targetCount ?? 1);
    target += routine.targetCount ?? 1;
  }
  return { done, target };
}
