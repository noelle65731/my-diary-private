import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isAuthorized } from "@/lib/auth";
import { DB_IDS } from "@/lib/db-config";
import { hasNotionToken, queryDatabase, readPageBody } from "@/lib/notion";
import { mapCalendar, mapRoutine, mapTask } from "@/lib/notion-map";
import { extractJsonFence } from "@/lib/reminders";
import type { CalendarEvent, ProjectTask, Routine } from "@/lib/types";
import { addDaysISO, startOfWeekISO, weekDays } from "@/lib/date";
import { holidayName } from "@/lib/holidays";
import { findSystemPage, SETTINGS_PAGE_TITLE } from "@/lib/system-pages";
import { monthGridLength } from "@/lib/month-grid";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function kstTodayISO(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const y = parts.find((p) => p.type === "year")?.value ?? "2026";
  const m = parts.find((p) => p.type === "month")?.value ?? "01";
  const d = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${y}-${m}-${d}`;
}

function weekdayKoOf(iso: string): string {
  const names = ["일", "월", "화", "수", "목", "금", "토"];
  return names[new Date(`${iso}T00:00:00Z`).getUTCDay()] ?? "";
}

/**
 * Compact JSON API for iOS Scriptable native Lock Screen & Home Screen widgets.
 * By default (`nowOnly !== "0"`), strictly excludes items with `hidden === true` (NOW 숨김)
 * so items the user chose to hide stay off the widget.
 */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const secretParam = url.searchParams.get("secret")?.trim() || "";
  const envSecret = process.env.CRON_SECRET?.trim() || "";
  const secretOk = Boolean(envSecret && secretParam && secretParam === envSecret);

  if (!secretOk && !(await isAuthorized(request))) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const nowOnly = url.searchParams.get("nowOnly") !== "0";
  const weekStartParam = url.searchParams.get("weekStart");
  let weekStart: 0 | 1 = weekStartParam === "0" ? 0 : weekStartParam === "1" ? 1 : 1;

  const today = kstTodayISO();

  if (!hasNotionToken()) {
    return NextResponse.json({
      ok: true,
      today,
      weekStart,
      todayEvents: [],
      todayTasks: [],
      todayRoutines: { done: 0, total: 0, items: [] },
      upcoming7Days: [],
      rolling7Days: [],
      weekGrid: [],
      monthGrid: [],
      priority: { q1: [], q2: [], q3: [], q4: [] },
      habits: [],
    });
  }

  const [calPages, projPages, routPages] = await Promise.all([
    DB_IDS.calendar ? queryDatabase(DB_IDS.calendar).catch(() => []) : Promise.resolve([]),
    DB_IDS.projects ? queryDatabase(DB_IDS.projects).catch(() => []) : Promise.resolve([]),
    DB_IDS.routines ? queryDatabase(DB_IDS.routines).catch(() => []) : Promise.resolve([]),
  ]);

  const allCal = calPages.map(mapCalendar);

  // If weekStart was not explicitly passed, auto-read from hidden `[설정목록]` page!
  if (weekStartParam === null) {
    /* A135(C-01 · S-01): 공용 resolver — 최신 `updatedAt` 우선(중복이면 경고). */
    const settingsPage = findSystemPage(allCal, SETTINGS_PAGE_TITLE).page;
    if (settingsPage) {
      try {
        const body = await readPageBody(settingsPage.id);
        const parsed = extractJsonFence<{ settings?: { weekStartsOn?: 0 | 1 } }>(body.text);
        if (parsed?.settings?.weekStartsOn === 0 || parsed?.settings?.weekStartsOn === 1) {
          weekStart = parsed.settings.weekStartsOn;
        }
      } catch {
        /* fallback to Monday */
      }
    }
  }

  const events: CalendarEvent[] = allCal.filter(
    (e) =>
      !e.trash &&
      e.kind === "일정" &&
      !e.canceled &&
      !e.title.startsWith("[") &&
      (!nowOnly || !e.hidden),
  );

  const tasks: ProjectTask[] = projPages
    .map(mapTask)
    .filter(
      (t) =>
        !t.trash &&
        !t.history &&
        t.kind === "할 일" &&
        t.status !== "취소" &&
        (!nowOnly || !t.hidden),
    );

  const routines: Routine[] = routPages.map(mapRoutine).filter((r) => !r.trash && !r.history);

  // 1. Today events & tasks
  const todayEvents = events
    .filter((e) => e.date === today || (e.date <= today && (e.endDate ?? e.date) >= today))
    .sort((a, b) => (a.startTime ?? "00:00").localeCompare(b.startTime ?? "00:00"))
    .map((e) => ({
      title: e.title,
      startTime: e.startTime,
      endTime: e.endTime,
      category: e.category,
      done: e.done,
    }));

  const todayTasks = tasks
    .filter((t) => t.date === today || t.due === today)
    .sort((a, b) => {
      const rank = (s: ProjectTask["status"]) => (s === "진행 중" ? 0 : s === "미완료" ? 1 : s === "대기 중" ? 2 : 3);
      return rank(a.status) - rank(b.status) || (a.startTime ?? "99:99").localeCompare(b.startTime ?? "99:99");
    })
    .map((t) => ({
      title: t.title,
      status: t.status,
      category: t.category,
      startTime: t.startTime,
      urgent: t.urgent,
      important: t.important,
    }));

  // 1b. Upcoming 7 days (TOMORROW .. today+7) incomplete events & tasks — zero overlap with `today`!
  const tomorrow = addDaysISO(today, 1);
  const upcomingEnd = addDaysISO(today, 7);
  const upcoming7Days: {
    date: string;
    dayNum: number;
    weekday: string;
    title: string;
    startTime: string | null;
    type: "event" | "task";
    status?: string;
    category: string;
  }[] = [];
  for (const e of events) {
    if (e.done || !e.date) continue;
    if (e.date >= tomorrow && e.date <= upcomingEnd) {
      upcoming7Days.push({
        date: e.date,
        dayNum: Number(e.date.slice(8, 10)),
        weekday: weekdayKoOf(e.date),
        title: e.title,
        startTime: e.startTime,
        type: "event",
        category: e.category,
      });
    }
  }
  for (const t of tasks) {
    if (t.status === "완료") continue;
    /* A92: 기간 할 일은 기간 안의 날 가운데 위젯 창에 드는 첫 날(시작일, 없으면 마감일)에만 올립니다. */
    const d = t.date && t.date >= tomorrow && t.date <= upcomingEnd ? t.date : t.due && t.due >= tomorrow && t.due <= upcomingEnd ? t.due : null;
    if (d) {
      upcoming7Days.push({
        date: d,
        dayNum: Number(d.slice(8, 10)),
        weekday: weekdayKoOf(d),
        title: t.title,
        startTime: t.startTime,
        type: "task",
        status: t.status,
        category: t.category,
      });
    }
  }
  upcoming7Days.sort(
    (a, b) => a.date.localeCompare(b.date) || (a.startTime ?? "99:99").localeCompare(b.startTime ?? "99:99"),
  );

  // 1c. Rolling 7-day window centered on TODAY: [D-3, D-2, D-1, today, D+1, D+2, D+3]
  const rollingDays = Array.from({ length: 7 }, (_, i) => addDaysISO(today, i - 3));
  const rolling7Days = rollingDays.map((day) => {
    const isPast = day < today;
    const items: { title: string; type: "event" | "task"; category: string; done: boolean; status?: string }[] = [];
    for (const e of events) {
      if (e.date === day || (e.date <= day && (e.endDate ?? e.date) >= day)) {
        items.push({ title: e.title, type: "event", category: e.category, done: e.done });
      }
    }
    for (const t of tasks) {
      /* A92: 앱 하루 목록과 같이 시작일·마감일 모두에 보입니다. */
      if (t.date === day || t.due === day) {
        items.push({ title: t.title, type: "task", category: t.category, done: t.status === "완료", status: t.status });
      }
    }
    // Past 3 days: keep completed items visible for retro; Today & Future 3 days: incomplete first
    if (!isPast) {
      items.sort((a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0));
    }
    return {
      date: day,
      dayNum: Number(day.slice(8, 10)),
      weekday: weekdayKoOf(day),
      isHoliday: Boolean(holidayName(day)),
      isToday: day === today,
      isPast,
      isWeekend: weekdayKoOf(day) === "토" || weekdayKoOf(day) === "일",
      total: items.length,
      items: items.slice(0, 6),
    };
  });

  // 2. This week 7-day grid (up to 5 items per day)
  const wStart = startOfWeekISO(today, weekStart);
  const wDays = weekDays(wStart, weekStart);
  const wEnd = wDays[6]!;

  const weekGrid = wDays.map((day) => {
    const items: { title: string; type: "event" | "task"; category: string; done: boolean }[] = [];
    for (const e of events) {
      if (e.date === day || (e.date <= day && (e.endDate ?? e.date) >= day)) {
        items.push({ title: e.title, type: "event", category: e.category, done: e.done });
      }
    }
    for (const t of tasks) {
      if (t.date === day || t.due === day) {
        items.push({ title: t.title, type: "task", category: t.category, done: t.status === "완료" });
      }
    }
    return {
      date: day,
      dayNum: Number(day.slice(8, 10)),
      weekday: weekdayKoOf(day),
      isHoliday: Boolean(holidayName(day)),
      isToday: day === today,
      isWeekend: weekdayKoOf(day) === "토" || weekdayKoOf(day) === "일",
      total: items.length,
      items: items.slice(0, 8),
    };
  });

  // 3. Priority 4-quadrant (this week's incomplete tasks)
  const weekOpenTasks = tasks.filter((t) => {
    if (t.status === "완료") return false;
    const start = t.date ?? t.due;
    const end = t.due ?? t.date;
    return Boolean((start && end && start <= wEnd && end >= wStart) || (!start && (t.urgent || t.important)));
  });
  const toSlim = (t: ProjectTask) => ({ title: t.title, status: t.status, date: t.date });
  const priority = {
    q1: weekOpenTasks.filter((t) => t.urgent && t.important).slice(0, 6).map(toSlim),
    q2: weekOpenTasks.filter((t) => !t.urgent && t.important).slice(0, 6).map(toSlim),
    q3: weekOpenTasks.filter((t) => t.urgent && !t.important).slice(0, 6).map(toSlim),
    q4: weekOpenTasks.filter((t) => !t.urgent && !t.important).slice(0, 6).map(toSlim),
  };

  // 4. Month grid (smart 4 or 5 weeks)
  const firstOfMonth = `${today.slice(0, 7)}-01`;
  const mStart = startOfWeekISO(firstOfMonth, weekStart);
  /* A135(W-01): 35번째 칸(index 34)까지 이번 달이면 5주(35칸), 아니면 6주(42칸) — 6주 달의 월말이 잘리지 않게. */
  const totalMonthDays = monthGridLength(mStart, today.slice(0, 7));
  const mDays = Array.from({ length: totalMonthDays }, (_, i) => addDaysISO(mStart, i));
  const monthGrid = mDays.map((day) => {
    const items: { title: string; category: string; done: boolean }[] = [];
    for (const e of events) {
      if (e.date === day || (e.date <= day && (e.endDate ?? e.date) >= day)) {
        items.push({ title: e.title, category: e.category, done: e.done });
      }
    }
    for (const t of tasks) {
      if (t.date === day || t.due === day) {
        items.push({ title: t.title, category: t.category, done: t.status === "완료" });
      }
    }
    items.sort((a, b) => (a.done ? 1 : 0) - (b.done ? 1 : 0));
    const wd = weekdayKoOf(day);
    return {
      date: day,
      dayNum: Number(day.slice(8, 10)),
      weekday: wd,
      isHoliday: Boolean(holidayName(day)),
      inMonth: day.slice(0, 7) === today.slice(0, 7),
      isToday: day === today,
      count: items.length,
      items: items.slice(0, 5),
    };
  });

  // 5. Weekly habits (top 6 active non-hidden routines)
  const activeRoutines = routines
    .filter((r) => r.kind === "루틴" && (!nowOnly || !r.hidden))
    .sort((a, b) => (a.sort ?? 999) - (b.sort ?? 999))
    .slice(0, 6);
  const checks = routines.filter((r) => r.kind === "날짜별 체크" && (r.execCount ?? 0) > 0);
  const habits = activeRoutines.map((r) => {
    const daysDone = wDays.map((d) =>
      checks.some((c) => c.date === d && (c.routineIds.includes(r.id) || c.title === r.title)),
    );
    return {
      title: r.title,
      days: daysDone,
      doneCount: daysDone.filter(Boolean).length,
    };
  });

  const todayRoutineItems = activeRoutines.map((r) => ({
    title: r.title,
    done: checks.some((c) => c.date === today && (c.routineIds.includes(r.id) || c.title === r.title)),
  }));
  const todayRoutines = {
    done: todayRoutineItems.filter((r) => r.done).length,
    total: todayRoutineItems.length,
    items: todayRoutineItems,
  };

  return NextResponse.json(
    {
      ok: true,
      today,
      todayLabel: `${Number(today.slice(5, 7))}월 ${Number(today.slice(8, 10))}일 (${weekdayKoOf(today)})`,
      weekStart,
      weekHeaders: weekStart === 1 ? ["월", "화", "수", "목", "금", "토", "일"] : ["일", "월", "화", "수", "목", "금", "토"],
      todayEvents,
      todayTasks,
      todayRoutines,
      upcoming7Days: upcoming7Days.slice(0, 30),
      rolling7Days,
      weekGrid,
      monthGrid,
      priority,
      habits,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
