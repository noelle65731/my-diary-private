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
  /* A104(RowDay P1-6): 템플릿 갤러리를 내장 템플릿으로 대체 — 여행·이사·이직·시험·습관·다이어트 7종을 더했습니다. */
  {
    id: "builtin-travel",
    name: "여행 준비 (출발일 기준)",
    category: "개인",
    icon: "✈️",
    anchor: "end",
    builtin: true,
    createdAt: "2026-12-23",
    tasks: [
      { id: "tr-1", title: "항공권 검색·예약", offsetDays: 0, important: true },
      { id: "tr-2", title: "숙소 예약", offsetDays: 3, important: true },
      { id: "tr-3", title: "여행자 보험 가입", offsetDays: 6 },
      { id: "tr-4", title: "유심·로밍 준비", offsetDays: 9 },
      { id: "tr-5", title: "일정표·지도 만들기", offsetDays: 12 },
      { id: "tr-6", title: "환전·카드 확인", offsetDays: 22 },
      { id: "tr-7", title: "짐 챙김 목록 작성", offsetDays: 27 },
      { id: "tr-8", title: "출국 전 최종 확인 (여권·발권)", offsetDays: 30, urgent: true, important: true },
    ],
  },
  {
    id: "builtin-move",
    name: "이사 준비 4주",
    category: "개인",
    icon: "📦",
    anchor: "end",
    builtin: true,
    createdAt: "2026-12-23",
    tasks: [
      { id: "mv-1", title: "이사 날짜·예산 정하기", offsetDays: 0, important: true },
      { id: "mv-2", title: "버릴 물건 정리·폐기", offsetDays: 5 },
      { id: "mv-3", title: "이사 업체 견적·예약", offsetDays: 8, important: true },
      { id: "mv-4", title: "주소 변경 목록 작성 (전입신고·우편·카드)", offsetDays: 14 },
      { id: "mv-5", title: "가구·가전 배치 계획", offsetDays: 18 },
      { id: "mv-6", title: "이사 전날 포장·필수품 박스", offsetDays: 30 },
      { id: "mv-7", title: "이사 당일 입주 점검", offsetDays: 32, urgent: true, important: true },
      { id: "mv-8", title: "전입신고·주소 변경 신청", offsetDays: 32 },
    ],
  },
  {
    id: "builtin-job-change",
    name: "이직 준비",
    category: "개인",
    icon: "💼",
    anchor: "start",
    builtin: true,
    createdAt: "2026-12-23",
    tasks: [
      { id: "jc-1", title: "지원 기준·목표 기업 정하기", offsetDays: 0, important: true },
      { id: "jc-2", title: "이력서·경력기술서 업데이트", offsetDays: 5, important: true },
      { id: "jc-3", title: "포트폴리오 정리", offsetDays: 10 },
      { id: "jc-4", title: "지원 기업 리스트업", offsetDays: 12 },
      { id: "jc-5", title: "지원·서류 제출", offsetDays: 20 },
      { id: "jc-6", title: "면접 예상 질문·경험 정리", offsetDays: 25 },
      { id: "jc-7", title: "처우·협상 기준 정리", offsetDays: 35, urgent: true, important: true },
    ],
  },
  {
    id: "builtin-exam-d30",
    name: "자격증·시험 D-30",
    category: "공부",
    icon: "📚",
    anchor: "end",
    builtin: true,
    createdAt: "2026-12-23",
    tasks: [
      { id: "exm-1", title: "시험 일정·출제 범위 확인", offsetDays: 0, important: true },
      { id: "exm-2", title: "교재·강의 준비", offsetDays: 2 },
      { id: "exm-3", title: "1회독 끝내기", offsetDays: 12 },
      { id: "exm-4", title: "2회독·오답 정리", offsetDays: 22, important: true },
      { id: "exm-5", title: "기출 문제 풀기", offsetDays: 27 },
      { id: "exm-6", title: "최종 암기·준비물 확인", offsetDays: 30, urgent: true, important: true },
    ],
  },
  {
    id: "builtin-habit-30",
    name: "한 달 습관 만들기",
    category: "개인",
    icon: "🌱",
    anchor: "start",
    builtin: true,
    createdAt: "2026-12-23",
    tasks: [
      { id: "hb1-1", title: "습관·목표 정하기", offsetDays: 0, important: true },
      { id: "hb1-2", title: "하는 시간·장소 정하기", offsetDays: 1 },
      { id: "hb1-3", title: "첫 1주 점검", offsetDays: 7 },
      { id: "hb1-4", title: "2주 점검", offsetDays: 14 },
      { id: "hb1-5", title: "3주 점검", offsetDays: 21 },
      { id: "hb1-6", title: "한 달 결산·되돌아보기", offsetDays: 30, important: true },
    ],
  },
  {
    id: "builtin-habit-100",
    name: "100일 습관 만들기",
    category: "개인",
    icon: "🌳",
    anchor: "start",
    builtin: true,
    createdAt: "2026-12-23",
    tasks: [
      { id: "hb2-1", title: "습관 정의·기록 방법 정하기", offsetDays: 0, important: true },
      { id: "hb2-2", title: "첫 1주 점검", offsetDays: 7 },
      { id: "hb2-3", title: "30일 점검", offsetDays: 30 },
      { id: "hb2-4", title: "60일 점검", offsetDays: 60 },
      { id: "hb2-5", title: "100일 결산", offsetDays: 100, urgent: true, important: true },
    ],
  },
  {
    id: "builtin-diet-8w",
    name: "건강한 다이어트 8주",
    category: "개인",
    icon: "🥗",
    anchor: "start",
    builtin: true,
    createdAt: "2026-12-23",
    tasks: [
      { id: "dt-1", title: "목표 체중·현재 몸무게 기록", offsetDays: 0, important: true },
      { id: "dt-2", title: "식단 사진 1주 기록", offsetDays: 7 },
      { id: "dt-3", title: "운동 주 3회 시작", offsetDays: 14 },
      { id: "dt-4", title: "4주차 점검", offsetDays: 28, important: true },
      { id: "dt-5", title: "식단·운동 조정", offsetDays: 42 },
      { id: "dt-6", title: "8주 결산", offsetDays: 56, urgent: true, important: true },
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
