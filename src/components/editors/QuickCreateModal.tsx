"use client";

import { useEffect, useMemo, useState } from "react";
import { useData } from "@/state/store";
import { useCategoryOptions } from "@/state/categories";
import { todayISO } from "@/lib/date";
import { withDdayFlag } from "@/lib/dday";
import { expandRecurrenceRule, plusOneHour, type RecurrenceFreq } from "@/lib/recurrence";
import { cn, uid } from "@/lib/utils";
import { Modal, Toggle } from "@/components/common/primitives";
import type { TaskCategory, TaskStatus } from "@/lib/types";

type TabKind = "event" | "task" | "routine";
const WEEKDAY_LABELS = ["일", "월", "화", "수", "목", "금", "토"];

/**
 * A112: 우하단 `+` 통합 생성 모달 (일정 | 할 일 | 루틴 3탭)
 * - 날짜 옆 시간(HH:MM) 상시 노출 + × 빠른 초기화
 * - 시작 시간만 입력 시 종료 시간 +1시간 자동 제안
 * - 하단 `+ 반복` 클릭 시 매일/매주/매월/매년 + 종료일(비우면 3개월치 실제 인스턴스)
 * - 중요도: 긴급 / 중요 / 이번 주 꼭(둘 다 선택)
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
  const today = todayISO();

  const [tab, setTab] = useState<TabKind>(initialTab);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<TaskCategory>("개인");
  const [memo, setMemo] = useState("");
  const [busy, setBusy] = useState(false);

  // 일정 / 할 일 일시·시간
  const [date, setDate] = useState(today);
  const [endDate, setEndDate] = useState("");
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [due, setDue] = useState("");
  const [ddayOn, setDdayOn] = useState(false);

  // 할 일 전용
  const [status, setStatus] = useState<TaskStatus>("미완료");
  const [urgent, setUrgent] = useState(false);
  const [important, setImportant] = useState(false);
  const [projectId, setProjectId] = useState("");
  const [manualCategory, setManualCategory] = useState(false);

  // 루틴 전용
  const [repeatDays, setRepeatDays] = useState<string[]>([]);
  const [targetCount, setTargetCount] = useState("1");
  const [routineHidden, setRoutineHidden] = useState(false);

  // 동적 추가 필드
  const [showRepeat, setShowRepeat] = useState(false);
  const [repeatFreq, setRepeatFreq] = useState<RecurrenceFreq>("none");
  const [repeatWeekdays, setRepeatWeekdays] = useState<number[]>([]);
  const [repeatEnd, setRepeatEnd] = useState("");

  useEffect(() => {
    if (!open) return;
    setTab(initialTab);
    setTitle("");
    setMemo("");
    setDate(today);
    setEndDate("");
    setStartTime("");
    setEndTime("");
    setDue("");
    setDdayOn(false);
    setStatus("미완료");
    setUrgent(false);
    setImportant(false);
    setProjectId("");
    setManualCategory(false);
    setCategory("개인");
    setRepeatDays([]);
    setTargetCount("1");
    setRoutineHidden(false);
    setShowRepeat(false);
    setRepeatFreq("none");
    setRepeatWeekdays([]);
    setRepeatEnd("");
  }, [open, initialTab, today]);

  const projects = useMemo(
    () => data.projects.filter((p) => p.kind === "프로젝트" && !p.trash && !p.history),
    [data.projects],
  );

  const handleProjectChange = (nextId: string) => {
    setProjectId(nextId);
    if (!nextId) {
      if (!manualCategory) setCategory("개인");
      return;
    }
    const found = projects.find((p) => p.id === nextId);
    if (found && !manualCategory) setCategory(found.category);
  };

  const canDday = tab === "event" ? Boolean(date || endDate) : Boolean(date || due);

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
            doneAt: status === "완료" ? today : null,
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
    <Modal open={open} onClose={onClose} title="새로 만들기" size="md">
      <div className="space-y-3">
        {/* 3탭 전환 */}
        <div className="seg-track inline-flex w-full">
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
              className={cn("seg-item flex-1 justify-center", tab === item.key && "seg-item-active")}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* 제목 */}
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
          className="w-full rounded-xl border border-paper-300 bg-white px-3 py-2 text-[calc(15.5px*var(--fs))] font-semibold text-ink-900 outline-none focus:border-ink-600"
        />

        {/* 할 일: 상태 · 중요도 · 프로젝트 */}
        {tab === "task" ? (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as TaskStatus)}
              aria-label="진행 상태"
              className="h-8 rounded-lg border border-paper-300 bg-white px-2 text-[12.5px] font-medium text-ink-700"
            >
              <option value="미완료">시작 전</option>
              <option value="진행 중">진행 중</option>
              <option value="대기 중">대기 중</option>
              <option value="완료">완료</option>
            </select>
            <button
              type="button"
              onClick={() => setUrgent((v) => !v)}
              className={cn(
                "rounded-full border px-2.5 py-1 text-[12px] font-medium transition",
                urgent ? "border-emerald-500 bg-emerald-50 text-emerald-700" : "border-paper-300 text-ink-500",
              )}
            >
              긴급
            </button>
            <button
              type="button"
              onClick={() => setImportant((v) => !v)}
              className={cn(
                "rounded-full border px-2.5 py-1 text-[12px] font-medium transition",
                important ? "border-blue-500 bg-blue-50 text-blue-700" : "border-paper-300 text-ink-500",
              )}
            >
              중요
            </button>
            {urgent && important ? (
              <span className="rounded-full bg-rose-100 px-2.5 py-1 text-[11.5px] font-semibold text-rose-700">
                이번 주 꼭
              </span>
            ) : null}
          </div>
        ) : null}

        {/* 카테고리 & 프로젝트 */}
        <div className="flex flex-wrap items-center gap-2">
          {tab === "task" ? (
            <select
              value={projectId}
              onChange={(e) => handleProjectChange(e.target.value)}
              aria-label="프로젝트"
              className="h-8 min-w-[8rem] rounded-lg border border-paper-300 bg-white px-2 text-[12.5px] text-ink-700"
            >
              <option value="">프로젝트 없음 (Inbox)</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                </option>
              ))}
            </select>
          ) : null}
          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value as TaskCategory);
              setManualCategory(true);
            }}
            aria-label="분류"
            className="h-8 rounded-lg border border-paper-300 bg-white px-2 text-[12.5px] text-ink-700"
          >
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </div>

        {/* 일정 / 할 일 일시·시간 상시 노출 + D-day 토글 */}
        {tab !== "routine" ? (
          <div className="space-y-2 rounded-xl border border-paper-200 bg-paper-50/70 p-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="w-8 flex-none text-[12px] text-ink-500">{tab === "event" ? "시작" : "예정"}</span>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="input h-7 px-2 text-[12px] tabular-nums"
              />
              <input
                type="time"
                value={startTime}
                onChange={(e) => {
                  const v = e.target.value;
                  setStartTime(v);
                  if (v && !endTime) setEndTime(plusOneHour(v));
                }}
                aria-label="시작 시각"
                className="input h-7 w-[6.8rem] px-1.5 text-[12px] tabular-nums"
              />
              {startTime ? (
                <button
                  type="button"
                  onClick={() => {
                    setStartTime("");
                    setEndTime("");
                  }}
                  aria-label="시간 비우기"
                  className="rounded px-1 text-[12px] text-ink-400 hover:bg-paper-200 hover:text-ink-800"
                >
                  ×
                </button>
              ) : null}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="w-8 flex-none text-[12px] text-ink-500">{tab === "event" ? "종료" : "마감"}</span>
              {tab === "event" ? (
                <>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="input h-7 px-2 text-[12px] tabular-nums"
                  />
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    aria-label="종료 시각"
                    className="input h-7 w-[6.8rem] px-1.5 text-[12px] tabular-nums"
                  />
                </>
              ) : (
                <input
                  type="date"
                  value={due}
                  onChange={(e) => setDue(e.target.value)}
                  className="input h-7 px-2 text-[12px] tabular-nums"
                />
              )}
              <label
                className={cn(
                  "ml-auto inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium transition",
                  !canDday && "cursor-not-allowed opacity-40",
                  ddayOn && canDday
                    ? "border-rose-400 bg-rose-50 text-rose-700"
                    : "border-paper-300 bg-white text-ink-500",
                )}
              >
                <input
                  type="checkbox"
                  disabled={!canDday}
                  checked={canDday && ddayOn}
                  onChange={(e) => setDdayOn(e.target.checked)}
                  className="h-3 w-3 accent-rose-600"
                />
                D-day 표시
              </label>
            </div>
          </div>
        ) : (
          /* 루틴 단순화: 반복 요일 + 하루 목표 횟수 + 프라이버시 모드 시 가림 */
          <div className="space-y-2.5 rounded-xl border border-paper-200 bg-paper-50/70 p-2.5">
            <div>
              <p className="mb-1 text-[12px] text-ink-500">반복 요일 (모두 끄면 언제든 루틴)</p>
              <div className="flex gap-1">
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
                        "h-8 w-8 rounded-full border text-[12px] font-medium transition",
                        active ? "border-ink-900 bg-ink-900 text-white" : "border-paper-300 bg-white text-ink-600",
                      )}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="flex items-center gap-3">
              <label className="flex items-center gap-2 text-[12.5px] text-ink-600">
                하루 목표 횟수
                <input
                  type="number"
                  min={1}
                  value={targetCount}
                  onChange={(e) => setTargetCount(e.target.value)}
                  className="input h-7 w-16 px-2 text-center tabular-nums"
                />
              </label>
            </div>
            <Toggle checked={routineHidden} onChange={setRoutineHidden} label="프라이버시 모드 시 가림" />
          </div>
        )}

        {/* 반복 동적 섹션 (+ 반복 클릭 시 노출) */}
        {tab !== "routine" && showRepeat ? (
          <div className="space-y-2 rounded-xl border border-paper-300 bg-white p-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold text-ink-700">반복 설정 (종료 비우면 3개월치 생성)</span>
              <button
                type="button"
                onClick={() => {
                  setShowRepeat(false);
                  setRepeatFreq("none");
                }}
                className="text-[11px] text-ink-400 hover:text-ink-700"
              >
                제거
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { k: "daily", l: "매일" },
                  { k: "weekly", l: "매주" },
                  { k: "monthly", l: "매월" },
                  { k: "yearly", l: "매년" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.k}
                  type="button"
                  onClick={() => setRepeatFreq(opt.k)}
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 text-[11.5px] font-medium",
                    repeatFreq === opt.k ? "border-ink-900 bg-ink-900 text-white" : "border-paper-300 text-ink-600",
                  )}
                >
                  {opt.l}
                </button>
              ))}
            </div>
            {repeatFreq === "weekly" ? (
              <div className="flex gap-1">
                {WEEKDAY_LABELS.map((lbl, idx) => (
                  <button
                    key={lbl}
                    type="button"
                    onClick={() =>
                      setRepeatWeekdays((cur) => (cur.includes(idx) ? cur.filter((x) => x !== idx) : [...cur, idx]))
                    }
                    className={cn(
                      "h-7 w-7 rounded-full border text-[11.5px]",
                      repeatWeekdays.includes(idx) ? "border-ink-900 bg-ink-900 text-white" : "border-paper-300 text-ink-600",
                    )}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            ) : null}
            <label className="flex items-center gap-2 text-[12px] text-ink-500">
              반복 종료
              <input
                type="date"
                value={repeatEnd}
                onChange={(e) => setRepeatEnd(e.target.value)}
                className="input h-7 px-2 text-[12px] tabular-nums"
              />
            </label>
          </div>
        ) : null}

        {/* 메모 (Enter 줄바꿈 / Ctrl+Enter 저장) */}
        <textarea
          value={memo}
          onChange={(e) => setMemo(e.target.value)}
          onKeyDown={(e) => {
            if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
              e.preventDefault();
              void submit();
            }
          }}
          rows={2}
          placeholder="메모 (Enter 줄바꿈 · Ctrl+Enter 저장)"
          className="w-full resize-none rounded-xl border border-paper-300 bg-white px-3 py-2 text-[calc(14px*var(--fs))] text-ink-800 outline-none focus:border-ink-600"
        />

        {/* 하단 동적 추가 버튼 + 저장 */}
        <div className="flex items-center justify-between gap-2 pt-1">
          <div className="flex flex-wrap items-center gap-1">
            {tab !== "routine" && !showRepeat ? (
              <button
                type="button"
                onClick={() => {
                  setShowRepeat(true);
                  setRepeatFreq("weekly");
                }}
                className="rounded-full border border-paper-300 bg-white px-2.5 py-1 text-[11.5px] font-medium text-ink-600 hover:border-ink-500"
              >
                + 반복
              </button>
            ) : null}
          </div>
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={onClose} className="btn-ghost btn-xs px-3">
              취소
            </button>
            <button
              type="button"
              disabled={!title.trim() || busy}
              onClick={() => void submit()}
              className="btn-primary btn-xs px-4"
            >
              {busy ? "저장 중…" : "저장"}
            </button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
