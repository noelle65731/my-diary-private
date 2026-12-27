/**
 * A75: 알림·푸시 발송의 순수 로직(외부 의존 없음).
 *
 * 왜 따로 두는가:
 *  - "언제 보낼지"·"중복을 어떻게 막을지"는 서버(크론 디스패치)와 클라이언트(앱 팝업)가
 *    같은 규칙을 써야 하고, 단위 테스트로 검증할 수 있어야 한다.
 *  - 이 파일은 import가 하나도 없어서 node로 그대로 테스트할 수 있다.
 */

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
  /** A138(C-06): 삭제 톰스톤 — 값이 있으면 지운 알림이며 다른 기기가 다시 살리지 않습니다(구 데이터에는 없는 선택 필드). */
  deletedAt?: string | null;
  /** A138(C-06): 확인(dismissed) 처리된 시각 — 오래된 기록 정리 기준(구 데이터에는 없음). */
  dismissedAt?: string | null;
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

/** 발송 상태 메모. 실패해도 알림 자체는 유지된다(진단용). */
export interface PushMeta {
  /** 마지막으로 실제 발송을 시도한 시각 (ISO) */
  lastDispatchAt?: string | null;
  /** 마지막 발송을 요청한 주체 (github / external / app 등) */
  lastDispatchSource?: string | null;
}

export interface ReminderState {
  items: ReminderItem[];
  meta: PushMeta;
}

export const JSON_START = "```json\n";
export const JSON_END = "\n```";

const WEEKDAYS_KO = ["일", "월", "화", "수", "목", "금", "토"];

/** A135(W-14): UTC 타임스탬프(ISO)를 Asia/Seoul 기준 날짜 "YYYY-MM-DD" 로 자릅니다. */
export function kstDayOf(timestamp: string | null | undefined): string {
  if (!timestamp) return "";
  const at = new Date(timestamp);
  if (Number.isNaN(at.getTime())) return "";
  const parts = new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(at);
  return parts.slice(0, 10);
}

/** 현재 시각을 Asia/Seoul 기준 "YYYY-MM-DDTHH:MM" 으로. */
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

/** "YYYY-MM-DDTHH:MM" 문자열의 날짜 부분으로 요일(한 글자)을 구한다. */
function weekdayOf(datePart: string): string {
  const [y, m, d] = datePart.split("-").map((v) => Number.parseInt(v, 10));
  if (!y || !m || !d) return "";
  return WEEKDAYS_KO[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] ?? "";
}

/** "YYYY-MM-DDTHH:MM" → "12/8(화) 09:00" */
export function formatRemindAt(remindAt: string): string {
  if (!remindAt || remindAt.length < 10) return "";
  const date = remindAt.slice(0, 10);
  const time = remindAt.length >= 16 ? remindAt.slice(11, 16) : "";
  const [, m, d] = date.split("-");
  const monthDay = m && d ? `${Number.parseInt(m, 10)}/${Number.parseInt(d, 10)}` : date;
  const weekday = weekdayOf(date);
  return `${monthDay}${weekday ? `(${weekday})` : ""}${time ? ` ${time}` : ""}`;
}

/** KST 시각 문자열 두 개의 차이(분). b - a */
export function minutesBetween(a: string, b: string): number {
  const start = Date.parse(`${a.slice(0, 16)}:00+09:00`);
  const end = Date.parse(`${b.slice(0, 16)}:00+09:00`);
  if (Number.isNaN(start) || Number.isNaN(end)) return 0;
  return Math.round((end - start) / 60_000);
}

/** ```json 펜스 안의 JSON을 읽는다. 줄바꿈으로 잘라 저장한 본문도 원래대로 붙인다. */
export function extractJsonFence<T>(text: string): T | null {
  try {
    const start = text.indexOf(JSON_START);
    const end = start >= 0 ? text.indexOf(JSON_END, start + JSON_START.length) : -1;
    let raw = start >= 0 && end >= 0 ? text.slice(start + JSON_START.length, end) : text.trim();
    // JSON.stringify 결과의 실제 줄바꿈은 언제나 토큰 사이 공백이다(문자열 내부는 \n 로 이스케이프).
    // 노션 문단 길이 제한 때문에 잘라 저장한 경우를 되돌리기 위해 줄바꿈만 제거한다.
    raw = raw.replace(/[\r\n]+/g, "");
    if (!raw.startsWith("[") && !raw.startsWith("{")) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

/** 저장 본문 → {items, meta}. 예전 형식(배열만)도 그대로 읽는다. */
export function parseReminderState(text: string): ReminderState {
  const parsed = extractJsonFence<unknown>(text);
  if (Array.isArray(parsed)) return { items: parsed as ReminderItem[], meta: {} };
  if (parsed && typeof parsed === "object") {
    const obj = parsed as { items?: unknown; meta?: unknown };
    if (Array.isArray(obj.items)) {
      return { items: obj.items as ReminderItem[], meta: (obj.meta ?? {}) as PushMeta };
    }
  }
  return { items: [], meta: {} };
}

/** 긴 문자열을 노션 문단 하나(2000자 제한)에 들어가게 자른다. 서로게이트 쌍은 쪼개지 않는다. */
export function chunkText(text: string, size = 1800): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < text.length) {
    let end = Math.min(text.length, i + size);
    if (end < text.length) {
      const code = text.charCodeAt(end - 1);
      if (code >= 0xd800 && code <= 0xdbff) end -= 1;
    }
    out.push(text.slice(i, end));
    i = end;
  }
  return out.length > 0 ? out : [""];
}

