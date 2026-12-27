"use client";

/**
 * A104/A112: 미니 다이어리
 * - 기본: 독립 팝업 창(`/mini`) — Windows Snap Layouts·다른 창 뒤로 숨기 가능
 * - 선택: Chrome/Edge `documentPictureInPicture` 항상 위(PiP) 핀 전환
 * - 모바일·PC 공통 `MiniContent` 재사용 (오늘 일정·카테고리·D-day·소속 프로젝트·
 *   인라인 서식 메모 토글·우클릭 상세·3단계 체크박스·오늘 루틴 기본 접힘·주간 메모 연동)
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useData } from "@/state/store";
import { useSettings } from "@/state/settings";
import { useProjectColors } from "@/state/project-colors";
import { useCategoryColors } from "@/state/category-colors";
import { cn } from "@/lib/utils";
import {
  addDaysISO,
  diffDays,
  doneDateFor,
  formatClock,
  formatMonthDay,
  formatShort,
  isoWeekNumber,
  memoTitle,
  startOfWeekISO,
  todayISO,
  weekKeyOf,
  weekdayKo,
} from "@/lib/date";
import { DDAY_BADGE_CLASS, ddayLabel, ddayTone, eventDdayTarget, hasDdayFlag, stripDdayFlag, taskDdayTarget, withDdayFlag } from "@/lib/dday";
import { plainOfSpans, spansFromMarkdown, editableMemo, normalizeSpans } from "@/lib/richtext";
import { RichText } from "@/components/common/rich";
import { QuickCreateModal } from "@/components/editors/QuickCreateModal";
import { CalendarItemContextMenu, type CalendarCtxState } from "@/components/calendar/CalendarItemContextMenu";
import { routineCountForDay } from "@/components/calendar/calendar-utils";
import { categoryTone, toneVividColor } from "@/components/common/tone";
import type { CalendarEvent, ProjectTask, RichTextSpan, TaskStatus } from "@/lib/types";
import { CheckIcon, LockIcon, PlayTriIcon, PlusIcon, XIcon } from "@/components/icons";

type MiniDoc = Window & { document: Document };
type DocumentPiP = { requestWindow: (options?: { width?: number; height?: number }) => Promise<Window> };

function pipApi(): DocumentPiP | null {
  if (typeof window === "undefined") return null;
  const api = (window as unknown as { documentPictureInPicture?: DocumentPiP }).documentPictureInPicture;
  return api && typeof api.requestWindow === "function" ? api : null;
}

/** A112: 3단계 체크박스 순환 — 시작 전 → 진행 중 → 완료(오늘 완료일) → 시작 전 */
function nextThreeStage(status: TaskStatus): TaskStatus {
  if (status === "미완료" || status === "대기 중") return "진행 중";
  if (status === "진행 중") return "완료";
  return "미완료";
}

/** A112/A129: 인라인 메모 서식 단축키 (Ctrl+B / Ctrl+I / Ctrl+U / Ctrl+Shift+X·S / Ctrl+E) */
function wrapSelection(
  el: HTMLTextAreaElement,
  marker: string,
  onChange: (next: string) => void,
) {
  const start = el.selectionStart ?? 0;
  const end = el.selectionEnd ?? 0;
  const val = el.value;
  const selected = val.slice(start, end);
  const next = `${val.slice(0, start)}${marker}${selected}${marker}${val.slice(end)}`;
  onChange(next);
  requestAnimationFrame(() => {
    el.focus();
    el.setSelectionRange(start + marker.length, end + marker.length);
  });
}

function handleMemoFormatKeyDown(
  e: React.KeyboardEvent<HTMLTextAreaElement>,
  onChange: (next: string) => void,
) {
  if (!(e.ctrlKey || e.metaKey)) return;
  const k = e.key.toLowerCase();
  const c = e.code;
  if (!e.shiftKey && (k === "b" || c === "KeyB")) {
    e.preventDefault();
    wrapSelection(e.currentTarget, "**", onChange);
  } else if (!e.shiftKey && (k === "i" || c === "KeyI")) {
    e.preventDefault();
    wrapSelection(e.currentTarget, "*", onChange);
  } else if (!e.shiftKey && (k === "u" || c === "KeyU")) {
    e.preventDefault();
    wrapSelection(e.currentTarget, "__", onChange);
  } else if (e.shiftKey && (k === "s" || c === "KeyS" || k === "x" || c === "KeyX")) {
    e.preventDefault();
    wrapSelection(e.currentTarget, "~~", onChange);
  } else if (!e.shiftKey && (k === "e" || c === "KeyE")) {
    e.preventDefault();
    wrapSelection(e.currentTarget, "`", onChange);
  }
}

function autoResizeTextarea(el: HTMLTextAreaElement | null, minHeight = 0) {
  if (!el) return;
  el.style.height = "auto";
  el.style.height = `${Math.max(minHeight, el.scrollHeight)}px`;
}

