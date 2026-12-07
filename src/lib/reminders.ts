import { addDaysISO, formatShort, todayISO, weekdayKo } from "@/lib/date";

export type ReminderTargetResource = "calendar" | "projects";
export type ReminderStatus = "pending" | "triggered" | "dismissed";

export interface ReminderItem {
  id: string;
  targetResource: ReminderTargetResource;
  targetId: string;
  targetTitle: string;
  /** Local KST datetime: "YYYY-MM-DDTHH:MM" */
  remindAt: string;
  /** Optional short memo shown inside the notification */
  note?: string;
  status: ReminderStatus;
  /** ISO timestamp when Web Push was dispatched (prevents duplicate pushes) */
  pushedAt?: string | null;
  createdAt: string;
}

export interface StoredPushSubscription {
  endpoint: string;
  keys: {
    p256dh: string;
    auth: string;
  };
  deviceLabel?: string;
  createdAt: string;
}

export const REMINDERS_PAGE_TITLE = "[알림목록]";
export const PUSH_SUBS_PAGE_TITLE = "[푸시구독]";

const JSON_START = "```json\n";
const JSON_END = "\n```";

/** Current time in Asia/Seoul formatted as "YYYY-MM-DDTHH:MM". */
export function nowKST(): string {
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  const hour = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}-${get("month")}-${get("day")}T${hour}:${get("minute")}`;
}

/** Add minutes to a "YYYY-MM-DDTHH:MM" KST string. */
export function addMinutesKST(isoLocal: string, minutes: number): string {
  const clean = isoLocal.length >= 16 ? isoLocal.slice(0, 16) : nowKST();
  const ms = Date.parse(`${clean}:00+09:00`);
  if (Number.isNaN(ms)) return nowKST();
  const next = new Date(ms + minutes * 60_000 + 9 * 3600_000);
  return next.toISOString().slice(0, 16);
}

/** Format "YYYY-MM-DDTHH:MM" as "12.10(목) 09:00". */
export function formatRemindAt(remindAt: string): string {
  if (!remindAt || remindAt.length < 10) return "";
  const date = remindAt.slice(0, 10);
  const time = remindAt.length >= 16 ? remindAt.slice(11, 16) : "";
  return `${formatShort(date)}(${weekdayKo(date)})${time ? ` ${time}` : ""}`;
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

export function extractJsonFence<T>(text: string): T | null {
  try {
    const start = text.indexOf(JSON_START);
    const end = start >= 0 ? text.indexOf(JSON_END, start + JSON_START.length) : -1;
    const raw = start >= 0 && end >= 0 ? text.slice(start + JSON_START.length, end) : text.trim();
    if (!raw.startsWith("[") && !raw.startsWith("{")) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function serializeRemindersBody(items: ReminderItem[]): string {
  const active = items.filter((r) => r.status !== "dismissed").sort((a, b) => a.remindAt.localeCompare(b.remindAt));
  const lines: string[] = ["# 다이어리 알림 목록"];
  if (active.length === 0) {
    lines.push("예정된 알림이 없습니다.");
  } else {
    for (const item of active.slice(0, 40)) {
      const note = item.note?.trim() ? ` — ${item.note.trim()}` : "";
      lines.push(`- [${formatRemindAt(item.remindAt)}] ${item.targetTitle}${note}`);
    }
  }
  lines.push(`\n---\n${JSON_START}${JSON.stringify(items, null, 2)}${JSON_END}`);
  return lines.join("\n");
}

export function serializePushSubsBody(subs: StoredPushSubscription[]): string {
  const lines: string[] = [
    `# 푸시 알림 등록 기기 (${subs.length}대)`,
    ...subs.map((s, i) => `- ${i + 1}. ${s.deviceLabel ?? "기기"} (${s.createdAt.slice(0, 10)})`),
    `\n---\n${JSON_START}${JSON.stringify(subs, null, 2)}${JSON_END}`,
  ];
  return lines.join("\n");
}
