"use client";

/**
 * A104(RowDay P2-4): 작게 띄우기 — 브라우저 Picture-in-Picture 미니 창.
 *
 * Chrome·Edge 데스크톱의 `documentPictureInPicture` 를 지원할 때만 버튼을 보여 줍니다
 * (iPhone·iPad Safari 등 지원하지 않는 기기에서는 버튼이 숨겨집니다).
 * 미니 창에는 오늘 할 일 N개 남음 · 다음 일정 · 오늘 할 일 체크 · + 할 일 · 메모 탭이 있습니다.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useData } from "@/state/store";
import { useSettings } from "@/state/settings";
import { cn } from "@/lib/utils";
import { formatPeriod, todayISO, doneDateFor } from "@/lib/date";
import type { CalendarEvent, ProjectTask } from "@/lib/types";
import { CheckIcon, PlusIcon } from "@/components/icons";

type MiniDoc = Window & { document: Document };
type DocumentPiP = { requestWindow: (options?: { width?: number; height?: number }) => Promise<Window> };

function pipApi(): DocumentPiP | null {
  if (typeof window === "undefined") return null;
  const api = (window as unknown as { documentPictureInPicture?: DocumentPiP }).documentPictureInPicture;
  return api && typeof api.requestWindow === "function" ? api : null;
}

export function MiniWindowButton() {
  const [supported, setSupported] = useState(false);
  const [pipWindow, setPipWindow] = useState<MiniDoc | null>(null);
  const busyRef = useRef(false);

  useEffect(() => {
    setSupported(Boolean(pipApi()));
  }, []);

  const open = useCallback(async () => {
    const api = pipApi();
    if (!api || busyRef.current) return;
    busyRef.current = true;
    try {
      const win = (await api.requestWindow({ width: 320, height: 480 })) as MiniDoc;
      // 스타일 복사 — Tailwind·테마 CSS 가 미니 창에서도 똑같이 적용됩니다.
      const head = win.document.head;
      for (const node of Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))) {
        head.appendChild(node.cloneNode(true));
      }
      const source = document.documentElement;
      for (const attr of Array.from(source.attributes)) {
        if (attr.name.startsWith("data-") || attr.name === "style") win.document.documentElement.setAttribute(attr.name, attr.value);
      }
      win.document.body.className = "m-0 bg-paper-50 text-ink-900";
      win.document.title = "오늘 — 미니 다이어리";
      win.addEventListener("pagehide", () => setPipWindow(null), { once: true });
      setPipWindow(win);
    } catch {
      /* 사용자가 닫았거나 브라우저가 막음 */
    } finally {
      busyRef.current = false;
    }
  }, []);

  if (!supported) return null;

  return (
    <>
      <button
        type="button"
        data-mini-window-open="true"
        onClick={() => (pipWindow ? (pipWindow.close(), setPipWindow(null)) : void open())}
        className="inline-flex h-7 items-center justify-center rounded-full border border-paper-400 bg-white px-2 text-ink-700 transition hover:border-ink-400 hover:bg-paper-100 hover:text-ink-900"
        aria-label="작게 띄우기 (미니 창)"
        title="작게 띄우기 — 오늘 할 일·다음 일정 미니 창"
      >
        <span className="text-[11px] font-semibold leading-none">미니</span>
      </button>
      {pipWindow ? createPortal(<MiniContent pipWindow={pipWindow} onClose={() => setPipWindow(null)} />, pipWindow.document.body) : null}
    </>
  );
}

