"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { calendarEventMode, type CalendarEvent, type ModeFilter, type ProjectTask, type Routine } from "@/lib/types";
import { addDaysISO, daysInMonth, diffDays, formatClock, formatPeriod, formatShort, isSameISO, monthMatrix, todayISO, weekdayKo } from "@/lib/date";
import { eventDdayBadge, taskDdayBadge } from "@/lib/dday";
import { DdayPillIf } from "@/components/calendar/DdayPill";
import { holidayName } from "@/lib/holidays";
import { lunarShortLabel } from "@/lib/lunar";
import { cn, matchesMode } from "@/lib/utils";
import { routineTone, taskTone, toneVividColor } from "@/components/common/tone";
import { useEventColors } from "@/state/event-colors";
import { useCategoryColors } from "@/state/category-colors";
import { useProjectColors } from "@/state/project-colors";
import { CheckIcon, PlayTriIcon } from "@/components/icons";
import { routineCountForDay } from "@/components/calendar/calendar-utils";
import { MonthSidePanel } from "@/components/calendar/MonthSidePanel";
import { CalendarItemContextMenu, type CalendarCtxState } from "@/components/calendar/CalendarItemContextMenu";
import { DayListPanel, type DayListItem } from "@/components/calendar/DayListPanel";
import { spanDayLanes, spanSegments, isSpanned } from "@/components/calendar/span-bars";
import { useDnd } from "@/components/common/dnd";
import { ReminderBell } from "@/components/common/ReminderBell";
import {
  applyGroupOrder,
  buildDayItems,
  dayItemGroup,
  dayItemKey,
  dayItemTitle,
  groupOf,
  moveWithinGroup,
  shiftWithinGroup,
  useDayOrder,
  type DayOrderItem,
} from "@/lib/day-order";
import { pushToast } from "@/lib/toast-bus";
import { useTodayISO } from "@/lib/use-today";
import { isInsideHorizontalScroller, isSwipeBlockedTarget } from "@/lib/use-horizontal-swipe";

interface MonthViewProps {
  cursor: string;
  events: CalendarEvent[];
  tasks: ProjectTask[];
  routines: Routine[];
  mode: ModeFilter;
  /** A39: NOW 모드가 켜져 있을 때는 NOW 숨김 항목까지 가립니다. */
  nowOnly?: boolean;
  /** A119: 날짜 숫자 옆 초소형 음력(1일·15일) 표시 — 설정 `showLunar` 와 연동 */
  showLunar?: boolean;
  /** A122: `오늘` 버튼으로 중앙 스크롤된 직후 오늘 칸에 0.8초 반짝임 */
  todayPulse?: boolean;
  weekStartsOn: 0 | 1;
  showWeekends: boolean;
  /** A3: titles shown per day before the rest folds into `할 일 N` / `+N 더`. */
  dayItems: 3 | 4 | 5;
  /** A44: 고정 줄의 `할 일` 토글 — 끄면 칸에는 일정만, 할 일은 `할 일 N개`로만 보입니다. */
  showTasks?: boolean;
  /** Bumped by the calendar tab when an opened detail's X closes every layer. */
  closeDayListSignal?: number;
  onSelectDay: (day: string) => void;
  /** A21: 한 주 줄(빈 공간)을 누르면 그 주의 주간 보기로 — `day`는 그 주 아무 날이나 됩니다. */
  onSelectWeek?: (day: string) => void;
  /** A40: 좌우 스와이프(터치·트랙패드·마우스 끌기)로 이전/다음 달 — 1은 다음 달. */
  onMonthShift?: (direction: number) => void;
  onOpenEvent: (id: string) => void;
  onOpenTask: (id: string) => void;
  /** A10: a tap on the month checkbox completes the task, a second tap clears it. */
  onToggleTask?: (task: ProjectTask) => void;
  onUpdateEvent: (id: string, patch: Record<string, unknown>) => void;
  /** A49: 시간 없는 할 일도 `정렬`을 다시 매겨 순서를 바꿉니다. */
  onUpdateTask?: (id: string, patch: Record<string, unknown>) => void;
  onCreate: (date: string) => void;
  /** A32: 그 날짜로 새 할 일을 더합니다. */
  onCreateTask: (date: string) => void;
  onRoutineCount: (routine: Routine, date: string, count: number) => void;
  /** B5: dragging a chip onto another date moves the 일정/할 일 there. */
  onMoveItem?: (type: "event" | "task", id: string, date: string, fromDay?: string) => void;
  /** A41: 연결 막대를 끌어 옮기기 — 날짜만 바뀌고 기간·시간은 그대로입니다. */
  onMoveSpan?: (id: string, date: string) => void;
  /** A41: 연결 막대 양끝을 끌어 기간 늘리기/줄이기. */
  onResizeSpan?: (id: string, side: "start" | "end", day: string) => void;
  /** A41: 하루 목록의 `이 주간으로 이동` — 그 날이 속한 주의 주간 보기로 갑니다. */
  onGoWeek?: (day: string) => void;
}

type CellItem = DayListItem;

/** A41: 연결 막대 한 줄의 높이와 줄 사이 간격 */
const BAR_HEIGHT = 18;
const BAR_GAP = 2;
/** A106: 막대 한 줄이 차지하는 높이(막대 18 + 간격 2) — 날짜 칸은 지나가는 막대 수 × 이 값만큼 내려서 시작합니다. */
const LANE_PITCH = BAR_HEIGHT + BAR_GAP;
/** A137(#3): 다일 막대는 어느 화면 폭에서도 1줄 고정(18px) — 안쪽 제목은 whitespace-nowrap + overflow-hidden(clip, `…` 없음). */
const BAR_FULL_HEIGHT = BAR_HEIGHT;
/** A137: 날짜 칸 글자(일정·할 일 제목)는 기존 칸 크기 그대로 두고 2줄(max-h 2.4em · leading 1.2)만 채운 뒤 넘치는 부분은 clip. */
const CELL_TITLE_CLIP = "block max-h-[2.4em] leading-[1.2] overflow-hidden break-all";

