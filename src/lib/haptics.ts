/**
 * A122: 손가락 진동 — 할 일 완료 체크·루틴 +1 달성처럼 "됐다"는 느낌이 필요한 순간에만
 * 아주 짧게(10ms) 울립니다. 진동을 지원하지 않는 기기·브라우저에서는 조용히 아무것도 하지 않습니다.
 */
export function hapticTick(ms = 10): void {
  try {
    if (typeof navigator === "undefined") return;
    const vibrate = (navigator as unknown as { vibrate?: (pattern: number | number[]) => boolean }).vibrate;
    if (typeof vibrate !== "function") return;
    vibrate.call(navigator, ms);
  } catch {
    /* 진동을 막아 둔 기기 — 무시 */
  }
}

export function supportsVibrate(): boolean {
  try {
    return typeof navigator !== "undefined" && typeof (navigator as unknown as { vibrate?: unknown }).vibrate === "function";
  } catch {
    return false;
  }
}
