import type { ArchiveKind, CalendarCategory, TaskCategory, TaskStatus } from "@/lib/types";

/**
 * A54: 분류·상태 색은 `globals.css` 의 `--cat-*` 변수를 그대로 씁니다.
 * 캘린더 분류 네 색(업무·개인·공부·외부일정)은 테마마다 정해진 원색이고,
 * 배지·막대는 그 원색 100%, 넓은 바탕만 옅은 틴트(`soft`)입니다.
 */
export interface Tone {
  /** 옅은 바탕(종이·틴트) 위에서 읽히는 진한 글자색 */
  text: string;
  /** 원색 100% 배경 — 배지·막대 */
  bg: string;
  border: string;
  dot: string;
  /** 아주 옅은 틴트 배경 — 넓은 영역 */
  soft: string;
  /** stronger accent used for checkboxes / heatmap tiles */
  solid: string;
  /** 원색 배경 위에 얹는 글자색 (흰색 또는 먹색) */
  solidText: string;
}

export const CATEGORY_TONES: Record<CalendarCategory, Tone> = {
  업무: {
    text: "text-[color:var(--cat-work-text)]",
    bg: "bg-[var(--cat-work)]",
    border: "border-[var(--cat-work)]",
    dot: "bg-[var(--cat-work)]",
    soft: "bg-[var(--cat-work-soft)]",
    solid: "bg-[var(--cat-work)]",
    solidText: "text-[color:var(--cat-work-on)]",
  },
  개인: {
    text: "text-[color:var(--cat-personal-text)]",
    bg: "bg-[var(--cat-personal)]",
    border: "border-[var(--cat-personal)]",
    dot: "bg-[var(--cat-personal)]",
    soft: "bg-[var(--cat-personal-soft)]",
    solid: "bg-[var(--cat-personal)]",
    solidText: "text-[color:var(--cat-personal-on)]",
  },
  공부: {
    text: "text-[color:var(--cat-study-text)]",
    bg: "bg-[var(--cat-study)]",
    border: "border-[var(--cat-study)]",
    dot: "bg-[var(--cat-study)]",
    soft: "bg-[var(--cat-study-soft)]",
    solid: "bg-[var(--cat-study)]",
    solidText: "text-[color:var(--cat-study-on)]",
  },
  외부일정: {
    text: "text-[color:var(--cat-external-text)]",
    bg: "bg-[var(--cat-external)]",
    border: "border-[var(--cat-external)]",
    dot: "bg-[var(--cat-external)]",
    soft: "bg-[var(--cat-external-soft)]",
    solid: "bg-[var(--cat-external)]",
    solidText: "text-[color:var(--cat-external-on)]",
  },
  /* A54: 예전 분류는 화면에서 업무/개인으로 읽히지만, 색만은 남겨 둡니다. */
  성과: {
    text: "text-[color:var(--cat-external-text)]",
    bg: "bg-[var(--cat-external)]",
    border: "border-[var(--cat-external)]",
    dot: "bg-[var(--cat-external)]",
    soft: "bg-[var(--cat-external-soft)]",
    solid: "bg-[var(--cat-external)]",
    solidText: "text-[color:var(--cat-external-on)]",
  },
  휴먼네트워크: {
    text: "text-[color:var(--cat-personal-text)]",
    bg: "bg-[var(--cat-personal)]",
    border: "border-[var(--cat-personal)]",
    dot: "bg-[var(--cat-personal)]",
    soft: "bg-[var(--cat-personal-soft)]",
    solid: "bg-[var(--cat-personal)]",
    solidText: "text-[color:var(--cat-personal-on)]",
  },
};

/** A16: user-made 분류 colors fall back to 개인 — the table only names the built-in ones. */
export const TASK_TONES = {
  업무: CATEGORY_TONES["업무"],
  개인: CATEGORY_TONES["개인"],
  공부: CATEGORY_TONES["공부"],
} satisfies Record<string, Tone>;

