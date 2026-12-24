"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useData } from "@/state/store";
import { useSettings, type CalendarViewKey } from "@/state/settings";
import { useCategoryOptions } from "@/state/categories";
import { useTabReset, useUi } from "@/state/ui";
import {
  addDaysISO,
  diffDays,
  addMonthsISO,
  formatMonthDay,
  formatPeriod,
  formatShort,
  isoWeekNumber,
  memoTitle,
  startOfWeekISO,
  todayISO,
  doneDateFor,
  weekDays,
  weekKeyOf,
  weekdayKo,
  yearOptions,
} from "@/lib/date";
import { holidayName } from "@/lib/holidays";
import { cn, matchesMode, categoryNameOf } from "@/lib/utils";
import type { CalendarEvent, ModeFilter, ProjectTask, Routine, TaskCategory, TaskDraft } from "@/lib/types";
import { currentCalendarCategory, isLegacyCalendarCategory, nextTaskStatus } from "@/lib/types";
import { CalendarModeMenu } from "@/components/calendar/CalendarModeMenu";
import { PrivacyModeButton } from "@/components/common/PrivacyModeButton";
import { usePrivacy } from "@/state/privacy";
import { QuickAddPopover, type QuickAddKind } from "@/components/common/QuickAddPopover";
import { ChevronDownIcon, ChevronLeftIcon, ChevronRightIcon, CheckIcon, EyeIcon, PlusIcon } from "@/components/icons";
import { WeekBoard } from "@/components/calendar/WeekBoard";
import { useAutoHideScrollbar } from "@/lib/use-auto-hide-scroll";
import { WeekPanel } from "@/components/calendar/WeekPanel";
import { MonthSidePanel } from "@/components/calendar/MonthSidePanel";
import { MonthView, RoutineHeat } from "@/components/calendar/MonthView";
import { YearView } from "@/components/calendar/YearView";
import { DayView } from "@/components/calendar/DayView";
import { DayListPanel } from "@/components/calendar/DayListPanel";
import {
  applyGroupOrder,
  buildDayItems,
  dayItemGroup,
  dayItemKey,
  groupOf,
  shiftWithinGroup,
  useDayOrder,
  type DayOrderItem,
} from "@/lib/day-order";
import { HabitView } from "@/components/calendar/HabitView";
import { EventEditor, type EventDraft } from "@/components/editors/EventEditor";
import { EventDetail } from "@/components/detail/EventDetail";
import { ProjectDrawer, INDEX_DRAWER_ID } from "@/components/projects/ProjectDrawer";
import { pushToast } from "@/lib/toast-bus";
import { TaskDetail } from "@/components/detail/TaskDetail";
import { TaskEditor } from "@/components/editors/TaskEditor";
import { RoutineEditor } from "@/components/editors/RoutineEditor";
import { useConvert } from "@/state/convert";

/**
 * A12: the view switch reads 연간 → 월간 → 주간 → 3일 → 일간; 루틴 sits apart.
 * A44: 폰(390px)에서는 고정 줄에 다 들어가도록 한 글자 이름으로 줄입니다.
 */
const VIEWS: { value: CalendarViewKey; label: string; short: string }[] = [
  { value: "year", label: "연간", short: "연" },
  { value: "month", label: "월간", short: "월" },
  { value: "week", label: "주간", short: "주" },
  { value: "three", label: "3일", short: "3일" },
  { value: "day", label: "일간", short: "일" },
];

/** A44: 윗줄(접히는 줄)의 분류 필터는 어느 보기에서도 같은 목록을 씁니다. */
const VIEWS_WITH_CUSTOM: CalendarViewKey[] = ["week", "three"];
/** A44: `할 일` 토글 상태는 이 브라우저에 남깁니다 — 기본은 꺼짐(일정만). */
const TASKS_VISIBLE_KEY = "my-diary:calendar-tasks-visible:v2";

function eventMode(event: CalendarEvent): string {
  // A10: an old value is read as its current equivalent; A16: a user-made 분류 stays as it is.
  return isLegacyCalendarCategory(event.category) ? currentCalendarCategory(event.category) : event.category;
}

