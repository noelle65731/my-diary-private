/**
 * A123: 빠른 추가 제목에 적은 한 줄을 날짜·시간·마감·반복·우선순위·알림·분류 힌트로 읽어 줍니다.
 *
 *   "낼 오후 3시 치과"        → date 2026-12-26, time 15:00, kindHint event
 *   "12/28 20시까지 마감"     → due 2026-12-28, dueTime 20:00, kindHint task
 *   "매주 월수금 9시 운동"     → repeat weekly [1,3,5], time 09:00
 *
 * 결과는 "미리보기 칩"으로만 보여 주고, 사용자가 칩을 눌러야 실제 입력칸에 들어갑니다.
 * (제목 글자를 보고 입력칸을 자동으로 덮어쓰지 않습니다.)
 */

export type QuickNaturalHintKind =
  | "date"
  | "time"
  | "due"
  | "repeat"
  | "priority"
  | "reminder"
  | "category"
  | "kind";

export type QuickRepeatFreq = "daily" | "weekly" | "monthly" | "biweekly";

export interface QuickNaturalRepeat {
  freq: QuickRepeatFreq;
  /** 0=일, 1=월 … 6=토 */
  weekdays?: number[];
  dayOfMonth?: number;
  label: string;
}

export type QuickNaturalReminder =
  | { kind: "before"; minutesBefore: number; label: string }
  | { kind: "day"; offsetDays: number; time: string; label: string };

export interface QuickNaturalHint {
  key: string;
  kind: QuickNaturalHintKind;
  label: string;
  value: string | boolean | string[] | number | QuickNaturalRepeat | QuickNaturalReminder | { urgent: boolean; important: boolean };
}

export interface QuickNaturalResult {
  date?: string;
  time?: string;
  endTime?: string;
  due?: string;
  dueTime?: string;
  repeat?: QuickNaturalRepeat;
  urgent?: boolean;
  important?: boolean;
  reminder?: QuickNaturalReminder;
  category?: string;
  kindHint?: "event" | "task";
  hints: QuickNaturalHint[];
}

export interface QuickNaturalOptions {
  /** 분류 후보(기본 업무·개인·공부·체험단 + 사용자 분류) */
  categories?: string[];
  /** "N시간 뒤" 같은 상대 시간 계산 기준(기본 지금) */
  now?: Date;
}

export const DEFAULT_CATEGORIES = ["업무", "개인", "공부", "체험단"];
export const EVENT_HINT_WORDS = ["미팅", "회의", "약속", "방문", "예배", "수업"];
export const TASK_HINT_WORDS = ["제출", "마감", "지원", "사기", "구매", "쓰기"];
const WEEKDAY_CHARS: Record<string, number> = { 일: 0, 월: 1, 화: 2, 수: 3, 목: 4, 금: 5, 토: 6 };
const WEEKDAY_NAMES = ["일", "월", "화", "수", "목", "금", "토"];
const MERIDIEM_RE = "오전|오후|아침|새벽|낮|저녁|밤";
const PM_WORDS = new Set(["오후", "낮", "저녁", "밤"]);

/* ── 날짜 산수 (YYYY-MM-DD 문자열 기준, 시간대 영향 없음) ── */
function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function toYmd(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

function parseYmd(value: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]), 12, 0, 0, 0);
  if (Number.isNaN(d.getTime())) return null;
  return d;
}

/** 유효한 날짜면 YYYY-MM-DD, 아니면 null (2/30 같은 값 거르기) */
export function validYmd(y: number, m: number, d: number): string | null {
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const date = new Date(y, m - 1, d, 12, 0, 0, 0);
  if (date.getFullYear() !== y || date.getMonth() !== m - 1 || date.getDate() !== d) return null;
  return toYmd(date);
}

export function addDaysYmd(base: string, days: number): string {
  const d = parseYmd(base);
  if (!d) return base;
  d.setDate(d.getDate() + days);
  return toYmd(d);
}

export function dowOfYmd(base: string): number {
  const d = parseYmd(base);
  return d ? d.getDay() : 0;
}

export function lastDayOfMonthYmd(year: number, month1: number): string | null {
  const d = new Date(year, month1, 0, 12, 0, 0, 0);
  return validYmd(d.getFullYear(), d.getMonth() + 1, d.getDate());
}

