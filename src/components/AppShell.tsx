"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useData } from "@/state/store";
import { useUi, type TabKey } from "@/state/ui";
import { cn } from "@/lib/utils";
import { todayISO } from "@/lib/date";
import { useTodayISO } from "@/lib/use-today";
import { useOnlineStatus } from "@/lib/use-online";
import {
  ArchiveIcon,
  BellIcon,
  BookIcon,
  CalendarIcon,
  CheckIcon,
  ClipboardCheckIcon,
  ClockIcon,
  LayersIcon,
  ListIcon,
  PlusIcon,
  RedoIcon,
  RepeatIcon,
  SearchIcon,
  SettingsIcon,
  SparkIcon,
  TrashIcon,
  UndoIcon,
  XIcon,
} from "@/components/icons";
import { SaveIndicator } from "@/components/SaveIndicator";
import { ConflictDialog } from "@/components/ConflictDialog";
import { LoginScreen } from "@/components/LoginScreen";
import { SearchDialog } from "@/components/SearchDialog";
import { BulkManageDialog } from "@/components/BulkManageDialog";
import { TrashDialog } from "@/components/TrashDialog";
import { SettingsDialog } from "@/components/SettingsDialog";
import { NotificationDrawer, NotificationPopup } from "@/components/NotificationDrawer";
import { useReminders } from "@/state/reminders";
import { FocusTimerModal } from "@/components/FocusTimerModal";
import { MiniWindowButton } from "@/components/MiniWindow";
import { formatRemaining, useFocusTimer } from "@/state/focus-timer";
import { CalendarTab } from "@/components/calendar/CalendarTab";
import { ProjectsTab } from "@/components/projects/ProjectsTab";
import { BinderTab } from "@/components/binder/BinderTab";
import { ArchiveTab } from "@/components/archive/ArchiveTab";
import { ReviewTab } from "@/components/review/ReviewTab";
import { BinderEditor } from "@/components/editors/BinderEditor";
import { ArchiveEditor } from "@/components/editors/ArchiveEditor";
import { QuickCreateModal } from "@/components/editors/QuickCreateModal";

const TABS: { key: TabKey; label: string; icon: typeof CalendarIcon }[] = [
  { key: "calendar", label: "캘린더", icon: CalendarIcon },
  { key: "projects", label: "프로젝트", icon: LayersIcon },
  { key: "binder", label: "바인더", icon: BookIcon },
  { key: "archive", label: "아카이브", icon: ArchiveIcon },
  { key: "review", label: "회고", icon: ClipboardCheckIcon },
];

type QuickKind = "event" | "task" | "routine" | "diary" | "note" | "memo";

const QUICK_ITEMS: { key: QuickKind; label: string; hint: string; icon: typeof PlusIcon }[] = [
  { key: "event", label: "일정", hint: "시간·종일 일정", icon: CalendarIcon },
  { key: "task", label: "할 일", hint: "프로젝트·index", icon: CheckIcon },
  { key: "routine", label: "루틴", hint: "매일 반복", icon: RepeatIcon },
  { key: "diary", label: "일기", hint: "오늘 기록", icon: BookIcon },
  /* A63(B14): BinderEditor 의 `노트` 분기를 실제로 고를 수 있게 메뉴에 넣었습니다(예전엔 죽은 코드). */
  { key: "note", label: "노트", hint: "바인더 노트", icon: BookIcon },
  { key: "memo", label: "아카이브", hint: "메모·리뷰", icon: ArchiveIcon },
];

function Splash() {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-white">
      <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-ink-900 text-white">
        <SparkIcon size={19} />
      </span>
      <p className="text-[calc(15px*var(--fs))] text-ink-500">기록을 불러오는 중…</p>
    </div>
  );
}

