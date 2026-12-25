import { editableMemo, plainOfSpans, spansFromMarkdown } from "./richtext";
import { hasDdayFlag, hasDdayOffFlag, stripDdayFlag, withDdayFlag } from "./dday";
import type { ProjectTask, TaskDraft } from "./types";

/**
 * A124: `memoRich`(서식·링크)를 마크다운으로 되살리되, 숨김 `dday:1`/`dday:0` 표시는
 * 원본에 있던 그대로만 다시 붙입니다 — 링크가 사라지거나 표시가 새로 생기지 않게.
 */
function copyMemoMarkdown(task: ProjectTask): string {
  const rich = stripDdayFlag(editableMemo(task));
  if (hasDdayFlag(task.memo)) return withDdayFlag(rich, true);
  if (hasDdayOffFlag(task.memo)) return withDdayFlag(rich, false);
  return rich;
}

/**
 * 할 일 `바로 복사`용 생성 payload.
 * 원본 날짜·시간·마감일·분류·프로젝트·메모·긴급/중요/NOW숨김은 그대로 유지하고,
 * 상태는 새 할 일로 시작할 수 있게 `미완료`(기록 해제)로 초기화합니다.
 */
export function duplicatePayloadFromTask(task: ProjectTask): Record<string, unknown> {
  const markdown = copyMemoMarkdown(task);
  const spans = spansFromMarkdown(markdown);
  return {
    title: task.title.trim() || "제목 없음",
    kind: task.kind,
    category: task.category,
    status: "미완료",
    date: task.date ?? null,
    startTime: task.date && task.startTime ? task.startTime : null,
    endTime: task.date && task.startTime && task.endTime ? task.endTime : null,
    due: task.due ?? null,
    doneAt: null,
    urgent: task.urgent,
    important: task.important,
    hidden: task.hidden,
    history: false,
    memo: plainOfSpans(spans),
    memoRich: spans,
    waitFor: "",
    waitNote: "",
    cancelReason: "",
    cancelAt: null,
    projectIds: task.kind === "프로젝트" ? [] : [...task.projectIds],
    icon: task.kind === "프로젝트" ? task.icon ?? null : null,
  };
}

/**
 * 할 일 `수정해서 복사`용 초안 — 기존 내용과 원본 날짜를 그대로 채워
 * '새 할 일' 창에서 바로 프로젝트·분류·내용만 바꿔 저장할 수 있게 합니다.
 * A124: 링크 서식은 마크다운으로, D-day 표시는 값(`dday`)으로 넘깁니다.
 */
export function copyDraftFromTask(task: ProjectTask): TaskDraft {
  return {
    kind: task.kind,
    title: task.title,
    category: task.category,
    status: "미완료",
    date: task.date ?? "",
    startTime: task.startTime ?? null,
    endTime: task.endTime ?? null,
    due: task.due ?? "",
    projectIds: task.kind === "프로젝트" ? [] : [...task.projectIds],
    urgent: task.urgent,
    important: task.important,
    hidden: task.hidden,
    memo: stripDdayFlag(editableMemo(task)),
    dday: hasDdayFlag(task.memo) || (!!task.due && !hasDdayOffFlag(task.memo)),
    isCopy: true,
  };
}
