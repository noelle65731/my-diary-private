"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Doc } from "./doc";

/**
 * A123: 작성 중 글 날아감 방지 — 미저장 초안을 localStorage 에 조용히 백업하고,
 * 다시 열 때 저장본보다 최신 초안이 있으면 "작성하던 글이 있어요" 배너로 복구합니다.
 */

export const DRAFT_PREFIX = "my-diary:draft:v1:";

export type DraftScope = "binder" | "archive";

export interface StoredDraft<T = unknown> {
  savedAt: number;
  data: T;
}

/** 같은 기록을 다시 열면 같은 키가 되도록 — 수정은 id, 새 글은 날짜·종류로 구분합니다. */
export function draftStorageKey(
  scope: DraftScope,
  target: { id?: string | null; date?: string | null; kind?: string | null },
): string {
  if (target.id) return `${DRAFT_PREFIX}${scope}:edit:${target.id}`;
  return `${DRAFT_PREFIX}${scope}:new:${target.date ?? ""}:${target.kind ?? ""}`;
}

function storage(): Storage | null {
  try {
    if (typeof window === "undefined") return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readDraft<T = unknown>(key: string): StoredDraft<T> | null {
  const s = storage();
  if (!s) return null;
  try {
    const raw = s.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredDraft<T>> | null;
    if (!parsed || typeof parsed.savedAt !== "number" || !("data" in parsed)) return null;
    return { savedAt: parsed.savedAt, data: parsed.data as T };
  } catch {
    return null;
  }
}

export function writeDraft<T>(key: string, data: T, now: number = Date.now()): boolean {
  const s = storage();
  if (!s) return false;
  try {
    s.setItem(key, JSON.stringify({ savedAt: now, data } satisfies StoredDraft<T>));
    return true;
  } catch {
    /* 저장 공간이 가득 찼거나 사설 모드면 조용히 넘어갑니다. */
    return false;
  }
}

export function clearDraft(key: string): void {
  const s = storage();
  if (!s) return;
  try {
    s.removeItem(key);
  } catch {
    /* ignore */
  }
}

/** 저장본보다 초안이 더 최신인지 — 기록이 없으면(새 글) 초안이 있으면 복구 대상입니다. */
export function isDraftNewer(savedAt: number, itemUpdatedAt?: string | null): boolean {
  if (!itemUpdatedAt) return true;
  const updated = Date.parse(itemUpdatedAt);
  if (Number.isNaN(updated)) return true;
  return savedAt > updated;
}

/** 저장된 초안의 서식 문서가 쓸 수 있는 모양인지 — 깨진 초안으로 화면이 죽지 않게 걸러 냅니다. */
export function isDocLike(value: unknown): value is Doc {
  if (!value || typeof value !== "object") return false;
  const doc = value as { blocks?: unknown; stamp?: unknown };
  if (!Array.isArray(doc.blocks)) return false;
  return doc.blocks.every((block) => {
    if (!block || typeof block !== "object") return false;
    const b = block as { spans?: unknown; type?: unknown };
    return typeof b.type === "string" && Array.isArray(b.spans);
  });
}

/** 초안이 지금 화면의 값과 실질적으로 다른지(직렬화 비교). */
export function draftDiffers(a: unknown, b: unknown): boolean {
  try {
    return JSON.stringify(a) !== JSON.stringify(b);
  } catch {
    return true;
  }
}

export interface UseDraftAutosaveOptions<T> {
  storageKey: string;
  /** 지금 편집 중인 값 */
  data: T;
  /** 처음 열었을 때의 값 — 초안이 이것과 다를 때만 "이어 쓰기" 배너를 띄웁니다. */
  initial: T;
  itemUpdatedAt?: string | null;
  hasContent: (data: T) => boolean;
  onResume: (draft: T) => void;
  debounceMs?: number;
}

export function useDraftAutosave<T>(options: UseDraftAutosaveOptions<T>): {
  pendingSavedAt: number | null;
  resume: () => void;
  discard: () => void;
  clear: () => void;
} {
  const { storageKey, data, initial, itemUpdatedAt, hasContent, onResume, debounceMs = 600 } = options;
  const [pending, setPending] = useState<StoredDraft<T> | null>(null);
  const checkedKey = useRef<string | null>(null);
  const onResumeRef = useRef(onResume);
  onResumeRef.current = onResume;

  /* 처음 열 때 — 저장본보다 최신이고 지금 값과 다른 초안이 있으면 배너로 알립니다. */
  useEffect(() => {
    if (checkedKey.current === storageKey) return;
    checkedKey.current = storageKey;
    const stored = readDraft<T>(storageKey);
    if (!stored) {
      setPending(null);
      return;
    }
    if (!isDraftNewer(stored.savedAt, itemUpdatedAt ?? null)) {
      clearDraft(storageKey);
      setPending(null);
      return;
    }
    if (!draftDiffers(stored.data, initial)) {
      setPending(null);
      return;
    }
    setPending(stored);
    // initial 은 렌더마다 새 객체일 수 있어 storageKey 기준으로만 검사합니다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  /* 편집할 때마다 디바운스로 초안을 백업합니다. (배너가 떠 있는 동안에는 덮어쓰지 않음) */
  useEffect(() => {
    if (pending) return;
    let content = false;
    try {
      content = hasContent(data);
    } catch {
      content = false;
    }
    if (!content) return;
    if (!draftDiffers(data, initial)) {
      clearDraft(storageKey);
      return;
    }
    const timer = window.setTimeout(() => {
      writeDraft(storageKey, data);
    }, debounceMs);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, pending, storageKey, debounceMs]);

  const resume = useCallback(() => {
    const stored = pending;
    setPending(null);
    if (!stored) return;
    try {
      onResumeRef.current(stored.data);
    } catch {
      clearDraft(storageKey);
    }
  }, [pending, storageKey]);

  const discard = useCallback(() => {
    clearDraft(storageKey);
    setPending(null);
  }, [storageKey]);

  const clear = useCallback(() => {
    clearDraft(storageKey);
  }, [storageKey]);

  return { pendingSavedAt: pending ? pending.savedAt : null, resume, discard, clear };
}