export function MiniWindowButton() {
  const [pipWindow, setPipWindow] = useState<MiniDoc | null>(null);
  const busyRef = useRef(false);

  const openPiP = useCallback(async () => {
    const api = pipApi();
    if (!api || busyRef.current) return;
    busyRef.current = true;
    try {
      const win = (await api.requestWindow({ width: 350, height: 640 })) as MiniDoc;
      const head = win.document.head;
      for (const node of Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))) {
        head.appendChild(node.cloneNode(true));
      }
      const source = document.documentElement;
      for (const attr of Array.from(source.attributes)) {
        if (attr.name.startsWith("data-") || attr.name === "style") {
          win.document.documentElement.setAttribute(attr.name, attr.value);
        }
      }
      win.document.body.className = "m-0 bg-paper-50 text-ink-900";
      win.document.title = "미니 다이어리";
      win.addEventListener("pagehide", () => setPipWindow(null), { once: true });
      setPipWindow(win);
    } catch {
      /* ignore */
    } finally {
      busyRef.current = false;
    }
  }, []);

  const openPopup = useCallback(() => {
    const win = window.open(
      "/mini",
      "my-diary-mini",
      "popup=yes,width=360,height=720,left=0,top=40,resizable=yes,scrollbars=yes",
    );
    if (win) win.focus();
    else if (pipApi()) void openPiP();
  }, [openPiP]);

  return (
    <>
      <button
        type="button"
        data-mini-window-open="true"
        onClick={() => (pipWindow ? (pipWindow.close(), setPipWindow(null)) : openPopup())}
        className="inline-flex h-7 items-center justify-center rounded-full border border-paper-400 bg-white px-2 text-ink-700 transition hover:border-ink-400 hover:bg-paper-100 hover:text-ink-900"
        aria-label="미니 창 열기"
        title="미니 창 열기 (독립 팝업 · 다른 창과 전환 가능)"
      >
        <span className="text-[11px] font-semibold leading-none">미니</span>
      </button>
      {pipWindow
        ? createPortal(
            <MiniContent
              isPiP
              onClose={() => {
                pipWindow.close();
                setPipWindow(null);
              }}
            />,
            pipWindow.document.body,
          )
        : null}
    </>
  );
}

