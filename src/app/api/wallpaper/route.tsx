import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";
import { isAuthorized } from "@/lib/auth";
import { DB_IDS } from "@/lib/db-config";
import { hasNotionToken, queryDatabase } from "@/lib/notion";
import { mapCalendar, mapRoutine, mapTask } from "@/lib/notion-map";
import type { CalendarEvent, ProjectTask, Routine } from "@/lib/types";
import { addDaysISO, startOfWeekISO, weekDays } from "@/lib/date";
import { monthGridLength } from "@/lib/month-grid";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type WallpaperMode =
  | "month"
  | "week-strip"
  | "priority-today"
  | "priority-week"
  | "split"
  | "week-board"
  | "habits";

type WallpaperTheme = "dark" | "light";

const WIDTH = 1170;
const HEIGHT = 2532;

/* ───────────── Pretendard Full Korean OTF Loader (cached in memory) ───────────── */
const PRETENDARD_SEMIBOLD_URL =
  "https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/packages/pretendard/dist/public/static/Pretendard-SemiBold.otf";
const PRETENDARD_BOLD_URL =
  "https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/packages/pretendard/dist/public/static/Pretendard-Bold.otf";

let cachedRegularFont: ArrayBuffer | null = null;
let cachedBoldFont: ArrayBuffer | null = null;

async function fetchOtf(url: string): Promise<ArrayBuffer | null> {
  try {
    const res = await fetch(url, { cache: "force-cache" });
    if (!res.ok) return null;
    return await res.arrayBuffer();
  } catch {
    return null;
  }
}

async function loadFonts() {
  if (!cachedRegularFont) cachedRegularFont = await fetchOtf(PRETENDARD_SEMIBOLD_URL);
  if (!cachedBoldFont) cachedBoldFont = await fetchOtf(PRETENDARD_BOLD_URL);
  const fonts: { name: string; data: ArrayBuffer; weight: 400 | 700; style: "normal" }[] = [];
  if (cachedRegularFont) fonts.push({ name: "Pretendard", data: cachedRegularFont, weight: 400, style: "normal" });
  if (cachedBoldFont) fonts.push({ name: "Pretendard", data: cachedBoldFont, weight: 700, style: "normal" });
  return fonts;
}

/* ───────────── KST Date Helpers ───────────── */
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

function yearProgress(today: string): { year: number; percent: number; daysLeft: number } {
  const year = Number(today.slice(0, 4));
  const start = new Date(`${year}-01-01T00:00:00Z`).getTime();
  const end = new Date(`${year + 1}-01-01T00:00:00Z`).getTime();
  const cur = new Date(`${today}T00:00:00Z`).getTime();
  const totalDays = Math.round((end - start) / 86_400_000);
  const passed = Math.max(1, Math.round((cur - start) / 86_400_000) + 1);
  return {
    year,
    percent: Math.min(100, Math.round((passed / totalDays) * 100)),
    daysLeft: Math.max(0, totalDays - passed),
  };
}

function formatMonthDayLabel(iso: string): string {
  const m = Number(iso.slice(5, 7));
  const d = Number(iso.slice(8, 10));
  return `${m}월 ${d}일`;
}

function weekdayKoOf(iso: string): string {
  const names = ["일", "월", "화", "수", "목", "금", "토"];
  const dt = new Date(`${iso}T00:00:00Z`);
  return names[dt.getUTCDay()] ?? "";
}

