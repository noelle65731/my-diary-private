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
} from "react";import type { Resource, TaskDraft } from "@/lib/types";
import type { QuickCreateDraft, QuickCreateTab } from "@/lib/quick-create";
import { uid } from "@/lib/utils";
import { setToastListener } from "@/lib/toast-bus";
import { overlayOwnsPop } from "@/components/common/primitives";
import { TAB_DEFAULT_VIEW, shouldResetOnTabEnter } from "@/lib/tab-rules";

export { TAB_DEFAULT_VIEW };

export type TabKey = "calendar" | "projects" | "binder" | "archive" | "review";


export interface ProjectTabContext {
  id: string;
  category?: string;
}

export interface FocusTarget {
  resource: Resource;
  id: string;
}

export interface ToastAction {
  label: string;
  run: () => void;
}

interface Toast {
  id: string;
  message: string;
  tone: "info" | "error" | "success";
  /** A122: 완료·삭제 직후 4초간 뜨는 `되돌리기` 버튼 */
  action?: ToastAction;
}

interface UiContextValue {
  tab: TabKey;
  setTab: (tab: TabKey, opts?: { keepView?: boolean }) => void;
  /** A15: the sub-view of every tab lives here so 뒤로 가기 restores it. */
  views: Record<TabKey, string>;
  setView: (tab: TabKey, view: string, opts?: { replace?: boolean }) => void;
  resetSignal: Record<TabKey, number>;
  requestReset: (tab: TabKey) => void;
  focus: FocusTarget | null;
  openItem: (resource: Resource, id: string) => void;
  clearFocus: () => void;
  searchOpen: boolean;
  setSearchOpen: (open: boolean) => void;
  /** A40: 일괄 관리 창 — 검색과 별개의, 여러 항목을 고쳐 쓰는 화면. */
  bulkOpen: boolean;
  setBulkOpen: (open: boolean) => void;
  /** P0-1: one web trash for every record type — 캘린더·프로젝트·루틴·바인더·아카이브. */
  trashFilter: Resource | "all" | null;
  openTrash: (resource?: Resource | "all") => void;
  closeTrash: () => void;
  settingsOpen: boolean;
  setSettingsOpen: (open: boolean) => void;
  toasts: Toast[];
  notify: (message: string, tone?: Toast["tone"], action?: ToastAction) => void;
  dismissToast: (id: string) => void;
  pendingBinderDate: string | null;
  openBinderForDate: (date: string) => void;
  consumeBinderDate: () => void;
  /**
   * A30 → A118: 새 할 일·일정·루틴은 앱 전체에 하나뿐인 통합 생성 모달(QuickCreateModal)에서 만듭니다.
   * 어느 탭에서 열어도 같은 모달이고, 복사·빠른추가·프로젝트 서랍 등 모든 새로 만들기 경로가
   * 이 하나로 모입니다.
   */
  quickCreate: QuickCreateRequest | null;
  openQuickCreate: (draft?: QuickCreateDraft) => void;
  closeQuickCreate: () => void;
  /** A122: 지금 보고 있는 날짜·열린 서랍 — 하단 `+` 버튼이 현재 화면에 맞는 초안을 채우는 데 씁니다. */
  calendarCursor: string | null;
  setCalendarCursor: (date: string | null) => void;
  binderCursor: string | null;
  setBinderCursor: (date: string | null) => void;
  projectContext: ProjectTabContext | null;
  setProjectContext: (context: ProjectTabContext | null) => void;
}

export interface QuickCreateRequest {
  seq: number;
  tab: QuickCreateTab;
  draft: QuickCreateDraft;
}

const UiContext = createContext<UiContextValue | null>(null);

export const TAB_FOR_RESOURCE: Record<Resource, TabKey> = {
  calendar: "calendar",
  projects: "projects",
  routines: "projects",
  binder: "binder",
  archive: "archive",
};

