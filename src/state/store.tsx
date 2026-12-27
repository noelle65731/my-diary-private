"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { buildDemoData } from "@/lib/demo-data";
import { todayISO } from "@/lib/date";
import { uid } from "@/lib/utils";
import { useUi } from "@/state/ui";
import {
  emptyData,
  type AllData,
  type AnyItem,
  type ArchiveEntry,
  type BinderEntry,
  type CalendarEvent,
  type ProjectTask,
  type Resource,
  type Routine,
  type StatusPayload,
} from "@/lib/types";
import { coerceSpans } from "@/lib/richtext";
import { cloneDoc, docFromMarkdown, docToMarkdown, trimDoc, type Doc } from "@/lib/doc";
import { hapticTick } from "@/lib/haptics";
import { differingKeys } from "@/lib/diff";
import { applyRoutineNow } from "@/lib/routine-now";
import { isTaskCategoryOverridden, setTaskCategoryOverridden } from "@/lib/task-category-override";
import { isTaskInProgressLocal, markTaskInProgressLocal } from "@/lib/in-progress";

type Patch = Record<string, unknown>;

export interface HistoryEntry {
  label: string;
  undo: () => Promise<void> | void;
  redo: () => Promise<void> | void;
}

const HISTORY_LIMIT = 50;

interface DataContextValue {
  data: AllData;
  status: StatusPayload | null;
  loading: boolean;
  demo: boolean;
  fatalError: string | null;
  resourceErrors: Partial<Record<Resource, string>>;
  savingCount: number;
  saveError: string | null;
  lastSavedAt: number | null;
  /** B3: a newer server version was found while saving. */
  conflict: ConflictState | null;
  resolveConflict: (keepMine: boolean) => Promise<boolean>;
  /** B3: queued offline edits waiting for the network. */
  offlinePending: number;
  refresh: () => Promise<void>;
  refreshQuiet: () => Promise<void>;
  login: (password: string) => Promise<{ ok: boolean; message?: string }>;
  logout: () => Promise<void>;
  create: (resource: Resource, patch: Patch, options?: { silent?: boolean; skipHistory?: boolean }) => Promise<AnyItem | null>;
  update: (
    resource: Resource,
    id: string,
    patch: Patch,
    options?: { silent?: boolean; skipHistory?: boolean },
  ) => Promise<boolean>;
  remove: (resource: Resource, id: string) => Promise<void>;
  destroy: (resource: Resource, id: string) => Promise<void>;
  setRoutineCount: (routine: Routine, date: string, count: number) => Promise<void>;
  findItem: (resource: Resource, id: string) => AnyItem | undefined;
  /** B2: property schema (names, types, select options) of one database. */
  fetchSchema: (resource: Resource) => Promise<Record<string, { type: string; options?: string[] }>>;
  /** A5: the Notion page body of one record ('내용'). */
  fetchBody: (resource: Resource, id: string) => Promise<PageBodyPayload | null>;
  saveBody: (resource: Resource, id: string, payload: string | Doc, options?: { silent?: boolean }) => Promise<boolean>;
  /** Global session Undo / Redo (Ctrl+Z / Ctrl+Y) */
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  pushHistory: (entry: HistoryEntry) => void;
  runBatch: (label: string, work: () => Promise<void>) => Promise<void>;
}

export interface ConflictState {
  resource: Resource;
  id: string;
  patch: Patch;
  local: AnyItem;
  current: AnyItem;
  serverUpdatedAt: string;
}

interface QueuedWrite {
  kind: "create" | "update";
  resource: Resource;
  id?: string;
  tempId?: string;
  patch: Patch;
  at: number;
}

const QUEUE_KEY = "my-diary:offline-queue:v1";

class RequestError extends Error {
  code: string;
  status: number;
  payload: Record<string, unknown>;
  constructor(message: string, code: string, status: number, payload: Record<string, unknown> = {}) {
    super(message);
    this.name = "RequestError";
    this.code = code;
    this.status = status;
    this.payload = payload;
  }
}

export interface PageBodyPayload {
  text: string;
  preserved: string[];
  /** A45: 서식 있는 본문 문서 — 없으면 `text`(마크다운)에서 만들어 씁니다. */
  doc?: Doc | null;
}

const DataContext = createContext<DataContextValue | null>(null);

/* ───────────────── A41: 모든 변경에 한 줄 토스트 ─────────────────
 * 화면마다 토스트를 붙이면 빠지는 곳이 생깁니다. 저장이 한 곳(create·update·destroy)을
 * 지나므로, 여기서 바뀐 값만 보고 짧게 알립니다. 값이 그대로인 항목은 말하지 않습니다
 * (편집 창은 늘 전체 값을 보내므로, 비교 없이는 늘 '날짜를 변경했습니다'가 됩니다).
 */
function sameValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((value, index) => value === b[index]);
  if (a === null || b === null) return a === b;
  if (a === undefined || b === undefined) return a === b;
  return a === b;
}

function changedKey(previous: AnyItem, patch: Patch, key: string): boolean {
  if (!Object.prototype.hasOwnProperty.call(patch, key)) return false;
  return !sameValue((previous as unknown as Record<string, unknown>)[key], patch[key]);
}