/**
 * 노션 본문으로 저장할 문자열.
 * 사람이 읽는 요약(위) + 기계가 읽는 JSON(아래) 두 부분.
 * JSON은 압축해서 문단 수를 최소화한다 — 문단 수가 곧 노션 API 호출 수라서
 * 발송이 느려지고 429/500이 나던 원인이었다.
 */
export function serializeReminderState(state: ReminderState): string {
  const items = Array.isArray(state.items) ? state.items : [];
  const meta = state.meta ?? {};
  const active = items
    .filter((item) => item.status !== "dismissed")
    .sort((a, b) => a.remindAt.localeCompare(b.remindAt));
  const lines: string[] = ["# 다이어리 알림 목록"];
  if (active.length === 0) {
    lines.push("예정된 알림이 없습니다.");
  } else {
    for (const item of active.slice(0, 20)) {
      const note = item.note?.trim() ? ` — ${item.note.trim()}` : "";
      lines.push(`- [${formatRemindAt(item.remindAt)}] ${item.targetTitle}${note}`);
    }
  }
  const json = JSON.stringify({ v: 2, items, meta });
  lines.push("", "---", "", "```json", ...chunkText(json), "```");
  return lines.join("\n");
}

export interface PushPayloadPlan {
  title: string;
  body: string;
  tag: string;
  url: string;
  resource: ReminderTargetResource;
  targetId: string;
  reminderId: string;
}

export function buildReminderPayload(reminder: ReminderItem): PushPayloadPlan {
  const kindLabel = reminder.targetResource === "calendar" ? "일정" : "할 일";
  const bodyParts = [reminder.note?.trim(), formatRemindAt(reminder.remindAt)].filter(Boolean);
  return {
    title: `[${kindLabel}] ${reminder.targetTitle}`,
    body: bodyParts.join(" · ") || "설정한 알림 시각입니다.",
    tag: `reminder-${reminder.id}`,
    url: `/?openResource=${encodeURIComponent(reminder.targetResource)}&openId=${encodeURIComponent(reminder.targetId)}`,
    resource: reminder.targetResource,
    targetId: reminder.targetId,
    reminderId: reminder.id,
  };
}

export interface DueGroup {
  key: string;
  /** 같은 대상·같은 시각의 알림들(중복 등록 포함) */
  items: ReminderItem[];
  /** 알림 문구에 쓸 대표 항목(가장 나중에 만든 것 = 최신 제목) */
  primary: ReminderItem;
}

export interface DuePlan {
  /** 보낼 알림 묶음 */
  groups: DueGroup[];
  /** 너무 늦어(기본 6시간) 지금 보내면 오히려 방해가 되는 알림 — 보내지 않고 건너뛴다 */
  skippedLate: ReminderItem[];
}

export interface PlanOptions {
  /** 이 시간(분)보다 늦은 알림은 보내지 않는다. */
  maxLateMinutes?: number;
}

/**
 * 지금 보내야 할 알림을 고른다.
 *  - dismissed 는 제외
 *  - 이미 pushedAt 이 있으면(발송 완료) 제외 — 중복 발송 방지의 핵심
 *  - remindAt 이 미래면 제외
 *  - 같은 대상·같은 시각에 알림이 2개 이상이면 한 번만 보낸다(폰에 2번 울리던 원인)
 */
