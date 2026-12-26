/**
 * A118: 아카이브 상세·새 담기 폼의 순수 규칙.
 *
 * - 안 B(초미니멀 읽기 중심)로 바뀌면서 `기타(memo)` 입력 칸은 UI 에서 사라졌습니다.
 * - 기존 노션 항목에 `기타(memo)` 값이 남아 있어도 저장할 때 절대 덮어쓰거나 지우지 않습니다.
 *   → `buildArchivePatch` 는 `memo` / `memoRich` 를 만들지 않습니다(무손실).
 * - A128: 아카이브 DB에는 `기타` 속성이 없어 상세의 레거시 읽기 전용 표시를 제거했습니다.
 * - A128(I14): `status:` 접두사 내부 상태 메타 태그는 폼의 태그 목록에서 빼고 상태 배지로만 씁니다.
 */
import { editableMemo } from "./richtext";
import { todayISO } from "./date";
import { isArchiveStatusMetaTag, type ArchiveEntry, type ArchiveKind } from "./types";

export interface ArchiveForm {
  title: string;
  kind: ArchiveKind;
  date: string;
  rating: number | null;
  link: string;
  tags: string[];
  favorite: boolean;
  /** 본문(메모)의 마크다운 표현 — 상세에서는 RichDoc 문서가 따로 관리됩니다. */
  memo: string;
  photos: string[];
  endDate: string;
  endTime: string;
}

export function archiveFormFromEntry(entry: ArchiveEntry): ArchiveForm {
  return {
    title: entry.title,
    kind: entry.kind,
    date: entry.date ?? todayISO(),
    rating: entry.rating,
    link: entry.link,
    tags: entry.tags.filter((tag) => !isArchiveStatusMetaTag(tag)),
    favorite: entry.favorite,
    memo: editableMemo(entry),
    photos: entry.photos ?? [],
    endDate: entry.endDate ?? "",
    endTime: entry.endTime ?? "",
  };
}

/**
 * 바뀐 키만 PATCH 로 만듭니다. `memo`(기타)는 폼에 없으므로 어떤 경우에도
 * patch 에 `memo`/`memoRich` 가 들어가지 않습니다 — 기존 값 무손실 보존.
 */
export function buildArchivePatch(draft: ArchiveForm, changed: string[]): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  const has = (key: string) => changed.includes(key) && key !== "memo";
  if (has("title")) patch.title = draft.title.trim();
  if (has("kind")) patch.kind = draft.kind;
  if (has("date")) patch.date = draft.date;
  if (has("rating")) patch.rating = draft.rating;
  if (has("link")) patch.link = draft.link;
  if (has("tags")) patch.tags = draft.tags;
  if (has("favorite")) patch.favorite = draft.favorite;
  if (has("photos")) patch.photos = draft.photos;
  if (has("endDate")) patch.endDate = draft.endDate || null;
  if (has("endTime")) patch.endTime = draft.endTime || null;
  return patch;
}

/** 본문 문서가 바뀌었을 때의 body patch (마크다운). */
export function buildArchiveBodyPatch(markdown: string): Record<string, unknown> {
  return { body: markdown };
}
