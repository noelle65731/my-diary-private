/** Date helpers — all dates are handled as local `YYYY-MM-DD` strings. */

export const WEEKDAYS_KO = ["일", "월", "화", "수", "목", "금", "토"] as const;
export const WEEKDAYS_MON = ["월", "화", "수", "목", "금", "토", "일"] as const;

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

export function toISO(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function fromISO(iso: string): Date {
  const parts = iso.slice(0, 10).split("-");
  const y = Number(parts[0] ?? 0);
  const m = Number(parts[1] ?? 1);
  const d = Number(parts[2] ?? 1);
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

export function todayISO(): string {
  return toISO(new Date());
}

/**
 * A104(RowDay P2-5): 완료일 기준 — 체크한 날 / 할 일 날짜.
 * 설정(SettingsProvider)이 이 값을 바꿉니다(시간 표기 `setClockFormat` 과 같은 방식).
 */
let doneDateBasisValue: "checked" | "scheduled" = "checked";
export function setDoneDateBasis(basis: "checked" | "scheduled"): void {
  doneDateBasisValue = basis;
}

/** 할 일을 완료로 바꿀 때 `완료일`에 적을 날. ‘할 일 날짜’ 기준인데 날짜가 없으면 오늘로 적습니다. */
export function doneDateFor(task?: { date?: string | null; due?: string | null } | null): string {
  if (doneDateBasisValue === "scheduled") {
    const day = (task?.date ?? task?.due ?? "").slice(0, 10);
    if (/^\d{4}-\d{2}-\d{2}$/.test(day)) return day;
  }
  return todayISO();
}

/**
 * A92: ISO 타임스탬프(`…Z` 포함)를 화면 시간대(브라우저 로컬)의 `YYYY-MM-DD` 로.
 * `createdAt.slice(0, 10)` 처럼 UTC 문자열을 그대로 잘라 쓰면 한국 새벽 0~9시에 어제 날짜가 됩니다.
 */
export function localDayOf(timestamp: string | null | undefined): string {
  if (!timestamp) return "";
  const at = new Date(timestamp);
  return Number.isNaN(at.getTime()) ? "" : toISO(at);
}

export function isValidISO(iso: string | null | undefined): iso is string {
  return !!iso && /^\d{4}-\d{2}-\d{2}$/.test(iso.slice(0, 10));
}

export function addDaysISO(iso: string, n: number): string {
  const d = fromISO(iso);
  d.setDate(d.getDate() + n);
  return toISO(d);
}

export function addMonthsISO(iso: string, n: number): string {
  const d = fromISO(iso);
  const day = d.getDate();
  d.setDate(1);
  d.setMonth(d.getMonth() + n);
  const last = daysInMonth(d.getFullYear(), d.getMonth());
  d.setDate(Math.min(day, last));
  return toISO(d);
}

export function diffDays(aISO: string, bISO: string): number {
  const a = fromISO(aISO).getTime();
  const b = fromISO(bISO).getTime();
  return Math.round((a - b) / 86400000);
}

/** Monday-based week start by default. */
export function startOfWeekISO(iso: string, weekStartsOn: 0 | 1 = 1): string {
  const d = fromISO(iso);
  const day = d.getDay();
  const diff = weekStartsOn === 1 ? (day + 6) % 7 : day;
  d.setDate(d.getDate() - diff);
  return toISO(d);
}

export function endOfWeekISO(iso: string, weekStartsOn: 0 | 1 = 1): string {
  return addDaysISO(startOfWeekISO(iso, weekStartsOn), 6);
}

export function weekDays(iso: string, weekStartsOn: 0 | 1 = 1): string[] {
  const start = startOfWeekISO(iso, weekStartsOn);
  return Array.from({ length: 7 }, (_, i) => addDaysISO(start, i));
}

export function startOfMonthISO(iso: string): string {
  return `${iso.slice(0, 7)}-01`;
}

export function endOfMonthISO(iso: string): string {
  const d = fromISO(iso);
  return toISO(new Date(d.getFullYear(), d.getMonth() + 1, 0, 12));
}

export function daysInMonth(year: number, month0: number): number {
  return new Date(year, month0 + 1, 0).getDate();
}

/** 6×7 grid of ISO dates for a month, Monday first. */
export function monthMatrix(year: number, month0: number, weekStartsOn: 0 | 1 = 1): string[][] {
  const first = new Date(year, month0, 1, 12);
  const startOffset = weekStartsOn === 1 ? (first.getDay() + 6) % 7 : first.getDay();
  const start = new Date(year, month0, 1 - startOffset, 12);
  const rows: string[][] = [];
  for (let r = 0; r < 6; r++) {
    const row: string[] = [];
    for (let c = 0; c < 7; c++) {
      const d = new Date(start);
      d.setDate(start.getDate() + r * 7 + c);
      row.push(toISO(d));
    }
    rows.push(row);
  }
  return rows;
}

export function isoWeekNumber(iso: string): number {
  const d = fromISO(iso);
  const t = new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12);
  const day = (t.getDay() + 6) % 7;
  t.setDate(t.getDate() - day + 3);
  const weekYear = t.getFullYear();
  const firstThursday = new Date(weekYear, 0, 4, 12);
  const fday = (firstThursday.getDay() + 6) % 7;
  firstThursday.setDate(firstThursday.getDate() - fday + 3);
  return 1 + Math.round((t.getTime() - firstThursday.getTime()) / (7 * 86400000));
}

/**
 * A40: `주간 키` — 그 주의 시작 날짜(`2026-11-16`).
 *
 * 예전에는 ISO 주 번호(`2026-W47`)를 썼는데, 그 번호는 늘 월요일 기준이라 주 시작을
 * 일요일로 바꾸면 일요일 주와 그 앞 월요일 주가 같은 키를 갖는 일이 생겼습니다
 * (주를 넘겨도 목표가 그대로 보이던 버그). 주 시작 날짜를 그대로 키로 쓰면
 * `weekStartsOn` 과 상관없이 한 주가 한 키를 갖습니다. 옛 값은 날짜 범위로 계속 읽습니다.
 */
export function weekKeyOf(iso: string, weekStartsOn: 0 | 1 = 1): string {
  return startOfWeekISO(iso, weekStartsOn);
}

export function weekdayKo(iso: string): string {
  return WEEKDAYS_KO[fromISO(iso).getDay()] ?? "";
}

/**
 * A124: 날짜 입력 옆에 붙는 한 글자 요일(`월`~`일`). `YYYY-MM-DD` 가 아니면 빈 문자열입니다.
 * 네이티브 `<input type="date">` 의 표시 형식은 건드리지 않고 옆에 따로 보여 줍니다.
 */
export function weekdayShortKo(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return "";
  return weekdayKo(iso);
}

export function weekdayIndexMon(iso: string): number {
  return (fromISO(iso).getDay() + 6) % 7;
}

export function isSameISO(a: string | null, b: string | null): boolean {
  return !!a && !!b && a.slice(0, 10) === b.slice(0, 10);
}

export function formatMonthDay(iso: string): string {
  const d = fromISO(iso);
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}

export function formatShort(iso: string): string {
  const d = fromISO(iso);
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

export function formatFullKo(iso: string): string {
  const d = fromISO(iso);
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${WEEKDAYS_KO[d.getDay()]}요일`;
}

/** A118: 한 줄 날짜 칩 — `2026.12.25 금`. 값이 없으면 빈 문자열. */
export function formatDotDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const clean = iso.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(clean)) return "";
  const d = fromISO(clean);
  return `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())} ${WEEKDAYS_KO[d.getDay()] ?? ""}`.trim();
}

/**
 * A119: 작성·수정 일시(시:분까지) — 노션 created_time / last_edited_time(UTC ISO)을 이 기기의
 * 지역 시각으로 바꿔 적습니다. `year: false` 이면 `12.25 18:10` 처럼 연도를 뺍니다.
 */
export function formatStampTime(iso: string | null | undefined, options?: { year?: boolean }): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const date =
    options?.year === false
      ? `${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}`
      : `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}`;
  return `${date} ${pad2(d.getHours())}:${pad2(d.getMinutes())}`;
}

/** A119: `작성 2026.12.25 11:37 · 수정 12.25 18:10` — 값이 없는 쪽은 뺍니다. */
export function formatStampLine(
  createdAt: string | null | undefined,
  updatedAt: string | null | undefined,
): string {
  const parts: string[] = [];
  const created = formatStampTime(createdAt, { year: true });
  const updated = formatStampTime(updatedAt, { year: false });
  if (created) parts.push(`작성 ${created}`);
  if (updated) parts.push(`수정 ${updated}`);
  return parts.join(" · ");
}

/** `YYYY년 MM월 DD일 주간 메모` / `월간 메모` — the title rule, dated by the day it was written. */
export function memoTitle(iso: string, kind: "주간 메모" | "월간 메모"): string {
  const d = fromISO(iso);
  return `${d.getFullYear()}년 ${pad2(d.getMonth() + 1)}월 ${pad2(d.getDate())}일 ${kind}`;
}

/** A16: the name a diary writes itself — 11월 21일 토요일 바인더 — so only body is typed. */
export function diaryTitle(iso: string): string {
  const d = fromISO(iso);
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${WEEKDAYS_KO[d.getDay()] ?? ""}요일 바인더`;
}