export function planDueReminders(
  items: ReminderItem[],
  now: string,
  options: PlanOptions = {},
): DuePlan {
  const maxLate = options.maxLateMinutes ?? 6 * 60;
  const grouped = new Map<string, ReminderItem[]>();
  const skippedLate: ReminderItem[] = [];

  for (const item of items) {
    if (!item || !item.remindAt) continue;
    if (item.status === "dismissed") continue;
    if (item.pushedAt) continue;
    if (item.remindAt > now) continue;
    if (minutesBetween(item.remindAt, now) > maxLate) {
      skippedLate.push(item);
      continue;
    }
    const key = `${item.targetResource}:${item.targetId}:${item.remindAt.slice(0, 16)}`;
    const bucket = grouped.get(key);
    if (bucket) bucket.push(item);
    else grouped.set(key, [item]);
  }

  const groups: DueGroup[] = [...grouped.entries()]
    .map(([key, bucket]) => {
      const sorted = [...bucket].sort((a, b) => (a.createdAt ?? "").localeCompare(b.createdAt ?? ""));
      return { key, items: sorted, primary: sorted[sorted.length - 1]! };
    })
    .sort((a, b) => a.primary.remindAt.localeCompare(b.primary.remindAt));

  return { groups, skippedLate };
}

/**
 * A138(C-06): 알림 기록 보존 기간.
 *  - 삭제 톰스톤(deletedAt)과 확인(dismissed) 기록은 이 기간이 지날 때까지 남겨 다른 기기가 북원하지 못하게 한 뒤 정리한다.
 */
export const REMINDER_RETENTION_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;

function reminderTimeMs(value: string | null | undefined): number {
  if (!value) return NaN;
  const text = value.trim();
  // KST 로컬 "YYYY-MM-DDTHH:MM" (시각 없이 날짜만 오면 자정 KST)
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return Date.parse(`${text}T00:00:00+09:00`);
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(text)) return Date.parse(`${text}:00+09:00`);
  return Date.parse(text);
}

/** A138(C-06): 삭제된 알림(톰스톤)인가. */
export function isDeletedReminder(item: ReminderItem | null | undefined): boolean {
  return Boolean(item && item.deletedAt);
}

/** A138(C-06): 삭제를 톰스톤으로 바꾼다 — 목록에서 숨기고 다른 기기에 삭제를 전파한다. */
export function tombstoneReminder(item: ReminderItem, deletedAt: string): ReminderItem {
  return { ...item, status: "dismissed", deletedAt, dismissedAt: item.dismissedAt ?? deletedAt };
}

/**
 * A138(C-06): 오래된 삭제 톰스톤·확인(dismissed) 기록을 정리한다 — JSON 무한 확장 방지(기본 30일).
 *  - deletedAt 이 있으면 그 시각, dismissed 는 dismissedAt(없으면 remindAt·createdAt) 기준.
 *  - 시각을 읽을 수 없으면 보존한다(구 데이터도 안전하게).
 */
export function pruneReminderItems(
  items: ReminderItem[],
  nowMs: number = Date.now(),
  retentionDays: number = REMINDER_RETENTION_DAYS,
): ReminderItem[] {
  const cutoff = nowMs - retentionDays * DAY_MS;
  return (Array.isArray(items) ? items : []).filter((item) => {
    if (!item) return false;
    if (item.deletedAt) {
      const at = reminderTimeMs(item.deletedAt);
      return Number.isNaN(at) || at > cutoff;
    }
    if (item.status === "dismissed") {
      const at = reminderTimeMs(item.dismissedAt) || reminderTimeMs(item.remindAt) || reminderTimeMs(item.createdAt);
      return Number.isNaN(at) || at > cutoff;
    }
    return true;
  });
}

/** 어느 한쪽에 삭제 톰스톤이 있으면 삭제가 이긴다. */
function mergeDeletedReminder(local: ReminderItem, remote: ReminderItem): ReminderItem {
  const deletedAt = local.deletedAt ?? remote.deletedAt ?? "";
  const base = local.deletedAt ? local : remote;
  return { ...base, status: "dismissed", deletedAt, dismissedAt: base.dismissedAt ?? deletedAt };
}

/** 머지 결과를 remindAt 순으로 정렬(동률이면 id 순). */
function sortReminders(items: ReminderItem[]): ReminderItem[] {
  return items.sort((a, b) => (a.remindAt ?? "").localeCompare(b.remindAt ?? "") || String(a.id).localeCompare(String(b.id)));
}

/**
 * 클라이언트가 노션에 알림 목록을 쓸 때, 서버가 찍어 둔 발송 기록(pushedAt)을 지우지 않게 한다.
 * (이걸 지워서 이미 보낸 알림이 다시 발송되던 것이 '2번 울림'의 원인이었다.)
 *
 * A138(C-06): `local.map` 만 반환하던 것을 **합집합 병합**으로 바꿉니다 — 로컬에 없던 원격 전용 항목(다른 기기에서 추가한 알림)을
 * 덮어써 사라지지 않게 유지하고, 삭제는 deletedAt 톰스톤으로 남깁니다. 오래된 톰스톤·dismissed 는 정리합니다.
 */
