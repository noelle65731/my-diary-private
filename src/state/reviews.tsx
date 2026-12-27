"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useData } from "@/state/store";
import {
  DEFAULT_REVIEW_PREFS,
  createEmptyReview,
  hasReviewContent,
  type ReviewPeriodType,
  type ReviewPreferences,
  type ReviewRecord,
} from "@/lib/review";
import { localDayOf } from "@/lib/date";
import { collectLatestByPrefix, REVIEW_TITLE_PREFIX } from "@/lib/system-pages";

const REVIEWS_STORAGE_KEY = "my-diary:reviews:v1";
const PREFS_STORAGE_KEY = "my-diary:review-prefs:v1";
const LAST_TYPE_KEY = "my-diary:review-last-type:v1";
const NOTION_TITLE_PREFIX = REVIEW_TITLE_PREFIX;
const JSON_START = "```json\n";
const JSON_END = "\n```";

type ReviewMap = Record<string, ReviewRecord>;
type PrefsByType = Record<ReviewPeriodType, ReviewPreferences>;

export type ReviewSaveStatus = "idle" | "saving" | "saved" | "error";

function readReviewsLocal(): ReviewMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(REVIEWS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" ? (parsed as ReviewMap) : {};
  } catch {
    return {};
  }
}

function writeReviewsLocal(map: ReviewMap) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(REVIEWS_STORAGE_KEY, JSON.stringify(map));
  } catch {
    /* ignore storage quota */
  }
}

function readPrefsLocal(): PrefsByType {
  const defaults: PrefsByType = {
    weekly: { ...DEFAULT_REVIEW_PREFS },
    monthly: { ...DEFAULT_REVIEW_PREFS },
  };
  if (typeof window === "undefined") return defaults;
  try {
    const raw = window.localStorage.getItem(PREFS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<PrefsByType>;
    return {
      weekly: { ...DEFAULT_REVIEW_PREFS, ...(parsed.weekly ?? {}) },
      monthly: { ...DEFAULT_REVIEW_PREFS, ...(parsed.monthly ?? {}) },
    };
  } catch {
    return defaults;
  }
}

export function readLastReviewType(): ReviewPeriodType {
  if (typeof window === "undefined") return "weekly";
  try {
    const raw = window.localStorage.getItem(LAST_TYPE_KEY);
    return raw === "monthly" ? "monthly" : "weekly";
  } catch {
    return "weekly";
  }
}

export function writeLastReviewType(type: ReviewPeriodType) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LAST_TYPE_KEY, type);
  } catch {
    /* ignore */
  }
}

function parseReviewFromBody(text: string): ReviewRecord | null {
  try {
    const start = text.indexOf(JSON_START);
    const end = start >= 0 ? text.indexOf(JSON_END, start + JSON_START.length) : -1;
    const raw = start >= 0 && end >= 0 ? text.slice(start + JSON_START.length, end) : text.trim();
    if (!raw.startsWith("{")) return null;
    const parsed = JSON.parse(raw) as Partial<ReviewRecord>;
    if (!parsed || typeof parsed.reviewKey !== "string") return null;
    return {
      ...createEmptyReview(
        parsed.periodType === "monthly" ? "monthly" : "weekly",
        parsed.periodStart ?? "",
        parsed.periodEnd ?? "",
      ),
      ...parsed,
    };
  } catch {
    return null;
  }
}

function serializeReviewToBody(record: ReviewRecord): string {
  const lines: string[] = [];
  const label = record.periodType === "weekly" ? "주간 회고" : "월간 회고";
  lines.push(`# ${label} (${record.periodStart} ~ ${record.periodEnd})`);
  if (record.status === "finalized" && record.finalizedAt) {
    lines.push(`확정일: ${localDayOf(record.finalizedAt)}`);
  }
  if (record.completedComment.trim()) lines.push(`\n## 완료 코멘트\n${record.completedComment.trim()}`);
  if (record.inProgressComment.trim()) lines.push(`\n## 진행 중 코멘트\n${record.inProgressComment.trim()}`);
  if (record.improvementItems.length > 0 || record.improvementComment.trim()) {
    lines.push("\n## 개선 및 지원 필요");
    for (const item of record.improvementItems) {
      lines.push(`- ${item.title}${item.comment.trim() ? `: ${item.comment.trim()}` : ""}`);
    }
    if (record.improvementComment.trim()) lines.push(record.improvementComment.trim());
  }
  if (record.nextStepsComment.trim()) lines.push(`\n## 다음 기간 계획 메모\n${record.nextStepsComment.trim()}`);
  if (record.freeMemo.trim()) lines.push(`\n## 자유 회고 메모\n${record.freeMemo.trim()}`);
  lines.push(`\n---\n${JSON_START}${JSON.stringify(record, null, 2)}${JSON_END}`);
  return lines.join("\n");
}

