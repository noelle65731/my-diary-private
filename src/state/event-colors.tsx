"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { CalendarEvent, ProjectTask } from "@/lib/types";
import type { Tone } from "@/components/common/tone";
import { categoryTone, taskTone } from "@/components/common/tone";
import {
  eventColorKeyOf,
  eventColorLabel,
  eventColorTone,
  type EventColorKey,
} from "@/components/common/event-colors";
import { useCategoryColors } from "@/state/category-colors";
import { useSettings } from "@/state/settings";
import { useData } from "@/state/store";

/**
 * 일정 색은 두 곳에 남습니다.
 * - 노션 Calendar 기록 DB 의 `색` select (A40) — PC·모바일이 같은 색을 봅니다.
 * - 이 브라우저의 localStorage — `색` 속성이 아직 없을 때를 위한 예전 방식과 fallback.
 * 할 일 개별 색도 이 브라우저의 localStorage 에 저장하며, 없으면 분류 기본색을 따릅니다.
 */
const STORAGE_KEY = "my-diary:event-colors:v1";
const TASK_STORAGE_KEY = "my-diary:task-colors:v1";

type ColorMap = Record<string, EventColorKey>;

function readMap(storageKey: string): ColorMap {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    const out: ColorMap = {};
    for (const [id, value] of Object.entries(parsed as Record<string, unknown>)) {
      /* A55: 예전 고정 색 이름·파스텔 이름으로 저장된 값도 아홉 슬롯으로 옮겨 읽습니다. */
      const key = eventColorKeyOf(typeof value === "string" ? value : null);
      if (key && key !== "default") out[id] = key;
    }
    return out;
  } catch {
    return {};
  }
}

function writeMap(storageKey: string, next: ColorMap) {
  try {
    window.localStorage.setItem(storageKey, JSON.stringify(next));
  } catch {
    /* noop */
  }
}

interface EventColorContextValue {
  colors: ColorMap;
  /** 저장된 일정 색 (없으면 null) */
  colorOf: (id: string) => EventColorKey | null;
  setColor: (id: string, key: EventColorKey, options?: { skipHistory?: boolean }) => void;
  /** 저장된 색 → 분류 기본색 순서로 고른 일정 톤 */
  toneFor: (event: Pick<CalendarEvent, "id" | "category"> & { color?: string | null }) => Tone;
  /** A40: 노션 `색` select 에 저장할 수 있는 상태인지 (아직 없으면 localStorage 만 씁니다). */
  notionReady: boolean;
  /** 할 일 개별 색 맵 */
  taskColors: ColorMap;
  /** 저장된 할 일 개별 색 (없으면 null) */
  taskColorOf: (id: string) => EventColorKey | null;
  /** 할 일 개별 색 설정 (`default`면 초기화하여 프로젝트/분류 기본색 따름) */
  setTaskColor: (id: string, key: EventColorKey, options?: { skipHistory?: boolean }) => void;
  /** 저장된 개별 색 → 분류 기본색 순서로 고른 할 일 톤 */
  toneForTask: (task: Pick<ProjectTask, "id" | "category">) => Tone;
  /** 개별 지정된 할 일 색상을 기본색으로 일괄 초기화 (`ids` 생략 시 전체 초기화) */
  resetTaskColors: (ids?: string[]) => number;
}

const EventColorContext = createContext<EventColorContextValue | null>(null);

