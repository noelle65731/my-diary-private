/**
 * A135(W-04 · W-13): 설정 기본값·마이그레이션 순수 함수.
 *
 * - W-04: 새 기기 기본 테마를 `vivid`(비비드 — PC 기준)로 하고, 예전 기본값 `tone` 과
 *   화면에서 고를 수 없던 `sage`·`mono` 는 `vivid` 로 옮겨 읽습니다.
 * - W-13: 저장본에 항상 `fontSizeVersion: 2` · `projectViewVersion: 2` 를 함께 남겨
 *   분류 추가/삭제처럼 다른 저장 경로에서도 글자 크기 6→9단계 재이주가 돌지 않게 합니다.
 */

export const DEFAULT_THEME_KEY = "vivid";

/** 화면에서 고를 수 있는 다섯 테마. */
export const SELECTABLE_THEMES = ["vivid", "pastel", "retro", "green", "blue"] as const;

const LEGACY_THEME_MAP: Record<string, string> = {
  tone: "vivid",
  sage: "vivid",
  mono: "vivid",
};

/** 저장된 테마 값을 지금 고를 수 있는 테마로 옮깁니다(모르는 값은 `vivid`). */
export function normalizeThemeKey(raw: unknown): string {
  const value = typeof raw === "string" ? raw.trim() : "";
  if ((SELECTABLE_THEMES as readonly string[]).includes(value)) return value;
  return LEGACY_THEME_MAP[value] ?? DEFAULT_THEME_KEY;
}

/** 예전 테마(`tone`·`sage`·`mono`)를 바꿔야 하는지. */
export function needsThemeMigration(raw: unknown): boolean {
  return typeof raw === "string" && raw.length > 0 && raw !== normalizeThemeKey(raw);
}

/** 저장본에 항상 함께 남기는 버전 표시. */
export const SETTINGS_VERSION_FIELDS = { fontSizeVersion: 2, projectViewVersion: 2 } as const;

/** 설정 localStorage 에 저장할 문자열 — 버전 필드를 항상 포함합니다. */
export function serializeStoredSettings(settings: Record<string, unknown>): string {
  return JSON.stringify({ ...settings, ...SETTINGS_VERSION_FIELDS });
}