export function mergeForWrite(
  local: ReminderItem[],
  remote: ReminderItem[],
  options: { nowMs?: number; retentionDays?: number } = {},
): ReminderItem[] {
  const byId = new Map<string, ReminderItem>();
  for (const r of Array.isArray(remote) ? remote : []) if (r?.id) byId.set(r.id, r);
  for (const item of Array.isArray(local) ? local : []) {
    if (!item?.id) continue;
    const r = byId.get(item.id);
    if (!r) {
      // 로컬에만 있는 항목(예: 오프라인에서 추가)은 살립니다.
      byId.set(item.id, item);
      continue;
    }
    if (r.deletedAt || item.deletedAt) {
      byId.set(item.id, mergeDeletedReminder(item, r));
      continue;
    }
    // 스누즈/시각 변경은 사용자의 최신 의도 → 로컬 우선
    if (r.remindAt !== item.remindAt) {
      byId.set(item.id, item);
      continue;
    }
    if (item.status === "dismissed" || r.status === "dismissed") {
      const dismissedAt = item.dismissedAt ?? r.dismissedAt;
      byId.set(item.id, {
        ...item,
        status: "dismissed",
        ...(dismissedAt ? { dismissedAt } : {}),
      });
      continue;
    }
    if (r.pushedAt && !item.pushedAt) {
      byId.set(item.id, { ...item, status: "triggered", pushedAt: r.pushedAt });
      continue;
    }
    byId.set(item.id, item);
  }
  // 원격 전용 항목은 byId 에 그대로 남아 합집합이 됩니다.
  return sortReminders(pruneReminderItems([...byId.values()], options.nowMs, options.retentionDays));
}

/**
 * 서버에서 읽은 목록을 로컬 목록에 합친다.
 * 서버가 발송 기록의 주인이고, 로컬은 스누즈처럼 아직 저장 전인 변경만 유지한다.
 * A138(C-06): 삭제 톰스톤(deletedAt)은 어느 쪽에 있든 삭제가 이겨 다른 기기에서 지운 알림을 되살리지 않습니다.
 */
export function mergeFromServer(
  local: ReminderItem[],
  remote: ReminderItem[],
  options: { nowMs?: number; retentionDays?: number } = {},
): ReminderItem[] {
  const merged = new Map<string, ReminderItem>();
  for (const item of Array.isArray(local) ? local : []) if (item?.id) merged.set(item.id, item);
  for (const r of Array.isArray(remote) ? remote : []) {
    if (!r?.id) continue;
    const l = merged.get(r.id);
    if (!l) {
      merged.set(r.id, r);
      continue;
    }
    if (r.deletedAt || l.deletedAt) {
      merged.set(r.id, mergeDeletedReminder(l, r));
      continue;
    }
    if (l.remindAt !== r.remindAt) {
      // A104: 이미 울린(triggered) 로컬 항목이 원격에서 확인(dismissed)됐으면 중복 팝업 방지를 위해 원격을 따릅니다.
      if (r.status === "dismissed" && l.status === "triggered") {
        merged.set(r.id, { ...l, status: "dismissed", pushedAt: r.pushedAt ?? l.pushedAt ?? null });
      }
      continue;
    }
    const status: ReminderStatus =
      r.status === "dismissed" || l.status === "dismissed"
        ? "dismissed"
        : r.pushedAt
          ? "triggered"
          : l.status;
    const dismissedAt = r.dismissedAt ?? l.dismissedAt;
    const nextItem: ReminderItem = {
      ...l,
      ...r,
      status,
      pushedAt: r.pushedAt ?? l.pushedAt ?? null,
      ...(dismissedAt ? { dismissedAt } : {}),
    };
    merged.set(r.id, nextItem);
  }
  return sortReminders(pruneReminderItems([...merged.values()], options.nowMs, options.retentionDays));
}

/**
 * 선점(발송 전 기록)이 살아남았는지 확인한다.
 * 동시에 돌던 다른 실행이 나중에 덮어썼다면 그쪽만 발송하게 된다(중복 발송 방지).
 */
export function claimSurvived(items: ReminderItem[], itemIds: string[], stamp: string): boolean {
  const byId = new Map(items.map((item) => [item.id, item]));
  return itemIds.every((id) => byId.get(id)?.pushedAt === stamp);
}