export const STATUS_TONES: Record<TaskStatus, Tone> = {
  미완료: {
    text: "text-ink-600",
    bg: "bg-paper-200",
    border: "border-paper-300",
    dot: "bg-ink-400",
    soft: "bg-paper-200/60",
    solid: "bg-ink-500",
    solidText: "text-white",
  },
  "진행 중": {
    text: "text-sky-700",
    bg: "bg-sky-50",
    border: "border-sky-300",
    dot: "bg-sky-500",
    soft: "bg-sky-50/70",
    solid: "bg-sky-500",
    solidText: "text-white",
  },
  "대기 중": {
    text: "text-amber-700",
    bg: "bg-amber-100",
    border: "border-amber-200",
    dot: "bg-amber-400",
    soft: "bg-amber-50",
    solid: "bg-amber-400",
    solidText: "text-white",
  },
  완료: {
    text: "text-sage-500",
    bg: "bg-sage-100",
    border: "border-sage-200",
    dot: "bg-sage-400",
    soft: "bg-sage-50",
    solid: "bg-sage-400",
    solidText: "text-white",
  },
  취소: {
    text: "text-rose-500",
    bg: "bg-rose-50",
    border: "border-rose-200",
    dot: "bg-rose-300",
    soft: "bg-rose-50",
    solid: "bg-rose-300",
    solidText: "text-ink-900",
  },
};

export const ARCHIVE_TONES: Record<ArchiveKind, Tone> = {
  메모: {
    text: "text-ink-600",
    bg: "bg-paper-200",
    border: "border-paper-300",
    dot: "bg-ink-500",
    soft: "bg-paper-200/60",
    solid: "bg-ink-500",
    solidText: "text-white",
  },
  책: {
    text: "text-amber-700",
    bg: "bg-amber-100",
    border: "border-amber-200",
    dot: "bg-amber-400",
    soft: "bg-amber-50",
    solid: "bg-amber-400",
    solidText: "text-white",
  },
  영화: {
    text: "text-accent-600",
    bg: "bg-accent-100",
    border: "border-accent-200",
    dot: "bg-accent-400",
    soft: "bg-accent-50",
    solid: "bg-accent-400",
    solidText: "text-white",
  },
  레퍼런스: {
    text: "text-sky-600",
    bg: "bg-sky-100",
    border: "border-sky-200",
    dot: "bg-sky-500",
    soft: "bg-sky-50",
    solid: "bg-sky-500",
    solidText: "text-white",
  },
  읽을거리: {
    text: "text-sage-500",
    bg: "bg-sage-100",
    border: "border-sage-200",
    dot: "bg-sage-400",
    soft: "bg-sage-50",
    solid: "bg-sage-400",
    solidText: "text-white",
  },
};

export type PriorityKey = "긴급·중요" | "중요" | "긴급" | "기타";

/**
 * A54: 우선순위 사분면 — 컨펌 시안대로 은은한 16% 틴트 바탕 + 100% 원색 테두리,
 * 칸 제목은 먹색입니다. 작은 배지는 원색 바탕 + 대비 글자색.
 */
export const PRIORITY_TONES: Record<PriorityKey, { badge: string; label: string; accent: string; panel: string }> = {
  "긴급·중요": {
    badge: "bg-[var(--prio-do)] text-[color:var(--prio-do-on)]",
    label: "긴급·중요",
    accent: "text-[color:var(--prio-do-text)]",
    panel: "bg-[var(--prio-do-tint)] border-[var(--prio-do)]",
  },
  중요: {
    badge: "bg-[var(--prio-plan)] text-[color:var(--prio-plan-on)]",
    label: "중요",
    accent: "text-[color:var(--prio-plan-text)]",
    panel: "bg-[var(--prio-plan-tint)] border-[var(--prio-plan)]",
  },
  긴급: {
    badge: "bg-[var(--prio-urgent)] text-[color:var(--prio-urgent-on)]",
    label: "긴급",
    accent: "text-[color:var(--prio-urgent-text)]",
    panel: "bg-[var(--prio-urgent-tint)] border-[var(--prio-urgent)]",
  },
  기타: {
    badge: "bg-[var(--prio-other)] text-[color:var(--prio-other-on)]",
    label: "기타",
    accent: "text-[color:var(--prio-other-text)]",
    panel: "bg-[var(--prio-other-tint)] border-[var(--prio-other)]",
  },
};