export function formatMonthKo(iso: string): string {
  const d = fromISO(iso);
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월`;
}

/**
 * A48: 시간 표기 설정 — 화면의 모든 시간이 이 한 곳을 거칩니다.
 * `24` 는 `14:30`, `ampm` 은 `오후 2:30` 입니다. 설정을 바꾸면 `SettingsProvider` 가
 * 이 값을 갱신하고, 화면이 다시 그려질 때 새 표기로 보입니다.
 */
export type ClockFormat = "24" | "ampm";
let clockFormat: ClockFormat = "24";

export function setClockFormat(format: ClockFormat): void {
  clockFormat = format === "ampm" ? "ampm" : "24";
}

/** `HH:MM` 하나를 설정한 표기로. */
export function formatClock(time: string | null | undefined, format: ClockFormat = clockFormat): string {
  if (!time) return "";
  const [rawHour, rawMinute] = time.split(":");
  const hour = Number(rawHour);
  if (!Number.isFinite(hour)) return time;
  const minute = (rawMinute ?? "00").padStart(2, "0");
  if (format === "24") return `${String(hour).padStart(2, "0")}:${minute}`;
  const ampm = hour < 12 ? "오전" : "오후";
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${ampm} ${h12}:${minute}`;
}

/**
 * `14:00~15:30` / `14:00` — the short 시간 지정 label a task row carries next to its date
 * (blank when the task has no start time, i.e. it is all-day). 표기 설정을 따릅니다.
 */