export function MonthView({
  cursor,
  events,
  tasks,
  routines,
  mode,
  nowOnly = false,
  showLunar = true,
  todayPulse = false,
  weekStartsOn,
  showWeekends,
  dayItems,
  showTasks = true,
  closeDayListSignal = 0,
  onSelectDay,
  onSelectWeek,
  onMonthShift,
  onOpenEvent,
  onOpenTask,
  onToggleTask,
  onUpdateEvent,
  onUpdateTask,
  onRoutineCount,
  onMoveItem,
  onMoveSpan,
  onResizeSpan,
  onGoWeek,
  onCreate,
  onCreateTask,
}: MonthViewProps) {
  const today = useTodayISO();
  const { toneFor, toneForTask, taskColorOf } = useEventColors();
  /** A19: 분류에 직접 고른 색이 있으면 할 일 점·배지에 그 색을 씁니다. */
  const categoryColor = useCategoryColors();
  /** A19: 할 일 밑줄은 그 할 일이 속한 프로젝트의 색을 그대로 씁니다. */
  const { pastelOf } = useProjectColors();
  const dnd = useDnd();
  const [ctxMenu, setCtxMenu] = useState<CalendarCtxState | null>(null);
  /** A41: 폰(좁은 화면)에서는 날짜 숫자를 눌러도 하루 목록이 먼저 열립니다. */
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const query = window.matchMedia("(max-width: 1023px)");
    const sync = () => setNarrow(query.matches);
    sync();
    query.addEventListener("change", sync);
    return () => query.removeEventListener("change", sync);
  }, []);
  const projectById = useMemo(
    () => new Map(tasks.filter((task) => task.kind === "프로젝트").map((task) => [task.id, task])),
    [tasks],
  );
  const year = Number(cursor.slice(0, 4));
  const month0 = Number(cursor.slice(5, 7)) - 1;
  const matrix = useMemo(() => monthMatrix(year, month0, weekStartsOn), [year, month0, weekStartsOn]);
  const weekdays = weekStartsOn === 1 ? ["월", "화", "수", "목", "금", "토", "일"] : ["일", "월", "화", "수", "목", "금", "토"];
  const days = useMemo(
    () => Array.from({ length: daysInMonth(year, month0) }, (_, i) => `${year}-${String(month0 + 1).padStart(2, "0")}-${String(i + 1).padStart(2, "0")}`),
    [year, month0],
  );

  /** A day list opened from a cell — the month stays on screen behind it. */
  const [openDay, setOpenDay] = useState<string | null>(null);
  /** A108/A111: 마우스 오버 시 해당 일정·할 일 색의 연한 배경으로 강조. */
  const [hoveredEventId, setHoveredEventId] = useState<string | null>(null);
  const [hoveredTaskId, setHoveredTaskId] = useState<string | null>(null);

  useEffect(() => {
    if (closeDayListSignal === 0) return;
    setOpenDay(null);
  }, [closeDayListSignal]);

  /* ── A40: 좌우로 넘겨 이전/다음 달 — 손가락·트랙패드·마우스 끌기 모두 같은 자리에서 합니다.
     항목 끌기(HTML5 drag)와 누르기는 그대로 두기 위해, 마우스 끌기는 빈칸·날짜에서만 시작합니다. ── */
  const swipeStart = useRef<{ x: number; y: number } | null>(null);
  const mouseSwipe = useRef<{ x: number; y: number } | null>(null);
  /** A49: 항목을 끄는 동안에는 달 넘기기(스와이프)를 잠깁니다 — 손을 떼는 순간 달이 넘어가지 않게. */
  const swipeBlockUntil = useRef(0);
  const wheelDelta = useRef(0);
  const wheelLock = useRef(0);
  const suppressClick = useRef(0);
  const [swipeShift, setSwipeShift] = useState(0);

  const shiftMonth = (direction: number) => {
    if (!onMonthShift) return;
    // 스와이프 직후의 클릭은 무시합니다 — 달이 넘어가며 다른 날의 목록이 열리지 않게.
    suppressClick.current = performance.now() + 450;
    setSwipeShift(0);
    onMonthShift(direction);
  };

  const onTouchStart = (event: React.TouchEvent<HTMLElement>) => {
    if (event.touches.length !== 1) {
      swipeStart.current = null;
      return;
    }
    /* A123: 입력창·끌고 있는 항목·가로 스크롤 영역에서 시작한 터치는 스와이프로 보지 않습니다. */
    const target = event.target as HTMLElement;
    if (isSwipeBlockedTarget(target) || isInsideHorizontalScroller(target)) {
      swipeStart.current = null;
      return;
    }
    const touch = event.touches[0];
    swipeStart.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
  };

  const onTouchEnd = (event: React.TouchEvent<HTMLElement>) => {
    if (performance.now() < swipeBlockUntil.current) {
      swipeStart.current = null;
      setSwipeShift(0);
      return;
    }
    const start = swipeStart.current;
    swipeStart.current = null;
    setSwipeShift(0);
    if (!start) return;
    const touch = event.changedTouches[0];
    if (!touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) > 52 && Math.abs(dx) > Math.abs(dy) * 1.3) shiftMonth(dx < 0 ? 1 : -1);
  };

  const onPointerDownGrid = (event: React.PointerEvent<HTMLElement>) => {
    if (event.pointerType !== "mouse" || event.button !== 0) return;
    const target = event.target as HTMLElement | null;
    // 날짜 숫자·항목·+N·막대는 자기 동작을 합니다(끌기 시작으로 오인하지 않게).
    if (target?.closest("[data-month-item], [data-day-num], [data-month-more], [data-month-span], button, a")) return;
    mouseSwipe.current = { x: event.clientX, y: event.clientY };
  };

  const onPointerMoveGrid = (event: React.PointerEvent<HTMLElement>) => {
    const start = mouseSwipe.current;
    if (!start) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (Math.abs(dy) > 40 && Math.abs(dy) > Math.abs(dx)) {
      mouseSwipe.current = null;
      setSwipeShift(0);
      return;
    }
    if (Math.abs(dx) > 20) setSwipeShift(Math.max(-28, Math.min(28, dx * 0.25)));
  };

  const endMouseSwipe = (event: React.PointerEvent<HTMLElement>) => {
    const start = mouseSwipe.current;
    mouseSwipe.current = null;
    if (!start) return;
    const dx = event.clientX - start.x;
    setSwipeShift(0);
    if (Math.abs(dx) > 60) shiftMonth(dx < 0 ? 1 : -1);
  };

  const onWheelGrid = (event: React.WheelEvent<HTMLElement>) => {
    if (Math.abs(event.deltaX) < 12 || Math.abs(event.deltaX) < Math.abs(event.deltaY) * 1.15) return;
    const now = performance.now();
    if (now < wheelLock.current) return;
    wheelDelta.current += event.deltaX;
    if (Math.abs(wheelDelta.current) > 70) {
      const direction = wheelDelta.current > 0 ? 1 : -1;
      wheelDelta.current = 0;
      wheelLock.current = now + 650;
      shiftMonth(direction);
    }
  };

  /**
   * A39: 고른 분류(업무·개인·공부·사용자 분류)가 일정·할 일·루틴 모두에 똑같이 걸립니다.
   * 예전에는 `hidden` 만 보아 어떤 분류를 눌러도 같은 내용이 나왔습니다.
   */
  const hiddenProjectIds = useMemo(
    () => new Set(tasks.filter((item) => item.kind === "프로젝트" && item.hidden).map((item) => item.id)),
    [tasks],
  );
  const hideHidden = nowOnly || mode === "custom";
  const activeEvents = events.filter(
    (event) =>
      event.kind === "일정" &&
      matchesMode(mode, event, calendarEventMode(event.category)) &&
      !(hideHidden && (event.hidden || event.projectIds.some((id) => hiddenProjectIds.has(id)))),
  );
  const activeTasks = tasks.filter(
    (task) =>
      task.kind === "할 일" &&
      matchesMode(mode, task, task.category) &&
      task.status !== "취소" &&
      !(hideHidden && (task.hidden || task.projectIds.some((id) => hiddenProjectIds.has(id)))),
  );
  const routineTemplates = useMemo(
    () =>
      routines.filter(
        (routine) => routine.kind === "루틴" && !routine.history && matchesMode(mode, routine, routine.category) && !(nowOnly && routine.hidden),
      ),
    [routines, mode, nowOnly],
  );

  /** A49: 하루 안의 순서 — 같은 층·같은 시각 안에서만 바뀝니다. */
  const dayOrder = useDayOrder();
  /** A49: 이 날의 일정·할 일을 3층으로 — 종일 → 시간 지정(일정+할 일 시각 순) → 시간 없음. */
  const itemsForDay = (day: string): CellItem[] => buildDayItems(activeEvents, activeTasks, day, dayOrder);
  /**
   * 날짜 칸은 종일 일정(위의 색 막대)과 여러 날 일정(연결 막대)을 빼고, 시간 지정·시간 없는
   * 항목만 보여 줍니다. `할 일` 토글이 꺼져 있으면 일정만.
   * A41: 여러 날 일정은 위의 연결 막대로 그립니다.
   * A44: 하루짜리 종일 일정도 같은 색 막대로 그리므로 목록에서는 뺍니다.
   */
  const cellItemsForDay = (day: string): CellItem[] =>
    itemsForDay(day)
      .filter((item) => showTasks || item.type === "event")
      /* A136(#3): 좁은 화면(narrow)에서는 하루짜리 종일 일정을 막대로 그리지 않고 날짜 칸 항목으로 보여 줍니다.
         한 칸(약 52px)짜리 막대에는 제목·D-day 배지·종이 가로로 들어가지 않아 글자가 한 자씩 세로로 늘어서거나
         잘렸습니다. 여러 날 일정(막대)은 그대로 막대로 둡니다. */
      .filter((item) => !(item.type === "event" && ((item.event.allDay && !narrow) || isSpanned(item.event))));

  /** A49: 한 묶음(같은 층·같은 시각) 안에서 한 칸 위/아래로 옮깁니다. */
  const reorderItem = (day: string, item: DayOrderItem, direction: -1 | 1) => {
    const group = groupOf(itemsForDay(day), dayItemGroup(item));
    applyGroupOrder(day, group, shiftWithinGroup(group, dayItemKey(item), direction), {
      updateEvent: onUpdateEvent,
      updateTask: (id, patch) => onUpdateTask?.(id, patch),
    });
  };

  /** A49: 같은 날 두 항목 사이로 끌어 놓았을 때 — 같은 묶음일 때만 순서를 바꿉니다. */
  const reorderDrop = (day: string, item: DayOrderItem, targetKey: string, after: boolean): boolean => {
    const group = groupOf(itemsForDay(day), dayItemGroup(item));
    if (!group.some((entry) => dayItemKey(entry) === targetKey)) {
      pushToast("시작 시각이 다르면 시간순이 먼저라 순서를 바꿀 수 없습니다");
      return false;
    }
    return applyGroupOrder(day, group, moveWithinGroup(group, dayItemKey(item), targetKey, after), {
      updateEvent: onUpdateEvent,
      updateTask: (id, patch) => onUpdateTask?.(id, patch),
    });
  };

  /**
   * A49: 날짜 칸의 한 칩을 끕니다 — 같은 날 같은 층·같은 시각의 칩 위에 놓으면 그 자리로 순서가
   * 바뀌고, 다른 날짜 칸·다른 날의 칩에 놓으면 그 날짜로 옮겨집니다(PC·손가락 모두 같은 동작).
   */
  const startItemDrag = (pointerEvent: React.PointerEvent<HTMLElement>, item: DayOrderItem, day: string) => {
    if (!onMoveItem && !onUpdateTask) return;
    const type = item.type === "event" ? "event" : "task";
    const id = item.type === "event" ? item.event.id : item.task.id;
    const group = dayItemGroup(item);
    dnd.start(
      pointerEvent,
      { kind: type, id, label: dayItemTitle(item) },
      (target, point) => {
        if (!target) return;
        const targetKey = target.data.key;
        const targetDay = target.data.day ?? day;
        /* 같은 날 같은 묶음 위 — 그 자리로 순서 바꾸기 */
        if (target.zone === "month-order" && targetKey && targetDay === day) {
          if (target.data.group && target.data.group !== group) {
            pushToast("시작 시각이 다르면 시간순이 먼저라 순서를 바꿀 수 없습니다");
            return;
          }
          reorderDrop(day, item, targetKey, point.y > target.rect.top + target.rect.height / 2);
          return;
        }
        /* 다른 날 — 그 날짜로 옮기기 */
        if (target.data.day && target.data.day !== day) onMoveItem?.(type, id, target.data.day, day);
      },
      {
        onStart: () => {
          swipeBlockUntil.current = performance.now() + 60000;
        },
        onEnd: () => {
          swipeBlockUntil.current = performance.now() + 500;
        },
        getHint: (target, point) => {
          const targetKey = target.data.key;
          const targetDay = target.data.day ?? day;
          if (target.zone === "month-order" && targetKey && targetDay === day) {
            if (target.data.group && target.data.group !== group) return "시간이 달라 순서를 바꿀 수 없음";
            return point.y > target.rect.top + target.rect.height / 2 ? "아래로 순서 바꾸기" : "위로 순서 바꾸기";
          }
          if (target.data.day && target.data.day !== day) return `${formatShort(target.data.day)}로 옮기기`;
          return null;
        },
      },
    );
  };

  /** 한 칩이 차지하는 높이(px) — 설정한 개수만큼은 잘리지 않고 보이도록 행 최소 높이를 잡습니다. */
  const chipRow = 22;
  const cellMinHeight = 28 + dayItems * chipRow + (dayItems - 1) * 2 + 6;

  const openDayDate = openDay;
  const openDayItems = openDayDate ? itemsForDay(openDayDate) : [];

  /** A41: 연결 막대를 끌어 옮깁니다 — 날짜만 바뀌고 기간·시각은 그대로입니다. */
  const startSpanDrag = (pointerEvent: React.PointerEvent<HTMLElement>, segment: ReturnType<typeof spanSegments>[number], cells: string[]) => {
    if (!onMoveSpan) return;
    if (pointerEvent.pointerType === "mouse" && pointerEvent.button !== 0) return;
    const fromDay = cells[segment.startIdx] ?? segment.event.date;
    dnd.start(
      pointerEvent,
      { kind: "event", id: segment.event.id, label: segment.event.title },
      (target) => {
        if (!target?.data.day) return;
        const delta = diffDays(target.data.day, fromDay);
        if (delta === 0) return;
        onMoveSpan(segment.event.id, addDaysISO(segment.event.date, delta));
      },
      {
        getHint: (target) => {
          if (!target.data.day) return null;
          const delta = diffDays(target.data.day, fromDay);
          if (delta === 0) return null;
          return `${formatShort(addDaysISO(segment.event.date, delta))}로 옮기기`;
        },
      },
    );
  };

  /** A41: 막대 양끝을 끌어 기간을 늘리거나 줄입니다. */
  const startSpanResize = (
    pointerEvent: React.PointerEvent<HTMLElement>,
    segment: ReturnType<typeof spanSegments>[number],
    side: "start" | "end",
  ) => {
    if (!onResizeSpan) return;
    pointerEvent.stopPropagation();
    if (pointerEvent.pointerType === "mouse" && pointerEvent.button !== 0) return;
    dnd.start(
      pointerEvent,
      { kind: "event", id: segment.event.id, label: segment.event.title },
      (target) => {
        if (!target?.data.day) return;
        onResizeSpan(segment.event.id, side, target.data.day);
      },
      {
        getHint: (target) => {
          if (!target.data.day) return null;
          return side === "end" ? `${formatShort(target.data.day)}까지 늘리기` : `${formatShort(target.data.day)}부터 시작`;
        },
      },
    );
  };

  const openCell = (day: string) => setOpenDay(day);

  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col">
      <div className="grid flex-none grid-cols-7 border-b border-line">
        {weekdays.map((label, index) => {
          const dow = weekStartsOn === 1 ? (index + 1) % 7 : index;
          return (
            <div
              key={label}
              className={cn(
                "py-1.5 pl-3 text-left text-[calc(14px*var(--fs))]",
                dow === 6 ? "text-blue-500" : dow === 0 ? "text-red-400" : "text-ink-400",
              )}
            >
              {label}
            </div>
          );
        })}
      </div>

      <div
        className="flex min-h-0 flex-1 flex-col overflow-y-auto"
        style={{ touchAction: "pan-y" }}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        onTouchCancel={() => {
          swipeStart.current = null;
          setSwipeShift(0);
        }}
        onPointerDown={onPointerDownGrid}
        onPointerMove={onPointerMoveGrid}
        onPointerUp={endMouseSwipe}
        onPointerCancel={() => {
          mouseSwipe.current = null;
          setSwipeShift(0);
        }}
        onPointerLeave={() => {
          mouseSwipe.current = null;
          setSwipeShift(0);
        }}
        onWheel={onWheelGrid}
        onClickCapture={(event) => {
          if (performance.now() < suppressClick.current) {
            event.stopPropagation();
            event.preventDefault();
          }
        }}
      >
        <div className="flex min-h-0 flex-1 flex-col transition-transform duration-150" style={{ transform: `translateX(${swipeShift}px)` }}>
          {matrix.map((row, rowIndex) => {
            const cells = showWeekends
              ? row
              : row.filter((_, index) => {
                  const dow = new Date(`${row[index]}T12:00:00`).getDay();
                  return dow !== 0 && dow !== 6;
                });
            const weekStartDay = row[0] ?? cells[0] ?? cursor;
            const columnStyle = { gridTemplateColumns: `repeat(${cells.length}, minmax(0,1fr))` } as React.CSSProperties;
            /** A41: 이 줄에서 이어지는 여러 날 일정 — 날짜 칸 위에 긴 막대로 놓입니다.
             *  A44: 하루짜리 종일 일정도 같은 막대(형광펜 바)로 놓습니다. A136(#3): 좁은 화면에서는 하루짜리 종일 일정을
             *  칸 항목으로 보여 주고(막대는 글자가 세로로 쪼개져서), 여러 날 일정만 막대로 둡니다. */
            const segments = spanSegments(activeEvents, cells, { includeAllDaySingles: !narrow });
            const lanes = segments.reduce((max, segment) => Math.max(max, segment.lane + 1), 0);
            /** A106(안 2): 날짜 칸마다 그 칸을 지나가는 막대 수 — 막대가 없는 날은 0이라 날짜 숫자 바로 밑부터 항목이 올라옵니다. */
            const dayLanes = spanDayLanes(segments, cells.length);
            /* A137(#3): 막대가 다시 1줄 고정으로 슬림해져, 좁은 화면에서도 예약 높이를 원래(LANE_PITCH 20px/lane)대로 되돌립니다. */
            const barsHeight = lanes * LANE_PITCH;
            return (
              <div
                key={rowIndex}
                data-month-row={weekStartDay}
                onClick={(event) => {
                  // A21: 한 주 전체가 '주간 보기'로 가는 줄입니다. 날짜·일정·할 일·더보기는
                  // 각자 할 일을 하도록 그대로 두고, 줄의 빈 공간만 주간 이동으로 씁니다.
                  const target = event.target as HTMLElement;
                  if (!onSelectWeek) return;
                  if (target.closest("[data-month-cell]")) return;
                  if (target.closest("[data-month-head]")) return;
                  if (target.closest("[data-month-item]") || target.closest("[data-day-num]") || target.closest("[data-month-more]")) return;
                  onSelectWeek(weekStartDay);
                }}
                className="group/row relative flex min-h-0 flex-1 flex-col border-b border-line transition-colors last:border-b-0"
                style={{ minHeight: cellMinHeight + barsHeight }}
              >
                {/* 오늘 날짜 칸 강조 테두리 박스 — 날짜 숫자부터 항목 끝까지 한 번에 감쌉니다. */}
                {(() => {
                  const todayIdx = cells.findIndex((day) => isSameISO(day, today));
                  if (todayIdx < 0) return null;
                  return (
                    <div
                      aria-hidden="true"
                      data-month-today-box={today}
                      className={cn(
                        "pointer-events-none absolute inset-y-0 z-10 rounded-[6px] border-2 border-ink-900/75 bg-accent-50/25",
                        todayPulse && "today-pulse",
                      )}
                      style={{
                        left: `${(todayIdx / cells.length) * 100}%`,
                        width: `${(1 / cells.length) * 100}%`,
                      }}
                    />
                  );
                })()}
                {/* 날짜 숫자 줄 — 폰에서는 여기를 눌러도 그 날 목록이 먼저 열립니다. */}
                <div className="grid flex-none" style={columnStyle}>
                  {cells.map((day) => {
                    const inMonth = day.slice(0, 7) === cursor.slice(0, 7);
                    const holiday = holidayName(day);
                    const lunar = lunarShortLabel(day, showLunar);
                    const isToday = isSameISO(day, today);
                    const dow = new Date(`${day}T12:00:00`).getDay();
                    return (
                      <div
                        key={day}
                        data-month-head={day}
                        onClick={() => openCell(day)}
                        className={cn(
                          "flex min-w-0 flex-wrap items-center gap-x-1 px-0.5 pt-1 md:flex-nowrap md:justify-between md:px-2",
                          !inMonth && "bg-paper-200/25",
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-0.5">
                        <button
                          type="button"
                          data-day-num={day}
                          title={narrow ? `${formatShort(day)} ${weekdayKo(day)}요일 · 그 날 목록` : `${formatShort(day)} ${weekdayKo(day)}요일 · 하루 보기`}
                          aria-label={narrow ? `${formatShort(day)} 그 날 목록` : `${formatShort(day)} 하루 보기`}
                          onClick={(event) => {
                            // A21: 넓은 화면에서는 날짜 숫자가 그 날의 일간 보기로 갑니다.
                            // A41: 폰에서는 어느 것을 눌러도 그 날의 일정·할 일 목록이 먼저 열립니다.
                            event.stopPropagation();
                            if (narrow) openCell(day);
                            else onSelectDay(day);
                          }}
                          className={cn(
                            "flex h-[1.25rem] min-w-[1.25rem] items-center justify-center rounded-full px-1 text-[calc(14px*var(--fs))] font-medium tabular-nums transition md:h-[1.4rem] md:min-w-[1.4rem] md:text-[calc(15px*var(--fs))]",
                            isToday
                              ? "bg-ink-900 text-white"
                              : holiday || dow === 0
                                ? "text-red-500"
                                : dow === 6
                                  ? "text-blue-600"
                                  : inMonth
                                    ? "text-ink-700"
                                    : "text-ink-300",
                            !isToday && "hover:bg-paper-200",
                            "hover:ring-1 hover:ring-inset hover:ring-ink-900/15",
                          )}
                        >
                          {Number(day.slice(8, 10))}
                        </button>
                        {/* A119: 양력 숫자 바로 옆 초소형 음력 — 1일·15일만, 아주 작고 연하게 */}
                        {lunar ? (
                          <span
                            data-lunar-label="true"
                            className="min-w-0 break-all text-[calc(9.5px*var(--fs))] leading-none tabular-nums text-ink-400"
                          >
                            {lunar}
                          </span>
                        ) : null}
                        </span>
                        {holiday ? (
                          <span className="ml-auto min-w-0 break-all text-right text-[calc(11px*var(--fs))] text-red-500 md:text-[calc(12px*var(--fs))]">
                            {holiday}
                          </span>
                        ) : null}
                      </div>
                    );
                  })}
                </div>

                {/* A106(안 2): 종일·기간 막대는 날짜 칸과 같은 CSS grid 위에 놓고(grid-column: 시작 칸 / span 폭,
                    grid-row: lane + 1), 날짜 칸은 그 칸을 지나가는 막대 수(dayLanes)만큼 아래 행에서 시작합니다.
                    A137(#3): 막대 행은 LANE_PITCH(18+2=20px) 고정 — 막대는 늘 한 줄(18px)이라 390px 좁은 칸에서도
                    행 높이가 부풀지 않고, 아래 날짜 칸이 원래대로 넓게 남습니다. */}
                <div
                  className="relative grid min-h-0 flex-1"
                  style={{
                    ...columnStyle,
                    gridTemplateRows: lanes > 0 ? `repeat(${lanes}, ${LANE_PITCH}px) minmax(0, 1fr)` : "minmax(0, 1fr)",
                  }}
                  data-month-body={weekStartDay}
                >
                  {lanes > 0
                    ? segments.map((segment) => {
                      const tone = toneFor(segment.event);
                      /* A129: 막대의 끝날이 그 일정의 D-day 기준일(끝일)이면 배지 — dday:1 켠 일정만. */
                      const segBadge = eventDdayBadge(segment.event, cells[segment.startIdx + segment.span - 1] ?? "", today, { compact: narrow });
                      return (
                        <button
                          key={`${segment.event.id}-${segment.startIdx}`}
                          type="button"
                          data-month-span={segment.event.id}
                          data-month-span-start={segment.startIdx}
                          data-month-span-end={segment.startIdx + segment.span - 1}
                          onPointerDown={(pointerEvent) => startSpanDrag(pointerEvent, segment, cells)}
                          onClick={(event) => {
                            event.stopPropagation();
                            const box = event.currentTarget.getBoundingClientRect();
                            const ratio = box.width > 0 ? (event.clientX - box.left) / box.width : 0;
                            const offset = Math.max(0, Math.min(segment.span - 1, Math.floor(ratio * segment.span)));
                            openCell(cells[segment.startIdx + offset] ?? segment.event.date);
                          }}
                          title={`${segment.event.title} · ${formatPeriod(segment.event.date, segment.event.endDate, segment.event.allDay ? null : segment.event.startTime, segment.event.allDay ? null : segment.event.endTime, { weekday: false })}`}
                          className={cn(
                            /* A134: 오른쪽 끝 배지(D+1 등)가 막대 둥근 모서리에 붙지 않도록 오른쪽 여백을 px-1.5 → pr-2 로.
                               A137(#3·안 A): 원래대로 1줄 고정(18px) + overflow-hidden(clip) — `…`·`>` 없이 한 줄 끝까지 채웁니다. */
                            "relative z-[5] flex h-[18px] items-center gap-1 overflow-hidden border pl-1.5 pr-2 text-left text-[calc(12.5px*var(--fs))] font-medium leading-[16px] transition",
                            segment.cutStart ? "rounded-l-none border-l-0" : "rounded-l-md",
                            segment.cutEnd ? "rounded-r-none border-r-0" : "rounded-r-md",
                            tone.bg,
                            tone.border,
                            tone.solidText,
                            segment.event.canceled && "line-through opacity-50",
                            segment.event.done && "line-through opacity-60",
                          )}
                          style={{
                            gridColumn: `${segment.startIdx + 1} / span ${segment.span}`,
                            gridRow: `${segment.lane + 1}`,
                            marginLeft: 1,
                            marginRight: 1,
                            height: BAR_FULL_HEIGHT,
                            alignSelf: "start",
                          }}
                        >
                          {onResizeSpan ? (
                            <span
                              role="separator"
                              aria-label={`${segment.event.title} 시작일 늘리기`}
                              data-month-span-handle="start"
                              onPointerDown={(pointerEvent) => startSpanResize(pointerEvent, segment, "start")}
                              onClick={(event) => event.stopPropagation()}
                              className="absolute inset-y-0 left-0 w-[9px] cursor-ew-resize rounded-l-md bg-black/[0.06] opacity-60 transition hover:opacity-100"
                            />
                          ) : null}
                          <span className={cn("flex min-w-0 flex-1 items-center gap-1", onResizeSpan && "pl-1.5")}>
                            {/* A137(안 A): 1줄 고정 막대의 제목 — 줄바꿈 없이 한 줄로 채우고 넘치는 부분만 clip(`…` 없음). */}
                            <span className="min-w-0 flex-1 overflow-hidden whitespace-nowrap">
                              {segment.event.startTime ? <span className="mr-1 hidden tabular-nums opacity-80 md:inline">{formatClock(segment.event.startTime)}</span> : null}
                              {segment.event.title}
                            </span>
                            {/* A129: 막대 배지는 막대 오른쪽 끝(기준 날짜 = 끝일 칸)에 붙입니다. A134: 모바일 `D-day` 폭 미세 조정. */}
                            <DdayPillIf
                              badge={segBadge}
                              kind="event"
                              className="px-[2px] text-[calc(9.5px*var(--fs))] font-semibold leading-[16px] tracking-[-0.02em] md:px-[3px] md:text-[calc(10.5px*var(--fs))] md:tracking-normal"
                            />
                            <ReminderBell resource="calendar" targetId={segment.event.id} size={11} compact />
                          </span>
                          {onResizeSpan ? (
                            <span
                              role="separator"
                              aria-label={`${segment.event.title} 끝날 늘리기`}
                              data-month-span-handle="end"
                              onPointerDown={(pointerEvent) => startSpanResize(pointerEvent, segment, "end")}
                              onClick={(event) => event.stopPropagation()}
                              className="absolute inset-y-0 right-0 w-[9px] cursor-ew-resize rounded-r-md bg-black/[0.06] opacity-60 transition hover:opacity-100"
                            />
                          ) : null}
                        </button>
                      );
                    })
                    : null}

                  {/* 그 날의 일정 칩·할 일 — 지나가는 막대 바로 아래에서 시작합니다. */}
                  {cells.map((day, dayIndex) => {
                    const inMonth = day.slice(0, 7) === cursor.slice(0, 7);
                    const items = cellItemsForDay(day);
                    const visibleItems = items.slice(0, dayItems);
                    const rest = items.slice(dayItems);
                    const restTasks = rest.filter((item) => item.type === "task").length;
                    const restEvents = rest.length - restTasks;
                    /* A44: `할 일` 토글이 꺼져 있어도 그 날 할 일이 있는지는 연한 회색으로 보입니다. */
                    const hiddenTaskCount = showTasks ? 0 : activeTasks.filter((task) => task.date === day || task.due === day).length;
                    return (
                      <div
                        key={day}
                        data-month-cell={day}
                        /* A33: 하루 목록 시트에서 끌어온 항목을 이 날짜로 놓을 수 있습니다. */
                        data-drop-zone="month-day"
                        data-drop-day={day}
                        data-month-cell-lanes={dayLanes[dayIndex] ?? 0}
                        onClick={() => openCell(day)}
                        style={{
                          gridColumn: `${dayIndex + 1}`,
                          gridRow: `${(dayLanes[dayIndex] ?? 0) + 1} / ${lanes + 2}`,
                        }}
                        className={cn(
                          "group relative min-h-0 overflow-hidden border-r border-line px-0.5 pb-1 last:border-r-0 md:px-2 md:pb-1",
                          !inMonth && "bg-paper-200/25",
                        )}
                      >
                        <div className="space-y-[2px]">
                          {visibleItems.map((item) => {
                            if (item.type === "event") {
                              const tone = toneFor(item.event);
                              const vivid = toneVividColor(tone);
                              /* A129: D-day로 표시(dday:1)를 켜고 기준 날짜가 이 날인 일정에만 디데이 배지. */
                              const eventBadge = eventDdayBadge(item.event, day, today, { compact: narrow });
                              const evTitle = item.event.startTime
                                ? `${formatClock(item.event.startTime)} ${item.event.title}`
                                : item.event.title;
                              return (
                                <button
                                  key={item.event.id}
                                  data-month-item={item.event.id}
                                  type="button"
                                  /* A49: 같은 시간대 안에서 끌어 순서를 바꾸고, 다른 날짜 칸에 놓으면 옮깁니다. */
                                  data-month-order-item={dayItemKey(item)}
                                  data-drop-zone="month-order"
                                  data-drop-key={dayItemKey(item)}
                                  data-drop-group={dayItemGroup(item)}
                                  data-drop-day={day}
                                  title={evTitle}
                                  onPointerDown={(pointerEvent) => startItemDrag(pointerEvent, item, day)}
                                  onMouseEnter={() => setHoveredEventId(item.event.id)}
                                  onMouseLeave={() => setHoveredEventId((cur) => (cur === item.event.id ? null : cur))}
                                  onClick={(event) => {
                                    // A108: 개별 일정은 중간 목록을 거치지 않고 바로 상세/수정 창을 엽니다.
                                    event.stopPropagation();
                                    onOpenEvent(item.event.id);
                                  }}
                                  onContextMenu={(event) => {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    setCtxMenu({ kind: "event", item: item.event, x: event.clientX, y: event.clientY });
                                  }}
                                  className={cn(
                                    /* A135(#4): 좁은 칸(narrow)에서는 제목이 한 줄 폭을 다 쓰고 배지·종은 아래 줄로 내려 글자가 최대한 차도록. */
                                    "flex w-full items-start gap-1 rounded px-0.5 py-[1px] text-left text-[calc(13px*var(--fs))] leading-[1.3] text-ink-900 transition md:px-1 md:text-[calc(14px*var(--fs))] md:leading-[1.35]",
                                    narrow && "flex-wrap",
                                    item.event.canceled && "line-through opacity-50",
                                    /* A34: 완료한 일정도 할 일처럼 제목에 줄을 긋습니다. */
                                    item.event.done && "line-through opacity-60",
                                  )}
                                  style={
                                    hoveredEventId === item.event.id && vivid
                                      ? { backgroundColor: `color-mix(in srgb, ${vivid} 15%, transparent)` }
                                      : undefined
                                  }
                                >
                                  {item.event.startTime ? (
                                    <span
                                      className="hidden flex-none font-bold tabular-nums md:inline"
                                      style={vivid ? { color: vivid } : undefined}
                                    >
                                      {formatClock(item.event.startTime)}
                                    </span>
                                  ) : null}
                                  <span className={cn("min-w-0 text-ink-900", CELL_TITLE_CLIP, narrow && "flex-1 basis-[calc(100%-0.9rem)]")}>
                                    {item.event.title}
                                  </span>
                                  <DdayPillIf
                                    badge={eventBadge}
                                    kind="event"
                                    /* A134: 390px 월간 좁은 칸에서 `D-day` 가 넘치지 않도록 모바일 글자·여백 미세 조정. */
                                    className="mt-[1px] px-[2px] text-[calc(9.5px*var(--fs))] font-semibold leading-[1.4] tracking-[-0.02em] md:mt-0 md:px-[3px] md:text-[calc(10.5px*var(--fs))] md:tracking-normal"
                                  />
                                  <ReminderBell resource="calendar" targetId={item.event.id} size={11} compact className="mt-[2px]" />
                                </button>
                              );
                            }
                            const taskDone = item.task.status === "완료";
                            const taskColor = toneForTask(item.task);
                            const owner = item.task.projectIds[0] ? projectById.get(item.task.projectIds[0]!) : undefined;
                            /* A19: 네모 배경 대신 프로젝트 색 밑줄 하나 — 프로젝트가 없으면 옅은 회색. */
                            const underline = owner ? pastelOf(owner.id).line : "rgb(var(--c-ink-300))";
                            const taskTip = item.task.startTime
                              ? `${formatClock(item.task.startTime)} ${item.task.title}`
                              : item.task.title;
                            return (
                              <div
                                key={item.task.id}
                                data-month-item={item.task.id}
                                data-month-order-item={dayItemKey(item)}
                                data-drop-zone="month-order"
                                data-drop-key={dayItemKey(item)}
                                data-drop-group={dayItemGroup(item)}
                                data-drop-day={day}
                                onPointerDown={(pointerEvent) => startItemDrag(pointerEvent, item, day)}
                                /* A135(#4): 좁은 칸에서는 제목이 한 줄 폭을 다 쓰고 디데이 배지는 아래 줄로 — 글자가 최대한 차도록. */
                                className={cn(
                                  "flex min-h-[1rem] w-full items-center gap-[1px] px-0.5 py-[1px] md:min-h-[1.05rem] md:gap-1 md:px-1",
                                  narrow && "flex-wrap",
                                )}
                              >
                                <button
                                  type="button"
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    onToggleTask?.(item.task);
                                  }}
                                  aria-label={
                                    taskDone
                                      ? `${item.task.title} 완료 해제`
                                      : item.task.status === "진행 중"
                                        ? `${item.task.title} 진행 중 · 눌러서 완료`
                                        : `${item.task.title} 완료`
                                  }
                                  aria-pressed={taskDone}
                                  title={
                                    taskDone
                                      ? "다시 누르면 시작 전"
                                      : item.task.status === "진행 중"
                                        ? "진행 중 · 누르면 완료"
                                        : "누르면 진행 중/완료"
                                  }
                                  className={cn(
                                    "flex h-[10px] w-[10px] flex-none items-center justify-center rounded-[2px] border transition md:h-[11px] md:w-[11px] md:rounded-[3px]",
                                    taskDone
                                      ? owner
                                        ? "border-transparent text-white"
                                        : cn(taskColor.solid, taskColor.solidText, "border-transparent")
                                      : item.task.status === "진행 중"
                                        ? "border-sky-500 bg-sky-50 text-sky-600"
                                        : owner
                                          ? "bg-white hover:opacity-80"
                                          : "border-ink-300 hover:border-ink-500",
                                  )}
                                  style={
                                    owner && item.task.status !== "진행 중"
                                      ? taskDone
                                        ? { backgroundColor: underline, borderColor: underline }
                                        : { borderColor: underline }
                                      : undefined
                                  }
                                >
                                  {taskDone ? <CheckIcon size={7} /> : item.task.status === "진행 중" ? <PlayTriIcon size={7} /> : null}
                                </button>
                                <button
                                  type="button"
                                  title={taskTip}
                                  onMouseEnter={() => setHoveredTaskId(item.task.id)}
                                  onMouseLeave={() => setHoveredTaskId((cur) => (cur === item.task.id ? null : cur))}
                                  onClick={(event) => {
                                    // A108: 개별 할 일도 중간 목록을 거치지 않고 바로 상세/수정 창을 엽니다.
                                    event.stopPropagation();
                                    onOpenTask(item.task.id);
                                  }}
                                  onContextMenu={(event) => {
                                    event.preventDefault();
                                    event.stopPropagation();
                                    setCtxMenu({ kind: "task", item: item.task, x: event.clientX, y: event.clientY });
                                  }}
                                  className={cn(
                                    "flex min-w-0 flex-1 items-center gap-0.5 rounded px-0.5 text-left text-[calc(13px*var(--fs))] leading-[1.35] text-ink-900 transition md:text-[calc(14px*var(--fs))] md:leading-[1.45]",
                                    narrow && "min-w-[calc(100%-0.95rem)]",
                                    taskDone && "text-ink-400 line-through",
                                  )}
                                  style={
                                    hoveredTaskId === item.task.id
                                      ? { backgroundColor: `color-mix(in srgb, ${underline} 16%, transparent)` }
                                      : undefined
                                  }
                                  data-project-underline={owner ? owner.id : "none"}
                                >
                                  <span
                                    className={cn("min-w-0 px-0.5", CELL_TITLE_CLIP)}
                                    style={{
                                      background: `linear-gradient(transparent 62%, color-mix(in srgb, ${underline} ${taskDone ? 22 : 52}%, transparent) 62%)`,
                                    }}
                                  >
                                    {item.task.startTime ? (
                                      <span className="mr-1 hidden font-semibold tabular-nums text-ink-900 md:inline">
                                        {formatClock(item.task.startTime)}
                                      </span>
                                    ) : null}
                                    {item.task.title}
                                  </span>
                                  <ReminderBell resource="projects" targetId={item.task.id} size={11} compact />
                                </button>
                                {/* A129: 마감일 칸에만 디데이 배지 — 할 일 D-N/D-day/D+N, 완료·취소는 고정 `마감`.
                                    A134: 당일 표기는 좁은 칸에서도 `D-day` 하나로 통일.
                                    프로젝트 행은 기간이 길어 좁은 칸에서 제목을 밀어내므로 할 일에만 붙입니다. */}
                                {(() => {
                                  const taskBadge = taskDdayBadge(item.task, day, today, { compact: narrow });
                                  if (!taskBadge) return null;
                                  return (
                                    <DdayPillIf
                                      badge={taskBadge}
                                      kind="task"
                                      title={`${formatShort(item.task.date ?? day)}부터 이어진 할 일의 마감일`}
                                      /* A134: 390px 월간(53.6px 칸)에서도 `D-day` 알약이 칸을 넘지 않도록 모바일만 글자·좌우 여백을 미세 조정(overflowCell 0). */
                                      className="px-[2px] text-[calc(9.5px*var(--fs))] font-medium leading-[1.5] tracking-[-0.02em] md:px-[3px] md:text-[calc(11.5px*var(--fs))] md:tracking-normal"
                                    />
                                  );
                                })()}
                              </div>
                            );
                          })}
                          {restTasks > 0 ? (
                            <button
                              type="button"
                              data-month-more={day}
                              onClick={(event) => {
                                event.stopPropagation();
                                openCell(day);
                              }}
                              className="block w-full px-0.5 text-left text-[calc(13px*var(--fs))] text-ink-500 hover:text-ink-800 md:px-1 md:text-[calc(13.5px*var(--fs))]"
                            >
                              할 일 {restTasks}
                            </button>
                          ) : null}
                          {restEvents > 0 ? (
                            <button
                              type="button"
                              data-month-more={day}
                              onClick={(event) => {
                                event.stopPropagation();
                                openCell(day);
                              }}
                              className="block w-full px-0.5 text-left text-[calc(13px*var(--fs))] text-ink-400 hover:text-ink-700 md:px-1 md:text-[calc(13.5px*var(--fs))]"
                            >
                              +{restEvents} 더
                            </button>
                          ) : null}
                          {hiddenTaskCount > 0 ? (
                            <button
                              type="button"
                              data-month-task-count={day}
                              onClick={(event) => {
                                event.stopPropagation();
                                openCell(day);
                              }}
                              aria-label={`${formatShort(day)} 할 일 ${hiddenTaskCount}개 — 눌러서 그 날 목록 열기`}
                              className="block w-full break-all px-0.5 text-left text-[calc(11.5px*var(--fs))] leading-tight text-ink-300 hover:text-ink-500 md:px-1 md:text-[calc(13px*var(--fs))]"
                            >
                              할 일 {hiddenTaskCount}개
                            </button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {onSelectWeek ? (
                  /* 넓은 화면: 그 주 줄에 마우스를 올릴 때만 나타나는 '이 주 보기'.
                     A41: 폰에서는 오른쪽 '주간 보기' 기둥을 없앴습니다(위의 연간·월간·주간 버튼으로 갑니다). */
                  <button
                    type="button"
                    data-week-link-wide={weekStartDay}
                    onClick={(event) => {
                      event.stopPropagation();
                      onSelectWeek(weekStartDay);
                    }}
                    aria-label={`${formatShort(weekStartDay)}부터 한 주 주간 보기`}
                    title="이 주 주간 보기"
                    className="pointer-events-none absolute right-1 top-1 z-20 hidden items-center gap-0.5 rounded-full border border-paper-300 bg-white/95 px-1.5 py-[1px] text-[calc(11.5px*var(--fs))] font-medium leading-[1.3] text-ink-500 opacity-0 shadow-sm transition hover:border-ink-900 hover:text-ink-900 group-hover/row:pointer-events-auto group-hover/row:opacity-100 group-focus-within/row:pointer-events-auto group-focus-within/row:opacity-100 lg:flex"
                  >
                    이 주 보기
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      {/* A112: 모바일 월간 하단에 '이번 달 마감·디데이'를 '이번 달 루틴'보다 먼저 표시 */}
      <div className="mt-2 max-h-[36%] flex-none space-y-3 overflow-y-auto xl:hidden">
        <MonthSidePanel
          cursor={cursor}
          events={activeEvents}
          tasks={activeTasks}
          routines={routineTemplates}
          hideRoutines
          onOpenTask={onOpenTask}
          onOpenEvent={onOpenEvent}
          onOpenRoutine={() => {}}
          onToggleTask={onToggleTask}
        />
        {routineTemplates.length > 0 ? (
          <div className="space-y-2 border-t border-paper-200 pt-2">
            <h3 className="text-[calc(15px*var(--fs))] font-semibold text-ink-900">이번 달 루틴</h3>
            <div className="grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-4">
              {routineTemplates.map((routine, index) => (
                <RoutineHeat key={routine.id} routine={routine} routines={routines} days={days} index={index} onCount={(date, count) => onRoutineCount(routine, date, count)} />
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {openDayDate ? (
        <DayListPanel
          day={openDayDate}
          items={openDayItems}
          onClose={() => setOpenDay(null)}
          onGoDay={() => {
            setOpenDay(null);
            onSelectDay(openDayDate);
          }}
          onGoWeek={
            onGoWeek
              ? () => {
                  setOpenDay(null);
                  onGoWeek(openDayDate);
                }
              : undefined
          }
          onCreateEvent={() => onCreate(openDayDate)}
          onCreateTask={() => onCreateTask(openDayDate)}
          onOpenEvent={onOpenEvent}
          onOpenTask={onOpenTask}
          onToggleTask={onToggleTask}
          onReorder={(item, direction) => reorderItem(openDayDate, item, direction)}
          onMoveItem={(type, id, date) => onMoveItem?.(type, id, date, openDayDate)}
        />
      ) : null}
      <CalendarItemContextMenu
        state={ctxMenu}
        onClose={() => setCtxMenu(null)}
        onOpenEvent={onOpenEvent}
        onOpenTask={onOpenTask}
      />
    </div>
  );
}

export function RoutineHeat({
  routine,
  routines,
  days,
  index,
  weekStartsOn = 1,
  onCount,
}: {
  routine: Routine;
  routines: Routine[];
  days: string[];
  index: number;
  weekStartsOn?: 0 | 1;
  onCount: (date: string, count: number) => void;
}) {
  const target = routine.targetCount ?? 1;
  const tone = routineTone(index);
  const today = useTodayISO();
  const doneCount = days.filter((day) => routineCountForDay(routines, routine, day) >= target).length;
  const scheduledCount = days.filter((day) => {
    const label = weekdayKo(day);
    return routine.repeatDays.length === 0 || routine.repeatDays.includes(label);
  }).length;
  const weekdayLabels =
    weekStartsOn === 0 ? ["일", "월", "화", "수", "목", "금", "토"] : ["월", "화", "수", "목", "금", "토", "일"];
  const firstDay = days[0];
  const leadingBlanks = firstDay
    ? (() => {
        const dow = new Date(`${firstDay}T12:00:00`).getDay();
        return weekStartsOn === 0 ? dow : (dow + 6) % 7;
      })()
    : 0;

  return (
    /* A121: 이번 달 루틴 미니 달력 — 패딩·칸 높이·글자를 줄여 스크롤 없이 더 많은 루틴이 한눈에 들어옵니다(테두리 1px 유지). */
    <div data-routine-heat={routine.id} className="rounded-2xl border border-line p-2">
      <header className="flex items-start justify-between gap-1.5">
        <div className="flex min-w-0 items-center gap-1">
          <span className={cn("flex h-4 w-4 flex-none items-center justify-center rounded text-[calc(11px*var(--fs))]", tone.soft, tone.text)}>루</span>
          {/* A137: 루틴 미니 달력 머리글도 `…` 말줄임 대신 2줄 고정 clip. */}
          <span className="min-w-0 break-all max-h-[2.4em] leading-[1.2] overflow-hidden text-[calc(13px*var(--fs))] font-semibold text-ink-900">{routine.title}</span>
        </div>
        <span className="flex-none text-[calc(13px*var(--fs))] font-semibold tabular-nums text-ink-900">
          {doneCount}
          <span className="text-[calc(12px*var(--fs))] font-normal text-ink-400">/{scheduledCount}</span>
        </span>
      </header>
      <div className="mt-1 grid grid-cols-7 gap-0.5 text-center">
        {weekdayLabels.map((lbl) => (
          <span
            key={lbl}
            className={cn(
              "text-[calc(10px*var(--fs))] leading-none",
              lbl === "토" ? "text-blue-500/80" : lbl === "일" ? "text-rose-400/80" : "text-ink-300",
            )}
          >
            {lbl}
          </span>
        ))}
      </div>
      <div className="mt-0.5 grid grid-cols-7 gap-0.5">
        {Array.from({ length: leadingBlanks }).map((_, blankIdx) => (
          <span key={`blank-${blankIdx}`} className="h-[1.35rem] xl:h-[1.2rem]" aria-hidden="true" />
        ))}
        {days.map((day) => {
          const label = weekdayKo(day);
          const scheduled = routine.repeatDays.length === 0 || routine.repeatDays.includes(label);
          const count = routineCountForDay(routines, routine, day);
          const done = count >= target;
          const past = day < today;
          const isToday = day === today;
          const future = day > today;
          return (
            <button
              key={day}
              type="button"
              onClick={() => onCount(day, done ? 0 : count + 1)}
              title={`${formatShort(day)} · ${count}/${target}`}
              className={cn(
                "relative flex h-[1.35rem] items-center justify-center rounded-md text-[calc(12px*var(--fs))] tabular-nums transition xl:h-[1.2rem] xl:text-[calc(11px*var(--fs))]",
                done
                  ? cn(tone.solid, "font-semibold", tone.solidText)
                  : future || !scheduled
                    ? "bg-transparent text-ink-300"
                    : past
                      ? "bg-paper-200 text-ink-400 hover:bg-paper-300"
                      : "bg-paper-200/70 text-ink-400 hover:bg-paper-300",
                isToday && "ring-1 ring-inset ring-ink-900",
              )}
            >
              {Number(day.slice(8, 10))}
              {count > 0 && !done ? (
                <span className="absolute -right-0.5 -top-0.5 rounded-full bg-ink-900 px-[3px] text-[calc(10px*var(--fs))] font-semibold leading-[0.7rem] text-white">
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
