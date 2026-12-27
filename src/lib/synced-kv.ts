/**
 * A135(#5 · S-04 · W-11 · U-24): 기기 간에 함께 쓰는 localStorage KV 키 등록표.
 *
 * 예전에는 `Settings` 객체(`my-diary:settings:v1`)만 노션 `[설정목록]`으로 동기화해서,
 * 프로젝트 카드 순서·분류 순서·주간 행 순서·바인더 줄·회고 색처럼 localStorage에 직접
 * 저장하는 값 약 25개가 기기마다 따로 놀았습니다. 이제 아래 `SYNCED_KV_KEYS` 는
 * `[설정목록]` JSON의 `kv` 섹션으로 미러링됩니다.
 *
 * **기기별 유지(사용자 확정 — 동기화하지 않음)**: `DEVICE_LOCAL_KV_KEYS` 와
 * `DEVICE_LOCAL_SETTING_FIELDS`(밝기·글자 크기·밀도).
 * 새 `my-diary:*` 키를 만들면 반드시 이 표에 등록해야 합니다 — `tests/a135-sync-kv.test.mjs` 가
 * 등록되지 않은 키를 찾아 실패합니다(회귀 가드 S-06).
 */

export const KV_PREFIX = "my-diary:";

/** 기기 간 동기화하는 KV 키(사용자 확정 목록 — 25개). */
export const SYNCED_KV_KEYS = [
  "my-diary:archive-kinds:v1",
  "my-diary:project-templates:v1",
  "my-diary:project-card-slots:v1",
  "my-diary:projects-category-order:v1",
  "my-diary:projects-cat-project-order:v1",
  "my-diary:projects-hide-empty-cats:v1",
  "my-diary:projects-task-sort:v1",
  "my-diary:projects-group-mode:v2",
  "my-diary:priority-quadrant-labels:v1",
  "my-diary:week-row-order:v1",
  "my-diary:week-schedule-mode:v2",
  "my-diary:week-schedule-collapsed:v1",
  "my-diary:week-panel-open:v2",
  "my-diary:month-side-panel-open:v1",
  "my-diary:month-routine-collapsed:v1",
  "my-diary:calendar-tasks-visible:v2",
  "my-diary:custom-hide:v1",
  "my-diary:day-order:v1",
  "my-diary:overdue-defer-counts:v1",
  "my-diary:overdue-dismissed:v1",
  "my-diary:binder-week-line:v1",
  "my-diary:review-prefs:v1",
  "my-diary:review-last-type:v1",
  "my-diary:review-quad-colors:v1",
  "my-diary:routine-now:v1",
] as const;

export type SyncedKvKey = (typeof SYNCED_KV_KEYS)[number];

/** 기기별 유지(사용자 확정 제외 목록) — 동기화하지 않습니다. `*` 는 접두어 와일드카드. */
export const DEVICE_LOCAL_KV_KEYS = [
  "my-diary:project-cols:v1", // 프로젝트 카드 열 수 — 화면 폭에 맞춤
  "my-diary:week-gutter:v1", // 주간 이름 열 너비 — 화면 폭에 맞춤
  "my-diary:tab", // 마지막으로 보던 탭
  "my-diary:privacy-mode:v1", // 자물쇠(가림) 모드
  "my-diary:focus-timer:v1", // 집중 타이머 런타임
  "my-diary:offline-queue:v1", // 오프라인 저장 큐
  "my-diary:data-cache:v1", // API 응답 캐시
  "my-diary:draft:v1:*", // 작성 중 초안
  "my-diary:projects-initial-view", // 탭 첫 진입 1회용 리셋 표시
  "diary.mini.zoom", // 미니창 배율 — 기기 화면 크기
] as const;

/**
 * `Settings` 안에서 기기별로 유지하는 필드(사용자 확정 제외 목록).
 * 나머지 `Settings` 필드는 모두 `[설정목록]` `settings` 섹션으로 동기화됩니다.
 */
export const DEVICE_LOCAL_SETTING_FIELDS = ["appearance", "fontSize", "density"] as const;

