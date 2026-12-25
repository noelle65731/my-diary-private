/**
 * A119: 프로젝트 선택 목록의 단일 진실 — 기록(history)으로 보낸 프로젝트는 새로 고르는
 * 목록에서 뺍니다. 다만 이미 그 프로젝트에 연결된 항목은 지금 이름이 보여야 하므로
 * `keepIds`로 넘긴 id는 남깁니다.
 */
export interface SelectableProjectLike {
  id: string;
  kind?: string;
  trash?: boolean;
  history?: boolean;
}

export function filterSelectableProjects<T extends SelectableProjectLike>(
  projects: T[],
  keepIds: Array<string | null | undefined> = [],
): T[] {
  const keep = new Set(keepIds.filter((id): id is string => Boolean(id)));
  return projects.filter(
    (project) => project.kind === "프로젝트" && !project.trash && (!project.history || keep.has(project.id)),
  );
}