function MiniContent({ pipWindow, onClose }: { pipWindow: MiniDoc; onClose: () => void }) {
  const { data, update, create } = useData();
  void useSettings();
  const today = todayISO();
  const [tab, setTab] = useState<"today" | "memo">("today");
  const [draft, setDraft] = useState("");
  const [memo, setMemo] = useState("");

  useEffect(() => {
    try {
      setMemo(window.localStorage.getItem("my-diary:mini-memo:v1") ?? "");
    } catch {
      /* ignore */
    }
  }, []);

  const openTasks = useMemo<ProjectTask[]>(
    () =>
      data.projects
        .filter(
          (task) =>
            task.kind === "할 일" && !task.trash && task.status !== "완료" && task.status !== "취소" && task.date === today,
        )
        .sort((a, b) => (a.startTime ?? "99:99").localeCompare(b.startTime ?? "99:99") || a.title.localeCompare(b.title, "ko")),
    [data.projects, today],
  );
  const todayTasks = useMemo<ProjectTask[]>(
    () =>
      data.projects
        .filter((task) => task.kind === "할 일" && !task.trash && task.status !== "취소" && task.date === today)
        .sort((a, b) => Number(a.status === "완료") - Number(b.status === "완료")),
    [data.projects, today],
  );

  /** 다음 일정 — 오늘 남은 시간 일정 중 지금보다 뒤, 없으면 다음 날 가장 가까운 일정. */
  const nextEvent = useMemo<{ event: CalendarEvent; label: string } | null>(() => {
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    const todays = data.calendar
      .filter((event) => !event.trash && !event.canceled && event.kind === "일정" && event.date === today && !event.done)
      .sort((a, b) => (a.startTime ?? "99:99").localeCompare(b.startTime ?? "99:99"));
    const later = todays.find((event) => {
      if (!event.startTime) return true;
      const [h, m] = event.startTime.split(":").map(Number);
      return (h ?? 0) * 60 + (m ?? 0) >= nowMin;
    });
    if (later) {
      const minutesAway = later.startTime
        ? (() => {
            const [h, m] = later.startTime.split(":").map(Number);
            return (h ?? 0) * 60 + (m ?? 0) - nowMin;
          })()
        : null;
      return {
        event: later,
        label: minutesAway === null ? "오늘" : minutesAway <= 0 ? "곧 시작" : `${minutesAway}분 뒤`,
      };
    }
    const upcoming = data.calendar
      .filter((event) => !event.trash && !event.canceled && event.kind === "일정" && event.date > today)
      .sort((a, b) => `${a.date} ${a.startTime ?? ""}`.localeCompare(`${b.date} ${b.startTime ?? ""}`))[0];
    return upcoming ? { event: upcoming, label: formatPeriod(upcoming.date, upcoming.endDate, null, null, { weekday: false }) } : null;
  }, [data.calendar, today]);

  const toggleTask = (task: ProjectTask) => {
    const done = task.status === "완료";
    void update("projects", task.id, { status: done ? "미완료" : "완료", doneAt: done ? null : doneDateFor(task) });
  };

  const addTask = () => {
    const title = draft.trim();
    if (!title) return;
    setDraft("");
    void create("projects", { title, kind: "할 일", category: "개인", status: "미완료", date: today });
  };

  const dates = new Date(`${today}T12:00:00`);
  const dateLabel = `${dates.getMonth() + 1}월 ${dates.getDate()}일 ${["일", "월", "화", "수", "목", "금", "토"][dates.getDay()]}요일`;

  return (
    <div className="flex h-dvh flex-col bg-paper-50 px-3 py-2.5 text-ink-900" data-mini-window="true">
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
                "rounded-full px-2.5 py-0.5 text-[calc(12.5px*var(--fs))] font-medium transition",
                tab === item.key ? "bg-white text-ink-900 shadow-sm" : "text-ink-500 hover:text-ink-800",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
        <span className="min-w-0 flex-1 truncate text-right text-[calc(11.5px*var(--fs))] text-ink-400">{dateLabel}</span>
        <button
          type="button"
          data-mini-window-close
          onClick={() => {
            pipWindow.focus();
            onClose();
            pipWindow.close();
          }}
          className="rounded-full px-2 py-0.5 text-[calc(11.5px*var(--fs))] text-ink-500 hover:bg-paper-200 hover:text-ink-900"
        >
          큰 화면으로
        </button>
      </div>

      {tab === "today" ? (
        <div className="mt-2 flex min-h-0 flex-1 flex-col gap-2">
          <p data-mini-remaining className="text-[calc(15px*var(--fs))] font-semibold text-ink-900">
            오늘 할 일 {openTasks.length}개 남았어요
          </p>

          {nextEvent ? (
            <div className="rounded-xl border border-paper-300 bg-white px-2.5 py-2" data-mini-next-event>
              <p className="text-[calc(11.5px*var(--fs))] text-ink-400">다음 일정 · {nextEvent.label}</p>
              <p className="truncate text-[calc(14px*var(--fs))] font-medium text-ink-900">
                {nextEvent.event.startTime ? `${nextEvent.event.startTime} ` : ""}
                {nextEvent.event.title}
              </p>
            </div>
          ) : null}

          <div className="min-h-0 flex-1 overflow-y-auto">
            <p className="mb-1 text-[calc(11.5px*var(--fs))] text-ink-400">
              오늘 할 일 {todayTasks.filter((t) => t.status === "완료").length} / {todayTasks.length}
            </p>
            <ul className="space-y-1">
              {todayTasks.map((task) => {
                const done = task.status === "완료";
                return (
                  <li key={task.id} className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => toggleTask(task)}
                      aria-label={done ? "완료 해제" : "완료"}
                      className={cn(
                        "flex h-[16px] w-[16px] flex-none items-center justify-center rounded-[4px] border transition",
                        done ? "border-ink-900 bg-ink-900 text-white" : "border-ink-300 hover:border-ink-500",
                      )}
                    >
                      {done ? <CheckIcon size={9} /> : null}
                    </button>
                    <span className={cn("min-w-0 flex-1 truncate text-[calc(13.5px*var(--fs))]", done ? "text-ink-400 line-through" : "text-ink-800")}>
                      {task.title}
                    </span>
                  </li>
                );
              })}
              {todayTasks.length === 0 ? <li className="text-[calc(12.5px*var(--fs))] text-ink-400">오늘 할 일이 없습니다.</li> : null}
            </ul>
          </div>

          <form
            onSubmit={(event) => {
              event.preventDefault();
              addTask();
            }}
            className="flex items-center gap-1"
          >
            <input
              data-mini-add-task
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="+ 할 일"
              className="min-w-0 flex-1 rounded-lg border border-transparent bg-paper-200/70 px-2 py-1 text-[calc(13px*var(--fs))] text-ink-900 placeholder:text-ink-400 focus:border-paper-400 focus:bg-white focus:outline-none"
            />
            <button type="submit" aria-label="할 일 추가" className="flex h-7 w-7 flex-none items-center justify-center rounded-full bg-ink-900 text-white">
              <PlusIcon size={12} />
            </button>
          </form>
        </div>
      ) : (
        <div className="mt-2 flex min-h-0 flex-1 flex-col">
          <textarea
            value={memo}
            onChange={(event) => {
              setMemo(event.target.value);
              try {
                window.localStorage.setItem("my-diary:mini-memo:v1", event.target.value);
              } catch {
                /* ignore */
              }
            }}
            placeholder="짧은 메모…"
            className="min-h-0 flex-1 resize-none rounded-xl border border-paper-300 bg-white px-2.5 py-2 text-[calc(13.5px*var(--fs))] leading-relaxed text-ink-800 outline-none focus:border-paper-400"
          />
        </div>
      )}
    </div>
  );
}

