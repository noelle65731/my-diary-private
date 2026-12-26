/**
 * A125: 아카이브 분류 순서 — 화면과 무관한 순수 함수 모음(단위 테스트에서 그대로 씁니다).
 *
 * 분류 목록은 기본 5종 → 사용자가 더한 분류(`customArchiveKinds`) → 기록에 쓰인 분류(가나다순) 순으로
 * 합친 뒤, 사용자가 정한 순서(`archiveKindOrder` — 노션 [설정목록]으로 기기 간 동기화)에 있는 이름을
 * 앞으로 끌어옵니다. 순서 배열에 없는 분류는 원래 순서 그대로 뒤에 붙고, 빈 값·중복·`전체`는 무시합니다.
 */

import { ARCHIVE_KINDS, type ArchiveKind } from "./types";

/** 편집 대상이 아닌, 늘 맨 앞에 고정되는 칩 이름. */
export const ALL_ARCHIVE_KIND = "전체";

export function cleanArchiveKind(name: string): string {
  return name.trim().replace(/^#+/, "").trim().slice(0, 14);
}

/** 사용자 지정 순서 배열 정리 — 문자열만, 앞뒤 공백 제거, 빈 값·`전체`·중복 제외. */
export function normalizeArchiveKindOrder(order: unknown): string[] {
  if (!Array.isArray(order)) return [];
  const out: string[] = [];
  for (const raw of order) {
    if (typeof raw !== "string") continue;
    const clean = raw.trim();
    if (!clean || clean === ALL_ARCHIVE_KIND || out.includes(clean)) continue;
    out.push(clean);
  }
  return out;
}

/**
 * A125: 기본 5종 → 사용자 분류 → 사용 중 분류(가나다순) 순으로 합친 뒤 `order`대로 정렬합니다.
 * `order`를 넘기지 않으면(하위호환) 예전처럼 기본 순서만 씁니다.
 */
export function mergeArchiveKinds(custom: string[] = [], used: string[] = [], order: string[] = []): ArchiveKind[] {
  const out: string[] = [];
  const add = (name: string | null | undefined) => {
    const clean = (name ?? "").trim();
    if (!clean || out.includes(clean)) return;
    out.push(clean);
  };
  for (const base of ARCHIVE_KINDS) add(base);
  for (const name of custom) add(name);
  for (const name of [...used].sort((a, b) => a.localeCompare(b, "ko"))) add(name);

  const preferred = normalizeArchiveKindOrder(order);
  if (preferred.length === 0) return out;

  const head: string[] = [];
  for (const name of preferred) {
    /* 목록에서 빠진 분류(지운 사용자 분류 등)는 무시합니다. */
    if (out.includes(name) && !head.includes(name)) head.push(name);
  }
  const tail = out.filter((name) => !head.includes(name));
  return [...head, ...tail];
}

/** 현재 목록에서 from 위치의 분류를 to 위치로 옮긴 새 배열. 범위를 벗어나면 그대로 돌려줍니다. */
export function moveArchiveKind(order: string[], from: number, to: number): string[] {
  if (from < 0 || from >= order.length || to < 0 || to >= order.length || from === to) return order;
  const next = [...order];
  const [moved] = next.splice(from, 1);
  if (!moved) return order;
  next.splice(to, 0, moved);
  return next;
}

/** 저장할 순서가 기본 순서와 같으면 true — 이때는 archiveKindOrder를 비워 `[]`로 둡니다. */
export function isDefaultArchiveKindOrder(order: string[], custom: string[] = [], used: string[] = []): boolean {
  const base = mergeArchiveKinds(custom, used);
  const clean = normalizeArchiveKindOrder(order);
  return base.length === clean.length && base.every((name, index) => name === clean[index]);
}
