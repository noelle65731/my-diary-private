/**
 * A124: 우선순위 배지 팝오버의 순수 규칙.
 *
 * 노션 스키마의 `긴급`(urgent) · `중요`(important) 두 불리언과 1:1로만 매칭합니다.
 * (없는 `기타` 상태를 새로 만들지 않고, 둘 다 꺼진 상태는 `우선순위 미정`으로 부릅니다.)
 */

export type PriorityChoiceKey = "do" | "urgent" | "plan" | "none";

export interface PriorityChoice {
  key: PriorityChoiceKey;
  label: string;
  urgent: boolean;
  important: boolean;
  /** 팝오버 선택지의 점 색 */
  dot: string;
}

export const PRIORITY_PICKER_CHOICES: PriorityChoice[] = [
  { key: "do", label: "긴급·중요", urgent: true, important: true, dot: "bg-red-500" },
  { key: "urgent", label: "긴급", urgent: true, important: false, dot: "bg-amber-500" },
  { key: "plan", label: "중요", urgent: false, important: true, dot: "bg-blue-500" },
  { key: "none", label: "우선순위 미정", urgent: false, important: false, dot: "bg-ink-300" },
];

/** 현재 할 일의 `urgent`/`important` 를 팝오버 선택지 하나로 매핑합니다. */
export function priorityChoiceOf(task: { urgent?: boolean | null; important?: boolean | null }): PriorityChoice {
  const urgent = task.urgent === true;
  const important = task.important === true;
  if (urgent && important) return PRIORITY_PICKER_CHOICES[0]!;
  if (urgent) return PRIORITY_PICKER_CHOICES[1]!;
  if (important) return PRIORITY_PICKER_CHOICES[2]!;
  return PRIORITY_PICKER_CHOICES[3]!;
}

/** 선택지를 업데이트 패치(`{ urgent, important }`)로 바꿉니다. */
export function priorityPatchOf(choice: Pick<PriorityChoice, "urgent" | "important">): { urgent: boolean; important: boolean } {
  return { urgent: choice.urgent === true, important: choice.important === true };
}

/** 고른 값이 이미 현재 값과 같은지 — 같으면 서버를 부르지 않고 닫기만 합니다. */
export function isSamePriority(
  task: { urgent?: boolean | null; important?: boolean | null },
  choice: Pick<PriorityChoice, "urgent" | "important">,
): boolean {
  return (task.urgent === true) === (choice.urgent === true) && (task.important === true) === (choice.important === true);
}

/**
 * 팝오버 위치 — 버튼 아래에 띄우되 화면 오른쪽·아래로 넘치면 안쪽으로 밀고,
 * 아래 공간이 모자라면 버튼 위로 뒤집습니다. 좌표는 `position: fixed` 기준(px)입니다.
 */
export function clampPopoverPosition({
  trigger,
  menu,
  viewport,
  margin = 8,
  gap = 6,
}: {
  trigger: { left: number; right: number; top: number; bottom: number };
  menu: { width: number; height: number };
  viewport: { width: number; height: number };
  margin?: number;
  gap?: number;
}): { left: number; top: number; placement: "below" | "above" } {
  const maxLeft = Math.max(margin, viewport.width - menu.width - margin);
  let left = Math.min(Math.max(trigger.left, margin), maxLeft);
  if (left + menu.width > viewport.width - margin) left = Math.max(margin, viewport.width - menu.width - margin);

  const belowTop = trigger.bottom + gap;
  const aboveTop = trigger.top - gap - menu.height;
  const fitsBelow = belowTop + menu.height <= viewport.height - margin;
  const fitsAbove = aboveTop >= margin;
  let top = belowTop;
  let placement: "below" | "above" = "below";
  if (!fitsBelow && fitsAbove) {
    top = aboveTop;
    placement = "above";
  } else if (!fitsBelow && !fitsAbove) {
    top = Math.max(margin, Math.min(belowTop, viewport.height - menu.height - margin));
    placement = "below";
  }
  return { left, top, placement };
}