function truncate(text: string, max: number): string {
  const clean = text.trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

/* ───────────── Theme Palette ───────────── */
interface Palette {
  bg: string;
  cardBg: string;
  cardBorder: string;
  subCardBg: string;
  text: string;
  subText: string;
  mutedText: string;
  divider: string;
  todayBg: string;
  todayText: string;
  barTrack: string;
  barFill: string;
  chipColors: string[];
  chipText: string;
  q1: { accent: string; soft: string; border: string };
  q2: { accent: string; soft: string; border: string };
  q3: { accent: string; soft: string; border: string };
  q4: { accent: string; soft: string; border: string };
  habitDone: string;
  habitEmpty: string;
}

function paletteOf(theme: WallpaperTheme, transparent: boolean): Palette {
  if (theme === "light") {
    return {
      bg: transparent ? "transparent" : "linear-gradient(180deg, #F6F8FB 0%, #FFFFFF 48%, #EEF2F7 100%)",
      cardBg: transparent ? "rgba(255, 255, 255, 0.82)" : "rgba(255, 255, 255, 0.94)",
      cardBorder: transparent ? "rgba(255, 255, 255, 0.65)" : "rgba(15, 23, 42, 0.11)",
      subCardBg: transparent ? "rgba(241, 245, 249, 0.72)" : "rgba(241, 245, 249, 0.85)",
      text: "#0F172A",
      subText: "#334155",
      mutedText: "#64748B",
      divider: "rgba(15, 23, 42, 0.10)",
      todayBg: "#0F172A",
      todayText: "#FFFFFF",
      barTrack: "rgba(15, 23, 42, 0.12)",
      barFill: "#0F172A",
      chipColors: ["#EF4444", "#3B82F6", "#10B981", "#F59E0B", "#8B5CF6", "#EC4899"],
      chipText: "#FFFFFF",
      q1: { accent: "#DC2626", soft: "rgba(254, 226, 226, 0.70)", border: "rgba(220, 38, 38, 0.30)" },
      q2: { accent: "#2563EB", soft: "rgba(219, 234, 254, 0.70)", border: "rgba(37, 99, 235, 0.30)" },
      q3: { accent: "#D97706", soft: "rgba(254, 243, 199, 0.75)", border: "rgba(217, 119, 6, 0.30)" },
      q4: { accent: "#059669", soft: "rgba(209, 250, 229, 0.70)", border: "rgba(5, 150, 105, 0.30)" },
      habitDone: "#10B981",
      habitEmpty: "rgba(15, 23, 42, 0.12)",
    };
  }
  return {
    bg: transparent ? "transparent" : "linear-gradient(180deg, #090E1A 0%, #131E33 48%, #0B1120 100%)",
    cardBg: transparent ? "rgba(14, 20, 34, 0.74)" : "rgba(18, 24, 38, 0.84)",
    cardBorder: transparent ? "rgba(255, 255, 255, 0.24)" : "rgba(255, 255, 255, 0.14)",
    subCardBg: transparent ? "rgba(255, 255, 255, 0.10)" : "rgba(30, 41, 59, 0.65)",
    text: "#F8FAFC",
    subText: "#CBD5E1",
    mutedText: "#94A3B8",
    divider: "rgba(255, 255, 255, 0.14)",
    todayBg: "#FFFFFF",
    todayText: "#0F172A",
    barTrack: "rgba(255, 255, 255, 0.20)",
    barFill: "#FFFFFF",
    chipColors: ["#FB7185", "#60A5FA", "#34D399", "#FBBF24", "#A78BFA", "#F472B6"],
    chipText: "#0B1120",
    q1: { accent: "#FB7185", soft: "rgba(244, 63, 94, 0.22)", border: "rgba(251, 113, 133, 0.42)" },
    q2: { accent: "#60A5FA", soft: "rgba(59, 130, 246, 0.22)", border: "rgba(96, 165, 250, 0.42)" },
    q3: { accent: "#FBBF24", soft: "rgba(245, 158, 11, 0.22)", border: "rgba(251, 191, 36, 0.42)" },
    q4: { accent: "#34D399", soft: "rgba(16, 185, 129, 0.22)", border: "rgba(52, 211, 153, 0.42)" },
    habitDone: "#34D399",
    habitEmpty: "rgba(255, 255, 255, 0.18)",
  };
}

function colorForCategory(cat: string, p: Palette): string {
  if (cat === "업무") return p.chipColors[1]!;
  if (cat === "공부") return p.chipColors[2]!;
  if (cat === "개인") return p.chipColors[0]!;
  let hash = 0;
  for (let i = 0; i < cat.length; i += 1) hash = (hash * 31 + cat.charCodeAt(i)) | 0;
  return p.chipColors[Math.abs(hash) % p.chipColors.length]!;
}

/* ───────────── Data Fetcher ───────────── */
async function loadDiaryData() {
  const [calPages, projPages, routPages] = await Promise.all([
    DB_IDS.calendar ? queryDatabase(DB_IDS.calendar).catch(() => []) : Promise.resolve([]),
    DB_IDS.projects ? queryDatabase(DB_IDS.projects).catch(() => []) : Promise.resolve([]),
    DB_IDS.routines ? queryDatabase(DB_IDS.routines).catch(() => []) : Promise.resolve([]),
  ]);
  const events: CalendarEvent[] = calPages
    .map(mapCalendar)
    .filter((e) => !e.trash && e.kind === "일정" && !e.canceled && !e.title.startsWith("["));
  const tasks: ProjectTask[] = projPages
    .map(mapTask)
    .filter((t) => !t.trash && !t.history && t.kind === "할 일" && t.status !== "취소");
  const routines: Routine[] = routPages.map(mapRoutine).filter((r) => !r.trash && !r.history);
  return { events, tasks, routines };
}

function taskStatusSymbol(status: ProjectTask["status"]): { mark: string; done: boolean; inProgress: boolean } {
  if (status === "완료") return { mark: "✓", done: true, inProgress: false };
  if (status === "진행 중") return { mark: "▶", done: false, inProgress: true };
  return { mark: "", done: false, inProgress: false };
}

/* ───────────── 6 Wallpaper Mode Renderers ───────────── */

function renderMonthMode(
  today: string,
  weekStart: 0 | 1,
  events: CalendarEvent[],
  tasks: ProjectTask[],
  p: Palette,
  weekOnly = false,
) {
  const prog = yearProgress(today);
  const firstOfMonth = `${today.slice(0, 7)}-01`;
  const monthStart = startOfWeekISO(firstOfMonth, weekStart);
  const thisWeekStart = startOfWeekISO(today, weekStart);

  // Smart row count: 1 week (weekOnly) / 5 weeks (35 days) if month fits / 6 weeks (42 days) — A135(W-01): 6주 달 월말 잘림 수정
  const totalDays = weekOnly ? 7 : monthGridLength(monthStart, today.slice(0, 7));
  const gridStart = weekOnly ? thisWeekStart : monthStart;
  const days = Array.from({ length: totalDays }, (_, i) => addDaysISO(gridStart, i));
  const headers = weekStart === 1 ? ["월", "화", "수", "목", "금", "토", "일"] : ["일", "월", "화", "수", "목", "금", "토"];

  // Group items by date
  const byDay = new Map<string, { title: string; color: string; done?: boolean }[]>();
  const push = (day: string, item: { title: string; color: string; done?: boolean }) => {
    const list = byDay.get(day) ?? [];
    list.push(item);
    byDay.set(day, list);
  };
  const firstDay = days[0]!;
  const lastDay = days[days.length - 1]!;
  for (const e of events) {
    if (!e.date) continue;
    const end = e.endDate && e.endDate > e.date ? e.endDate : e.date;
    let cur = e.date;
    let guard = 0;
    while (cur <= end && guard < 42) {
      if (cur >= firstDay && cur <= lastDay) {
        push(cur, { title: e.title, color: colorForCategory(e.category, p), done: e.done });
      }
      cur = addDaysISO(cur, 1);
      guard += 1;
    }
  }
  for (const t of tasks) {
    /* A92: 기간 할 일은 시작일과 마감일 모두에 표시합니다(앱 캘린더와 같은 규칙). */
    const taskDays = [t.date, t.due].filter((d): d is string => Boolean(d));
    for (const d of new Set(taskDays)) {
      if (d < firstDay || d > lastDay) continue;
      push(d, { title: t.title, color: colorForCategory(t.category, p), done: t.status === "완료" });
    }
  }

  const weeks: string[][] = [];
  for (let w = 0; w < days.length / 7; w += 1) weeks.push(days.slice(w * 7, w * 7 + 7));

  return (
    <div style={{ display: "flex", flexDirection: "column", width: "100%", gap: "28px" }}>
      {/* Year progress card */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          background: p.cardBg,
          border: `2px solid ${p.cardBorder}`,
          borderRadius: "34px",
          padding: "30px 36px",
          gap: "16px",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: "38px", fontWeight: 700, color: p.text }}>{prog.year}</span>
          <span style={{ fontSize: "38px", fontWeight: 700, color: p.text }}>{prog.percent}%</span>
        </div>
        <div
          style={{
            display: "flex",
            width: "100%",
            height: "16px",
            borderRadius: "999px",
            background: p.barTrack,
            overflow: "hidden",
          }}
        >
          <div style={{ width: `${prog.percent}%`, height: "100%", borderRadius: "999px", background: p.barFill }} />
        </div>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: "24px", color: p.subText }}>
          <span>올해 {prog.percent}% 지남</span>
          <span>{prog.daysLeft}일 남음</span>
        </div>
      </div>

      {/* 35-day calendar card */}
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          background: p.cardBg,
          border: `2px solid ${p.cardBorder}`,
          borderRadius: "38px",
          padding: "32px 26px",
          gap: "18px",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "0 10px" }}>
          <span style={{ fontSize: "38px", fontWeight: 700, color: p.text }}>
            {Number(today.slice(0, 4))}년 {Number(today.slice(5, 7))}월
          </span>
          <span
            style={{
              fontSize: "24px",
              fontWeight: 700,
              color: p.todayText,
              background: p.todayBg,
              padding: "6px 20px",
              borderRadius: "999px",
            }}
          >
            {formatMonthDayLabel(today)} ({weekdayKoOf(today)})
          </span>
        </div>

        {/* Weekday headers */}
        <div style={{ display: "flex", width: "100%" }}>
          {headers.map((h) => (
            <div
              key={h}
              style={{
                display: "flex",
                flex: 1,
                justifyContent: "center",
                fontSize: "24px",
                fontWeight: 700,
                color: p.mutedText,
                paddingBottom: "6px",
              }}
            >
              {h}
            </div>
          ))}
        </div>

        {/* 5 weeks */}
        <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
          {weeks.map((week, wi) => (
            <div key={wi} style={{ display: "flex", width: "100%", gap: "6px" }}>
              {week.map((day) => {
                const isToday = day === today;
                const inMonth = day.slice(0, 7) === today.slice(0, 7);
                const items = byDay.get(day) ?? [];
                const shown = items.slice(0, 3);
                const extra = items.length - shown.length;
                return (
                  <div
                    key={day}
                    style={{
                      display: "flex",
                      flex: 1,
                      flexDirection: "column",
                      minHeight: "178px",
                      padding: "8px 5px",
                      borderRadius: "18px",
                      background: isToday ? p.subCardBg : "transparent",
                      border: isToday ? `2px solid ${p.cardBorder}` : "2px solid transparent",
                      gap: "6px",
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "center" }}>
                      <span
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          width: "42px",
                          height: "42px",
                          borderRadius: "999px",
                          fontSize: "24px",
                          fontWeight: 700,
                          background: isToday ? p.todayBg : "transparent",
                          color: isToday ? p.todayText : inMonth ? p.text : p.mutedText,
                        }}
                      >
                        {Number(day.slice(8, 10))}
                      </span>
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                      {shown.map((it, idx) => (
                        <div
                          key={idx}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            background: it.color,
                            color: p.chipText,
                            borderRadius: "8px",
                            padding: "4px 7px",
                            fontSize: "19px",
                            fontWeight: 700,
                            opacity: it.done ? 0.45 : 1,
                            overflow: "hidden",
                          }}
                        >
                          {truncate(it.title, 6)}
                        </div>
                      ))}
                      {extra > 0 ? (
                        <span style={{ fontSize: "18px", color: p.mutedText, textAlign: "center" }}>+{extra}</span>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function renderPriorityMatrix(
  title: string,
  subtitle: string,
  tasks: ProjectTask[],
  p: Palette,
  topStripDays?: { day: string; label: string; isToday: boolean; items: { title: string; color: string }[] }[],
) {
  const q1 = tasks.filter((t) => t.urgent && t.important);
  const q2 = tasks.filter((t) => !t.urgent && t.important);
  const q3 = tasks.filter((t) => t.urgent && !t.important);
  const q4 = tasks.filter((t) => !t.urgent && !t.important);

  const quads = [
    { key: "q1", label: "실행 · 긴급+중요", items: q1, tone: p.q1 },
    { key: "q2", label: "계획 · 중요", items: q2, tone: p.q2 },
    { key: "q3", label: "위임 · 긴급", items: q3, tone: p.q3 },
    { key: "q4", label: "기타 · 일반", items: q4, tone: p.q4 },
  ];

  const maxRows = topStripDays ? 6 : 8;

  const renderQuadCard = (q: (typeof quads)[number]) => (
    <div
      key={q.key}
      style={{
        display: "flex",
        flex: 1,
        flexDirection: "column",
        background: p.cardBg,
        border: `2px solid ${q.tone.border}`,
        borderRadius: "34px",
        padding: "28px 26px",
        gap: "16px",
        minHeight: topStripDays ? "460px" : "560px",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "12px" }}>
          <div style={{ width: "16px", height: "16px", borderRadius: "5px", background: q.tone.accent }} />
          <span style={{ fontSize: "28px", fontWeight: 700, color: q.tone.accent }}>{q.label}</span>
        </div>
        <span
          style={{
            fontSize: "24px",
            fontWeight: 700,
            color: q.tone.accent,
            background: q.tone.soft,
            padding: "4px 14px",
            borderRadius: "999px",
          }}
        >
          {q.items.length}
        </span>
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
        {q.items.length === 0 ? (
          <span style={{ fontSize: "24px", color: p.mutedText, paddingTop: "12px" }}>항목 없음</span>
        ) : (
          q.items.slice(0, maxRows).map((task) => {
            const st = taskStatusSymbol(task.status);
            return (
              <div key={task.id} style={{ display: "flex", alignItems: "center", gap: "14px" }}>
                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    width: "30px",
                    height: "30px",
                    borderRadius: "8px",
                    border: `2.5px solid ${st.done ? q.tone.accent : st.inProgress ? "#38BDF8" : q.tone.accent}`,
                    background: st.done ? q.tone.accent : st.inProgress ? "rgba(56,189,248,0.18)" : "transparent",
                    color: st.done ? "#FFFFFF" : "#38BDF8",
                    fontSize: "20px",
                    fontWeight: 700,
                    flexShrink: 0,
                  }}
                >
                  {st.mark}
                </div>
                <span
                  style={{
                    fontSize: "27px",
                    fontWeight: 500,
                    color: st.done ? p.mutedText : p.text,
                    textDecoration: st.done ? "line-through" : "none",
                  }}
                >
                  {truncate(task.title, 13)}
                </span>
              </div>
            );
          })
        )}
        {q.items.length > maxRows ? (
          <span style={{ fontSize: "22px", color: p.mutedText }}>+{q.items.length - maxRows}개 더</span>
        ) : null}
      </div>
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", width: "100%", gap: "24px" }}>
      {/* Header */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", padding: "0 10px" }}>
        <span style={{ fontSize: "40px", fontWeight: 700, color: p.text }}>{title}</span>
        <span style={{ fontSize: "26px", color: p.subText }}>{subtitle}</span>
      </div>

      {/* Optional 7-day strip (for priority-week) */}
      {topStripDays ? (
        <div
          style={{
            display: "flex",
            width: "100%",
            background: p.cardBg,
            border: `2px solid ${p.cardBorder}`,
            borderRadius: "32px",
            padding: "22px 18px",
            gap: "8px",
          }}
        >
          {topStripDays.map((d) => (
            <div key={d.day} style={{ display: "flex", flex: 1, flexDirection: "column", alignItems: "center", gap: "8px" }}>
              <span style={{ fontSize: "20px", color: p.mutedText }}>{d.label}</span>
              <span
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: "44px",
                  height: "44px",
                  borderRadius: "999px",
                  fontSize: "24px",
                  fontWeight: 700,
                  background: d.isToday ? p.todayBg : "transparent",
                  color: d.isToday ? p.todayText : p.text,
                }}
              >
                {Number(d.day.slice(8, 10))}
              </span>
              <div style={{ display: "flex", flexDirection: "column", width: "100%", gap: "5px" }}>
                {d.items.slice(0, 3).map((it, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: "flex",
                      background: it.color,
                      color: p.chipText,
                      borderRadius: "7px",
                      padding: "3px 6px",
                      fontSize: "17px",
                      fontWeight: 700,
                      justifyContent: "center",
                    }}
                  >
                    {truncate(it.title, 5)}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {/* 2x2 Matrix */}
      <div style={{ display: "flex", width: "100%", gap: "20px" }}>
        {renderQuadCard(quads[0]!)}
        {renderQuadCard(quads[1]!)}
      </div>
      <div style={{ display: "flex", width: "100%", gap: "20px" }}>
        {renderQuadCard(quads[2]!)}
        {renderQuadCard(quads[3]!)}
      </div>
    </div>
  );
}

function renderSplitMode(
  today: string,
  weekStart: 0 | 1,
  events: CalendarEvent[],
  tasks: ProjectTask[],
  routines: Routine[],
  p: Palette,
) {
  const todayEvents = events
    .filter((e) => e.date === today || (e.date <= today && (e.endDate ?? e.date) >= today))
    .sort((a, b) => (a.startTime ?? "00:00").localeCompare(b.startTime ?? "00:00"));
  const todayTasks = tasks
    .filter((t) => t.date === today || t.due === today)
    .sort((a, b) => (a.status === "완료" ? 1 : 0) - (b.status === "완료" ? 1 : 0));

  const firstOfMonth = `${today.slice(0, 7)}-01`;
  const gridStart = startOfWeekISO(firstOfMonth, weekStart);
  /* A135(W-01): 6주 달(42칸)도 월말까지 표시 — 예전에는 항상 35칸이라 잘렸습니다. */
  const days = Array.from({ length: monthGridLength(gridStart, today.slice(0, 7)) }, (_, i) => addDaysISO(gridStart, i));
  const headers = weekStart === 1 ? ["월", "화", "수", "목", "금", "토", "일"] : ["일", "월", "화", "수", "목", "금", "토"];

  const busyDays = new Set<string>();
  /* A92: 여러 날 일정은 기간의 모든 날, 기간 할 일은 시작일·마감일 모두 점을 찍습니다. */
  for (const e of events) {
    if (!e.date) continue;
    const end = e.endDate && e.endDate > e.date ? e.endDate : e.date;
    let cur = e.date;
    let guard = 0;
    while (cur <= end && guard < 366) {
      busyDays.add(cur);
      cur = addDaysISO(cur, 1);
      guard += 1;
    }
  }
  for (const t of tasks) {
    if (t.date) busyDays.add(t.date);
    if (t.due) busyDays.add(t.due);
  }

  const routineDefs = routines.filter((r) => r.kind === "루틴");
  const todayChecks = routines.filter((r) => r.kind === "날짜별 체크" && r.date === today && (r.execCount ?? 0) > 0);

  return (
    <div style={{ display: "flex", width: "100%", gap: "24px" }}>
      {/* Left: Today's schedule & tasks */}
      <div
        style={{
          display: "flex",
          flex: 1.38,
          flexDirection: "column",
          background: p.cardBg,
          border: `2px solid ${p.cardBorder}`,
          borderRadius: "36px",
          padding: "34px 32px",
          gap: "24px",
          minHeight: "1080px",
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: "40px", fontWeight: 700, color: p.text }}>오늘의 일정 · 할 일</span>
          <span style={{ fontSize: "26px", color: p.subText }}>
            {formatMonthDayLabel(today)} ({weekdayKoOf(today)})
          </span>
        </div>

        {/* Today Events */}
        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          <span style={{ fontSize: "26px", fontWeight: 700, color: p.mutedText }}>일정 ({todayEvents.length})</span>
          {todayEvents.length === 0 ? (
            <span style={{ fontSize: "28px", color: p.mutedText }}>오늘 예정된 일정이 없습니다</span>
          ) : (
            todayEvents.slice(0, 6).map((e) => (
              <div
                key={e.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "16px",
                  background: p.subCardBg,
                  borderRadius: "20px",
                  padding: "16px 20px",
                }}
              >
                <div style={{ width: "10px", height: "42px", borderRadius: "999px", background: colorForCategory(e.category, p) }} />
                <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
                  <span style={{ fontSize: "32px", fontWeight: 700, color: p.text }}>{truncate(e.title, 14)}</span>
                  <span style={{ fontSize: "25px", color: p.subText }}>
                    {e.startTime ? `${e.startTime}${e.endTime ? ` – ${e.endTime}` : ""}` : "종일"}
                  </span>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Today Tasks */}
        <div style={{ display: "flex", flexDirection: "column", gap: "16px", borderTop: `2px solid ${p.divider}`, paddingTop: "22px" }}>
          <span style={{ fontSize: "26px", fontWeight: 700, color: p.mutedText }}>할 일 ({todayTasks.length})</span>
          {todayTasks.length === 0 ? (
            <span style={{ fontSize: "28px", color: p.mutedText }}>오늘 예정된 할 일이 없습니다</span>
          ) : (
            todayTasks.slice(0, 8).map((t) => {
              const st = taskStatusSymbol(t.status);
              return (
                <div key={t.id} style={{ display: "flex", alignItems: "center", gap: "16px" }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      width: "36px",
                      height: "36px",
                      borderRadius: "10px",
                      border: `2.5px solid ${st.done ? p.habitDone : st.inProgress ? "#38BDF8" : p.subText}`,
                      background: st.done ? p.habitDone : st.inProgress ? "rgba(56,189,248,0.22)" : "transparent",
                      color: st.done ? "#FFFFFF" : "#38BDF8",
                      fontSize: "24px",
                      fontWeight: 700,
                      flexShrink: 0,
                    }}
                  >
                    {st.mark}
                  </div>
                  <span
                    style={{
                      fontSize: "32px",
                      color: st.done ? p.mutedText : p.text,
                      textDecoration: st.done ? "line-through" : "none",
                    }}
                  >
                    {truncate(t.title, 15)}
                  </span>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Right: Mini Month Calendar + Routine Summary */}
      <div style={{ display: "flex", flex: 1, flexDirection: "column", gap: "24px" }}>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            background: p.cardBg,
            border: `2px solid ${p.cardBorder}`,
            borderRadius: "36px",
            padding: "30px 24px",
            gap: "16px",
          }}
        >
          <span style={{ fontSize: "32px", fontWeight: 700, color: p.text, paddingLeft: "6px" }}>
            {Number(today.slice(5, 7))}월 달력
          </span>
          <div style={{ display: "flex" }}>
            {headers.map((h) => (
              <div key={h} style={{ display: "flex", flex: 1, justifyContent: "center", fontSize: "20px", color: p.mutedText }}>
                {h}
              </div>
            ))}
          </div>
          {[0, 1, 2, 3, 4].map((w) => (
            <div key={w} style={{ display: "flex" }}>
              {days.slice(w * 7, w * 7 + 7).map((d) => {
                const isToday = d === today;
                const inMonth = d.slice(0, 7) === today.slice(0, 7);
                const hasDot = busyDays.has(d);
                return (
                  <div
                    key={d}
                    style={{
                      display: "flex",
                      flex: 1,
                      flexDirection: "column",
                      alignItems: "center",
                      gap: "4px",
                      padding: "6px 0",
                    }}
                  >
                    <span
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        width: "40px",
                        height: "40px",
                        borderRadius: "999px",
                        fontSize: "22px",
                        fontWeight: 700,
                        background: isToday ? p.todayBg : "transparent",
                        color: isToday ? p.todayText : inMonth ? p.text : p.mutedText,
                      }}
                    >
                      {Number(d.slice(8, 10))}
                    </span>
                    <div
                      style={{
                        width: "7px",
                        height: "7px",
                        borderRadius: "999px",
                        background: hasDot ? p.chipColors[1]! : "transparent",
                      }}
                    />
                  </div>
                );
              })}
            </div>
          ))}
        </div>

        {/* Today's Routine Summary Card */}
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            background: p.cardBg,
            border: `2px solid ${p.cardBorder}`,
            borderRadius: "36px",
            padding: "30px 28px",
            gap: "14px",
          }}
        >
          <span style={{ fontSize: "26px", fontWeight: 700, color: p.subText }}>오늘의 루틴</span>
          <div style={{ display: "flex", alignItems: "baseline", gap: "10px" }}>
            <span style={{ fontSize: "52px", fontWeight: 700, color: p.habitDone }}>{todayChecks.length}</span>
            <span style={{ fontSize: "28px", color: p.mutedText }}>/ {routineDefs.length} 완료</span>
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: "8px", paddingTop: "6px" }}>
            {routineDefs.slice(0, 5).map((r) => {
              const checked = todayChecks.some((c) => c.routineIds.includes(r.id) || c.title === r.title);
              return (
                <div key={r.id} style={{ display: "flex", alignItems: "center", gap: "10px" }}>
                  <div
                    style={{
                      width: "18px",
                      height: "18px",
                      borderRadius: "999px",
                      background: checked ? p.habitDone : p.habitEmpty,
                    }}
                  />
                  <span style={{ fontSize: "23px", color: checked ? p.mutedText : p.text }}>
                    {truncate(r.title, 12)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function renderWeekBoardMode(today: string, weekStart: 0 | 1, tasks: ProjectTask[], p: Palette) {
  const start = startOfWeekISO(today, weekStart);
  const end = addDaysISO(start, 6);
  const weekTasks = tasks.filter((t) => {
    const first = t.date ?? t.due;
    const last = t.due ?? t.date;
    return Boolean(first && last && first <= end && last >= start);
  });
  const todo = weekTasks.filter((t) => t.status === "미완료" || t.status === "대기 중");
  const doing = weekTasks.filter((t) => t.status === "진행 중");
  const done = weekTasks.filter((t) => t.status === "완료");
  const rate = weekTasks.length > 0 ? Math.round((done.length / weekTasks.length) * 100) : 0;

  const cols = [
    { title: "시작 전", items: todo, accent: p.subText, soft: p.subCardBg },
    { title: "진행 중", items: doing, accent: "#38BDF8", soft: "rgba(56, 189, 248, 0.14)" },
    { title: "완료", items: done, accent: p.habitDone, soft: "rgba(52, 211, 153, 0.14)" },
  ];

  return (
    <div style={{ display: "flex", flexDirection: "column", width: "100%", gap: "24px" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          background: p.cardBg,
          border: `2px solid ${p.cardBorder}`,
          borderRadius: "32px",
          padding: "26px 34px",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: "4px" }}>
          <span style={{ fontSize: "36px", fontWeight: 700, color: p.text }}>이번 주 진행 현황</span>
          <span style={{ fontSize: "23px", color: p.subText }}>
            {formatMonthDayLabel(start)} – {formatMonthDayLabel(end)}
          </span>
        </div>
        <span style={{ fontSize: "42px", fontWeight: 700, color: p.habitDone }}>{rate}%</span>
      </div>

      <div style={{ display: "flex", width: "100%", gap: "18px" }}>
        {cols.map((col) => (
          <div
            key={col.title}
            style={{
              display: "flex",
              flex: 1,
              flexDirection: "column",
              background: p.cardBg,
              border: `2px solid ${p.cardBorder}`,
              borderRadius: "34px",
              padding: "26px 22px",
              gap: "16px",
              minHeight: "920px",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: "28px", fontWeight: 700, color: col.accent }}>{col.title}</span>
              <span
                style={{
                  fontSize: "22px",
                  fontWeight: 700,
                  color: col.accent,
                  background: col.soft,
                  padding: "4px 12px",
                  borderRadius: "999px",
                }}
              >
                {col.items.length}
              </span>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
              {col.items.length === 0 ? (
                <span style={{ fontSize: "22px", color: p.mutedText }}>-</span>
              ) : (
                col.items.slice(0, 12).map((t) => (
                  <div
                    key={t.id}
                    style={{
                      display: "flex",
                      flexDirection: "column",
                      background: p.subCardBg,
                      borderRadius: "16px",
                      padding: "12px 14px",
                      gap: "4px",
                    }}
                  >
                    <span
                      style={{
                        fontSize: "24px",
                        fontWeight: 600,
                        color: col.title === "완료" ? p.mutedText : p.text,
                        textDecoration: col.title === "완료" ? "line-through" : "none",
                      }}
                    >
                      {truncate(t.title, 11)}
                    </span>
                    {t.date ? (
                      <span style={{ fontSize: "19px", color: p.mutedText }}>
                        {formatMonthDayLabel(t.date)} ({weekdayKoOf(t.date)})
                      </span>
                    ) : null}
                  </div>
                ))
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function renderHabitsMode(today: string, weekStart: 0 | 1, routines: Routine[], p: Palette) {
  const start = startOfWeekISO(today, weekStart);
  const days = weekDays(start, weekStart);
  const activeRoutines = routines
    .filter((r) => r.kind === "루틴" && !r.hidden)
    .sort((a, b) => (a.sort ?? 999) - (b.sort ?? 999))
    .slice(0, 6);
  const checks = routines.filter((r) => r.kind === "날짜별 체크" && (r.execCount ?? 0) > 0);

  const isDoneOn = (routine: Routine, day: string) =>
    checks.some((c) => c.date === day && (c.routineIds.includes(routine.id) || c.title === routine.title));

  return (
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        width: "100%",
        background: p.cardBg,
        border: `2px solid ${p.cardBorder}`,
        borderRadius: "38px",
        padding: "36px 34px",
        gap: "28px",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
          <span style={{ fontSize: "38px", fontWeight: 700, color: p.text }}>주간 해빗 트래커</span>
          <span style={{ fontSize: "24px", color: p.subText }}>
            {formatMonthDayLabel(days[0]!)} – {formatMonthDayLabel(days[6]!)}
          </span>
        </div>
        <span
          style={{
            fontSize: "24px",
            fontWeight: 700,
            color: p.todayText,
            background: p.todayBg,
            padding: "8px 20px",
            borderRadius: "999px",
          }}
        >
          상위 {activeRoutines.length}개
        </span>
      </div>

      {/* Column headers */}
      <div style={{ display: "flex", alignItems: "center", borderBottom: `2px solid ${p.divider}`, paddingBottom: "16px" }}>
        <span style={{ width: "310px", fontSize: "23px", fontWeight: 700, color: p.mutedText }}>루틴</span>
        <div style={{ display: "flex", flex: 1, justifyContent: "space-between" }}>
          {days.map((d) => {
            const isToday = d === today;
            return (
              <div key={d} style={{ display: "flex", flexDirection: "column", alignItems: "center", width: "74px", gap: "4px" }}>
                <span style={{ fontSize: "22px", fontWeight: 700, color: isToday ? p.text : p.mutedText }}>
                  {weekdayKoOf(d)}
                </span>
                <span style={{ fontSize: "19px", color: isToday ? p.habitDone : p.mutedText }}>
                  {Number(d.slice(8, 10))}
                </span>
              </div>
            );
          })}
        </div>
        <span style={{ width: "86px", textAlign: "right", fontSize: "22px", fontWeight: 700, color: p.mutedText }}>달성</span>
      </div>

      {/* Up to 6 routine rows */}
      {activeRoutines.length === 0 ? (
        <span style={{ fontSize: "28px", color: p.mutedText, padding: "40px 0", textAlign: "center" }}>
          등록된 활성 루틴이 없습니다.
        </span>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: "22px" }}>
          {activeRoutines.map((routine, idx) => {
            const dotColor = p.chipColors[idx % p.chipColors.length]!;
            let doneCount = 0;
            return (
              <div
                key={routine.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  background: p.subCardBg,
                  borderRadius: "24px",
                  padding: "22px 20px",
                }}
              >
                <span style={{ width: "290px", fontSize: "28px", fontWeight: 700, color: p.text }}>
                  {truncate(routine.title, 11)}
                </span>
                <div style={{ display: "flex", flex: 1, justifyContent: "space-between", alignItems: "center" }}>
                  {days.map((d) => {
                    const done = isDoneOn(routine, d);
                    if (done) doneCount += 1;
                    const isToday = d === today;
                    return (
                      <div key={d} style={{ display: "flex", justifyContent: "center", width: "74px" }}>
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            width: "46px",
                            height: "46px",
                            borderRadius: "999px",
                            background: done ? dotColor : p.habitEmpty,
                            border: isToday && !done ? `3px solid ${dotColor}` : "3px solid transparent",
                            color: done ? "#FFFFFF" : "transparent",
                            fontSize: "24px",
                            fontWeight: 700,
                          }}
                        >
                          {done ? "✓" : ""}
                        </div>
                      </div>
                    );
                  })}
                </div>
                <span style={{ width: "86px", textAlign: "right", fontSize: "26px", fontWeight: 700, color: dotColor }}>
                  {doneCount}/7
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ───────────── Route Handler ───────────── */
export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const secretParam = url.searchParams.get("secret")?.trim() || "";
  const envSecret = process.env.CRON_SECRET?.trim() || "";
  const secretOk = Boolean(envSecret && secretParam && secretParam === envSecret);

  if (!secretOk && !(await isAuthorized(request))) {
    return new Response("Unauthorized", { status: 401 });
  }

  const rawMode = (url.searchParams.get("mode") || "month") as WallpaperMode;
  const mode: WallpaperMode = (
    ["month", "week-strip", "priority-today", "priority-week", "split", "week-board", "habits"] as const
  ).includes(rawMode)
    ? rawMode
    : "month";

  const theme: WallpaperTheme = url.searchParams.get("theme") === "light" ? "light" : "dark";
  const transparent = url.searchParams.get("bg") === "transparent";
  const weekStart: 0 | 1 = url.searchParams.get("weekStart") === "0" ? 0 : 1;

  const today = kstTodayISO();
  const p = paletteOf(theme, transparent);

  const { events, tasks, routines } = hasNotionToken()
    ? await loadDiaryData()
    : { events: [], tasks: [], routines: [] };

  const fonts = await loadFonts();

  let content: React.ReactElement;
  if (mode === "month") {
    content = renderMonthMode(today, weekStart, events, tasks, p, false);
  } else if (mode === "week-strip") {
    content = renderMonthMode(today, weekStart, events, tasks, p, true);
  } else if (mode === "priority-today") {
    const todayPriorityTasks = tasks.filter(
      (t) => t.date === today || t.due === today || (!t.date && !t.due && (t.urgent || t.important)),
    );
    content = renderPriorityMatrix("오늘의 우선순위", `${formatMonthDayLabel(today)} (${weekdayKoOf(today)})`, todayPriorityTasks, p);
  } else if (mode === "priority-week") {
    const start = startOfWeekISO(today, weekStart);
    const days = weekDays(start, weekStart);
    const end = days[6]!;
    const weekTasks = tasks.filter((t) => {
      const first = t.date ?? t.due;
      const last = t.due ?? t.date;
      return Boolean(first && last && first <= end && last >= start);
    });
    const topStrip = days.map((day) => {
      const dayItems: { title: string; color: string }[] = [];
      for (const e of events) {
        if (e.date && e.date <= day && (e.endDate && e.endDate > e.date ? e.endDate : e.date) >= day) {
          dayItems.push({ title: e.title, color: colorForCategory(e.category, p) });
        }
      }
      for (const t of weekTasks) {
        if (t.date === day || t.due === day) dayItems.push({ title: t.title, color: colorForCategory(t.category, p) });
      }
      return { day, label: weekdayKoOf(day), isToday: day === today, items: dayItems };
    });
    content = renderPriorityMatrix(
      "이번 주 우선순위",
      `${formatMonthDayLabel(start)} – ${formatMonthDayLabel(end)}`,
      weekTasks,
      p,
      topStrip,
    );
  } else if (mode === "split") {
    content = renderSplitMode(today, weekStart, events, tasks, routines, p);
  } else if (mode === "week-board") {
    content = renderWeekBoardMode(today, weekStart, tasks, p);
  } else {
    content = renderHabitsMode(today, weekStart, routines, p);
  }

  return new ImageResponse(
    (
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          width: "100%",
          height: "100%",
          background: p.bg,
          fontFamily: fonts.length > 0 ? "Pretendard, sans-serif" : "sans-serif",
          paddingTop: "650px",
          paddingLeft: "46px",
          paddingRight: "46px",
          paddingBottom: "240px",
          justifyContent: "flex-start",
        }}
      >
        {content}
      </div>
    ),
    {
      width: WIDTH,
      height: HEIGHT,
      fonts: fonts.length > 0 ? fonts : undefined,
      headers: {
        "Cache-Control": "no-store, max-age=0",
      },
    },
  );
}
