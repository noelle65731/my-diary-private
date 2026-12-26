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

/* ───────────────── A118: QuickCreateModal 초안(prefill) · 저장 후 계속 추가 ───────────────── */

export interface QuickCreateDraft {
  tab?: QuickCreateTab;
  kind?: string;
  title?: string;
  category?: string;
  status?: QuickCreateStatus;
  date?: string | null;
  endDate?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  due?: string | null;
  /** A122: 마감 시간(HH:MM) */
  dueTime?: string | null;
  doneAt?: string | null;
  projectId?: string;
  projectIds?: string[];
  urgent?: boolean;
  important?: boolean;
  hidden?: boolean;
  memo?: string;
  /** A124: D-day 표시(숨김 `dday:1`/`dday:0` 표시)를 메모 글자가 아니라 값으로 넘깁니다. */
  dday?: boolean;
  bodyMarkdown?: string;
  isCopy?: boolean;
  repeatDays?: string[];
  targetCount?: number;
}

export interface QuickCreatePrefill {
  tab: QuickCreateTab;
  title: string;
  category: string;
  status: QuickCreateStatus;
  date: string;
  endDate: string;
  startTime: string;
  endTime: string;
  due: string;
  /** A122: 마감 시간(HH:MM) */
  dueTime: string;
  doneAt: string;
  projectId: string;
  urgent: boolean;
  important: boolean;
  hidden: boolean;
  memo: string;
  /** A124: 빠른 추가의 D-day 토글 초기값(복사 초안이 켜고 있었다면 그대로). */
  dday: boolean;
  bodyNote: string;
  repeatDays: string[];
  targetCount: string;
}

const ALL_WEEKDAYS = ["월", "화", "수", "목", "금", "토", "일"];

/** 초안의 `tab`/`kind` 로 3탭 중 어디로 열지 정합니다. */
export function resolveQuickCreateTab(draft?: QuickCreateDraft | null, fallback: QuickCreateTab = "event"): QuickCreateTab {
  if (draft?.tab) return draft.tab;
  if (draft?.kind === "일정") return "event";
  if (draft?.kind === "루틴") return "routine";
  if (draft?.kind === "할 일") return "task";
  return fallback;
}

/** 통합 생성 모달의 초기값 — copy/빠른추가/프로젝트 서랍 등 모든 경로의 draft 를 한 모양으로 받습니다. */
export function prefillQuickCreate(draft: QuickCreateDraft | null | undefined, today: string): QuickCreatePrefill {
  const d = draft ?? {};
  const tab = resolveQuickCreateTab(d, "event");
  /* A126: 날짜는 캘린더 셀처럼 **명시적으로 넘어온 날짜만** 채웁니다.
     새 할 일은 날짜를 비워 두고, 일정만 날짜가 필수라 오늘로 채웁니다. */
  const explicitDate = d.date !== undefined && d.date !== null ? String(d.date).slice(0, 10) : "";
  const dated = explicitDate || (tab === "event" ? today : "");
  return {
    tab,
    title: d.title ?? "",
    category: d.category ?? "개인",
    status: d.status ?? "미완료",
    date: dated,
    endDate: d.endDate ?? "",
    startTime: d.startTime ?? "",
    endTime: d.endTime ?? "",
    due: d.due ?? "",
    dueTime: d.dueTime ?? "",
    doneAt: d.doneAt ?? "",
    projectId: d.projectId ?? d.projectIds?.[0] ?? "",
    urgent: Boolean(d.urgent),
    important: Boolean(d.important),
    hidden: Boolean(d.hidden),
    memo: tab === "routine" ? "" : d.memo ?? "",
    dday: tab !== "routine" && d.dday === true,
    bodyNote: d.bodyMarkdown ?? "",
    repeatDays: d.repeatDays ? [...d.repeatDays] : [...ALL_WEEKDAYS],
    targetCount: String(d.targetCount ?? 1),
  };
}

/** `저장 후 계속 추가` — 종류·분류·날짜·프로젝트는 유지하고 적은 내용만 비웁니다. */
export function continueQuickCreate(state: QuickCreatePrefill): QuickCreatePrefill {
  return {
    ...state,
    title: "",
    memo: "",
    bodyNote: "",
    status: "미완료",
    doneAt: "",
    urgent: false,
    important: false,
  };
}
