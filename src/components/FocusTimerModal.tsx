"use client";

/**
 * A104(RowDay P2-1): 집중 타이머 창 — 작업 이름 · 15/25/50/90분/직접 · 분류 선택.
 * 실행 중에는 남은 시간을 크게 보여 주고, 중지하거나 지금 바로 기록하고 마칠 수 있습니다.
 */

import { useEffect, useState } from "react";
import { Modal } from "@/components/common/primitives";
import { cn } from "@/lib/utils";
import { useCategoryOptions } from "@/state/categories";
import { formatRemaining, useFocusTimer } from "@/state/focus-timer";

const PRESETS = [15, 25, 50, 90] as const;

export function FocusTimerModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { timer, remainingMs, start, cancel, finishNow } = useFocusTimer();
  const categories = useCategoryOptions();
  const [task, setTask] = useState("");
  const [minutes, setMinutes] = useState(25);
  const [customMinutes, setCustomMinutes] = useState("");
  const [category, setCategory] = useState("개인");

  useEffect(() => {
    if (!open) return;
    if (!categories.includes(category) && categories.length > 0) setCategory(categories[0]!);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const resolvedMinutes = customMinutes.trim() ? Math.max(1, Math.min(600, Math.round(Number(customMinutes) || 0))) : minutes;

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="집중 타이머"
      subtitle="끝나면 캘린더에 `집중 · {작업}` 일정으로 자동 기록됩니다"
      size="sm"
    >
      {timer ? (
        <div className="space-y-3" data-focus-timer-running>
          <div className="rounded-2xl border border-paper-300 bg-paper-50 px-4 py-5 text-center">
            <p className="text-[calc(14px*var(--fs))] text-ink-500">{timer.category} · {timer.minutes}분</p>
            <p data-focus-remaining className="mt-1 text-[calc(40px*var(--fs))] font-semibold leading-none tabular-nums text-ink-900">
              {formatRemaining(remainingMs)}
            </p>
            <p className="mt-2 text-[calc(16px*var(--fs))] font-medium text-ink-800">집중 · {timer.task}</p>
          </div>
          <div className="flex items-center justify-between gap-2">
            <button type="button" data-focus-cancel onClick={cancel} className="btn-outline btn-sm">
              그만두기
            </button>
            <button type="button" data-focus-finish onClick={finishNow} className="btn-primary btn-sm">
              지금 기록하고 마치기
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <label className="block">
            <span className="label">작업 이름</span>
            <input
              autoFocus
              data-focus-task
              value={task}
              onChange={(event) => setTask(event.target.value)}
              placeholder="예: 채용 공고 정리"
              className="input"
            />
          </label>
          <div>
            <span className="label">집중 시간</span>
            <div className="flex flex-wrap items-center gap-1.5">
              {PRESETS.map((mins) => {
                const active = !customMinutes.trim() && minutes === mins;
                return (
                  <button
                    key={mins}
                    type="button"
                    data-focus-preset={mins}
                    aria-pressed={active}
                    onClick={() => {
                      setMinutes(mins);
                      setCustomMinutes("");
                    }}
                    className={cn(
                      "rounded-full border px-3 py-1 text-[calc(14px*var(--fs))] font-medium transition",
                      active ? "border-ink-900 bg-ink-900 text-paper-50" : "border-paper-400 bg-white/60 text-ink-600 hover:border-ink-400",
                    )}
                  >
                    {mins}분
                  </button>
                );
              })}
              <input
                data-focus-custom-minutes
                type="number"
                min={1}
                max={600}
                inputMode="numeric"
                value={customMinutes}
                onChange={(event) => setCustomMinutes(event.target.value)}
                placeholder="직접"
                aria-label="직접 입력 (분)"
                className="input h-8 w-[4.5rem] text-[calc(14px*var(--fs))]"
              />
            </div>
          </div>
          <div>
            <span className="label">기록할 분류</span>
            <div className="flex flex-wrap gap-1.5">
              {categories.map((name) => (
                <button
                  key={name}
                  type="button"
                  data-focus-category={name}
                  aria-pressed={category === name}
                  onClick={() => setCategory(name)}
                  className={cn(
                    "chip border transition",
                    category === name ? "border-ink-900 bg-ink-900 text-paper-50" : "border-paper-400 bg-white/60 text-ink-600 hover:border-ink-400",
                  )}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>
          <div className="flex items-center justify-end gap-2 pt-1">
            <button type="button" onClick={onClose} className="btn-ghost btn-sm">
              닫기
            </button>
            <button
              type="button"
              data-focus-start
              disabled={!resolvedMinutes}
              onClick={() => start({ task, category, minutes: resolvedMinutes })}
              className="btn-primary btn-sm"
            >
              {resolvedMinutes}분 시작
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
