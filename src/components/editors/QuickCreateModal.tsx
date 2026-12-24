"use client";

import { useEffect, useMemo, useState } from "react";
import { useData } from "@/state/store";
import { useCategoryOptions } from "@/state/categories";
import { useProjectColors } from "@/state/project-colors";
import { todayISO } from "@/lib/date";
import { withDdayFlag } from "@/lib/dday";
import { expandRecurrenceRule, plusOneHour, type RecurrenceFreq } from "@/lib/recurrence";
import { cn, uid } from "@/lib/utils";
import { Modal } from "@/components/common/primitives";
import { CheckIcon, PlayTriIcon } from "@/components/icons";
import type { TaskCategory, TaskStatus } from "@/lib/types";

type TabKind = "event" | "task" | "routine";
const WEEKDAY_LABELS = ["월", "화", "수", "목", "금", "토", "일"];
const WEEKDAY_INDEX = [1, 2, 3, 4, 5, 6, 0];

const BAR_COLOR: Record<TabKind, string> = {
  event: "#6366f1",
  task: "#0f766e",
  routine: "#f59e0b",
};

function wrapSelection(
  el: HTMLTextAreaElement,
  marker: string,
  onChange: (next: string) => void,
) {
  const start = el.selectionStart ?? 0;
  const end = el.selectionEnd ?? 0;
  const val = el.value;
  const next = `${val.slice(0, start)}${marker}${val.slice(start, end)}${marker}${val.slice(end)}`;
  onChange(next);
  requestAnimationFrame(() => {
    el.focus();
    el.setSelectionRange(start + marker.length, end + marker.length);
  });
}

/**
 * A112/A113: 통합 생성 모달 (일정=보라 · 할 일=그린 · 루틴=오렌지)
 * - 탭 전환 시 입력 중인 제목·메모 유지
 * - 프로젝트 ↔ 분류(자동) 연동
 * - 일시 카드: 상시 시간 입력 + × 초기화 + ● D-day 켜짐 + 할 일 완료일 자동 기록
 * - 점선 동적 필드: + 반복 · + 알림 · + 내용(본문) · + 색상
 * - 메모 서식 단축키: Ctrl+B / Ctrl+I / Ctrl+Shift+S / Enter 줄바꿈 / Ctrl+Enter 저장
 */