function shortLabel(ymd: string): string {
  const d = parseYmd(ymd);
  if (!d) return ymd;
  return `${d.getMonth() + 1}/${d.getDate()} ${WEEKDAY_NAMES[d.getDay()]}`;
}

/* ── 시간 토큰 ── */
interface ParsedTime {
  hour: number;
  minute: number;
  hasMeridiem: boolean;
  meridiem?: string;
}

function normalizeHour(hour: number, meridiem?: string): number {
  let h = hour;
  if (meridiem) {
    if (PM_WORDS.has(meridiem)) {
      if (h < 12) h += 12;
      if (h === 24) h = 12;
    } else if (meridiem === "오전" || meridiem === "아침" || meridiem === "새벽") {
      if (h === 12) h = 0;
    }
  } else if (h >= 1 && h <= 6) {
    /* "3시"처럼 오전·오후를 안 적은 낮 시간대 약속은 오후로 봅니다(15:00). */
    h += 12;
  }
  if (h > 23) return -1;
  return h;
}

function formatClock(hour: number, minute: number): string {
  return `${pad2(hour)}:${pad2(minute)}`;
}

interface TimeMatch {
  time: string;
  hasMeridiem: boolean;
  meridiem?: string;
  start: number;
  end: number;
}

/** 문자열 안의 시간 토큰("오후 3시 30분", "15:00", "9시 반")을 모두 찾습니다. */
function scanTimeTokens(text: string): TimeMatch[] {
  const out: TimeMatch[] = [];
  const re = new RegExp(
    `(?:(${MERIDIEM_RE})\\s*)?(?<![\\d])(\\d{1,2})\\s*(?::(\\d{2})|시(?:\\s*(\\d{1,2})\\s*분|\\s*(반))?)?`,
    "g",
  );
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const meridiem = m[1];
    const h = Number(m[2]);
    const colonMin = m[3] !== undefined ? Number(m[3]) : undefined;
    const siMin = m[4] !== undefined ? Number(m[4]) : undefined;
    const half = Boolean(m[5]);
    const hasColon = colonMin !== undefined;
    const hasSi = /시/.test(m[0]);
    if (!hasColon && !hasSi) continue; // "3층·2026년·100번" 같은 숫자는 시간이 아닙니다
    const minute = colonMin ?? siMin ?? (half ? 30 : 0);
    if (minute > 59) continue;
    const hour = normalizeHour(h, meridiem);
    if (hour < 0) continue;
    out.push({ time: formatClock(hour, minute), hasMeridiem: Boolean(meridiem), meridiem, start: m.index, end: m.index + m[0].length });
  }
  return out;
}

function blank(text: string, start: number, end: number): string {
  return text.slice(0, start) + " ".repeat(Math.max(0, end - start)) + text.slice(end);
}

function matchAndBlank(text: string, re: RegExp): { match: RegExpExecArray; rest: string } | null {
  const m = re.exec(text);
  if (!m) return null;
  return { match: m, rest: blank(text, m.index, m.index + m[0].length) };
}

/**
 * 한 줄 제목 → 빠른 추가 힌트.
 * @param text 제목 입력값
 * @param baseDate 오늘(YYYY-MM-DD)
 */
