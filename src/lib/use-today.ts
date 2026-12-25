"use client";

import { useSyncExternalStore } from "react";
import { todayISO } from "./date";

/**
 * A122: 자정(00:00)이 지나면 `오늘` 날짜를 자동으로 다시 계산하는 공용 훅.
 *
 * 앱을 백그라운드에 열어 둔 채 날짜가 바뀌어도 검은 `오늘` 배지가 어제에 남지 않도록
 * 다음 자정에 맞춘 setTimeout + window focus + visibilitychange 세 경로로 갱신합니다.
 * 여러 컴포넌트가 같은 구독 저장소를 쓰므로 날짜가 바뀐 순간 한 번만 알립니다.
 */

type Listener = () => void;

const listeners = new Set<Listener>();
let snapshot: string | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let installed = false;

/** 다음 자정(00:00:01)까지 남은 밀리초 — 최소 1초. */
export function msUntilNextMidnight(now: Date = new Date()): number {
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1, 0);
  return Math.max(1000, next.getTime() - now.getTime());
}

/** 날짜 문자열이 바뀌었을 때만 새 값을 돌려줍니다(같으면 null — 알리지 않음). */
export function nextTodaySnapshot(current: string | null, candidate: string): string | null {
  if (!candidate) return null;
  return current === candidate ? null : candidate;
}

function readToday(): string {
  return todayISO();
}

function emit(): void {
  const next = nextTodaySnapshot(snapshot, readToday());
  if (next === null) return;
  snapshot = next;
  for (const listener of listeners) listener();
}

function schedule(): void {
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    emit();
    schedule();
  }, msUntilNextMidnight());
}

function syncAndSchedule(): void {
  emit();
  schedule();
}

function onVisibility(): void {
  if (typeof document !== "undefined" && document.visibilityState === "visible") syncAndSchedule();
}

function install(): void {
  if (installed || typeof window === "undefined") return;
  installed = true;
  snapshot = readToday();
  schedule();
  window.addEventListener("focus", syncAndSchedule);
  document.addEventListener("visibilitychange", onVisibility);
}

function subscribe(listener: Listener): () => void {
  install();
  if (snapshot === null) snapshot = readToday();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): string {
  if (snapshot === null) snapshot = readToday();
  return snapshot;
}

/** 지금 이 기기의 `오늘`(YYYY-MM-DD). 자정이 지나면 구독한 컴포넌트가 다시 그려집니다. */
export function useTodayISO(): string {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