/**
 * 다른 장부로 이미 동기화하거나 A136에서 다룰 예정인 키 — 동기화 KV 에는 넣지 않습니다.
 */
export const OTHER_LOCAL_KEYS = [
  "my-diary:settings:v1", // [설정목록] settings 섹션
  "my-diary:reminders:v1", // [알림목록]
  "my-diary:reviews:v1", // [회고]
  "my-diary:event-colors:v1", // 노션 event.color + 로컬 캐시(W-10: 노션 우선)
  "my-diary:task-colors:v1", // settings.taskColors 미러
  "my-diary:category-colors:v1", // settings.categoryColors 미러
  "my-diary:project-colors:v1", // settings.projectColors 미러
  "my-diary:archive-kind-order:v1", // A125 레거시 → settings.archiveKindOrder 로 이전 후 삭제
  "my-diary:in-progress:v1", // 기기 로컬 진행 중 플래그 — W-12 (A136)
  "my-diary:task-cat-override:v1", // 기기 로컬 분류 지정 — W-12 (A136)
] as const;

export type KvMap = Record<string, string>;

function matchesPattern(key: string, pattern: string): boolean {
  if (pattern.endsWith("*")) return key.startsWith(pattern.slice(0, -1));
  return key === pattern;
}

export type StorageKeyClass = "synced" | "device-local" | "other" | "unknown";

/** localStorage 키 하나가 어느 분류인지 돌려줍니다. */
export function classifyStorageKey(key: string): StorageKeyClass {
  if ((SYNCED_KV_KEYS as readonly string[]).includes(key)) return "synced";
  if ((DEVICE_LOCAL_KV_KEYS as readonly string[]).some((pattern) => matchesPattern(key, pattern))) return "device-local";
  if ((OTHER_LOCAL_KEYS as readonly string[]).includes(key)) return "other";
  return "unknown";
}

/** 등록표에 없는 `my-diary:*`(또는 알려진 접두어 밖) 키 목록 — 비어 있어야 정상입니다. */
export function unregisteredStorageKeys(keys: readonly string[]): string[] {
  return keys.filter((key) => classifyStorageKey(key) === "unknown");
}

/** localStorage 읽기 함수(기본은 브라우저 localStorage). 동기화 대상 키 중 값이 있는 것만 고릅니다. */
export function pickSyncedKv(read: (key: string) => string | null): KvMap {
  const out: KvMap = {};
  for (const key of SYNCED_KV_KEYS) {
    const value = read(key);
    if (typeof value === "string" && value.length > 0) out[key] = value;
  }
  return out;
}

/** 노션 `kv` 섹션에서 동기화 대상 키만 남기고 문자열 값만 받습니다. */
export function normalizeKv(raw: unknown): KvMap {
  const out: KvMap = {};
  if (!raw || typeof raw !== "object") return out;
  const record = raw as Record<string, unknown>;
  for (const key of SYNCED_KV_KEYS) {
    const value = record[key];
    if (typeof value === "string" && value.length > 0) out[key] = value;
  }
  return out;
}

/** 두 KV 맵(동기화 대상만)을 안정된 순서로 직렬화한 서명. */
export function kvSignature(kv: KvMap): string {
  const entries = SYNCED_KV_KEYS.filter((key) => typeof kv[key] === "string").map((key) => [key, kv[key]!] as const);
  return JSON.stringify(entries);
}

/**
 * 원격 KV 를 이 기기에 적용할 계획 — 원격에 있고 로컬 문자열이 다른 키만.
 * 원격에 없는 키(아직 다른 기기가 올리지 않은 새 항목)는 로컬 값을 그대로 둡니다.
 */
export function planKvApply(remoteRaw: unknown, read: (key: string) => string | null): { apply: Array<[string, string]>; changed: string[] } {
  const remote = normalizeKv(remoteRaw);
  const apply: Array<[string, string]> = [];
  for (const key of SYNCED_KV_KEYS) {
    const value = remote[key];
    if (typeof value !== "string") continue;
    if (read(key) !== value) apply.push([key, value]);
  }
  return { apply, changed: apply.map(([key]) => key) };
}
