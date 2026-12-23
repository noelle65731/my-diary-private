import { addDaysISO, diffDays, todayISO } from "./date";

export interface TemplateTaskItem {
  id: string;
  title: string;
  offsetDays: number;
  urgent?: boolean;
  important?: boolean;
}

export type TemplateAnchor = "start" | "end";

export interface ProjectTemplate {
  id: string;
  name: string;
  category: string;
  icon?: string;
  anchor: TemplateAnchor;
  tasks: TemplateTaskItem[];
  builtin?: boolean;
  createdAt: string;
}

export const TEMPLATES_STORAGE_KEY = "my-diary:project-templates:v1";

export const BUILTIN_TEMPLATES: ProjectTemplate[] = [
  {
    id: "builtin-blog-post",
    name: "블로그 글 한 편",
    category: "개인",
    icon: "📝",
    anchor: "start",
    builtin: true,
    createdAt: "2026-01-01",
    tasks: [
      { id: "bp-1", title: "주제·키워드 정하기", offsetDays: 0 },
      { id: "bp-2", title: "사진 정리 및 보정", offsetDays: 1 },
      { id: "bp-3", title: "본문 초안 작성", offsetDays: 2, important: true },
      { id: "bp-4", title: "맞춤법·SEO 점검", offsetDays: 3 },
      { id: "bp-5", title: "최종 발행", offsetDays: 3, urgent: true, important: true },
    ],
  },
  {
    id: "builtin-experience",
    name: "체험단 포스팅",
    category: "체험단",
    icon: "🍽️",
    anchor: "end",
    builtin: true,
    createdAt: "2026-01-01",
    tasks: [
      { id: "ex-1", title: "방문 예약 확인", offsetDays: 0 },
      { id: "ex-2", title: "방문 및 사진·영상 촬영", offsetDays: 3, important: true },
      { id: "ex-3", title: "사진 보정·원고 초안", offsetDays: 5 },
      { id: "ex-4", title: "가이드라인 체크", offsetDays: 6 },
      { id: "ex-5", title: "포스팅 발행 및 링크 제출", offsetDays: 7, urgent: true, important: true },
    ],
  },
  {
    id: "builtin-project-4w",
    name: "프로젝트 준비 체크리스트",
    category: "업무",
    icon: "🚀",
    anchor: "start",
    builtin: true,
    createdAt: "2026-01-01",
    tasks: [
      { id: "pj-1", title: "목표·범위 정리", offsetDays: 0, important: true },
      { id: "pj-2", title: "자료 조사·초안", offsetDays: 3 },
      { id: "pj-3", title: "중간 점검·피드백 반영", offsetDays: 7 },
      { id: "pj-4", title: "최종 수정 및 검수", offsetDays: 12, important: true },
      { id: "pj-5", title: "마감·공유", offsetDays: 14, urgent: true, important: true },
    ],
  },
];

export function computeTemplateTaskDate(
  offsetDays: number,
  maxOffset: number,
  anchor: TemplateAnchor,
  anchorDate: string,
): string {
  const safeOffset = Number.isFinite(offsetDays) ? Math.max(0, Math.round(offsetDays)) : 0;
  const safeMax = Number.isFinite(maxOffset) ? Math.max(0, Math.round(maxOffset)) : 0;
  if (anchor === "end") {
    return addDaysISO(anchorDate, safeOffset - safeMax);
  }
  return addDaysISO(anchorDate, safeOffset);
}

export function resolveTemplateTasks(
  tasks: TemplateTaskItem[],
  anchor: TemplateAnchor,
  anchorDate: string,
): Array<TemplateTaskItem & { date: string }> {
  const maxOffset = tasks.reduce((max, item) => Math.max(max, Math.max(0, Math.round(item.offsetDays))), 0);
  return [...tasks]
    .sort((a, b) => a.offsetDays - b.offsetDays)
    .map((item) => ({
      ...item,
      date: computeTemplateTaskDate(item.offsetDays, maxOffset, anchor, anchorDate),
    }));
}

export function buildTemplateFromProject(params: {
  name: string;
  category: string;
  icon?: string;
  tasks: Array<{
    title: string;
    date?: string | null;
    due?: string | null;
    urgent?: boolean;
    important?: boolean;
  }>;
  anchor?: TemplateAnchor;
}): ProjectTemplate {
  const dated = params.tasks
    .map((t) => ({
      ...t,
      anchorDate: (t.date || t.due || "").slice(0, 10),
    }))
    .filter((t) => t.title.trim().length > 0);

  const validDates = dated.map((t) => t.anchorDate).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
  const baseDate = validDates[0] ?? "";

  const templateTasks: TemplateTaskItem[] = dated.map((t, idx) => {
    let offsetDays = 0;
    if (baseDate && /^\d{4}-\d{2}-\d{2}$/.test(t.anchorDate)) {
      offsetDays = Math.max(0, diffDays(t.anchorDate, baseDate));
    } else {
      offsetDays = idx;
    }
    return {
      id: `tpl-${Date.now()}-${idx}`,
      title: t.title.trim(),
      offsetDays,
      ...(t.urgent ? { urgent: true } : {}),
      ...(t.important ? { important: true } : {}),
    };
  });

  return {
    id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    name: params.name.trim() || "새 템플릿",
    category: params.category || "개인",
    icon: params.icon,
    anchor: params.anchor ?? "start",
    tasks: templateTasks.sort((a, b) => a.offsetDays - b.offsetDays),
    /* A104(B10): 로컬(한국) 날짜 — 예전에는 UTC 날짜라 새벽에 어제가 찍혔습니다. */
    createdAt: todayISO(),
  };
}

export function loadCustomTemplates(): ProjectTemplate[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(TEMPLATES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is ProjectTemplate =>
        Boolean(item && typeof item === "object" && typeof item.id === "string" && typeof item.name === "string" && Array.isArray(item.tasks)),
    );
  } catch {
    return [];
  }
}

export function saveCustomTemplates(list: ProjectTemplate[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(TEMPLATES_STORAGE_KEY, JSON.stringify(list));
  } catch {
    /* ignore */
  }
}