function describeUpdate(previous: AnyItem, patch: Patch): string {
  const changed = (key: string) => changedKey(previous, patch, key);
  if (changed("trash")) return patch["trash"] ? "휴지통으로 옮겼습니다" : "휴지통에서 되살렸습니다";
  if (changed("canceled")) return patch["canceled"] ? "취소로 바꿨습니다" : "취소를 풀었습니다";
  if (changed("done")) return patch["done"] ? "완료로 바꿨습니다" : "완료를 해제했습니다";
  if (changed("status")) {
    const status = String(patch["status"] ?? "");
    if (status === "완료") return "완료로 바꿨습니다";
    if (status === "진행 중") return "진행 중으로 바꿨습니다";
    if (status === "취소") return "취소로 바꿨습니다";
    if (status === "대기 중") return "대기 중으로 바꿨습니다";
    return "시작 전으로 되돌렸습니다";
  }
  if (changed("history")) return patch["history"] ? "기록으로 보냈습니다" : "기록에서 꺼냈습니다";
  if (changed("hidden")) return patch["hidden"] ? "숨김을 표시했습니다 — 자물쇠를 켜면 가려집니다" : "숨김을 해제했습니다";
  if (changed("favorite")) return patch["favorite"] ? "이번 주 꼭에 담았습니다" : "이번 주 꼭에서 뺐습니다";
  if (changed("color")) return "색을 바꿨습니다";
  if (changed("projectIds")) return "프로젝트를 옮겼습니다";
  if (changed("category")) return "분류를 바꿨습니다";
  if (changed("urgent") || changed("important")) return "긴급·중요를 바꿨습니다";
  if (changed("startTime") || changed("endTime")) return "시간을 변경했습니다";
  if (changed("endDate")) return "기간을 변경했습니다";
  if (changed("date") || changed("due")) return "날짜를 변경했습니다";
  if (changed("execCount")) return Number(patch["execCount"] ?? 0) > 0 ? "루틴을 체크했습니다" : "루틴 체크를 풀었습니다";
  if (changed("doneAt") || changed("checkedAt") || changed("cancelAt")) return "상태를 바꿨습니다";
  if (changed("title")) return "이름을 바꿨습니다";
  if (changed("memo") || changed("body")) return "메모를 저장했습니다";
  if (changed("sort")) return "순서를 바꿨습니다";
  if (changed("icon")) return "아이콘을 바꿨습니다";
  if (changed("repeatDays") || changed("targetCount") || changed("amount") || changed("unit")) return "루틴을 저장했습니다";
  if (changed("weekKey") || changed("baseDate")) return "주를 옮겼습니다";
  if (changed("waitFor") || changed("waitNote")) return "대기 내용을 저장했습니다";
  if (changed("cancelReason")) return "취소 사유를 저장했습니다";
  if (changed("tags") || changed("rating") || changed("link") || changed("archiveFlag")) return "기록을 저장했습니다";
  return "저장했습니다";
}

/**
 * A122: 완료·취소·삭제(휴지통 이동)처럼 실수로 누르기 쉬운 변경인지 — 4초 `되돌리기` 토스트를 띄웁니다.
 */
function isUndoToastChange(previous: AnyItem, patch: Patch): boolean {
  const changed = (key: string) => changedKey(previous, patch, key);
  if (changed("trash") && patch["trash"] === true) return true;
  if (changed("done") && patch["done"] === true) return true;
  if (changed("canceled") && patch["canceled"] === true) return true;
  if (changed("status")) {
    const status = String(patch["status"] ?? "");
    return status === "완료" || status === "취소";
  }
  return false;
}

function describeCreate(resource: Resource, patch: Patch): string {
  const kind = String(patch["kind"] ?? "");
  if (resource === "projects") return kind === "프로젝트" ? "프로젝트를 추가했습니다" : "할 일을 추가했습니다";
  if (resource === "calendar") {
    if (kind === "주간 목표") return "이번 주 목표를 추가했습니다";
    if (kind === "주간 메모") return "주간 메모를 저장했습니다";
    if (kind === "월간 메모") return "월간 메모를 저장했습니다";
    return "일정을 추가했습니다";
  }
  if (resource === "routines") return kind === "날짜별 체크" ? "루틴을 체크했습니다" : "루틴을 추가했습니다";
  if (resource === "binder") return kind === "노트" ? "노트를 저장했습니다" : "일기를 저장했습니다";
  return "아카이브에 담았습니다";
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    cache: "no-store",
  });
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    /* empty body */
  }
  const payload = (body ?? {}) as { ok?: boolean; error?: { message?: string; code?: string }; [key: string]: unknown };
  if (!response.ok || payload.ok === false) {
    throw new RequestError(
      payload.error?.message ?? "요청을 처리하지 못했습니다.",
      payload.error?.code ?? "server_error",
      response.status,
      payload as Record<string, unknown>,
    );
  }
  return body as T;
}

function replaceIn<T extends AnyItem>(items: T[], item: T): T[] {
  const index = items.findIndex((entry) => entry.id === item.id);
  if (index === -1) return [item, ...items];
  const copy = [...items];
  copy[index] = item;
  return copy;
}

/**
 * A record must never fall out of both the list and the trash because a flag came
 * back as `undefined`: the three flags are read as plain booleans everywhere.
 */
function normalize<T extends AnyItem>(item: T): T {
  const base = { ...item, trash: item.trash === true, hidden: item.hidden === true, favorite: item.favorite === true };
  if ("status" in base && (base as unknown as ProjectTask).status === "미완료" && isTaskInProgressLocal(base.id)) {
    return { ...base, status: "진행 중" } as T;
  }
  return base;
}

function normalizeList<T extends AnyItem>(items: T[]): T[] {
  return items.map(normalize);
}

function sharedDefaults() {
  const now = new Date().toISOString();
  return {
    url: "",
    hidden: false,
    trash: false,
    favorite: false,
    memo: "",
    sort: null,
    projectIds: [] as string[],
    createdAt: now,
    updatedAt: now,
  };
}