export function timeRangeLabel(start: string | null | undefined, end: string | null | undefined): string {
  if (!start) return "";
  const head = formatClock(start);
  return end && end > start ? `${head}~${formatClock(end)}` : head;
}

/**
 * A63: 기간 표기 — 시작일과 끝일(마감일·종료일)을 한 줄로 읽습니다.
 *
 *   하루                12/07 월
 *   하루 + 시간          12/07 월 14:00~15:30
 *   여러 날              12/07 ~ 12/09
 *   여러 날 + 시간       12/07 14:00 ~ 12/09 18:00
 *   해가 바뀌는 기간     2026/12/28 ~ 2027/01/03
 *
 * 시간은 `formatClock` 을 거쳐 설정한 표기(24시간제 / 오전·오후)를 따르고, 구분자는 `~`
 * 하나로 통일합니다. 할 일은 `date`(시작일)~`due`(마감일)을 기간으로 봅니다.
 * 끝일이 시작일보다 빠른 잘못된 값이면 시작일만 보여 줍니다(편집 창이 따로 안내합니다).
 */
export interface PeriodOptions {
  /** 하루짜리 기간에 요일을 붙일지 — 좁은 카드·서랍은 `false` 로 뺍니다(기본 true). */
  weekday?: boolean;
}

/** `M/D`, 해를 붙이면 `YYYY/M/D` — 앞자리 0을 빼고 간결하게 적습니다. */
function periodStamp(iso: string, withYear: boolean): string {
  const d = fromISO(iso);
  const md = `${d.getMonth() + 1}/${d.getDate()}`;
  return withYear ? `${d.getFullYear()}/${md}` : md;
}

