/**
 * A119: 노션 `[설정목록]` 동기화 페이로드 규칙(순수 함수).
 *
 * 화면 밝기(appearance)·글자 크기·밀도는 기기별 값이라 동기화에서 빠집니다.
 * 그래서 밝기만 바꾼 경우처럼 동기화 값이 그대로면 같은 본문을 다시 쓰지 않도록
 * 서명을 비교해 API 쓰기를 건너뜁니다.
 */

const DEVICE_LOCAL_KEYS = ["fontSize", "density", "appearance"] as const;
const LEGACY_KEYS = ["allDayCollapse", "projectCompletedPreview"] as const;

export type SyncableSettingsInput = Record<string, unknown> & {
  hiddenCategories?: unknown;
  customArchiveKinds?: unknown;
};

/** 기기 간에 나눠 쓰는 설정만 골라 새 객체로 돌려줍니다(레거시 키·기기 로컬 값 제외). */
export function pickSyncableSettings(settings: SyncableSettingsInput): Record<string, unknown> {
  const rest: Record<string, unknown> = { ...settings };
  for (const key of DEVICE_LOCAL_KEYS) delete rest[key];
  for (const key of LEGACY_KEYS) delete rest[key];
  const hiddenCategories = Array.isArray(rest.hiddenCategories)
    ? (rest.hiddenCategories as unknown[]).filter((name) => name !== "life")
    : [];
  const customArchiveKinds = Array.isArray(rest.customArchiveKinds) ? rest.customArchiveKinds : [];
  return { ...rest, hiddenCategories, customArchiveKinds, reminderPresets: rest.reminderPresets };
}

/** 직전 전송값과 견줄 서명 문자열. 같은 서명이면 노션 쓰기를 건너뜁니다. */
export function syncableSettingsSignature(settings: SyncableSettingsInput): string {
  return JSON.stringify(pickSyncableSettings(settings));
}