function draftItem(resource: Resource, patch: Patch, id = uid("new")): AnyItem {
  const defaults = sharedDefaults();
  const base = {
    ...defaults,
    id,
    title: String(patch["title"] ?? "새 항목"),
    // Keep the optimistic row identical to what the patch asks for, so a flag such as
    // `favorite` (이번 주 꼭) is visible immediately in demo mode and before the server replies.
    hidden: Boolean(patch["hidden"] ?? defaults.hidden),
    favorite: Boolean(patch["favorite"] ?? defaults.favorite),
    memo: typeof patch["memo"] === "string" ? (patch["memo"] as string) : defaults.memo,
    memoRich: Array.isArray(patch["memoRich"]) ? coerceSpans(patch["memoRich"]) : undefined,
    sort: typeof patch["sort"] === "number" ? (patch["sort"] as number) : defaults.sort,
    projectIds: Array.isArray(patch["projectIds"]) ? (patch["projectIds"] as string[]) : defaults.projectIds,
  };
  if (resource === "calendar") {
    return {
      ...base,
      kind: (patch["kind"] as CalendarEvent["kind"]) ?? "일정",
      category: (patch["category"] as CalendarEvent["category"]) ?? "개인",
      date: (patch["date"] as string) ?? todayISO(),
      startTime: (patch["startTime"] as string | null) ?? null,
      endDate: (patch["endDate"] as string | null) ?? null,
      endTime: (patch["endTime"] as string | null) ?? null,
      allDay: !patch["startTime"],
      done: false,
      canceled: false,
      cancelReason: "",
      cancelAt: null,
      weekKey: (patch["weekKey"] as string) ?? "",
      baseDate: (patch["baseDate"] as string | null) ?? null,
    } satisfies CalendarEvent;
  }
  if (resource === "projects") {
    return {
      ...base,
      kind: (patch["kind"] as ProjectTask["kind"]) ?? "할 일",
      category: (patch["category"] as ProjectTask["category"]) ?? "개인",
      status: (patch["status"] as ProjectTask["status"]) ?? "미완료",
      date: (patch["date"] as string | null) ?? null,
      startTime: (patch["startTime"] as string | null) ?? null,
      endTime: (patch["endTime"] as string | null) ?? null,
      due: (patch["due"] as string | null) ?? null,
      dueTime: (patch["dueTime"] as string | null) ?? null,
      doneAt: null,
      checkedAt: null,
      urgent: Boolean(patch["urgent"]),
      important: Boolean(patch["important"]),
      history: false,
      waitFor: "",
      waitNote: "",
      cancelReason: "",
      cancelAt: null,
      repeatGroupId: "",
    } satisfies ProjectTask;
  }
  if (resource === "routines") {
    return {
      ...base,
      kind: (patch["kind"] as Routine["kind"]) ?? "루틴",
      category: patch["category"] === "공부" ? "공부" : "개인",
      date: (patch["date"] as string | null) ?? null,
      repeatDays: (patch["repeatDays"] as string[]) ?? [],
      targetCount: (patch["targetCount"] as number) ?? 1,
      execCount: (patch["execCount"] as number) ?? 0,
      amount: (patch["amount"] as number | null) ?? null,
      unit: (patch["unit"] as string) ?? "",
      history: false,
      routineIds: (patch["routineIds"] as string[]) ?? [],
    } satisfies Routine;
  }
  if (resource === "binder") {
    return {
      ...base,
      kind: (patch["kind"] as BinderEntry["kind"]) ?? "일기",
      date: (patch["date"] as string | null) ?? todayISO(),
      tags: (patch["tags"] as string[]) ?? [],
      archiveFlag: false,
      body: (patch["body"] as string) ?? "",
      photos: (patch["photos"] as string[]) ?? [],
    } satisfies BinderEntry;
  }
  return {
    ...base,
    kind: (patch["kind"] as ArchiveEntry["kind"]) ?? "메모",
    date: (patch["date"] as string | null) ?? todayISO(),
    baseDate: (patch["date"] as string | null) ?? todayISO(),
    rating: (patch["rating"] as number | null) ?? null,
    link: (patch["link"] as string) ?? "",
    tags: (patch["tags"] as string[]) ?? [],
    body: (patch["body"] as string) ?? "",
    photos: (patch["photos"] as string[]) ?? [],
  } satisfies ArchiveEntry;
}

