"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useData } from "@/state/store";
import { useProjectColors } from "@/state/project-colors";
import { PASTELS } from "@/components/common/pastels";
import { useSettings } from "@/state/settings";
import { useCategoryOptions } from "@/state/categories";
import { useTabReset, useUi } from "@/state/ui";
import { cn, categoryNameOf, matchesMode } from "@/lib/utils";
import { eventPeriodIncludesDay, formatPeriod, formatShort, localDayOf, startOfWeekISO, taskPeriodIncludesDay, taskPeriodLabel, todayISO, weekdayKo, doneDateFor } from "@/lib/date";
import { nextTaskStatus, taskStatusLabel, type BinderEntry, type CalendarEvent, type ModeFilter, type ProjectTask, type Routine, type TaskCategory, type TaskDraft } from "@/lib/types";
import { PRIORITY_TONES, priorityOf, routineTone, taskTone } from "@/components/common/tone";
import { PriorityBadgePicker } from "@/components/common/PriorityBadgePicker";
import { useCategoryColors } from "@/state/category-colors";
import { CheckIcon, ChevronRightIcon, InboxIcon, LockIcon, PencilIcon, PlayTriIcon, PlusIcon, RepeatIcon, TrashIcon } from "@/components/icons";
import { ModeChips } from "@/components/common/ModeChips";
import { CalendarModeMenu } from "@/components/calendar/CalendarModeMenu";
import { HiddenToggle } from "@/components/common/HiddenToggle";
import { PrivacyModeButton } from "@/components/common/PrivacyModeButton";
import { usePrivacy } from "@/state/privacy";
import { Modal, Switch } from "@/components/common/primitives";
import { INDEX_DRAWER_ID, ProjectDrawer } from "@/components/projects/ProjectDrawer";
import { ScheduleCard, ScheduleDrawer, scheduleDateLabel } from "@/components/projects/ScheduleCard";
import { TaskDetail } from "@/components/detail/TaskDetail";
import { EventDetail } from "@/components/detail/EventDetail";
import { ProjectCreateModal } from "@/components/editors/ProjectCreateModal";
import { useDnd } from "@/components/common/dnd";
import { useConvert } from "@/state/convert";
import { RoutineEditor } from "@/components/editors/RoutineEditor";
import { routineCountForDay } from "@/components/calendar/calendar-utils";
import { writeRoutineNow } from "@/lib/routine-now";
import { sortProjectTaskList, sortTasksByDate } from "@/lib/order";
import { TaskContextMenu, type TaskContextMenuState } from "@/components/common/TaskContextMenu";
import { ContextMenu } from "@/components/common/ContextMenu";
import { copyDraftFromTask, duplicatePayloadFromTask } from "@/lib/task-duplicate";
import { ReminderBell } from "@/components/common/ReminderBell";
import { DateStampText } from "@/components/common/DateStampText";
import { DdayView } from "@/components/projects/DdayView";
import { InlineSubtitle } from "@/components/projects/InlineSubtitle";
import { TemplateModal } from "@/components/projects/TemplateModal";
import { diffDays } from "@/lib/date";
import { taskDdayTarget } from "@/lib/dday";
import { useTodayISO } from "@/lib/use-today";
import { nextRetapView } from "@/lib/tab-rules";

/** A52/A92: 진행 · 우선순위 · D-day · 기록 네 탭입니다. */
type ProjectView = "tracks" | "priority" | "dday" | "history";
/** A card keeps seven open tasks in view — A136(D): 기본 노출 7개(예전 5개). */
const CARD_OPEN_PREVIEW = 7;
/** A19: 기본 보기의 '최근 기록'은 최근 완료·취소한 할 일 두 개까지. */
const RECENT_LOG_MAX = 2;
/**
 * A41: 카드 배치는 `__break__` 같은 표시가 아니라 진짜 격자 칸(슬롯) 좌표로 남깁니다.
 * 0번 칸은 index 카드 자리이고, 3·4·5칸 보기 어디서든 빈 칸을 포함한 아무 칸으로나 옮길 수 있습니다.
 */
const SLOT_KEY = "my-diary:project-card-slots:v1";
const COLS_KEY = "my-diary:project-cols:v1";
const CAT_ORDER_KEY = "my-diary:projects-category-order:v1";
const CAT_PROJECT_ORDER_KEY = "my-diary:projects-cat-project-order:v1";
const HIDE_EMPTY_CATS_KEY = "my-diary:projects-hide-empty-cats:v1";
const TASK_SORT_KEY = "my-diary:projects-task-sort:v1";
type CardTaskSort = "default" | "date" | "due" | "priority";
/** index 카드가 늘 차지하는 칸 */
const INDEX_SLOT = 0;
/** 처음 열었을 때의 줄 수 — 카드가 더 많으면 그만큼 늘어납니다. */
const DEFAULT_ROWS = 3;
/** 카드 한 장에 들어가는 루틴 수. */
const ROUTINES_PER_CARD = 3;

type SlotCols = 3 | 4 | 5;
interface SlotLayout {
  cols: SlotCols;
  rows: number;
  /** 카드 키 → 칸 번호(0부터, 행 우선) */
  cells: Record<string, number>;
}

function readSlotLayout(): SlotLayout {
  const fallbackCols = (() => {
    if (typeof window === "undefined") return 4 as SlotCols;
    try {
      const saved = Number(window.localStorage.getItem(COLS_KEY));
      return saved === 3 || saved === 5 ? (saved as SlotCols) : (4 as SlotCols);
    } catch {
      return 4 as SlotCols;
    }
  })();
  if (typeof window === "undefined") return { cols: fallbackCols, rows: DEFAULT_ROWS, cells: {} };
  try {
    const raw = window.localStorage.getItem(SLOT_KEY);
    if (!raw) return { cols: fallbackCols, rows: DEFAULT_ROWS, cells: {} };
    const parsed = JSON.parse(raw) as Partial<SlotLayout> | null;
    const cells: Record<string, number> = {};
    const rawCells = parsed && typeof parsed.cells === "object" && parsed.cells ? parsed.cells : {};
    for (const [key, value] of Object.entries(rawCells)) {
      if (typeof value === "number" && Number.isFinite(value) && value >= 0) cells[key] = Math.round(value);
    }
    const cols = parsed && (parsed.cols === 3 || parsed.cols === 4 || parsed.cols === 5) ? (parsed.cols as SlotCols) : fallbackCols;
    const rows = parsed && typeof parsed.rows === "number" && parsed.rows >= 1 ? Math.min(30, Math.round(parsed.rows)) : DEFAULT_ROWS;
    return { cols, rows, cells };
  } catch {
    return { cols: fallbackCols, rows: DEFAULT_ROWS, cells: {} };
  }
}

/** 칸 수가 달라지면(3↔4↔5) 같은 줄·같은 열에 최대한 남도록 좌표를 옮겨 적습니다. */
function remapCells(cells: Record<string, number>, fromCols: number, toCols: number): Record<string, number> {
  if (fromCols === toCols) return cells;
  const next: Record<string, number> = {};
  for (const [key, value] of Object.entries(cells)) {
    const row = Math.floor(value / fromCols);
    const col = value % fromCols;
    next[key] = row * toCols + Math.min(col, toCols - 1);
  }
  return next;
}

/** 이번 줄 수·칸 수에서 카드를 놓을 칸 목록 — 모자라면 뒤에 이어 붙입니다. */
function buildSlots(cells: Record<string, number>, rows: number, cols: number, keys: string[]): (string | null)[] {
  const total = Math.max(1, rows * cols);
  const slots: (string | null)[] = Array.from({ length: total }, () => null);
  slots[INDEX_SLOT] = "index";
  const used = new Set<number>([INDEX_SLOT]);
  const pending: string[] = [];
  for (const key of keys) {
    const at = cells[key];
    if (at !== undefined && at > INDEX_SLOT && at < total && !used.has(at)) {
      slots[at] = key;
      used.add(at);
      continue;
    }
    pending.push(key);
  }
  let cursor = INDEX_SLOT + 1;
  for (const key of pending) {
    while (cursor < slots.length && slots[cursor]) cursor += 1;
    if (cursor >= slots.length) {
      slots.push(key);
      cursor += 1;
      continue;
    }
    slots[cursor] = key;
    cursor += 1;
  }
  return slots;
}

/**
 * A63: 할 일은 `date`(시작일)~`due`(마감일)을 한 기간으로 읽습니다.
 * 예전에는 `due ?? date` 로 한쪽만 골라, 같은 할 일이 카드에서는 마감일, 서랍에서는 시작일로
 * 보였습니다. 좁은 줄이라 요일은 뺍니다.
 */
function taskPeriod(task: Pick<ProjectTask, "date" | "due" | "startTime" | "endTime">): string {
  return taskPeriodLabel(task);
}

/** A26: 완료한 할 일의 기록 줄 — 끝낸 날(없으면 잡아 둔 날)에 시간이 있으면 시간까지 붙입니다. */
function recordDateLabel(task: ProjectTask): string {
  const day = task.doneAt?.slice(0, 10) ?? task.date ?? task.due;
  if (!day) return "";
  const sameDay = !!task.date && day === task.date.slice(0, 10);
  return formatPeriod(day, null, sameDay ? task.startTime : null, sameDay ? task.endTime : null);
}

/** A63: 카드·우선순위 줄의 날짜 — 기간 표기 하나로 통일합니다. */
function taskDateLabel(task: ProjectTask): string {
  return taskPeriod(task);
}

/** A40/A143: 카드의 '기록' 순서 — 완료한 날, 취소한 날, 마지막으로 고친 때 순(빈 문자열 ""은 건너뜀). */
function finishedAt(task: ProjectTask): string | null {
  return task.doneAt || task.cancelAt || task.updatedAt || null;
}

/** A52: 긴급·중요 조합의 사분면 이름 — 끌어 옮길 때 안내에 씁니다. */
function quadrantLabelOf(urgent: boolean, important: boolean): string {
  if (urgent && important) return "긴급·중요";
  if (important) return "중요";
  if (urgent) return "긴급";
  return "기타";
}

/** A105: 우선순위 사분면 이름 — 기본 이름을 바꿔 이 브라우저에 남깁니다(비우면 기본으로). */
const QUAD_LABEL_KEY = "my-diary:priority-quadrant-labels:v1";
function readQuadrantLabels(): Record<string, string> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(QUAD_LABEL_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const [key, value] of Object.entries(parsed)) {
      if (typeof value === "string" && value.trim()) out[key] = value.trim().slice(0, 24);
    }
    return out;
  } catch {
    return {};
  }
}