export function EventColorProvider({ children }: { children: ReactNode }) {
  const { data, update, demo, status, pushHistory } = useData();
  const [colors, setColors] = useState<ColorMap>({});
  const colorsRef = useRef(colors);
  colorsRef.current = colors;
  const [taskColors, setTaskColors] = useState<ColorMap>({});
  const taskColorsRef = useRef(taskColors);
  taskColorsRef.current = taskColors;
  const [notionReady, setNotionReady] = useState(false);
  /** A19: 분류에 직접 고른 색이 있으면 분류 기본색 대신 그 색을 씁니다. */
  const categoryColors = useCategoryColors();
  const { settings, set: setSetting, revision } = useSettings();
  const authenticated = status?.authenticated === true && !demo;
  const didInitialTaskSync = useRef(false);
  const localLoaded = useRef(false);

  useEffect(() => {
    setColors(readMap(STORAGE_KEY));
    const initialTasks = readMap(TASK_STORAGE_KEY);
    taskColorsRef.current = initialTasks;
    localLoaded.current = true;
    setTaskColors(initialTasks);
  }, []);

  /** A108/A111: 노션 [설정목록]과 할 일 색 쌍방 동기화 — 최초 1회 PC 로컬 색 업로드, 이후 원격(삭제 포함) 기준. */
  useEffect(() => {
    if (!localLoaded.current) return;
    const rawRemote = settings.taskColors;
    const remote: ColorMap = {};
    if (rawRemote && typeof rawRemote === "object") {
      for (const [id, value] of Object.entries(rawRemote)) {
        const key = eventColorKeyOf(typeof value === "string" ? value : null);
        if (key && key !== "default") remote[id] = key;
      }
    }
    const local = taskColorsRef.current;

    if (!didInitialTaskSync.current) {
      if (revision === 0 && Object.keys(remote).length === 0) return;
      didInitialTaskSync.current = true;
      const merged: ColorMap = { ...local, ...remote };
      const missingOnRemote = Object.keys(local).some((k) => !(k in remote));
      taskColorsRef.current = merged;
      setTaskColors(merged);
      writeMap(TASK_STORAGE_KEY, merged);
      if (missingOnRemote) setSetting("taskColors", merged);
      return;
    }

    const same =
      Object.keys(local).length === Object.keys(remote).length &&
      Object.entries(remote).every(([k, v]) => local[k] === v);
    if (same) return;
    taskColorsRef.current = remote;
    setTaskColors(remote);
    writeMap(TASK_STORAGE_KEY, remote);
  }, [settings.taskColors, revision, setSetting]);

  /**
   * A40: 일정 색을 노션에 남길 수 있는지 한 번 확인합니다. `색` 속성이 없으면 서버가
   * 조용히 만들어 두고, 그것도 안 되면 false 로 남겨 저장 요청을 보내지 않습니다
   * (없는 속성을 보내면 노션이 400 으로 거절합니다).
   */
  useEffect(() => {
    if (!authenticated) return;
    let alive = true;
    void (async () => {
      try {
        const response = await fetch("/api/notion/calendar/schema", { cache: "no-store" });
        const body = (await response.json()) as { ok?: boolean; data?: { name?: string }[] };
        if (!alive) return;
        const names = (body.data ?? []).map((property) => property.name ?? "");
        if (names.includes("색")) {
          setNotionReady(true);
          return;
        }
        const made = await fetch("/api/color-schema", { method: "POST" });
        const result = (await made.json()) as { ok?: boolean; exists?: boolean };
        if (alive) setNotionReady(Boolean(result.ok && result.exists));
      } catch {
        /* 색은 이 브라우저에만 남깁니다. */
      }
    })();
    return () => {
      alive = false;
    };
  }, [authenticated]);

  /** 노션에서 읽어 온 색 — 이 브라우저에 저장한 색이 있으면 그쪽이 우선입니다. */
  const fromNotion = useMemo(() => {
    const map = new Map<string, EventColorKey>();
    for (const event of data.calendar) {
      const key = eventColorKeyOf(event.color);
      if (key) map.set(event.id, key);
    }
    return map;
  }, [data.calendar]);

  const applyEventColor = useCallback(
    (id: string, key: EventColorKey, skipNotionHistory = false) => {
      setColors((current) => {
        const next = { ...current };
        if (key === "default") delete next[id];
        else next[id] = key;
        writeMap(STORAGE_KEY, next);
        return next;
      });
      if (notionReady) {
        void update(
          "calendar",
          id,
          { color: key === "default" ? "" : eventColorLabel(key) },
          { silent: skipNotionHistory, skipHistory: true },
        );
      }
    },
    [notionReady, update],
  );

  const setColor = useCallback(
    (id: string, key: EventColorKey, options?: { skipHistory?: boolean }) => {
      /* A135(W-10): 노션 `색` 이 기준 — 로컬 캐시는 노션에 색이 없을 때만 씁니다. */
      const prev: EventColorKey = fromNotion.get(id) ?? colorsRef.current[id] ?? "default";
      if (prev === key) return;
      applyEventColor(id, key, false);
      if (!options?.skipHistory) {
        pushHistory({
          label: "일정 색 변경",
          undo: () => applyEventColor(id, prev, true),
          redo: () => applyEventColor(id, key, true),
        });
      }
    },
    [applyEventColor, fromNotion, pushHistory],
  );

  /**
   * A135(W-10): 노션 `event.color` 가 있으면 **노션 우선**, 로컬 캐시는 노션에 색이 없을 때만 —
   * 폰에서 바꾼 노션 색이 PC 의 옛 localStorage 값에 가려 기기마다 색이 달라지던 문제를 막습니다.
   */
  const colorOf = useCallback(
    (id: string) => fromNotion.get(id) ?? colors[id] ?? null,
    [colors, fromNotion],
  );

  const toneFor = useCallback(
    (event: Pick<CalendarEvent, "id" | "category"> & { color?: string | null }) =>
      eventColorTone(eventColorKeyOf(event.color) ?? colors[event.id]) ??
      categoryColors.toneOf(event.category, categoryTone(event.category)),
    [categoryColors, colors],
  );

  const applyTaskColor = useCallback(
    (id: string, key: EventColorKey) => {
      didInitialTaskSync.current = true;
      const next = { ...taskColorsRef.current };
      if (key === "default") delete next[id];
      else next[id] = key;
      taskColorsRef.current = next;
      setTaskColors(next);
      writeMap(TASK_STORAGE_KEY, next);
      setSetting("taskColors", next);
    },
    [setSetting],
  );

  const setTaskColor = useCallback(
    (id: string, key: EventColorKey, options?: { skipHistory?: boolean }) => {
      const prev: EventColorKey = taskColorsRef.current[id] ?? "default";
      if (prev === key) return;
      applyTaskColor(id, key);
      if (!options?.skipHistory) {
        pushHistory({
          label: "할 일 색 변경",
          undo: () => applyTaskColor(id, prev),
          redo: () => applyTaskColor(id, key),
        });
      }
    },
    [applyTaskColor, pushHistory],
  );

  const taskColorOf = useCallback((id: string) => taskColors[id] ?? null, [taskColors]);

  const toneForTask = useCallback(
    (task: Pick<ProjectTask, "id" | "category">) =>
      eventColorTone(taskColors[task.id]) ?? categoryColors.toneOf(task.category, taskTone(task.category)),
    [categoryColors, taskColors],
  );

  const resetTaskColors = useCallback(
    (ids?: string[]): number => {
      const current = taskColorsRef.current;
      const targetIds = ids ? ids.filter((id) => Boolean(current[id])) : Object.keys(current);
      if (targetIds.length === 0) return 0;
      const removed: ColorMap = {};
      const next = { ...current };
      for (const id of targetIds) {
        if (next[id]) {
          removed[id] = next[id]!;
          delete next[id];
        }
      }
      didInitialTaskSync.current = true;
      taskColorsRef.current = next;
      setTaskColors(next);
      writeMap(TASK_STORAGE_KEY, next);
      setSetting("taskColors", next);
      pushHistory({
        label: `할 일 색상 초기화 (${targetIds.length}개)`,
        undo: () => {
          const restored = { ...taskColorsRef.current, ...removed };
          taskColorsRef.current = restored;
          setTaskColors(restored);
          writeMap(TASK_STORAGE_KEY, restored);
          setSetting("taskColors", restored);
        },
        redo: () => {
          const cleared = { ...taskColorsRef.current };
          for (const id of targetIds) delete cleared[id];
          taskColorsRef.current = cleared;
          setTaskColors(cleared);
          writeMap(TASK_STORAGE_KEY, cleared);
          setSetting("taskColors", cleared);
        },
      });
      return targetIds.length;
    },
    [pushHistory, setSetting],
  );

  const value = useMemo<EventColorContextValue>(
    () => ({
      colors,
      colorOf,
      setColor,
      toneFor,
      notionReady,
      taskColors,
      taskColorOf,
      setTaskColor,
      toneForTask,
      resetTaskColors,
    }),
    [
      colorOf,
      colors,
      notionReady,
      resetTaskColors,
      setColor,
      setTaskColor,
      taskColorOf,
      taskColors,
      toneFor,
      toneForTask,
    ],
  );

  return <EventColorContext.Provider value={value}>{children}</EventColorContext.Provider>;
}

export function useEventColors(): EventColorContextValue {
  const value = useContext(EventColorContext);
  if (value) return value;
  /* Provider 밖(공개 키트 미리보기 등)에서도 색 없이 그대로 동작합니다. */
  return {
    colors: {},
    colorOf: () => null,
    setColor: () => {},
    toneFor: (event) => categoryTone(event.category),
    notionReady: false,
    taskColors: {},
    taskColorOf: () => null,
    setTaskColor: () => {},
    toneForTask: (task) => taskTone(task.category),
    resetTaskColors: () => 0,
  };
}
