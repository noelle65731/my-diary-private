/**
 * Shared data model for the diary.
 *
 * Every record mirrors one row of a Notion database. Property names live in
 * `notion-map.ts`; this file only describes the shape the UI works with.
 */

export type Resource = "calendar" | "projects" | "routines" | "binder" | "archive";

export type CalendarKind = "일정" | "주간 목표" | "주간 메모" | "월간 메모";
export type CalendarCategory = "업무" | "개인" | "공부" | "외부일정" | "성과" | "휴먼네트워크";

export type TaskKind = "프로젝트" | "할 일";
/** A16: 업무·개인·공부 plus any 분류 the user made (Notion select keeps the name). */
export type TaskCategory = "업무" | "개인" | "공부" | (string & {});
export type TaskStatus = "미완료" | "진행 중" | "대기 중" | "완료" | "취소";

/** 화면 표기용 상태 라벨 — 노션 내부값 `미완료`를 사용자에게 직관적인 `시작 전`으로 보여 줍니다. */
export function taskStatusLabel(status: TaskStatus | string | null | undefined): string {
  if (!status || status === "미완료" || status === "시작 전") return "시작 전";
  return status;
}

/** 체크박스 클릭 시 다음 상태 — 2번 클릭 모드: 시작 전 → 진행 중 → 완료 → 시작 전, 1번 클릭 모드: 시작 전/진행 중 → 완료 → 시작 전. */
export function nextTaskStatus(current: TaskStatus, twoClick: boolean): TaskStatus {
  if (current === "완료") return "미완료";
  if (twoClick && current !== "진행 중") return "진행 중";
  return "완료";
}

/**
 * A30: 새 할 일·프로젝트를 어느 화면에서 열든 같은 플로팅 창으로 띄우기 위한 초안 값입니다.
 * 예) 프로젝트 카드의 `+ 할 일`, 주간 보기의 칸, 하단 빠른 추가.
 */
export interface TaskDraft {
  kind?: TaskKind;
  title?: string;
  category?: TaskCategory;
  status?: TaskStatus;
  date?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  due?: string | null;
  /** A122: 마감 시간(HH:MM) — 비어 있으면 날짜만 있는 마감입니다. */
  dueTime?: string | null;
  projectId?: string;
  projectIds?: string[];
  urgent?: boolean;
  important?: boolean;
  hidden?: boolean;
  memo?: string;
  /** A124: 복사 초안의 D-day 표시 상태 — 메모 글자에 `dday:1`을 섞지 않고 전달합니다. */
  dday?: boolean;
  /** 수정해서 복사하기로 열었을 때 원본 본문 마크다운/서식 이어받기 */
  bodyMarkdown?: string;
  /** 수정해서 복사하기로 열었을 때 헤더 구분용 */
  isCopy?: boolean;
}

/** A118: 새 일정 초안 — EventEditor 가 사라지고 QuickCreateModal 로 통합되며 여기로 옮겼습니다. */
export interface EventDraft {
  title?: string;
  date?: string;
  endDate?: string;
  allDay?: boolean;
  startTime?: string | null;
  endTime?: string | null;
  kind?: CalendarKind;
  category?: CalendarCategory;
  memo?: string;
  /** A124: 복사 초안의 D-day 표시 상태 */
  dday?: boolean;
  bodyMarkdown?: string;
  favorite?: boolean;
  hidden?: boolean;
  projectIds?: string[];
  isCopy?: boolean;
}

export type RoutineKind = "루틴" | "날짜별 체크";
export type BinderKind = "일기" | "노트";
/** A104: 기본 다섯 분류 + 사용자가 새로 만든 분류(노션 아카이브 `유형` select에 이름 그대로 저장). */
export type ArchiveKind = "메모" | "책" | "영화" | "레퍼런스" | "읽을거리" | (string & {});

/** A128(I14): `status:reading` 같은 내부 상태 메타 태그 — 태그 필터·일반 태그 칩·폼 태그에서 걸러냅니다. */
export function isArchiveStatusMetaTag(tag: string): boolean {
  return tag.startsWith("status:");
}