export function UiProvider({ children }: { children: ReactNode }) {
  const [tab, setTabState] = useState<TabKey>("calendar");
  const [resetSignal, setResetSignal] = useState<Record<TabKey, number>>({
    calendar: 0,
    projects: 0,
    binder: 0,
    archive: 0,
    review: 0,
  });
  const [focus, setFocus] = useState<FocusTarget | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [bulkOpen, setBulkOpen] = useState(false);
  const [trashFilter, setTrashFilter] = useState<Resource | "all" | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [pendingBinderDate, setPendingBinderDate] = useState<string | null>(null);
  const [quickCreate, setQuickCreate] = useState<QuickCreateRequest | null>(null);
  const [calendarCursor, setCalendarCursor] = useState<string | null>(null);
  const [binderCursor, setBinderCursor] = useState<string | null>(null);
  const [projectContext, setProjectContext] = useState<ProjectTabContext | null>(null);
  const [views, setViews] = useState<Record<TabKey, string>>({
    calendar: "week",
    projects: "tracks",
    binder: "weekly",
    archive: "",
    review: "weekly",
  });
  const viewsRef = useRef(views);
  viewsRef.current = views;
  const tabRef = useRef(tab);
  tabRef.current = tab;
  /** True while a popstate is being applied, so it never pushes again. */
  const fromHistory = useRef(false);

  // A4: a layer unwind can re-render the shell; the tab the user was on is kept.
  // Deep-link support: `/?tab=calendar&view=month`, `/?tab=projects&view=priority`, etc.
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const qTab = params.get("tab");
      const qView = params.get("view");
      const validTab =
        qTab === "calendar" || qTab === "projects" || qTab === "binder" || qTab === "archive" || qTab === "review"
          ? qTab
          : null;
      if (validTab) {
        setTabState(validTab);
        window.localStorage.setItem("my-diary:tab", validTab);
        if (qView) {
          setViews((cur) => ({ ...cur, [validTab]: qView }));
        }
        params.delete("tab");
        params.delete("view");
        const rest = params.toString();
        const nextUrl = `${window.location.pathname}${rest ? `?${rest}` : ""}${window.location.hash}`;
        window.history.replaceState(window.history.state, "", nextUrl);
        return;
      }
      const stored = window.localStorage.getItem("my-diary:tab");
      if (stored === "calendar" || stored === "projects" || stored === "binder" || stored === "archive" || stored === "review") {
        setTabState(stored);
      }
    } catch {
      /* private mode */
    }
  }, []);

  /**
   * A41: 같은 안내가 1.5초 안에 다시 오면 쌓지 않습니다 — 일괄 변경이나 글자 크기 슬라이더처럼
   * 여러 번 저장되는 동작이 토스트를 화면에 가득 채우지 않게.
   */
  const lastNotify = useRef<{ message: string; at: number }>({ message: "", at: 0 });
  const notify = useCallback((message: string, tone: Toast["tone"] = "info", action?: ToastAction) => {
    if (!message) return;
    const now = Date.now();
    if (!action && lastNotify.current.message === message && now - lastNotify.current.at < 1500) {
      lastNotify.current.at = now;
      return;
    }
    if (!action) lastNotify.current = { message, at: now };
    const id = uid("toast");
    setToasts((current) => [...current, { id, message, tone, ...(action ? { action } : {}) }]);
    setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
    }, action ? 4000 : 3800);
  }, []);

  /** A41: 설정·색처럼 notify 를 들고 있지 않은 곳도 같은 토스트를 쓸 수 있게 등록합니다. */
  useEffect(() => setToastListener((message, tone) => notify(message, tone)), [notify]);

  const dismissToast = useCallback((id: string) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const writeRoute = useCallback((next: { tab?: TabKey; view?: string }, mode: "push" | "replace") => {
    if (typeof window === "undefined") return;
    const state = (window.history.state ?? {}) as Record<string, unknown>;
    const current = (state.diaryRoute ?? {}) as { tab?: TabKey; view?: string };
    const route = { tab: next.tab ?? tabRef.current, view: next.view ?? viewsRef.current[(next.tab ?? tabRef.current)] };
    const merged = { ...state, diaryRoute: { ...current, ...route } };
    if (mode === "push") window.history.pushState(merged, "");
    else window.history.replaceState(merged, "");
  }, []);

  const setTab = useCallback(
    (next: TabKey, opts?: { keepView?: boolean }) => {
      const previous = tabRef.current;
      /** A122: 다른 탭에서 들어오면 그 탭의 기본 화면(주간·진행·전체 등)으로 맞춥니다.
       *  검색·알림에서 특정 항목으로 점프(keepView)하는 흐름은 덮어쓰지 않습니다. */
      const entering = shouldResetOnTabEnter(previous, next, opts?.keepView);
      if (entering) {
        setViews((current) =>
          current[next] === TAB_DEFAULT_VIEW[next] ? current : { ...current, [next]: TAB_DEFAULT_VIEW[next] },
        );
      }
      setTabState(next);
      try {
        window.localStorage.setItem("my-diary:tab", next);
      } catch {
        /* ignore */
      }
      if (!fromHistory.current) {
        writeRoute({ tab: next, view: entering ? TAB_DEFAULT_VIEW[next] : viewsRef.current[next] }, "push");
      }
    },
    [writeRoute],
  );

  const setView = useCallback(
    (target: TabKey, view: string, opts?: { replace?: boolean }) => {
      setViews((current) => (current[target] === view ? current : { ...current, [target]: view }));
      if (!fromHistory.current) writeRoute({ tab: target, view }, opts?.replace ? "replace" : "push");
    },
    [writeRoute],
  );

  /** A15: the browser's back button walks the tabs and views the user visited. */
  useEffect(() => {
    if (typeof window === "undefined") return;
    const state = (window.history.state ?? {}) as Record<string, unknown>;
    if (!state.diaryRoute) {
      window.history.replaceState({ ...state, diaryRoute: { tab: tabRef.current, view: viewsRef.current[tabRef.current] } }, "");
    }
    const onPop = () => {
      /**
       * A62: 상세·서랍·수정 창을 닫으면서 생긴 뒤로 가기는 탭·보기를 바꾸지 않습니다.
       * 창을 닫았을 뿐인데 프로젝트 탭이나 다른 보기로 튀던 문제의 원인입니다.
       */
      if (overlayOwnsPop()) return;
      const route = ((window.history.state ?? {}) as Record<string, unknown>).diaryRoute as
        | { tab?: TabKey; view?: string }
        | undefined;
      if (!route) return;
      fromHistory.current = true;
      if (route.tab) {
        setTabState(route.tab);
        try {
          window.localStorage.setItem("my-diary:tab", route.tab);
        } catch {
          /* ignore */
        }
      }
      if (route.tab && route.view) {
        setViews((current) => (current[route.tab as TabKey] === route.view ? current : { ...current, [route.tab as TabKey]: route.view as string }));
      }
      window.setTimeout(() => {
        fromHistory.current = false;
      }, 0);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  /**
   * A62: 지금 보고 있는 탭·보기를 현재 history 항목에도 항상 적어 둡니다.
   * 이 항목이 낡아 있으면(예전 세션에서 남은 값, 새로고침 뒤 localStorage 로 되살린 탭),
   * 뒤로 가기로 이 항목에 돌아올 때 다른 탭·보기로 튑니다. 그래서 값이 바뀔 때마다
   * 새 항목을 쌓지 않고(replace) 제자리에서 고칩니다.
   */
  useEffect(() => {
    if (typeof window === "undefined") return;
    const state = (window.history.state ?? {}) as Record<string, unknown>;
    const current = (state.diaryRoute ?? {}) as { tab?: string; view?: string };
    const view = views[tab];
    if (current.tab === tab && current.view === view) return;
    window.history.replaceState({ ...state, diaryRoute: { ...current, tab, view } }, "");
  }, [tab, views]);

  const requestReset = useCallback((target: TabKey) => {
    setResetSignal((current) => ({ ...current, [target]: current[target] + 1 }));
  }, []);

  const openItem = useCallback(
    (resource: Resource, id: string) => {
      setFocus({ resource, id });
      setSearchOpen(false);
      /* A122: 특정 항목으로 점프할 때는 탭 기본 화면으로 되돌리지 않습니다. */
      setTab(TAB_FOR_RESOURCE[resource], { keepView: true });
    },
    [setTab],
  );

  const clearFocus = useCallback(() => setFocus(null), []);

  const openTrash = useCallback((resource: Resource | "all" = "all") => {
    setSearchOpen(false);
    setTrashFilter(resource);
  }, []);

  const closeTrash = useCallback(() => setTrashFilter(null), []);

  const openBinderForDate = useCallback(
    (date: string) => {
      setPendingBinderDate(date);
      setTab("binder");
    },
    [setTab],
  );

  const consumeBinderDate = useCallback(() => setPendingBinderDate(null), []);

  const openQuickCreate = useCallback((draft: QuickCreateDraft = {}) => {
    const tab: QuickCreateTab = draft.tab ?? (draft.kind === "할 일" ? "task" : draft.kind === "루틴" ? "routine" : "event");
    setQuickCreate((current) => ({ seq: (current?.seq ?? 0) + 1, tab, draft: { ...draft, tab } }));
  }, []);
  const closeQuickCreate = useCallback(() => setQuickCreate(null), []);

  /** A118 이전 이름 호환: 할 일 초안은 통합 생성 모달로 그대로 전달합니다. */
  const openTaskDraft = useCallback(
    (draft: TaskDraft = {}) =>
      openQuickCreate({ ...draft, kind: draft.kind ?? "할 일", tab: "task" }),
    [openQuickCreate],
  );

  const value = useMemo<UiContextValue>(
    () => ({
      tab,
      setTab,
      views,
      setView,
      resetSignal,
      requestReset,
      focus,
      openItem,
      clearFocus,
      searchOpen,
      setSearchOpen,
      bulkOpen,
      setBulkOpen,
      trashFilter,
      openTrash,
      closeTrash,
      settingsOpen,
      setSettingsOpen,
      toasts,
      notify,
      dismissToast,
      pendingBinderDate,
      openBinderForDate,
      consumeBinderDate,
      quickCreate,
      openQuickCreate,
      closeQuickCreate,
      openTaskDraft,
      calendarCursor,
      setCalendarCursor,
      binderCursor,
      setBinderCursor,
      projectContext,
      setProjectContext,
    }),
    [
      tab,
      setTab,
      views,
      setView,
      resetSignal,
      requestReset,
      focus,
      openItem,
      clearFocus,
      searchOpen,
      setSearchOpen,
      bulkOpen,
      setBulkOpen,
      trashFilter,
      openTrash,
      closeTrash,
      settingsOpen,
      setSettingsOpen,
      toasts,
      notify,
      dismissToast,
      pendingBinderDate,
      openBinderForDate,
      consumeBinderDate,
      quickCreate,
      openQuickCreate,
      closeQuickCreate,
      openTaskDraft,
      calendarCursor,
      binderCursor,
      projectContext,
    ],
  );

  return <UiContext.Provider value={value}>{children}</UiContext.Provider>;
}

export function useUi(): UiContextValue {
  const context = useContext(UiContext);
  if (!context) throw new Error("useUi must be used inside UiProvider");
  return context;
}

/** Watches the double-tap reset signal for one tab. */
export function useTabReset(key: TabKey, onReset: () => void): void {
  const { resetSignal } = useUi();
  const signal = resetSignal[key];
  const handled = useRef(signal);
  const callback = useRef(onReset);
  callback.current = onReset;

  useEffect(() => {
    if (signal === handled.current) return;
    handled.current = signal;
    callback.current();
  }, [signal]);
}
