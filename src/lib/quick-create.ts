/**
 * A117: QuickCreateModal 의 순수 규칙 — 화면 없이도 단위 테스트로 확인합니다.
 *  - B3: 일정 탭 상태는 예정 / 완료 / 취소 3종 (내부 TaskStatus 에서 읽고 씁니다)
 *  - B12: 루틴 탭은 메모를 저장하지 않습니다 (다른 탭 메모가 새지 않게)
 *  - B14: 매주 반복의 기본 요일은 시작일의 요일
 */
import { fromISO } from "./date";

export type QuickCreateEventStatus = "예정" | "완료" | "취소";
export type QuickCreateStatus = "미완료" | "진행 중" | "대기 중" | "완료" | "취소";
export type QuickCreateTab = "event" | "task" | "routine";

/** 내부 상태(할 일 5종)를 일정 탭의 3종 상태로 읽습니다. */
export function eventStatusOf(status: QuickCreateStatus): QuickCreateEventStatus {
  if (status === "완료") return "완료";
  if (status === "취소") return "취소";
  return "예정";
}

/** 일정 탭에서 고른 3종 상태를 내부 TaskStatus 로 옮깁니다. */
export function taskStatusForEvent(next: QuickCreateEventStatus): QuickCreateStatus {
  if (next === "완료") return "완료";
  if (next === "취소") return "취소";
  return "미완료";
}

/** 일정을 저장할 때의 done / canceled 값. */
export function eventDoneFlags(status: QuickCreateStatus): { done: boolean; canceled: boolean } {
  const next = eventStatusOf(status);
  return { done: next === "완료", canceled: next === "취소" };
}

/** 탭별 메모 — 루틴 탭에는 메모가 없으므로 늘 빈 문자열입니다. */
export function memoForTab(tab: QuickCreateTab, memos: Record<QuickCreateTab, string>): string {
  return tab === "routine" ? "" : (memos[tab] ?? "");
}

/** 매주 반복의 기본 요일 (0=일 … 6=토) — 시작일의 요일 하나. */
export function defaultWeeklyWeekdays(startISO: string): number[] {
  return [fromISO(startISO).getDay()];
}