export function DataProvider({ children }: { children: ReactNode }) {
  const { notify } = useUi();
  const [data, setData] = useState<AllData>(emptyData());
  const dataRef = useRef(data);
  dataRef.current = data;
  const [status, setStatus] = useState<StatusPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [demo, setDemo] = useState(false);
  const [fatalError, setFatalError] = useState<string | null>(null);
  const [resourceErrors, setResourceErrors] = useState<Partial<Record<Resource, string>>>({});
  const [savingCount, setSavingCount] = useState(0);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const [conflict, setConflict] = useState<ConflictState | null>(null);
  const [offlinePending, setOfflinePending] = useState(0);
  const errorTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flushing = useRef(false);
  /** Demo mode keeps page bodies in memory; a connected Notion is read and written for real. */
  const bodyCache = useRef<Record<string, string>>({});
  /** A45: 같은 방식으로 서식 문서도 기억해 둘니다(미리보기 모드). */
  const docCache = useRef<Record<string, Doc>>({});

  /* ── Global session Undo / Redo stack ── */
  const undoStackRef = useRef<HistoryEntry[]>([]);
  const redoStackRef = useRef<HistoryEntry[]>([]);
  const historySuspendedRef = useRef(false);
  const historyBusyRef = useRef(false);
  const activeBatchRef = useRef<HistoryEntry[] | null>(null);
  const [historyMeta, setHistoryMeta] = useState<{
    canUndo: boolean;
    canRedo: boolean;
    undoLabel: string | null;
    redoLabel: string | null;
  }>({ canUndo: false, canRedo: false, undoLabel: null, redoLabel: null });

  const syncHistoryMeta = useCallback(() => {
    const u = undoStackRef.current;
    const r = redoStackRef.current;
    setHistoryMeta({
      canUndo: u.length > 0,
      canRedo: r.length > 0,
      undoLabel: u.length > 0 ? u[u.length - 1]!.label : null,
      redoLabel: r.length > 0 ? r[r.length - 1]!.label : null,
    });
  }, []);

  const pushHistory = useCallback(
    (entry: HistoryEntry) => {
      if (historySuspendedRef.current) return;
      if (activeBatchRef.current) {
        activeBatchRef.current.push(entry);
        return;
      }
      undoStackRef.current = [...undoStackRef.current.slice(-(HISTORY_LIMIT - 1)), entry];
      redoStackRef.current = [];
      syncHistoryMeta();
    },
    [syncHistoryMeta],
  );

  const runBatch = useCallback(
    async (label: string, work: () => Promise<void>) => {
      if (historySuspendedRef.current || activeBatchRef.current) {
        await work();
        return;
      }
      const bucket: HistoryEntry[] = [];
      activeBatchRef.current = bucket;
      try {
        await work();
      } finally {
        activeBatchRef.current = null;
        if (bucket.length === 1) {
          pushHistory({ ...bucket[0]!, label });
        } else if (bucket.length > 1) {
          pushHistory({
            label,
            undo: async () => {
              for (let i = bucket.length - 1; i >= 0; i -= 1) {
                await bucket[i]!.undo();
              }
            },
            redo: async () => {
              for (let i = 0; i < bucket.length; i += 1) {
                await bucket[i]!.redo();
              }
            },
          });
        }
      }
    },
    [pushHistory],
  );

  /** A122: 한 기록을 되돌리고 다시 실행 스택으로 옮깁니다 — 4초 `되돌리기` 토스트와 Ctrl+Z가 같은 길을 씁니다. */
  const runUndoEntry = useCallback(
    async (entry: HistoryEntry) => {
      if (historyBusyRef.current) return;
      historyBusyRef.current = true;
      historySuspendedRef.current = true;
      try {
        await entry.undo();
        redoStackRef.current = [...redoStackRef.current.slice(-(HISTORY_LIMIT - 1)), entry];
        notify(`되돌렸습니다: ${entry.label}`);
      } finally {
        historySuspendedRef.current = false;
        historyBusyRef.current = false;
        syncHistoryMeta();
      }
    },
    [notify, syncHistoryMeta],
  );

  const undo = useCallback(async () => {
    if (historyBusyRef.current) return;
    const entry = undoStackRef.current[undoStackRef.current.length - 1];
    if (!entry) return;
    undoStackRef.current = undoStackRef.current.slice(0, -1);
    await runUndoEntry(entry);
  }, [runUndoEntry]);

  const redo = useCallback(async () => {
    if (historyBusyRef.current) return;
    const entry = redoStackRef.current[redoStackRef.current.length - 1];
    if (!entry) return;
    redoStackRef.current = redoStackRef.current.slice(0, -1);
    historyBusyRef.current = true;
    historySuspendedRef.current = true;
    try {
      await entry.redo();
      undoStackRef.current = [...undoStackRef.current.slice(-(HISTORY_LIMIT - 1)), entry];
      notify(`다시 실행했습니다: ${entry.label}`);
    } finally {
      historySuspendedRef.current = false;
      historyBusyRef.current = false;
      syncHistoryMeta();
    }
  }, [notify, syncHistoryMeta]);

  /**
   * A63(B13): 저장 실패는 위쪽 크롬 안의 `SaveIndicator` 에만 보여 드래그·체크·인라인 수정이
   * 조용히 되돌아간 것처럼 보였습니다. 같은 안내를 토스트로도 띄우되, 같은 문구가 1.5초 안에
   * 겹치지 않게 한 번만 보여 줍니다.
   */
  const lastErrorToast = useRef<{ message: string; at: number }>({ message: "", at: 0 });
  const reportError = useCallback(
    (message: string) => {
      setSaveError(message);
      if (errorTimer.current) clearTimeout(errorTimer.current);
      errorTimer.current = setTimeout(() => setSaveError(null), 6000);
      const now = Date.now();
      if (lastErrorToast.current.message === message && now - lastErrorToast.current.at < 1500) return;
      lastErrorToast.current = { message, at: now };
      notify(message, "error");
    },
    [notify],
  );

  /**
   * A database whose ID is missing is not writable — the server would answer
   * 503, so the client stops before drawing an optimistic row and explains why.
   */
  const blockReason = useCallback(
    (resource: Resource): string | null => {
      if (demo || !status) return null;
      const db = status.dbs?.[resource];
      const configured = db ? db.configured : !(status.unconfigured ?? []).includes(resource);
      if (configured) return null;
      const label = db?.label ?? resource;
      const envKey = db?.envKey ?? "";
      return envKey
        ? `${label} DB가 연결되지 않았습니다. 서버 환경변수 ${envKey} 를 설정하면 저장할 수 있어요.`
        : `${label} DB가 연결되지 않았습니다. 설정 → 연결에서 상태를 확인해 주세요.`;
    },
    [demo, status],
  );

  const load = useCallback(async (fresh = false, quiet = false) => {
    const CACHE_KEY = "my-diary:data-cache:v1";
    let showedCached = false;
    if (!quiet && !fresh && typeof window !== "undefined") {
      try {
        const raw = window.localStorage.getItem(CACHE_KEY);
        if (raw) {
          const cached = JSON.parse(raw) as Partial<AllData>;
          if (cached && Array.isArray(cached.calendar) && Array.isArray(cached.projects)) {
            setData({
              calendar: normalizeList(cached.calendar ?? []),
              projects: normalizeList(cached.projects ?? []),
              routines: applyRoutineNow(normalizeList(cached.routines ?? [])),
              binder: normalizeList(cached.binder ?? []),
              archive: normalizeList(cached.archive ?? []),
            });
            setLoading(false);
            showedCached = true;
          }
        }
      } catch {
        /* ignore corrupt cache */
      }
    }
    if (!quiet && !showedCached) setLoading(true);
    setFatalError(null);
    setResourceErrors({});
    try {
      // A108: /api/status 와 /api/notion/all 을 병렬로 호출해 초기 대기 시간을 절반으로 줄입니다.
      const statusPromise = requestJson<StatusPayload>(`/api/status${fresh ? "?fresh=1" : ""}`);
      const allPromise = requestJson<{
        ok: boolean;
        data: AllData;
        needsToken?: boolean;
        errors?: Partial<Record<Resource, string>>;
        error?: { message?: string };
      }>("/api/notion/all").catch((err) => ({ __err: err as unknown }));

      const nextStatus = await statusPromise;
      setStatus(nextStatus);
      if (!nextStatus.authenticated) {
        setDemo(false);
        setData(emptyData());
        try {
          window.localStorage.removeItem(CACHE_KEY);
        } catch {
          /* ignore */
        }
        return;
      }
      if (nextStatus.needsToken) {
        setDemo(true);
        setData(buildDemoData());
        return;
      }
      const result = await allPromise;
      if ("__err" in result) throw result.__err;
      if (result.needsToken) {
        setDemo(true);
        setData(buildDemoData());
        return;
      }
      setDemo(false);
      const nextData: AllData = {
        calendar: normalizeList(result.data?.calendar ?? []),
        projects: normalizeList(result.data?.projects ?? []),
        routines: applyRoutineNow(normalizeList(result.data?.routines ?? [])),
        binder: normalizeList(result.data?.binder ?? []),
        archive: normalizeList(result.data?.archive ?? []),
      };
      setData(nextData);
      setResourceErrors(result.errors ?? {});
      try {
        window.localStorage.setItem(CACHE_KEY, JSON.stringify(result.data));
      } catch {
        /* ignore quota exceeded */
      }
    } catch (error) {
      if (!quiet && !showedCached) setFatalError(error instanceof Error ? error.message : "데이터를 불러오지 못했습니다.");
    } finally {
      if (!quiet) setLoading(false);
    }
  }, []);

  const refreshQuiet = useCallback(async () => {
    await load(false, true);
  }, [load]);

  useEffect(() => {
    void load();
  }, [load]);

  /* ── B1/B3: keep the screen in step with Notion without a reload ── */
  useEffect(() => {
    if (demo || !status?.authenticated) return;
    let alive = true;
    const tick = () => {
      if (!alive || typeof document === "undefined" || document.visibilityState !== "visible") return;
      void refreshQuiet();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") tick();
    };
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", onVisible);
    const timer = setInterval(tick, 120_000);
    return () => {
      alive = false;
      window.removeEventListener("focus", tick);
      document.removeEventListener("visibilitychange", onVisible);
      clearInterval(timer);
    };
  }, [demo, refreshQuiet, status?.authenticated]);

  /* ── B3: offline edits wait in localStorage and are sent once on reconnect ── */
  const readQueue = (): QueuedWrite[] => {
    try {
      const raw = window.localStorage.getItem(QUEUE_KEY);
      const parsed = raw ? (JSON.parse(raw) as QueuedWrite[]) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  };

  const writeQueue = (entries: QueuedWrite[]) => {
    try {
      window.localStorage.setItem(QUEUE_KEY, JSON.stringify(entries));
    } catch {
      /* ignore quota */
    }
    setOfflinePending(entries.length);
  };

  const enqueue = (entry: QueuedWrite) => {
    const entries = readQueue();
    // A104(B5): 같은 (kind, resource, id)의 update는 치환하지 않고 patch를 합칩니다 —
    // 오프라인에서 완료→제목 변경처럼 다른 필드를 고치면 앞선 변경이 사라지던 문제.
    if (entry.kind === "update" && entry.id) {
      const index = entries.findIndex(
        (item) => item.kind === "update" && item.resource === entry.resource && item.id === entry.id,
      );
      if (index >= 0) {
        const previous = entries[index]!;
        entries[index] = { ...previous, patch: { ...previous.patch, ...entry.patch }, at: entry.at };
        writeQueue(entries);
        return;
      }
    }
    // Repeating the same edit of the same item replaces the queued one — one save on reconnect.
    // A92: creates have no `id` yet, so they are deduped by tempId — with `id` every offline
    // create of the same resource (all `undefined`) replaced the previous one and only the last survived.
    const next = entries.filter((item) => {
      if (item.kind !== entry.kind || item.resource !== entry.resource) return true;
      if (entry.kind === "create") return item.tempId !== entry.tempId;
      return item.id !== entry.id;
    });
    next.push(entry);
    writeQueue(next);
  };

  const flushQueue = useCallback(async () => {
    if (flushing.current || demo) return;
    const entries = readQueue();
    if (entries.length === 0) return;
    flushing.current = true;
    const rest: QueuedWrite[] = [];
    /** A92: 오프라인에서 새로 만든 항목을 그 전에 고쳐 두면 그 변경의 id 가 임시 id 입니다.
     *  생성이 끝나면 서버가 준 진짜 id 로 바꾸어 보내야 저장이 됩니다. */
    const resolvedIds = new Map<string, string>();
    for (const entry of entries) {
      try {
        if (entry.kind === "create") {
          const result = await requestJson<{ data: AnyItem }>(`/api/notion/${entry.resource}`, {
            method: "POST",
            body: JSON.stringify(entry.patch),
          });
          if (entry.tempId) resolvedIds.set(entry.tempId, result.data.id);
          setData((current) => ({
            ...current,
            [entry.resource]: (current[entry.resource] as AnyItem[]).map((item) =>
              item.id === entry.tempId ? normalize(result.data) : item,
            ),
          }) as AllData);
        } else if (entry.id) {
          const targetId = resolvedIds.get(entry.id) ?? entry.id;
          await requestJson(`/api/notion/${entry.resource}/${targetId}`, {
            method: "PATCH",
            body: JSON.stringify(entry.patch),
          });
        }
      } catch {
        rest.push(entry);
      }
    }
    writeQueue(rest);
    flushing.current = false;
    if (rest.length === 0) {
      setLastSavedAt(Date.now());
      await load(false, true);
    } else {
      reportError(`${rest.length}개 항목이 아직 네트워크에 저장되지 않았습니다.`);
    }
  }, [demo, load, reportError]);

  useEffect(() => {
    setOfflinePending(readQueue().length);
    /** A123: 연결이 돌아오면 대기 중인 쓰기를 먼저 흘려보내고, 화면을 조용히 새로고침합니다(한 번만 — 이벤트는 상태가 바뀔 때만 옵니다). */
    const onOnline = () => {
      void flushQueue().then(() => refreshQuiet());
    };
    window.addEventListener("online", onOnline);
    if (typeof navigator !== "undefined" && navigator.onLine) void flushQueue();
    return () => window.removeEventListener("online", onOnline);
  }, [flushQueue, refreshQuiet]);

  const login = useCallback(async (password: string) => {
    try {
      await requestJson("/api/auth", { method: "POST", body: JSON.stringify({ password }) });
      await load();
      return { ok: true };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : "로그인에 실패했습니다." };
    }
  }, [load]);

  const logout = useCallback(async () => {
    try {
      await requestJson("/api/auth", { method: "DELETE" });
    } finally {
      await load();
    }
  }, [load]);

  const updateRef = useRef<DataContextValue["update"] | null>(null);

  const create = useCallback<DataContextValue["create"]>(
    async (resource, patch, options = {}) => {
      const blocked = blockReason(resource);
      if (blocked) {
        notify(blocked, "error");
        return null;
      }

      const optimistic = draftItem(resource, patch);
      setData((current) => ({
        ...current,
        [resource]: [optimistic, ...(current[resource] as AnyItem[])],
      }) as AllData);
      const label = describeCreate(resource, patch);
      if (!options.silent) notify(label);

      const recordCreateHistory = (createdId: string) => {
        if (options.skipHistory) return;
        pushHistory({
          label,
          undo: async () => {
            await updateRef.current?.(resource, createdId, { trash: true }, { silent: true, skipHistory: true });
          },
          redo: async () => {
            await updateRef.current?.(resource, createdId, { trash: false }, { silent: true, skipHistory: true });
          },
        });
      };

      if (demo) {
        setLastSavedAt(Date.now());
        recordCreateHistory(optimistic.id);
        return optimistic;
      }

      if (!navigator.onLine) {
        enqueue({ kind: "create", resource, tempId: optimistic.id, patch, at: Date.now() });
        setLastSavedAt(Date.now());
        recordCreateHistory(optimistic.id);
        return optimistic;
      }

      setSavingCount((n) => n + 1);
      try {
        const result = await requestJson<{ data: AnyItem }>(`/api/notion/${resource}`, {
          method: "POST",
          body: JSON.stringify(patch),
        });
        setData((current) => ({
          ...current,
          [resource]: (current[resource] as AnyItem[]).map((item) =>
            item.id === optimistic.id ? normalize(result.data) : item,
          ),
        }) as AllData);
        setLastSavedAt(Date.now());
        recordCreateHistory(result.data.id);
        return result.data;
      } catch (error) {
        const offline = error instanceof TypeError || (!navigator.onLine);
        if (offline) {
          enqueue({ kind: "create", resource, tempId: optimistic.id, patch, at: Date.now() });
          setLastSavedAt(Date.now());
          recordCreateHistory(optimistic.id);
          return optimistic;
        }
        setData((current) => ({
          ...current,
          [resource]: (current[resource] as AnyItem[]).filter((item) => item.id !== optimistic.id),
        }) as AllData);
        reportError(error instanceof Error ? error.message : "저장하지 못했습니다.");
        return null;
      } finally {
        setSavingCount((n) => Math.max(0, n - 1));
      }
    },
    [blockReason, demo, notify, pushHistory, reportError],
  );

  const updateCore = useCallback(
    async (
      resource: Resource,
      id: string,
      patch: Patch,
      options: { silent?: boolean; skipHistory?: boolean } = {},
    ): Promise<boolean> => {
      const blocked = blockReason(resource);
      if (blocked) {
        notify(blocked, "error");
        return false;
      }

      const list = dataRef.current[resource] as AnyItem[];
      const previous = list.find((item) => item.id === id);
      if (!previous) return false;

      // Capture only changed keys for Undo / Redo.
      const prevPatch: Patch = {};
      const nextPatch: Patch = {};
      for (const key of Object.keys(patch)) {
        if (changedKey(previous, patch, key)) {
          prevPatch[key] = (previous as unknown as Record<string, unknown>)[key];
          nextPatch[key] = patch[key];
        }
      }

      if (resource === "projects" && Object.prototype.hasOwnProperty.call(patch, "status")) {
        markTaskInProgressLocal(id, patch["status"] === "진행 중");
      }
      /* A122: 완료 체크에 짧은 진동(지원 기기만) */
      if (
        (resource === "projects" && changedKey(previous, patch, "status") && patch["status"] === "완료") ||
        (resource === "calendar" && changedKey(previous, patch, "done") && patch["done"] === true)
      ) {
        hapticTick(10);
      }

      const optimistic = { ...previous, ...patch } as AnyItem;
      setData((current) => ({
        ...current,
        [resource]: replaceIn(current[resource] as AnyItem[], optimistic),
      }) as AllData);

      // Track individual task category override relative to its parent project.
      if (resource === "projects" && (previous as ProjectTask).kind === "할 일" && !options.skipHistory) {
        const nextTask = optimistic as ProjectTask;
        const parentId = nextTask.projectIds?.[0];
        const parent = parentId
          ? dataRef.current.projects.find((item) => item.id === parentId && item.kind === "프로젝트")
          : null;
        if (changedKey(previous, patch, "category")) {
          if (parent) {
            setTaskCategoryOverridden(id, nextTask.category !== parent.category);
          } else {
            setTaskCategoryOverridden(id, false);
          }
        } else if (changedKey(previous, patch, "projectIds") && parent) {
          if (nextTask.category === parent.category) {
            setTaskCategoryOverridden(id, false);
          }
        }
      }

      const label = describeUpdate(previous, patch);
      const undoable = isUndoToastChange(previous, patch);
      if (!options.silent && !undoable) notify(label);

      const recordUpdateHistory = () => {
        if (options.skipHistory || Object.keys(nextPatch).length === 0) return;
        const entry: HistoryEntry = {
          label,
          undo: async () => {
            await updateRef.current?.(resource, id, prevPatch, { silent: true, skipHistory: true });
          },
          redo: async () => {
            await updateRef.current?.(resource, id, nextPatch, { silent: true, skipHistory: true });
          },
        };
        pushHistory(entry);
        if (undoable && !options.silent) {
          /* A122: 완료·취소·삭제 직후 4초간 `되돌리기` 버튼이 붙은 토스트 — 누르면 노션 동기화까지 되돌립니다. */
          notify(label, "info", {
            label: "되돌리기",
            run: () => {
              const stack = undoStackRef.current;
              if (stack[stack.length - 1] === entry) {
                undoStackRef.current = stack.slice(0, -1);
                void runUndoEntry(entry);
              } else {
                void Promise.resolve(entry.undo()).then(() => notify(`되돌렸습니다: ${label}`));
              }
            },
          });
        }
      };

      if (demo) {
        setLastSavedAt(Date.now());
        recordUpdateHistory();
        return true;
      }

      if (!navigator.onLine) {
        enqueue({ kind: "update", resource, id, patch, at: Date.now() });
        setLastSavedAt(Date.now());
        recordUpdateHistory();
        return true;
      }

      setSavingCount((n) => n + 1);
      try {
        const result = await requestJson<{ data: AnyItem }>(`/api/notion/${resource}/${id}`, {
          method: "PATCH",
          body: JSON.stringify({ ...patch, expectedUpdatedAt: previous.updatedAt }),
        });
        setData((current) => ({
          ...current,
          [resource]: replaceIn(current[resource] as AnyItem[], normalize(result.data)),
        }) as AllData);
        setLastSavedAt(Date.now());
        recordUpdateHistory();
        return true;
      } catch (error) {
        if (error instanceof RequestError && error.code === "conflict") {
          const current = error.payload["current"] as AnyItem | undefined;
          if (current) {
            const mine = { ...previous, ...patch } as AnyItem;
            if (differingKeys(mine, current).length === 0) {
              setData((state) => ({
                ...state,
                [resource]: replaceIn(state[resource] as AnyItem[], normalize(current)),
              }) as AllData);
              setLastSavedAt(Date.now());
              return true;
            }
            setConflict({
              resource,
              id,
              patch,
              local: optimistic,
              current,
              serverUpdatedAt: String(error.payload["serverUpdatedAt"] ?? ""),
            });
            return false;
          }
        }
        const offline = error instanceof TypeError || !navigator.onLine;
        if (offline) {
          enqueue({ kind: "update", resource, id, patch, at: Date.now() });
          setLastSavedAt(Date.now());
          recordUpdateHistory();
          return true;
        }
        setData((current) => ({
          ...current,
          [resource]: replaceIn(current[resource] as AnyItem[], previous),
        }) as AllData);
        reportError(error instanceof Error ? error.message : "저장하지 못했습니다.");
        return false;
      } finally {
        setSavingCount((n) => Math.max(0, n - 1));
      }
    },
    [blockReason, demo, notify, pushHistory, reportError, runUndoEntry],
  );

  const update = useCallback<DataContextValue["update"]>(
    async (resource, id, patch, options = {}) => {
      // #1 & #1-2: When a project's category changes, sync child tasks that follow the project's category
      // while preserving tasks whose category was explicitly customized.
      if (resource === "projects" && !options.skipHistory) {
        const previous = dataRef.current.projects.find((item) => item.id === id);
        if (previous && previous.kind === "프로젝트" && changedKey(previous, patch, "category")) {
          const oldCategory = previous.category;
          const nextCategory = String(patch["category"]);
          const children = dataRef.current.projects.filter(
            (task) => task.kind === "할 일" && !task.trash && task.projectIds.includes(id),
          );
          const toSync = children.filter(
            (task) => !isTaskCategoryOverridden(task.id) && task.category === oldCategory,
          );
          const keptCount = children.length - toSync.length;
          if (toSync.length > 0) {
            let projectOk = false;
            await runBatch(`프로젝트 분류 변경 (${oldCategory} → ${nextCategory})`, async () => {
              projectOk = await updateCore("projects", id, patch, { ...options, silent: true });
              if (!projectOk) return;
              for (const child of toSync) {
                await updateCore("projects", child.id, { category: nextCategory }, { silent: true });
              }
            });
            if (projectOk && !options.silent) {
              const keptNote = keptCount > 0 ? `, 개별 분류 ${keptCount}개 유지` : "";
              notify(`분류를 '${nextCategory}'으로 바꿨습니다 (할 일 ${toSync.length}개 함께 변경${keptNote})`);
            }
            return projectOk;
          }
        }
      }
      return updateCore(resource, id, patch, options);
    },
    [notify, runBatch, updateCore],
  );

  updateRef.current = updateCore;

  /** B3: keeps the chosen value; the other one is dropped from the screen. */
  const resolveConflict = useCallback<DataContextValue["resolveConflict"]>(
    async (keepMine) => {
      const open = conflict;
      if (!open) return true;
      setConflict(null);
      if (!keepMine) {
        setData((current) => ({
          ...current,
          [open.resource]: replaceIn(current[open.resource] as AnyItem[], open.current),
        }) as AllData);
        return true;
      }
      setSavingCount((n) => n + 1);
      try {
        const result = await requestJson<{ data: AnyItem }>(`/api/notion/${open.resource}/${open.id}`, {
          method: "PATCH",
          body: JSON.stringify({ ...open.patch, expectedUpdatedAt: open.serverUpdatedAt }),
        });
        setData((current) => ({
          ...current,
          [open.resource]: replaceIn(current[open.resource] as AnyItem[], normalize(result.data)),
        }) as AllData);
        setLastSavedAt(Date.now());
        return true;
      } catch (error) {
        reportError(error instanceof Error ? error.message : "저장하지 못했습니다.");
        return false;
      } finally {
        setSavingCount((n) => Math.max(0, n - 1));
      }
    },
    [conflict, reportError],
  );

  const remove = useCallback<DataContextValue["remove"]>(
    async (resource, id) => {
      await update(resource, id, { trash: true });
    },
    [update],
  );

  const destroy = useCallback<DataContextValue["destroy"]>(
    async (resource, id) => {
      const blocked = blockReason(resource);
      if (blocked) {
        notify(blocked, "error");
        return;
      }
      if (!demo) {
        setSavingCount((n) => n + 1);
        try {
          await requestJson(`/api/notion/${resource}/${id}?permanent=1`, { method: "DELETE" });
        } catch (error) {
          reportError(error instanceof Error ? error.message : "삭제하지 못했습니다.");
          return;
        } finally {
          setSavingCount((n) => Math.max(0, n - 1));
        }
      }
      setData((current) => ({
        ...current,
        [resource]: (current[resource] as AnyItem[]).filter((item) => item.id !== id),
      }) as AllData);
      notify("영구 삭제했습니다");
      setLastSavedAt(Date.now());
    },
    [blockReason, demo, notify, reportError],
  );

  const setRoutineCount = useCallback<DataContextValue["setRoutineCount"]>(
    async (routine, date, count) => {
      const template =
        routine.kind === "루틴"
          ? routine
          : (data.routines.find((item) => item.id === routine.routineIds[0]) ?? routine);
      const target = Math.max(0, Math.min(template.targetCount ?? 1, Math.round(count)));
      const check = data.routines.find(
        (item) => item.kind === "날짜별 체크" && item.date === date && item.routineIds.includes(template.id),
      );

      if (check) {
        if (target > (check.execCount ?? 0)) hapticTick(10);
        await update("routines", check.id, { execCount: target });
        return;
      }
      if (target <= 0) return;
      hapticTick(10);
      await create("routines", {
        title: template.title,
        kind: "날짜별 체크",
        category: template.category,
        date,
        targetCount: template.targetCount ?? 1,
        execCount: target,
        amount: template.amount,
        unit: template.unit,
        routineIds: [template.id],
      });
    },
    [create, data.routines, update],
  );

  const findItem = useCallback<DataContextValue["findItem"]>(
    (resource, id) => (data[resource] as AnyItem[]).find((item) => item.id === id),
    [data],
  );

  const schemaCache = useRef<Partial<Record<Resource, Record<string, { type: string; options?: string[] }>>>>({});
  const fetchSchema = useCallback<DataContextValue["fetchSchema"]>(
    async (resource) => {
      if (demo) return {};
      const cached = schemaCache.current[resource];
      if (cached) return cached;
      try {
        const result = await requestJson<{ data: { name: string; type: string; options?: string[] }[] }>(
          `/api/notion/${resource}/schema`,
        );
        const map: Record<string, { type: string; options?: string[] }> = {};
        for (const item of result.data ?? []) map[item.name] = { type: item.type, options: item.options };
        schemaCache.current[resource] = map;
        return map;
      } catch {
        return {};
      }
    },
    [demo],
  );

  const fetchBody = useCallback<DataContextValue["fetchBody"]>(
    async (resource, id) => {
      const key = `${resource}:${id}`;
      if (demo) {
        const text = bodyCache.current[key] ?? "";
        return { text, preserved: [], doc: docCache.current[key] ?? null };
      }
      try {
        const result = await requestJson<{ data: PageBodyPayload }>(`/api/notion/${resource}/${id}/blocks`);
        return {
          text: result.data?.text ?? "",
          preserved: result.data?.preserved ?? [],
          doc: (result.data?.doc as Doc | null) ?? null,
        };
      } catch (error) {
        reportError(error instanceof Error ? error.message : "내용을 불러오지 못했습니다.");
        return null;
      }
    },
    [demo, reportError],
  );

  /**
   * A135(C-03): 같은 페이지의 본문 PUT 을 한 줄로 직렬화하기 위한 체인과,
   * A135(C-04): 본문 저장 응답으로 받은 새 `updatedAt`(페이지 last_edited_time) 기억.
   */
  const saveBodyChainRef = useRef<Map<string, Promise<boolean>>>(new Map());
  const bodyUpdatedAtRef = useRef<Map<string, string>>(new Map());

  const saveBody = useCallback<DataContextValue["saveBody"]>(
    (resource, id, payload, options = {}) => {
      const key = `${resource}:${id}`;
      const asDoc = typeof payload === "string" ? null : trimDoc(cloneDoc(payload));
      const text = asDoc ? docToMarkdown(asDoc) : (payload as string);
      if (demo) {
        bodyCache.current[key] = text;
        if (asDoc) docCache.current[key] = asDoc;
        else docCache.current[key] = docFromMarkdown(text);
        if (!options.silent) notify("내용을 저장했습니다");
        setLastSavedAt(Date.now());
        return Promise.resolve(true);
      }
      const previous = saveBodyChainRef.current.get(key) ?? Promise.resolve(true);
      const run = previous
        .catch(() => false)
        .then(async (): Promise<boolean> => {
          setSavingCount((n) => n + 1);
          try {
            const currentItem = (dataRef.current[resource] as AnyItem[] | undefined)?.find((item) => item.id === id);
            /* A135(C-04): 직전 본문 저장이 돌려준 `updatedAt` 을 우선 사용 — 속성 저장(409)과 어긋나지 않게. */
            const expectedUpdatedAt = bodyUpdatedAtRef.current.get(key) ?? currentItem?.updatedAt ?? "";
            const send = (withExpected: boolean) =>
              requestJson<{ data?: { updatedAt?: string } }>(`/api/notion/${resource}/${id}/blocks`, {
                method: "PUT",
                body: JSON.stringify({
                  ...(asDoc ? { doc: asDoc, text } : { text }),
                  ...(withExpected && expectedUpdatedAt ? { expectedUpdatedAt } : {}),
                }),
              });
            let result: { data?: { updatedAt?: string } };
            try {
              result = await send(true);
            } catch (error) {
              /* 본문 버전이 어긋나면(409) 한 번은 현재 버전 기준으로 다시 씁니다 — 본문은 최신 저장이 이깁니다. */
              if (error instanceof RequestError && error.code === "conflict") result = await send(false);
              else throw error;
            }
            const updatedAt = result?.data?.updatedAt ?? "";
            if (updatedAt) {
              bodyUpdatedAtRef.current.set(key, updatedAt);
              /* A135(C-04): 본문 저장 뒤 페이지 `last_edited_time` 이 바뀝니다 — item.updatedAt 을 즉시 맞춰
                 다음 속성 저장이 409 충돌 창을 띄우지 않게 합니다. */
              setData((current) => {
                const list = current[resource] as AnyItem[];
                const found = list.find((item) => item.id === id);
                if (!found || found.updatedAt === updatedAt) return current;
                return { ...current, [resource]: replaceIn(list, { ...found, updatedAt }) } as AllData;
              });
            }
            bodyCache.current[key] = text;
            docCache.current[key] = asDoc ?? docFromMarkdown(text);
            if (!options.silent) notify("내용을 저장했습니다");
            setLastSavedAt(Date.now());
            return true;
          } catch (error) {
            reportError(error instanceof Error ? error.message : "내용을 저장하지 못했습니다.");
            return false;
          } finally {
            setSavingCount((n) => Math.max(0, n - 1));
          }
        });
      saveBodyChainRef.current.set(key, run);
      void run.finally(() => {
        if (saveBodyChainRef.current.get(key) === run) saveBodyChainRef.current.delete(key);
      });
      return run;
    },
    [demo, notify, reportError],
  );

  const value = useMemo<DataContextValue>(
    () => ({
      data,
      status,
      loading,
      demo,
      fatalError,
      resourceErrors,
      savingCount,
      saveError,
      lastSavedAt,
      conflict,
      resolveConflict,
      offlinePending,
      refresh: () => load(true),
      refreshQuiet,
      login,
      logout,
      create,
      update,
      remove,
      destroy,
      setRoutineCount,
      findItem,
      fetchSchema,
      fetchBody,
      saveBody,
      canUndo: historyMeta.canUndo,
      canRedo: historyMeta.canRedo,
      undoLabel: historyMeta.undoLabel,
      redoLabel: historyMeta.redoLabel,
      undo,
      redo,
      pushHistory,
      runBatch,
    }),
    [
      data,
      status,
      loading,
      demo,
      fatalError,
      resourceErrors,
      savingCount,
      saveError,
      lastSavedAt,
      conflict,
      resolveConflict,
      offlinePending,
      load,
      refreshQuiet,
      login,
      logout,
      create,
      update,
      remove,
      destroy,
      setRoutineCount,
      findItem,
      fetchSchema,
      fetchBody,
      saveBody,
      historyMeta,
      undo,
      redo,
      pushHistory,
      runBatch,
    ],
  );

  return <DataContext.Provider value={value}>{children}</DataContext.Provider>;
}

export function useData(): DataContextValue {
  const context = useContext(DataContext);
  if (!context) throw new Error("useData must be used inside DataProvider");
  return context;
}
