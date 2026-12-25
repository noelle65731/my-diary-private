"use client";

import { formatStampTime } from "@/lib/date";

/**
 * A123: 다시 열었을 때 저장본보다 최신인 미저장 초안이 있으면 조용히 띄우는 배너.
 * "이어 쓰기" 로 복구하거나 "버리기" 로 초안을 지웁니다. 자동으로 덮어쓰지 않습니다.
 */
export function DraftRecoveryBanner({
  savedAt,
  onResume,
  onDiscard,
}: {
  savedAt: number;
  onResume: () => void;
  onDiscard: () => void;
}) {
  const when = formatStampTime(new Date(savedAt).toISOString(), { year: false });
  return (
    <div
      role="status"
      data-draft-banner="true"
      className="mb-2 flex flex-wrap items-center gap-2 rounded-xl border border-amber-200 bg-amber-50/80 px-3 py-2 text-[calc(13.5px*var(--fs))] text-amber-800"
    >
      <span className="min-w-0 flex-1 break-keep">
        작성하던 글이 있어요{when ? ` · ${when}` : ""}
      </span>
      <button
        type="button"
        data-draft-resume="true"
        onClick={onResume}
        className="flex-none rounded-full bg-ink-900 px-2.5 py-0.5 text-[calc(12.5px*var(--fs))] font-semibold text-white transition hover:bg-ink-800"
      >
        이어 쓰기
      </button>
      <button type="button" data-draft-discard="true" onClick={onDiscard} className="btn-ghost btn-xs flex-none">
        버리기
      </button>
    </div>
  );
}