export interface RichTextSpan {
  text: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  code?: boolean;
  /** 부분 링크 */
  href?: string | null;
}

/** B2: a Notion property the app did not know when it was written. */
export interface ExtraProperty {
  name: string;
  type: string;
  /** formula · rollup · created_time … are shown read-only. */
  readOnly: boolean;
  value: string | number | boolean | string[] | null;
  options?: string[];
}

/** A project's own icon — an emoji or a picture that fills the cell. */
export interface ItemIcon {
  kind: "emoji" | "image";
  value: string;
}

export interface BaseItem {
  id: string;
  url: string;
  title: string;
  /** Notion page icon (emoji · external URL · uploaded file) */
  icon?: ItemIcon | null;
  /** NOW 숨김 */
  hidden: boolean;
  /** 휴지통 */
  trash: boolean;
  /** 즐겨찾기 */
  favorite: boolean;
  /** 기타 — Notion `rich_text` 속성의 평문 */
  memo: string;
  /** 기타 — 굵게·기울임·부분 링크·줄바꿈을 그대로 담은 서식 구간 */
  memoRich?: RichTextSpan[];
  sort: number | null;
  projectIds: string[];
  createdAt: string;
  updatedAt: string;
  /** B2: dynamically added Notion properties (text · checkbox · select · date · number · url · formula). */
  extra?: ExtraProperty[];
}

export interface CalendarEvent extends BaseItem {
  kind: CalendarKind;
  category: CalendarCategory;
  /** YYYY-MM-DD */
  date: string;
  /** HH:MM — null when all-day */
  startTime: string | null;
  endDate: string | null;
  endTime: string | null;
  allDay: boolean;
  done: boolean;
  canceled: boolean;
  cancelReason: string;
  cancelAt: string | null;
  weekKey: string;
  baseDate: string | null;
  /** A40: 노션 `색` select 값 — 기기 사이에서 같은 일정 색을 보여 주기 위한 이름(회색·파랑 …). */
  color?: string | null;
}

export interface ProjectTask extends BaseItem {
  kind: TaskKind;
  category: TaskCategory;
  status: TaskStatus;
  /** YYYY-MM-DD — the day only; a time lives in `startTime` / `endTime`. */
  date: string | null;
  /** HH:MM — null when the task is all-day (no 시간 지정). */
  startTime: string | null;
  /** HH:MM — the end of the same day; null when only a start was given. */
  endTime: string | null;
  due: string | null;
  /** A122: 마감일의 시간(HH:MM) — 노션 `마감일` Date 값의 시각 부분을 그대로 읽고 씁니다. */
  dueTime: string | null;
  doneAt: string | null;
  checkedAt: string | null;
  urgent: boolean;
  important: boolean;
  history: boolean;
  waitFor: string;
  waitNote: string;
  cancelReason: string;
  cancelAt: string | null;
  repeatGroupId: string;
}

export interface Routine extends BaseItem {
  kind: RoutineKind;
  /** A16: the same 분류 as projects — 업무·개인·공부 and user-made ones. */
  category: TaskCategory;
  date: string | null;
  repeatDays: string[];
  targetCount: number | null;
  execCount: number | null;
  amount: number | null;
  unit: string;
  history: boolean;
  routineIds: string[];
}

export interface BinderEntry extends BaseItem {
  kind: BinderKind;
  date: string | null;
  /** A9: optional end of a record (date range). */
  endDate?: string | null;
  endTime?: string | null;
  tags: string[];
  archiveFlag: boolean;
  /** 본문 (기록 데이터) */
  body: string;
  photos: string[];
}

export interface ArchiveEntry extends BaseItem {
  kind: ArchiveKind;
  date: string | null;
  /** A9: optional end of a record (date range · time). */
  endDate?: string | null;
  endTime?: string | null;
  baseDate: string | null;
  rating: number | null;
  link: string;
  tags: string[];
  /** A105: 책·영화 상태 — 노션 `태그`의 숨김 메타 `status:…`로 저장되고 화면에는 알약 배지로 보입니다. */
  status?: string;
  body: string;
  photos: string[];
}