export function CalendarTab() {
  /** A20: 주간 보기 오른쪽 패널도 스크롤바가 움직일 때만 보입니다. */
  const weekPanelBar = useAutoHideScrollbar();
  const { data, update, remove, setRoutineCount, findItem, create } = useData();
  const { settings, addCategory, removeCategory, set: setSetting } = useSettings();
  // A16: the 분류 filter shares one list with the routine/task pickers.
  const categoryOptions = useCategoryOptions();
  const { focus, clearFocus, openBinderForDate, openItem, setSearchOpen, setBulkOpen, openTrash, views, setTab, setView: setTabView, openTaskDraft } = useUi();
  /** A104(RowDay P2-3): 프라이버시 모드 — 고른 분류만 보입니다. */
  const privacy = usePrivacy();
  /** A39: 주간·3일 게시판에서 일정 ↔ 할 일로 끌어 옮길 때의 변환(생성 후 원래 항목 정리). */
  const { eventToTask, taskToEvent } = useConvert();
  /** A49: 하루 안의 순서 저장소 — 바꾸면 모든 보기가 함께 다시 그려집니다. */
  const dayOrder = useDayOrder();

  const today = todayISO();
  // A15: the view lives in the shared UI state, so the browser's back button returns to it.
  const view = ((views.calendar || settings.calendarDefaultView) as CalendarViewKey) ?? "week";
  const setView = (next: CalendarViewKey, opts?: { replace?: boolean }) => setTabView("calendar", next, opts);
  const [cursor, setCursor] = useState(today);
  // A6: every device opens on 전체(all).
  const [mode, setMode] = useState<ModeFilter>("all");
  /** A6: 주간 맞춤 — projects and routines hidden one by one, kept on this device. */
  const [customHidden, setCustomHidden] = useState<{ projects: string[]; routines: string[] }>({ projects: [], routines: [] });
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("my-diary:custom-hide:v1");
      if (raw) {
        const parsed = JSON.parse(raw) as { projects?: string[]; routines?: string[] };
        setCustomHidden({ projects: parsed.projects ?? [], routines: parsed.routines ?? [] });
      }
    } catch {
      /* ignore */
    }
  }, []);
  const saveCustom = (next: { projects: string[]; routines: string[] }) => {
    setCustomHidden(next);
    try {
      window.localStorage.setItem("my-diary:custom-hide:v1", JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };
  const toggleCustom = (kind: "projects" | "routines", id: string) => {
    const list = customHidden[kind];
    saveCustom({ ...customHidden, [kind]: list.includes(id) ? list.filter((item) => item !== id) : [...list, id] });
  };
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const [eventEditor, setEventEditor] = useState<{ open: boolean; id?: string | null; draft?: EventDraft }>({ open: false });
  const [taskId, setTaskId] = useState<string | null>(null);
  const [routineId, setRoutineId] = useState<string | null>(null);
  /** A8: the week panel (꼭·목표·메모) folds open inside the week view below xl. */
  const [weekPanelOpen, setWeekPanelOpen] = useState(false);
  const [monthPanelOpen, setMonthPanelOpen] = useState(false);
  const [monthRoutineDrawerOpen, setMonthRoutineDrawerOpen] = useState(false);
  const [monthRoutineCollapsed, setMonthRoutineCollapsed] = useState(false);
  useEffect(() => {
    try {
      if (window.localStorage.getItem("my-diary:month-side-panel-open:v1") === "1") {
        setMonthPanelOpen(true);
      }
      if (window.localStorage.getItem("my-diary:month-routine-collapsed:v1") === "1") {
        setMonthRoutineCollapsed(true);
      }
    } catch {
      /* ignore */
    }
  }, []);
  const toggleMonthRoutineCollapsed = () => {
    setMonthRoutineCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("my-diary:month-routine-collapsed:v1", next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  };
  const toggleMonthPanel = () => {
    setMonthPanelOpen((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("my-diary:month-side-panel-open:v1", next ? "1" : "0");
      } catch {
        /* ignore */
      }
      return next;
    });
  };
  /** A41 → A92: PC 주간·3일의 오른쪽 패널은 기본 접힘(중요·메모 버튼으로 열기). */
  const [panelCollapsed, setPanelCollapsed] = useState(true);
  /** A92/A95: 간략 추가 팝오버 (할 일 · 일정 · 기록 · 루틴 · 반복 · 시작 시각 보존) */
  const [quickAdd, setQuickAdd] = useState<{ open: boolean; kind: QuickAddKind; date?: string | null; startTime?: string | null; projectId?: string; category?: TaskCategory }>({ open: false, kind: "event" });
  /** A44/A95: 캘린더에 할 일·프로젝트 행 표시 — 기본 ON(RowDay 통합 뷰). */
  const [showTasks, setShowTasks] = useState(true);
  /** A41: 주간 칸의 프로젝트·index 이름을 누르면 프로젝트 탭과 같은 서랍이 열립니다. */
  const [projectDrawerId, setProjectDrawerId] = useState<string | null>(null);
  const [drawerNewTask, setDrawerNewTask] = useState<TaskDraft | null>(null);
  useEffect(() => {
    try {
      setPanelCollapsed(window.localStorage.getItem("my-diary:week-panel-open:v2") !== "1");
      setShowTasks(window.localStorage.getItem(TASKS_VISIBLE_KEY) !== "0");
    } catch {
      /* private mode */
    }
  }, []);
  /** A44: `할 일` 토글 — 끄면 캘린더는 일정만 그리고, 켜면 할 일·프로젝트 영역까지 보여 줍니다. */
  const toggleTasks = () => {
    setShowTasks((current) => {
      const next = !current;
      try {
        window.localStorage.setItem(TASKS_VISIBLE_KEY, next ? "1" : "0");
      } catch {
        /* ignore */
      }
      pushToast(next ? "캘린더에 할 일도 함께 보입니다" : "캘린더에는 일정만 보입니다");
      return next;
    });
  };
  const togglePanel = () => {
    setPanelCollapsed((current) => {
      const next = !current;
      try {
        window.localStorage.setItem("my-diary:week-panel-open:v2", next ? "0" : "1");
      } catch {
        /* ignore */
      }
      pushToast(next ? "중요·메모 패널을 닫았습니다" : "중요·메모 패널을 열었습니다");
      return next;
    });
  };
  /**
   * A4 → A42: 상세·수정 창의 X는 그 창 한 겹만 닫습니다.
   * 밑에 서랍(프로젝트·index·하루 목록)이 열려 있었으면 그대로 돌아가고, 그 서랍의 X를
   * 눌러야 다음 겹이 닫힙니다. 연필로 바로 들어온 창은 밑에 아무것도 없으니 목록으로 돌아갑니다.
   * 그래서 모든 닫기는 각 창의 자기 상태만 되돌립니다.
   */
  const [dayListSignal, setDayListSignal] = useState(0);
  /**
   * A32: 주간 보기의 요일 머리글(예: `토 21`)이나 일정 칸을 누르면 열리는 그 날의 정리 목록.
   * 월간 보기의 하루 목록과 같은 화면(DayListPanel)을 씁니다.
   */
  const [daySummary, setDaySummary] = useState<{ day: string; startTime?: string | null } | null>(null);

  const firstViewPass = useRef(true);
  useEffect(() => {
    // Only a real settings change moves the view; a back-navigation keeps its own.
    if (firstViewPass.current) {
      firstViewPass.current = false;
      return;
    }
    setTabView("calendar", settings.calendarDefaultView, { replace: true });
  }, [settings.calendarDefaultView, setTabView]);

  useTabReset("calendar", () => {
    setView(settings.calendarDefaultView);
    setCursor(todayISO());
    setMode("all");
    setEventEditor({ open: false });
    setTaskId(null);
    setRoutineId(null);
    setWeekPanelOpen(false);
    setDaySummary(null);
    /* A104(B14): 월간 보기에 열려 있는 하루 목록도 탭 더블탭 리셋으로 닫히게 신호를 올립니다. */
    setDayListSignal((n) => n + 1);
    setProjectDrawerId(null);
  });

  useEffect(() => {
    if (!focus || focus.resource !== "calendar") return;
    const item = data.calendar.find((event) => event.id === focus.id);
    if (item) {
      setCursor(item.date || todayISO());
      setEventEditor({ open: true, id: item.id });
    }
    clearFocus();
  }, [focus, data.calendar, clearFocus]);

  const weekStart = startOfWeekISO(cursor, settings.weekStartsOn);
  const threeStart = cursor;
  const hiddenIncluded = mode === "all" || settings.calendarShowHidden;

  // A16: NOW 모드가 켜져 있으면 NOW 숨김 항목은 모든 보기에서 가립니다.
  const hiddenProjects = useMemo(
    () => data.projects.filter((project) => project.kind === "프로젝트" && project.hidden).map((project) => project.id),
    [data.projects],
  );
  const hideHidden = settings.nowOnly || mode === "custom";
  const events = useMemo(
    () =>
      data.calendar.filter(
        (event) =>
          (!hideHidden || (!event.hidden && !event.projectIds.some((id) => hiddenProjects.includes(id)))) &&
          (mode !== "custom" || !event.projectIds.some((id) => customHidden.projects.includes(id))) &&
          matchesMode(mode, event, eventMode(event)) &&
          privacy.allowed(eventMode(event)),
      ),
    [data.calendar, mode, hideHidden, hiddenProjects, customHidden.projects, privacy],
  );
  const tasks = useMemo(
    () =>
      data.projects.filter(
        (task) =>
          task.kind === "할 일" &&
          (!hideHidden || (!task.hidden && !task.projectIds.some((id) => hiddenProjects.includes(id)))) &&
          (mode !== "custom" || !task.projectIds.some((id) => customHidden.projects.includes(id))) &&
          matchesMode(mode, task, task.category) &&
          privacy.allowed(task.category),
      ),
    [data.projects, mode, hideHidden, hiddenProjects, customHidden.projects, privacy],
  );
  // A6: a project sent to History never appears in the week's project rows.
  // A39: 고른 분류가 프로젝트 행에도 걸립니다(업무·개인·공부·사용자 분류).
  const projects = useMemo(
    () =>
      data.projects.filter(
        (task) =>
          task.kind === "프로젝트" &&
          !task.trash &&
          !task.history &&
          (!hideHidden || !task.hidden) &&
          matchesMode(mode, task, task.category) &&
          privacy.allowed(task.category),
      ),
    [data.projects, mode, hideHidden, privacy],
  );
  // A6: routine rows follow the same mode filter as projects.
  const routines = useMemo(
    () =>
      data.routines.filter(
        (routine) => !routine.trash && (!settings.nowOnly || !routine.hidden) && matchesMode(mode, routine, routine.category) && privacy.allowed(routine.category),
      ),
    [data.routines, mode, settings.nowOnly, privacy],
  );
  /**
   * A18: 프로젝트처럼 루틴도 NOW 스위치를 켜면 캘린더 모든 보기에서 가립니다.
   * `날짜별 체크` 기록은 남겨 두어야 실행 횟수가 그대로 세어집니다.
   */
  const calendarRoutines = useMemo(
    () =>
      data.routines.filter(
        (routine) => (!settings.nowOnly || !routine.hidden) && matchesMode(mode, routine, routine.category) && privacy.allowed(routine.category),
      ),
    [data.routines, mode, settings.nowOnly, privacy],
  );

  const allWeekDays = weekDays(weekStart, settings.weekStartsOn);
  const weekVisibleDays = settings.showWeekends
    ? allWeekDays
    : allWeekDays.filter((day) => {
        const dow = new Date(`${day}T12:00:00`).getDay();
        return (dow !== 0 && dow !== 6) || day === today;
      });
  const threeDays = useMemo(
    () => [threeStart, addDaysISO(threeStart, 1), addDaysISO(threeStart, 2)],
    [threeStart],
  );

  const title = useMemo(() => {
    if (view === "year") return `${year}년`;
    if (view === "month") return `${Number(cursor.slice(5, 7))}월`;
    if (view === "habit") return "루틴";
    /* A63(B5): 달을 넘기는 주는 끝 월까지 적습니다 — `12/28 ~ 01/03`. */
    if (view === "week") return formatPeriod(weekStart, addDaysISO(weekStart, 6), null, null, { weekday: false });
    if (view === "three") return formatPeriod(threeStart, addDaysISO(threeStart, 2), null, null, { weekday: false });
    return `${formatMonthDay(cursor)} ${weekdayKo(cursor)}요일`;
  }, [view, year, cursor, weekStart, threeStart]);

  const meta = useMemo(() => {
    if (view === "year") return "연간 보기";
    if (view === "month" || view === "habit") return `${cursor.slice(0, 4)}`;
    if (view === "week") return `${isoWeekNumber(weekStart)}주차 · ${weekStart.slice(0, 4)}`;
    if (view === "three") return `${isoWeekNumber(threeStart)}주차 · ${threeStart.slice(0, 4)}`;
    return `${cursor.slice(0, 4)} · ${holidayName(cursor) ?? "하루 보기"}`;
  }, [view, cursor, weekStart, threeStart]);

  const step = (direction: number) => {
    if (view === "year") {
      setYear((current) => current + direction);
      return;
    }
    if (view === "month" || view === "habit") {
      setCursor((current) => addMonthsISO(current, direction));
      return;
    }
    if (view === "week") {
      setCursor((current) => addDaysISO(current, direction * 7));
      return;
    }
    if (view === "three") {
      setCursor((current) => addDaysISO(current, direction * 3));
      return;
    }
    setCursor((current) => addDaysISO(current, direction));
  };

  const openEvent = (id: string) => setEventEditor({ open: true, id });
  const openTask = (id: string) => setTaskId(id);
  const createEvent = (date: string, time?: string | null, endTime?: string | null) =>
    setEventEditor({ open: true, draft: { date, startTime: time ?? null, endTime: endTime ?? null } });
  /** A10: a weekly goal is written on the week screen itself and saved as a 주간 목표 record. */
  const addWeeklyGoal = async (title: string) => {
    await create("calendar", {
      title,
      kind: "주간 목표",
      category: "개인",
      date: weekStart,
      weekKey: weekKeyOf(weekStart, settings.weekStartsOn),
      baseDate: weekStart,
    });
  };

  const toggleTask = (task: ProjectTask) => {
    if (task.status === "취소") return;
    const next = nextTaskStatus(task.status, settings.taskTwoClickDone);
    void update("projects", task.id, {
      status: next,
      doneAt: next === "완료" ? doneDateFor(task) : null,
    });
  };

  const toggleEventDone = (event: CalendarEvent) => {
    void update("calendar", event.id, { done: !event.done });
  };

  /** A104(RowDay P1-3): 루틴 칸 한 줄 메모 — 그날 `날짜별 체크` 레코드의 기타(rich_text)에 저장합니다. */
  const setRoutineMemo = async (routine: Routine, date: string, memo: string) => {
    const template = routine.kind === "루틴" ? routine : (data.routines.find((item) => item.id === routine.routineIds[0]) ?? routine);
    const check = data.routines.find(
      (item) => item.kind === "날짜별 체크" && item.date === date && item.routineIds.includes(template.id),
    );
    if (check) {
      await update("routines", check.id, { memo });
      return;
    }
    if (!memo.trim()) return;
    await create("routines", {
      title: template.title,
      kind: "날짜별 체크",
      category: template.category,
      date,
      targetCount: template.targetCount ?? 1,
      execCount: 0,
      amount: template.amount,
      unit: template.unit,
      routineIds: [template.id],
      memo,
    });
  };

  /** A104(RowDay P1-2): 주간 메모 한 줄을 오늘 할 일로 — 지금 고른 분류를 따릅니다. */
  const createTaskFromMemo = async (title: string): Promise<boolean> => {
    const category = mode !== "all" && mode !== "custom" && mode !== "now" ? categoryNameOf(String(mode)) : "개인";
    const created = await create("projects", { title, kind: "할 일", category, status: "미완료", date: todayISO() });
    return Boolean(created);
  };

  /**
   * 다른 날로 끌어 옮기기 — 바뀌는 것은 날짜(와, 시간표 위에 놓았을 때의 시각)뿐입니다.
   * `time` 이 null 이면 원래 시각을 그대로 둡니다(종일 줄·월간 달력에 놓은 경우).
   * 정해 둔 시작·끝 시각과 길이, 여러 날 일정의 일수는 절대 줄이지 않습니다.
   */
  const moveEvent = (id: string, date: string, time: string | null) => {
    const item = findItem("calendar", id) as CalendarEvent | undefined;
    if (!item) return;
    const nextStart = time ?? item.startTime ?? null;
    const duration =
      item.startTime && item.endTime
        ? Math.max(15, minutesOf(item.endTime) - minutesOf(item.startTime))
        : null;
    const nextEnd = nextStart && item.endTime && duration !== null ? minutesToTime(minutesOf(nextStart) + duration) : null;
    const span = item.endDate && item.date ? Math.max(0, diffDays(item.endDate, item.date)) : 0;
    const nextEndDate = span > 0 ? addDaysISO(date, span) : date;
    // A16: an all-day item dropped on the timetable becomes a timed event (same day).
    void update("calendar", id, {
      date,
      startTime: nextStart,
      endTime: nextEnd,
      endDate: nextEndDate,
      allDay: !nextStart,
    });
  };

  /**
   * A18: 종일 칸으로 되돌리면 시간을 지워 다시 종일 일정으로 만듭니다.
   * (시간표로 뺀 일정을 같은 날 종일 칸에 도로 놓는 경우 — 여러 날 일정은 일수를 유지)
   */
  const moveEventToAllDay = (id: string, date: string) => {
    const item = findItem("calendar", id) as CalendarEvent | undefined;
    if (!item) return;
    const span = item.endDate && item.date ? Math.max(0, diffDays(item.endDate, item.date)) : 0;
    void update("calendar", id, {
      date,
      endDate: span > 0 ? addDaysISO(date, span) : date,
      startTime: null,
      endTime: null,
      allDay: true,
    });
  };

  /** A12: a task dropped on another weekday column takes that date (and saves it). */
  const moveTaskToDay = (id: string, date: string, fromDay: string) => {
    const task = findItem("projects", id) as ProjectTask | undefined;
    if (!task) return;
    const patch: Record<string, unknown> = {};
    if (task.date === fromDay) patch.date = date;
    if (task.due === fromDay && task.due !== task.date) patch.due = date;
    if (Object.keys(patch).length === 0) patch.date = date;
    void update("projects", id, patch);
  };

  /**
   * A35: 프로젝트 칸 시트에서 다른 프로젝트 행으로 끌어 놓았을 때 — 날짜와 프로젝트를 함께
   * 바꿉니다. `projectId === null`은 index(프로젝트 없음) 행으로 돌아가는 것입니다.
   * 프로젝트가 바뀌면 그 프로젝트의 분류도 따라가 카드 색·필터가 어긋나지 않습니다.
   */
  const moveTaskToProject = (id: string, projectId: string | null, date: string, fromDay: string) => {
    const task = findItem("projects", id) as ProjectTask | undefined;
    if (!task) return;
    const patch: Record<string, unknown> = {};
    if (date !== fromDay) {
      if (task.date === fromDay) patch.date = date;
      if (task.due === fromDay && task.due !== task.date) patch.due = date;
      if (patch.date === undefined && patch.due === undefined) patch.date = date;
    }
    const targetIds = projectId ? [projectId] : [];
    const currentIds = task.projectIds ?? [];
    if (currentIds.length !== targetIds.length || currentIds.some((value, index) => value !== targetIds[index])) {
      patch.projectIds = targetIds;
      const project = projectId ? projects.find((item) => item.id === projectId) : null;
      if (project) patch.category = project.category;
    }
    if (Object.keys(patch).length > 0) void update("projects", id, patch);
  };

  /**
   * A33: 하루 목록 시트에서 항목을 다른 날짜 칸에 놓았을 때. 일정은 정해 둔 시각·길이·
   * 여러 날 일수를 그대로 두고 날짜만 옮기고(월간 보기의 칩 끌기와 같은 규칙), 할 일은
   * 그 날짜를 바꿉니다. `fromDay`는 그 할 일이 어느 날 칸에서 보이던 것인지입니다.
   */
  const moveItemToDate = (type: "event" | "task", id: string, date: string, fromDay?: string) => {
    if (type === "task") {
      if (fromDay) {
        moveTaskToDay(id, date, fromDay);
        return;
      }
      void update("projects", id, { date });
      return;
    }
    const item = findItem("calendar", id) as CalendarEvent | undefined;
    if (!item) return;
    // B5: moving an event keeps its time and length.
    const span = item.endDate && item.date ? diffDays(item.endDate, item.date) : 0;
    void update("calendar", id, { date, endDate: span > 0 ? addDaysISO(date, span) : date });
  };

  /** B5: dragging an event's edge changes its end (or start) time. */
  const resizeEvent = (id: string, startTime: string, endTime: string) => {
    void update("calendar", id, { startTime, endTime });
  };

  /**
   * A41: 연결 막대(여러 날 일정)를 끌어도 날짜만 바뀝니다 — 정해 둔 시작·끝 시각과
   * 일수는 그대로 남습니다.
   */
  const moveEventDate = (id: string, date: string) => {
    const item = findItem("calendar", id) as CalendarEvent | undefined;
    if (!item) return;
    const span = item.endDate && item.date ? Math.max(0, diffDays(item.endDate, item.date)) : 0;
    if (item.date === date && span === 0) return;
    void update("calendar", id, {
      date,
      endDate: span > 0 ? addDaysISO(date, span) : date,
    });
  };

  /** A41: 연결 막대 양끝을 끌어 기간을 늘리거나 줄입니다(예: 2일 → 3일). */
  const resizeSpan = (id: string, side: "start" | "end", day: string) => {
    const item = findItem("calendar", id) as CalendarEvent | undefined;
    if (!item) return;
    const end = item.endDate && item.endDate > item.date ? item.endDate : item.date;
    if (side === "end") {
      const nextEnd = day < item.date ? item.date : day;
      if (nextEnd === end) return;
      void update("calendar", id, { endDate: nextEnd });
      return;
    }
    const nextStart = day > end ? end : day;
    if (nextStart === item.date) return;
    void update("calendar", id, { date: nextStart, endDate: end });
  };

  /**
   * A49: 하루 안의 순서 바꾸기 — 같은 층·같은 시각 안에서만 한 칸씩.
   * (종일 일정·시간 없는 할 일은 `정렬`, 같은 시각에 섞인 일정·할 일은 이 브라우저의 저장소)
   */
  const reorderDayItem = (day: string, item: DayOrderItem, direction: -1 | 1) => {
    const list = buildDayItems(events, tasks, day, dayOrder);
    const group = groupOf(list, dayItemGroup(item));
    applyGroupOrder(day, group, shiftWithinGroup(group, dayItemKey(item), direction), {
      updateEvent: (id, patch) => void update("calendar", id, patch),
      updateTask: (id, patch) => void update("projects", id, patch),
    });
  };

  /** B5: all-day bars reorder by drag; the order is kept in `정렬`. */
  const reorderAllDay = (ids: string[]) => {
    ids.forEach((id, index) => {
      const item = findItem("calendar", id) as CalendarEvent | undefined;
      if (item && item.sort !== (index + 1) * 10) void update("calendar", id, { sort: (index + 1) * 10 });
    });
  };

  /**
   * A32: '이번 주 꼭' — 지금 보고 있는 주에 항목이 쌓입니다. 이번 주를 보고 있으면 오늘,
   * 다른 주를 보고 있으면 그 주의 월요일 날짜로 놓여 그 주의 목록에 남습니다.
   */
  const addFavorite = async (titleText: string, targetWeekStart: string) => {
    const today = todayISO();
    const inWeek = today >= targetWeekStart && today <= addDaysISO(targetWeekStart, 6);
    // A8: one creation turns on 긴급 · 중요 · 별표 together, so the title lands in '이번 주 꼭'
    // straight away (and stays there after being moved to the inbox).
    await create("projects", {
      title: titleText,
      kind: "할 일",
      category: "개인",
      date: inWeek ? today : targetWeekStart,
      status: "미완료",
      urgent: true,
      important: true,
      favorite: true,
    });
  };

  /** A8: this week's memo — title follows the real writing day, the record joins the week. */
  const createMemo = async (text: string): Promise<string | null> => {
    const created = await create("calendar", {
      title: memoTitle(todayISO(), "주간 메모"),
      kind: "주간 메모",
      category: "개인",
      date: weekStart,
      weekKey: weekKeyOf(weekStart, settings.weekStartsOn),
      baseDate: weekStart,
      memo: text,
    });
    return created?.id ?? null;
  };

  const renderWeekPanel = () => (
    <WeekPanel
      weekStart={weekStart}
      weekStartsOn={settings.weekStartsOn}
      events={events}
      tasks={tasks}
      onCreateGoal={addWeeklyGoal}
      onCreateFavorite={(title) => addFavorite(title, weekStart)}
      onDeleteGoal={(goal) => void remove("calendar", goal.id)}
      onCreateMemo={createMemo}
      onCreateTaskFromMemo={createTaskFromMemo}
      onOpenEvent={openEvent}
      onOpenTask={openTask}
      onToggleEventDone={toggleEventDone}
      onToggleTask={toggleTask}
      onMoveTask={(id, date) => {
        const target = findItem("projects", id) as ProjectTask | undefined;
        const fromDay = (target?.due || target?.date || "").slice(0, 10);
        if (fromDay) moveTaskToDay(id, date, fromDay);
        else void update("projects", id, { date });
      }}
      onClearTaskDate={(id) => {
        void update("projects", id, { date: null, due: null });
        pushToast("날짜를 비웠습니다");
      }}
      onUpdateEvent={(id, patch) => void update("calendar", id, patch)}
      onPickDay={(day) => {
        // A98: 주간 패널의 작은 달력은 어떤 날짜를 눌러도 그 날짜가 포함된 주로 이동합니다.
        setCursor(day);
        if (view !== "week" && view !== "three") setView("week");
      }}
      onMonth={(direction) => setCursor((current) => addMonthsISO(current, direction))}
    />
  );

  const routineTemplates = routines.filter((routine) => routine.kind === "루틴" && !routine.history);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable)) return;
      if (quickAdd.open || eventEditor.open || taskId !== null || routineId !== null) return;
      const k = event.key.toLowerCase();
      if (k === "t") {
        setCursor(todayISO());
      } else if (k === "n") {
        event.preventDefault();
        setQuickAdd({ open: true, kind: "event", date: cursor, startTime: null });
      } else if (event.key === "ArrowLeft") {
        step(-1);
      } else if (event.key === "ArrowRight") {
        step(1);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const hasPanelAttention = useMemo(() => {
    const weekEnd = addDaysISO(weekStart, 6);
    const overdue = showTasks
      ? tasks.some((t) => {
          if (t.kind !== "할 일" || t.trash || t.history || t.status === "완료" || t.status === "취소") return false;
          const anchor = (t.due || t.date || "").slice(0, 10);
          return Boolean(anchor && anchor < today);
        })
      : false;
    const mustOpen = events.some((e) => {
      if (e.trash || !e.favorite || e.done || e.canceled) return false;
      const d = (e.date || "").slice(0, 10);
      return Boolean(d && d >= weekStart && d <= weekEnd);
    });
    return overdue || mustOpen;
  }, [events, showTasks, tasks, today, weekStart]);

  return (
    /* A41: 툴바는 사이드 패널과 같은 줄 밖에 — 월간(루틴 패널)↔일간(패널 없음)을 오가도
       뷰 전환 스위치가 같은 자리에 있습니다. */
    <div className="flex min-h-0 flex-1 flex-col">
      {/* A92: RowDay 스타일 1줄 압축 툴바 — 중복 도구(검색·일괄 관리·휴지통)는 상단 바 사용 */}
      <div data-calendar-header="true" className="flex flex-none flex-nowrap items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar sm:overflow-visible">
        <CalendarModeMenu
          mode={mode}
          onChange={setMode}
          categories={categoryOptions}
          showCustom={VIEWS_WITH_CUSTOM.includes(view)}
          onAddCategory={addCategory}
          onRemoveCategory={removeCategory}
        />

        <div data-view-switch="true" className="seg-track flex-none">
          {VIEWS.map((item) => {
            const active = view === item.value;
            return (
              <button
                key={item.value}
                type="button"
                onClick={() => setView(item.value)}
                aria-pressed={active}
                aria-label={item.label}
                title={item.label}
                className={cn(
                  "shrink-0 whitespace-nowrap rounded-full px-1.5 py-1 text-[calc(13px*var(--fs))] font-medium leading-none transition sm:px-2.5 sm:text-[calc(13.5px*var(--fs))]",
                  active ? "bg-white text-ink-900 shadow-[0_1px_2px_rgba(17,24,39,0.12)]" : "text-ink-600 hover:text-ink-900",
                )}
              >
                <span className="sm:hidden">{item.short}</span>
                <span className="hidden sm:inline">{item.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setView("habit")}
            aria-pressed={view === "habit"}
            aria-label="루틴"
            title="루틴"
            className={cn(
              "shrink-0 whitespace-nowrap rounded-full px-1.5 py-1 text-[calc(13px*var(--fs))] font-medium leading-none transition sm:px-2.5 sm:text-[calc(13.5px*var(--fs))]",
              view === "habit" ? "bg-white text-ink-900 shadow-[0_1px_2px_rgba(17,24,39,0.12)]" : "text-ink-600 hover:text-ink-900",
            )}
          >
            <span className="sm:hidden">루</span>
            <span className="hidden sm:inline">루틴</span>
          </button>
        </div>

        <div className="flex flex-none items-center gap-0.5 rounded-full bg-paper-200 p-0.5">
          <button type="button" onClick={() => step(-1)} className="icon-btn h-6 w-6" aria-label="이전">
            <ChevronLeftIcon size={13} />
          </button>
          <button
            type="button"
            onClick={() => setCursor(todayISO())}
            className="whitespace-nowrap px-2 py-0.5 text-[calc(13.5px*var(--fs))] font-medium text-ink-700 hover:text-ink-900"
          >
            오늘
          </button>
          <button type="button" onClick={() => step(1)} className="icon-btn h-6 w-6" aria-label="다음">
            <ChevronRightIcon size={13} />
          </button>
        </div>

        {view !== "week" && view !== "three" ? (
          <div className="ml-1 hidden min-w-0 flex-none items-baseline gap-2 lg:flex">
            <h1 className="truncate text-[calc(17px*var(--fs))] font-semibold leading-none tracking-[-0.02em] text-ink-900">
              {title}
            </h1>
            <p className="truncate text-[calc(12.5px*var(--fs))] tracking-[0.02em] text-ink-500">{meta}</p>
          </div>
        ) : null}

        <div className="ml-auto flex flex-none items-center gap-1.5">
          {/* A98: 보기에 따라 바뀌는 버튼(중요·메모 / 이번 달)은 왼쪽, 고정 버튼은 오른쪽 끝에 둡니다. */}
          {view === "week" || view === "three" ? (
            <button
              type="button"
              data-week-panel-toggle="true"
              onClick={() => {
                if (typeof window !== "undefined" && window.innerWidth < 1280) {
                  setWeekPanelOpen((open) => !open);
                } else {
                  togglePanel();
                }
              }}
              aria-pressed={!panelCollapsed || weekPanelOpen}
              className={cn(
                "relative inline-flex h-7 flex-none items-center gap-1 whitespace-nowrap rounded-full border px-2.5 text-[calc(13px*var(--fs))] font-medium transition",
                weekPanelOpen
                  ? "border-ink-900 bg-ink-900 text-white"
                  : !panelCollapsed
                    ? "border-paper-300 bg-white text-ink-700 xl:border-ink-900 xl:bg-ink-900 xl:text-white"
                    : "border-paper-300 bg-white text-ink-700 hover:border-ink-400 hover:bg-paper-100",
              )}
              title="미니 달력 · 이번 주 꼭 · 밀린 할 일 · 주간 메모 · 이번 주 목표"
            >
              중요·메모
              {hasPanelAttention ? (
                <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-rose-500" aria-hidden="true" />
              ) : null}
            </button>
          ) : view === "month" ? (
            <>
              <button
                type="button"
                data-month-routine-drawer-toggle="true"
                onClick={() => setMonthRoutineDrawerOpen((open) => !open)}
                aria-pressed={monthRoutineDrawerOpen}
                className={cn(
                  "inline-flex h-7 flex-none items-center gap-1 whitespace-nowrap rounded-full border px-2.5 text-[calc(13px*var(--fs))] font-medium transition xl:hidden",
                  monthRoutineDrawerOpen
                    ? "border-ink-900 bg-ink-900 text-white"
                    : "border-paper-300 bg-white text-ink-700 hover:border-ink-400 hover:bg-paper-100",
                )}
                title="이번 달 루틴 체크 열기"
              >
                루틴
              </button>
              <button
                type="button"
                data-month-panel-toggle="true"
                onClick={toggleMonthPanel}
                aria-pressed={monthPanelOpen}
                className={cn(
                  "inline-flex h-7 flex-none items-center gap-1 whitespace-nowrap rounded-full border px-2.5 text-[calc(13px*var(--fs))] font-medium transition",
                  monthPanelOpen
                    ? "border-ink-900 bg-ink-900 text-white"
                    : "border-paper-300 bg-white text-ink-700 hover:border-ink-400 hover:bg-paper-100",
                )}
                title="이번 달 마감·디데이 및 루틴 현황"
              >
                이번 달
              </button>
            </>
          ) : null}

          <button
            type="button"
            data-calendar-tasks-toggle="true"
            aria-pressed={showTasks}
            onClick={toggleTasks}
            aria-label={showTasks ? "할 일 숨기기" : "할 일 보기"}
            title={showTasks ? "캘린더에서 할 일·프로젝트를 감춥니다" : "캘린더에 할 일·프로젝트도 보여 줍니다"}
            className={cn(
              "inline-flex h-7 flex-none items-center gap-1 whitespace-nowrap rounded-full px-2 text-[calc(13px*var(--fs))] font-medium transition sm:px-2.5",
              showTasks ? "bg-ink-900 text-white" : "bg-paper-200 text-ink-500 hover:bg-paper-300/70 hover:text-ink-800",
            )}
          >
            할 일
            {showTasks ? <CheckIcon size={11} /> : null}
          </button>

          <button
            type="button"
            data-calendar-now="true"
            onClick={() => setSetting("nowOnly", !settings.nowOnly)}
            aria-pressed={settings.nowOnly}
            aria-label="NOW 숨김 가리기"
            title="켜면 NOW 숨김 항목을 가립니다"
            className={cn(
              "inline-flex h-7 w-7 flex-none items-center justify-center rounded-full border transition",
              /* A105: 흐린 회색 대신 평소에도 또렷이 — 흰 바탕 + 진한 테두리·잉크색 아이콘. */
              settings.nowOnly
                ? "border-ink-900 bg-ink-900 text-white"
                : "border-paper-400 bg-white text-ink-700 hover:border-ink-400 hover:bg-paper-100 hover:text-ink-900",
            )}
          >
            <EyeIcon off={settings.nowOnly} size={15} />
          </button>

          {/* A104(RowDay P2-3): 프라이버시 모드(자물쇠) — 고른 분류만 화면에 남깁니다. */}
          <PrivacyModeButton />

          {view !== "habit" && view !== "year" ? (
            <button
              type="button"
              onClick={() => window.print()}
              aria-label="인쇄"
              title="현재 화면 인쇄"
              className="hidden h-7 w-7 flex-none items-center justify-center rounded-full bg-paper-200 text-[13px] text-ink-600 transition hover:bg-paper-300/70 hover:text-ink-900 sm:inline-flex print:hidden"
            >
              🖨
            </button>
          ) : null}

          {view !== "habit" && view !== "year" ? (
            <button
              type="button"
              data-new-event="true"
              onClick={() => setQuickAdd({ open: true, kind: "event", date: cursor, startTime: null })}
              title="간략 추가 (일정·할 일·기록·루틴·반복, 단축키 N)"
              className="btn-primary btn-xs h-7 flex-none gap-1 whitespace-nowrap px-2 sm:px-2.5"
            >
              <PlusIcon size={12} />
              <span className="hidden sm:inline">추가</span>
            </button>
          ) : null}
        </div>
      </div>

      {/* 모바일/태블릿에서도 1줄 유지 — 월/일/연간 보기에서만 날짜 제목을 얇게 표시 */}
      {view !== "week" && view !== "three" ? (
        <div className="mt-0.5 flex items-baseline gap-2 lg:hidden">
          <h1 className="truncate text-[calc(17px*var(--fs))] font-semibold leading-none tracking-[-0.02em] text-ink-900">
            {title}
          </h1>
          <p className="truncate text-[calc(12px*var(--fs))] text-ink-500">{meta}</p>
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1 items-stretch gap-6 xl:gap-8">
      <div className={cn("flex min-h-0 min-w-0 flex-1 flex-col", view === "week" && weekPanelOpen && "overflow-y-auto")}>

      {(view === "week" || view === "three") && weekPanelOpen ? (
        <div
          className="fixed inset-0 z-40 flex justify-end bg-black/25 xl:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="중요·메모 패널"
          onClick={(e) => {
            if (e.target === e.currentTarget) setWeekPanelOpen(false);
          }}
        >
          <div className="flex h-full w-[min(90vw,20.5rem)] flex-col overflow-hidden bg-white shadow-lift">
            <div className="flex items-center justify-between border-b border-paper-200 px-3.5 py-2.5">
              <span className="text-[calc(14.5px*var(--fs))] font-semibold text-ink-900">중요·메모</span>
              <button
                type="button"
                onClick={() => setWeekPanelOpen(false)}
                className="rounded-full bg-paper-200 px-2.5 py-0.5 text-[12px] font-medium text-ink-600 hover:bg-paper-300/70"
              >
                닫기
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-3.5 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
              {renderWeekPanel()}
            </div>
          </div>
        </div>
      ) : null}

      {view === "month" && monthPanelOpen ? (
        <div
          className="fixed inset-0 z-40 flex justify-end bg-black/25 xl:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="이번 달 패널"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMonthPanelOpen(false);
          }}
        >
          <div className="flex h-full w-[min(90vw,20.5rem)] flex-col overflow-hidden bg-white shadow-lift">
            <div className="flex items-center justify-between border-b border-paper-200 px-3.5 py-2.5">
              <span className="text-[calc(14.5px*var(--fs))] font-semibold text-ink-900">이번 달</span>
              <button
                type="button"
                onClick={() => setMonthPanelOpen(false)}
                className="rounded-full bg-paper-200 px-2.5 py-0.5 text-[12px] font-medium text-ink-600 hover:bg-paper-300/70"
              >
                닫기
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-3.5 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
              <MonthSidePanel
                cursor={cursor}
                events={data.calendar}
                tasks={data.projects}
                routines={calendarRoutines}
                onOpenTask={(id) => {
                  setMonthPanelOpen(false);
                  setTaskId(id);
                }}
                onOpenEvent={(id) => {
                  setMonthPanelOpen(false);
                  setEventEditor({ open: true, id });
                }}
                onOpenRoutine={(id) => {
                  setMonthPanelOpen(false);
                  setRoutineId(id);
                }}
                onToggleTask={toggleTask}
                onToggleEventDone={toggleEventDone}
              />
            </div>
          </div>
        </div>
      ) : null}

      {view === "month" && monthRoutineDrawerOpen ? (
        <div
          className="fixed inset-0 z-40 flex justify-end bg-black/25 xl:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="이번 달 루틴 패널"
          onClick={(e) => {
            if (e.target === e.currentTarget) setMonthRoutineDrawerOpen(false);
          }}
        >
          <div className="flex h-full w-[min(90vw,20.5rem)] flex-col overflow-hidden bg-white shadow-lift">
            <div className="flex items-center justify-between border-b border-paper-200 px-3.5 py-2.5">
              <span className="text-[calc(14.5px*var(--fs))] font-semibold text-ink-900">루틴</span>
              <button
                type="button"
                onClick={() => setMonthRoutineDrawerOpen(false)}
                className="rounded-full bg-paper-200 px-2.5 py-0.5 text-[12px] font-medium text-ink-600 hover:bg-paper-300/70"
              >
                닫기
              </button>
            </div>
            <div className="min-h-0 flex-1 space-y-2.5 overflow-y-auto p-3.5 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
              {routineTemplates.length === 0 ? (
                <button
                  type="button"
                  onClick={() => {
                    setMonthRoutineDrawerOpen(false);
                    setRoutineId("new");
                  }}
                  className="w-full rounded-2xl border border-dashed border-paper-300 px-3 py-8 text-[calc(14px*var(--fs))] text-ink-400 hover:border-ink-300 hover:text-ink-600"
                >
                  + 루틴 추가
                </button>
              ) : (
                routineTemplates.map((routine, index) => (
                  <RoutineHeat
                    key={routine.id}
                    routine={routine as Routine}
                    routines={data.routines}
                    days={Array.from({ length: Number(new Date(Number(cursor.slice(0, 4)), Number(cursor.slice(5, 7)), 0).getDate()) }, (_, i) =>
                      `${cursor.slice(0, 7)}-${String(i + 1).padStart(2, "0")}`,
                    )}
                    index={index}
                    weekStartsOn={settings.weekStartsOn}
                    onCount={(date, count) => void setRoutineCount(routine, date, count)}
                  />
                ))
              )}
            </div>
          </div>
        </div>
      ) : null}

      {view === "year" ? (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-1.5">
            {/* A63(B10): 연도는 지금 해 기준으로 — 해가 바뀌어도 다음 해를 고를 수 있습니다. */}
            {yearOptions().map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => setYear(option)}
                className={cn(
                  "rounded-full px-3 py-1 text-[calc(15px*var(--fs))] font-medium transition",
                  year === option ? "bg-ink-900 text-white" : "bg-paper-200 text-ink-500 hover:text-ink-800",
                )}
              >
                {option}
              </button>
            ))}
            <span className="basis-full text-[calc(13.5px*var(--fs))] text-ink-400 sm:ml-auto sm:basis-auto">월 이름을 누르면 월간, 날짜를 누르면 하루 보기로 이동합니다</span>
          </div>
          <div className="mt-3">
            <YearView
              year={year}
              events={events}
              tasks={tasks}
              hiddenIncluded={hiddenIncluded}
              weekStartsOn={settings.weekStartsOn}
              onPickDay={(day) => {
                setCursor(day);
                setView("day");
              }}
              onPickMonth={(monthKey) => {
                // A21: 연간 → 월간. 그 달 1일로 커서를 두고 월간 보기를 엽니다.
                setYear(Number(monthKey.slice(0, 4)));
                setCursor(`${monthKey}-01`);
                setView("month");
              }}
            />
          </div>
        </>
      ) : null}

      <div className={cn("mt-2 min-h-0 flex-1", view === "week" && weekPanelOpen && "flex-none min-h-[78dvh]")}>
        <div
          className={cn(
            "min-w-0",
            (view === "month" || view === "week" || view === "three" || view === "day") && "h-full min-h-0",
          )}
        >
          {view === "month" ? (
            <MonthView
              cursor={cursor}
              events={data.calendar}
              tasks={data.projects}
              showTasks={showTasks}
              routines={calendarRoutines}
              mode={mode}
              nowOnly={settings.nowOnly}
              weekStartsOn={settings.weekStartsOn}
              showWeekends={settings.showWeekends}
              dayItems={settings.monthDayItems}
              closeDayListSignal={dayListSignal}
              onSelectDay={(day) => {
                setCursor(day);
                setView("day");
              }}
              onSelectWeek={(day) => {
                // A21: 월간 → 주간. 그 주 아무 날이나 커서로 두면 주간 보기가 그 주를 엽니다.
                setCursor(day);
                setView("week");
              }}
              onMonthShift={(direction) => setCursor((current) => addMonthsISO(current, direction))}
              onOpenEvent={openEvent}
              onOpenTask={openTask}
              onToggleTask={toggleTask}
              onUpdateEvent={(id, patch) => void update("calendar", id, patch)}
              onUpdateTask={(id, patch) => void update("projects", id, patch)}
              onCreate={(date) => setQuickAdd({ open: true, kind: "event", date })}
              onCreateTask={(date) => setQuickAdd({ open: true, kind: "task", date })}
              onRoutineCount={(routine, date, count) => void setRoutineCount(routine, date, count)}
              onMoveItem={(type, id, date, fromDay) => moveItemToDate(type, id, date, fromDay)}
              onMoveSpan={moveEventDate}
              onResizeSpan={resizeSpan}
              onGoWeek={(day) => {
                setCursor(day);
                setView("week");
              }}
            />
          ) : null}

          {view === "week" ? (
            <WeekBoard
              days={weekVisibleDays}
              weekMeta={meta}
              events={events}
              tasks={tasks}
              projects={projects}
              records={data.binder}
              onOpenRecord={(id) => openItem("binder", id)}
              onRoutineMemo={(routine, date, memo) => void setRoutineMemo(routine, date, memo)}
              showTasks={showTasks}
              onShowTasks={() => {
                if (!showTasks) toggleTasks();
              }}
              routines={calendarRoutines}
              onSelectDay={(day) => {
                setCursor(day);
                setView("day");
              }}
              onOpenDaySummary={(day, startTime) => setDaySummary({ day, startTime: startTime ?? null })}
              onOpenProject={(key) => setProjectDrawerId(key === "inbox" ? INDEX_DRAWER_ID : key)}
              onOpenEvent={openEvent}
              onOpenTask={openTask}
              onOpenRoutine={(id) => setRoutineId(id)}
              onCreate={(date, startTime) => setQuickAdd({ open: true, kind: "event", date, startTime: startTime ?? null })}
              onMoveEvent={moveEvent}
              onMoveTask={moveTaskToDay}
              onMoveTaskToProject={moveTaskToProject}
              onConvertEventToTask={(id, projectKey, date) =>
                void eventToTask(id, { projectId: projectKey ? projectKey : null, date })
              }
              onConvertTaskToEvent={(id, day, time) =>
                /* A62: 일정 영역(시간 없이)에 놓아도 할 일에 적힌 날짜·시간을 그대로 이어받습니다. */
                void taskToEvent(id, time ? { date: day, allDay: false, startTime: time } : { date: day })
              }
              onMoveAllDayDate={moveEventToAllDay}
              onMoveDateOnly={moveEventDate}
              onResizeSpan={resizeSpan}
              onResizeEvent={resizeEvent}
              onReorderAllDay={reorderAllDay}
              onToggleTask={toggleTask}
              onRoutineCount={(routine, date, count) => void setRoutineCount(routine, date, count)}
              onCreateTaskForProject={(projectId, date) =>
                /* A105: 프로젝트 안에서 새 할 일을 열면 그 프로젝트의 분류를 그대로 물려받습니다(작성 중 바꿀 수 있음). */
                setQuickAdd({
                  open: true,
                  kind: "task",
                  projectId: projectId || undefined,
                  category: projectId ? data.projects.find((p) => p.id === projectId)?.category : undefined,
                  date: date || undefined,
                  startTime: null,
                })
              }
              onCreateRoutine={() => setRoutineId("new")}
              mode={mode}
              hiddenProjectIds={customHidden.projects}
              hiddenRoutineIds={customHidden.routines}
              onToggleProjectHidden={(id) => toggleCustom("projects", id)}
              onToggleRoutineHidden={(id) => toggleCustom("routines", id)}
              nowOnly={settings.nowOnly}
              onUpdateTask={(id, patch) => void update("projects", id, patch)}
            />
          ) : null}

          {view === "three" ? (
            <WeekBoard
              days={threeDays}
              events={events}
              tasks={tasks}
              projects={projects}
              records={data.binder}
              onOpenRecord={(id) => openItem("binder", id)}
              onRoutineMemo={(routine, date, memo) => void setRoutineMemo(routine, date, memo)}
              showTasks={showTasks}
              onShowTasks={() => {
                if (!showTasks) toggleTasks();
              }}
              routines={calendarRoutines}
              onSelectDay={(day) => {
                setCursor(day);
                setView("day");
              }}
              onOpenDaySummary={(day, startTime) => setDaySummary({ day, startTime: startTime ?? null })}
              onOpenProject={(key) => setProjectDrawerId(key === "inbox" ? INDEX_DRAWER_ID : key)}
              onOpenEvent={openEvent}
              onOpenTask={openTask}
              onOpenRoutine={(id) => setRoutineId(id)}
              onCreate={(date, startTime) => setQuickAdd({ open: true, kind: "event", date, startTime: startTime ?? null })}
              onMoveEvent={moveEvent}
              onMoveTask={moveTaskToDay}
              onMoveTaskToProject={moveTaskToProject}
              onConvertEventToTask={(id, projectKey, date) =>
                void eventToTask(id, { projectId: projectKey ? projectKey : null, date })
              }
              onConvertTaskToEvent={(id, day, time) =>
                /* A62: 일정 영역(시간 없이)에 놓아도 할 일에 적힌 날짜·시간을 그대로 이어받습니다. */
                void taskToEvent(id, time ? { date: day, allDay: false, startTime: time } : { date: day })
              }
              onMoveAllDayDate={moveEventToAllDay}
              onMoveDateOnly={moveEventDate}
              onResizeSpan={resizeSpan}
              onResizeEvent={resizeEvent}
              onReorderAllDay={reorderAllDay}
              onToggleTask={toggleTask}
              onRoutineCount={(routine, date, count) => void setRoutineCount(routine, date, count)}
              onCreateTaskForProject={(projectId, date) =>
                setQuickAdd({
                  open: true,
                  kind: "task",
                  projectId: projectId || undefined,
                  category: projectId ? data.projects.find((p) => p.id === projectId)?.category : undefined,
                  date: date || undefined,
                  startTime: null,
                })
              }
              onCreateRoutine={() => setRoutineId("new")}
              mode={mode}
              hiddenProjectIds={customHidden.projects}
              hiddenRoutineIds={customHidden.routines}
              onToggleProjectHidden={(id) => toggleCustom("projects", id)}
              onToggleRoutineHidden={(id) => toggleCustom("routines", id)}
              nowOnly={settings.nowOnly}
              onUpdateTask={(id, patch) => void update("projects", id, patch)}
            />
          ) : null}

          {view === "day" ? (
            <DayView
              day={cursor}
              events={events}
              tasks={tasks}
              projects={projects}
              showTasks={showTasks}
              routines={calendarRoutines}
              hiddenIncluded={hiddenIncluded}
              recordCount={data.binder.filter((entry) => entry.date === cursor && !entry.trash).length}
              onOpenEvent={openEvent}
              onOpenTask={openTask}
              onCreate={createEvent}
              onToggleTask={toggleTask}
              onRoutineCount={(routine, date, count) => void setRoutineCount(routine, date, count)}
              onMoveEvent={moveEvent}
              onResizeEvent={resizeEvent}
              onWriteDiary={openBinderForDate}
              onCreateTaskForProject={(projectId) => openTaskDraft({ kind: "할 일", projectId: projectId || undefined })}
            />
          ) : null}

          {view === "habit" ? (
            <HabitView
              cursor={cursor}
              routines={calendarRoutines}
              hiddenIncluded={hiddenIncluded}
              onRoutineCount={(routine, date, count) => void setRoutineCount(routine, date, count)}
              onRoutineMemo={(routine, date, memo) => void setRoutineMemo(routine, date, memo)}
              onOpenRoutine={(id) => setRoutineId(id)}
              onCreateRoutine={() => setRoutineId("new")}
            />
          ) : null}
        </div>
      </div>
      </div>

      {view === "month" && monthPanelOpen ? (
        <div className="relative sticky top-12 hidden h-[calc(100dvh-8rem)] flex-none xl:block">
          <MonthSidePanel
            cursor={cursor}
            events={data.calendar}
            tasks={data.projects}
            routines={calendarRoutines}
            onOpenTask={(id) => setTaskId(id)}
            onOpenEvent={(id) => setEventEditor({ open: true, id })}
            onOpenRoutine={(id) => setRoutineId(id)}
            onToggleTask={toggleTask}
            onToggleEventDone={toggleEventDone}
          />
        </div>
      ) : null}

      {(view === "week" || view === "three") && !panelCollapsed ? (
        /* A42: 오른쪽 패널 왼쪽 경계에 `>` 손잡이를 붙입니다 — 누르면 접히고, 접히면 화면 오른쪽 끝에 `<` 만 남습니다. */
        <div className="relative sticky top-12 hidden h-[calc(100dvh-8rem)] w-[19rem] flex-none xl:block" data-week-panel="true">
          <aside
            onScroll={weekPanelBar.onScroll}
            className={cn("side-panel h-full w-full overflow-y-auto pb-2 pl-5", weekPanelBar.className)}
          >
            {renderWeekPanel()}
          </aside>
          <button
            type="button"
            data-week-panel-toggle="true"
            onClick={togglePanel}
            aria-pressed={false}
            aria-label="오른쪽 패널 접기"
            title="오른쪽 패널 접기"
            className="absolute -left-[13px] top-24 z-20 flex h-16 w-[13px] items-center justify-center rounded-l-lg border border-r-0 border-paper-400 bg-white text-ink-500 shadow-soft transition-[width,background-color,color] hover:w-[17px] hover:bg-paper-200 hover:text-ink-900"
          >
            <ChevronRightIcon size={12} />
          </button>
        </div>
      ) : null}

      {(view === "week" || view === "three") && panelCollapsed ? (
        <button
          type="button"
          data-week-panel-toggle="true"
          onClick={togglePanel}
          aria-pressed
          aria-label="오른쪽 패널 펼치기"
          title="오른쪽 패널(미니 달력·이번 주 꼭·목표·메모) 펼치기"
          className="fixed right-0 top-40 z-30 hidden h-16 w-[13px] items-center justify-center rounded-l-lg border border-r-0 border-paper-400 bg-white text-ink-500 shadow-soft transition-[width,background-color,color] hover:w-[17px] hover:bg-paper-200 hover:text-ink-900 xl:flex"
        >
          <ChevronLeftIcon size={12} />
        </button>
      ) : null}

      {view === "month" && !monthRoutineCollapsed ? (
        <div className="relative sticky top-12 hidden max-h-[calc(100dvh-6.5rem)] w-[19rem] flex-none xl:block" data-month-routine-panel="true">
          <aside className="side-panel max-h-[calc(100dvh-6.5rem)] w-full overflow-y-auto pb-8 pl-5">
            <h3 className="mb-2 text-[calc(17px*var(--fs))] font-semibold text-ink-900">이번 달</h3>
            <div className="mb-4 border-b border-paper-200 pb-3">
              <MonthSidePanel
                cursor={cursor}
                events={data.calendar}
                tasks={data.projects}
                routines={calendarRoutines}
                hideRoutines
                onOpenTask={(id) => setTaskId(id)}
                onOpenEvent={(id) => setEventEditor({ open: true, id })}
                onOpenRoutine={(id) => setRoutineId(id)}
                onToggleTask={toggleTask}
                onToggleEventDone={toggleEventDone}
                onViewAllDday={() => {
                  try {
                    window.localStorage.setItem("my-diary:projects-initial-view", "dday");
                  } catch {
                    /* ignore */
                  }
                  setTab("projects");
                  setTabView("projects", "dday");
                }}
              />
            </div>
            <div className="flex items-center justify-between">
              <h3 className="text-[calc(16px*var(--fs))] font-semibold text-ink-900">루틴</h3>
              <span className="text-[calc(13px*var(--fs))] text-ink-400">칸을 눌러 체크</span>
            </div>
            <div className="mt-3 space-y-2.5">
              {routineTemplates.length === 0 ? (
                <button
                  type="button"
                  onClick={() => setRoutineId("new")}
                  className="w-full rounded-2xl border border-dashed border-paper-300 px-3 py-8 text-[calc(14px*var(--fs))] text-ink-400 hover:border-ink-300 hover:text-ink-600"
                >
                  + 루틴 추가
                </button>
              ) : (
                routineTemplates.map((routine, index) => (
                  <RoutineHeat
                    key={routine.id}
                    routine={routine as Routine}
                    routines={data.routines}
                    days={Array.from({ length: Number(new Date(Number(cursor.slice(0, 4)), Number(cursor.slice(5, 7)), 0).getDate()) }, (_, i) =>
                      `${cursor.slice(0, 7)}-${String(i + 1).padStart(2, "0")}`,
                    )}
                    index={index}
                    weekStartsOn={settings.weekStartsOn}
                    onCount={(date, count) => void setRoutineCount(routine, date, count)}
                  />
                ))
              )}
            </div>
          </aside>
          <button
            type="button"
            data-month-routine-toggle="true"
            onClick={toggleMonthRoutineCollapsed}
            aria-label="루틴 패널 접기"
            title="루틴 패널 접기"
            className="absolute -left-[13px] top-24 z-20 flex h-16 w-[13px] items-center justify-center rounded-l-lg border border-r-0 border-paper-400 bg-white text-ink-500 shadow-soft transition-[width,background-color,color] hover:w-[17px] hover:bg-paper-200 hover:text-ink-900"
          >
            <ChevronRightIcon size={12} />
          </button>
        </div>
      ) : null}

      {view === "month" && monthRoutineCollapsed ? (
        <button
          type="button"
          data-month-routine-toggle="true"
          onClick={toggleMonthRoutineCollapsed}
          aria-label="루틴 패널 펼치기"
          title="루틴 패널 펼치기"
          className="fixed right-0 top-40 z-30 hidden h-16 w-[13px] items-center justify-center rounded-l-lg border border-r-0 border-paper-400 bg-white text-ink-500 shadow-soft transition-[width,background-color,color] hover:w-[17px] hover:bg-paper-200 hover:text-ink-900 xl:flex"
        >
          <ChevronLeftIcon size={12} />
        </button>
      ) : null}

      {/*
        A32: 주간 보기에서 고른 날의 정리 목록 — 월간 보기의 하루 목록과 같은 화면입니다.
        상세가 이 위에 열리므로, 상세를 닫으면 다시 이 목록으로 돌아옵니다.
      */}
      {daySummary ? (
        <DayListPanel
          day={daySummary.day}
          startTime={daySummary.startTime ?? null}
          items={buildDayItems(events, tasks, daySummary.day, dayOrder)}
          onReorder={(item, direction) => reorderDayItem(daySummary.day, item, direction)}
          onClose={() => setDaySummary(null)}
          onGoDay={() => {
            const day = daySummary.day;
            setDaySummary(null);
            setCursor(day);
            setView("day");
          }}
          onOpenEvent={openEvent}
          onOpenTask={openTask}
          onToggleTask={toggleTask}
          onGoWeek={() => {
            const day = daySummary.day;
            setDaySummary(null);
            setCursor(day);
            setView("week");
          }}
          onCreateEvent={(time) => createEvent(daySummary.day, time)}
          onCreateTask={() => openTaskDraft({ kind: "할 일", date: daySummary.day })}
          onMoveItem={(type, id, date) => moveItemToDate(type, id, date, daySummary.day)}
        />
      ) : null}

      {/* A41: 주간·3일 칸의 프로젝트 이름 → 프로젝트 탭과 같은 서랍(index 포함) */}
      <ProjectDrawer
        projectId={projectDrawerId}
        mode={mode}
        showBackdrop={taskId === null && drawerNewTask === null}
        onClose={() => {
          setDrawerNewTask(null);
          setProjectDrawerId(null);
        }}
        onOpenTask={(id) => {
          setDrawerNewTask(null);
          setTaskId(id);
        }}
        onNewTask={(draft) => {
          setTaskId(null);
          setDrawerNewTask(draft);
        }}
        /* A42: 서랍에서 연 수정 창은 X로 닫으면 서랍으로 돌아갑니다. */
        onEditProject={(id) => {
          setDrawerNewTask(null);
          setTaskId(id);
        }}
      />

      <TaskEditor
        open={drawerNewTask !== null}
        draft={drawerNewTask ?? undefined}
        sideBySide={projectDrawerId !== null}
        onClose={() => setDrawerNewTask(null)}
      />

      <EventDetail
        open={eventEditor.open && !!eventEditor.id}
        eventId={eventEditor.id ?? null}
        onBack={() => setEventEditor({ open: false })}
        /* A42: X는 이 상세만 — 하루 목록·서랍이 밑에 있으면 그대로 돌아갑니다. */
        onCloseDetail={() => setEventEditor({ open: false })}
      />
      <EventEditor
        open={eventEditor.open && !eventEditor.id}
        draft={eventEditor.draft}
        onClose={() => setEventEditor({ open: false })}
      />
      <TaskDetail
        open={taskId !== null}
        taskId={taskId}
        onBack={() => setTaskId(null)}
        onCloseDetail={() => setTaskId(null)}
        onSelectTask={(id) => setTaskId(id)}
      />
      <RoutineEditor
        open={routineId !== null}
        routineId={routineId && routineId !== "new" ? routineId : null}
        onClose={() => setRoutineId(null)}
      />
      <QuickAddPopover
        open={quickAdd.open}
        initialKind={quickAdd.kind}
        initialDate={quickAdd.date}
        initialStartTime={quickAdd.startTime}
        initialProjectId={quickAdd.projectId}
        initialCategory={quickAdd.category}
        onClose={() => setQuickAdd((cur) => ({ ...cur, open: false }))}
        onOpenFullEvent={(draft) => setEventEditor({ open: true, id: null, draft })}
        onOpenFullTask={(draft) => openTaskDraft(draft)}
        onOpenFullRoutine={() => setRoutineId("new")}
      />
      </div>
    </div>
  );
}

function minutesOf(time: string): number {
  const parts = time.split(":");
  return Number(parts[0] ?? 0) * 60 + Number(parts[1] ?? 0);
}

function minutesToTime(minutes: number): string {
  const value = Math.max(0, Math.min(1440, minutes));
  const h = Math.floor(value / 60) % 24;
  const m = value % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}
