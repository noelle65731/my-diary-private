import * as webpush from "web-push";
import { DB_IDS } from "@/lib/db-config";
import { buildProperties } from "@/lib/notion-map";
import {
  createPage,
  hasNotionToken,
  queryDatabase,
  readPageBody,
  replacePageBody,
  type NotionPage,
} from "@/lib/notion";
import {
  PUSH_SUBS_PAGE_TITLE,
  REMINDERS_PAGE_TITLE,
  extractJsonFence,
  nowKST,
  parseReminderState,
  serializePushSubsBody,
  serializeStateBody,
  type ReminderItem,
  type ReminderState,
  type StoredPushSubscription,
} from "@/lib/reminders";
import { findSystemPage as resolveSystemPage } from "@/lib/system-pages";

export function vapidPublicKey(): string {
  return (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "").trim();
}

export function vapidPrivateKey(): string {
  return (process.env.VAPID_PRIVATE_KEY ?? "").trim();
}

export function isPushConfigured(): boolean {
  return Boolean(vapidPublicKey() && vapidPrivateKey());
}

function configureWebPush(): boolean {
  if (!isPushConfigured()) return false;
  const subject = (process.env.VAPID_SUBJECT ?? "mailto:my-diary@example.com").trim();
  webpush.setVapidDetails(subject, vapidPublicKey(), vapidPrivateKey());
  return true;
}

function pageTitle(page: NotionPage): string {
  const prop = page.properties?.["제목"] as { title?: { plain_text?: string }[] } | undefined;
  return (prop?.title ?? []).map((t) => t.plain_text ?? "").join("").trim();
}

async function findSystemPage(title: string): Promise<NotionPage | null> {
  const dbId = DB_IDS.calendar;
  if (!dbId || !hasNotionToken()) return null;
  const pages = await queryDatabase(dbId, {
    filter: {
      property: "제목",
      title: { equals: title },
    },
    /* A135(C-01 · C-02 · S-01): 명시적 정렬(최신 수정 우선) + 공용 resolver — 같은 제목 페이지가 2개면 경고 후 최신을 씁니다. */
    sorts: [{ timestamp: "last_edited_time", direction: "descending" }],
    pageSize: 20,
  });
  const candidates = pages
    .filter((p) => !p.archived)
    .map((p) => ({ page: p, id: p.id, title: pageTitle(p), archived: p.archived, lastEditedTime: p.last_edited_time ?? null }));
  const { page } = resolveSystemPage(candidates, title);
  return page?.page ?? null;
}

async function ensureSystemPage(title: string, initialBody: string): Promise<string | null> {
  const existing = await findSystemPage(title);
  if (existing) return existing.id;
  const dbId = DB_IDS.calendar;
  if (!dbId || !hasNotionToken()) return null;
  const props = buildProperties("calendar", {
    title,
    kind: "월간 메모",
    category: "개인",
    /* A92: 서버(Vercel)는 UTC 로 돌아서 `toISOString().slice(0,10)` 은 한국 새벽 0~9시에 어제 날짜가 됩니다. */
    date: nowKST().slice(0, 10),
    hidden: true,
    memo: "시스템 자동 관리 (알림/푸시)",
  });
  const created = await createPage(dbId, props);
  await replacePageBody(created.id, initialBody);
  return created.id;
}

/* ------------------------------------------------------------------ */
/* 알림 목록 (아이템 + 발송 메모)                                        */
/* ------------------------------------------------------------------ */

export async function loadReminderStateFromNotion(): Promise<{
  pageId: string | null;
  state: ReminderState;
}> {
  const page = await findSystemPage(REMINDERS_PAGE_TITLE);
  if (!page) return { pageId: null, state: { items: [], meta: {} } };
  const body = await readPageBody(page.id);
  return { pageId: page.id, state: parseReminderState(body.text) };
}

export async function saveReminderStateToNotion(state: ReminderState): Promise<boolean> {
  const body = serializeStateBody(state);
  const pageId = await ensureSystemPage(REMINDERS_PAGE_TITLE, body);
  if (!pageId) return false;
  await replacePageBody(pageId, body);
  return true;
}

/* ------------------------------------------------------------------ */
/* 푸시 구독                                                            */
/* ------------------------------------------------------------------ */

export async function loadPushSubsFromNotion(): Promise<{
  pageId: string | null;
  subs: StoredPushSubscription[];
}> {
  const page = await findSystemPage(PUSH_SUBS_PAGE_TITLE);
  if (!page) return { pageId: null, subs: [] };
  const body = await readPageBody(page.id);
  const parsed = extractJsonFence<StoredPushSubscription[]>(body.text);
  return { pageId: page.id, subs: Array.isArray(parsed) ? parsed : [] };
}

export async function savePushSubsToNotion(subs: StoredPushSubscription[]): Promise<boolean> {
  const body = serializePushSubsBody(subs);
  const pageId = await ensureSystemPage(PUSH_SUBS_PAGE_TITLE, body);
  if (!pageId) return false;
  await replacePageBody(pageId, body);
  return true;
}

/* ------------------------------------------------------------------ */
/* 발송                                                                 */
/* ------------------------------------------------------------------ */

export interface PushPayload {
  title: string;
  body: string;
  tag?: string;
  url?: string;
  resource?: string;
  targetId?: string;
  reminderId?: string;
}

export async function sendPushToSubscriptions(
  subs: StoredPushSubscription[],
  payload: PushPayload,
): Promise<{ sent: number; expiredEndpoints: string[]; errors: string[] }> {
  if (!configureWebPush() || subs.length === 0) {
    return { sent: 0, expiredEndpoints: [], errors: [] };
  }
  const serialized = JSON.stringify(payload);
  let sent = 0;
  const expiredEndpoints: string[] = [];
  const errors: string[] = [];

  await Promise.all(
    subs.map(async (sub) => {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: sub.keys,
          },
          serialized,
          { TTL: 60 * 60 * 6 },
        );
        sent += 1;
      } catch (err: unknown) {
        const statusCode = (err as { statusCode?: number })?.statusCode;
        if (statusCode === 404 || statusCode === 410) {
          expiredEndpoints.push(sub.endpoint);
        } else {
          errors.push(err instanceof Error ? err.message : String(err));
        }
      }
    }),
  );

  return { sent, expiredEndpoints, errors };
}