export type AnyItem = CalendarEvent | ProjectTask | Routine | BinderEntry | ArchiveEntry;

export interface AllData {
  calendar: CalendarEvent[];
  projects: ProjectTask[];
  routines: Routine[];
  binder: BinderEntry[];
  archive: ArchiveEntry[];
}

export interface DbStatus {
  /** Human name of the database, e.g. `Calendar 기록`. */
  label: string;
  /** Environment variable that holds its ID. */
  envKey: string;
  /** True when the environment variable holds an ID. */
  configured: boolean;
  /** True when Notion answered for that ID (only checked while a token exists). */
  ok: boolean;
  /** `연결됨` / setup guidance / the Notion error. */
  message: string;
}

export interface StatusPayload {
  ok: boolean;
  needsToken: boolean;
  authRequired: boolean;
  authenticated: boolean;
  demo?: boolean;
  missing?: string[];
  message?: string;
  /** Connection state of the five databases, keyed by resource. */
  dbs?: Partial<Record<Resource, DbStatus>>;
  /** Resources whose DB ID is empty — they are skipped, never queried. */
  unconfigured?: Resource[];
}

/** A record still holding an old value is shown (and saved) as its current equivalent. */
export function currentCalendarCategory(category: string | null | undefined): "업무" | "개인" | "공부" {
  if (category === "업무" || category === "공부" || category === "개인") return category;
  if (category === "외부일정" || category === "성과") return "업무";
  return "개인";
}

export function isLegacyCalendarCategory(category: string | null | undefined): boolean {
  return category === "외부일정" || category === "성과" || category === "휴먼네트워크";
}

/**
 * A39: 분류 필터가 일정을 볼 때 쓰는 분류값 — 옛 값은 지금의 같은 뜻으로 읽고,
 * 사용자가 만든 분류는 이름 그대로 비교합니다.
 */
export function calendarEventMode(category: string | null | undefined): string {
  return isLegacyCalendarCategory(category) ? currentCalendarCategory(category) : category ?? "개인";
}
export const TASK_CATEGORIES: TaskCategory[] = ["업무", "개인", "공부"];
/** A16: the built-in 분류 shown first in every picker and filter. */
export const BASE_CATEGORIES: string[] = ["업무", "개인", "공부"];
export const TASK_STATUSES: TaskStatus[] = ["미완료", "진행 중", "대기 중", "완료", "취소"];
export const ROUTINE_DAYS = ["월", "화", "수", "목", "금", "토", "일"];
export const BINDER_KINDS: BinderKind[] = ["일기", "노트"];
/** A104(RowDay P1-1): 일기·노트 DB에는 `연결 프로젝트` relation 열이 없어 프로젝트 연결을 `태그`의 `proj:<id>`로 저장합니다.
 *  이 태그는 화면의 #태그 칩에 나타나지 않고, `BinderEntry.projectIds`로 읽힙니다(기존 노션 열 추가 없음). */
export const BINDER_PROJECT_TAG_PREFIX = "proj:";
export function isBinderProjectTag(tag: string): boolean {
  return tag.startsWith(BINDER_PROJECT_TAG_PREFIX);
}
export function binderProjectIdOfTag(tag: string): string {
  return isBinderProjectTag(tag) ? tag.slice(BINDER_PROJECT_TAG_PREFIX.length) : "";
}
export function binderProjectTag(id: string): string {
  return `${BINDER_PROJECT_TAG_PREFIX}${id}`;
}
/** 화면에 보여 줄 태그 — 프로젝트 연결용 숨김 태그는 뺍니다. */
export function visibleBinderTags(tags: string[]): string[] {
  return tags.filter((tag) => !isBinderProjectTag(tag));
}

export const ARCHIVE_KINDS: ArchiveKind[] = ["메모", "책", "영화", "레퍼런스", "읽을거리"];

/** A6: `all` (기본) · `now` · a built-in or user-made category · `custom` (주간 맞춤). */
export type ModeFilter = "now" | "all" | "custom" | "업무" | "개인" | "공부" | (string & {});

export function emptyData(): AllData {
  return { calendar: [], projects: [], routines: [], binder: [], archive: [] };
}
