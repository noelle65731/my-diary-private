import { addDaysISO, todayISO } from "./date";
import {
  chunkText,
  kstDayOf,
  nowKST,
  serializeReminderState,
  type ReminderItem,
  type ReminderState,
  type StoredPushSubscription,
} from "./push-schedule";

export {
  extractJsonFence,
  formatRemindAt,
  isDeletedReminder,
  mergeForWrite,
  mergeFromServer,
  nowKST,
  parseReminderState,
  planDueReminders,
  pruneReminderItems,
  REMINDER_RETENTION_DAYS,
  serializeReminderState,
  tombstoneReminder,
} from "./push-schedule";
export type {
  PushMeta,
  ReminderItem,
  ReminderState,
  ReminderStatus,
  ReminderTargetResource,
  StoredPushSubscription,
} from "./push-schedule";

/* A135: 시스템 페이지 제목 상수는 `lib/system-pages.ts` 한 곳에서 관리하고 여기서 다시 내보냅니다. */
export { REMINDERS_PAGE_TITLE, PUSH_SUBS_PAGE_TITLE } from "./system-pages";

/** Add minutes to a "YYYY-MM-DDTHH:MM" KST string. */
export function addMinutesKST(isoLocal: string, minutes: number): string {
  const clean = isoLocal.length >= 16 ? isoLocal.slice(0, 16) : nowKST();
  const ms = Date.parse(`${clean}:00+09:00`);
  if (Number.isNaN(ms)) return nowKST();
  const next = new Date(ms + minutes * 60_000 + 9 * 3600_000);
  return next.toISOString().slice(0, 16);
}

/** 알림 시각이 이미 지났는지(같은 분 포함) — 지난 시각으로는 알림을 새로 등록하지 않는다. */
export function isPastRemindAt(remindAt: string, now: string = nowKST()): boolean {
  if (!remindAt || remindAt.length < 16) return false;
  return remindAt.slice(0, 16) <= now.slice(0, 16);
}

/** Customizable quick-add reminder preset shown in ReminderField & DraftReminderField. */
export type ReminderPreset =
  | {
      id: string;
      kind: "day";
      /** 0 = 당일, -1 = 1일 전, -3 = 3일 전 */
      offsetDays: number;
      /** "HH:MM" (고정 시각 또는 시작 시각이 없을 때 기본 시각, 기본 "09:00") */
      time: string;
      /** true면 일정·할 일에 시작 시각이 있을 때 그 시각을 따르고, 없으면 time(09:00)을 사용 */
      useItemTime?: boolean;
      /** 비워두면 offsetDays·time으로 자동 생성 */
      label?: string;
    }
  | {
      id: string;
      kind: "before";
      /** 기준 시각보다 몇 분 전 (예: 120 = 2시간 전, 30 = 30분 전) */
      minutesBefore: number;
      /** 비워두면 minutesBefore로 자동 생성 */
      label?: string;
    };

export const DEFAULT_REMINDER_PRESETS: ReminderPreset[] = [
  { id: "preset-before-120m", kind: "before", minutesBefore: 120, label: "2시간 전" },
  { id: "preset-day-0-0900", kind: "day", offsetDays: 0, time: "09:00", useItemTime: false, label: "당일 09:00" },
  { id: "preset-day-1-smart", kind: "day", offsetDays: -1, time: "09:00", useItemTime: true, label: "1일 전" },
  { id: "preset-day-3-smart", kind: "day", offsetDays: -3, time: "09:00", useItemTime: true, label: "3일 전" },
];

const TIME_RE = /^\d{2}:\d{2}$/;

/** Extract "HH:MM" from explicit baseTime or ISO baseDate, or return null if untimed/all-day. */
export function extractBaseTime(
  baseDate: string | null | undefined,
  baseTime: string | null | undefined,
): string | null {
  if (baseTime && TIME_RE.test(baseTime.slice(0, 5))) return baseTime.slice(0, 5);
  const fromDate = baseDate && /^\d{4}-\d{2}-\d{2}T(\d{2}:\d{2})/.exec(baseDate)?.[1];
  return fromDate ?? null;
}

/** Whether the item has an explicit start time (required for relative 'before' presets). */
export function hasBaseTime(
  baseDate: string | null | undefined,
  baseTime: string | null | undefined,
): boolean {
  return extractBaseTime(baseDate, baseTime) !== null;
}

/** Format a human-friendly button label for a reminder preset. */
export function formatReminderPresetLabel(preset: ReminderPreset): string {
  const custom = preset.label?.trim();
  if (custom) return custom;
  if (preset.kind === "before") {
    const mins = Math.max(0, Math.round(preset.minutesBefore));
    if (mins === 0) return "정각";
    if (mins % 60 === 0) return `${mins / 60}시간 전`;
    if (mins > 60) return `${Math.floor(mins / 60)}시간 ${mins % 60}분 전`;
    return `${mins}분 전`;
  }
  const time = TIME_RE.test(preset.time) ? preset.time : "09:00";
  if (preset.offsetDays === 0) return preset.useItemTime ? "당일 같은 시각" : `당일 ${time}`;
  const abs = Math.abs(Math.round(preset.offsetDays));
  const dir = preset.offsetDays < 0 ? "전" : "후";
  const dayText = abs % 7 === 0 ? `${abs / 7}주일 ${dir}` : `${abs}일 ${dir}`;
  if (preset.useItemTime) return dayText;
  return time === "09:00" ? dayText : `${dayText} ${time}`;
}

