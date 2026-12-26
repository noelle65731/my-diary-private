/**
 * A119: 노션 `[설정목록]` 동기화 페이로드 규칙(순수 함수).
 *
 * 화면 밝기(appearance)·글자 크기·밀도는 기기별 값이라 동기화에서 빠집니다.
 * 그래서 밝기만 바꾼 경우처럼 동기화 값이 그대로면 같은 본문을 다시 쓰지 않도록
 * 서명을 비교해 API 쓰기를 건너뜁니다.
 *
 * A125: 아카이브 분류 순서(`archiveKindOrder`)도 기기 간에 함께 씁니다 — 배열이 아니거나
 * 기존 데이터에 필드가 없으면 빈 배열(`[]` = 기본 순서)로 폴백합니다.
 */

import { normalizeArchiveKindOrder } from "./archive-kind-order";

const DEVICE_LOCAL_KEYS = ["fontSize", "density", "appearance"] as const;
const LEGACY_KEYS = ["allDayCollapse", "projectCompletedPreview"] as const;

export type SyncableSettingsInput = Record<string, unknown> & {
  hiddenCategories?: unknown;
  customArchiveKinds?: unknown;
  archiveKindOrder?: unknown;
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
  /* A125: 문자열 배열만 남기고 빈 값·중복·`전체`는 뺍니다. 없거나 배열이 아니면 `[]`. */
  const archiveKindOrder = normalizeArchiveKindOrder(rest.archiveKindOrder);
  return { ...rest, hiddenCategories, customArchiveKinds, archiveKindOrder, reminderPresets: rest.reminderPresets };
}

/**
 * A125: 노션 [설정목록] JSON의 `settings` 객체를 읽을 때 쓰는 정리 — 옛 레거시 키를 버리고,
 * 기존 데이터에 `archiveKindOrder`가 없거나 배열이 아니면 `[]`로 폴백합니다.
 */
export function readRemoteSettings(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object") return { archiveKindOrder: [] };
  const { allDayCollapse: _a, projectCompletedPreview: _b, ...rest } = raw as Record<string, unknown>;
  void _a;
  void _b;
  if (Array.isArray(rest.hiddenCategories)) {
    rest.hiddenCategories = (rest.hiddenCategories as unknown[]).filter((name) => name !== "life");
  }
  rest.archiveKindOrder = normalizeArchiveKindOrder(rest.archiveKindOrder);
  return rest;
}

/** 직전 전송값과 견줄 서명 문자열. 같은 서명이면 노션 쓰기를 건너뜁니다. */
export function syncableSettingsSignature(settings: SyncableSettingsInput): string {
  return JSON.stringify(pickSyncableSettings(settings));
}