export function priorityOf(task: { urgent: boolean; important: boolean }): PriorityKey {
  if (task.urgent && task.important) return "긴급·중요";
  if (task.important) return "중요";
  if (task.urgent) return "긴급";
  return "기타";
}

export function categoryTone(category: CalendarCategory): Tone {
  return CATEGORY_TONES[category] ?? CATEGORY_TONES["개인"];
}

export function taskTone(category: string): Tone {
  return TASK_TONES[category as keyof typeof TASK_TONES] ?? TASK_TONES["개인"];
}

export function statusTone(status: TaskStatus): Tone {
  return STATUS_TONES[status] ?? STATUS_TONES["미완료"];
}

export function archiveTone(kind: ArchiveKind): Tone {
  return ARCHIVE_TONES[kind] ?? ARCHIVE_TONES["메모"];
}

/** A54: 루틴 줄의 도는 색도 테마의 아홉 색 안에서 고릅니다. */
export const ROUTINE_TONES: { solid: string; ring: string; soft: string; text: string; dot: string; solidText: string }[] = [
  {
    solid: "bg-[var(--pal-1)] border-[var(--pal-1)]",
    ring: "border-[var(--pal-1)]",
    soft: "bg-[var(--pal-1-soft)]",
    text: "text-[color:var(--pal-1-text)]",
    dot: "bg-[var(--pal-1)]",
    solidText: "text-[color:var(--pal-1-on)]",
  },
  {
    solid: "bg-[var(--pal-2)] border-[var(--pal-2)]",
    ring: "border-[var(--pal-2)]",
    soft: "bg-[var(--pal-2-soft)]",
    text: "text-[color:var(--pal-2-text)]",
    dot: "bg-[var(--pal-2)]",
    solidText: "text-[color:var(--pal-2-on)]",
  },
  {
    solid: "bg-[var(--pal-4)] border-[var(--pal-4)]",
    ring: "border-[var(--pal-4)]",
    soft: "bg-[var(--pal-4-soft)]",
    text: "text-[color:var(--pal-4-text)]",
    dot: "bg-[var(--pal-4)]",
    solidText: "text-[color:var(--pal-4-on)]",
  },
  {
    solid: "bg-[var(--pal-7)] border-[var(--pal-7)]",
    ring: "border-[var(--pal-7)]",
    soft: "bg-[var(--pal-7-soft)]",
    text: "text-[color:var(--pal-7-text)]",
    dot: "bg-[var(--pal-7)]",
    solidText: "text-[color:var(--pal-7-on)]",
  },
  {
    solid: "bg-[var(--pal-9)] border-[var(--pal-9)]",
    ring: "border-[var(--pal-9)]",
    soft: "bg-[var(--pal-9-soft)]",
    text: "text-[color:var(--pal-9-text)]",
    dot: "bg-[var(--pal-9)]",
    solidText: "text-[color:var(--pal-9-on)]",
  },
];

export function routineTone(index: number) {
  return ROUTINE_TONES[index % ROUTINE_TONES.length]!;
}

/** Project colours used inline next to a task title (like the reference). */
export const PROJECT_ICONS = ["🍊", "🎨", "📮", "📚", "🏠", "🧩", "🗂️", "🌱"];

export function projectEmoji(seed: string, category: TaskCategory): string {
  // stable per-project glyph so cards keep their identity between renders
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) % 9973;
  const fallback = category === "업무" ? 1 : category === "공부" ? 3 : 0;
  return PROJECT_ICONS[(hash + fallback) % PROJECT_ICONS.length]!;
}
