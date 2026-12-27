/**
 * A135(S-01 · C-01 · C-02 · C-07): 노션 시스템 페이지 찾기 공용 resolver.
 *
 * `[설정목록]`·`[알림목록]`·`[푸시구독]`·`[회고] weekly:…` 처럼 앱이 직접 만들고 관리하는 숨김 페이지는
 * 같은 제목의 페이지가 두 개 이상 생길 수 있습니다(예: 2026-12-26 `[설정목록]` 2개 중 하나는 JSON 깨짐).
 * 예전에는 `.find()` 로 배열 순서의 첫 항목을 집어 읽기/쓰기 대상이 실행마다 갈렸습니다.
 *
 * 여기서는 한 곳에서
 *  1) 제목이 정확히 같은(휴지통·보관 아님) 후보만 고르고
 *  2) 마지막 수정 시각(`updatedAt` / `lastEditedTime`) 내림차순으로 **명시적 정렬**하며
 *  3) `isValid` 가 있으면 유효한 후보(유효 JSON)를 먼저 고르고
 *  4) 중복(2개 이상)이면 경고 로그를 남깁니다.
 *
 * 순수 함수라 브라우저(클라이언트 상태)·서버(노션 API) 어디서나 쓸 수 있습니다.
 */

export const SETTINGS_PAGE_TITLE = "[설정목록]";
export const REMINDERS_PAGE_TITLE = "[알림목록]";
export const PUSH_SUBS_PAGE_TITLE = "[푸시구독]";
export const REVIEW_TITLE_PREFIX = "[회고] ";

export interface SystemPageLike {
  id: string;
  title?: string | null;
  trash?: boolean;
  archived?: boolean;
  /** 클라이언트 상태(CalendarEvent)의 마지막 수정 시각. */
  updatedAt?: string | null;
  /** 노션 API 응답(NotionPage.last_edited_time)을 옮겨 담을 때. */
  lastEditedTime?: string | null;
}

export type SystemPageLog = (message: string) => void;

/** 후보의 마지막 수정 시각(ms). 없거나 잘못된 값이면 0 — 정렬에서 가장 뒤로 갑니다. */
export function editedAtOf(item: Pick<SystemPageLike, "updatedAt" | "lastEditedTime">): number {
  const raw = item.updatedAt || item.lastEditedTime || "";
  const at = Date.parse(raw);
  return Number.isNaN(at) ? 0 : at;
}

function isAlive(item: SystemPageLike): boolean {
  return !item.trash && !item.archived;
}

function hasTitle(item: SystemPageLike, title: string): boolean {
  return (item.title ?? "").trim() === title;
}

/**
 * 시스템 페이지 후보를 명시적 정렬(마지막 수정 내림차순, 같으면 원래 순서 유지)로 돌려줍니다.
 * 휴지통·보관된 페이지와 제목이 정확히 같지 않은 페이지는 뺍니다.
 */
export function sortSystemPages<T extends SystemPageLike>(items: readonly T[], title: string): T[] {
  const matched = items.filter((item) => isAlive(item) && hasTitle(item, title));
  return matched
    .map((item, index) => ({ item, index, edited: editedAtOf(item) }))
    .sort((a, b) => b.edited - a.edited || a.index - b.index)
    .map((entry) => entry.item);
}

function defaultLog(message: string): void {
  if (typeof console !== "undefined" && typeof console.warn === "function") console.warn(message);
}

/** 같은 제목 후보가 2개 이상이면 경고를 남깁니다. 테스트에서는 log 를 주입해 모읍니다. */
export function warnDuplicateSystemPages<T extends SystemPageLike>(
  title: string,
  candidates: readonly T[],
  log: SystemPageLog = defaultLog,
): void {
  if (candidates.length <= 1) return;
  log(
    `[system-pages] 중복 페이지 감지: "${title}" ${candidates.length}개 (선택 ${candidates[0]!.id}, 나머지 ${candidates
      .slice(1)
      .map((item) => item.id)
      .join(", ")}) — 최신 페이지를 사용하고 나머지는 휴지통 후보입니다.`,
  );
}

export interface FindSystemPageResult<T> {
  page: T | null;
  /** 선택한 페이지를 뺀 나머지 같은 제목 페이지(중복). */
  duplicates: T[];
  /** 정렬된 전체 후보(유효 JSON 순서 확인용). */
  candidates: T[];
}

/**
 * 시스템 페이지 하나를 고릅니다.
 * - `isValid` 가 있으면 그것을 통과하는 후보 중 가장 최신을 고릅니다(유효 JSON 우선).
 * - 통과하는 후보가 없으면 가장 최신 후보를 그대로 돌려줍니다.
 */
export function findSystemPage<T extends SystemPageLike>(
  items: readonly T[],
  title: string,
  options: { isValid?: (item: T) => boolean; log?: SystemPageLog; quiet?: boolean } = {},
): FindSystemPageResult<T> {
  const sorted = sortSystemPages(items, title);
  if (!options.quiet) warnDuplicateSystemPages(title, sorted, options.log ?? defaultLog);
  if (sorted.length === 0) return { page: null, duplicates: [], candidates: [] };
  const chosen = (options.isValid ? sorted.find((item) => options.isValid!(item)) : undefined) ?? sorted[0]!;
  return {
    page: chosen,
    duplicates: sorted.filter((item) => item.id !== chosen.id),
    candidates: sorted,
  };
}

export interface LatestByPrefixResult<T> {
  map: Map<string, T>;
  duplicates: Map<string, T[]>;
}

/**
 * `[회고] weekly:2026-12-21` 처럼 `제목 = 접두어 + 키` 인 페이지들을 키별로 묶어
 * **가장 최신 페이지**가 이기게 합니다(Map 에 나중에 들어온 항목이 이기던 예전 방식 대체).
 */
export function collectLatestByPrefix<T extends SystemPageLike>(
  items: readonly T[],
  prefix: string,
): LatestByPrefixResult<T> {
  const grouped = new Map<string, T[]>();
  for (const item of items) {
    if (!isAlive(item)) continue;
    const title = (item.title ?? "").trim();
    if (!title.startsWith(prefix)) continue;
    const key = title.slice(prefix.length).trim();
    if (!key) continue;
    const list = grouped.get(key) ?? [];
    list.push(item);
    grouped.set(key, list);
  }
  const map = new Map<string, T>();
  const duplicates = new Map<string, T[]>();
  for (const [key, list] of grouped) {
    const sorted = list
      .map((item, index) => ({ item, index, edited: editedAtOf(item) }))
      .sort((a, b) => b.edited - a.edited || a.index - b.index)
      .map((entry) => entry.item);
    map.set(key, sorted[0]!);
    if (sorted.length > 1) duplicates.set(key, sorted.slice(1));
  }
  return { map, duplicates };
}