export function formatPeriod(
  startDate: string | null | undefined,
  endDate?: string | null,
  startTime?: string | null,
  endTime?: string | null,
  options: PeriodOptions = {},
): string {
  const start = isValidISO(startDate) ? startDate.slice(0, 10) : "";
  if (!start) return "";
  const withWeekday = options.weekday !== false;
  const end = isValidISO(endDate) && endDate.slice(0, 10) > start ? endDate.slice(0, 10) : "";

  // 하루 — `12/9 수`
  if (!end) {
    const day = withWeekday ? `${periodStamp(start, false)} ${weekdayKo(start)}` : periodStamp(start, false);
    const head = startTime ? formatClock(startTime) : "";
    if (!head) return day;
    const tail = endTime && endTime > startTime! ? formatClock(endTime) : "";
    return tail ? `${day} ${head}~${tail}` : `${day} ${head}`;
  }

  // 여러 날 — 해가 다르면 양쪽에 연도를 붙입니다. `12/9 수 ~ 12/11 금`
  const crossYear = start.slice(0, 4) !== end.slice(0, 4);
  const startDay = withWeekday ? `${periodStamp(start, crossYear)} ${weekdayKo(start)}` : periodStamp(start, crossYear);
  const endDay = withWeekday ? `${periodStamp(end, crossYear)} ${weekdayKo(end)}` : periodStamp(end, crossYear);
  const head = startTime ? `${startDay} ${formatClock(startTime)}` : startDay;
  const tail = endTime ? `${endDay} ${formatClock(endTime)}` : endDay;
  return `${head} ~ ${tail}`;
}

/**
 * A63: 할 일의 기간 표기 — `date`(시작일)~`due`(마감일).
 * 할 일의 `startTime`/`endTime` 은 **시작일 하루**의 시각이라, 기간이 여러 날이면
 * 날짜만 적고 시각은 그 날(하루 목록·일간 보기)에서 보여 줍니다.
 */
export function taskPeriodLabel(
  task: { date?: string | null; due?: string | null; dueTime?: string | null; startTime?: string | null; endTime?: string | null },
  options: PeriodOptions = {},
): string {
  const start = task.date ?? task.due;
  if (!isValidISO(start)) return "";
  const ranged = Boolean(task.date && task.due && task.due.slice(0, 10) > task.date.slice(0, 10));
  /* A122: 마감 시간이 있으면 `12/25 20:00` 처럼 시간을 함께 적습니다. */
  const dueClock = task.due && task.dueTime ? formatClock(task.dueTime) : "";
  if (ranged) {
    const base = formatPeriod(start, task.due, null, null, options);
    return dueClock ? `${base} ${dueClock}` : base;
  }
  const base = formatPeriod(start, null, task.startTime, task.endTime, options);
  if (dueClock && !task.startTime) return `${base} ${dueClock}`;
  if (dueClock && task.startTime) return `${base} · 마감 ${dueClock}`;
  return base;
}

/**
 * A63: 기간과 별개로 붙이는 마감 배지 — `마감 12/11`.
 * 마감일이 없거나 시작일과 같으면(이미 기간에 들어 있으면) 빈 문자열입니다.
 * A122: 마감 시간이 있으면 `마감 12/11 목 20:00` 처럼 뒤에 붙입니다.
 */
export function dueBadge(task: { date?: string | null; due?: string | null; dueTime?: string | null }): string {
  if (!task.due) return "";
  if (task.date && task.due.slice(0, 10) <= task.date.slice(0, 10)) return "";
  const clock = task.dueTime ? ` ${formatClock(task.dueTime)}` : "";
  return `마감 ${periodStamp(task.due, false)} ${weekdayKo(task.due)}${clock}`;
}

/** A122: 마감일 + 마감 시간을 짧게 — `12/25 20:00`(시간이 없으면 `12/25`). */
export function dueWithTime(due: string | null | undefined, dueTime?: string | null): string {
  if (!due || !isValidISO(due)) return "";
  const day = formatShort(due);
  return dueTime ? `${day} ${formatClock(dueTime)}` : day;
}