/** Describe a preset's rule clearly for the Settings list. */
export function describeReminderPreset(preset: ReminderPreset): string {
  if (preset.kind === "before") {
    const mins = Math.max(0, Math.round(preset.minutesBefore));
    if (mins === 0) return "시작 시각 정각 (시간 미설정 시 안내)";
    const span =
      mins % 60 === 0
        ? `${mins / 60}시간`
        : mins > 60
          ? `${Math.floor(mins / 60)}시간 ${mins % 60}분`
          : `${mins}분`;
    return `시작 시각 ${span} 전 (시간 미설정 시 안내)`;
  }
  const time = TIME_RE.test(preset.time) ? preset.time : "09:00";
  if (preset.offsetDays === 0) {
    return preset.useItemTime ? `당일 같은 시각 (시간 없으면 ${time})` : `당일 ${time} 고정`;
  }
  const abs = Math.abs(Math.round(preset.offsetDays));
  const dir = preset.offsetDays < 0 ? "전" : "후";
  const dayText = abs % 7 === 0 ? `${abs / 7}주일 ${dir}` : `${abs}일 ${dir}`;
  return preset.useItemTime ? `${dayText} 같은 시각 (시간 없으면 ${time})` : `${dayText} ${time} 고정`;
}

/** Validate and normalize persisted reminder presets (localStorage / Notion sync). */
export function normalizeReminderPresets(raw: unknown): ReminderPreset[] {
  if (!Array.isArray(raw)) return DEFAULT_REMINDER_PRESETS;
  const out: ReminderPreset[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < raw.length; i++) {
    const entry = raw[i];
    if (!entry || typeof entry !== "object") continue;
    const obj = entry as Record<string, unknown>;
    const rawId = typeof obj.id === "string" && obj.id.trim() ? obj.id.trim() : `preset-${i}`;
    const id = seen.has(rawId) ? `${rawId}-${i}` : rawId;
    const label = typeof obj.label === "string" && obj.label.trim() ? obj.label.trim().slice(0, 20) : undefined;

    if (obj.kind === "before") {
      const minutesBefore = Number(obj.minutesBefore);
      if (!Number.isFinite(minutesBefore) || minutesBefore < 0 || minutesBefore > 60 * 24 * 30) continue;
      seen.add(id);
      out.push({ id, kind: "before", minutesBefore: Math.round(minutesBefore), ...(label ? { label } : {}) });
    } else if (obj.kind === "day") {
      const offsetDays = Number(obj.offsetDays);
      if (!Number.isFinite(offsetDays) || offsetDays < -365 || offsetDays > 365) continue;
      const time = typeof obj.time === "string" && TIME_RE.test(obj.time.trim()) ? obj.time.trim() : "09:00";
      const useItemTime = Boolean(obj.useItemTime);
      seen.add(id);
      out.push({ id, kind: "day", offsetDays: Math.round(offsetDays), time, useItemTime, ...(label ? { label } : {}) });
    }
  }
  return out;
}

/** Build a preset KST remindAt relative to an item's base date (defaults to today). */
export function presetRemindAt(
  baseDate: string | null | undefined,
  offsetDays: number,
  time = "09:00",
): string {
  const anchor = baseDate && /^\d{4}-\d{2}-\d{2}/.test(baseDate) ? baseDate.slice(0, 10) : todayISO();
  const day = addDaysISO(anchor, offsetDays);
  return `${day}T${time}`;
}

/**
 * Compute the KST remindAt ("YYYY-MM-DDTHH:MM") for any ReminderPreset.
 * Returns `null` when a `before` preset is invoked on an untimed/all-day item.
 */
export function resolvePresetRemindAt(
  baseDate: string | null | undefined,
  baseTime: string | null | undefined,
  preset: ReminderPreset,
): string | null {
  const anchorTime = extractBaseTime(baseDate, baseTime);
  if (preset.kind === "day") {
    const fallback = TIME_RE.test(preset.time) ? preset.time : "09:00";
    const resolvedTime = preset.useItemTime && anchorTime ? anchorTime : fallback;
    return presetRemindAt(baseDate, preset.offsetDays, resolvedTime);
  }
  if (!anchorTime) return null;
  const anchorDate = baseDate && /^\d{4}-\d{2}-\d{2}/.test(baseDate) ? baseDate.slice(0, 10) : todayISO();
  return addMinutesKST(`${anchorDate}T${anchorTime}`, -Math.max(0, Math.round(preset.minutesBefore)));
}

export function serializeStateBody(state: ReminderState): string {
  return serializeReminderState(state);
}

export function serializePushSubsBody(subs: StoredPushSubscription[]): string {
  const lines: string[] = [
    `# 푸시 알림 등록 기기 (${subs.length}대)`,
    /* A135(W-14): 날짜는 KST 기준 — 예전에는 UTC 로 잘려 한국 새벽 0~8시에 어제 날짜가 찍혔습니다. */
    ...subs.map((s, i) => `- ${i + 1}. ${s.deviceLabel ?? "기기"} (${kstDayOf(s.createdAt) || nowKST().slice(0, 10)})`),
  ];
  lines.push("", "---", "", ...chunkText(JSON.stringify(subs)));
  return lines.join("\n");
}