export function MiniContent({
  standalone = false,
  isPiP = false,
  onClose,
}: {
  standalone?: boolean;
  isPiP?: boolean;
  onClose?: () => void;
}) {
  const { data, update, create, remove, setRoutineCount } = useData();
  const { settings, set: setSetting } = useSettings();
  const { pastelOf } = useProjectColors();
  const categoryColors = useCategoryColors();
  const today = todayISO();
  const weekStart = startOfWeekISO(today, settings.weekStartsOn);
  const weekEnd = addDaysISO(weekStart, 6);
  const weekKey = weekKeyOf(today, settings.weekStartsOn);
  const weekNum = isoWeekNumber(weekStart);
  const privacyOn = settings.nowOnly;

  const [tab, setTab] = useState<"today" | "memo">("today");
  const [showAllEvents, setShowAllEvents] = useState(false);
  const [showUrgentDday, setShowUrgentDday] = useState(true);
  const [showRoutines, setShowRoutines] = useState(false); // 기본 접힘
  const [openMemoIds, setOpenMemoIds] = useState<Record<string, boolean>>({});
  const [editingMemoIds, setEditingMemoIds] = useState<Record<string, boolean>>({});
  const [memoDrafts, setMemoDrafts] = useState<Record<string, string>>({});
  const [memoHeights, setMemoHeights] = useState<Record<string, number>>({});
  const [quickOpen, setQuickOpen] = useState(false);
  const [quickSeq, setQuickSeq] = useState(0);
  const [miniZoom, setMiniZoom] = useState(1);

  useEffect(() => {
    try {
      const saved = Number(window.localStorage.getItem("diary.mini.zoom"));
      if (Number.isFinite(saved) && saved >= 0.8 && saved <= 1.6) {
        setMiniZoom(Math.round(saved * 10) / 10);
      }
    } catch {
      // localStorage 미지원 환경 무시
    }
  }, []);

  const changeMiniZoom = (delta: number) => {
    setMiniZoom((cur) => {
      const next = Math.min(1.5, Math.max(0.9, Math.round((cur + delta) * 10) / 10));
      try {
        window.localStorage.setItem("diary.mini.zoom", String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };
  const [weeklyDraft, setWeeklyDraft] = useState("");
  const [detailTarget, setDetailTarget] = useState<{ type: "task" | "event"; id: string } | null>(null);
  const [ctxMenu, setCtxMenu] = useState<CalendarCtxState | null>(null);
  const [detailTitle, setDetailTitle] = useState("");
  const [detailDate, setDetailDate] = useState("");
  const [detailStartTime, setDetailStartTime] = useState("");
  const [detailDue, setDetailDue] = useState("");
  const [detailMemo, setDetailMemo] = useState("");
  const [canPiP, setCanPiP] = useState(false);
  const [pipPortalWin, setPipPortalWin] = useState<MiniDoc | null>(null);

  useEffect(() => {
    setCanPiP(Boolean(pipApi()) && standalone && !isPiP);
  }, [standalone, isPiP]);

  const hiddenProjectIds = useMemo(
    () => new Set(data.projects.filter((p) => p.kind === "프로젝트" && p.hidden).map((p) => p.id)),
    [data.projects],
  );
  const projectMap = useMemo(
    () => new Map(data.projects.filter((p) => p.kind === "프로젝트").map((p) => [p.id, p])),
    [data.projects],
  );

  const visibleEvents = useMemo(
    () =>
      data.calendar.filter(
        (e) =>
          e.kind === "일정" &&
          !e.trash &&
          !e.canceled &&
          !(privacyOn && e.projectIds.some((id) => hiddenProjectIds.has(id))),
      ),
    [data.calendar, privacyOn, hiddenProjectIds],
  );
  const todayEvents = useMemo(
    () =>
      visibleEvents
        .filter((e) => {
          const end = (e.endDate || e.date || "").slice(0, 10);
          return e.date <= today && end >= today;
        })
        .sort((a, b) => (a.allDay ? -1 : b.allDay ? 1 : (a.startTime ?? "99:99").localeCompare(b.startTime ?? "99:99"))),
    [visibleEvents, today],
  );

  const todayTasks = useMemo(
    () =>
      data.projects
        .filter((t) => {
          if (t.kind !== "할 일" || t.trash || t.status === "취소") return false;
          if (privacyOn && t.projectIds.some((id) => hiddenProjectIds.has(id))) return false;
          const isDateToday = t.date === today;
          const isDueToday = t.due === today;
          const inSpan = Boolean(t.date && t.due && t.date <= today && t.due >= today);
          return isDateToday || isDueToday || inSpan;
        })
        .sort((a, b) => {
          const aDone = Number(a.status === "완료");
          const bDone = Number(b.status === "완료");
          if (aDone !== bDone) return aDone - bDone;
          const aDue = Number(a.due === today);
          const bDue = Number(b.due === today);
          if (aDue !== bDue) return bDue - aDue;
          return (a.startTime ?? "99:99").localeCompare(b.startTime ?? "99:99") || a.title.localeCompare(b.title, "ko");
        }),
    [data.projects, today, privacyOn, hiddenProjectIds],
  );

  const openTasks = todayTasks.filter((t) => t.status !== "완료");

  /** D-0 ~ D-3 임박 1줄 (dday:1 켜진 항목만) */
  const urgentDday = useMemo(() => {
    const hits: { title: string; daysLeft: number }[] = [];
    for (const t of data.projects) {
      if (t.trash || t.history || t.status === "완료" || t.status === "취소") continue;
      if (privacyOn && t.projectIds.some((id) => hiddenProjectIds.has(id))) continue;
      const target = taskDdayTarget(t);
      if (!target) continue;
      const d = diffDays(target, today);
      if (d >= 0 && d <= 3) hits.push({ title: t.title, daysLeft: d });
    }
    for (const e of visibleEvents) {
      if (e.done) continue;
      const target = eventDdayTarget(e);
      if (!target) continue;
      const d = diffDays(target, today);
      if (d >= 0 && d <= 3) hits.push({ title: e.title, daysLeft: d });
    }
    return hits.sort((a, b) => a.daysLeft - b.daysLeft)[0] ?? null;
  }, [data.projects, visibleEvents, today, privacyOn, hiddenProjectIds]);

  const nextEvent = useMemo<{ event: CalendarEvent; label: string } | null>(() => {
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const later = todayEvents
      .filter((e) => !e.done)
      .find((e) => {
        if (!e.startTime) return true;
        const [h, m] = e.startTime.split(":").map(Number);
        return (h ?? 0) * 60 + (m ?? 0) >= nowMin;
      });
    if (later) {
      if (!later.startTime) return { event: later, label: "오늘 종일" };
      const [h, m] = later.startTime.split(":").map(Number);
      const mins = (h ?? 0) * 60 + (m ?? 0) - nowMin;
      const hrs = Math.floor(mins / 60);
      const rem = mins % 60;
      const label = mins <= 0 ? "곧 시작" : hrs > 0 ? `${hrs}시간 ${rem}분 뒤` : `${rem}분 뒤`;
      return { event: later, label };
    }
    return null;
  }, [todayEvents]);

  const activeRoutines = useMemo(
    () =>
      data.routines.filter(
        (r) => r.kind === "루틴" && !r.trash && !r.history && !(privacyOn && r.hidden),
      ),
    [data.routines, privacyOn],
  );

  /** Notion 주간 메모 실시간 연동 */
  const weeklyMemoEvent = useMemo(
    () =>
      data.calendar.find(
        (e) =>
          e.kind === "주간 메모" &&
          !e.trash &&
          (e.weekKey === weekKey || (e.date >= weekStart && e.date <= weekEnd)),
      ) ?? null,
    [data.calendar, weekKey, weekStart, weekEnd],
  );
  const weeklyMemoLines = useMemo(
    () =>
      (weeklyMemoEvent?.memo || "")
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean),
    [weeklyMemoEvent],
  );

  const commitWeeklyLines = async (nextLines: string[]) => {
    const joined = nextLines.join("\n");
    if (weeklyMemoEvent) {
      void update("calendar", weeklyMemoEvent.id, { memo: joined });
      return;
    }
    if (!joined.trim()) return;
    await create("calendar", {
      title: memoTitle(today, "주간 메모"),
      kind: "주간 메모",
      category: "개인",
      date: weekStart,
      weekKey,
      baseDate: weekStart,
      memo: joined,
    });
  };

  const toggleTask = (task: ProjectTask) => {
    const next = nextThreeStage(task.status);
    void update("projects", task.id, {
      status: next,
      doneAt: next === "완료" ? doneDateFor(task) : null,
    });
  };

  /** A124: 편집 초안은 평문(`memo`)이 아니라 서식·링크가 든 마크다운(`editableMemo`)에서 시작합니다.
      예전에는 평문으로 시작해 저장할 때 `memoRich`를 덮어써 기존 링크가 통째로 사라졌습니다. */
  const toggleMemo = (key: string, item: { memo: string; memoRich?: RichTextSpan[] }) => {
    setOpenMemoIds((cur) => {
      const opening = !cur[key];
      if (opening) setMemoDrafts((d) => ({ ...d, [key]: stripDdayFlag(editableMemo(item)) }));
      return { ...cur, [key]: opening };
    });
  };

  const saveInlineMemo = (type: "task" | "event", item: ProjectTask | CalendarEvent, key: string) => {
    const draft = memoDrafts[key] ?? stripDdayFlag(editableMemo(item));
    const keepDday = hasDdayFlag(item.memo);
    /* A124: 숨김 dday 표시를 보존한 문자열로 스팬·평문을 함께 만듭니다 — 링크와 표시가 둘 다 남습니다. */
    const memoWithFlag = withDdayFlag(draft, keepDday);
    const spans = spansFromMarkdown(memoWithFlag);
    const plain = plainOfSpans(spans);
    const sameSpans = JSON.stringify(normalizeSpans(item.memoRich ?? [])) === JSON.stringify(normalizeSpans(spans));
    if (plain !== (item.memo ?? "") || !sameSpans) {
      void update(type === "task" ? "projects" : "calendar", item.id, {
        memo: plain,
        memoRich: spans,
      });
    }
    setEditingMemoIds((cur) => ({ ...cur, [key]: false }));
  };

  const openInlineDetail = (type: "task" | "event", id: string) => {
    const found =
      type === "task"
        ? data.projects.find((t) => t.id === id)
        : data.calendar.find((e) => e.id === id);
    if (!found) return;
    setDetailTarget({ type, id });
    setDetailTitle(found.title);
    setDetailDate(found.date ?? "");
    setDetailStartTime(found.startTime ?? "");
    setDetailDue(type === "task" ? (found as ProjectTask).due ?? "" : (found as CalendarEvent).endDate ?? "");
    setDetailMemo(stripDdayFlag(editableMemo(found)));
  };

  const saveInlineDetail = () => {
    if (!detailTarget) return;
    const found =
      detailTarget.type === "task"
        ? data.projects.find((t) => t.id === detailTarget.id)
        : data.calendar.find((e) => e.id === detailTarget.id);
    if (!found) {
      setDetailTarget(null);
      return;
    }
    const memoWithFlag = withDdayFlag(detailMemo, hasDdayFlag(found.memo));
    const spans = spansFromMarkdown(memoWithFlag);
    const plain = plainOfSpans(spans);
    if (detailTarget.type === "task") {
      void update("projects", detailTarget.id, {
        title: detailTitle.trim() || found.title,
        date: detailDate || null,
        startTime: detailStartTime || null,
        due: detailDue || null,
        memo: plain,
        memoRich: spans,
      });
    } else {
      void update("calendar", detailTarget.id, {
        title: detailTitle.trim() || found.title,
        date: detailDate || found.date,
        startTime: detailStartTime || null,
        allDay: !detailStartTime,
        endDate: detailDue || detailDate || found.date,
        memo: plain,
        memoRich: spans,
      });
    }
    setDetailTarget(null);
  };

  const handleGoMain = () => {
    if (onClose) {
      onClose();
      return;
    }
    if (typeof window !== "undefined") {
      if (window.opener && !window.opener.closed) {
        window.opener.focus();
        window.close();
        return;
      }
      window.location.href = "/";
    }
  };

  const openPiPFromStandalone = async () => {
    const api = pipApi();
    if (!api) return;
    try {
      const win = (await api.requestWindow({ width: 350, height: 640 })) as MiniDoc;
      for (const node of Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))) {
        win.document.head.appendChild(node.cloneNode(true));
      }
      const source = document.documentElement;
      for (const attr of Array.from(source.attributes)) {
        if (attr.name.startsWith("data-") || attr.name === "style") {
          win.document.documentElement.setAttribute(attr.name, attr.value);
        }
      }
      win.document.body.className = "m-0 bg-paper-50 text-ink-900";
      win.document.title = "미니 다이어리";
      win.addEventListener("pagehide", () => setPipPortalWin(null), { once: true });
      setPipPortalWin(win);
    } catch {
      /* ignore */
    }
  };

  const renderEventRow = (ev: CalendarEvent) => {
    const key = `e:${ev.id}`;
    const tone = categoryColors.toneOf(ev.category, categoryTone(ev.category));
    const vivid = toneVividColor(tone);
    const openMemo = Boolean(openMemoIds[key]);
    const isEditingMemo = Boolean(editingMemoIds[key]);
    return (
      <li key={ev.id} className="rounded-lg border border-paper-200/80 bg-white px-2 py-1.5">
        <div
          onClick={() => toggleMemo(key, ev)}
          onContextMenu={(e) => {
            e.preventDefault();
            e.stopPropagation();
            setCtxMenu({ kind: "event", item: ev, x: e.clientX, y: e.clientY });
          }}
          className="flex cursor-pointer items-center gap-1.5"
        >
          <span className="h-3.5 w-[3px] flex-none rounded-full" style={{ backgroundColor: vivid || "rgb(var(--c-ink-500))" }} />
          {ev.startTime ? (
            <span className="flex-none text-[11px] font-bold tabular-nums" style={vivid ? { color: vivid } : undefined}>
              {formatClock(ev.startTime)}
            </span>
          ) : null}
          <span className={cn("min-w-0 flex-1 truncate text-[13px] text-ink-900", ev.done && "text-ink-400 line-through")}>
            {ev.title}
          </span>
          <span
            className="flex-none rounded px-1 py-[0.5px] text-[10px] font-medium"
            style={{ backgroundColor: `color-mix(in srgb, ${vivid || "rgb(var(--c-ink-400))"} 16%, transparent)`, color: vivid || "rgb(var(--c-ink-600))" }}
          >
            {ev.category}
          </span>
        </div>
        {openMemo ? (
          isEditingMemo ? (
            <textarea
              autoFocus
              ref={(el) => autoResizeTextarea(el, memoHeights[key] ?? 0)}
              value={memoDrafts[key] ?? stripDdayFlag(editableMemo(ev))}
              onChange={(e) => {
                setMemoDrafts((d) => ({ ...d, [key]: e.target.value }));
                autoResizeTextarea(e.currentTarget, memoHeights[key] ?? 0);
              }}
              onBlur={() => saveInlineMemo("event", ev, key)}
              onKeyDown={(e) =>
                handleMemoFormatKeyDown(e, (v) => setMemoDrafts((d) => ({ ...d, [key]: v })))
              }
              style={{ minHeight: memoHeights[key] ? `${memoHeights[key]}px` : undefined }}
              placeholder="메모 (Ctrl+B 굵게 · Ctrl+I 기울임 · Ctrl+U 밑줄 · Ctrl+Shift+X 취소선 · Ctrl+E 코드)"
              className="mt-1.5 w-full resize-none overflow-hidden rounded-md border border-paper-300 bg-paper-50 px-2 py-1.5 text-[12px] leading-relaxed text-ink-800 outline-none focus:border-ink-500 focus:bg-white"
            />
          ) : (
            <div
              onClick={(e) => {
                const h = e.currentTarget.offsetHeight;
                setMemoHeights((cur) => ({ ...cur, [key]: h }));
                setEditingMemoIds((cur) => ({ ...cur, [key]: true }));
              }}
              className="mt-1.5 cursor-text rounded-md border border-paper-200 bg-paper-50/70 px-2 py-1.5 text-[12px] leading-relaxed text-ink-800"
            >
              {stripDdayFlag(ev.memo) ? (
                <RichText spans={ev.memoRich} value={stripDdayFlag(ev.memo)} />
              ) : (
                <span className="text-ink-400">눌러서 메모 작성</span>
              )}
            </div>
          )
        ) : null}
      </li>
    );
  };

  /* A117(T9): `/mini` 날짜·주차를 한글로 — `12월 25일 금요일`, `2026년 51주차` */
  const koDate = `${formatMonthDay(today)} ${weekdayKo(today)}요일`;

  return (
    <div
      className="relative flex h-dvh flex-col bg-paper-50 px-3 pb-[calc(1rem+env(safe-area-inset-bottom))] pt-2.5 text-ink-900"
      data-mini-window="true"
      style={{ zoom: miniZoom } as React.CSSProperties}
    >
      {/* 상단 바 */}
      <div className="flex items-center gap-1.5">
        <div className="flex items-center gap-0.5 rounded-full bg-paper-200 p-0.5">
          {(
            [
              { key: "today", label: "오늘" },
              { key: "memo", label: "메모" },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={cn(
                "rounded-full px-2.5 py-0.5 text-[12px] font-medium transition",
                tab === item.key ? "bg-white text-ink-900 shadow-sm" : "text-ink-500 hover:text-ink-800",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-1">
          <div
            className="inline-flex items-center rounded-full border border-paper-300 bg-white text-[10.5px] font-medium text-ink-700"
            aria-label="미니 탭 전용 배율"
            title="미니 탭 전용 배율 (기본 탭 크기는 변하지 않음)"
          >
            <button
              type="button"
              onClick={() => changeMiniZoom(-0.1)}
              aria-label="미니 탭 축소"
              className="px-1.5 py-0.5 hover:text-ink-900"
            >
              −
            </button>
            <button
              type="button"
              onClick={() => {
                setMiniZoom(1);
                try {
                  window.localStorage.setItem("diary.mini.zoom", "1");
                } catch {
                  // ignore
                }
              }}
              className="px-0.5 tabular-nums hover:text-ink-900"
              title="100%로 초기화"
            >
              {Math.round(miniZoom * 100)}%
            </button>
            <button
              type="button"
              onClick={() => changeMiniZoom(0.1)}
              aria-label="미니 탭 확대"
              className="px-1.5 py-0.5 hover:text-ink-900"
            >
              +
            </button>
          </div>
          <button
            type="button"
            data-mini-lock="true"
            onClick={() => setSetting("nowOnly", !privacyOn)}
            aria-pressed={privacyOn}
            aria-label={privacyOn ? "숨긴 항목 가리기 켜짐 — 눌러서 해제" : "숨긴 항목 가리기"}
            title={privacyOn ? "숨긴 항목 가리기 켜짐 (눌러서 해제)" : "숨긴 항목 가리기 — 숨김 표시한 항목을 가립니다"}
            className={cn(
              "inline-flex h-6 w-6 items-center justify-center rounded-full border transition",
              privacyOn ? "border-ink-900 bg-ink-900 text-white" : "border-paper-300 bg-white text-ink-500 hover:border-ink-500",
            )}
          >
            <LockIcon size={12} />
          </button>
          {canPiP ? (
            <button
              type="button"
              onClick={() => void openPiPFromStandalone()}
              className="rounded-full border border-paper-300 bg-white px-2 py-0.5 text-[10.5px] font-medium text-ink-600 hover:border-ink-500"
              title="항상 위(PiP) 모드로 전환"
            >
              항상 위
            </button>
          ) : null}
          <button
            type="button"
            onClick={handleGoMain}
            className="rounded-full px-2 py-0.5 text-[11px] text-ink-500 hover:bg-paper-200 hover:text-ink-900"
          >
            큰 화면으로
          </button>
        </div>
      </div>

      {tab === "today" ? (
        <div className="mt-2.5 flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto pb-14">
          <div>
            <p className="text-[11px] font-medium tracking-wide text-ink-400">{koDate}</p>
            <p className="text-[17px] font-bold text-ink-900">오늘 할 일 {openTasks.length}개 남았어요</p>
          </div>

          {urgentDday ? (
            <div className="rounded-lg border border-rose-200 bg-rose-50/70 px-2.5 py-1 text-[11.5px] text-rose-700">
              <button
                type="button"
                onClick={() => setShowUrgentDday((v) => !v)}
                className="flex w-full items-center gap-1.5 text-left"
              >
                <span className="font-bold">{ddayLabel(urgentDday.daysLeft, "task")}</span>
                <span className="min-w-0 flex-1 truncate">{showUrgentDday ? urgentDday.title : "임박 D-day"}</span>
                <span className="flex-none text-[10px] opacity-70">{showUrgentDday ? "접기" : "펼치기"}</span>
              </button>
            </div>
          ) : null}

          {nextEvent ? (() => {
            const tone = categoryColors.toneOf(nextEvent.event.category, categoryTone(nextEvent.event.category));
            const vivid = toneVividColor(tone);
            return (
              <div
                onClick={() => toggleMemo(`e:${nextEvent.event.id}`, nextEvent.event)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setCtxMenu({ kind: "event", item: nextEvent.event, x: e.clientX, y: e.clientY });
                }}
                className="cursor-pointer rounded-xl border border-paper-300 bg-white px-3 py-2.5"
                style={{ borderLeftWidth: 4, borderLeftColor: vivid || "rgb(var(--c-ink-500))" }}
              >
                <div className="flex items-center gap-1.5">
                  <span className="min-w-0 flex-1 truncate text-[14px] font-semibold text-ink-900">
                    {nextEvent.event.startTime ? `${formatClock(nextEvent.event.startTime)} ` : ""}
                    {nextEvent.event.title}
                  </span>
                  <span className="flex-none rounded px-1.5 py-[1px] text-[10px] font-medium" style={{ backgroundColor: `color-mix(in srgb, ${vivid || "rgb(var(--c-ink-400))"} 16%, transparent)`, color: vivid || "rgb(var(--c-ink-600))" }}>
                    {nextEvent.event.category}
                  </span>
                </div>
                <p className="mt-0.5 text-[11.5px] text-ink-400">다음 일정 · {nextEvent.label}</p>
              </div>
            );
          })() : null}

          {(() => {
            const restEvents = nextEvent
              ? todayEvents.filter((e) => e.id !== nextEvent.event.id)
              : todayEvents;
            if (restEvents.length === 0) return null;
            return (
              <section>
                <button
                  type="button"
                  onClick={() => setShowAllEvents((v) => !v)}
                  className="flex w-full items-center justify-between text-[11.5px] font-semibold text-ink-500 hover:text-ink-800"
                >
                  <span>오늘 일정 {restEvents.length}개 더</span>
                  <span>{showAllEvents ? "접기 ▴" : "펼치기 ▾"}</span>
                </button>
                {showAllEvents ? (
                  <ul className="mt-1.5 space-y-1">{restEvents.map(renderEventRow)}</ul>
                ) : null}
              </section>
            );
          })()}

          {/* 오늘 할 일 */}
          <section>
            <div className="mb-1.5 flex items-center justify-between text-[11.5px] text-ink-400">
              <span className="font-semibold">오늘 할 일</span>
              <span className="tabular-nums">
                {todayTasks.filter((t) => t.status === "완료").length} / {todayTasks.length}
              </span>
            </div>
            <ul className="divide-y divide-paper-200/80">
              {todayTasks.map((task) => {
                const key = `t:${task.id}`;
                const done = task.status === "완료";
                const inProg = task.status === "진행 중";
                const owner = task.projectIds[0] ? projectMap.get(task.projectIds[0]!) : undefined;
                const projLine = owner ? pastelOf(owner.id).line : "";
                const openMemo = Boolean(openMemoIds[key]);
                return (
                  <li key={task.id} className="py-1.5">
                    <div
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setCtxMenu({ kind: "task", item: task, x: e.clientX, y: e.clientY });
                      }}
                      className="flex items-center gap-1.5"
                    >
                      <button
                        type="button"
                        onClick={() => toggleTask(task)}
                        aria-label={done ? "시작 전으로" : inProg ? "완료" : "진행 중"}
                        className={cn(
                          "flex h-[16px] w-[16px] flex-none items-center justify-center rounded-[4px] border transition",
                          done
                            ? "border-transparent text-white"
                            : inProg
                              ? "border-sky-500 bg-sky-50 text-sky-600"
                              : "bg-white hover:opacity-80",
                        )}
                        style={
                          !inProg
                            ? done
                              ? { backgroundColor: projLine || "rgb(var(--c-ink-900))", borderColor: projLine || "rgb(var(--c-ink-900))" }
                              : { borderColor: projLine || "rgb(var(--c-ink-300))" }
                            : undefined
                        }
                      >
                        {done ? <CheckIcon size={9} /> : inProg ? <PlayTriIcon size={8} /> : null}
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleMemo(key, task)}
                        title="왼클릭: 메모 토글 / 우클릭: 세부 내역"
                        className={cn(
                          "min-w-0 flex-1 truncate text-left text-[13.5px]",
                          done ? "text-ink-400 line-through" : "text-ink-900",
                        )}
                      >
                        {task.title}
                      </button>
                      {task.due === today && !done ? (
                        /* A134: 당일 배지는 캘린더와 같은 `D-day` · 공통 색 톤. */
                        <span
                          data-dday-text={ddayLabel(0, "task")}
                          data-dday-tone={ddayTone(0)}
                          className={cn(
                            "flex-none rounded px-1.5 py-[1px] text-[10px] font-semibold",
                            DDAY_BADGE_CLASS[ddayTone(0)],
                          )}
                        >
                          {ddayLabel(0, "task")}
                        </span>
                      ) : null}
                      {owner ? (
                        <span className="flex max-w-[4.8rem] flex-none items-center gap-0.5 truncate text-[10.5px] text-ink-500">
                          <span className="h-1.5 w-1.5 flex-none rounded-full" style={{ backgroundColor: projLine }} />
                          <span className="truncate">{owner.title}</span>
                        </span>
                      ) : null}
                    </div>
                    {openMemo ? (
                      editingMemoIds[key] ? (
                        <textarea
                          autoFocus
                          ref={(el) => autoResizeTextarea(el, memoHeights[key] ?? 0)}
                          value={memoDrafts[key] ?? stripDdayFlag(editableMemo(task))}
                          onChange={(e) => {
                            setMemoDrafts((d) => ({ ...d, [key]: e.target.value }));
                            autoResizeTextarea(e.currentTarget, memoHeights[key] ?? 0);
                          }}
                          onBlur={() => saveInlineMemo("task", task, key)}
                          onKeyDown={(e) =>
                            handleMemoFormatKeyDown(e, (v) => setMemoDrafts((d) => ({ ...d, [key]: v })))
                          }
                          style={{ minHeight: memoHeights[key] ? `${memoHeights[key]}px` : undefined }}
                          placeholder="메모 (Ctrl+B 굵게 · Ctrl+I 기울임 · Ctrl+U 밑줄 · Ctrl+Shift+X 취소선 · Ctrl+E 코드)"
                          className="mt-1.5 w-full resize-none overflow-hidden rounded-md border border-paper-300 bg-white px-2 py-1.5 text-[12px] leading-relaxed text-ink-800 outline-none focus:border-ink-500"
                        />
                      ) : (
                        <div
                          onClick={(e) => {
                            const h = e.currentTarget.offsetHeight;
                            setMemoHeights((cur) => ({ ...cur, [key]: h }));
                            setEditingMemoIds((cur) => ({ ...cur, [key]: true }));
                          }}
                          className="mt-1.5 cursor-text rounded-md border border-paper-200 bg-paper-50/70 px-2 py-1.5 text-[12px] leading-relaxed text-ink-800"
                        >
                          {stripDdayFlag(task.memo) ? (
                            <RichText spans={task.memoRich} value={stripDdayFlag(task.memo)} />
                          ) : (
                            <span className="text-ink-400">눌러서 메모 작성</span>
                          )}
                        </div>
                      )
                    ) : null}
                  </li>
                );
              })}
              {todayTasks.length === 0 ? (
                <li className="py-3 text-[12.5px] text-ink-400">오늘 할 일이 없습니다.</li>
              ) : null}
            </ul>
          </section>

          {/* 오늘 루틴 (기본 접힘) */}
          {activeRoutines.length > 0 ? (
            <section className="border-t border-paper-200 pt-2">
              <button
                type="button"
                onClick={() => setShowRoutines((v) => !v)}
                className="flex w-full items-center justify-between text-[11.5px] font-semibold text-ink-500 hover:text-ink-800"
              >
                <span>오늘 루틴 {activeRoutines.length}개</span>
                <span>{showRoutines ? "접기 ▴" : "펼치기 ▾"}</span>
              </button>
              {showRoutines ? (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {activeRoutines.map((r) => {
                    const count = routineCountForDay(data.routines, r, today);
                    const target = r.targetCount ?? 1;
                    const done = count >= target;
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => void setRoutineCount(r, today, done ? 0 : count + 1)}
                        className={cn(
                          "rounded-full border px-2 py-0.5 text-[11.5px] font-medium transition",
                          done
                            ? "border-ink-900 bg-ink-900 text-white"
                            : "border-paper-300 bg-white text-ink-700 hover:border-ink-500",
                        )}
                      >
                        {r.title} {count}/{target}
                      </button>
                    );
                  })}
                </div>
              ) : null}
            </section>
          ) : null}
        </div>
      ) : (
        /* 메모 탭 — Notion 주간 메모 실시간 연동 */
        <div className="mt-2.5 flex min-h-0 flex-1 flex-col pb-14">
          <p className="text-[11px] font-medium tracking-wide text-ink-400">
            {weekStart.slice(0, 4)}년 {weekNum}주차
          </p>
          <p className="text-[17px] font-bold text-ink-900">
            {formatShort(weekStart)} – {formatShort(weekEnd)}
          </p>
          <ul className="mt-2 min-h-0 flex-1 divide-y divide-paper-200 overflow-y-auto">
            {weeklyMemoLines.map((line, i) => (
              <li key={`${line}-${i}`} className="flex items-start gap-1.5 py-2 text-[13px] text-ink-800">
                <span className="mt-[1px] text-ink-300">·</span>
                <span className="min-w-0 flex-1 break-words">{line}</span>
                <button
                  type="button"
                  onClick={() => {
                    void create("projects", {
                      title: line,
                      kind: "할 일",
                      category: "개인",
                      status: "미완료",
                      date: today,
                    });
                    void commitWeeklyLines(weeklyMemoLines.filter((_, idx) => idx !== i));
                  }}
                  className="flex-none rounded-full bg-paper-200 px-1.5 py-[1px] text-[10.5px] font-medium text-ink-600 hover:bg-ink-900 hover:text-white"
                >
                  할 일로
                </button>
                <button
                  type="button"
                  onClick={() => void commitWeeklyLines(weeklyMemoLines.filter((_, idx) => idx !== i))}
                  className="flex-none rounded px-1 text-[11px] text-ink-400 hover:bg-rose-50 hover:text-rose-600"
                  aria-label="삭제"
                >
                  ×
                </button>
              </li>
            ))}
            {weeklyMemoLines.length === 0 ? (
              <li className="py-4 text-[12.5px] text-ink-400">아직 주간 메모가 없습니다.</li>
            ) : null}
          </ul>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const clean = weeklyDraft.trim();
              if (!clean) return;
              setWeeklyDraft("");
              void commitWeeklyLines([...weeklyMemoLines, clean]);
            }}
            className="mt-2"
          >
            <input
              value={weeklyDraft}
              onChange={(e) => setWeeklyDraft(e.target.value)}
              placeholder="+ 메모 추가(Enter)"
              className="w-full rounded-xl border border-paper-300 bg-white px-3 py-2 text-[13px] outline-none focus:border-ink-600"
            />
          </form>
        </div>
      )}

      {/* A115: 우클릭 미니 창 내 직접 수정 모달 */}
      {detailTarget ? (
        <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/25 p-3">
          <div className="w-full max-w-[20rem] space-y-2 rounded-2xl border border-paper-300 bg-white p-3.5 shadow-lift">
            <div className="flex items-center justify-between">
              <p className="text-[13px] font-bold text-ink-900">
                {detailTarget.type === "task" ? "할 일 수정" : "일정 수정"}
              </p>
              <button type="button" onClick={() => setDetailTarget(null)} className="icon-btn h-6 w-6">
                <XIcon size={14} />
              </button>
            </div>
            <input
              value={detailTitle}
              onChange={(e) => setDetailTitle(e.target.value)}
              className="w-full rounded-lg border border-paper-300 px-2.5 py-1.5 text-[13px] font-semibold outline-none focus:border-ink-600"
            />
            <div className="flex items-center gap-1.5 text-[12px]">
              <input
                type="date"
                value={detailDate}
                onChange={(e) => setDetailDate(e.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-paper-300 px-1.5 py-1 text-[11.5px] tabular-nums"
              />
              <input
                type="time"
                value={detailStartTime}
                onChange={(e) => setDetailStartTime(e.target.value)}
                className="w-[5.8rem] flex-none rounded-lg border border-paper-300 px-1.5 py-1 text-[11.5px] tabular-nums"
              />
            </div>
            <div className="flex items-center gap-1.5 text-[12px]">
              <span className="flex-none whitespace-nowrap text-ink-500">
                {detailTarget.type === "task" ? "마감" : "종료"}
              </span>
              <input
                type="date"
                value={detailDue}
                onChange={(e) => setDetailDue(e.target.value)}
                className="min-w-0 flex-1 rounded-lg border border-paper-300 px-1.5 py-1 text-[11.5px] tabular-nums"
              />
            </div>
            <textarea
              ref={(el) => autoResizeTextarea(el, 72)}
              value={detailMemo}
              onChange={(e) => {
                setDetailMemo(e.target.value);
                autoResizeTextarea(e.currentTarget, 72);
              }}
              onKeyDown={(e) => handleMemoFormatKeyDown(e, setDetailMemo)}
              placeholder="메모 (Ctrl+B · I · U · Ctrl+Shift+X 취소선 · Ctrl+E 코드)"
              className="w-full resize-none overflow-hidden rounded-lg border border-paper-300 px-2.5 py-1.5 text-[12px] leading-relaxed outline-none focus:border-ink-600"
            />
            <div className="flex items-center justify-between pt-1">
              <button
                type="button"
                onClick={() => {
                  void remove(detailTarget.type === "task" ? "projects" : "calendar", detailTarget.id);
                  setDetailTarget(null);
                }}
                className="text-[12px] font-semibold text-rose-600 hover:underline"
              >
                삭제
              </button>
              <div className="flex items-center gap-1.5">
                <button type="button" onClick={() => setDetailTarget(null)} className="rounded-lg border border-paper-300 px-2.5 py-1 text-[12px]">
                  취소
                </button>
                <button type="button" onClick={saveInlineDetail} className="rounded-lg bg-ink-900 px-3 py-1 text-[12px] font-semibold text-white">
                  저장
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {pipPortalWin
        ? createPortal(
            <MiniContent
              isPiP
              onClose={() => {
                pipPortalWin.close();
                setPipPortalWin(null);
              }}
            />,
            pipPortalWin.document.body,
          )
        : null}

      {/* B안: + 버튼 클릭 시 본 앱과 동일한 QuickCreateModal 오픈 (반복·알림·분류·프로젝트·D-day·본문 전부) */}
      <CalendarItemContextMenu
        state={ctxMenu}
        onClose={() => setCtxMenu(null)}
        onOpenEvent={(id) => openInlineDetail("event", id)}
        onOpenTask={(id) => openInlineDetail("task", id)}
      />
      <QuickCreateModal
        open={quickOpen}
        initialTab="task"
        draft={{ date: today }}
        seq={quickSeq}
        onClose={() => setQuickOpen(false)}
      />

      {/* 하단 우측 + 플로팅 버튼 */}
      <button
        type="button"
        onClick={() => {
          setQuickSeq((n) => n + 1);
          setQuickOpen(true);
        }}
        aria-label="새 항목 추가"
        className="absolute bottom-[calc(0.9rem+env(safe-area-inset-bottom))] right-3 z-40 flex h-11 w-11 items-center justify-center rounded-full bg-ink-900 text-white shadow-lift transition hover:bg-ink-800"
      >
        <PlusIcon size={20} />
      </button>
    </div>
  );
}
