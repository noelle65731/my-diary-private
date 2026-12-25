/**
 * A118: 아카이브 상세·새 담기 폼의 순수 규칙.
 *
 * - 안 B(초미니멀 읽기 중심)로 바뀌면서 `기타(memo)` 입력 칸은 UI 에서 사라졌습니다.
 * - 기존 노션 항목에 `기타(memo)` 값이 남아 있어도 저장할 때 절대 덮어쓰거나 지우지 않습니다.
 *   → `buildArchivePatch` 는 `memo` / `memoRich` 를 만들지 않습니다(무손실).
 * - 그 값은 상세에서 읽기 전용 보조 줄로만 보여 줍니다(`archiveLegacyMemo`).
 */
import { editableMemo, plainOfSpans, spansFromMarkdown } from "./richtext";
import { todayISO } from "./date";
import type { ArchiveEntry, ArchiveKind } from "./types";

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
    tags: entry.tags,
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

/** 예전 `기타(memo)` 에 적혀 있던 짧은 설명 — 있으면 상세에 읽기 전용으로만 보입니다. */
export function archiveLegacyMemo(entry: Pick<ArchiveEntry, "memo">): string {
  return (entry.memo ?? "").trim();
}

/** 본문 문서가 바뀌었을 때의 body patch (마크다운). */
export function buildArchiveBodyPatch(markdown: string): Record<string, unknown> {
  return { body: markdown };
}

/** 기존 memo 를 보존한 채 memoRich/plain 을 만드는 규칙이 필요한 곳(다른 화면)을 위한 helper. */
export function memoPatch(memo: string): Record<string, unknown> {
  const spans = spansFromMarkdown(memo);
  return { memoRich: spans, memo: plainOfSpans(spans) };
}