/**
 * Manages ReviewRecords with localStorage instant persistence + non-destructive Notion
 * synchronization using the existing `calendar` DB (hidden 주간 메모 / 월간 메모 pages).
 */
export function useReviews() {
  const { data, create, fetchBody, saveBody, demo } = useData();
  const [reviews, setReviews] = useState<ReviewMap>(() => readReviewsLocal());
  const reviewsRef = useRef(reviews);
  reviewsRef.current = reviews;
  const [prefsByType, setPrefsByType] = useState<PrefsByType>(() => readPrefsLocal());
  const [saveStatus, setSaveStatus] = useState<ReviewSaveStatus>("idle");
  const timersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});
  const fetchedKeysRef = useRef<Set<string>>(new Set());
  const pendingRetryRef = useRef<ReviewRecord | null>(null);

  /**
   * Map reviewKey → Notion calendar page ID (hidden 주간 메모 / 월간 메모).
   * A135(C-02 · C-07 · S-01): 같은 키의 `[회고]` 페이지가 2개면(예: weekly:2026-12-21 중복)
   * 배열 순서가 아니라 **최신 `updatedAt` 페이지**를 씁니다 — 공용 `collectLatestByPrefix`.
   */
  const notionPageByKey = useMemo(() => {
    const { map: latest, duplicates } = collectLatestByPrefix(data.calendar, NOTION_TITLE_PREFIX);
    const out = new Map<string, string>();
    for (const [key, item] of latest) out.set(key, item.id);
    if (duplicates.size > 0 && typeof console !== "undefined") {
      console.warn(`[reviews] 중복 [회고] 페이지 감지: ${[...duplicates.entries()].map(([key, list]) => `${key} (+${list.length})`).join(", ")} — 최신 페이지를 사용합니다.`);
    }
    return out;
  }, [data.calendar]);

  /**
   * A135(C-07): 저장이 겹치면 같은 키에 `[회고]` 페이지가 두 개 만들어지던 문제 —
   * 첫 저장이 만든 페이지 id 를 새 렌더를 기다리지 않고 이 ref 에 즉시 기록하고,
   * 같은 키의 저장은 promise 체인으로 한 줄씩 직렬화합니다.
   */
  const createdPageRef = useRef<Map<string, string>>(new Map());
  const persistChainRef = useRef<Map<string, Promise<void>>>(new Map());

  /** Hydrate a specific reviewKey from Notion if a remote page exists and is newer. */
  const syncKeyFromNotion = useCallback(
    async (reviewKey: string) => {
      if (demo) return;
      const pageId = createdPageRef.current.get(reviewKey) ?? notionPageByKey.get(reviewKey);
      if (!pageId || fetchedKeysRef.current.has(reviewKey)) return;
      fetchedKeysRef.current.add(reviewKey);
      const payload = await fetchBody("calendar", pageId);
      if (!payload?.text) return;
      const remote = parseReviewFromBody(payload.text);
      if (!remote) return;
      const local = reviewsRef.current[reviewKey];
      if (!local || remote.updatedAt > local.updatedAt) {
        setReviews((current) => {
          const next = { ...current, [reviewKey]: remote };
          writeReviewsLocal(next);
          return next;
        });
      }
    },
    [demo, fetchBody, notionPageByKey],
  );

  const persistToNotion = useCallback(
    (record: ReviewRecord): Promise<void> => {
      const key = record.reviewKey;
      const previous = persistChainRef.current.get(key) ?? Promise.resolve();
      /* A135(C-07): 같은 키의 저장을 직렬화 — 앞 저장이 페이지를 만든 뒤 다음 저장이 그 id 로 본문을 고칩니다. */
      const run = previous.catch(() => undefined).then(async () => {
        if (demo) {
          setSaveStatus("saved");
          return;
        }
        setSaveStatus("saving");
        try {
          let pageId = createdPageRef.current.get(key) ?? notionPageByKey.get(key);
          if (!pageId) {
            const created = await create(
              "calendar",
              {
                title: `${NOTION_TITLE_PREFIX}${record.reviewKey}`,
                kind: record.periodType === "weekly" ? "주간 메모" : "월간 메모",
                category: "개인",
                date: record.periodStart,
                weekKey: record.periodStart,
                baseDate: record.periodStart,
                hidden: true,
                memo: `${record.periodStart} ~ ${record.periodEnd} 회고`,
              },
              { silent: true, skipHistory: true },
            );
            if (!created) {
              pendingRetryRef.current = record;
              setSaveStatus("error");
              return;
            }
            pageId = created.id;
          }
          /* 생성 직후 즉시 기록 — 다음 저장(같은 렌더의 옛 맵을 들고 있어도)이 다시 create 하지 않습니다. */
          createdPageRef.current.set(key, pageId);
          const ok = await saveBody("calendar", pageId, serializeReviewToBody(record), { silent: true });
          if (ok) {
            pendingRetryRef.current = null;
            setSaveStatus("saved");
          } else {
            pendingRetryRef.current = record;
            setSaveStatus("error");
          }
        } catch {
          pendingRetryRef.current = record;
          setSaveStatus("error");
        }
      });
      persistChainRef.current.set(key, run);
      return run;
    },
    [create, demo, notionPageByKey, saveBody],
  );

  const saveReview = useCallback(
    (next: ReviewRecord, immediate = false) => {
      const stamped: ReviewRecord = { ...next, updatedAt: new Date().toISOString() };
      setReviews((current) => {
        const map = { ...current, [stamped.reviewKey]: stamped };
        writeReviewsLocal(map);
        return map;
      });
      if (!hasReviewContent(stamped) && !createdPageRef.current.has(stamped.reviewKey) && !notionPageByKey.has(stamped.reviewKey)) {
        return;
      }
      setSaveStatus("saving");
      const existingTimer = timersRef.current[stamped.reviewKey];
      if (existingTimer) clearTimeout(existingTimer);
      if (immediate) {
        delete timersRef.current[stamped.reviewKey];
        void persistToNotion(stamped);
      } else {
        timersRef.current[stamped.reviewKey] = setTimeout(() => {
          delete timersRef.current[stamped.reviewKey];
          void persistToNotion(stamped);
        }, 650);
      }
    },
    [notionPageByKey, persistToNotion],
  );

  const retrySave = useCallback(() => {
    if (pendingRetryRef.current) {
      void persistToNotion(pendingRetryRef.current);
    }
  }, [persistToNotion]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      for (const timer of Object.values(timers)) clearTimeout(timer);
    };
  }, []);

  const updatePrefs = useCallback((periodType: ReviewPeriodType, patch: Partial<ReviewPreferences>) => {
    setPrefsByType((current) => {
      const next: PrefsByType = {
        ...current,
        [periodType]: { ...current[periodType], ...patch },
      };
      try {
        window.localStorage.setItem(PREFS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  }, []);

  const resetPrefs = useCallback((periodType: ReviewPeriodType) => {
    updatePrefs(periodType, { ...DEFAULT_REVIEW_PREFS });
  }, [updatePrefs]);

  /** List of all saved/finalized reviews for the archive dropdown. */
  const archiveList = useMemo(() => {
    return Object.values(reviews)
      .filter(hasReviewContent)
      .sort((a, b) => b.periodStart.localeCompare(a.periodStart));
  }, [reviews]);

  return {
    reviews,
    archiveList,
    prefsByType,
    saveStatus,
    saveReview,
    retrySave,
    syncKeyFromNotion,
    updatePrefs,
    resetPrefs,
  };
}
