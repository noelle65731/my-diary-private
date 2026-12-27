/**
 * A138: store 의 동시성·오프라인 가드에 쓰는 순수 함수들(외부 의존 없음 — 단위 테스트용).
 *  - C-08: 오프라인 생성 임시 id(new-…) 판별 · 같은 생성 요청을 알아보는 결정적 키
 *  - C-10: 실패한 낙관적 업데이트의 키 단위 롤백
 */

/** A138(C-08): 오프라인 생성이 돌려준 임시 id 인가 — 노션 페이지 id 형식이 아닌 `new-…`. */
export function isTempId(id: string): boolean {
  return typeof id === "string" && id.startsWith("new-");
}

/** A138(C-08): 같은 생성 요청(resource + patch)을 알아보는 결정적 키(키 순서·undefined 값과 무관). */
export function stablePatchKey(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value) ?? "null";
  if (Array.isArray(value)) return `[${value.map(stablePatchKey).join(",")}]`;
  const object = value as Record<string, unknown>;
  const keys = Object.keys(object)
    .filter((key) => object[key] !== undefined)
    .sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stablePatchKey(object[key])}`).join(",")}}`;
}

function samePatchValue(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((value, index) => value === b[index]);
  if (a === null || b === null) return a === b;
  if (a === undefined || b === undefined) return a === b;
  return a === b;
}

/**
 * A138(C-10): 키 단위 롤백 — 내가 보낸 patch 키(`nextPatch`)의 현재 값이 아직 내 낙관적 값과 같을 때만
 * `prevPatch` 의 값으로 되돌립니다. 그 사이 성공한 다른 변경(다른 키)은 지우지 않습니다.
 */
export function rollbackFailedPatch<T extends object>(currentItem: T, prevPatch: Record<string, unknown>, nextPatch: Record<string, unknown>): T {
  const record = currentItem as unknown as Record<string, unknown>;
  const next: Record<string, unknown> = { ...record };
  let changed = false;
  for (const key of Object.keys(nextPatch)) {
    if (samePatchValue(record[key], nextPatch[key])) {
      next[key] = prevPatch[key];
      changed = true;
    }
  }
  return changed ? (next as unknown as T) : currentItem;
}
