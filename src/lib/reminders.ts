import { addDaysISO, todayISO } from "@/lib/date";
import {
  chunkText,
  nowKST,
  serializeReminderState,
  type ReminderItem,
  type ReminderState,
  type StoredPushSubscription,
} from "@/lib/push-schedule";

export {
  extractJsonFence,
  formatRemindAt,
  mergeForWrite,
  mergeFromServer,
  nowKST,
  parseReminderState,
  planDueReminders,
  serializeReminderState,
} from "@/lib/push-schedule";
export type {
  PushMeta,
  ReminderItem,
  ReminderState,
  ReminderStatus,
  ReminderTargetResource,
  StoredPushSubscription,
} from "@/lib/push-schedule";

export const REMINDERS_PAGE_TITLE = "[알림목록]";
export const PUSH_SUBS_PAGE_TITLE = "[푸시구독]";

/** Add minutes to a "YYYY-MM-DDTHH:MM" KST string. */
export function addMinutesKST(isoLocal: string, minutes: number): string {
  const clean = isoLocal.length >= 16 ? isoLocal.slice(0, 16) : nowKST();
  const ms = Date.parse(`${clean}:00+09:00`);
  if (Number.isNaN(ms)) return nowKST();
  const next = new Date(ms + minutes * 60_000 + 9 * 3600_000);
  return next.toISOString().slice(0, 16);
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

/** 예전 호출부 호환: 알림 배열만으로 본문을 만든다. */
export function serializeRemindersBody(items: ReminderItem[]): string {
  return serializeStateBody({ items, meta: {} });
}

export function serializeStateBody(state: ReminderState): string {
  return serializeReminderState(state);
}

export function serializePushSubsBody(subs: StoredPushSubscription[]): string {
  const lines: string[] = [
    `# 푸시 알림 등록 기기 (${subs.length}대)`,
    ...subs.map((s, i) => `- ${i + 1}. ${s.deviceLabel ?? "기기"} (${s.createdAt.slice(0, 10)})`),
  ];
  lines.push("", "---", "", ...chunkText(JSON.stringify(subs)));
  return lines.join("\n");
}
