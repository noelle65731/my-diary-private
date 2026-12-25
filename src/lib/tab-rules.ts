/**
 * A122: 5개 탭 진입/재탭 규칙 (순수 함수).
 *
 *  - 다른 탭에서 들어오면(1번 탭 = 기본 화면) 그 탭의 기본 보기로 맞춥니다.
 *      캘린더   주간(week)  · 전체 · 오늘
 *      프로젝트 진행(tracks) · 전체
 *      바인더   주간(weekly) · 오늘
 *      아카이브 전체
 *      회고     오늘 · 필터 초기화
 *  - 이미 보고 있는 탭을 다시 누르면(재탭·더블탭)
 *      캘린더   주간 ↔ 월간
 *      프로젝트 진행 ↔ D-day
 *      나머지   기본 화면으로 되돌림
 */
export type DiaryTabKey = "calendar" | "projects" | "binder" | "archive" | "review";

export const TAB_DEFAULT_VIEW: Record<DiaryTabKey, string> = {
  calendar: "week",
  projects: "tracks",
  binder: "weekly",
  archive: "",
  review: "weekly",
};

export function defaultViewForTab(tab: DiaryTabKey): string {
  return TAB_DEFAULT_VIEW[tab] ?? "";
}

/** 같은 탭을 다시 눌렀을 때 옮겨 갈 보기 — 캘린더 주간↔월간, 프로젝트 진행↔D-day. */
export function nextRetapView(tab: DiaryTabKey, currentView: string | null | undefined): string {
  const current = currentView ?? "";
  if (tab === "calendar") return current === "week" ? "month" : "week";
  if (tab === "projects") return current === "tracks" ? "dday" : "tracks";
  return TAB_DEFAULT_VIEW[tab] ?? "";
}

/** 다른 탭으로 넘어갈 때 기본 보기로 되돌릴지 — 특정 항목 점프(keepView)는 그대로 둡니다. */
export function shouldResetOnTabEnter(previousTab: DiaryTabKey, nextTab: DiaryTabKey, keepView?: boolean): boolean {
  return nextTab !== previousTab && !keepView;
}
