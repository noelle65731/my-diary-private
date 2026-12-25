/**
 * A119: 자물쇠(프라이버시) 통합 규칙 — 화면 밖에서도 시험할 수 있게 순수 함수로 둡니다.
 *
 * 자물쇠 버튼 하나가 두 축을 함께 켜고 끕니다.
 *  · 프라이버시 모드(`privacy.enabled`) — 고른 분류만 보기(이 기기 localStorage)
 *  · 숨긴 항목 가리기(`settings.nowOnly`) — `hidden` 표시한 항목 가리기(노션 설정 동기화)
 */

export interface PrivacyStateLike {
  enabled: boolean;
  /** 보여 줄 분류 이름 목록 */
  shown: string[];
}

/**
 * 보여 줄 분류(allowlist)가 비어 있으면 "아직 고르지 않은 것"으로 보고 모든 분류를 통과시킵니다.
 * 설정돼 있으면 그 분류만 통과합니다. 프라이버시 모드가 꺼져 있으면 늘 true 입니다.
 */
export function privacyAllows(state: PrivacyStateLike, category: string | null | undefined): boolean {
  if (!state.enabled) return true;
  if (state.shown.length === 0) return true;
  const name = (category ?? "").trim();
  if (!name) return false;
  return state.shown.includes(name);
}

/** 자물쇠가 켜져 있는지 — 두 축 중 하나라도 켜져 있으면 켜짐으로 봅니다. */
export function lockActive(state: { privacyEnabled: boolean; nowOnly: boolean }): boolean {
  return state.privacyEnabled || state.nowOnly;
}

/** 자물쇠 한 번 누르기 — 켜짐이면 둘 다 끄고, 꺼짐이면 둘 다 켭니다. */
export function nextLockFlags(state: { privacyEnabled: boolean; nowOnly: boolean }): {
  privacyEnabled: boolean;
  nowOnly: boolean;
} {
  const next = !lockActive(state);
  return { privacyEnabled: next, nowOnly: next };
}
