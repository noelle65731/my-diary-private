"use client";

/**
 * Fallback store for `진행 중` task IDs when Notion's `상태` status property
 * does not yet include a `진행 중` option. When Notion DOES include `진행 중`,
 * Notion's own value is authoritative; otherwise this keeps the `진행 중` state
 * intact across reloads without throwing a Notion 400 error.
 */
const STORAGE_KEY = "my-diary:in-progress:v1";

function readSet(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? new Set(parsed.filter((v): v is string => typeof v === "string")) : new Set();
  } catch {
    return new Set();
  }
}

function writeSet(set: Set<string>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(set)));
  } catch {
    /* ignore */
  }
}

export function markTaskInProgressLocal(id: string, inProgress: boolean): void {
  const set = readSet();
  if (inProgress) set.add(id);
  else set.delete(id);
  writeSet(set);
}

export function isTaskInProgressLocal(id: string): boolean {
  return readSet().has(id);
}
