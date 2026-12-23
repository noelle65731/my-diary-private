"use client";

/**
 * A104(RowDay P2-1): 집중 타이머.
 *
 * 작업 이름·분(15/25/50/90/직접)·분류를 고르고 시작하면, 끝나는 순간 캘린더에
 * `집중 · {작업}` 일정으로 집중 시간이 자동 기록됩니다. 남은 시간은 `Date.now()` 기준이라
 * 탭을 옮기거나 앱을 다시 열어도 이어지고, 끝난 뒤 다시 열면 그때 바로 기록합니다.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useData } from "@/state/store";
import { pushToast } from "@/lib/toast-bus";

const STORAGE_KEY = "my-diary:focus-timer:v1";

export interface FocusTimer {
  task: string;
  category: string;
  minutes: number;
  /** epoch ms */
  startedAt: number;
  /** epoch ms */
  endsAt: number;
}

interface FocusTimerValue {
  timer: FocusTimer | null;
  remainingMs: number;
  start: (input: { task: string; category: string; minutes: number }) => void;
  /** 기록하지 않고 멈춥니다. */
  cancel: () => void;
  /** 지금까지 한 시간을 바로 기록하고 마칩니다. */
  finishNow: () => void;
}

const FocusTimerContext = createContext<FocusTimerValue | null>(null);

function readStored(): FocusTimer | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<FocusTimer> | null;
    if (!parsed || typeof parsed.endsAt !== "number" || typeof parsed.startedAt !== "number") return null;
    return {
      task: String(parsed.task ?? "").trim() || "작업",
      category: String(parsed.category ?? "개인"),
      minutes: Number(parsed.minutes) || 25,
      startedAt: parsed.startedAt,
      endsAt: parsed.endsAt,
    };
  } catch {
    return null;
  }
}

function writeStored(timer: FocusTimer | null) {
  try {
    if (timer) window.localStorage.setItem(STORAGE_KEY, JSON.stringify(timer));
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function clockOf(ms: number): string {
  const at = new Date(ms);
  return `${pad(at.getHours())}:${pad(at.getMinutes())}`;
}

function dayOf(ms: number): string {
  const at = new Date(ms);
  return `${at.getFullYear()}-${pad(at.getMonth() + 1)}-${pad(at.getDate())}`;
}

export function FocusTimerProvider({ children }: { children: ReactNode }) {
  const { create } = useData();
  const [timer, setTimer] = useState<FocusTimer | null>(null);
  const [remainingMs, setRemainingMs] = useState(0);
  const timerRef = useRef<FocusTimer | null>(null);
  timerRef.current = timer;
  const finishingRef = useRef(false);
  const createRef = useRef(create);
  createRef.current = create;

  const record = useCallback(async (ended: FocusTimer, endedAt: number) => {
    const endMs = Math.max(ended.startedAt + 60_000, endedAt);
    const startDay = dayOf(ended.startedAt);
    const endDay = dayOf(endMs);
    const title = `집중 · ${ended.task}`;
    await createRef.current("calendar", {
      title,
      kind: "일정",
      category: ended.category,
      date: startDay,
      startTime: clockOf(ended.startedAt),
      endTime: clockOf(endMs),
      ...(endDay !== startDay ? { endDate: endDay } : {}),
      done: true,
      memo: "#집중",
    });
    pushToast(`집중 시간을 기록했습니다 — ${title}`, "success");
  }, []);

  useEffect(() => {
    const stored = readStored();
    setTimer(stored);
    if (stored) setRemainingMs(Math.max(0, stored.endsAt - Date.now()));
  }, []);

  useEffect(() => {
    if (!timer) return;
    const tick = () => {
      const left = timer.endsAt - Date.now();
      setRemainingMs(Math.max(0, left));
      if (left <= 0 && !finishingRef.current) {
        finishingRef.current = true;
        const done = timer;
        writeStored(null);
        setTimer(null);
        void record(done, done.endsAt).finally(() => {
          finishingRef.current = false;
        });
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [timer, record]);

  const start = useCallback((input: { task: string; category: string; minutes: number }) => {
    const minutes = Math.max(1, Math.min(600, Math.round(input.minutes)));
    const now = Date.now();
    const next: FocusTimer = {
      task: input.task.trim() || "작업",
      category: input.category || "개인",
      minutes,
      startedAt: now,
      endsAt: now + minutes * 60_000,
    };
    writeStored(next);
    setTimer(next);
    setRemainingMs(minutes * 60_000);
    pushToast(`집중 타이머를 시작했습니다 (${minutes}분)`);
  }, []);

  const cancel = useCallback(() => {
    writeStored(null);
    setTimer(null);
    setRemainingMs(0);
    pushToast("집중 타이머를 멈췄습니다");
  }, []);

  const finishNow = useCallback(() => {
    const current = timerRef.current;
    if (!current) return;
    writeStored(null);
    setTimer(null);
    setRemainingMs(0);
    void record(current, Date.now());
  }, [record]);

  const value = useMemo<FocusTimerValue>(
    () => ({
      timer,
      remainingMs,
      start,
      cancel,
      finishNow,
    }),
    [timer, remainingMs, start, cancel, finishNow],
  );

  return <FocusTimerContext.Provider value={value}>{children}</FocusTimerContext.Provider>;
}

export function useFocusTimer(): FocusTimerValue {
  const context = useContext(FocusTimerContext);
  if (!context) throw new Error("useFocusTimer must be used inside FocusTimerProvider");
  return context;
}

export function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${pad(m)}:${pad(s)}`;
}
