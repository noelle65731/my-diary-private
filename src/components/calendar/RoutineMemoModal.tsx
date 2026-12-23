"use client";

/**
 * A105: 루틴 칸 한 줄 메모 편집 창 — 주간·3일 보드와 `루틴` 탭(HabitView)이 함께 씁니다.
 * 그날 `날짜별 체크` 레코드의 기타(rich_text)에 저장합니다.
 */

import { useEffect, useState } from "react";
import { Modal } from "@/components/common/primitives";
import { weekdayKo } from "@/lib/date";
import type { Routine } from "@/lib/types";

export function RoutineMemoModal({
  routine,
  day,
  initial,
  onSave,
  onClose,
}: {
  routine: Routine;
  day: string;
  initial: string;
  onSave: (memo: string) => void;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(initial ?? "");
  useEffect(() => {
    setDraft(initial ?? "");
  }, [initial, day, routine.id]);

  const save = () => {
    onSave(draft.trim());
    onClose();
  };

  return (
    <Modal
      open
      onClose={onClose}
      title={`${routine.title} · ${Number(day.slice(5, 7))}/${Number(day.slice(8, 10))} (${weekdayKo(day)}) 메모`}
      subtitle="하루 한 줄 메모 — 루틴 체크 기록에 함께 저장됩니다"
      size="sm"
    >
      <label className="block">
        <span className="label">한 줄 메모</span>
        <input
          autoFocus
          data-routine-memo-input
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            event.preventDefault();
            save();
          }}
          placeholder="예: 공복 유산소 30분"
          className="input"
        />
      </label>
      <div className="mt-4 flex justify-end gap-2">
        <button
          type="button"
          data-routine-memo-clear
          onClick={() => {
            onSave("");
            onClose();
          }}
          className="mr-auto btn-ghost btn-xs text-ink-400"
        >
          메모 지우기
        </button>
        <button type="button" onClick={onClose} className="btn-outline btn-sm">
          취소
        </button>
        <button type="button" data-routine-memo-save onClick={save} className="btn-primary btn-sm">
          저장
        </button>
      </div>
    </Modal>
  );
}

/**
 * A105: 손가락으로 꾹 누르면(길게 누르기) — 모바일에서 횟수 토글과 겹치지 않고 메모 편집 창을 엽니다.
 * 훅은 셀마다 부를 수 없어서 컴포넌트 하나에 리스너 하나를 두고, 지금 눌린 셀의 함수를 기억합니다.
 */
export function createLongPressTracker() {
  const state = { timer: null as number | null, fired: false, target: null as (() => void) | null };
  return {
    start(event: React.PointerEvent<HTMLElement>, onFire: () => void) {
      if (event.pointerType === "mouse") return;
      state.fired = false;
      state.target = onFire;
      if (state.timer !== null) window.clearTimeout(state.timer);
      state.timer = window.setTimeout(() => {
        state.timer = null;
        state.fired = true;
        state.target?.();
      }, 520);
    },
    cancel() {
      if (state.timer !== null) {
        window.clearTimeout(state.timer);
        state.timer = null;
      }
    },
    /** 길게 눌러 이미 열렸으면 true(뒤따르는 click을 무시합니다). */
    consume() {
      const hit = state.fired;
      state.fired = false;
      return hit;
    },
  };
}