export function QuickCreateModal({
  open,
  initialTab = "event",
  onClose,
}: {
  open: boolean;
  initialTab?: TabKind;
  onClose: () => void;
}) {
  const { data, create } = useData();
  const categories = useCategoryOptions();
  const { pastelOf } = useProjectColors();
  const today = todayISO();

  const [tab, setTab] = useState<TabKind>(initialTab);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<TaskCategory>("개인");
  const [memo, setMemo] = useState("");
  const [bodyNote, setBodyNote] = useState("");
  const [busy, setBusy] = useState(false);

  const [date, setDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [due, setDue] = useState("");
  const [doneAt, setDoneAt] = useState("");
  const [ddayOn, setDdayOn] = useState(false);

  const [status, setStatus] = useState<TaskStatus>("미완료");
  const [urgent, setUrgent] = useState(false);
  const [important, setImportant] = useState(false);
  const [projectId, setProjectId] = useState("");
  const [manualCategory, setManualCategory] = useState(false);

  const [repeatDays, setRepeatDays] = useState<string[]>(["월", "화", "수", "목", "금", "토", "일"]);
  const [targetCount, setTargetCount] = useState("1");
  const [routineHidden, setRoutineHidden] = useState(false);

  const [showRepeat, setShowRepeat] = useState(false);
  const [showAlarm, setShowAlarm] = useState(false);
  const [showBody, setShowBody] = useState(false);
  const [showColor, setShowColor] = useState(false);
  const [repeatFreq, setRepeatFreq] = useState<RecurrenceFreq>("none");
  const [repeatWeekdays, setRepeatWeekdays] = useState<number[]>([]);
  const [repeatEnd, setRepeatEnd] = useState("");

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setTitle("");
    setMemo("");
    setBodyNote("");
    setDate(today);
    setEndDate(today);
    setStartTime("");
    setEndTime("");
    setDue("");
    setDoneAt("");
    setDdayOn(false);
    setStatus("미완료");
    setUrgent(false);
    setImportant(false);
    setProjectId("");
    setManualCategory(false);
    setCategory("개인");
    setRepeatDays(["월", "화", "수", "목", "금", "토", "일"]);
    setTargetCount("1");
    setRoutineHidden(false);
    setShowRepeat(false);
    setShowAlarm(false);
    setShowBody(false);
    setShowColor(false);
    setRepeatFreq("none");
    setRepeatWeekdays([]);
    setRepeatEnd("");
  }, [open, initialTab, today]);

  const projects = useMemo(
    () => data.projects.filter((p) => p.kind === "프로젝트" && !p.trash && !p.history),
    [data.projects],
  );
  const selectedProject = projects.find((p) => p.id === projectId) ?? null;

  const handleProjectChange = (nextId: string) => {
    setProjectId(nextId);
    if (!nextId) {
      if (!manualCategory) setCategory("개인");
      return;
    }
    const found = projects.find((p) => p.id === nextId);
    if (found) {
      setManualCategory(false);
      setCategory(found.category);
    }
  };

  const cycleTaskChk = () => {
    const next: TaskStatus =
      status === "미완료" || status === "대기 중"
        ? "진행 중"
        : status === "진행 중"
          ? "완료"
          : "미완료";
    setStatus(next);
    setDoneAt(next === "완료" ? today : "");
  };

  const canDday = tab === "event" ? Boolean(date || endDate) : Boolean(date || due);
  const mustOn = urgent && important;

  const submit = async () => {
    const clean = title.trim();
    if (!clean || busy) return;
    setBusy(true);
    try {
      if (tab === "routine") {
        await create("routines", {
          title: clean,
          kind: "루틴",
          category,
          repeatDays,
          targetCount: Math.max(1, Number(targetCount) || 1),
          hidden: routineHidden,
          history: false,
          memo: memo.trim(),
        });
        onClose();
        return;
      }

      const finalMemo = withDdayFlag(memo.trim(), canDday && ddayOn);
      const baseStart = date || due || today;
      const dates =
        showRepeat && repeatFreq !== "none"
          ? expandRecurrenceRule(baseStart, { freq: repeatFreq, weekdays: repeatWeekdays, endDate: repeatEnd || undefined })
          : [date];

      if (tab === "event") {
        for (const d of dates) {
          const hasTime = Boolean(startTime);
          await create("calendar", {
            title: clean,
            kind: "일정",
            category: category as never,
            date: d || today,
            endDate: dates.length > 1 ? d : endDate || d || today,
            startTime: startTime || null,
            endTime: hasTime ? endTime || plusOneHour(startTime) || null : null,
            allDay: !hasTime,
            done: false,
            canceled: false,
            memo: finalMemo,
          });
        }
      } else {
        const groupId = dates.length > 1 ? uid("rpt") : "";
        for (const d of dates) {
          await create("projects", {
            title: clean,
            kind: "할 일",
            category,
            status,
            date: d || null,
            due: dates.length > 1 ? (due ? d : null) : due || null,
            startTime: startTime || null,
            endTime: startTime ? endTime || null : null,
            urgent,
            important,
            projectIds: projectId ? [projectId] : [],
            repeatGroupId: groupId,
            doneAt: status === "완료" ? doneAt || today : null,
            memo: finalMemo,
          });
        }
      }
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal open={open} onClose={onClose} title="" size="md">
      <div className="-mx-5 -mt-4 overflow-hidden rounded-t-2xl">
        {/* 상단 타입 컬러 바 */}
        <div className="h-[6px] w-full transition-colors" style={{ backgroundColor: BAR_COLOR[tab] }} />
      </div>

      <div className="mt-3 space-y-3">
        {/* 3탭 전환 */}
        <div className="inline-flex rounded-xl bg-paper-200/80 p-1">
          {(
            [
              { key: "event", label: "일정" },
              { key: "task", label: "할 일" },
              { key: "routine", label: "루틴" },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={cn(
                "rounded-lg px-3.5 py-1.5 text-[13px] font-semibold transition",
                tab === item.key ? "bg-white text-ink-900 shadow-sm" : "text-ink-500 hover:text-ink-800",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* 일정/할 일: 상태 드롭다운 + 긴급 / 중요 / 이번 주 꼭 */}
        {tab !== "routine" ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {tab === "task" ? (
              <select
                value={status}
                onChange={(e) => {
                  const next = e.target.value as TaskStatus;
                  setStatus(next);
                  setDoneAt(next === "완료" ? doneAt || today : "");
                }}
                aria-label="진행 상태"
                className="h-7 rounded-lg border border-paper-300 bg-white px-2 text-[12.5px] font-semibold text-ink-900"
              >
                <option value="미완료">시작 전</option>
                <option value="진행 중">진행 중</option>
                <option value="대기 중">대기 중</option>
                <option value="완료">완료</option>
              </select>
            ) : (
              <span className="inline-flex h-7 items-center rounded-lg border border-paper-300 bg-white px-2.5 text-[12.5px] font-semibold text-ink-800">
                예정
              </span>
            )}
            <span className="mx-0.5 h-3.5 w-px bg-paper-300" aria-hidden="true" />
            <button
              type="button"
              onClick={() => setUrgent((v) => !v)}
              className={cn(
                "rounded-lg border px-2.5 py-1 text-[12px] font-medium transition",
                urgent ? "border-emerald-500 bg-emerald-50 text-emerald-700" : "border-paper-300 bg-white text-ink-600",
              )}
            >
              긴급
            </button>
            <button
              type="button"
              onClick={() => setImportant((v) => !v)}
              className={cn(
                "rounded-lg border px-2.5 py-1 text-[12px] font-medium transition",
                important ? "border-blue-500 bg-blue-50 text-blue-700" : "border-paper-300 bg-white text-ink-600",
              )}
            >
              중요
            </button>
            <button
              type="button"
              onClick={() => {
                const next = !mustOn;
                setUrgent(next);
                setImportant(next);
              }}
              className={cn(
                "rounded-lg border px-2.5 py-1 text-[12px] font-medium transition",
                mustOn ? "border-rose-500 bg-rose-50 font-semibold text-rose-700" : "border-paper-300 bg-white text-ink-600",
              )}
            >
              ★ 이번 주 꼭
            </button>
          </div>
        ) : null}

        {/* 제목 줄 (할 일은 왼쪽 3단계 체크박스) */}
        <div className="flex items-center gap-2.5 border-b border-paper-300 pb-2">
          {tab === "task" ? (
            <button
              type="button"
              onClick={cycleTaskChk}
              aria-label="상태 전환"
              className={cn(
                "flex h-[22px] w-[22px] flex-none items-center justify-center rounded-md border-2 transition",
                status === "완료"
                  ? "border-teal-700 bg-teal-700 text-white"
                  : status === "진행 중"
                    ? "border-sky-500 bg-sky-50 text-sky-700"
                    : "border-teal-700 bg-white",
              )}
            >
              {status === "완료" ? <CheckIcon size={12} /> : status === "진행 중" ? <PlayTriIcon size={10} /> : null}
            </button>
          ) : null}
          <input
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void submit();
              }
            }}
            placeholder={tab === "event" ? "일정 제목" : tab === "task" ? "할 일 제목" : "루틴 이름"}
            className="min-w-0 flex-1 bg-transparent text-[calc(19px*var(--fs))] font-bold text-ink-900 outline-none placeholder:text-ink-300"
          />
        </div>

        {/* 프로젝트 / 분류(자동) 캡슐 */}
        {tab !== "routine" ? (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="flex items-center justify-between gap-2 rounded-xl border border-paper-300 bg-white px-3 py-2 text-[12.5px]">
              <span className="flex-none text-ink-500">프로젝트</span>
              <span className="flex min-w-0 items-center gap-1.5">
                {selectedProject ? (
                  <span
                    className="h-2.5 w-2.5 flex-none rounded-full"
                    style={{ backgroundColor: pastelOf(selectedProject.id).line }}
                  />
                ) : null}
                <select
                  value={projectId}
                  onChange={(e) => handleProjectChange(e.target.value)}
                  className="min-w-0 truncate bg-transparent font-semibold text-ink-900 outline-none"
                >
                  <option value="">없음 (Inbox)</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                </select>
              </span>
            </label>
            <label className="flex items-center justify-between gap-2 rounded-xl border border-paper-300 bg-white px-3 py-2 text-[12.5px]">
              <span className="flex items-center gap-1.5 text-ink-500">
                분류
                {projectId && !manualCategory ? (
                  <span className="rounded bg-emerald-100 px-1.5 py-[1px] text-[10.5px] font-bold text-emerald-700">자동</span>
                ) : null}
              </span>
              <select
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value as TaskCategory);
                  setManualCategory(true);
                }}
                className="bg-transparent font-semibold text-ink-900 outline-none"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>
          </div>
        ) : (
          <label className="flex items-center justify-between gap-2 rounded-xl border border-paper-300 bg-white px-3 py-2 text-[12.5px]">
            <span className="text-ink-500">분류</span>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as TaskCategory)}
              className="bg-transparent font-semibold text-ink-900 outline-none"
            >
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </label>
        )}

        {/* 본문: 일시 카드 또는 루틴 카드 */}
        {tab !== "routine" ? (
          <div className="space-y-2 rounded-xl border border-paper-300 bg-white p-3">
            <div className="flex items-center justify-between">
              <span className="text-[12.5px] font-bold text-ink-700">일시</span>
              <button
                type="button"
                disabled={!canDday}
                onClick={() => setDdayOn((v) => !v)}
                className={cn(
                  "rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold transition",
                  !canDday && "cursor-not-allowed opacity-40",
                  canDday && ddayOn ? "bg-ink-900 text-white" : "border border-paper-300 bg-paper-50 text-ink-600",
                )}
              >
                {canDday && ddayOn ? "● D-day 켜짐" : "○ D-day 꺼짐"}
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[12.5px]">
              <span className="w-9 flex-none font-semibold text-ink-700">{tab === "event" ? "시작" : "예정"}</span>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="input h-7 px-2 text-[12px] tabular-nums"
              />
              <button
                type="button"
                onClick={() => setDate("")}
                className="px-1 text-ink-400 hover:text-ink-800"
                aria-label="날짜 지우기"
              >
                ×
              </button>
              <input
                type="time"
                value={startTime}
                onChange={(e) => {
                  const v = e.target.value;
                  setStartTime(v);
                  if (v && !endTime) setEndTime(plusOneHour(v));
                }}
                className="input h-7 w-[6.6rem] px-1.5 text-[12px] tabular-nums"
              />
              <span className="ml-auto text-[11.5px] text-ink-400">
                {!startTime ? (tab === "event" ? "종일" : "시간 없음") : ""}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[12.5px]">
              <span className="w-9 flex-none font-semibold text-ink-700">{tab === "event" ? "종료" : "마감"}</span>
              {tab === "event" ? (
                <>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="input h-7 px-2 text-[12px] tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => setEndDate("")}
                    className="px-1 text-ink-400 hover:text-ink-800"
                    aria-label="종료일 지우기"
                  >
                    ×
                  </button>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    className="input h-7 w-[6.6rem] px-1.5 text-[12px] tabular-nums"
                  />
                </>
              ) : (
                <>
                  <input
                    type="date"
                    value={due}
                    onChange={(e) => setDue(e.target.value)}
                    className="input h-7 px-2 text-[12px] tabular-nums"
                  />
                  <button
                    type="button"
                    onClick={() => setDue("")}
                    className="px-1 text-ink-400 hover:text-ink-800"
                    aria-label="마감일 지우기"
                  >
                    ×
                  </button>
                </>
              )}
            </div>
            {tab === "task" ? (
              <div className="flex flex-wrap items-center gap-1.5 border-t border-paper-200 pt-2 text-[12.5px]">
                <span className="w-9 flex-none font-semibold text-teal-700">완료일</span>
                <input
                  type="date"
                  value={doneAt}
                  onChange={(e) => setDoneAt(e.target.value)}
                  className="input h-7 px-2 text-[12px] tabular-nums"
                />
                <span className="ml-auto text-[11px] text-ink-400">체크 2번(완료) 시 자동 기록</span>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="text-[12.5px] font-bold text-ink-700">반복 요일</span>
                <span className="text-[11px] text-ink-500">요일을 모두 끄면 ‘언제든’ 루틴이 됩니다.</span>
              </div>
              <div className="flex justify-between gap-1">
                {WEEKDAY_LABELS.map((lbl) => {
                  const active = repeatDays.includes(lbl);
                  return (
                    <button
                      key={lbl}
                      type="button"
                      onClick={() =>
                        setRepeatDays((cur) => (cur.includes(lbl) ? cur.filter((d) => d !== lbl) : [...cur, lbl]))
                      }
                      className={cn(
                        "h-9 w-9 rounded-full border text-[13px] font-bold transition",
                        active ? "border-amber-500 bg-amber-500 text-white" : "border-paper-300 bg-white text-ink-500",
                      )}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>
            </div>
            <label className="flex items-center justify-between rounded-xl border border-paper-300 bg-white px-3 py-2.5">
              <span className="text-[13px] font-semibold text-ink-800">하루 목표 횟수</span>
              <input
                type="number"
                min={1}
                value={targetCount}
                onChange={(e) => setTargetCount(e.target.value)}
                className="input h-8 w-16 px-2 text-center font-semibold tabular-nums"
              />
            </label>
            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-paper-300 bg-white px-3 py-2.5">
              <div>
                <p className="text-[13px] font-semibold text-ink-800">프라이버시 모드 시 가림</p>
                <p className="text-[11px] text-ink-500">루틴은 프로젝트 외부 항목이므로 개별 설정 지원</p>
              </div>
              <input
                type="checkbox"
                checked={routineHidden}
                onChange={(e) => setRoutineHidden(e.target.checked)}
                className="h-4 w-4 accent-amber-500"
              />
            </label>
          </div>
        )}

        {/* 메모 (서식 단축키 지원) */}
        {tab !== "routine" ? (
          <textarea
            value={memo}
            onChange={(e) => setMemo(e.target.value)}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                e.preventDefault();
                void submit();
              } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
                e.preventDefault();
                wrapSelection(e.currentTarget, "**", setMemo);
              } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "i") {
                e.preventDefault();
                wrapSelection(e.currentTarget, "*", setMemo);
              } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "s") {
                e.preventDefault();
                wrapSelection(e.currentTarget, "~~", setMemo);
              }
            }}
            rows={2}
            placeholder="메모 (Ctrl+B 굵게 · Ctrl+I 기울임 · Ctrl+Shift+S 취소선 · Ctrl+Enter 저장)"
            className="w-full resize-y rounded-xl border border-paper-300 bg-white px-3 py-2 text-[calc(14px*var(--fs))] text-ink-900 outline-none focus:border-ink-600"
          />
        ) : null}

        {/* 동적 섹션 패널 */}
        {tab !== "routine" && showRepeat ? (
          <div className="space-y-2 rounded-xl border border-paper-300 bg-paper-50 p-2.5 text-[12px]">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-ink-700">반복 설정 (종료 비우면 3개월치 생성)</span>
              <button type="button" onClick={() => { setShowRepeat(false); setRepeatFreq("none"); }} className="text-ink-400 hover:text-ink-800">제거</button>
            </div>
            <div className="flex flex-wrap gap-1">
              {([{ k: "daily", l: "매일" }, { k: "weekly", l: "매주" }, { k: "monthly", l: "매월" }, { k: "yearly", l: "매년" }] as const).map((opt) => (
                <button
                  key={opt.k}
                  type="button"
                  onClick={() => setRepeatFreq(opt.k)}
                  className={cn("rounded-full border px-2.5 py-0.5 font-medium", repeatFreq === opt.k ? "border-ink-900 bg-ink-900 text-white" : "border-paper-300 bg-white text-ink-600")}
                >
                  {opt.l}
                </button>
              ))}
            </div>
            {repeatFreq === "weekly" ? (
              <div className="flex gap-1">
                {WEEKDAY_LABELS.map((lbl, i) => {
                  const idx = WEEKDAY_INDEX[i]!;
                  return (
                    <button
                      key={lbl}
                      type="button"
                      onClick={() => setRepeatWeekdays((cur) => (cur.includes(idx) ? cur.filter((x) => x !== idx) : [...cur, idx]))}
                      className={cn("h-7 w-7 rounded-full border", repeatWeekdays.includes(idx) ? "border-ink-900 bg-ink-900 text-white" : "border-paper-300 bg-white text-ink-600")}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>
            ) : null}
            <label className="flex items-center gap-2 text-ink-600">
              반복 종료
              <input type="date" value={repeatEnd} onChange={(e) => setRepeatEnd(e.target.value)} className="input h-7 px-2 text-[12px]" />
            </label>
          </div>
        ) : null}

        {tab !== "routine" && showAlarm ? (
          <div className="rounded-xl border border-paper-300 bg-paper-50 p-2.5 text-[12px] text-ink-600">
            저장 후 상세 창에서 프리셋·직접 일시 알림을 바로 설정할 수 있습니다.
          </div>
        ) : null}

        {tab !== "routine" && showBody ? (
          <textarea
            value={bodyNote}
            onChange={(e) => setBodyNote(e.target.value)}
            rows={2}
            placeholder="내용(본문) — 생성 후 노션 페이지 본문 편집기에서 이어서 작성할 수 있습니다."
            className="w-full resize-y rounded-xl border border-paper-300 bg-paper-50 px-3 py-2 text-[13px] outline-none focus:bg-white"
          />
        ) : null}

        {tab !== "routine" && showColor ? (
          <div className="rounded-xl border border-paper-300 bg-paper-50 p-2.5 text-[12px] text-ink-600">
            기본 색상은 선택한 {tab === "task" ? "프로젝트" : "분류"}의 고유 색상을 자동으로 따릅니다.
          </div>
        ) : null}

        {/* 점선 동적 버튼 4종 */}
        {tab !== "routine" ? (
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => { setShowRepeat((v) => !v); if (!showRepeat) setRepeatFreq("weekly"); }} className={cn("rounded-full border border-dashed border-paper-400 px-2.5 py-1 text-[12px] font-medium text-ink-600 hover:border-ink-700", showRepeat && "border-solid border-ink-900 bg-paper-200 text-ink-900")}>+ 반복</button>
            <button type="button" onClick={() => setShowAlarm((v) => !v)} className={cn("rounded-full border border-dashed border-paper-400 px-2.5 py-1 text-[12px] font-medium text-ink-600 hover:border-ink-700", showAlarm && "border-solid border-ink-900 bg-paper-200 text-ink-900")}>+ 알림</button>
            <button type="button" onClick={() => setShowBody((v) => !v)} className={cn("rounded-full border border-dashed border-paper-400 px-2.5 py-1 text-[12px] font-medium text-ink-600 hover:border-ink-700", showBody && "border-solid border-ink-900 bg-paper-200 text-ink-900")}>+ 내용(본문)</button>
            <button type="button" onClick={() => setShowColor((v) => !v)} className={cn("rounded-full border border-dashed border-paper-400 px-2.5 py-1 text-[12px] font-medium text-ink-600 hover:border-ink-700", showColor && "border-solid border-ink-900 bg-paper-200 text-ink-900")}>+ 색상</button>
          </div>
        ) : null}

        {/* 하단 푸터 */}
        <div className="flex items-center justify-end gap-2 border-t border-paper-200 pt-3">
          <button type="button" onClick={onClose} className="rounded-lg border border-paper-300 bg-white px-3.5 py-1.5 text-[12.5px] font-semibold text-ink-700 hover:bg-paper-100">
            닫기
          </button>
          <button
            type="button"
            disabled={!title.trim() || busy}
            onClick={() => void submit()}
            className="rounded-lg px-4 py-1.5 text-[13px] font-bold text-white transition disabled:opacity-40"
            style={{ backgroundColor: BAR_COLOR[tab] }}
          >
            {busy ? "저장 중…" : "추가"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