export function ProjectsTab() {
  const { data: rawData, update, setRoutineCount, create, remove, fetchBody, saveBody } = useData();
  /** A122: 자정이 지나면 오늘 강조·마감 배지를 다시 그립니다. */
  const today = useTodayISO();
  /** A104(RowDay P2-3): 프라이버시 모드 — 고른 분류의 일정·할 일·루틴만 봅니다(모든 보기·기록 공통). */
  const privacy = usePrivacy();
  const data = useMemo(() => {
    if (!privacy.enabled) return rawData;
    return {
      ...rawData,
      calendar: rawData.calendar.filter((event) => privacy.allowed(event.category)),
      projects: rawData.projects.filter((task) => privacy.allowed(task.category)),
      routines: rawData.routines.filter((routine) => privacy.allowed(routine.category)),
    };
  }, [rawData, privacy]);
  const { settings, set: setSetting, addCategory, removeCategory } = useSettings();
  // A16: filters and pickers share one 분류 list, so a new one shows up everywhere.
  const categoryOptions = useCategoryOptions();
  const categoryColor = useCategoryColors();
  const { focus, clearFocus, openTrash, views, setView: setTabView, openQuickCreate, notify, setProjectContext } = useUi();

  // A15: tracks / priority / history is kept in the shared UI state for 뒤로 가기.
  // A52: 예전에 보던 `journal`(히스토리) 탭은 통합된 `기록`으로 이어 줍니다.
  const stored = views.projects === "journal" ? "history" : views.projects || "tracks";
  const view = (["tracks", "priority", "dday", "history"].includes(stored) ? stored : "tracks") as ProjectView;
  const setView = (next: ProjectView, opts?: { replace?: boolean }) => setTabView("projects", next, opts);
  /**
   * A12/A41: 3·4·5 cards per row — the user picks how wide each card reads.
   * 배치(칸 좌표)도 같은 곳에 남겨, 새로 고쳐도 카드가 제자리에 있습니다.
   */
  const [layout, setLayout] = useState<SlotLayout>(() => readSlotLayout());
  const cols = layout.cols;
  const saveLayout = (next: SlotLayout) => {
    setLayout(next);
    try {
      window.localStorage.setItem(SLOT_KEY, JSON.stringify(next));
      window.localStorage.setItem(COLS_KEY, String(next.cols));
    } catch {
      /* 저장 공간이 없으면 이번 화면에서만 유지됩니다. */
    }
  };
  // A6: 전체(all) is the default filter on every device.
  const [mode, setMode] = useState<ModeFilter>("all");
  const [projectId, setProjectId] = useState<string | null>(null);
  /** A122: 서랍을 연 프로젝트를 UI 상태에 알려 — 하단 `+`가 그 프로젝트·분류로 새 할 일을 엽니다. */
  useEffect(() => {
    const project = projectId ? data.projects.find((item) => item.id === projectId) : null;
    setProjectContext(project ? { id: project.id, category: project.category } : null);
  }, [projectId, data.projects, setProjectContext]);
  useEffect(() => () => setProjectContext(null), [setProjectContext]);
  const [taskId, setTaskId] = useState<string | null>(null);
  /** A118: 새 프로젝트 만들기 전용 A116 모달 (옛 TaskEditor 의 프로젝트 생성 경로). */
  const [projectCreate, setProjectCreate] = useState<{ category?: TaskCategory } | null>(null);
  const [ctxMenu, setCtxMenu] = useState<TaskContextMenuState | null>(null);
  const [projectCtxMenu, setProjectCtxMenu] = useState<{ project: ProjectTask; x: number; y: number } | null>(null);
  const [indexExpanded, setIndexExpanded] = useState(false);
  /** A92/A95: 진행 탭 기본값은 RowDay 스타일 분류별 컬럼 분리(`category`), 격자(`grid`) 토글 지원. */
  const [groupMode, setGroupMode] = useState<"grid" | "category">("category");
  useEffect(() => {
    try {
      if (window.localStorage.getItem("my-diary:projects-group-mode:v2") === "grid") {
        setGroupMode("grid");
      }
    } catch {
      /* ignore */
    }
  }, []);
  useEffect(() => {
    try {
      const requested = window.localStorage.getItem("my-diary:projects-initial-view");
      if (requested === "dday") {
        window.localStorage.removeItem("my-diary:projects-initial-view");
        setView("dday");
      }
    } catch {
      /* ignore */
    }
  }, []);

  const pickGroupMode = (next: "grid" | "category") => {
    setGroupMode(next);
    try {
      window.localStorage.setItem("my-diary:projects-group-mode:v2", next);
    } catch {
      /* ignore */
    }
  };
  /** A96: 분류별 열 순서 사용자 지정 + 빈 분류 숨기기 (기기별 localStorage 유지). */
  const [categoryOrder, setCategoryOrder] = useState<string[]>([]);
  const [catProjectOrder, setCatProjectOrder] = useState<Record<string, string[]>>({});
  const [hideEmptyCats, setHideEmptyCats] = useState(true);
  const [taskSort, setTaskSort] = useState<CardTaskSort>("default");
  const [templateOpen, setTemplateOpen] = useState(false);
  /** A119: 모바일 ⋯ 도구 시트 */
  const [moreOpen, setMoreOpen] = useState(false);
  const [draggingCatCol, setDraggingCatCol] = useState<string | null>(null);
  const [dropCatCol, setDropCatCol] = useState<string | null>(null);
  useEffect(() => {
    try {
      const savedOrder = window.localStorage.getItem(CAT_ORDER_KEY);
      if (savedOrder) {
        const parsed = JSON.parse(savedOrder);
        if (Array.isArray(parsed)) setCategoryOrder(parsed.filter((v): v is string => typeof v === "string"));
      }
      const savedProjOrder = window.localStorage.getItem(CAT_PROJECT_ORDER_KEY);
      if (savedProjOrder) {
        const parsed = JSON.parse(savedProjOrder);
        if (parsed && typeof parsed === "object") setCatProjectOrder(parsed as Record<string, string[]>);
      }
      if (window.localStorage.getItem(HIDE_EMPTY_CATS_KEY) === "0") {
        setHideEmptyCats(false);
      }
      const savedSort = window.localStorage.getItem(TASK_SORT_KEY);
      if (savedSort === "date" || savedSort === "due" || savedSort === "priority" || savedSort === "default") {
        setTaskSort(savedSort);
      }
    } catch {
      /* ignore */
    }
  }, []);
  const pickTaskSort = (next: CardTaskSort) => {
    setTaskSort(next);
    try {
      window.localStorage.setItem(TASK_SORT_KEY, next);
    } catch {
      /* ignore */
    }
  };
  const sortProjectsInCategory = (cat: string, list: ProjectTask[]) => {
    const order = catProjectOrder[cat];
    if (!order || order.length === 0) return list;
    const rank = new Map<string, number>();
    order.forEach((id, idx) => rank.set(id, idx));
    return [...list].sort((a, b) => {
      const ra = rank.has(a.id) ? (rank.get(a.id) as number) : Number.MAX_SAFE_INTEGER;
      const rb = rank.has(b.id) ? (rank.get(b.id) as number) : Number.MAX_SAFE_INTEGER;
      if (ra !== rb) return ra - rb;
      return list.indexOf(a) - list.indexOf(b);
    });
  };
  const shiftProjectInCategory = (cat: string, projectIdToMove: string, delta: -1 | 1, currentList: ProjectTask[]) => {
    const ids = currentList.map((p) => p.id);
    const idx = ids.indexOf(projectIdToMove);
    const targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= ids.length) return;
    const nextIds = [...ids];
    const [moved] = nextIds.splice(idx, 1);
    if (!moved) return;
    nextIds.splice(targetIdx, 0, moved);
    setCatProjectOrder((prev) => {
      const next = { ...prev, [cat]: nextIds };
      try {
        window.localStorage.setItem(CAT_PROJECT_ORDER_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };
  const saveCategoryOrder = (next: string[]) => {
    setCategoryOrder(next);
    try {
      window.localStorage.setItem(CAT_ORDER_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };
  const toggleHideEmptyCats = (next: boolean) => {
    setHideEmptyCats(next);
    try {
      window.localStorage.setItem(HIDE_EMPTY_CATS_KEY, next ? "1" : "0");
    } catch {
      /* ignore */
    }
  };
  const sortCategoriesByOrder = (list: string[]) => {
    if (categoryOrder.length === 0) return list;
    const rank = new Map<string, number>();
    categoryOrder.forEach((cat, idx) => rank.set(cat, idx));
    return [...list].sort((a, b) => {
      const ra = rank.has(a) ? (rank.get(a) as number) : Number.MAX_SAFE_INTEGER;
      const rb = rank.has(b) ? (rank.get(b) as number) : Number.MAX_SAFE_INTEGER;
      if (ra !== rb) return ra - rb;
      return list.indexOf(a) - list.indexOf(b);
    });
  };
  const moveCategoryCol = (fromCat: string, targetCat: string, currentCats: string[]) => {
    if (fromCat === targetCat) return;
    const next = [...currentCats];
    const fromIdx = next.indexOf(fromCat);
    const toIdx = next.indexOf(targetCat);
    if (fromIdx < 0 || toIdx < 0) return;
    next.splice(fromIdx, 1);
    next.splice(toIdx, 0, fromCat);
    // Keep any categories not currently visible (e.g. hidden empty ones) appended at the end.
    const seen = new Set(next);
    for (const c of categoryOrder) {
      if (!seen.has(c)) {
        next.push(c);
        seen.add(c);
      }
    }
    saveCategoryOrder(next);
    notify(`‘${fromCat}’ 분류 열의 순서를 옮겼습니다`);
  };
  const shiftCategoryCol = (cat: string, delta: -1 | 1, currentCats: string[]) => {
    const idx = currentCats.indexOf(cat);
    const targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= currentCats.length) return;
    const targetCat = currentCats[targetIdx];
    if (!targetCat) return;
    moveCategoryCol(cat, targetCat, currentCats);
  };

  const openTaskContextMenu = (event: React.MouseEvent, task: ProjectTask) => {
    event.preventDefault();
    event.stopPropagation();
    setProjectCtxMenu(null);
    setCtxMenu({ task, x: event.clientX, y: event.clientY });
  };
  const openProjectContextMenu = (event: React.MouseEvent, project: ProjectTask) => {
    event.preventDefault();
    event.stopPropagation();
    setCtxMenu(null);
    setProjectCtxMenu({ project, x: event.clientX, y: event.clientY });
  };

  const quickCopyTask = async (task: ProjectTask) => {
    const created = await create("projects", duplicatePayloadFromTask(task));
    if (!created) return;
    void fetchBody("projects", task.id).then((body) => {
      if (body?.text?.trim()) void saveBody("projects", created.id, body.text);
    });
    notify(`‘${created.title}’을(를) 복사했습니다`, "success");
  };

  const editCopyTask = (task: ProjectTask) => {
    const copyDraft = copyDraftFromTask(task);
    if (projectId !== null) setTaskId(null);
    openQuickCreate({ ...copyDraft, tab: "task" });
  };
  /** A39: 프로젝트 탭의 `일정` 카드 서랍과, 그 안에서 열리는 일정 상세. */
  const [scheduleOpen, setScheduleOpen] = useState(false);
  const [eventId, setEventId] = useState<string | null>(null);
  // A30: 새 할 일·프로젝트 창은 앱 공통 플로팅 창(ui 상태)에서 열어, 뒤 화면을 보거나 탭을 옮겨도 유지됩니다.
  const [routineId, setRoutineId] = useState<string | null>(null);
  /** A24: 우선순위 탭에만 걸리는 기간 — 다른 보기를 다녀와도 이 화면에서만 유지됩니다. */
  const [priorityRange, setPriorityRange] = useState<{ from: string; to: string }>({ from: "", to: "" });
  const [quickTitle, setQuickTitle] = useState("");
  const [quickCategory, setQuickCategory] = useState<TaskCategory>("개인");
  const [busy, setBusy] = useState(false);
  /** A41: 카드 자체를 끌고 있는 동안 — 빈 칸을 눈에 보이게 합니다. */
  const [cardDragging, setCardDragging] = useState<string | null>(null);
  /**
   * A4: the open detail registers its save-and-validate step here, so tapping another
   * task in the right list stores what changed before the centre swaps.
   */
  const flushRef = useRef<(() => Promise<boolean>) | null>(null);
  const registerFlush = (flush: (() => Promise<boolean>) | null) => {
    flushRef.current = flush;
  };

  const openTask = async (id: string) => {
    if (id === taskId) return;
    if (flushRef.current) {
      const ok = await flushRef.current();
      if (!ok) return;
    }
    setTaskId(id);
  };

  useEffect(() => {
    if (!focus) return;
    if (focus.resource === "projects") {
      const item = data.projects.find((task) => task.id === focus.id);
      if (item) {
        if (item.kind === "프로젝트") setProjectId(item.id);
        else void openTask(item.id);
      }
    }
    if (focus.resource === "routines") setRoutineId(focus.id);
    clearFocus();
  }, [focus, data.projects, clearFocus]);

  useEffect(() => {
    if (mode !== "now" && mode !== "all" && mode !== "custom") setQuickCategory(categoryNameOf(mode) as TaskCategory);
  }, [mode]);

  useTabReset("projects", () => {
    /* A122: 재탭(더블탭) — 같은 탭을 다시 누르면 진행 ↔ D-day 토글,
       전체·열린 서랍·편집창을 정리합니다. */
    setView(nextRetapView("projects", view) as ProjectView, { replace: true });
    setMode("all");
    setProjectId(null);
    setTaskId(null);
    setRoutineId(null);
    setQuickTitle("");
    setScheduleOpen(false);
    setEventId(null);
  });

  /**
   * A6/A7: projects in History leave the working list, NOW and the new-task choices.
   * A7: 미완료 묶음 → 완료 묶음, oldest first inside each group; `sort` wins when set.
   */
  const projects = useMemo(() => {
    const list = data.projects.filter(
      (task) =>
        task.kind === "프로젝트" &&
        !task.trash &&
        !task.history &&
        (!settings.nowOnly || !task.hidden) &&
        matchesMode(mode, task, task.category),
    );
    const done = (task: ProjectTask) => task.status === "완료" || task.status === "취소";
    return [...list].sort((a, b) => {
      if (done(a) !== done(b)) return done(a) ? 1 : -1;
      if (a.sort !== null && b.sort !== null && a.sort !== b.sort) return a.sort - b.sort;
      if (a.sort !== null && b.sort === null) return -1;
      if (a.sort === null && b.sort !== null) return 1;
      return (a.createdAt || "").localeCompare(b.createdAt || "");
    });
  }, [data.projects, mode, settings.nowOnly]);
  const hiddenProjectIds = useMemo(
    () => data.projects.filter((project) => project.kind === "프로젝트" && project.hidden).map((project) => project.id),
    [data.projects],
  );
  const tasks = useMemo(
    () =>
      data.projects.filter(
        (task) =>
          task.kind === "할 일" &&
          (!settings.nowOnly || (!task.hidden && !task.projectIds.some((id) => hiddenProjectIds.includes(id)))) &&
          matchesMode(mode, task, task.category),
      ),
    [data.projects, mode, settings.nowOnly, hiddenProjectIds],
  );
  const routines = useMemo(
    () =>
      data.routines.filter(
        (routine) =>
          routine.kind === "루틴" &&
          !routine.history &&
          (!settings.nowOnly || !routine.hidden) &&
          matchesMode(mode, routine, routine.category),
      ),
    [data.routines, mode, settings.nowOnly],
  );

  /**
   * A27: 루틴은 분류별로 카드를 나누지 않고, 지금 필터를 통과한 전체 목록을 순서대로
   * 세 개씩 묶어 카드로 보여 줍니다 — 네 번째 루틴부터 잘려 보이지 않게.
   */
  const orderedRoutines = useMemo(
    () =>
      [...routines].sort(
        (a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.createdAt.localeCompare(b.createdAt),
      ),
    [routines],
  );
  const routineChunks = useMemo(() => {
    const chunks: Routine[][] = [];
    for (let i = 0; i < orderedRoutines.length; i += ROUTINES_PER_CARD) {
      chunks.push(orderedRoutines.slice(i, i + ROUTINES_PER_CARD));
    }
    return chunks;
  }, [orderedRoutines]);

  /** A41: 지금 있는 카드의 키 — 일정 하나(켜져 있을 때), 프로젝트마다 하나, 루틴 묶음마다 하나. */
  const cardKeys = useMemo(
    () => [
      ...(settings.showScheduleCard ? ["schedule"] : []),
      ...projects.map((project) => `p:${project.id}`),
      ...routineChunks.map((_, index) => `r:${index}`),
    ],
    [settings.showScheduleCard, projects, routineChunks],
  );
  /** 카드가 모자라지 않을 만큼의 줄 — 저장한 줄이 더 많으면 그대로 둡니다. */
  const rows = Math.max(layout.rows, Math.ceil((cardKeys.length + 1) / cols), 1);
  const slots = useMemo(() => buildSlots(layout.cells, rows, cols, cardKeys), [layout.cells, rows, cols, cardKeys]);
  /** 마지막 줄이 통째로 비었는지 — `빈 줄 접기`를 보여 줄지 정합니다. */
  const lastRowEmpty = slots.every((key, index) => index < (rows - 1) * cols || key === null);

  /** A41: 칸 수를 바꾸면 같은 줄·열에 최대한 남도록 옮겨 적습니다. */
  const pickCols = (next: SlotCols) => {
    if (next === layout.cols) return;
    const nextRows = Math.max(layout.rows, Math.ceil((cardKeys.length + 1) / next));
    saveLayout({ cols: next, rows: nextRows, cells: remapCells(layout.cells, layout.cols, next) });
    notify(`${next}칸 보기로 했습니다`);
  };

  /** A41: 한 줄 더 — 빈 줄까지 원하는 만큼 늘려 카드를 내려 놓을 수 있습니다. */
  const addRow = () => {
    saveLayout({ ...layout, rows: rows + 1 });
    notify("카드 줄을 하나 더했습니다");
  };
  /** A41: 마지막 줄이 비어 있으면 접습니다. */
  const trimRow = () => {
    if (rows <= 1 || !lastRowEmpty) return;
    saveLayout({ ...layout, rows: rows - 1 });
    notify("빈 줄을 접었습니다");
  };

  const openTasks = tasks.filter((task) => !task.trash && task.status !== "완료" && task.status !== "취소" && !task.history);
  /**
   * A36: index 카드도 프로젝트 카드와 같은 규격으로 — 같은 정렬(남은 일은 날짜순, 기록은 최근 것부터)을
   * 거친 목록에서 남은 할 일과 완료한 할 일을 나눕니다. 히스토리로 보낸 항목은 index 몫이 아닙니다.
   */
  const indexChildren = sortProjectTaskList(
    tasks.filter((task) => !task.trash && !task.history && task.projectIds.length === 0),
    settings.projectTaskOrder,
  );
  const indexOpen = indexChildren.filter((task) => task.status !== "완료" && task.status !== "취소");
  /** A40: 완료와 취소는 함께 '기록' 영역에 — 끝낸 날(없으면 취소한 날·최근 수정) 순서. */
  const indexCompleted = indexChildren
    .filter((task) => task.status === "완료" || task.status === "취소")
    .sort((a, b) => (finishedAt(b) ?? "").localeCompare(finishedAt(a) ?? ""));
  /** A36: '완료 보기'를 켜면 index 카드도 완료한 할 일만 보여 줍니다(프로젝트 카드와 같게). */
  const indexDoneOnly = settings.showCompletedTasks;
  const indexPreview = indexDoneOnly ? indexCompleted : indexOpen;
  /** A19/A36: '최근 기록'은 토글과 상관없이 늘 보이고, 최근 두 개까지. */
  const indexRecent = indexDoneOnly ? [] : indexCompleted.slice(0, RECENT_LOG_MAX);
  const projectCount = data.projects.filter((task) => task.kind === "프로젝트" && !task.trash && task.status !== "완료" && task.status !== "취소").length;

  /**
   * A38: index 카드도 프로젝트 카드처럼 누르면 서랍이 열립니다. 카드 안의 체크박스·할 일 이름·
   * '+ 할 일' 입력창·최근 기록 같은 버튼과 입력은 그 일만 하고, 카드 열기로 번지지 않습니다.
   */
  const openIndexDrawerFromCard = (event: React.MouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest("button, a, input, textarea, select, label, form")) return;
    setProjectId(INDEX_DRAWER_ID);
  };

  /**
   * A40: 취소한 항목은 완료로 바꾸지 않습니다 — 누르면 그대로 두고, 되돌리기는 상세에서 합니다.
   * (완료 ↔ 미완료 토글은 예전 그대로.)
   */
  const toggleTask = (task: ProjectTask) => {
    if (task.status === "취소") return;
    const next = nextTaskStatus(task.status, settings.taskTwoClickDone);
    void update("projects", task.id, {
      status: next,
      doneAt: next === "완료" ? doneDateFor(task) : null,
    });
  };

  /** A39/A40: 일정 카드·서랍에서 한 번 눌러 완료/해제. 취소한 일정은 그대로 둡니다. */
  const toggleEventDone = (event: CalendarEvent) => {
    if (event.canceled) return;
    void update("calendar", event.id, { done: !event.done });
  };

  /** A39: `+ 일정` 빠른 입력 — 오늘 종일 일정으로 담고, 분류는 기본 '개인'. */
  const createEventQuick = async (title: string) => {
    await create("calendar", { title, kind: "일정", category: "개인", date: today, allDay: true });
  };

  /** A39: 서랍에서 담는 일정 — 서랍의 분류 필터를 그대로 따릅니다. */
  const createEventInDrawer = async (title: string, category: string) => {
    await create("calendar", { title, kind: "일정", category, date: today, allDay: true });
  };

  /**
   * A41: 카드 자체를 끌어 격자 칸(슬롯)으로 옮깁니다. 카드는 dnd 의 포인터 시스템을 함께 써서
   * 마우스·손가락 모두 같은 방식으로 옮깁니다(HTML5 드래그는 손가락에서 동작하지 않습니다).
   * index 카드는 1행 1열에 고정이라 끌지 않고, 빈 칸이든 카드가 있는 칸이든 그 자리로 갑니다.
   * 카드가 있는 칸에 놓으면 두 카드의 자리를 맞바꿉니다.
   */
  const moveCard = (dragKey: string, targetSlot: number) => {
    if (targetSlot <= INDEX_SLOT || targetSlot >= slots.length) return;
    const from = slots.indexOf(dragKey);
    const occupant = slots[targetSlot] ?? null;
    if (from === targetSlot || occupant === dragKey) return;
    const cells = { ...layout.cells };
    cells[dragKey] = targetSlot;
    if (occupant && occupant !== "index") cells[occupant] = from > 0 ? from : targetSlot;
    saveLayout({ cols: layout.cols, rows: Math.max(layout.rows, rows), cells });
    if (occupant) notify(`${cardLabelOf(dragKey)} 카드와 ${cardLabelOf(occupant)} 카드의 자리를 바꿨습니다`);
    else notify(`${cardLabelOf(dragKey)} 카드를 ${Math.floor(targetSlot / cols) + 1}줄 ${(targetSlot % cols) + 1}칸으로 옮겼습니다`);
  };

  const cardLabelOf = (key: string) => {
    if (key === "schedule") return "일정";
    if (key.startsWith("p:")) return projects.find((project) => project.id === key.slice(2))?.title ?? "프로젝트";
    if (key.startsWith("r:")) return "루틴";
    return "카드";
  };

  /** 카드 안의 버튼·체크박스·할 일 줄은 각자 할 일을 하도록 카드 끌기에서 뺍니다. */
  const startCardDrag = (key: string) => (event: React.PointerEvent<HTMLElement>) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest("input, textarea, select, label, form, a, [data-task-id], [data-schedule-event], [data-routine-row], [data-routine-day], [data-routine-now], [data-nodrag]")) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    /** 끌고 있는 카드가 놓일 칸 — 빈 칸이면 그 칸, 카드 위면 그 카드의 칸입니다. */
    const slotOfTarget = (dropTarget: { zone: string; data: Record<string, string> }): number | null => {
      if (dropTarget.zone === "card-slot") {
        const value = Number(dropTarget.data.slot ?? "");
        return Number.isFinite(value) ? value : null;
      }
      let targetKey: string | null = null;
      if (dropTarget.zone === "schedule-card") targetKey = "schedule";
      else if (dropTarget.zone === "routine-card") targetKey = `r:${dropTarget.data.routineCard ?? ""}`;
      else if (dropTarget.zone === "project-card" && dropTarget.data.project && dropTarget.data.project !== "index") {
        targetKey = `p:${dropTarget.data.project}`;
      }
      if (!targetKey) return null;
      const at = slots.indexOf(targetKey);
      return at < 0 ? null : at;
    };
    dnd.start(
      event,
      { kind: "card", id: key, label: cardLabelOf(key) },
      (dropTarget) => {
        setCardDragging(null);
        if (!dropTarget) return;
        const targetSlot = slotOfTarget(dropTarget);
        if (targetSlot === null) return;
        moveCard(key, targetSlot);
      },
      {
        skipZones: ["routine-row"],
        onStart: () => setCardDragging(key),
        onEnd: () => setCardDragging(null),
        getHint: (dropTarget) => {
          const targetSlot = slotOfTarget(dropTarget);
          if (targetSlot === null) return null;
          if (targetSlot === INDEX_SLOT) return null;
          return `${Math.floor(targetSlot / cols) + 1}줄 ${(targetSlot % cols) + 1}칸으로 옮기기`;
        },
      },
    );
  };

  /**
   * A25: 카드 사이로 할 일을 끌어 옮깁니다 — 드롭한 카드의 프로젝트로 바로 바뀌고,
   * index 카드에 놓으면 분류 없음(projectIds 빈 값)으로 돌아갑니다.
   * store 의 update 가 먼저 화면을 바꾸고 PATCH 하며, 실패하면 원래 값으로 되돌리고 알립니다.
   */
  const moveTaskToCard = (taskId: string, project: ProjectTask | null) => {
    const task = data.projects.find((item) => item.id === taskId);
    if (!task || task.kind !== "할 일") return;
    const targetIds = project ? [project.id] : [];
    const currentIds = task.projectIds ?? [];
    if (currentIds.length === targetIds.length && currentIds.every((id, index) => id === targetIds[index])) return;
    void update("projects", taskId, {
      projectIds: targetIds,
      // 프로젝트의 분류를 따라가면 카드 색·필터가 어긋나지 않습니다(index 로 뺄 때는 그대로).
      ...(project ? { category: project.category } : {}),
    });
  };

  /** 드롭 대상 카드 강조 — 카드 안 자식 사이를 오갈 때 깜빡이지 않게 깊이를 셉니다. */
  const dnd = useDnd();
  /** A39: 일정 ↔ 할 일 변환(다른 DB 로 새로 만든 뒤 원래 항목 정리). */
  const { eventToTask, taskToEvent } = useConvert();

  /** 카드에 놓일 때 안내에 쓰는 이름 — index 카드는 그대로 `index`. */
  const projectTitleOf = (key: string | undefined | null) => {
    if (!key || key === "index") return "index";
    return projects.find((project) => project.id === key)?.title ?? "index";
  };

  /** 일정 카드 안의 일정을 프로젝트 카드에 놓으면 그 프로젝트의 할 일로 바꿉니다. */
  const dropEventOnCard = (droppedId: string, key: string | undefined | null) => {
    void eventToTask(droppedId, { projectId: key && key !== "index" ? key : null });
  };

  /** 할 일을 일정 카드에 놓으면 캘린더 일정으로 바꿉니다(정해 둔 날짜·시각 유지). */
  const dropTaskOnSchedule = (droppedId: string) => {
    const task = data.projects.find((item) => item.id === droppedId);
    void taskToEvent(droppedId, { date: task?.date ?? todayISO() });
  };

  /**
   * A39: 카드 사이 드래그를 손가락(모바일)에서도 할 수 있게 dnd.tsx 의 포인터/터치 시스템을
   * 씁니다. 마우스는 기존 HTML5 드래그가 그대로 맡고, 여기서는 손가락·펜만 시작합니다
   * (둘 다 시작하면 한 번의 끌기가 두 번 처리될 수 있습니다).
   */
  const startTaskPointerDrag = (pointerEvent: React.PointerEvent<HTMLElement>, task: ProjectTask) => {
    if (pointerEvent.pointerType === "mouse") return;
    dnd.start(
      pointerEvent,
      { kind: "task", id: task.id, label: task.title },
      (target) => {
        if (!target) return;
        if (target.zone === "schedule-card") {
          dropTaskOnSchedule(task.id);
          return;
        }
        if (target.zone === "quadrant") {
          const urgent = target.data.urgent === "true";
          const important = target.data.important === "true";
          if (task.urgent === urgent && task.important === important) return;
          void update("projects", task.id, { urgent, important });
          return;
        }
        if (target.zone === "project-card") {
          const key = target.data.project;
          if (!key || key === "index") {
            moveTaskToCard(task.id, null);
            return;
          }
          const project = projects.find((item) => item.id === key);
          if (project) moveTaskToCard(task.id, project);
        }
      },
      {
        getHint: (target) => {
          if (target.zone === "schedule-card") return "일정으로 옮기기";
          if (target.zone === "quadrant") {
            return `${quadrantLabelOf(target.data.urgent === "true", target.data.important === "true")} 칸으로 옮기기`;
          }
          if (target.zone === "project-card") return `${projectTitleOf(target.data.project)}로 옮기기`;
          return null;
        },
      },
    );
  };

  const startEventPointerDrag = (pointerEvent: React.PointerEvent<HTMLElement>, event: CalendarEvent) => {
    if (pointerEvent.pointerType === "mouse") return;
    dnd.start(
      pointerEvent,
      { kind: "event", id: event.id, label: event.title },
      (target) => {
        if (!target) return;
        if (target.zone === "project-card") dropEventOnCard(event.id, target.data.project);
      },
      {
        getHint: (target) =>
          target.zone === "project-card" ? `${projectTitleOf(target.data.project)} 할 일로 옮기기` : null,
      },
    );
  };

  const dragDepth = useRef(0);
  const [dropCard, setDropCard] = useState<string | null>(null);
  /** A45: 서래 안 할 일을 끄는 동안 서래·배경을 감춥니다. */
  const [drawerDragHidden, setDrawerDragHidden] = useState(false);
  const clearDrop = () => {
    dragDepth.current = 0;
    setDropCard(null);
  };
  const dropProps = (
    key: string,
    taskDrop: (taskId: string) => void,
    projectDrop?: (event: React.DragEvent<HTMLElement>) => void,
    /** A39: 일정 카드에서 끌어온 일정을 이 카드에 놓으면 그 프로젝트의 할 일이 됩니다. */
    eventDrop?: (droppedId: string) => void,
  ) => ({
    onDragEnter: (event: React.DragEvent<HTMLElement>) => {
      const types = event.dataTransfer.types;
      if (!types.includes("text/diary-task") && !(eventDrop && types.includes("text/diary-event"))) return;
      dragDepth.current += 1;
      setDropCard(key);
    },
    onDragOver: (event: React.DragEvent<HTMLElement>) => {
      const types = event.dataTransfer.types;
      // preventDefault 없이는 브라우저가 drop 을 보내지 않습니다(프로젝트 순서 변경 드롭도 여기로).
      if (!types.includes("text/diary-task") && !types.includes("text/diary-project") && !(eventDrop && types.includes("text/diary-event"))) return;
      event.preventDefault();
      if (!types.includes("text/diary-task") && !(eventDrop && types.includes("text/diary-event"))) return;
      event.dataTransfer.dropEffect = "move";
      if (dropCard !== key) setDropCard(key);
    },
    onDragLeave: (event: React.DragEvent<HTMLElement>) => {
      const types = event.dataTransfer.types;
      if (!types.includes("text/diary-task") && !(eventDrop && types.includes("text/diary-event"))) return;
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setDropCard((current) => (current === key ? null : current));
    },
    onDrop: (event: React.DragEvent<HTMLElement>) => {
      const droppedTask = event.dataTransfer.getData("text/diary-task");
      const droppedEvent = eventDrop ? event.dataTransfer.getData("text/diary-event") : "";
      clearDrop();
      if (droppedTask) {
        event.preventDefault();
        event.stopPropagation();
        taskDrop(droppedTask);
        return;
      }
      if (droppedEvent) {
        event.preventDefault();
        event.stopPropagation();
        eventDrop?.(droppedEvent);
        return;
      }
      projectDrop?.(event);
    },
    onDragEnd: clearDrop,
  });

  /**
   * A39: `일정` 카드는 할 일을 받아 일정으로 바꿉니다(마우스 = HTML5, 손가락 = dnd.tsx).
   * 카드 안의 일정을 다시 자기 위에 놓는 것은 아무 것도 바꾸지 않습니다.
   */
  const scheduleDropProps = {
    onDragEnter: (event: React.DragEvent<HTMLElement>) => {
      if (!event.dataTransfer.types.includes("text/diary-task")) return;
      dragDepth.current += 1;
      setDropCard("schedule");
    },
    onDragOver: (event: React.DragEvent<HTMLElement>) => {
      if (!event.dataTransfer.types.includes("text/diary-task")) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = "move";
      if (dropCard !== "schedule") setDropCard("schedule");
    },
    onDragLeave: (event: React.DragEvent<HTMLElement>) => {
      if (!event.dataTransfer.types.includes("text/diary-task")) return;
      dragDepth.current = Math.max(0, dragDepth.current - 1);
      if (dragDepth.current === 0) setDropCard((current) => (current === "schedule" ? null : current));
    },
    onDrop: (event: React.DragEvent<HTMLElement>) => {
      const droppedTask = event.dataTransfer.getData("text/diary-task");
      clearDrop();
      if (!droppedTask) return;
      event.preventDefault();
      event.stopPropagation();
      dropTaskOnSchedule(droppedTask);
    },
    onDragEnd: clearDrop,
  };

  /** A27: 루틴 순서 변경도 카드 경계를 넘어 전체 목록 기준으로 `sort` 를 다시 적습니다. */
  const reorderRoutines = (dragId: string, targetId: string) => {
    if (!dragId || !targetId || dragId === targetId) return;
    const ids = orderedRoutines.map((routine) => routine.id);
    const from = ids.indexOf(dragId);
    const to = ids.indexOf(targetId);
    if (from < 0 || to < 0) return;
    ids.splice(from, 1);
    ids.splice(to, 0, dragId);
    ids.forEach((routineId, position) => {
      const routine = orderedRoutines.find((item) => item.id === routineId);
      if (routine && routine.sort !== (position + 1) * 10) {
        void update("routines", routineId, { sort: (position + 1) * 10 });
      }
    });
  };

  /** A142: 개별 루틴 줄을 마우스·손가락 모두 같은 dnd 포인터 시스템으로 끌어 순서를 바꿉니다. */
  const startRoutinePointerDrag = (event: React.PointerEvent<HTMLElement>, routine: Routine) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest("input, textarea, select, label, form, a, [data-routine-day], [data-routine-now], [data-routine-edit], [data-nodrag]")) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    dnd.start(
      event,
      { kind: "routine", id: routine.id, label: routine.title },
      (dropTarget) => {
        if (!dropTarget || dropTarget.zone !== "routine-row") return;
        const targetId = dropTarget.data.routine;
        if (!targetId || targetId === routine.id) return;
        reorderRoutines(routine.id, targetId);
      },
      {
        skipZones: ["routine-card", "card-slot", "project-card", "schedule-card"],
        getHint: (dropTarget) => {
          if (dropTarget.zone !== "routine-row") return null;
          const targetId = dropTarget.data.routine;
          if (!targetId || targetId === routine.id) return null;
          return "여기 위치로 루틴 순서 바꾸기";
        },
      },
    );
  };

  const addQuick = async () => {
    if (!quickTitle.trim() || busy) return;
    setBusy(true);
    await create("projects", {
      title: quickTitle.trim(),
      kind: "할 일",
      category: quickCategory,
      status: "미완료",
      date: todayISO(),
    });
    setQuickTitle("");
    setBusy(false);
  };

  /**
   * A41: 칸 하나에 놓일 카드 — 일정·프로젝트·루틴 카드를 키로 그립니다.
   * 빈 칸은 놓을 자리만 만들고, index 카드는 1행 1열에 고정입니다.
   */
  const renderCard = (key: string) => {
              if (key === "schedule") {
                return (
                  <ScheduleCard
                    key="schedule"
                    events={data.calendar}
                    nowOnly={settings.nowOnly}
                    showCompleted={settings.showCompletedTasks}
                    previewCount={settings.projectTaskPreview}
                    highlight={dropCard === "schedule"}
                    open={scheduleOpen}
                    dropProps={scheduleDropProps}
                    onOpenDrawer={() => setScheduleOpen(true)}
                    onOpenEvent={(id) => setEventId(id)}
                    onToggleDone={toggleEventDone}
                    onCreate={(title) => void createEventQuick(title)}
                    onPointerDragStart={startEventPointerDrag}
                    onCardPointerDown={startCardDrag("schedule")}
                    onDragStartEvent={(dragEvent, item) => {
                      dragEvent.dataTransfer.setData("text/diary-event", item.id);
                      dragEvent.dataTransfer.effectAllowed = "move";
                    }}
                  />
                );
              }
              if (key.startsWith("p:")) {
                const project = projects.find((item) => item.id === key.slice(2));
                if (!project) return null;
                return (
                  <ProjectCard
                    key={key}
                    project={project}
                    tasks={tasks}
                    records={data.binder}
                    taskSort={taskSort}
                    onOpenProject={setProjectId}
                    onOpenTask={(id) => void openTask(id)}
                    onToggleTask={toggleTask}
                    onCreateTask={(target) =>
                      openQuickCreate({ tab: "task", kind: "할 일", category: target.category, projectId: target.id })
                    }
                    onTaskContextMenu={openTaskContextMenu}
                    onCardContextMenu={openProjectContextMenu}
                    onPointerDragStart={startTaskPointerDrag}
                    onCardPointerDown={startCardDrag(key)}
                    drag={{
                      highlight: dropCard === project.id,
                      ...dropProps(
                        project.id,
                        (taskId) => moveTaskToCard(taskId, project),
                        undefined,
                        (droppedId) => dropEventOnCard(droppedId, project.id),
                      ),
                    }}
                  />
                );
              }
              if (key.startsWith("r:")) {
                const chunkIndex = Number(key.slice(2));
                const chunk = routineChunks[chunkIndex];
                if (!chunk || chunk.length === 0) return null;
                const first = chunkIndex * ROUTINES_PER_CARD + 1;
                const last = first + chunk.length - 1;
                return (
                  <RoutineCard
                    key={key}
                    chunkIndex={chunkIndex}
                    chunk={chunk}
                    first={first}
                    last={last}
                    total={orderedRoutines.length}
                    totalChunks={routineChunks.length}
                    routines={data.routines}
                    weekStartsOn={settings.weekStartsOn}
                    onCardPointerDown={startCardDrag(key)}
                    onRoutinePointerDragStart={startRoutinePointerDrag}
                    onOpenRoutine={setRoutineId}
                    onCount={(routine, date, count) => void setRoutineCount(routine, date, count)}
                    onToggleNow={(routine) => {
                      writeRoutineNow(routine.id, !routine.hidden);
                      void update("routines", routine.id, { hidden: !routine.hidden });
                    }}
                    onCreate={() => openQuickCreate({ tab: "routine" })}
                  />
                );
              }
    return null;
  };

  const startCategoryCardPointerDrag = (pointerEvent: React.PointerEvent<HTMLElement>, project: ProjectTask) => {
    if (pointerEvent.pointerType === "mouse") return;
    const target = pointerEvent.target as HTMLElement | null;
    if (target?.closest("button, input, textarea, select, form, [data-task-drag]")) return;
    dnd.start(
      pointerEvent,
      { kind: "project-card", id: project.id, label: project.title },
      (dropTarget) => {
        if (!dropTarget || dropTarget.zone !== "category-col") return;
        const nextCat = dropTarget.data.category;
        if (nextCat && nextCat !== project.category) {
          void update("projects", project.id, { category: nextCat });
          notify(`‘${project.title}’을(를) ${nextCat} 분류로 옮겼습니다`, "success");
        }
      },
      {
        getHint: (dropTarget) =>
          dropTarget.zone === "category-col" && dropTarget.data.category
            ? `${dropTarget.data.category} 분류로 옮기기`
            : null,
      },
    );
  };

  const startCategoryColPointerDrag = (
    pointerEvent: React.PointerEvent<HTMLElement>,
    cat: string,
    currentCats: string[],
  ) => {
    if (pointerEvent.pointerType === "mouse") return;
    const target = pointerEvent.target as HTMLElement | null;
    if (target?.closest("button, input, textarea, select, a")) return;
    dnd.start(
      pointerEvent,
      { kind: "category-col", id: cat, label: `${cat} 분류` },
      (dropTarget) => {
        setDraggingCatCol(null);
        setDropCatCol(null);
        if (!dropTarget || dropTarget.zone !== "category-col") return;
        const targetCat = dropTarget.data.category;
        if (targetCat && targetCat !== cat) {
          moveCategoryCol(cat, targetCat, currentCats);
        }
      },
      {
        onStart: () => setDraggingCatCol(cat),
        onEnd: () => {
          setDraggingCatCol(null);
          setDropCatCol(null);
        },
        getHint: (dropTarget) =>
          dropTarget.zone === "category-col" && dropTarget.data.category && dropTarget.data.category !== cat
            ? `‘${dropTarget.data.category}’ 위치로 이동`
            : null,
      },
    );
  };

  const indexCardNode = (
    <article
      data-drop-card="index"
      data-index-card
      data-drop-zone="project-card"
      data-drop-project="index"
      {...dropProps("index", (taskId) => moveTaskToCard(taskId, null), undefined, (droppedId) => dropEventOnCard(droppedId, "index"))}
      onClick={openIndexDrawerFromCard}
      className={cn(
        "flex min-h-[10rem] cursor-pointer flex-col rounded-2xl border-[3px] bg-white px-3.5 py-3 shadow-soft transition",
        dropCard === "index" ? "border-ink-400 bg-paper-200/60 ring-2 ring-ink-200" : "border-ink-300/65 hover:border-ink-400/80",
      )}
    >
      <header className="flex items-start gap-2">
        <button
          type="button"
          onClick={() => setProjectId(INDEX_DRAWER_ID)}
          className="flex min-w-0 flex-1 items-start gap-2 text-left"
          aria-label="Inbox 열기"
        >
          <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-paper-200 text-ink-500">
            <InboxIcon size={14} />
          </span>
          <span className="min-w-0 flex-1">
            {/* A105(RowDay): 프로젝트 미지정 할 일을 모아 보는 Inbox 카드로 읽히게 제목을 명시합니다. */}
            <span className="block truncate text-[calc(17px*var(--fs))] font-semibold tracking-tight text-ink-900">
              Inbox
            </span>
            <InlineSubtitle
              cardKey="index"
              fallback="분류하지 않은 할 일"
              className="text-[calc(13.5px*var(--fs))] text-ink-500"
            />
          </span>
        </button>
        <button
          type="button"
          onClick={() => setProjectId(INDEX_DRAWER_ID)}
          className="flex-none text-ink-300 transition hover:text-ink-600"
          aria-label="Inbox 상세 열기"
        >
          <ChevronRightIcon size={15} />
        </button>
      </header>
      <p className="mt-1.5 text-[calc(14px*var(--fs))] text-ink-500">
        {indexDoneOnly ? `완료·취소한 할 일 ${indexCompleted.length}` : `남은 할 일 ${indexOpen.length}`}
      </p>
      <ul className="mt-1 space-y-1.5">
        {(indexExpanded ? indexPreview : indexPreview.slice(0, CARD_OPEN_PREVIEW)).map((task) => (
          <TaskLine
            key={task.id}
            task={task}
            onToggle={() => toggleTask(task)}
            onOpenDrawer={() => setProjectId(INDEX_DRAWER_ID)}
            onEdit={() => void openTask(task.id)}
            onContextMenu={(event) => openTaskContextMenu(event, task)}
            onPointerDragStart={startTaskPointerDrag}
          />
        ))}
        {indexPreview.length === 0 ? (
          <li className="text-[calc(14px*var(--fs))] text-ink-300">
            {indexDoneOnly ? "완료한 할 일이 아직 없어요." : "분류 없이 둔 할 일이 아직 없어요."}
          </li>
        ) : null}
        {indexPreview.length > CARD_OPEN_PREVIEW ? (
          <li>
            <button
              type="button"
              onClick={() => setIndexExpanded((cur) => !cur)}
              aria-expanded={indexExpanded}
              className="pl-[1.375rem] text-[calc(13.5px*var(--fs))] text-ink-500 transition hover:text-ink-700"
            >
              {indexExpanded ? "접기" : `+${indexPreview.length - CARD_OPEN_PREVIEW}개 더 보기`}
            </button>
          </li>
        ) : null}
      </ul>
      <RecentLog
        logKey="index"
        tasks={indexRecent}
        onOpenDrawer={() => setProjectId(INDEX_DRAWER_ID)}
        onEdit={(id) => void openTask(id)}
        onContextMenu={openTaskContextMenu}
      />
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void addQuick();
        }}
        className="mt-auto pt-2"
      >
        <input
          value={quickTitle}
          onChange={(event) => setQuickTitle(event.target.value)}
          placeholder="+ 할 일"
          className="w-full rounded-lg bg-paper-200/70 px-2 py-1 text-[calc(14px*var(--fs))] text-ink-900 placeholder:text-ink-400 focus:bg-paper-200 focus:outline-none"
        />
      </form>
    </article>
  );

  return (
    <div className="min-w-0 max-w-full overflow-x-clip pb-32">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="order-1 min-w-0">
          <p className="text-[calc(13.5px*var(--fs))] text-ink-400">
            진행 {projectCount} · 남은 할 일 {openTasks.length}
          </p>
          <h1 className="mt-1.5 text-[calc(20px*var(--fs))] font-semibold leading-none tracking-[-0.02em] text-ink-900 md:text-[calc(21px*var(--fs))]">프로젝트</h1>
        </div>

        {/* A119: 모바일(<sm) 1줄 오른쪽 — 분류 ▾ · 자물쇠 · ⋯ (나머지 도구는 2줄과 ⋯ 시트로) */}
        <div className="order-2 flex items-center gap-1.5 sm:hidden" data-projects-mobile-tools="true">
          <CalendarModeMenu
            mode={mode}
            onChange={setMode}
            categories={categoryOptions}
            onAddCategory={addCategory}
            onRemoveCategory={removeCategory}
          />
          <PrivacyModeButton />
          <button
            type="button"
            data-projects-more="true"
            aria-label="프로젝트 도구 더보기"
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen(true)}
            className="inline-flex h-7 w-7 flex-none items-center justify-center rounded-full border border-paper-300 bg-white text-[calc(15px*var(--fs))] font-semibold leading-none text-ink-700 transition hover:border-ink-400 hover:bg-paper-100"
          >
            ⋯
          </button>
        </div>

        {/* A98/A99: 데스크톱(sm+)은 현행 유지 — 바뀌는 도구는 왼쪽, 모든 탭에서 고정되는 버튼은 오른쪽에 한 줄로 */}
        <div className="order-2 hidden flex-col-reverse items-end gap-2 sm:flex sm:flex-row sm:flex-wrap sm:items-center sm:justify-end sm:gap-2.5">
          {view === "tracks" ? (
            <div className="flex flex-wrap items-center gap-2">
              {groupMode === "grid" ? (
                <div className="seg-track inline-flex" aria-label="카드 칸 수">
                  {([3, 4, 5] as const).map((option) => (
                    <button
                      key={option}
                      type="button"
                      onClick={() => pickCols(option)}
                      aria-pressed={cols === option}
                      className={cn("seg-item", cols === option && "seg-item-active")}
                    >
                      {option}칸
                    </button>
                  ))}
                </div>
              ) : null}

              {groupMode === "category" ? (
                <Switch
                  checked={hideEmptyCats}
                  onChange={toggleHideEmptyCats}
                  label="빈 분류 숨기기"
                >
                  빈 분류 숨김
                </Switch>
              ) : null}

              <select
                aria-label="할 일 정렬 기준"
                data-projects-task-sort="true"
                value={taskSort}
                onChange={(e) => pickTaskSort(e.target.value as CardTaskSort)}
                className="h-7 rounded-full border border-paper-300 bg-white px-2.5 text-[calc(12.5px*var(--fs))] font-medium text-ink-600 transition hover:border-ink-400"
              >
                <option value="default">정렬: 기본</option>
                <option value="date">정렬: 날짜순</option>
                <option value="due">정렬: 마감순</option>
                <option value="priority">정렬: 중요도순</option>
              </select>

              <div className="seg-track inline-flex" aria-label="프로젝트 배치">
                <button
                  type="button"
                  data-projects-group="grid"
                  onClick={() => pickGroupMode("grid")}
                  aria-pressed={groupMode === "grid"}
                  className={cn("seg-item", groupMode === "grid" && "seg-item-active")}
                >
                  격자
                </button>
                <button
                  type="button"
                  data-projects-group="category"
                  onClick={() => pickGroupMode("category")}
                  aria-pressed={groupMode === "category"}
                  className={cn("seg-item", groupMode === "category" && "seg-item-active")}
                >
                  분류별
                </button>
              </div>
            </div>
          ) : null}

          <div className="flex flex-none flex-wrap items-center gap-2.5">
            <div className="seg-track">
              {(
                [
                  { value: "tracks", label: "진행" },
                  { value: "priority", label: "우선순위" },
                  { value: "dday", label: "D-day" },
                  { value: "history", label: "기록" },
                ] as { value: ProjectView; label: string }[]
              ).map((item) => (
                <button
                  key={item.value}
                  type="button"
                  onClick={() => setView(item.value)}
                  className={cn("seg-item", view === item.value && "seg-item-active")}
                >
                  {item.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => openTrash("projects")}
              className="trash-btn inline-flex items-center gap-1 rounded-full px-2 py-1 text-[calc(14.5px*var(--fs))] text-ink-500 hover:bg-paper-200 hover:text-ink-800"
              aria-label="휴지통"
            >
              <TrashIcon size={13} /> 휴지통
            </button>

            {/* A63(B16): 켜면 `완료한 할 일만` 보이는 스위치라, 이름도 실제 동작에 맞춥니다. */}
            <Switch
              checked={settings.showCompletedTasks}
              onChange={(next) => setSetting("showCompletedTasks", next)}
              label="완료한 할 일만 보기"
            >
              완료한 일만
            </Switch>

            {/* A119: 눈 스위치는 자물쇠 버튼(탭=즉시 온오프)으로 통일했습니다 — 여기서는 제거 */}
            {/* A104(RowDay P2-3): 프라이버시 통합 자물쇠 — 고른 분류만 보기 + 숨긴 항목 가리기 */}
            <PrivacyModeButton />
          </div>
        </div>
      </div>

      <div className="order-3 mt-3 flex w-full items-center gap-1.5 sm:order-4">
        {/* A119: 모바일 2줄 — 보기 전환 … + 새 프로젝트 */}
        <div className="seg-track sm:hidden" aria-label="프로젝트 보기">
          {(
            [
              { value: "tracks", label: "진행" },
              { value: "priority", label: "우선순위" },
              { value: "dday", label: "D-day" },
              { value: "history", label: "기록" },
            ] as { value: ProjectView; label: string }[]
          ).map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => setView(item.value)}
              className={cn("seg-item", view === item.value && "seg-item-active")}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="hidden sm:block">
          <ModeChips
            mode={mode}
            onChange={setMode}
            categories={categoryOptions}
            onAddCategory={addCategory}
            onRemoveCategory={removeCategory}
          />
        </div>
        <div className="ml-auto flex items-center gap-1.5">
          <button
            type="button"
            data-projects-template-btn="true"
            onClick={() => setTemplateOpen(true)}
            className="hidden rounded-full border border-paper-300 bg-white px-3 py-1 text-[calc(14px*var(--fs))] font-medium text-ink-700 transition hover:border-ink-400 hover:bg-paper-100 sm:inline-flex"
          >
            템플릿
          </button>
          <button
            type="button"
            onClick={() => setProjectCreate({ category: quickCategory })}
            className="flex-none rounded-full bg-paper-200 px-3 py-1 text-[calc(15px*var(--fs))] font-medium text-ink-700 transition hover:bg-paper-300/70"
          >
            + 새 프로젝트
          </button>
        </div>
      </div>

      {/* A119: 모바일 ⋯ 시트 — 완료한 일만 · 정렬 · 격자/분류별 · 빈 분류 숨김 · 템플릿 · 휴지통 */}
      {moreOpen ? (
        <Modal open onClose={() => setMoreOpen(false)} title="프로젝트 도구" size="sm">
          <div className="space-y-3" data-projects-more-sheet="true">
            <Switch
              checked={settings.showCompletedTasks}
              onChange={(next) => setSetting("showCompletedTasks", next)}
              label="완료한 할 일만 보기"
            >
              완료한 일만
            </Switch>
            {view === "tracks" ? (
              <>
                <label className="flex items-center justify-between gap-2 rounded-xl border border-paper-300 bg-white px-3 py-2 text-[calc(14px*var(--fs))]">
                  <span className="flex-none whitespace-nowrap text-ink-500">할 일 정렬</span>
                  <select
                    aria-label="할 일 정렬 기준"
                    value={taskSort}
                    onChange={(e) => pickTaskSort(e.target.value as CardTaskSort)}
                    className="h-8 min-w-0 flex-1 rounded-lg border border-paper-300 bg-paper-50 px-2 text-[calc(14px*var(--fs))] font-medium text-ink-800"
                  >
                    <option value="default">기본</option>
                    <option value="date">날짜순</option>
                    <option value="due">마감순</option>
                    <option value="priority">중요도순</option>
                  </select>
                </label>
                <div className="flex items-center justify-between gap-2 rounded-xl border border-paper-300 bg-white px-3 py-2">
                  <span className="flex-none text-[calc(14px*var(--fs))] text-ink-500">배치</span>
                  <div className="seg-track inline-flex" aria-label="프로젝트 배치">
                    <button type="button" onClick={() => pickGroupMode("grid")} aria-pressed={groupMode === "grid"} className={cn("seg-item", groupMode === "grid" && "seg-item-active")}>
                      격자
                    </button>
                    <button type="button" onClick={() => pickGroupMode("category")} aria-pressed={groupMode === "category"} className={cn("seg-item", groupMode === "category" && "seg-item-active")}>
                      분류별
                    </button>
                  </div>
                </div>
                {groupMode === "category" ? (
                  <Switch checked={hideEmptyCats} onChange={toggleHideEmptyCats} label="빈 분류 숨기기">
                    빈 분류 숨김
                  </Switch>
                ) : null}
              </>
            ) : null}
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  setTemplateOpen(true);
                }}
                className="btn-outline btn-sm"
              >
                템플릿
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  openTrash("projects");
                }}
                className="btn-outline btn-sm"
              >
                <TrashIcon size={13} /> 휴지통
              </button>
            </div>
          </div>
        </Modal>
      ) : null}

      {view === "tracks" && groupMode === "category" ? (
        <div className="mt-4 overflow-x-auto pb-2" data-projects-category-board="true">
          <div className="flex flex-col gap-4 lg:flex-row lg:flex-wrap lg:items-start lg:gap-3 xl:flex-nowrap">
            {/* index + 일정 컬럼 */}
            <div className="flex min-w-0 flex-col gap-3 lg:w-[17rem] lg:flex-none">
              <div className="flex items-center gap-1.5 px-1">
                <span className="h-2 w-2 rounded-full bg-ink-400" aria-hidden="true" />
                <span className="text-[calc(14px*var(--fs))] font-semibold text-ink-700">Inbox</span>
              </div>
              {indexCardNode}
              {settings.showScheduleCard ? renderCard("schedule") : null}
            </div>

            {/* 분류별 세로 컬럼 (categoryOptions 밖의 옛 분류도 누락 없이 표시 + 루틴 카드 배치 + 열 순서 이동 + 터치 드래그) */}
            {(() => {
              const baseCats = mode === "all" || mode === "now" || mode === "custom" ? categoryOptions : [categoryNameOf(mode)];
              const extras =
                mode === "all" || mode === "custom"
                  ? Array.from(new Set(projects.map((p) => p.category).filter((c) => c && !baseCats.includes(c))))
                  : [];
              const allCats = sortCategoriesByOrder([...baseCats, ...extras]);
              const assignedRoutines = new Set<number>();
              const allColCards = allCats.map((cat) => {
                const catProjects = sortProjectsInCategory(
                  cat,
                  projects.filter((p) => p.category === cat),
                );
                const catRoutineIndices: number[] = [];
                routineChunks.forEach((chunk, idx) => {
                  if (assignedRoutines.has(idx)) return;
                  if (chunk[0]?.category === cat) {
                    catRoutineIndices.push(idx);
                    assignedRoutines.add(idx);
                  }
                });
                return { cat, catProjects, catRoutineIndices };
              });
              const nonEmptyCount = allColCards.filter((c) => c.catProjects.length > 0 || c.catRoutineIndices.length > 0).length;
              const shouldFilterEmpty = hideEmptyCats && (mode === "all" || mode === "custom") && nonEmptyCount > 0;
              const colCards = shouldFilterEmpty
                ? allColCards.filter((c) => c.catProjects.length > 0 || c.catRoutineIndices.length > 0)
                : allColCards;
              const hiddenEmptyCount = allColCards.length - colCards.length;
              const visibleCatNames = colCards.map((c) => c.cat);
              const unassignedRoutineIndices = routineChunks
                .map((_, idx) => idx)
                .filter((idx) => !assignedRoutines.has(idx));

              return (
                <>
                  {colCards.map(({ cat, catProjects, catRoutineIndices }, colIdx) => {
                    const catTone = categoryColor.toneOf(cat, taskTone(cat));
                    const isDropTarget = dropCatCol === cat && draggingCatCol !== cat;
                    const isDraggingThis = draggingCatCol === cat;
                    const canMoveLeft = colIdx > 0;
                    const canMoveRight = colIdx < colCards.length - 1;
                    return (
                      <div
                        key={cat}
                        data-projects-category-col={cat}
                        data-drop-zone="category-col"
                        data-drop-category={cat}
                        onDragOver={(event) => {
                          const isColDrag = event.dataTransfer.types.includes("text/diary-category-col");
                          const isProjDrag = event.dataTransfer.types.includes("text/diary-project");
                          if (!isColDrag && !isProjDrag) return;
                          event.preventDefault();
                          event.dataTransfer.dropEffect = "move";
                          if (dropCatCol !== cat) setDropCatCol(cat);
                        }}
                        onDragLeave={(event) => {
                          if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
                          if (dropCatCol === cat) setDropCatCol(null);
                        }}
                        onDrop={(event) => {
                          const draggedCat = event.dataTransfer.getData("text/diary-category-col");
                          if (draggedCat) {
                            event.preventDefault();
                            setDraggingCatCol(null);
                            setDropCatCol(null);
                            moveCategoryCol(draggedCat, cat, visibleCatNames);
                            return;
                          }
                          const pid = event.dataTransfer.getData("text/diary-project");
                          if (!pid) return;
                          event.preventDefault();
                          setDropCatCol(null);
                          const proj = projects.find((p) => p.id === pid);
                          if (proj && proj.category !== cat) {
                            void update("projects", proj.id, { category: cat });
                            notify(`‘${proj.title}’을(를) ${cat} 분류로 옮겼습니다`, "success");
                          }
                        }}
                        className={cn(
                          "group/catcol flex min-w-0 flex-col gap-3 rounded-2xl transition lg:w-[17rem] lg:flex-none",
                          isDraggingThis && "opacity-55",
                          isDropTarget && "bg-paper-100/80 ring-2 ring-ink-300/60 ring-offset-2 ring-offset-paper-50",
                        )}
                      >
                        <div
                          draggable={colCards.length > 1}
                          onPointerDown={(event) => {
                            if (colCards.length > 1) startCategoryColPointerDrag(event, cat, visibleCatNames);
                          }}
                          onDragStart={(event) => {
                            if (colCards.length <= 1) return;
                            event.dataTransfer.setData("text/diary-category-col", cat);
                            event.dataTransfer.effectAllowed = "move";
                            setDraggingCatCol(cat);
                          }}
                          onDragEnd={() => {
                            setDraggingCatCol(null);
                            setDropCatCol(null);
                          }}
                          title={colCards.length > 1 ? "끌거나 화살표로 분류 열 순서를 바꿀 수 있습니다" : undefined}
                          className={cn(
                            "flex items-center gap-1.5 rounded-lg px-1 py-0.5 transition",
                            colCards.length > 1 && "cursor-grab hover:bg-paper-200/70 active:cursor-grabbing",
                          )}
                        >
                          <span className={cn("h-2 w-2 flex-none rounded-full", catTone.dot)} aria-hidden="true" />
                          <span className="truncate text-[calc(14px*var(--fs))] font-semibold text-ink-700">{cat}</span>
                          <span className="text-[calc(12.5px*var(--fs))] tabular-nums text-ink-400">
                            {catProjects.length + catRoutineIndices.length}
                          </span>
                          {colCards.length > 1 ? (
                            <span className="ml-auto hidden items-center gap-0.5 transition sm:inline-flex sm:opacity-0 sm:group-hover/catcol:opacity-100 sm:focus-within:opacity-100">
                              <button
                                type="button"
                                disabled={!canMoveLeft}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  shiftCategoryCol(cat, -1, visibleCatNames);
                                }}
                                aria-label={`${cat} 열 왼쪽으로 이동`}
                                title="왼쪽으로 이동"
                                className="rounded px-1 py-0.5 text-[calc(11px*var(--fs))] leading-none text-ink-400 transition hover:bg-paper-200 hover:text-ink-700 disabled:opacity-25"
                              >
                                ←
                              </button>
                              <button
                                type="button"
                                disabled={!canMoveRight}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  shiftCategoryCol(cat, 1, visibleCatNames);
                                }}
                                aria-label={`${cat} 열 오른쪽으로 이동`}
                                title="오른쪽으로 이동"
                                className="rounded px-1 py-0.5 text-[calc(11px*var(--fs))] leading-none text-ink-400 transition hover:bg-paper-200 hover:text-ink-700 disabled:opacity-25"
                              >
                                →
                              </button>
                            </span>
                          ) : null}
                        </div>
                        {catProjects.length === 0 && catRoutineIndices.length === 0 ? (
                          <div className="rounded-2xl border border-dashed border-paper-300 px-3 py-6 text-center text-[calc(13.5px*var(--fs))] text-ink-300">
                            카드를 끌어 놓으세요
                          </div>
                        ) : (
                          <>
                            {catProjects.map((project, projIdx) => (
                              <div
                                key={project.id}
                                draggable
                                onPointerDown={(event) => startCategoryCardPointerDrag(event, project)}
                                onDragStart={(event) => {
                                  event.stopPropagation();
                                  event.dataTransfer.setData("text/diary-project", project.id);
                                  event.dataTransfer.effectAllowed = "move";
                                }}
                                className="group/pcard relative min-w-0 cursor-grab active:cursor-grabbing"
                              >
                                {catProjects.length > 1 ? (
                                  <div className="pointer-events-auto absolute -top-2.5 right-3 z-20 flex items-center gap-0.5 rounded-full border border-paper-300 bg-white px-1.5 py-0.5 opacity-100 shadow-sm transition sm:opacity-0 sm:group-hover/pcard:opacity-100 sm:focus-within:opacity-100">
                                    <button
                                      type="button"
                                      disabled={projIdx === 0}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        shiftProjectInCategory(cat, project.id, -1, catProjects);
                                      }}
                                      aria-label={`${project.title} 위로 이동`}
                                      title="위로 이동"
                                      className="rounded px-1 text-[calc(10.5px*var(--fs))] leading-none text-ink-500 hover:bg-paper-200 hover:text-ink-900 disabled:opacity-25"
                                    >
                                      ↑
                                    </button>
                                    <button
                                      type="button"
                                      disabled={projIdx === catProjects.length - 1}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        shiftProjectInCategory(cat, project.id, 1, catProjects);
                                      }}
                                      aria-label={`${project.title} 아래로 이동`}
                                      title="아래로 이동"
                                      className="rounded px-1 text-[calc(10.5px*var(--fs))] leading-none text-ink-500 hover:bg-paper-200 hover:text-ink-900 disabled:opacity-25"
                                    >
                                      ↓
                                    </button>
                                  </div>
                                ) : null}
                                {renderCard(`p:${project.id}`)}
                              </div>
                            ))}
                            {catRoutineIndices.map((idx) => (
                              <div key={`r:${idx}`} className="min-w-0">
                                {renderCard(`r:${idx}`)}
                              </div>
                            ))}
                          </>
                        )}
                      </div>
                    );
                  })}

                  {hiddenEmptyCount > 0 ? (
                    <div className="flex min-w-0 items-start pt-0.5 lg:flex-none">
                      <button
                        type="button"
                        onClick={() => toggleHideEmptyCats(false)}
                        className="whitespace-nowrap rounded-full border border-dashed border-paper-300 px-3 py-1.5 text-[calc(12.5px*var(--fs))] text-ink-400 transition hover:border-paper-400 hover:bg-paper-100 hover:text-ink-700"
                      >
                        빈 분류 {hiddenEmptyCount}개 보기
                      </button>
                    </div>
                  ) : null}

                  {unassignedRoutineIndices.length > 0 ? (
                    <div className="flex min-w-0 flex-col gap-3 lg:w-[17rem] lg:flex-none">
                      <div className="flex items-center gap-1.5 px-1">
                        <span className="h-2 w-2 rounded-full bg-sage-500" aria-hidden="true" />
                        <span className="text-[calc(14px*var(--fs))] font-semibold text-ink-700">루틴</span>
                        <span className="text-[calc(12.5px*var(--fs))] tabular-nums text-ink-400">
                          {unassignedRoutineIndices.length}
                        </span>
                      </div>
                      {unassignedRoutineIndices.map((idx) => (
                        <div key={`r:${idx}`} className="min-w-0">
                          {renderCard(`r:${idx}`)}
                        </div>
                      ))}
                    </div>
                  ) : null}
                </>
              );
            })()}
          </div>
        </div>
      ) : null}

      {view === "tracks" && groupMode === "grid" ? (
        <div className="mt-4 min-w-0 space-y-2">
          {/* A111 → A122: 격자 보기를 세로 다단(CSS columns)으로 쌓아 카드가 자기 높이만큼만 차지하게 합니다.
              전에는 row 단위 격자여서 높은 카드 옆의 빈 공간이 크게 뚫렸고, 태블릿 폭에서는 오른쪽 카드가 잘렸습니다. */}
          {(() => {
            const orderedKeys = slots.filter((k): k is string => Boolean(k));
            return (
              <div
                data-masonry-grid="true"
                data-masonry-cols={cols}
                className={cn(
                  "min-w-0 max-w-full gap-3",
                  cols === 3
                    ? "columns-1 md:columns-2 lg:columns-3"
                    : cols === 5
                      ? "columns-1 md:columns-2 lg:columns-5"
                      : "columns-1 md:columns-2 lg:columns-4",
                )}
              >
                {orderedKeys.map((key, slotIndex) =>
                  key === "index" ? (
                    <div
                      key="slot-index"
                      data-card-slot={slotIndex}
                      className="mb-3 min-w-0 max-w-full break-inside-avoid"
                    >
                      {indexCardNode}
                    </div>
                  ) : (
                    <div
                      key={key}
                      data-card-slot={slotIndex}
                      data-drop-zone="card-slot"
                      data-drop-slot={slotIndex}
                      className="mb-3 min-w-0 max-w-full break-inside-avoid"
                    >
                      {renderCard(key)}
                    </div>
                  ),
                )}
              </div>
            );
          })()}

          <div className="flex flex-wrap items-center justify-end gap-2" data-card-rows="true">
            <span className="text-[calc(13px*var(--fs))] tabular-nums text-ink-400">
              {cols}칸 · 자동 밀착 정렬 · 카드 {slots.filter(Boolean).length}장
            </span>
          </div>
        </div>
      ) : null}

      {view === "priority" ? (
        <PriorityView
          tasks={data.projects.filter(
            (task) =>
              task.kind === "할 일" &&
              !task.trash &&
              matchesMode(mode, task, task.category) &&
              /* A119: 우선순위 보기에도 숨긴 항목 가리기(nowOnly) 적용 */
              (!settings.nowOnly || (!task.hidden && !task.projectIds.some((id) => hiddenProjectIds.includes(id)))),
          )}
          projects={data.projects}
          /* A52: 사분면 `+ 할 일`은 상단에서 고른 분류를 그대로 따라갑니다(전체·NOW·맞춤일 때만 개인). */
          defaultCategory={
            mode !== "all" && mode !== "now" && mode !== "custom" ? (categoryNameOf(mode) as TaskCategory) : "개인"
          }
          previewCount={settings.priorityTaskPreview}
          onPreviewCount={(next) => setSetting("priorityTaskPreview", next)}
          range={priorityRange}
          onRange={setPriorityRange}
          onOpenTask={(id) => void openTask(id)}
          onOpenProject={setProjectId}
          onToggle={toggleTask}
          onCreateTask={(category, urgent, important) => {
            openQuickCreate({ tab: "task", kind: "할 일", category, urgent, important });
          }}
        />
      ) : null}

      {view === "dday" ? (
        <DdayView
          items={data.projects.filter(
            (task) =>
              !task.trash &&
              matchesMode(mode, task, task.category) &&
              /* A119: D-day 보기에도 숨긴 항목 가리기(nowOnly) 적용 */
              (!settings.nowOnly ||
                (!task.hidden && !(task.kind === "프로젝트" ? false : task.projectIds.some((id) => hiddenProjectIds.includes(id))))),
          )}
          projects={data.projects}
          events={data.calendar.filter(
            (ev) =>
              !ev.trash &&
              matchesMode(mode, ev, ev.category) &&
              (!settings.nowOnly || (!ev.hidden && !ev.projectIds.some((id) => hiddenProjectIds.includes(id)))),
          )}
          onOpenTask={(id) => void openTask(id)}
          onOpenProject={setProjectId}
          onOpenEvent={setEventId}
          onToggle={toggleTask}
        />
      ) : null}

      {view === "history" ? (
        <HistoryView
          projects={data.projects.filter((task) => task.kind === "프로젝트")}
          tasks={data.projects.filter((task) => task.kind === "할 일")}
          records={data.binder}
          events={data.calendar}
          routines={data.routines.filter((routine) => routine.kind === "루틴")}
          onOpenTask={(id) => void openTask(id)}
          onOpenProject={setProjectId}
          onOpenEvent={(id) => setEventId(id)}
          onOpenRoutine={setRoutineId}
          onRestoreTask={(task) => void update("projects", task.id, { status: "미완료", doneAt: null, history: false })}
          onRestoreRoutine={(routine) => void update("routines", routine.id, { history: false, hidden: false })}
          onRestoreProject={(project) =>
            void update("projects", project.id, { status: "미완료", doneAt: null, history: false })
          }
          onToggleHidden={(project) => void update("projects", project.id, { hidden: !project.hidden })}
        />
      ) : null}

      <TemplateModal
        open={templateOpen}
        onClose={() => setTemplateOpen(false)}
        defaultCategory={quickCategory}
      />

      <ProjectDrawer
        projectId={projectId}
        mode={mode}
        showBackdrop={taskId === null && !drawerDragHidden}
        onDragHiddenChange={setDrawerDragHidden}
        onClose={() => {
          setProjectId(null);
        }}
        onOpenTask={(id) => {
          void openTask(id);
        }}
        onNewTask={(draft) => {
          setTaskId(null);
          openQuickCreate({ ...draft, tab: "task" });
        }}
        /* A42: 서랍에서 연 프로젝트 수정 창을 닫으면 서랍으로 돌아옵니다 — 서랍은 열어 둡니다. */
        onEditProject={(id) => {
          void openTask(id);
        }}
      />

      {/* A39: `일정` 카드를 누르면 열리는 서랍 — 전체/진행/완료 + 분류 필터. */}
      <ScheduleDrawer
        open={scheduleOpen}
        events={data.calendar}
        nowOnly={settings.nowOnly}
        onClose={() => setScheduleOpen(false)}
        onOpenEvent={(id) => setEventId(id)}
        onToggleDone={toggleEventDone}
        onCreate={(title, category) => void createEventInDrawer(title, category)}
      />

      <EventDetail
        open={eventId !== null}
        eventId={eventId}
        onBack={() => setEventId(null)}
        /* A42: X는 이 상세만 닫습니다 — 일정 서랍에서 들어왔으면 서랍으로 돌아갑니다. */
        onCloseDetail={() => setEventId(null)}
      />

      <TaskDetail
        open={taskId !== null}
        taskId={taskId}
        sideBySide={projectId !== null}
        onBack={() => setTaskId(null)}
        /* A42: X는 이 상세만 닫습니다 — 서랍은 서랍의 X로만 닫힙니다. */
        onCloseDetail={() => setTaskId(null)}
        onSelectTask={(id) => setTaskId(id)}
        onCopyEdit={(copyDraft) => {
          setTaskId(null);
          openQuickCreate({ ...copyDraft, tab: "task" });
        }}
        registerFlush={registerFlush}
      />

      <TaskContextMenu
        state={ctxMenu}
        onClose={() => setCtxMenu(null)}
        onQuickCopy={(task) => void quickCopyTask(task)}
        onEditCopy={editCopyTask}
        onSetStatus={(task, status) => {
          void update("projects", task.id, {
            status,
            doneAt: status === "완료" ? doneDateFor(task) : null,
            cancelAt: status === "취소" ? todayISO() : null,
          });
        }}
        onMoveDate={(task, date) => void update("projects", task.id, { date })}
        onDelete={(task) => void remove("projects", task.id)}
      />

      <ContextMenu
        open={!!projectCtxMenu}
        x={projectCtxMenu?.x ?? 0}
        y={projectCtxMenu?.y ?? 0}
        title={projectCtxMenu?.project.title}
        dataTestId={projectCtxMenu ? `project-${projectCtxMenu.project.id}` : undefined}
        onClose={() => setProjectCtxMenu(null)}
        items={
          projectCtxMenu
            ? [
                {
                  key: "add-task",
                  label: "할 일 추가",
                  icon: <PlusIcon size={14} className="text-ink-500" />,
                  onClick: () =>
                    openQuickCreate({
                      tab: "task",
                      kind: "할 일",
                      category: projectCtxMenu.project.category,
                      projectId: projectCtxMenu.project.id,
                    }),
                },
                {
                  key: "open-drawer",
                  label: "서랍 열기",
                  icon: <ChevronRightIcon size={14} className="text-ink-500" />,
                  onClick: () => setProjectId(projectCtxMenu.project.id),
                },
                {
                  key: "toggle-hidden",
                  label: projectCtxMenu.project.hidden ? "숨김(자물쇠) 해제" : "숨김(자물쇠) 켜기",
                  onClick: () =>
                    void update("projects", projectCtxMenu.project.id, {
                      hidden: !projectCtxMenu.project.hidden,
                    }),
                },
                {
                  key: "toggle-history",
                  label: projectCtxMenu.project.history ? "기록에서 꺼내기" : "기록으로 보내기",
                  onClick: () =>
                    void update("projects", projectCtxMenu.project.id, {
                      history: !projectCtxMenu.project.history,
                    }),
                },
                {
                  key: "delete-project",
                  label: "프로젝트 삭제",
                  icon: <TrashIcon size={14} className="text-rose-500" />,
                  tone: "danger",
                  dividerBefore: true,
                  onClick: () => void remove("projects", projectCtxMenu.project.id),
                },
              ]
            : []
        }
      />

      <RoutineEditor
        open={routineId !== null}
        routineId={routineId && routineId !== "new" ? routineId : null}
        onClose={() => setRoutineId(null)}
      />
      <ProjectCreateModal
        open={projectCreate !== null}
        draft={projectCreate ?? undefined}
        onClose={() => setProjectCreate(null)}
      />
    </div>
  );
}