export function parseQuickNaturalInput(text: string, baseDate: string, options: QuickNaturalOptions = {}): QuickNaturalResult {
  const result: QuickNaturalResult = { hints: [] };
  const categories = options.categories && options.categories.length > 0 ? options.categories : DEFAULT_CATEGORIES;
  const now = options.now ?? new Date();
  const base = parseYmd(baseDate) ?? new Date();
  const baseYmd = toYmd(base);
  const baseYear = base.getFullYear();
  const baseMonth = base.getMonth() + 1;
  const baseDay = base.getDate();
  const baseDow = base.getDay();

  let rest = text;
  let dateFound: string | null = null;
  let timeFound: string | null = null;
  let endTimeFound: string | null = null;
  let timeRange = false;
  let dateMatchedByRelative = false;

  /* 1) 알림 — "30분 전 알림", "2시간 전 알림", "하루 전 알림" */
  {
    const m1 = matchAndBlank(rest, /(\d{1,3})\s*분\s*전\s*알림/);
    if (m1) {
      const minutes = Number(m1.match[1]);
      result.reminder = { kind: "before", minutesBefore: minutes, label: `알림 ${minutes}분 전` };
      rest = m1.rest;
    } else if ((rest && /(\d{1,2})\s*시간\s*전\s*알림/.test(rest))) {
      const m2 = matchAndBlank(rest, /(\d{1,2})\s*시간\s*전\s*알림/)!;
      const minutes = Number(m2.match[1]) * 60;
      result.reminder = { kind: "before", minutesBefore: minutes, label: `알림 ${Number(m2.match[1])}시간 전` };
      rest = m2.rest;
    } else {
      const m3 = matchAndBlank(rest, /(하루|1일|\d{1,2}\s*일)\s*전\s*알림/);
      if (m3) {
        const raw = (m3.match[1] ?? "").replace(/\s/g, "");
        const offsetDays = raw === "하루" ? -1 : -Number(raw.replace("일", ""));
        const days = Math.abs(offsetDays);
        result.reminder = { kind: "day", offsetDays, time: "09:00", label: days === 1 ? "알림 하루 전" : `알림 ${days}일 전` };
        rest = m3.rest;
      }
    }
  }

  /* 2) "N시간 뒤/후" — 지금 시각 기준 상대 시간 */
  {
    const m = matchAndBlank(rest, /(\d{1,2})\s*시간\s*(?:뒤|후)/);
    if (m) {
      const target = new Date(now.getTime() + Number(m.match[1]) * 3600 * 1000);
      timeFound = formatClock(target.getHours(), target.getMinutes());
      rest = m.rest;
    }
  }

  /* 3) 반복 힌트 */
  if (/(이번\s*주\s*꼭)/.test(rest)) {
    /* "이번 주 꼭" → 긴급 + 중요 (아래 우선순위에서 처리) */
    result.urgent = true;
    result.important = true;
  }
  {
    const monthly = matchAndBlank(rest, /매월\s*(\d{1,2})\s*일/);
    if (monthly) {
      const dayNum = Number(monthly.match[1]);
      const y = baseYear;
      const mth = baseMonth;
      let target = validYmd(y, mth, dayNum);
      if (target && dayNum < baseDay) {
        const nm = mth === 12 ? { y: y + 1, m: 1 } : { y, m: mth + 1 };
        target = validYmd(nm.y, nm.m, dayNum);
      }
      result.repeat = { freq: "monthly", dayOfMonth: dayNum, label: `매월 ${dayNum}일` };
      if (target) {
        dateFound = target;
        dateMatchedByRelative = true;
      }
      rest = monthly.rest;
    }
  }
  if (!result.repeat) {
    const weekly = matchAndBlank(rest, /(매주|격주)\s*((?:[월화수목금토일]\s*[,·]?\s*)+)/);
    if (weekly) {
      const biweekly = weekly.match[1] === "격주";
      const chars = [...(weekly.match[2] ?? "")].filter((ch) => ch in WEEKDAY_CHARS);
      const days: number[] = chars.map((ch) => WEEKDAY_CHARS[ch] ?? 0);
      const uniq = Array.from(new Set(days)).sort((a, b) => a - b);
      result.repeat = {
        freq: biweekly ? "biweekly" : "weekly",
        weekdays: uniq,
        label: `${biweekly ? "격주" : "매주"} ${uniq.map((d) => WEEKDAY_NAMES[d]).join("·")}`,
      };
      rest = weekly.rest;
    } else if (/격주/.test(rest)) {
      result.repeat = { freq: "biweekly", label: "격주" };
      rest = rest.replace(/격주/, (s) => " ".repeat(s.length));
    } else if (/주말\s*마다/.test(rest)) {
      result.repeat = { freq: "weekly", weekdays: [0, 6], label: "주말마다" };
      rest = rest.replace(/주말\s*마다/, (s) => " ".repeat(s.length));
    } else if (/평일/.test(rest)) {
      result.repeat = { freq: "weekly", weekdays: [1, 2, 3, 4, 5], label: "평일 반복" };
      rest = rest.replace(/평일/, (s) => " ".repeat(s.length));
    } else if (/매일|날마다/.test(rest)) {
      result.repeat = { freq: "daily", label: "매일" };
      rest = rest.replace(/매일|날마다/, (s) => " ".repeat(s.length));
    }
  }

  /* 4) 날짜 — 절대 날짜 */
  if (!dateFound) {
    const iso = matchAndBlank(rest, /(?<!\d)(\d{4})\s*[-./]\s*(\d{1,2})\s*[-./]\s*(\d{1,2})(?!\d)/);
    if (iso) {
      dateFound = validYmd(Number(iso.match[1]), Number(iso.match[2]), Number(iso.match[3]));
      rest = dateFound ? iso.rest : rest;
    }
  }
  if (!dateFound) {
    const ko = matchAndBlank(rest, /(?<!\d)(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
    if (ko) {
      dateFound = validYmd(Number(ko.match[1]), Number(ko.match[2]), Number(ko.match[3]));
      rest = dateFound ? ko.rest : rest;
    }
  }
  if (!dateFound) {
    const md = matchAndBlank(rest, /(?<!\d)(\d{1,2})\s*월\s*(\d{1,2})\s*일/);
    if (md) {
      dateFound = validYmd(baseYear, Number(md.match[1]), Number(md.match[2]));
      rest = dateFound ? md.rest : rest;
    }
  }
  if (!dateFound) {
    const slash = matchAndBlank(rest, /(?<!\d)(\d{1,2})\s*[/.]\s*(\d{1,2})(?!\d|\s*[\])])/);
    if (slash) {
      const mm = Number(slash.match[1]);
      const dd = Number(slash.match[2]);
      const y = mm < baseMonth ? baseYear + 1 : baseYear;
      dateFound = validYmd(y, mm, dd);
      rest = dateFound ? slash.rest : rest;
    }
  }

  /* 5) 날짜 — 상대 날짜 */
  if (!dateFound) {
    const rel = matchAndBlank(rest, /(\d{1,2})\s*일\s*(뒤|후|전)/);
    if (rel) {
      const n = Number(rel.match[1]) * (rel.match[2] === "전" ? -1 : 1);
      dateFound = addDaysYmd(baseYmd, n);
      dateMatchedByRelative = true;
      rest = rel.rest;
    }
  }
  if (!dateFound) {
    const weeks = matchAndBlank(rest, /(\d{1,2})\s*주\s*(뒤|후|전)/);
    if (weeks) {
      const n = Number(weeks.match[1]) * 7 * (weeks.match[2] === "전" ? -1 : 1);
      dateFound = addDaysYmd(baseYmd, n);
      dateMatchedByRelative = true;
      rest = weeks.rest;
    }
  }
  if (!dateFound) {
    const korean = /(이틀|사흘|나흘|모레|글피|내일|낼|오늘|어제)\s*(뒤|후|전)?/.exec(rest);
    if (korean) {
      const word = korean[1];
      const dir = korean[2] === "전" ? -1 : 1;
      const offset = word === "오늘" ? 0 : word === "내일" || word === "낼" ? 1 : word === "모레" ? 2 : word === "글피" ? 3 : word === "어제" ? -1 : word === "이틀" ? 2 : word === "사흘" ? 3 : word === "나흘" ? 4 : 0;
      const signed = word === "어제" ? offset : offset * dir;
      dateFound = addDaysYmd(baseYmd, signed);
      dateMatchedByRelative = true;
      rest = blank(rest, korean.index, korean.index + korean[0].length);
    }
  }
  if (!dateFound) {
    const nextMonth = matchAndBlank(rest, /(다음\s*달|담\s*달|다음달|담달)(?:\s*(\d{1,2})\s*일)?\s*(말일|월말)?/);
    if (nextMonth) {
      const nm = baseMonth === 12 ? { y: baseYear + 1, m: 1 } : { y: baseYear, m: baseMonth + 1 };
      const explicitDay = nextMonth.match[2] !== undefined ? Number(nextMonth.match[2]) : null;
      if (nextMonth.match[3]) {
        dateFound = lastDayOfMonthYmd(nm.y, nm.m);
      } else if (explicitDay !== null) {
        dateFound = validYmd(nm.y, nm.m, explicitDay);
      } else {
        const last = lastDayOfMonthYmd(nm.y, nm.m);
        const day = Math.min(baseDay, last ? Number(last.slice(8, 10)) : baseDay);
        dateFound = validYmd(nm.y, nm.m, day);
      }
      dateMatchedByRelative = true;
      rest = nextMonth.rest;
    }
  }
  if (!dateFound) {
    const monthEnd = matchAndBlank(rest, /(이번\s*달|이번달)?\s*(말일|월말)/);
    if (monthEnd) {
      dateFound = lastDayOfMonthYmd(baseYear, baseMonth);
      dateMatchedByRelative = true;
      rest = monthEnd.rest;
    }
  }
  if (!dateFound) {
    const weekend = /(이번\s*주|다음\s*주|다음주|담\s*주|담주|다다음주|다다음\s*주)?\s*주말/.exec(rest);
    if (weekend) {
      const prefix = weekend[1] ?? "";
      const mondayOffset = (baseDow + 6) % 7; // 이번 주 월요일까지 지난 일수
      const monday = addDaysYmd(baseYmd, -mondayOffset);
      const weekShift = /다다음/.test(prefix) ? 2 : /다음|담/.test(prefix) ? 1 : 0;
      dateFound = addDaysYmd(monday, weekShift * 7 + 5); // 토요일
      dateMatchedByRelative = true;
      rest = blank(rest, weekend.index, weekend.index + weekend[0].length);
    }
  }
  if (!dateFound) {
    const wd = /(?:(이번\s*주|이번주|다음\s*주|다음주|담\s*주|담주|다다음주|다다음\s*주)\s*)?(월|화|수|목|금|토|일)\s*요일/.exec(rest);
    if (wd) {
      const prefix = wd[1] ?? "";
      const target = WEEKDAY_CHARS[wd[2] ?? ""] ?? 0;
      const mondayOffset = (baseDow + 6) % 7;
      const monday = addDaysYmd(baseYmd, -mondayOffset);
      let ymd: string;
      if (/다다음/.test(prefix)) ymd = addDaysYmd(monday, 14 + ((target + 6) % 7));
      else if (/다음|담/.test(prefix)) ymd = addDaysYmd(monday, 7 + ((target + 6) % 7));
      else if (/이번/.test(prefix)) ymd = addDaysYmd(monday, (target + 6) % 7);
      else ymd = addDaysYmd(baseYmd, (target - baseDow + 7) % 7);
      dateFound = ymd;
      dateMatchedByRelative = true;
      rest = blank(rest, wd.index, wd.index + wd[0].length);
    }
  }
  if (!dateFound) {
    const dayOnly = matchAndBlank(rest, /(?<!\d)(\d{1,2})\s*일(?!\s*(?:전|뒤|후|알림))/);
    if (dayOnly) {
      const dayNum = Number(dayOnly.match[1]);
      if (dayNum >= 1 && dayNum <= 31) {
        let target = validYmd(baseYear, baseMonth, dayNum);
        /* 이번 달에서 이미 지난 날이면 다음 달 같은 날로 봅니다. */
        if (target && dayNum < baseDay) {
          const nm = baseMonth === 12 ? { y: baseYear + 1, m: 1 } : { y: baseYear, m: baseMonth + 1 };
          target = validYmd(nm.y, nm.m, dayNum);
        }
        if (target) {
          dateFound = target;
          dateMatchedByRelative = true;
          rest = dayOnly.rest;
        }
      }
    }
  }

  /* 6) 시간 — 범위 먼저("오후 2~4시", "14:00~15:30", "2시-4시"), 그다음 단일 */
  if (!timeFound) {
    const rangeRe = new RegExp(
      `(?:(${MERIDIEM_RE})\\s*)?(?<![\\d])(\\d{1,2})\\s*(?::(\\d{2})|시)?(?:\\s*(\\d{1,2})\\s*분|\\s*(반))?\\s*(?:~|-|–|—|부터)\\s*(?:(${MERIDIEM_RE})\\s*)?(?<![\\d])(\\d{1,2})\\s*(?::(\\d{2})|시)(?:\\s*(\\d{1,2})\\s*분|\\s*(반))?`,
    );
    const rm = rangeRe.exec(rest);
    if (rm) {
      const mer1 = rm[1];
      const h1 = Number(rm[2]);
      const min1 = rm[3] !== undefined ? Number(rm[3]) : rm[4] !== undefined ? Number(rm[4]) : rm[5] ? 30 : 0;
      const mer2 = rm[6] ?? mer1; // "오후 2~4시" 는 앞의 오전·오후를 이어받습니다
      const h2 = Number(rm[7]);
      const min2 = rm[8] !== undefined ? Number(rm[8]) : rm[9] !== undefined ? Number(rm[9]) : rm[10] ? 30 : 0;
      const n1 = normalizeHour(h1, mer1);
      const n2 = normalizeHour(h2, mer2);
      if (n1 >= 0 && n2 >= 0 && min1 <= 59 && min2 <= 59) {
        timeFound = formatClock(n1, min1);
        endTimeFound = formatClock(n2, min2);
        timeRange = true;
        rest = blank(rest, rm.index, rm.index + rm[0].length);
      }
    }
  }
  if (!timeFound) {
    const noon = /(정오|자정)/.exec(rest);
    if (noon) {
      timeFound = noon[1] === "정오" ? "12:00" : "00:00";
      rest = blank(rest, noon.index, noon.index + noon[0].length);
    }
  }
  if (!timeFound) {
    const tokens = scanTimeTokens(rest);
    const first = tokens[0];
    if (first) {
      timeFound = first.time;
      rest = blank(rest, first.start, first.end);
    }
  }

  /* 7) 마감·제출 키워드 — 날짜·시간이 있으면 마감(due·dueTime)으로 옮깁니다 */
  const dueKeyword = /(까지|마감일|마감|제출)/.exec(text);
  if (dueKeyword && (dateFound || timeFound)) {
    if (dateFound) {
      result.due = dateFound;
      if (timeFound) result.dueTime = timeFound;
      dateFound = null;
      timeFound = null;
      endTimeFound = null;
      timeRange = false;
    } else if (timeFound) {
      result.dueTime = timeFound;
      timeFound = null;
    }
  }
  if (dateFound) result.date = dateFound;
  if (timeFound) result.time = timeFound;
  if (endTimeFound) result.endTime = endTimeFound;

  /* 8) 우선순위 */
  if (!result.urgent && /(긴급|급함|급해|급한|빨리)/.test(text)) result.urgent = true;
  if (!result.important && /(중요|꼭)/.test(text)) result.important = true;

  /* 9) 분류 */
  for (const category of categories) {
    if (category && text.includes(category)) {
      result.category = category;
      break;
    }
  }

  /* 10) 종류 힌트 — 할 일 키워드·마감이 우선, 그다음 일정 키워드·시간 */
  const hasTaskWord = TASK_HINT_WORDS.some((word) => text.includes(word));
  const hasEventWord = EVENT_HINT_WORDS.some((word) => text.includes(word));
  if (result.due || hasTaskWord) result.kindHint = "task";
  else if (hasEventWord || timeRange || timeFound) result.kindHint = "event";

  /* 11) 미리보기 칩 */
  if (result.date) {
    const prefix = dateMatchedByRelative && /(오늘|내일|낼|모레|글피|어제|이번|다음|담|주말|요일)/.test(text) ? "날짜" : "날짜";
    result.hints.push({ key: "date", kind: "date", label: `${prefix} ${shortLabel(result.date)}`, value: result.date });
  }
  if (result.time && result.endTime) {
    result.hints.push({ key: "time", kind: "time", label: `시간 ${result.time}~${result.endTime}`, value: [result.time, result.endTime] });
  } else if (result.time) {
    result.hints.push({ key: "time", kind: "time", label: `시간 ${result.time}`, value: result.time });
  }
  if (result.due) {
    result.hints.push({
      key: "due",
      kind: "due",
      label: `마감 ${shortLabel(result.due)}${result.dueTime ? ` ${result.dueTime}` : ""}`,
      value: result.dueTime ? [result.due, result.dueTime] : [result.due, ""],
    });
  }
  if (result.repeat) {
    result.hints.push({ key: "repeat", kind: "repeat", label: result.repeat.label, value: result.repeat });
  }
  if (result.urgent || result.important) {
    const label = result.urgent && result.important ? "긴급·중요" : result.urgent ? "긴급" : "중요";
    result.hints.push({ key: "priority", kind: "priority", label: `우선순위 ${label}`, value: { urgent: Boolean(result.urgent), important: Boolean(result.important) } });
  }
  if (result.reminder) {
    result.hints.push({ key: "reminder", kind: "reminder", label: result.reminder.label, value: result.reminder });
  }
  if (result.category) {
    result.hints.push({ key: "category", kind: "category", label: `분류 ${result.category}`, value: result.category });
  }
  if (result.kindHint) {
    result.hints.push({ key: "kind", kind: "kind", label: result.kindHint === "task" ? "할 일로" : "일정으로", value: result.kindHint });
  }

  return result;
}
