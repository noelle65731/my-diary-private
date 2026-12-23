/**
 * A105: 만다라트 9×9 노트 템플릿.
 *
 * 노션 일기 · 노트 DB에는 새 열을 만들지 않습니다. 노트 본문(`기록 데이터`, body 마크다운) 안에
 * 표식 한 줄과 `mandalart` 코드 블록(JSON)으로 직렬화해 그대로 저장하고, 다시 읽을 때
 * 되살립니다. 사람이 마크다운으로 열어 봐도 어떤 노트인지 알 수 있게 제목을 함께 둡니다.
 */

export interface MandalartSubgoal {
  /** 세부 목표 (8개) */
  title: string;
  /** 실천 항목 (8개) */
  actions: string[];
  /** 도장·체크 (8개) */
  checks: boolean[];
}

export interface Mandalart {
  /** 중앙 목표 */
  goal: string;
  /** 세부 목표 8개 */
  subgoals: MandalartSubgoal[];
}

export const MANDALART_MARKER = "<!-- mandalart:v1 -->";
const FENCE = /```mandalart\s*\r?\n([\s\S]*?)```/;

export const SUBGOAL_COUNT = 8;
export const ACTION_COUNT = 8;

export function createEmptyMandalart(goal = ""): Mandalart {
  return {
    goal,
    subgoals: Array.from({ length: SUBGOAL_COUNT }, () => ({
      title: "",
      actions: Array.from({ length: ACTION_COUNT }, () => ""),
      checks: Array.from({ length: ACTION_COUNT }, () => false),
    })),
  };
}

/** 표식이나 `mandalart` 코드 블록이 있으면 만다라트 노트로 봅니다. */
export function isMandalartBody(body: string | null | undefined): boolean {
  const text = body ?? "";
  return text.includes(MANDALART_MARKER) || FENCE.test(text);
}

function normalize(raw: unknown): Mandalart | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as { goal?: unknown; subgoals?: unknown };
  const out = createEmptyMandalart(typeof value.goal === "string" ? value.goal : "");
  if (!Array.isArray(value.subgoals)) return out;
  for (let s = 0; s < SUBGOAL_COUNT; s++) {
    const sub = value.subgoals[s] as { title?: unknown; actions?: unknown; checks?: unknown } | undefined;
    if (!sub || typeof sub !== "object") continue;
    out.subgoals[s]!.title = typeof sub.title === "string" ? sub.title : "";
    const actions = Array.isArray(sub.actions) ? sub.actions : [];
    const checks = Array.isArray(sub.checks) ? sub.checks : [];
    for (let a = 0; a < ACTION_COUNT; a++) {
      out.subgoals[s]!.actions[a] = typeof actions[a] === "string" ? (actions[a] as string) : "";
      out.subgoals[s]!.checks[a] = checks[a] === true;
    }
  }
  return out;
}

export function parseMandalart(body: string | null | undefined): Mandalart | null {
  const text = body ?? "";
  if (!isMandalartBody(text)) return null;
  const match = FENCE.exec(text);
  if (match) {
    try {
      const parsed = normalize(JSON.parse(match[1] ?? ""));
      if (parsed) return parsed;
    } catch {
      /* 깨진 블록이면 빈 만다라트로 — 저장소를 덮지 않도록 부르는 쪽에서 판단합니다. */
    }
  }
  return createEmptyMandalart();
}

export function serializeMandalart(mandalart: Mandalart, title = "만다라트"): string {
  const clean: Mandalart = {
    goal: mandalart.goal,
    subgoals: mandalart.subgoals.slice(0, SUBGOAL_COUNT).map((sub) => ({
      title: sub.title,
      actions: sub.actions.slice(0, ACTION_COUNT),
      checks: sub.checks.slice(0, ACTION_COUNT),
    })),
  };
  const body = JSON.stringify(clean);
  return `${MANDALART_MARKER}\n# ${title || "만다라트"}\n\n\`\`\`mandalart\n${body}\n\`\`\`\n`;
}

/** 실천 항목 중 도장(체크)을 찍은 개수 — 전체 64개. */
export function mandalartProgress(mandalart: Mandalart): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const sub of mandalart.subgoals) {
    for (const checked of sub.checks) {
      total += 1;
      if (checked) done += 1;
    }
  }
  return { done, total };
}

/** 9×9 칸 좌표(행, 열)를 → 중앙 블록의 8 세부 목표 순서(0..7)로. 중앙(1,1)은 -1. */
const IN_BLOCK_ORDER: [number, number][] = [
  [0, 0],
  [0, 1],
  [0, 2],
  [1, 0],
  [1, 2],
  [2, 0],
  [2, 1],
  [2, 2],
];

export function subgoalIndexAt(blockRow: number, blockCol: number): number {
  try {
    return IN_BLOCK_ORDER.findIndex(([r, c]) => r === blockRow && c === blockCol);
  } catch {
    return -1;
  }
}

export function cellIndexAt(inRow: number, inCol: number): number {
  return IN_BLOCK_ORDER.findIndex(([r, c]) => r === inRow && c === inCol);
}

export function defaultMandalartBody(goal = ""): string {
  return serializeMandalart(createEmptyMandalart(goal), "만다라트");
}