/**
 * 프로젝트 카드 — 진행과 히스토리가 같은 규격으로 씁니다.
 * 배경은 프로젝트마다 자동으로 돌아가는 아주 옅은 파스텔입니다.
 */
function ProjectCard({
  project,
  tasks,
  records,
  mode = "track",
  taskSort = "default",
  onOpenProject,
  onOpenTask,
  onToggleTask,
  onCreateTask,
  onTaskContextMenu,
  onCardContextMenu,
  onRestore,
  restoreLabel = "되살리기",
  drag,
  onPointerDragStart,
  onCardPointerDown,
}: {
  project: ProjectTask;
  tasks: ProjectTask[];
  /** A104(RowDay P1-1): 이 프로젝트에 연결된 기록(바인더 일기) — 카드 ‘최근 기록’에 함께 보입니다. */
  records?: BinderEntry[];
  mode?: "track" | "history";
  taskSort?: CardTaskSort;
  onOpenProject: (id: string) => void;
  onOpenTask: (id: string) => void;
  onToggleTask: (task: ProjectTask) => void;
  onCreateTask?: (project: ProjectTask) => void;
  onTaskContextMenu?: (event: React.MouseEvent, task: ProjectTask) => void;
  onCardContextMenu?: (event: React.MouseEvent, project: ProjectTask) => void;
  /** A39: 손가락으로 할 일을 끌기 시작할 때(카드·index·일정 사이 이동). */
  onPointerDragStart?: (event: React.PointerEvent<HTMLElement>, task: ProjectTask) => void;
  /** A40: 카드 자체를 끌어 순서 바꾸기(웹·모바일 공통). */
  onCardPointerDown?: (event: React.PointerEvent<HTMLElement>) => void;
  onRestore?: (project: ProjectTask) => void;
  /** 되살리기 / 보이기 — 히스토리에서 어떤 동작인지 */
  restoreLabel?: string;
  drag?: {
    draggable?: boolean;
    /** A25: 할 일을 이 카드 위로 끌어 왔을 때의 은은한 강조 */
    highlight?: boolean;
    onDragStart?: (event: React.DragEvent<HTMLElement>) => void;
    onDragOver?: (event: React.DragEvent<HTMLElement>) => void;
    onDragLeave?: (event: React.DragEvent<HTMLElement>) => void;
    onDrop?: (event: React.DragEvent<HTMLElement>) => void;
    onDragEnd?: (event: React.DragEvent<HTMLElement>) => void;
  };
}) {
  const { create, update } = useData();
  const { openItem } = useUi();
  const [quickAddTitle, setQuickAddTitle] = useState("");
  const [quickAddBusy, setQuickAddBusy] = useState(false);
  const { highlight, ...dragProps } = drag ?? {};
  const { settings } = useSettings();
  const { pastelOf } = useProjectColors();
  const pastel = pastelOf(project.id);
  // A28: 남은 할 일은 설정에서 고른 날짜 방향(기본 가까운 날짜순)으로, 완료 기록은 늘 아래에 최근 것부터.
  const children = sortProjectTaskList(
    tasks.filter((task) => !task.trash && task.projectIds.includes(project.id)),
    settings.projectTaskOrder,
  );
  const open = children.filter((task) => task.status !== "완료" && task.status !== "취소");
  const orderedOpen = useMemo(() => {
    if (taskSort === "default") return open;
    const rankPriority = (t: ProjectTask) => {
      if (t.urgent && t.important) return 0;
      if (t.important) return 1;
      if (t.urgent) return 2;
      return 3;
    };
    return [...open].sort((a, b) => {
      if (taskSort === "priority") {
        const diff = rankPriority(a) - rankPriority(b);
        if (diff !== 0) return diff;
      }
      if (taskSort === "due") {
        const da = (a.due || "9999-12-31").slice(0, 10);
        const db = (b.due || "9999-12-31").slice(0, 10);
        if (da !== db) return da.localeCompare(db);
      }
      const sa = (a.date || a.due || "9999-12-31").slice(0, 10);
      const sb = (b.date || b.due || "9999-12-31").slice(0, 10);
      return sa.localeCompare(sb);
    });
  }, [open, taskSort]);
  /** A40: 완료·취소한 할 일 — 끝낸 날(없으면 취소한 날·최근 수정) 순서로 최근 것부터. */
  const completed = children
    .filter((task) => task.status === "완료" || task.status === "취소")
    .sort((a, b) => (finishedAt(b) ?? "").localeCompare(finishedAt(a) ?? ""));
  /** A19: '완료 보기'를 켜면 카드가 완료한 할 일만 보여 줍니다(히스토리 카드도 같은 규격). */
  const doneOnly = mode === "history" || (mode === "track" && settings.showCompletedTasks);
  /** 카드 한 장에 보여 줄 개수 — 설정(3~8)을 따릅니다. */
  const previewCount = Math.max(1, settings.projectTaskPreview);
  const previewList = doneOnly ? completed : orderedOpen;
  const [expanded, setExpanded] = useState(false);
  /** 기본 보기 아래 '최근 기록'은 토글과 상관없이 늘 보이고, 최근 두 개까지만 보여 줍니다. */
  const recent = doneOnly ? [] : completed.slice(0, RECENT_LOG_MAX);
  /** A104(RowDay P1-1): 이 프로젝트에 연결된 기록(바인더 일기) — 최근 두 개. */
  const linkedRecords = useMemo(
    () =>
      (records ?? [])
        .filter((rec) => !rec.trash && rec.kind === "일기" && rec.projectIds.includes(project.id))
        .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""))
        .slice(0, RECENT_LOG_MAX),
    [records, project.id],
  );
  const last = [...children].sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""))[0];
  /** A48: 제목 옆 미니 진행률 — 완료·취소를 뺀 완료 비율. */
  const donePercent = children.length > 0 ? Math.round((completed.length / children.length) * 100) : 0;

  return (
    <article
      data-project-card={project.id}
      onContextMenu={onCardContextMenu ? (event) => onCardContextMenu(event, project) : undefined}
      data-drop-card={mode === "track" ? project.id : undefined}
      data-drop-zone={mode === "track" ? "project-card" : undefined}
      data-drop-project={mode === "track" ? project.id : undefined}
      {...dragProps}
      onPointerDown={mode === "track" ? onCardPointerDown : undefined}
      /* A42: 카드 안의 제목·빈칸 어디를 눌러도 이 프로젝트 서랍이 먼저 열립니다.
         체크박스·연필·끌기는 각자 하던 일을 그대로 합니다. */
      onClick={(event) => {
        const target = event.target as HTMLElement | null;
        if (target?.closest("button, a, input, textarea, select, label, form")) return;
        onOpenProject(project.id);
      }}
      /* A121: 4면 3px 프로젝트 색 테두리로 원복 — 바탕은 A120의 테마 서피스(bg-white) 그대로 두어 다크에서도 글자가 선명합니다. */
      style={{ borderColor: pastel.line }}
      className={cn(
        "flex min-h-[10rem] flex-col rounded-2xl border-[3px] bg-white px-3.5 py-3 shadow-soft transition",
        mode === "track" ? "cursor-pointer hover:brightness-[0.99]" : "cursor-pointer opacity-95",
        highlight && "ring-2 ring-ink-300 ring-offset-1",
      )}
    >
      <header className="flex items-start gap-2">
        <button type="button" onClick={() => onOpenProject(project.id)} className="min-w-0 flex-1 text-left">
          {/* A48: 진행률은 제목과 같은 줄에 작게 — 카드 세로 높이가 늘지 않습니다.
              A106: 이모지 타일 없이 제목이 공백 포함 6자 이상 한 줄로 온전히 보이게 합니다(긴 이름만 …). */}
          <span className="flex items-center gap-1.5">
            <span className="min-w-0 flex-1 whitespace-nowrap truncate text-[calc(17px*var(--fs))] font-semibold tracking-tight text-ink-900">{project.title}</span>
            <span data-project-progress={project.id} className="flex flex-none items-center gap-1" title={`완료 ${donePercent}%`}>
              <span className="text-[calc(12px*var(--fs))] font-medium leading-none tabular-nums text-ink-500">{donePercent}%</span>
              <span
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={donePercent}
                aria-label={`${project.title} 완료율`}
                className="block h-[4px] w-[24px] overflow-hidden rounded-full bg-black/[0.09]"
              >
                <span className="block h-full rounded-full bg-sage-500 transition-all" style={{ width: `${donePercent}%` }} />
              </span>
            </span>
          </span>
          {/* A45/A92: 기간 + 마지막 기록 경과일 표시 */}
          {mode === "history" ? (
            <p className="truncate text-[calc(14px*var(--fs))] text-ink-500">
              {`${project.category} · ${project.history ? "기록" : taskStatusLabel(project.status)}`}
            </p>
          ) : (
            (() => {
              const latestIso = children
                /* A104(B9): `updatedAt`은 노션 UTC ISO 라 한국 새벽 0~9시에 수정하면 어제로 잘렸습니다 — 로컬 날짜로. */
                .map((t) => (t.doneAt ? t.doneAt.slice(0, 10) : localDayOf(t.updatedAt)))
                .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
                .sort()
                .at(-1);
              const ago = latestIso ? diffDays(latestIso, todayISO()) : null;
              const recLabel =
                ago === null ? "" : ago <= 0 ? "오늘 기록" : `${ago}일 전 마지막 기록`;
              const periodLabel = project.date || project.due ? formatPeriod(project.date, project.due, null, null) : "";
              /* A113: 자동 "오늘 기록" / "N일 전 마지막 기록" 문구를 비우고, 사용자가 필요 시 직접 입력 */
              return (
                <InlineSubtitle
                  cardKey={`p:${project.id}`}
                  fallback={periodLabel}
                  hideWhenEmpty
                  className="text-[calc(12.5px*var(--fs))] tabular-nums text-ink-600"
                />
              );
            })()
          )}
        </button>
        {mode === "track" ? (
          <HiddenToggle
            pressed={!!project.hidden}
            onClick={() => void update("projects", project.id, { hidden: !project.hidden })}
            size="sm"
            iconOnly
            className="rounded-full"
            ariaLabel={project.hidden ? `${project.title} 숨김 해제` : `${project.title} 숨기기`}
            title={
              project.hidden
                ? "숨김 켜짐 — 누르면 다시 보입니다"
                : "숨김 — 자물쇠를 켜면 이 프로젝트와 하위 할 일·일정이 가려집니다"
            }
          />
        ) : (
          <span className="flex-none rounded-full bg-white/70 px-1.5 py-[1px] text-[calc(11.5px*var(--fs))] font-semibold leading-[1.6] text-ink-500">
            {project.category}
          </span>
        )}
        {onCreateTask ? (
          <button
            type="button"
            data-project-header-add={project.id}
            onPointerDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              onCreateTask(project);
            }}
            className="inline-flex h-6 w-6 flex-none items-center justify-center rounded-full border border-paper-300 bg-transparent text-ink-500 transition hover:border-ink-900 hover:bg-ink-900 hover:text-white"
            aria-label={`${project.title}에 할 일 추가`}
            title={`${project.title}에 할 일 바로 추가`}
          >
            <PlusIcon size={13} />
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => onOpenProject(project.id)}
          className="flex-none text-ink-300 transition hover:text-ink-600"
          aria-label="프로젝트 열기"
        >
          <ChevronRightIcon size={15} />
        </button>
      </header>

      <p className="mt-1.5 text-[calc(14px*var(--fs))] font-medium text-ink-700">
        {doneOnly ? `완료·취소한 할 일 ${completed.length}` : `남은 할 일 ${open.length}`}
      </p>
      <ul className="mt-1 space-y-1.5">
        {(expanded ? previewList : previewList.slice(0, previewCount)).map((task) => (
          <TaskLine
            key={task.id}
            task={task}
            onToggle={() => onToggleTask(task)}
            onOpenDrawer={() => onOpenProject(project.id)}
            onEdit={() => onOpenTask(task.id)}
            onContextMenu={onTaskContextMenu ? (event) => onTaskContextMenu(event, task) : undefined}
            onPointerDragStart={onPointerDragStart}
          />
        ))}
        {previewList.length === 0 ? (
          <li className="text-[calc(14px*var(--fs))] text-ink-400">
            {doneOnly ? "완료한 할 일이 아직 없어요." : "남은 할 일이 없어요."}
          </li>
        ) : null}
        {previewList.length > previewCount ? (
          <li>
            <button
              type="button"
              onClick={() => setExpanded((cur) => !cur)}
              aria-expanded={expanded}
              className="pl-[1.375rem] text-[calc(13.5px*var(--fs))] text-ink-500 transition hover:text-ink-700"
            >
              {expanded ? "접기" : `+${previewList.length - previewCount}개 더 보기`}
            </button>
          </li>
        ) : null}
      </ul>

      <RecentLog
        logKey={project.id}
        tasks={recent}
        onOpenDrawer={() => onOpenProject(project.id)}
        onEdit={onOpenTask}
        onContextMenu={onTaskContextMenu}
      />

      {/* A104(RowDay P1-1): 트랙(프로젝트) 카드에 연결된 기록 — 빠른 추가·바인더의 일기가 여기에도 보입니다. */}
      {linkedRecords.length > 0 ? (
        <div data-project-records={project.id} className="mt-2 border-t border-black/[0.06] pt-1.5">
          <p className="text-[calc(13px*var(--fs))] text-ink-400">최근 일기 · 기록</p>
          <ul className="mt-0.5 space-y-0.5">
            {linkedRecords.map((rec) => (
              <li key={rec.id} className="flex items-center gap-1.5">
                <button
                  type="button"
                  data-project-record={rec.id}
                  onClick={(event) => {
                    event.stopPropagation();
                    openItem("binder", rec.id);
                  }}
                  className="min-w-0 flex-1 truncate text-left text-[calc(13.5px*var(--fs))] text-ink-600 hover:text-ink-900"
                >
                  {rec.title || "기록"}
                </button>
                <span className="flex-none whitespace-nowrap text-[calc(12px*var(--fs))] tabular-nums text-ink-400">
                  {rec.date ? formatShort(rec.date) : ""}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {mode === "history" ? (
        <button
          type="button"
          onClick={() => onRestore?.(project)}
          className="mt-auto pt-2 text-left text-[calc(14px*var(--fs))] text-ink-500 transition hover:text-ink-800"
        >
          {restoreLabel}
        </button>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const clean = quickAddTitle.trim();
            if (!clean || quickAddBusy) return;
            setQuickAddBusy(true);
            void create("projects", {
              title: clean,
              kind: "할 일",
              category: project.category,
              status: "미완료",
              date: todayISO(),
              projectIds: [project.id],
            }).finally(() => {
              setQuickAddTitle("");
              setQuickAddBusy(false);
            });
          }}
          className="mt-auto pt-2"
        >
          <input
            value={quickAddTitle}
            onChange={(event) => setQuickAddTitle(event.target.value)}
            placeholder="+ 할 일"
            disabled={quickAddBusy}
            className="w-full rounded-lg bg-white/75 px-2 py-1 text-[calc(13.5px*var(--fs))] text-ink-900 placeholder:text-ink-400 focus:bg-white focus:outline-none"
          />
        </form>
      )}
    </article>
  );
}

/**
 * A36: 카드 아래 '최근 기록' — 완료한 할 일의 이름과 끝낸 날(시간이 있으면 시간까지)을 보여 주고,
 * 누르면 상세가 열립니다. 프로젝트 카드와 index 카드가 함께 씁니다.
 */
function RecentLog({
  logKey,
  tasks,
  onOpenDrawer,
  onEdit,
  onContextMenu,
}: {
  logKey: string;
  tasks: ProjectTask[];
  /** A42: 기록 줄도 카드와 같게 — 누르면 서랍, 연필이면 바로 수정. */
  onOpenDrawer: () => void;
  onEdit: (id: string) => void;
  onContextMenu?: (event: React.MouseEvent, task: ProjectTask) => void;
}) {
  if (tasks.length === 0) return null;
  return (
    <div data-recent-log={logKey} className="mt-2 border-t border-black/[0.06] pt-1.5">
      <p className="text-[calc(13px*var(--fs))] text-ink-400">최근 기록</p>
      <ul className="mt-0.5 space-y-0.5">
        {tasks.map((task) => (
          <li
            key={task.id}
            onContextMenu={onContextMenu ? (event) => onContextMenu(event, task) : undefined}
            className="flex items-center gap-1.5"
          >
            <button
              type="button"
              onClick={onOpenDrawer}
              className={cn(
                "min-w-0 flex-1 truncate text-left text-[calc(13.5px*var(--fs))]",
                task.status === "취소" ? "text-ink-600 line-through" : "text-ink-500",
              )}
            >
              {task.title}
            </button>
            {task.status === "취소" ? <CancelBadge /> : null}
            <span className="flex-none whitespace-nowrap text-[calc(12px*var(--fs))] tabular-nums text-ink-400">{recordDateLabel(task)}</span>
            <button
              type="button"
              data-task-edit={task.id}
              onClick={() => onEdit(task.id)}
              aria-label={`${task.title} 바로 수정`}
              title="바로 수정"
              className="flex h-5 w-5 flex-none items-center justify-center rounded-full text-ink-300 transition hover:bg-white hover:text-ink-700"
            >
              <PencilIcon size={11} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A40: 취소 배지 — 예전 연한 회색보다 진하게, 목록 오른쪽에서도 바로 보이게. */
function CancelBadge({ className }: { className?: string }) {
  return (
    <span
      data-cancel-badge="true"
      className={cn(
        "flex-none rounded bg-ink-900/[0.12] px-1 text-[calc(11.5px*var(--fs))] font-semibold leading-[1.6] tracking-tight text-ink-800",
        className,
      )}
    >
      취소
    </span>
  );
}

function TaskLine({
  task,
  onToggle,
  onOpenDrawer,
  onEdit,
  onContextMenu,
  onPointerDragStart,
}: {
  task: ProjectTask;
  onToggle: () => void;
  /** A42: 제목·빈칸을 누르면 이 카드의 서랍이 먼저 열립니다. */
  onOpenDrawer: () => void;
  /** A42: 연필을 눌렀을 때만 바로 수정(세부내역)으로. */
  onEdit?: () => void;
  /** 우클릭 메뉴 (그대로 복사 · 수정해서 복사) */
  onContextMenu?: (event: React.MouseEvent<HTMLLIElement>) => void;
  onPointerDragStart?: (event: React.PointerEvent<HTMLElement>, task: ProjectTask) => void;
}) {
  const { update } = useData();
  const categoryColor = useCategoryColors();
  const done = task.status === "완료";
  const canceled = task.status === "취소";
  const priority = priorityOf(task);
  const tone = categoryColor.toneOf(task.category, taskTone(task.category));
  return (
      <li
      data-task-id={task.id}
      onContextMenu={onContextMenu}
      className="flex cursor-grab items-center gap-1.5 active:cursor-grabbing"
      draggable
      onDragStart={(event) => {
        // B6: dragging an inbox task only carries its id — the text, 기타 and body stay intact.
        event.dataTransfer.setData("text/diary-task", task.id);
        event.dataTransfer.effectAllowed = "move";
      }}
      title="끌어서 프로젝트나 사분면으로 옮기기"
    >
      <button
        type="button"
        onClick={onToggle}
        aria-label={done ? "완료 취소" : task.status === "진행 중" ? "진행 중 · 눌러서 완료" : "완료"}
        data-on={done ? "true" : undefined}
        data-in-progress={task.status === "진행 중" ? "true" : undefined}
        className={cn(
          "chk flex h-[16px] w-[16px] flex-none items-center justify-center rounded-[4px] border",
          done
            ? cn(tone.solid, tone.solidText, "border-transparent")
            : task.status === "진행 중"
              ? "border-sky-500 bg-sky-50 text-sky-600"
              : "border-paper-400 hover:border-ink-500",
        )}
      >
        {done ? <CheckIcon size={9} /> : task.status === "진행 중" ? <PlayTriIcon size={8} /> : null}
      </button>
      <button
        type="button"
        data-task-drag={task.id}
        onClick={onOpenDrawer}
        onPointerDown={(pointerEvent) => onPointerDragStart?.(pointerEvent, task)}
        className="flex min-w-0 flex-1 touch-manipulation select-none items-center gap-1.5 text-left"
      >
        {canceled ? <CancelBadge /> : null}
        <span
          title={task.title}
          className={cn(
            "min-w-0 truncate text-[calc(14.5px*var(--fs))] leading-[1.35] text-ink-900",
            (done || canceled) && "text-ink-400 line-through",
          )}
        >
          {task.title}
        </span>
      </button>
      {/* A124: 배지는 버튼 밖으로 빼서 <button> 중첩 없이 탭하면 바로 우선순위를 바꿉니다. */}
      {priority !== "기타" ? <PriorityBadgePicker task={task} /> : null}
      <ReminderBell resource="projects" targetId={task.id} size={11} compact />
      {taskDateLabel(task) ? (
        <span className="flex-none whitespace-nowrap text-[calc(12.5px*var(--fs))] tabular-nums text-ink-600">
          <DateStampText
            text={taskDateLabel(task)}
            iso={task.due ?? task.date}
            isToday={!done && !canceled && taskPeriodIncludesDay(task)}
            showDday={!done && !canceled && Boolean(taskDdayTarget(task))}
            urgentImportant={Boolean(task.urgent && task.important)}
            badgeMode="dday"
            closed={done || canceled}
          />
        </span>
      ) : null}
      {/* A42: 연필 — 이 항목만 바로 수정 창으로 직행합니다. */}
      {onEdit ? (
        <button
          type="button"
          data-task-edit={task.id}
          onClick={onEdit}
          aria-label={`${task.title} 바로 수정`}
          title="바로 수정"
          className="flex h-5 w-5 flex-none items-center justify-center rounded-full text-ink-300 transition hover:bg-white hover:text-ink-700"
        >
          <PencilIcon size={11} />
        </button>
      ) : null}
    </li>
  );
}

function RoutineWeekRow({
  routine,
  routines,
  toneIndex,
  weekStartsOn,
  showCategory = false,
  onOpen,
  onCount,
  onToggleNow,
}: {
  routine: Routine;
  routines: Routine[];
  toneIndex: number;
  /** A40: 설정의 주 시작(일요일/월요일)을 루틴 요일 칸도 그대로 따릅니다. */
  weekStartsOn: 0 | 1;
  /** A27: 전체 루틴을 한 카드에 모아 보여 줄 때 어느 분류인지 작은 배지로 알려 줍니다. */
  showCategory?: boolean;
  onOpen: () => void;
  onCount: (date: string, count: number) => void;
  onToggleNow: () => void;
}) {
  const categoryColor = useCategoryColors();
  const weekStart = startOfWeekISO(todayISO(), weekStartsOn);
  /** A40: 요일 글자도 주 시작에 맞춰 돌립니다 — 일요일 시작이면 일·월·화 … */
  const weekdayLetters =
    weekStartsOn === 1 ? ["월", "화", "수", "목", "금", "토", "일"] : ["일", "월", "화", "수", "목", "금", "토"];
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(`${weekStart}T12:00:00`);
    d.setDate(d.getDate() + i);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  const target = routine.targetCount ?? 1;
  const doneCount = days.filter((day) => routineCountForDay(routines, routine, day) >= target).length;
  const tone = routineTone(toneIndex);

  return (
    <div>
      <div className="flex items-center gap-1.5">
        {showCategory ? (
          /* A106: `개인` 칩을 줄마다 반복하던 자리 — 분류 색을 잃지 않는 작은 점으로 축소합니다. */
          <span
            data-routine-category={routine.category}
            role="img"
            aria-label={`${routine.category} 분류`}
            title={routine.category}
            className={cn(
              "h-1.5 w-1.5 flex-none rounded-full",
              categoryColor.toneOf(routine.category, taskTone(routine.category)).dot,
            )}
          />
        ) : null}
        <button type="button" onClick={onOpen} className="min-w-0 flex-1 truncate text-left text-[calc(14.5px*var(--fs))] text-ink-700 hover:text-ink-900">
          {routine.title}
        </button>
        {/* A42: 루틴은 따로 서랍이 없어 연필도 이 루틴의 수정 창으로 갑니다. */}
        <button
          type="button"
          data-routine-edit={routine.id}
          onClick={onOpen}
          aria-label={`${routine.title} 바로 수정`}
          title="바로 수정"
          className="flex h-5 w-5 flex-none items-center justify-center rounded-full text-ink-300 transition hover:bg-white hover:text-ink-700"
        >
          <PencilIcon size={11} />
        </button>
        <span className="flex-none text-[calc(13.5px*var(--fs))] font-medium tabular-nums text-ink-700">
          {doneCount}/{days.length}
        </span>
        {/* A18 → A119: 한 줄짜리 숨김 토글 — 자물쇠(숨긴 항목 가리기)를 켜면 가려집니다. */}
        <HiddenToggle
          data-routine-now={routine.id}
          pressed={!!routine.hidden}
          onClick={onToggleNow}
          size="sm"
          iconOnly
          className="rounded-full"
          ariaLabel={routine.hidden ? `${routine.title} 숨김 해제` : `${routine.title} 숨기기`}
          title={
            routine.hidden
              ? "숨김 켜짐 — 누르면 다시 보입니다"
              : "숨김 — 자물쇠를 켜면 이 루틴이 가려집니다"
          }
        />
      </div>
      <div className="mt-1.5 flex items-center gap-1">
        {days.map((day, index) => {
          const label = weekdayLetters[index]!;
          const scheduled = routine.repeatDays.length === 0 || routine.repeatDays.includes(weekdayKo(day));
          const count = routineCountForDay(routines, routine, day);
          const done = count >= target;
          return (
            <button
              key={day}
              type="button"
              data-routine-day={label}
              disabled={!scheduled}
              onClick={() => onCount(day, done ? 0 : count + 1)}
              /* 요일 동그라미는 손끝으로도 짚을 수 있게 키웁니다 — 카드 폭(4단 227px)에 일곱 개가 들어가는 한도 */
              className={cn(
                "relative flex h-[28px] w-[28px] touch-manipulation items-center justify-center rounded-full text-[calc(13.5px*var(--fs))] leading-none transition",
                done
                  ? cn(tone.solid, "font-semibold", tone.solidText)
                  : scheduled
                    ? "bg-paper-200 text-ink-500 hover:bg-paper-300"
                    : "bg-transparent text-ink-300/50",
              )}
            >
              <span>{label}</span>
              {count > 0 && !done ? (
                <span className="absolute -right-[3px] -top-[3px] rounded-full bg-ink-900 px-[3px] text-[calc(10.5px*var(--fs))] font-semibold leading-[0.8rem] text-white">
                  {count}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}

/**
 * A40: 루틴 카드 — 프로젝트 카드와 같은 줄에서 끌어 옮길 수 있게 한 장으로 묶었습니다.
 * 카드 안의 루틴 줄은 예전처럼 끌어 전체 루틴 순서를 바꿉니다.
 */
function RoutineCard({
  chunk,
  chunkIndex,
  first,
  last,
  total,
  totalChunks,
  routines,
  weekStartsOn,
  onCardPointerDown,
  onRoutinePointerDragStart,
  onOpenRoutine,
  onCount,
  onToggleNow,
  onCreate,
}: {
  chunk: Routine[];
  chunkIndex: number;
  first: number;
  last: number;
  total: number;
  totalChunks: number;
  routines: Routine[];
  weekStartsOn: 0 | 1;
  onCardPointerDown: (event: React.PointerEvent<HTMLElement>) => void;
  onRoutinePointerDragStart: (event: React.PointerEvent<HTMLElement>, routine: Routine) => void;
  onOpenRoutine: (id: string) => void;
  onCount: (routine: Routine, date: string, count: number) => void;
  onToggleNow: (routine: Routine) => void;
  onCreate: () => void;
}) {
  return (
    <article
      data-routine-card={chunkIndex}
      data-drop-card={`r:${chunkIndex}`}
      data-drop-zone="routine-card"
      data-drop-routine-card={chunkIndex}
      data-routine-card-index={chunkIndex}
      onPointerDown={onCardPointerDown}
      className="rounded-2xl border-[3px] border-ink-300/65 bg-white px-3 py-3 shadow-soft"
    >
      <header className="flex cursor-grab items-start gap-2 active:cursor-grabbing">
        <span className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-paper-200 text-[calc(15px*var(--fs))]">
          <RepeatIcon size={14} className="text-ink-500" />
        </span>
        <div className="min-w-0 flex-1">
          {/* A105(RowDay): 이번 주 월~일 체크를 모아 보는 `루틴 · 이번 주` 카드. */}
          <p className="text-[calc(17px*var(--fs))] font-semibold tracking-tight text-ink-900">
            루틴 <span className="font-medium text-ink-400">· 이번 주</span>
          </p>
          {/* A27: 분류별로 나누지 않고 전체 목록을 순서대로 세 개씩 — 어디까지 보이는지 적습니다. */}
          <p data-routine-card-range={chunkIndex} className="truncate text-[calc(14px*var(--fs))] text-ink-500">
            {totalChunks === 1 ? `전체 · ${total}개` : `${first}~${last} · ${total}개`}
          </p>
        </div>
      </header>

      <div className="mt-2 space-y-2">
        {chunk.map((routine, index) => (
          <div
            key={routine.id}
            data-routine-row={routine.id}
            data-drop-zone="routine-row"
            data-drop-routine={routine.id}
            onPointerDown={(event) => onRoutinePointerDragStart(event, routine)}
            className="touch-manipulation rounded-lg transition hover:bg-paper-100/70"
          >
            <RoutineWeekRow
              routine={routine}
              toneIndex={index}
              weekStartsOn={weekStartsOn}
              routines={routines}
              showCategory
              onOpen={() => onOpenRoutine(routine.id)}
              onCount={(date, count) => onCount(routine, date, count)}
              onToggleNow={() => onToggleNow(routine)}
            />
          </div>
        ))}
      </div>

      <button type="button" onClick={onCreate} className="mt-2 text-[calc(14px*var(--fs))] text-ink-400 transition hover:text-ink-700">
        + 루틴
      </button>
    </article>
  );
}

/** 설정된 개수를 넘는 할 일은 `+N개 더 보기`로 펼칩니다 — 3~10개 사이에서 고릅니다. */
const PRIORITY_PREVIEW_MIN = 3;
const PRIORITY_PREVIEW_MAX = 10;

/**
 * A24: 우선순위 탭 — 사분면마다 기본으로 보여 줄 할 일 수(3~10)와 이 탭에만 걸리는
 * 기간(부터 ~ 까지)을 사용자가 고릅니다. 둘 다 이 화면 안에서만 쓰므로 진행·기록·히스토리
 * 탭의 목록은 그대로입니다.
 */
function PriorityView({
  tasks,
  projects,
  defaultCategory,
  previewCount,
  onPreviewCount,
  range,
  onRange,
  onOpenTask,
  onOpenProject,
  onToggle,
  onCreateTask,
}: {
  tasks: ProjectTask[];
  projects: ProjectTask[];
  /** A52: `+ 할 일`이 따라갈 상단 분류 필터(전체·NOW·맞춤이면 개인). */
  defaultCategory: TaskCategory;
  /** 사분면 하나에 기본으로 보여 줄 할 일 수 (3~10) — 설정에 저장돼 새로고침해도 남습니다. */
  previewCount: number;
  onPreviewCount: (next: number) => void;
  /** 우선순위 탭 전용 기간 — 비어 있으면 전체입니다. */
  range: { from: string; to: string };
  onRange: (next: { from: string; to: string }) => void;
  onOpenTask: (id: string) => void;
  onOpenProject: (id: string) => void;
  onToggle: (task: ProjectTask) => void;
  onCreateTask: (category: TaskCategory, urgent: boolean, important: boolean) => void;
}) {
  const { update } = useData();
  const { settings } = useSettings();
  const categoryColor = useCategoryColors();
  /** A40: 프로젝트 배지는 `진행` 탭 카드와 같은 프로젝트 색을 그대로 씁니다. */
  const { pastelOf } = useProjectColors();
  const dnd = useDnd();
  // A28: 사분면 안에서도 남은 할 일이 같은 날짜 방향을 따릅니다.
  const open = sortTasksByDate(
    tasks.filter((task) => task.status !== "완료" && task.status !== "취소"),
    settings.projectTaskOrder,
  );

  const { from, to } = range;
  /** 펼쳐 둔 사분면 key 목록 */
  const [expanded, setExpanded] = useState<string[]>([]);
  /** A105: 사분면 표시 이름 — 연필로 고쳐 이 브라우저(localStorage)에 남깁니다. */
  const [quadLabels, setQuadLabels] = useState<Record<string, string>>(() => readQuadrantLabels());
  const [editingQuad, setEditingQuad] = useState<string | null>(null);
  const [quadDraft, setQuadDraft] = useState("");
  const labelOfQuad = (key: string, fallback: string) => quadLabels[key]?.trim() || fallback;
  const saveQuadLabel = (key: string, fallback: string) => {
    const name = quadDraft.trim() || fallback;
    setQuadLabels((current) => {
      const next = { ...current, [key]: name };
      try {
        window.localStorage.setItem(QUAD_LABEL_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
    setEditingQuad(null);
  };
  /**
   * A24: 날짜를 한 글자씩 치는 동안 반대쪽 칸을 몰래 고치지 않습니다 — 시작일이 종료일보다
   * 늦으면 기간을 잠시 풀고 아래에 다시 골라 달라고 적습니다.
   */
  const rangeInvalid = Boolean(from && to && from > to);
  const rangeActive = Boolean(from || to) && !rangeInvalid;
  const clearRange = () => {
    onRange({ from: "", to: "" });
    setExpanded([]);
  };

  /** 기간 비교에 쓰는 기간 — 기간(`date`~`due`)이 고른 기간과 겹치면 포함합니다. */
  const dayOf = (task: ProjectTask) => (task.due ?? task.date ?? "").slice(0, 10);
  const inRange = (task: ProjectTask) => {
    if (!rangeActive) return true;
    const start = (task.date ?? task.due ?? "").slice(0, 10);
    const endRaw = (task.due ?? task.date ?? "").slice(0, 10);
    // 날짜가 없는 할 일은 기간을 고르면 빠집니다 — 몇 개가 빠졌는지 아래에 적어 둡니다.
    if (!start) return false;
    const end = endRaw > start ? endRaw : start;
    if (from && end < from) return false;
    if (to && start > to) return false;
    return true;
  };
  const shown = open.filter(inRange);
  const undated = rangeActive ? open.filter((task) => !dayOf(task)).length : 0;

  const preview = Math.max(PRIORITY_PREVIEW_MIN, Math.min(PRIORITY_PREVIEW_MAX, Math.round(previewCount)));
  const stepPreview = (delta: number) =>
    onPreviewCount(Math.max(PRIORITY_PREVIEW_MIN, Math.min(PRIORITY_PREVIEW_MAX, preview + delta)));

  const quadrants = [
    { key: "do", label: "긴급·중요", urgent: true, important: true },
    { key: "plan", label: "중요", urgent: false, important: true },
    { key: "delegate", label: "긴급", urgent: true, important: false },
    { key: "later", label: "기타", urgent: false, important: false },
  ] as const;

  const projectOf = (task: ProjectTask) => projects.find((project) => project.id === (task.projectIds[0] ?? "")) ?? null;

  /** A52: 사분면 사이 이동 — 마우스(HTML5)와 손가락(dnd)이 함께 씁니다. */
  const moveToQuadrant = (taskId: string, urgent: boolean, important: boolean) => {
    const task = tasks.find((item) => item.id === taskId);
    if (!task) return;
    if (task.urgent === urgent && task.important === important) return;
    void update("projects", taskId, { urgent, important });
  };

  /**
   * A52: 아이패드·폰에서도 사분면 안의 할 일을 꾹 눌러 다른 칸으로 끌어 옮깁니다.
   * 마우스는 예전처럼 HTML5 드래그가 맡고, 여기서는 손가락·펜만 시작합니다.
   */
  const startTaskPointerDrag = (event: React.PointerEvent<HTMLElement>, task: ProjectTask) => {
    if (event.pointerType === "mouse") return;
    dnd.start(
      event,
      { kind: "task", id: task.id, label: task.title },
      (target) => {
        if (!target || target.zone !== "quadrant") return;
        moveToQuadrant(task.id, target.data.urgent === "true", target.data.important === "true");
      },
      {
        getHint: (target) => {
          if (target.zone !== "quadrant") return null;
          const urgent = target.data.urgent === "true";
          const important = target.data.important === "true";
          return `${quadrantLabelOf(urgent, important)} 칸으로 옮기기`;
        },
      },
    );
  };

  const card = (quadrant: (typeof quadrants)[number]) => {
    const items = shown.filter((task) => task.urgent === quadrant.urgent && task.important === quadrant.important);
    const isExpanded = expanded.includes(quadrant.key);
    const visible = isExpanded ? items : items.slice(0, preview);
    const hidden = items.length - visible.length;
    return (
      <section
        data-quadrant={quadrant.key}
        data-drop-zone="quadrant"
        data-drop-urgent={String(quadrant.urgent)}
        data-drop-important={String(quadrant.important)}
        data-drop-hint={`${quadrant.label} 칸으로 옮기기`}
        onDragOver={(event) => {
          if (event.dataTransfer.types.includes("text/diary-task")) event.preventDefault();
        }}
        onDrop={(event) => {
          const id = event.dataTransfer.getData("text/diary-task");
          if (!id) return;
          event.preventDefault();
          // B6: a quadrant drop changes 긴급·중요 only.
          moveToQuadrant(id, quadrant.urgent, quadrant.important);
        }}
        className={cn("min-h-[10.5rem] rounded-2xl border-[3px] px-3 py-2.5 shadow-soft transition", PRIORITY_TONES[quadrant.label].panel)}
      >
        <header className="flex items-center gap-1.5">
          {editingQuad === quadrant.key ? (
            <input
              autoFocus
              data-quadrant-label-input={quadrant.key}
              value={quadDraft}
              onChange={(event) => setQuadDraft(event.target.value)}
              onBlur={() => saveQuadLabel(quadrant.key, quadrant.label)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  saveQuadLabel(quadrant.key, quadrant.label);
                }
                if (event.key === "Escape") setEditingQuad(null);
              }}
              aria-label={`${quadrant.label} 사분면 이름`}
              className="input h-7 w-[7.5rem] px-1.5 py-0 text-[calc(15px*var(--fs))] font-semibold"
            />
          ) : (
            <h3 className="text-[calc(16px*var(--fs))] font-semibold leading-5 text-ink-900">
              {labelOfQuad(quadrant.key, quadrant.label)}
            </h3>
          )}
          <button
            type="button"
            data-quadrant-rename={quadrant.key}
            onClick={() => {
              setQuadDraft(labelOfQuad(quadrant.key, quadrant.label));
              setEditingQuad(quadrant.key);
            }}
            aria-label={`${quadrant.label} 사분면 이름 편집`}
            title="사분면 이름 편집"
            className="rounded-full p-0.5 text-ink-300 transition hover:bg-white hover:text-ink-700"
          >
            <PencilIcon size={11} />
          </button>
          <span data-quadrant-count={quadrant.key} className="text-[calc(14px*var(--fs))] text-ink-400">
            {items.length}
          </span>
        </header>

        <ul className="mt-1.5 space-y-1.5">
          {visible.map((task) => {
            const project = projectOf(task);
            const tone = categoryColor.toneOf(project?.category ?? task.category, taskTone(project?.category ?? task.category));
            // A10: a task with neither 긴급 nor 중요 is still unclassified — say so in small,
            // faint letters (기타 사분면 included), whether or not it already has a project.
            const unclassified = !task.urgent && !task.important;
            return (
              <li
                key={task.id}
                data-priority-task={task.id}
                draggable
                onDragStart={(event) => {
                  event.dataTransfer.setData("text/diary-task", task.id);
                  event.dataTransfer.effectAllowed = "move";
                }}
                className="flex cursor-grab items-start gap-1.5 active:cursor-grabbing"
              >
                <button
                  type="button"
                  onClick={() => onToggle(task)}
                  aria-label={task.status === "완료" ? "완료 취소" : task.status === "진행 중" ? "진행 중 · 눌러서 완료" : "완료"}
                  className={cn(
                    "mt-[2px] flex h-[15px] w-[15px] flex-none items-center justify-center rounded-[4px] border transition",
                    task.status === "완료"
                      ? "border-sage-400 bg-sage-400 text-white"
                      : task.status === "진행 중"
                        ? "border-sky-500 bg-sky-50 text-sky-600"
                        : "border-paper-400 hover:border-ink-500",
                  )}
                >
                  {task.status === "완료" ? <CheckIcon size={9} /> : task.status === "진행 중" ? <PlayTriIcon size={8} /> : null}
                </button>
                <button
                  type="button"
                  data-priority-task-drag={task.id}
                  onClick={() => onOpenTask(task.id)}
                  onPointerDown={(pointerEvent) => startTaskPointerDrag(pointerEvent, task)}
                  title="끌어서 다른 사분면으로 옮기기"
                  className="min-w-0 flex-1 touch-manipulation select-none text-left"
                >
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-[calc(15px*var(--fs))] text-ink-800">{task.title}</span>
                    <ReminderBell resource="projects" targetId={task.id} size={11} />
                    {project ? (() => {
                      // A40: `진행` 탭 카드의 프로젝트 색(파스텔)과 똑같은 색의 배지.
                      const pastel = pastelOf(project.id);
                      return (
                        <span
                          data-priority-project={project.id}
                          className={cn(
                            "flex flex-none items-center gap-1 rounded-full px-1.5 py-[1px] text-[calc(12.5px*var(--fs))] font-medium leading-[1.5] text-ink-700",
                            pastel.bg,
                          )}
                        >
                          <span className="h-[6px] w-[6px] flex-none rounded-full" style={{ backgroundColor: pastel.line }} />
                          <span className="max-w-[8rem] truncate">{project.title}</span>
                        </span>
                      );
                    })() : null}
                  </span>
                </button>
                {/* A124: 사분면 항목에서도 배지를 눌러 바로 다른 우선순위로 옮길 수 있습니다(미정 포함). */}
                <PriorityBadgePicker task={task} className="mt-[2px]" />
                <span className="flex-none text-[calc(13.5px*var(--fs))] tabular-nums text-ink-400">
                  <DateStampText
                    text={taskDateLabel(task)}
                    iso={task.due ?? task.date}
                    isToday={taskPeriodIncludesDay(task)}
                    showDday={task.status !== "완료" && task.status !== "취소" && Boolean(task.due)}
                    badgeMode="dday"
                    closed={task.status === "완료" || task.status === "취소"}
                  />
                </span>
              </li>
            );
          })}
          {items.length === 0 ? (
            <li className="py-2 text-[calc(14px*var(--fs))] text-ink-300">
              {rangeActive ? "이 기간에 해당하는 할 일이 없습니다." : "비어 있습니다."}
            </li>
          ) : null}
          {hidden > 0 ? (
            <li>
              <button
                type="button"
                data-priority-more={quadrant.key}
                aria-expanded={false}
                onClick={() => setExpanded((current) => [...current, quadrant.key])}
                className="pl-[1.375rem] text-[calc(13.5px*var(--fs))] text-ink-400 transition hover:text-ink-700"
              >
                +{hidden}개 더 보기
              </button>
            </li>
          ) : null}
          {isExpanded && items.length > preview ? (
            <li>
              <button
                type="button"
                data-priority-less={quadrant.key}
                aria-expanded
                onClick={() => setExpanded((current) => current.filter((key) => key !== quadrant.key))}
                className="pl-[1.375rem] text-[calc(13.5px*var(--fs))] text-ink-400 transition hover:text-ink-700"
              >
                접기
              </button>
            </li>
          ) : null}
        </ul>

        <button
          type="button"
          data-priority-add={quadrant.key}
          onClick={() => onCreateTask(defaultCategory, quadrant.urgent, quadrant.important)}
          className="mt-1 w-full rounded-lg bg-white/70 px-2 py-1 text-left text-[calc(14px*var(--fs))] text-ink-500 transition hover:bg-white hover:text-ink-800"
        >
          + 할 일{defaultCategory ? ` · ${defaultCategory}` : ""}
        </button>
      </section>
    );
  };

  return (
    <div className="mt-4" data-priority-view="true">
      {/* A24: 우선순위 탭 전용 도구줄 — 기간(부터~까지)과 사분면 표시 개수(3~10). */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex w-full min-w-0 flex-wrap items-center gap-1.5 sm:w-auto sm:flex-1" data-priority-range="true">
          <span className="hidden text-[calc(14px*var(--fs))] text-ink-500 sm:inline">기간</span>
          <input
            type="date"
            aria-label="시작일"
            data-priority-from="true"
            value={from}
            onChange={(event) => onRange({ from: event.target.value, to })}
            className="rounded-lg bg-paper-200 px-2 py-1 text-[calc(14px*var(--fs))] tabular-nums text-ink-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-paper-200"
          />
          <span className="text-[calc(14px*var(--fs))] text-ink-300">~</span>
          <input
            type="date"
            aria-label="종료일"
            data-priority-to="true"
            value={to}
            onChange={(event) => onRange({ from, to: event.target.value })}
            className="rounded-lg bg-paper-200 px-2 py-1 text-[calc(14px*var(--fs))] tabular-nums text-ink-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-paper-200"
          />
          <button
            type="button"
            data-priority-range-clear="true"
            onClick={clearRange}
            disabled={!from && !to}
            className={cn(
              "rounded-full px-2 py-1 text-[calc(13.5px*var(--fs))] transition",
              from || to ? "bg-paper-200 text-ink-600 hover:bg-paper-300/70 hover:text-ink-900" : "text-ink-300",
            )}
          >
            전체 보기
          </button>
        </div>

        <div
          className="ml-auto flex items-center gap-1.5 text-[calc(14px*var(--fs))] text-ink-500"
          data-priority-count-control="true"
          title="우선순위 사분면마다 처음에 보여 줄 할 일 개수입니다"
        >
          <span>표시</span>
          <div className="inline-flex items-center gap-0.5 rounded-full border border-paper-300 bg-paper-200 p-0.5">
            <button
              type="button"
              aria-label="표시 개수 줄이기"
              data-priority-preview-step="-1"
              onClick={() => stepPreview(-1)}
              disabled={preview <= PRIORITY_PREVIEW_MIN}
              className={cn(
                "flex h-6 w-6 items-center justify-center rounded-full text-[calc(15px*var(--fs))] leading-none transition",
                preview <= PRIORITY_PREVIEW_MIN ? "text-ink-300" : "text-ink-600 hover:bg-white hover:text-ink-900",
              )}
            >
              −
            </button>
            <span data-priority-preview={preview} className="w-6 text-center text-[calc(14.5px*var(--fs))] font-semibold tabular-nums text-ink-800">
              {preview}
            </span>
            <button
              type="button"
              aria-label="표시 개수 늘리기"
              data-priority-preview-step="1"
              onClick={() => stepPreview(1)}
              disabled={preview >= PRIORITY_PREVIEW_MAX}
              className={cn(
                "flex h-6 w-6 items-center justify-center rounded-full text-[calc(15px*var(--fs))] leading-none transition",
                preview >= PRIORITY_PREVIEW_MAX ? "text-ink-300" : "text-ink-600 hover:bg-white hover:text-ink-900",
              )}
            >
              +
            </button>
          </div>
          <span className="text-ink-400">개씩</span>
        </div>
      </div>

      {rangeInvalid ? (
        <p data-priority-range-invalid="true" className="mt-1.5 text-[calc(13.5px*var(--fs))] leading-relaxed text-rose-600">
          시작일이 종료일보다 늦습니다. 기간을 다시 골라 주세요 — 지금은 전체를 보여 줍니다.
        </p>
      ) : null}

      {rangeActive ? (
        <p data-priority-range-note="true" className="mt-1.5 text-[calc(13.5px*var(--fs))] leading-relaxed text-ink-400">
          {from ? formatShort(from) : "처음"} ~ {to ? formatShort(to) : "끝"} 기간의 할 일만 보는 중
          {undated > 0 ? ` · 날짜 없는 할 일 ${undated}개는 빠집니다` : ""}
        </p>
      ) : null}

      {/* A63(B8): 폰(390px)에서는 사분면을 세로 한 줄로 — 가로로 밀지 않아도 네 칸이 다 보입니다.
          md 이상에서만 예전처럼 급함/안 급함 2×2 로 놓습니다. */}
      <div className="mt-3 md:overflow-x-auto">
        <div className="md:min-w-[42rem]">
          <div className="hidden grid-cols-[2.2rem_1fr_1fr] items-center gap-2 pb-1.5 text-center text-[calc(14px*var(--fs))] text-ink-400 md:grid">
            <span />
            <span>급함</span>
            <span>안 급함</span>
          </div>
          <div className="grid grid-cols-1 gap-2 md:grid-cols-[2.2rem_1fr_1fr]">
            <div className="hidden items-center justify-center text-[calc(14px*var(--fs))] text-ink-400 md:flex">
              <span className="writing-vertical">중요</span>
            </div>
            {card(quadrants[0])}
            {card(quadrants[1])}
            <div className="hidden items-center justify-center text-[calc(14px*var(--fs))] text-ink-400 md:flex">
              <span className="writing-vertical">안 중요</span>
            </div>
            {card(quadrants[2])}
            {card(quadrants[3])}
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * A40: `기록` 탭의 목록 — 처음 다섯 개만 보여 주고, 더 있으면 `펼치기`로 전부 봅니다.
 * 모든 줄에 날짜(와 시간)를 함께 적습니다.
 */
function ShowMoreList<T>({
  items,
  initial = 5,
  empty,
  render,
  listKey,
}: {
  items: T[];
  initial?: number;
  empty: string;
  render: (item: T, index: number) => React.ReactNode;
  listKey: string;
}) {
  const [expanded, setExpanded] = useState(false);
  if (items.length === 0) return <p className="text-[calc(14.5px*var(--fs))] text-ink-400">{empty}</p>;
  const shown = expanded ? items : items.slice(0, initial);
  return (
    <>
      <ul data-history-list={listKey} className="divide-y divide-paper-300/60">
        {shown.map((item, index) => render(item, index))}
      </ul>
      {items.length > initial ? (
        <button
          type="button"
          data-history-more={listKey}
          aria-expanded={expanded}
          onClick={() => setExpanded((current) => !current)}
          className="mt-1.5 rounded-full bg-paper-200 px-2.5 py-1 text-[calc(13.5px*var(--fs))] font-medium text-ink-500 transition hover:bg-paper-300/70 hover:text-ink-900"
        >
          {expanded ? "접기" : `${items.length - initial}개 더 보기 · 펼치기`}
        </button>
      ) : null}
    </>
  );
}

/** A40: 완료·취소한 일정 한 줄 — 날짜와 시간을 늘 함께 적습니다. */
function HistoryEventRow({
  event,
  onOpen,
}: {
  event: CalendarEvent;
  onOpen: () => void;
}) {
  const canceled = event.canceled;
  return (
    <li data-history-event={event.id} className="flex items-center gap-2 py-1.5">
      <CheckIcon size={11} className={cn("flex-none", canceled ? "text-ink-400" : "text-sage-500")} />
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left">
        <span className={cn("block truncate text-[calc(15px*var(--fs))]", canceled ? "text-ink-600 line-through" : "text-ink-700")}>
          {event.title}
        </span>
        {canceled && event.cancelReason ? (
          <span className="block truncate text-[calc(13px*var(--fs))] text-ink-400">{event.cancelReason}</span>
        ) : null}
      </button>
      {canceled ? <CancelBadge /> : null}
      <span className="flex-none whitespace-nowrap text-[calc(13px*var(--fs))] tabular-nums text-ink-400">
  <DateStampText text={scheduleDateLabel(event)} iso={event.date} isToday={!event.done && !event.canceled && eventPeriodIncludesDay(event)} />
</span>
    </li>
  );
}

function HistoryView({
  projects,
  tasks,
  records,
  events,
  routines,
  onOpenTask,
  onOpenProject,
  onOpenEvent,
  onOpenRoutine,
  onRestoreTask,
  onRestoreRoutine,
  onRestoreProject,
  onToggleHidden,
}: {
  projects: ProjectTask[];
  tasks: ProjectTask[];
  /** A104(RowDay P1-1): 프로젝트 카드의 최근 기록(바인더 일기). */
  records?: BinderEntry[];
  events: CalendarEvent[];
  routines: Routine[];
  onOpenTask: (id: string) => void;
  onOpenProject: (id: string) => void;
  onOpenEvent: (id: string) => void;
  onOpenRoutine: (id: string) => void;
  onRestoreTask: (task: ProjectTask) => void;
  onRestoreRoutine: (routine: Routine) => void;
  onRestoreProject: (project: ProjectTask) => void;
  /** A52: NOW 숨김 프로젝트를 기록 탭에서 바로 다시 보이게 합니다. */
  onToggleHidden: (project: ProjectTask) => void;
}) {
  /**
   * A52: `기록`과 `히스토리`를 한 화면으로 합쳤습니다. 지난 프로젝트·완료/취소한 할 일·일정·
   * 지난 루틴을 검색과 기간으로 한 번에 걸러 보고, 그 자리에서 꺼냅니다.
   * 진행 중인데 NOW 에서만 감춘 프로젝트는 기록과 섞이지 않게 따로 묶습니다.
   */
  const [query, setQuery] = useState("");
  const [range, setRange] = useState<{ from: string; to: string }>({ from: "", to: "" });
  const { from, to } = range;
  const rangeInvalid = Boolean(from && to && from > to);
  const rangeActive = Boolean(from || to) && !rangeInvalid;
  const q = query.trim().toLowerCase();
  const matchesQuery = (...texts: (string | null | undefined)[]) =>
    !q || texts.some((text) => (text ?? "").toLowerCase().includes(q));
  /** 기간은 '끝난 날'(없으면 잡아 둔 날·마감)로 봅니다 — 날짜가 없는 항목은 기간을 고르면 빠집니다. */
  const passesPeriod = (date: string | null | undefined) => {
    if (!rangeActive) return true;
    const day = (date ?? "").slice(0, 10);
    if (!day) return false;
    if (from && day < from) return false;
    if (to && day > to) return false;
    return true;
  };
  const filtered = Boolean(q) || rangeActive;
  const resetFilters = () => {
    setQuery("");
    setRange({ from: "", to: "" });
  };

  const alive = projects.filter((project) => !project.trash);
  /** A52: NOW 숨김만 켜 둔(=아직 진행 중인) 프로젝트 — 기록·완료와 따로 보여 줍니다. */
  const hiddenProjects = alive
    .filter((project) => project.hidden && !project.history && project.status !== "완료" && project.status !== "취소")
    .filter((project) => matchesQuery(project.title, project.category));
  const finishedProjects = alive
    .filter((project) => project.history || project.status === "완료" || project.status === "취소")
    .filter((project) => !(project.hidden && !project.history && project.status !== "완료" && project.status !== "취소"))
    .filter((project) => matchesQuery(project.title, project.category))
    .filter((project) => passesPeriod(finishedAt(project)))
    .sort((a, b) => (finishedAt(b) ?? "").localeCompare(finishedAt(a) ?? ""));
  const pastRoutines = routines
    .filter((routine) => routine.history)
    .filter((routine) => matchesQuery(routine.title, routine.category))
    .filter((routine) => passesPeriod(routine.date));
  /** A40: 기록 탭에도 일정 — 완료하거나 취소한 일정을 최근 날짜부터 모읍니다. */
  const finishedEvents = events
    .filter((event) => event.kind === "일정" && !event.trash && (event.done || event.canceled))
    .filter((event) => matchesQuery(event.title, event.cancelReason))
    .filter((event) => passesPeriod(event.endDate ?? event.date))
    .sort((a, b) => (b.endDate ?? b.date ?? "").localeCompare(a.endDate ?? a.date ?? ""));
  const doneTasks = tasks
    .filter((task) => task.status === "완료" && !task.trash)
    .filter((task) => matchesQuery(task.title, task.memo))
    .filter((task) => passesPeriod(finishedAt(task)))
    .sort((a, b) => (finishedAt(b) ?? "").localeCompare(finishedAt(a) ?? ""));
  const canceled = tasks
    .filter((task) => task.status === "취소" && !task.trash)
    .filter((task) => matchesQuery(task.title, task.cancelReason))
    .filter((task) => passesPeriod(finishedAt(task)))
    .sort((a, b) => (finishedAt(b) ?? "").localeCompare(finishedAt(a) ?? ""));
  const total = finishedProjects.length + doneTasks.length + canceled.length + finishedEvents.length + pastRoutines.length;

  return (
    <div className="mt-4 space-y-4" data-record-view="true">
      {/* A52: 검색 + 기간 — 지난 모든 기록을 한 번에 걸러 봅니다. */}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2" data-record-filter="true">
        <div className="relative w-full min-w-0 sm:w-[13rem]">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="기록 검색"
            aria-label="기록 검색"
            data-record-search="true"
            className="w-full rounded-lg bg-paper-200 px-2.5 py-1 text-[calc(14px*var(--fs))] text-ink-800 placeholder:text-ink-400 focus:bg-white focus:outline-none focus:ring-2 focus:ring-paper-200"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="검색 지우기"
              className="absolute right-1 top-1/2 -translate-y-1/2 rounded-full px-1 text-[calc(13px*var(--fs))] text-ink-400 hover:text-ink-700"
            >
              ✕
            </button>
          ) : null}
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          <span className="hidden text-[calc(14px*var(--fs))] text-ink-500 sm:inline">기간</span>
          <input
            type="date"
            aria-label="기록 시작일"
            data-record-from="true"
            value={from}
            onChange={(event) => setRange({ from: event.target.value, to })}
            className="rounded-lg bg-paper-200 px-2 py-1 text-[calc(14px*var(--fs))] tabular-nums text-ink-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-paper-200"
          />
          <span className="text-[calc(14px*var(--fs))] text-ink-300">~</span>
          <input
            type="date"
            aria-label="기록 종료일"
            data-record-to="true"
            value={to}
            onChange={(event) => setRange({ from, to: event.target.value })}
            className="rounded-lg bg-paper-200 px-2 py-1 text-[calc(14px*var(--fs))] tabular-nums text-ink-800 focus:bg-white focus:outline-none focus:ring-2 focus:ring-paper-200"
          />
          <button
            type="button"
            data-record-reset="true"
            onClick={resetFilters}
            disabled={!filtered}
            className={cn(
              "rounded-full px-2 py-1 text-[calc(13.5px*var(--fs))] transition",
              filtered ? "bg-paper-200 text-ink-600 hover:bg-paper-300/70 hover:text-ink-900" : "text-ink-300",
            )}
          >
            전체 보기
          </button>
        </div>
        <span className="ml-auto text-[calc(13.5px*var(--fs))] tabular-nums text-ink-400" data-record-count="true">
          {filtered ? `${total}건` : `기록 ${total}건`}
        </span>
      </div>

      {rangeInvalid ? (
        <p className="text-[calc(13.5px*var(--fs))] leading-relaxed text-rose-600">
          시작일이 종료일보다 늦습니다. 기간을 다시 골라 주세요 — 지금은 전체를 보여 줍니다.
        </p>
      ) : null}


      {/* A52: NOW 숨김만 켜 둔 프로젝트 — 기록과 섞이지 않게 따로. */}
      <section data-record-hidden="true">
        <h3 className="mb-2 flex items-baseline gap-1.5 text-[calc(15px*var(--fs))] font-semibold text-ink-900">
          <span className="inline-flex items-center gap-1.5">
            <LockIcon size={14} /> 숨김 프로젝트
          </span>
          <span className="text-[calc(13.5px*var(--fs))] font-normal text-ink-400">{hiddenProjects.length}</span>
          <span className="text-[calc(13px*var(--fs))] font-normal text-ink-400">진행 중 · NOW 에서만 감춤</span>
        </h3>
        {hiddenProjects.length === 0 ? (
          <p className="text-[calc(14.5px*var(--fs))] text-ink-400">
            {q ? "검색과 맞는 숨김 프로젝트가 없습니다." : "숨김으로 감춘 진행 중 프로젝트가 없습니다."}
          </p>
        ) : (
          <div className="cards-grid" style={{ "--proj-cols": 3 } as React.CSSProperties}>
            {hiddenProjects.map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                tasks={tasks}
                records={records}
                mode="history"
                restoreLabel="숨김 해제"
                onOpenProject={onOpenProject}
                onOpenTask={onOpenTask}
                onToggleTask={(task) => onRestoreTask(task)}
                onRestore={onToggleHidden}
              />
            ))}
          </div>
        )}
      </section>

      <section data-record-projects="true">
        <h3 className="mb-2 flex items-baseline gap-1.5 text-[calc(15px*var(--fs))] font-semibold text-ink-900">
          지난 프로젝트
          <span className="text-[calc(13.5px*var(--fs))] font-normal text-ink-400">{finishedProjects.length}</span>
        </h3>
        {finishedProjects.length === 0 ? (
          <p className="text-[calc(14.5px*var(--fs))] text-ink-400">
            {filtered ? "조건과 맞는 지난 프로젝트가 없습니다." : "완료했거나 기록으로 보낸 프로젝트가 아직 없습니다."}
          </p>
        ) : (
          <div className="cards-grid" style={{ "--proj-cols": 3 } as React.CSSProperties}>
            {finishedProjects.map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                tasks={tasks}
                records={records}
                mode="history"
                restoreLabel="기록에서 꺼내기"
                onOpenProject={onOpenProject}
                onOpenTask={onOpenTask}
                onToggleTask={(task) => onRestoreTask(task)}
                onRestore={onRestoreProject}
              />
            ))}
          </div>
        )}
      </section>

      <section className="rounded-2xl border border-paper-300 px-3.5 py-3" data-history-events="true">
        <h3 className="mb-2 flex items-baseline gap-1.5 text-[calc(15px*var(--fs))] font-semibold text-ink-900">
          완료·취소한 일정
          <span className="text-[calc(13.5px*var(--fs))] font-normal text-ink-400">{finishedEvents.length}</span>
        </h3>
        <ShowMoreList
          listKey="events"
          items={finishedEvents}
          empty={filtered ? "조건과 맞는 일정이 없습니다." : "완료하거나 취소한 일정이 아직 없습니다."}
          render={(event) => <HistoryEventRow event={event} onOpen={() => onOpenEvent(event.id)} />}
        />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="rounded-2xl border border-paper-300 px-3.5 py-3">
          <h3 className="mb-2 flex items-baseline gap-1.5 text-[calc(15px*var(--fs))] font-semibold text-ink-900">
            완료한 할 일
            <span className="text-[calc(13.5px*var(--fs))] font-normal text-ink-400">{doneTasks.length}</span>
          </h3>
          <ShowMoreList
            listKey="tasks"
            items={doneTasks}
            empty={filtered ? "조건과 맞는 할 일이 없습니다." : "완료한 할 일이 아직 없습니다."}
            render={(task) => (
              <li data-history-task={task.id} className="flex items-center gap-1.5 py-1.5">
                <CheckIcon size={11} className="flex-none text-sage-500" />
                <button type="button" onClick={() => onOpenTask(task.id)} className="min-w-0 flex-1 text-left">
                  <span className="block truncate text-[calc(15px*var(--fs))] text-ink-600">{task.title}</span>
                  <span className="block truncate text-[calc(13px*var(--fs))] text-ink-400">{recordDateLabel(task)}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onRestoreTask(task)}
                  className="flex-none rounded px-1.5 py-0.5 text-[calc(13px*var(--fs))] text-ink-400 hover:bg-paper-200 hover:text-ink-700"
                >
                  되살리기
                </button>
              </li>
            )}
          />
        </section>

        <section className="rounded-2xl border border-paper-300 px-3.5 py-3">
          <h3 className="mb-2 flex items-baseline gap-1.5 text-[calc(15px*var(--fs))] font-semibold text-ink-900">
            취소한 할 일
            <span className="text-[calc(13.5px*var(--fs))] font-normal text-ink-400">{canceled.length}</span>
          </h3>
          <ShowMoreList
            listKey="canceled"
            items={canceled}
            empty={filtered ? "조건과 맞는 취소 항목이 없습니다." : "취소한 할 일이 없습니다."}
            render={(task) => (
              <li data-history-canceled={task.id} className="flex items-center gap-2 py-1.5">
                <button type="button" onClick={() => onOpenTask(task.id)} className="min-w-0 flex-1 text-left">
                  <span className="flex items-center gap-1">
                    <CancelBadge />
                    <span className="truncate text-[calc(15px*var(--fs))] text-ink-600 line-through">{task.title}</span>
                  </span>
                  <span className="block truncate text-[calc(13px*var(--fs))] text-ink-400">
                    {recordDateLabel(task)}
                    {task.cancelReason ? ` · ${task.cancelReason}` : ""}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onRestoreTask(task)}
                  className="flex-none rounded px-1.5 py-0.5 text-[calc(13px*var(--fs))] text-ink-400 hover:bg-paper-200 hover:text-ink-700"
                >
                  되살리기
                </button>
              </li>
            )}
          />
        </section>

        <section className="rounded-2xl border border-paper-300 px-3.5 py-3 lg:col-span-2" data-record-routines="true">
          <h3 className="mb-2 flex items-baseline gap-1.5 text-[calc(15px*var(--fs))] font-semibold text-ink-900">
            지난 루틴
            <span className="text-[calc(13.5px*var(--fs))] font-normal text-ink-400">{pastRoutines.length}</span>
          </h3>
          {pastRoutines.length === 0 ? (
            <p className="text-[calc(14.5px*var(--fs))] text-ink-400">
              {filtered ? "조건과 맞는 루틴이 없습니다." : "기록으로 보낸 루틴이 여기에 모입니다."}
            </p>
          ) : (
            <ul className="divide-y divide-paper-300/60">
              {pastRoutines.map((routine) => (
                <li key={routine.id} className="flex items-center gap-2 py-1.5">
                  <button type="button" onClick={() => onOpenRoutine(routine.id)} className="min-w-0 flex-1 text-left">
                    <span className="block truncate text-[calc(15px*var(--fs))] text-ink-700">{routine.title}</span>
                    <span className="text-[calc(13px*var(--fs))] text-ink-400">
                      {routine.category} · {routine.unit || "루틴"}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onRestoreRoutine(routine)}
                    className="rounded px-1.5 py-0.5 text-[calc(13px*var(--fs))] text-ink-400 hover:bg-paper-200 hover:text-ink-700"
                  >
                    기록에서 꺼내기
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

/* ───────────────────────── A16: 히스토리 전용 화면 (A52 통합) ───────────────────────── */

/** A52: 숨긴 프로젝트 · 완료한 프로젝트 · History로 보낸 항목은 위 통합 `기록` 탭이 모두 보여 줍니다. */