export function AppShell() {
  /** A122: 자정이 지나면 오늘 기준 화면을 다시 그립니다. */
  const today = useTodayISO();
  const { status, loading, fatalError, demo, resourceErrors, refresh, data, canUndo, canRedo, undoLabel, redoLabel, undo, redo } = useData();
  /** A123: 오프라인일 때만 조용한 안내 배지를 띄웁니다. */
  const online = useOnlineStatus();
  const { offlinePending } = useData();
  const { tab, setTab, requestReset, setSearchOpen, setBulkOpen, openTrash, setSettingsOpen, toasts, dismissToast, quickCreate, openQuickCreate, closeQuickCreate, openItem, calendarCursor, binderCursor, projectContext } = useUi();
  const { triggeredCount, pendingCount } = useReminders();
  const focusTimer = useFocusTimer();
  const [notifOpen, setNotifOpen] = useState(false);
  const [timerOpen, setTimerOpen] = useState(false);
  const [quickOpen, setQuickOpen] = useState(false);
  const [quick, setQuick] = useState<QuickKind | null>(null);
  const lastTap = useRef<{ key: TabKey | null; at: number }>({ key: null, at: 0 });  const quickRef = useRef<HTMLDivElement | null>(null);
  /** The top bar stays out of the way until the pointer reaches the top edge. */
  const [chromeOpen, setChromeOpen] = useState(false);
  const chromeRef = useRef<HTMLDivElement | null>(null);
  const chromeTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openChrome = () => {
    if (chromeTimer.current) {
      clearTimeout(chromeTimer.current);
      chromeTimer.current = null;
    }
    setChromeOpen(true);
  };
  const closeChrome = () => setChromeOpen(false);
  /** A16: an upward swipe on the open bar (dy < -24px) puts it away at once. */
  const chromeTouchY = useRef<number | null>(null);
  const onChromeTouchStart = (event: React.TouchEvent) => {
    chromeTouchY.current = event.touches[0]?.clientY ?? null;
  };
  const onChromeTouchMove = (event: React.TouchEvent) => {
    const start = chromeTouchY.current;
    const current = event.touches[0]?.clientY;
    if (start === null || current === undefined) return;
    if (start - current > 24) {
      chromeTouchY.current = null;
      closeChrome();
    }
  };
  const onChromeTouchEnd = () => {
    chromeTouchY.current = null;
  };
  const scheduleClose = () => {
    if (chromeTimer.current) clearTimeout(chromeTimer.current);
    chromeTimer.current = setTimeout(() => {
      chromeTimer.current = null;
      // A focused control inside the bar (typing in search) keeps it open.
      if (chromeRef.current?.contains(document.activeElement)) return;
      setChromeOpen(false);
    }, 240);
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setChromeOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /** Leaving the top band (or the bar itself) lets it slide away again. */
  useEffect(() => {
    if (!chromeOpen) return;
    const onMove = (event: MouseEvent) => {
      if (event.clientY > 120) scheduleClose();
    };
    window.addEventListener("mousemove", onMove);
    return () => window.removeEventListener("mousemove", onMove);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chromeOpen]);

  /** Open target item when launched from a Web Push notification click (`?openResource=...&openId=...`). */
  useEffect(() => {
    if (typeof window === "undefined" || loading) return;
    const params = new URLSearchParams(window.location.search);
    const res = params.get("openResource");
    const id = params.get("openId");
    if ((res === "calendar" || res === "projects") && id) {
      openItem(res, id);
      params.delete("openResource");
      params.delete("openId");
      const qs = params.toString();
      window.history.replaceState(window.history.state, "", qs ? `${window.location.pathname}?${qs}` : window.location.pathname);
    }
  }, [loading, openItem]);

  useEffect(() => {
    const isEditable = (target: EventTarget | null): boolean => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName;
      return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
    };
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen(true);
        return;
      }
      if ((event.metaKey || event.ctrlKey) && !event.altKey && !isEditable(event.target)) {
        const key = event.key.toLowerCase();
        if (key === "z" && !event.shiftKey) {
          event.preventDefault();
          void undo();
          return;
        }
        if (key === "y" || (key === "z" && event.shiftKey)) {
          event.preventDefault();
          void redo();
          return;
        }
      }
      if (event.key === "Escape") setQuickOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [redo, setSearchOpen, undo]);

  useEffect(() => {
    if (!quickOpen) return;
    const onClick = (event: MouseEvent) => {
      if (!quickRef.current?.contains(event.target as Node)) setQuickOpen(false);
    };
    window.addEventListener("mousedown", onClick);
    return () => window.removeEventListener("mousedown", onClick);
  }, [quickOpen]);

  const openProjectCount = useMemo(
    () => data.projects.filter((task) => task.kind === "프로젝트" && !task.trash && task.status !== "완료" && task.status !== "취소").length,
    [data.projects],
  );

  /**
   * A122: 5개 탭 진입/재탭 규칙.
   *  - 다른 탭을 누르면 그 탭의 기본 화면(주간·진행·전체 등)으로 들어갑니다(setTab 이 처리).
   *  - 이미 보고 있는 탭을 다시 누르면(재탭·더블탭) 탭별 동작 — 캘린더 주간↔월간,
   *    프로젝트 진행↔D-day, 나머지는 기본 화면으로 되돌립니다.
   *  - 같은 자리를 빠르게 두 번 누른 더블탭은 한 번의 동작으로 섭니다.
   */
  const handleTabPress = (key: TabKey) => {
    const now = Date.now();
    if (tab === key) {
      if (lastTap.current.key === key && now - lastTap.current.at < 420) return;
      lastTap.current = { key, at: now };
      requestReset(key);
      return;
    }
    lastTap.current = { key: null, at: 0 };
    setTab(key);
  };

  const startQuick = (kind: QuickKind) => {
    setQuickOpen(false);
    // A114 → A118: 어느 탭에서든 일정/할 일/루틴은 앱 하나뿐인 통합 생성 모달 QuickCreateModal 로 엽니다.
    if (kind === "event" || kind === "task" || kind === "routine") {
      openQuickCreate({ tab: kind });
      return;
    }
    setQuick(kind);
  };

  const errorEntries = useMemo(() => Object.entries(resourceErrors), [resourceErrors]);

  const unconfigured = status?.unconfigured ?? [];
  const unconfiguredLabels = useMemo(
    () => unconfigured.map((resource) => status?.dbs?.[resource]?.label ?? resource),
    [status?.dbs, unconfigured],
  );

  if (!status && loading) return <Splash />;
  if (status?.authRequired && !status.authenticated) return <LoginScreen />;

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-paper-50">
      {/* Chrome (나의 다이어리 · 검색 · 휴지통 · 설정) is an overlay: the page uses the full
          height, and the bar slides down when the pointer reaches the top edge. */}
      <div className="pointer-events-none fixed inset-x-0 top-0 z-40 print:hidden" ref={chromeRef}>
        <div
          aria-hidden="true"
          className="pointer-events-auto hidden h-2.5 w-full md:block"
          onMouseEnter={openChrome}
        />
        <button
          type="button"
          onClick={() => (chromeOpen ? closeChrome() : openChrome())}
          onTouchStart={onChromeTouchStart}
          onTouchMove={onChromeTouchMove}
          onTouchEnd={onChromeTouchEnd}
          aria-label={chromeOpen ? "상단 메뉴 닫기" : "상단 메뉴 열기"}
          aria-expanded={chromeOpen}
          className="pointer-events-auto absolute left-1/2 top-[env(safe-area-inset-top)] flex h-4 w-12 -translate-x-1/2 items-center justify-center rounded-b-full border border-t-0 border-paper-400 bg-white/95 text-ink-400 shadow-soft [@media(hover:hover)]:md:hidden"
        >
          <span className="h-[3px] w-5 rounded-full bg-paper-400" />
        </button>
        <div
          onMouseEnter={openChrome}
          onMouseLeave={scheduleClose}
          onTouchStart={onChromeTouchStart}
          onTouchMove={onChromeTouchMove}
          onTouchEnd={onChromeTouchEnd}
          onFocus={openChrome}
          onBlur={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) scheduleClose();
          }}
          className={cn(
            "border-b border-paper-300 bg-white/95 pt-[env(safe-area-inset-top)] backdrop-blur transition-[transform,opacity] duration-200 ease-out",
            chromeOpen ? "pointer-events-auto translate-y-0 opacity-100 shadow-[0_6px_18px_-14px_rgba(17,24,39,0.5)]" : "pointer-events-none -translate-y-full opacity-0",
          )}
        >
          <div className="mx-auto flex h-11 w-full max-w-[1680px] items-center justify-between gap-3 px-4 md:px-6 lg:px-8">
            <div className="flex min-w-0 items-center gap-2">
              <span className="flex h-5 w-5 flex-none items-center justify-center rounded-md bg-ink-900 text-white">
                <SparkIcon size={11} />
              </span>
              <span className="truncate text-[calc(15px*var(--fs))] font-semibold tracking-tight text-ink-900">나의 다이어리</span>
            </div>
            <div className="flex flex-none items-center gap-0.5">
              <SaveIndicator compact />
              <ConflictDialog />
              {/* 모바일에서는 하단 바 과밀화를 막기 위해 되돌리기·다시 실행을 상단 메뉴에 배치 */}
              <button
                type="button"
                onClick={() => void undo()}
                disabled={!canUndo}
                aria-label="되돌리기"
                className="icon-btn disabled:opacity-35 md:hidden"
              >
                <UndoIcon size={15} />
              </button>
              <button
                type="button"
                onClick={() => void redo()}
                disabled={!canRedo}
                aria-label="다시 실행"
                className="icon-btn disabled:opacity-35 md:hidden"
              >
                <RedoIcon size={15} />
              </button>
              {/* A117(B4): 하단 바 과밀을 막기 위해 미니 뷰 링크를 모바일(<sm)에서는 상단 메뉴로 옮겼습니다. */}
              <a
                href="/mini"
                aria-label="미니 뷰 열기"
                title="미니 뷰(/mini)"
                className="inline-flex h-7 items-center rounded-full bg-paper-200 px-2.5 text-[calc(13px*var(--fs))] font-semibold text-ink-600 transition hover:bg-paper-300/70 hover:text-ink-900 sm:hidden"
              >
                미니
              </a>
              <button type="button" className="icon-btn" onClick={() => setSearchOpen(true)} aria-label="검색">
                <SearchIcon size={16} />
              </button>
              {/* A104(RowDay P2-4): Chrome·Edge 데스크톱에서만 보이는 ‘작게 띄우기’ 미니 창 버튼 */}
              <MiniWindowButton />
              <button
                type="button"
                data-bulk-open="chrome"
                onClick={() => setBulkOpen(true)}
                className="inline-flex h-7 items-center gap-1 rounded-full bg-paper-200 px-2.5 text-[calc(13.5px*var(--fs))] font-medium text-ink-600 transition hover:bg-paper-300/70 hover:text-ink-900"
                aria-label="일괄 관리"
                title="여러 일정·할 일을 한 번에 고치기"
              >
                <ListIcon size={14} /> 일괄 관리
              </button>
              <button type="button" className="icon-btn" onClick={() => openTrash("all")} aria-label="휴지통">
                <TrashIcon size={16} />
              </button>
              {/* A120: 알림함 입구는 하단바 종 하나로 — 상단 크롬 종 중복 제거 */}
              <button type="button" className="icon-btn" onClick={() => setSettingsOpen(true)} aria-label="설정">
                <SettingsIcon size={16} />
              </button>
            </div>
          </div>

      {demo ? (
            <div className="border-b border-paper-300 bg-paper-200/60">
              <div className="mx-auto flex w-full max-w-[1680px] items-center gap-2 px-4 py-1.5 text-[calc(14px*var(--fs))] text-ink-600 md:px-6 lg:px-8">
                <span className="flex-none font-semibold text-ink-800">데모 미리보기</span>
                <p className="min-w-0 flex-1 truncate">
                  아직 Notion에 연결되지 않아 예시 기록을 보여 줍니다.
                  <span className="hidden sm:inline"> Vercel에 NOTION_TOKEN을 추가하면 실제 기록으로 바뀝니다.</span>
                </p>
                <button type="button" onClick={() => setSettingsOpen(true)} className="flex-none rounded-full border border-paper-400 px-2 py-0.5 text-[calc(14px*var(--fs))] hover:bg-white">
                  연결 방법
                </button>
              </div>
            </div>
          ) : null}

          {!demo && unconfigured.length > 0 ? (
            <div className="border-b border-amber-200 bg-amber-50/70">
              <div className="mx-auto flex w-full max-w-[1680px] flex-col gap-1 px-4 py-1.5 text-[calc(14px*var(--fs))] text-amber-800 sm:flex-row sm:items-center md:px-6 lg:px-8">
                <p className="min-w-0 flex-1">
                  미연결 DB: {unconfiguredLabels.join(" · ")}
                  <span className="hidden sm:inline"> — 이 DB를 쓰는 화면은 조회·저장되지 않습니다. 설정 → 연결에서 상태를 확인하세요.</span>
                </p>
                <button type="button" onClick={() => setSettingsOpen(true)} className="flex-none self-start rounded-full border border-amber-300 px-2 py-0.5 text-[calc(14px*var(--fs))] hover:bg-white sm:self-auto">
                  연결 설정
                </button>
              </div>
            </div>
          ) : null}

          {errorEntries.length > 0 && !fatalError ? (
            <div className="border-b border-paper-300 bg-paper-200/50 px-4 py-1.5 md:px-6 lg:px-8">
              <div className="mx-auto flex w-full max-w-[1680px] flex-col gap-1 text-[calc(14px*var(--fs))] text-ink-600 sm:flex-row sm:items-center">
                <p className="min-w-0 flex-1">
                  일부 DB를 불러오지 못했습니다: {errorEntries.map(([key]) => key).join(", ")} ·{" "}
                  <span className="text-ink-400">{errorEntries[0]?.[1]}</span>
                </p>
                <button type="button" onClick={() => void refresh()} className="btn-outline btn-xs flex-none self-start sm:self-auto">
                  다시 시도
                </button>
              </div>
            </div>
          ) : null}

        </div>
      </div>

      {fatalError ? (
        <div className="border-b border-red-200 bg-red-50 px-4 py-1.5 md:px-6 lg:px-8">
          <div className="mx-auto flex w-full max-w-[1680px] items-center gap-2 text-[calc(14.5px*var(--fs))] text-red-600">
            <p className="min-w-0 flex-1">{fatalError}</p>
            <button type="button" onClick={() => void refresh()} className="btn-outline btn-xs flex-none">
              다시 시도
            </button>
          </div>
        </div>
      ) : null}


      {/* A138(#2): 모바일 상단 메뉴 손잡이(h-4 = 16px, safe-area 아래)가 <main> 첫 줄 위에 겹치지 않도록
          모바일 상단 여백을 1.25rem(20px)으로 늘립니다(손잡이 bottom 16px → 4px 간격). md 이상은 기존 0.5rem 유지. */}
      <main className="flex min-w-0 flex-1 flex-col overflow-y-auto px-2 pb-[calc(3.4rem+env(safe-area-inset-bottom))] pt-[calc(1.25rem+env(safe-area-inset-top))] md:px-3 md:pt-[calc(0.5rem+env(safe-area-inset-top))] lg:px-3">
        <div className="mx-auto flex min-h-0 w-full max-w-full flex-1 flex-col">
          {tab === "calendar" ? <CalendarTab /> : null}
          {tab === "projects" ? <ProjectsTab /> : null}
          {tab === "binder" ? <BinderTab /> : null}
          {tab === "archive" ? <ArchiveTab /> : null}
          {tab === "review" ? <ReviewTab /> : null}
        </div>
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-paper-300 bg-white/95 pb-safe backdrop-blur print:hidden">
        {/* A128(B1): 390px — 배지 `프로젝트 5` 포함 5개 탭이 플로팅 클러스터와 겹치지 않도록 예약 폭을 맞췄습니다.
            A129: 모바일 글씨가 너무 작다는 지적(IMG_5947)으로 왼쪽 5탭을 13.5px·배지 11.5px 로 키우고,
            오른쪽 플로팅 버튼 3개(집중 타이머·알림·+)를 모바일 h-8 w-8(32px) 로 모아 그만큼 예약 폭을 7.5rem 으로 줄였습니다.
            A135(#3 · IMG_5948): 390px 에서도 읽고 누르기 편하게 모바일 14px·py-2 터치 높이, 410px+(아이폰 프로/플러스)는
            15.5px 까지 키우고 탭 간격(gap-0.5)을 둡니다. 오른쪽 예약 폭은 그대로 두어 클러스터와 겹침 0을 유지합니다.
            A136(#1): 390px·375px 에서 다섯째 탭 `회고` 끝이 잘리던 문제 — 오른쪽 클러스터를 모바일에서는 절대 위치가 아니라
            보통 flex 칸으로 두어 탭 스크롤러가 남은 폭을 그대로 받게 하고, 탭 글씨는 그 폭(100cqw) 안에 5탭이 모두 들어가는
            최대 크기로 clamp 합니다(최대 15.5px, 최소 11px). px·간격도 고정 px 로 조정해 글자 크기 9단계에서도 넘치지 않습니다.
            A138(#1 · 안 B): 선택된 탭만 좌우 11px·위아래 6px 로 넉넉한 알약, 비선택 탭은 좌우 4px·위아래 6px.
            바깥 줄은 px-2 pr-2 대칭. 글씨 clamp 는 (100cqw − 68px)/16.7 — 5탭 글자 16.6em + `프로젝트 5` 배지 +
            활성 px 22px·비활성 px 4px×4 = 38px + border 2px + gap 0.5×4 + rem 스케일 여유를 실측한 식이며, 어느 탭이 active 여도 넘침 0.
            최소 10.5px · 최대 14.5px. md 이상은 기존(px-3 · 15px·var(--fs)) 그대로. */}
        <div className="relative mx-auto flex h-[3.6rem] w-full max-w-[1680px] items-center gap-1 px-2 pr-2 sm:gap-1.5 md:h-[3.4rem] md:px-6 md:pr-[15.2rem] lg:px-8">
          <div className="relative flex min-w-0 flex-1 items-center [container-type:inline-size] md:flex-none md:[container-type:normal]">
            <div className="no-scrollbar flex min-w-0 flex-1 flex-nowrap items-center justify-start gap-0.5 overflow-x-auto pr-0 sm:gap-1 md:flex-none md:gap-0.5 md:overflow-visible md:pr-0">
              {TABS.map((item) => {
                const active = tab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    data-tab={item.key}
                    onClick={() => handleTabPress(item.key)}
                    className={cn(
                      "nav-pill tap-highlight-none flex-none whitespace-nowrap py-[6px] text-[clamp(10.5px,calc((100cqw_-_68px)/16.7),14.5px)] sm:px-3 sm:text-[calc(15px*var(--fs))] md:px-3 md:py-2",
                      active ? "px-[11px] nav-pill-active" : "px-[4px]",
                    )}
                  >
                    {item.label}
                    {item.key === "projects" && openProjectCount > 0 ? (
                      <span className={cn("text-[0.8em] font-semibold sm:text-[calc(12.5px*var(--fs))] md:text-[calc(14.5px*var(--fs))]", active ? "text-blue-500" : "text-blue-500/80")}>
                        {openProjectCount}
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </div>

          <div ref={quickRef} className="relative flex flex-none items-center gap-1 max-[389px]:gap-0.5 md:absolute md:right-6 md:top-1/2 md:-translate-y-1/2 md:gap-1.5">
            {/* A104(RowDay P2-1): 집중 타이머 — 하단바 타이머 버튼. A129: 모바일 h-8 w-8(32px) 로 조여 왼쪽 탭 자리를 확보 */}
            <button
              type="button"
              data-focus-timer-open="true"
              onClick={() => setTimerOpen(true)}
              aria-label={focusTimer.timer ? `집중 타이머 실행 중, 남은 시간 ${formatRemaining(focusTimer.remainingMs)}` : "집중 타이머"}
              title={focusTimer.timer ? `집중 중 · ${focusTimer.timer.task}` : "집중 타이머"}
              className={cn(
                "inline-flex h-8 w-8 items-center justify-center gap-1.5 rounded-full border text-[calc(14px*var(--fs))] font-semibold shadow-soft transition active:scale-95 md:h-9 md:w-auto md:px-3.5",
                focusTimer.timer
                  ? "border-ink-900 bg-ink-900 text-white"
                  : "border-paper-300 bg-white text-ink-700 hover:border-ink-400 hover:bg-paper-100 hover:text-ink-900",
              )}
            >
              <ClockIcon size={17} />
              <span className={cn("tabular-nums", focusTimer.timer ? "inline" : "hidden md:inline")}>
                {focusTimer.timer ? formatRemaining(focusTimer.remainingMs) : "타이머"}
              </span>
            </button>
            <button
              type="button"
              data-notification-open="true"
              onClick={() => setNotifOpen(true)}
              aria-label="알림함"
              title={
                triggeredCount > 0
                  ? `울린 알림 ${triggeredCount}개`
                  : pendingCount > 0
                    ? `예정된 알림 ${pendingCount}개`
                    : "알림함 열기"
              }
              className="relative inline-flex h-8 w-8 items-center justify-center gap-1.5 rounded-full border border-paper-300 bg-white text-ink-700 shadow-soft transition hover:border-ink-400 hover:bg-paper-100 hover:text-ink-900 active:scale-95 md:h-9 md:w-auto md:px-3.5"
            >
              <BellIcon size={18} />
              <span className="hidden text-[calc(14px*var(--fs))] font-semibold md:inline">알림</span>
              {triggeredCount > 0 ? (
                <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-rose-500 px-1 text-[calc(10px*var(--fs))] font-bold text-white md:static md:ml-0.5">
                  {triggeredCount}
                </span>
              ) : pendingCount > 0 ? (
                <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-amber-500 md:static md:h-2 md:w-2" />
              ) : null}
            </button>
            <button
              type="button"
              data-global-undo="true"
              onClick={() => void undo()}
              disabled={!canUndo}
              aria-label="되돌리기 (Ctrl+Z)"
              title={undoLabel ? `되돌리기: ${undoLabel} (Ctrl+Z)` : "되돌리기 (Ctrl+Z)"}
              className="hidden h-9 w-9 items-center justify-center rounded-full border border-paper-300 bg-white text-ink-600 transition hover:bg-paper-200 hover:text-ink-900 active:scale-95 disabled:opacity-35 disabled:hover:bg-white md:flex"
            >
              <UndoIcon size={14} />
            </button>
            <button
              type="button"
              data-global-redo="true"
              onClick={() => void redo()}
              disabled={!canRedo}
              aria-label="다시 실행 (Ctrl+Y)"
              title={redoLabel ? `다시 실행: ${redoLabel} (Ctrl+Y)` : "다시 실행 (Ctrl+Y)"}
              className="hidden h-9 w-9 items-center justify-center rounded-full border border-paper-300 bg-white text-ink-600 transition hover:bg-paper-200 hover:text-ink-900 active:scale-95 disabled:opacity-35 disabled:hover:bg-white md:flex"
            >
              <RedoIcon size={14} />
            </button>
            {quickOpen ? (
              <div className="absolute bottom-[3.4rem] right-0 w-[13.5rem] animate-pop-in overflow-hidden rounded-2xl border border-paper-300 bg-white p-1 shadow-lift">
                {QUICK_ITEMS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => startQuick(item.key)}
                      className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left transition hover:bg-paper-200/70"
                    >
                      <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-paper-200 text-ink-600">
                        <Icon size={13} />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[calc(15px*var(--fs))] font-medium text-ink-900">{item.label}</span>
                        <span className="block text-[calc(13.5px*var(--fs))] text-ink-400">{item.hint}</span>
                      </span>
                    </button>
                  );
                })}
              </div>
            ) : null}
            <a
              href="/mini"
              aria-label="미니 뷰 열기"
              title="미니 뷰(/mini)"
              className="hidden h-8 items-center justify-center rounded-full border border-paper-300 bg-white px-2 text-[calc(11px*var(--fs))] font-semibold text-ink-700 hover:bg-paper-100 sm:flex md:hidden"
            >
              미니
            </a>
            <button
              type="button"
              data-quick-add="true"
              onClick={() => {
                // A112: 캘린더·프로젝트 탭에서는 우하단 `+` 버튼이 일정|할 일|루틴 3탭 통합 생성 모달을 바로 엽니다.
                // A122: 지금 보고 있는 화면의 날짜·서랍·탭을 초안에 채워 줍니다.
                //  - 캘린더: 보고 있는 날짜(오늘 포함 시 오늘)
                //  - 프로젝트: 서랍을 연 프로젝트와 그 분류
                //  - 바인더: 보고 있는 날짜가 채워진 일기
                //  - 아카이브: 새 메모
                //  - 회고: 기존 빠른 추가 메뉴(모든 종류 그대로)
                if (tab === "calendar") {
                  setQuickOpen(false);
                  openQuickCreate({ tab: "event", date: calendarCursor ?? today });
                  return;
                }
                if (tab === "projects") {
                  setQuickOpen(false);
                  openQuickCreate({
                    tab: "task",
                    ...(projectContext
                      ? { projectId: projectContext.id, projectIds: [projectContext.id], category: projectContext.category }
                      : {}),
                  });
                  return;
                }
                if (tab === "binder") {
                  setQuickOpen(false);
                  setQuick("diary");
                  return;
                }
                if (tab === "archive") {
                  setQuickOpen(false);
                  setQuick("memo");
                  return;
                }
                setQuickOpen((current) => !current);
              }}
              aria-label="빠른 추가"
              className={cn(
                "flex h-8 w-8 items-center justify-center rounded-full bg-ink-900 text-white transition hover:bg-ink-800 active:scale-95 md:h-10 md:w-10",
                (quickOpen || quickCreate !== null) && "rotate-45",
              )}
            >
              <PlusIcon size={17} />
            </button>
          </div>
        </div>
      </nav>

      <SearchDialog />
      <BulkManageDialog />
      <TrashDialog />
      <SettingsDialog />
      <NotificationDrawer open={notifOpen} onClose={() => setNotifOpen(false)} />
      <NotificationPopup onOpenDrawer={() => setNotifOpen(true)} />
      <FocusTimerModal open={timerOpen} onClose={() => setTimerOpen(false)} />

      <BinderEditor
        open={quick === "diary" || quick === "note"}
        onClose={() => setQuick(null)}
        draft={{ date: (quick === "diary" ? binderCursor : null) ?? today, kind: quick === "note" ? "노트" : "일기" }}
      />
      <ArchiveEditor open={quick === "memo"} onClose={() => setQuick(null)} draft={{ date: today }} />
      {/* A118: 새 할 일·일정·루틴은 앱 전체 하나뿐인 통합 생성 모달에서 — 복사·빠른추가·서랍 경로도 모두 여기로 모입니다. */}
      <QuickCreateModal
        open={quickCreate !== null}
        initialTab={quickCreate?.tab ?? "event"}
        draft={quickCreate?.draft ?? null}
        seq={quickCreate?.seq ?? 0}
        onClose={closeQuickCreate}
      />

      {/* A123: 오프라인 — 연결되면 자동 저장. 온라인일 때는 아예 그리지 않습니다. */}
      {!online ? (
        <div
          role="status"
          data-offline-badge="true"
          className="pointer-events-none fixed left-1/2 top-[calc(0.6rem+env(safe-area-inset-top))] z-50 -translate-x-1/2 whitespace-nowrap rounded-full border border-amber-300 bg-amber-50/95 px-3 py-1 text-[calc(12.5px*var(--fs))] font-medium text-amber-800 shadow-soft backdrop-blur"
        >
          오프라인 — 연결되면 자동 저장{offlinePending > 0 ? ` (${offlinePending}건 대기)` : ""}
        </div>
      ) : null}

      <div className="pointer-events-none fixed bottom-[calc(4.4rem+env(safe-area-inset-bottom))] left-1/2 z-50 flex w-[min(92vw,26rem)] -translate-x-1/2 flex-col gap-2 md:inset-x-8 md:bottom-[4.75rem] md:left-auto md:translate-x-0">
        {toasts.map((toast, index) => (
          <div
            key={toast.id}
            data-toast="true"
            role="status"
            className={cn(
              "pointer-events-auto flex items-start gap-2 rounded-xl border px-3.5 py-2 text-[calc(15px*var(--fs))] shadow-lift animate-slide-up",
              /* A128(B4): 모바일에서는 최근 토스트 2개만 보입니다 — 쌓일 때 아카이브 선택 일괄 바를 덮지 않게. */
              index < toasts.length - 2 && "hidden sm:flex",
              toast.tone === "error"
                ? "border-red-200 bg-red-50 text-red-600"
                : toast.tone === "success"
                  ? "border-sage-200 bg-sage-50 text-sage-500"
                  : "border-paper-300 bg-white text-ink-700",
            )}
          >
            <span className="min-w-0 flex-1">{toast.message}</span>
            {toast.action ? (
              <button
                type="button"
                data-toast-action="true"
                onClick={() => {
                  toast.action?.run();
                  dismissToast(toast.id);
                }}
                className="flex-none rounded-full bg-ink-900 px-2.5 py-0.5 text-[calc(13px*var(--fs))] font-semibold text-white transition hover:bg-ink-800"
              >
                {toast.action.label}
              </button>
            ) : null}
            <button type="button" onClick={() => dismissToast(toast.id)} className="flex-none text-ink-400 hover:text-ink-700">
              <XIcon size={13} />
            </button>
          </div>
        ))}
      </div>

    </div>
  );
}