/**
 * A92: 기간(시작일~끝일)이 기준일을 포함하는지 — 여러 날 일정·할 일의 `오늘` 배지·굵은 강조에 씁니다.
 *
 *   하루짜리(끝일 없음·같은 날)   date === day
 *   여러 날                     start <= day <= end
 *
 * 끝일이 시작일보다 빠른 잘못된 값은 시작일 하루로 봅니다(`formatPeriod` 와 같은 규칙).
 */
export function periodIncludesDay(
  startDate: string | null | undefined,
  endDate: string | null | undefined,
  day: string = todayISO(),
): boolean {
  const start = isValidISO(startDate) ? startDate.slice(0, 10) : "";
  if (!start) return false;
  const end = isValidISO(endDate) && endDate.slice(0, 10) > start ? endDate.slice(0, 10) : start;
  const target = (isValidISO(day) ? day : todayISO()).slice(0, 10);
  return start <= target && target <= end;
}

/** A92: 일정(CalendarEvent)의 기간 `date`~`endDate`가 기준일을 포함하는지. */
export function eventPeriodIncludesDay(
  event: { date?: string | null; endDate?: string | null },
  day: string = todayISO(),
): boolean {
  return periodIncludesDay(event.date, event.endDate, day);
}

/** A92: 할 일(ProjectTask)의 기간 `date`~`due`가 기준일을 포함하는지(한쪽만 있으면 그 하루). */
export function taskPeriodIncludesDay(
  task: { date?: string | null; due?: string | null },
  day: string = todayISO(),
): boolean {
  return periodIncludesDay(task.date ?? task.due, task.due ?? task.date, day);
}

/** A63: 그 날이 할 일의 시작일인지 마감일인지 — 캘린더 칸의 `마감` 배지에 씁니다. */
export function dayRoleOf(
  task: { date?: string | null; due?: string | null },
  day: string,
): "start" | "due" | "only" | null {
  const date = task.date ? task.date.slice(0, 10) : "";
  const due = task.due ? task.due.slice(0, 10) : "";
  /* A105: 진행일 없이 마감일만 있는 할 일은 그 날이 곧 마감일입니다 — `마감`·D-day 배지가 뜨도록 `due`로. */
  if (!date) return due && due === day ? "due" : null;
  if (!due) return date === day ? "only" : null;
  const ranged = due > date;
  if (!ranged) {
    const single = date || due;
    return single && single === day ? "only" : null;
  }
  if (day === date) return "start";
  if (day === due) return "due";
  return null;
}

export function formatTimeKo(time: string | null | undefined): string {
  if (!time) return "";
  const parts = time.split(":");
  const h = Number(parts[0] ?? 0);
  const m = Number(parts[1] ?? 0);
  if (clockFormat === "24") return `${pad2(h)}:${pad2(m)}`;
  const ampm = h < 12 ? "오전" : "오후";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return m === 0 ? `${ampm} ${h12}시` : `${ampm} ${h12}:${pad2(m)}`;
}

export function timeToMinutes(time: string | null | undefined): number {
  if (!time) return 0;
  const parts = time.split(":");
  return Number(parts[0] ?? 0) * 60 + Number(parts[1] ?? 0);
}

export function minutesToTime(minutes: number): string {
  const clamped = Math.max(0, Math.min(24 * 60 - 1, Math.round(minutes)));
  return `${pad2(Math.floor(clamped / 60))}:${pad2(clamped % 60)}`;
}

/**
 * A63(B10): 연도 목록을 지금 해 기준으로 만듭니다 — 예전에는 2026·2027 로 고정이라
 * 2028년이 되면 다음 해를 고를 수 없었습니다. 앞 2년 · 뒤 3년을 보여 줍니다.
 */
export function yearOptions(now = new Date()): number[] {
  const base = now.getFullYear();
  return Array.from({ length: 6 }, (_, i) => base - 2 + i);
}

export function monthOptions(now = new Date()): { value: string; label: string }[] {
  const out: { value: string; label: string }[] = [];
  for (const y of yearOptions(now)) {
    for (let m = 1; m <= 12; m++) {
      out.push({ value: `${y}-${pad2(m)}`, label: `${y}년 ${m}월` });
    }
  }
  return out;
}
