"use client";

import { useEffect, useState } from "react";
import { useSettings } from "@/state/settings";
import { cn } from "@/lib/utils";

/**
 * A112: 프로젝트 · Inbox(index) · 일정 카드 제목 아래 설명 문구를
 * 클릭해서 바로 수정하고, 비워 두면 기본 문구로 되돌립니다.
 */
export function InlineSubtitle({
  cardKey,
  fallback,
  className,
  hideWhenEmpty = false,
}: {
  cardKey: string;
  fallback: string;
  className?: string;
  hideWhenEmpty?: boolean;
}) {
  const { settings, set: setSetting } = useSettings();
  const custom = settings.cardSubtitles?.[cardKey] ?? "";
  const shown = custom || fallback;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(custom);

  useEffect(() => {
    if (!editing) setDraft(custom);
  }, [custom, editing]);

  const commit = () => {
    setEditing(false);
    const trimmed = draft.trim();
    if (trimmed === custom) return;
    const next = { ...(settings.cardSubtitles ?? {}) };
    if (trimmed) next[cardKey] = trimmed;
    else delete next[cardKey];
    setSetting("cardSubtitles", next);
  };

  if (editing) {
    return (
      <input
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            commit();
          }
          if (e.key === "Escape") {
            setDraft(custom);
            setEditing(false);
          }
        }}
        placeholder={fallback || "설명 입력"}
        aria-label="카드 설명 수정"
        className={cn(
          "mt-0.5 w-full rounded border border-ink-300 bg-white px-1.5 py-0.5 text-[calc(12.5px*var(--fs))] text-ink-800 outline-none focus:border-ink-600",
        )}
      />
    );
  }

  if (hideWhenEmpty && !shown) return null;

  return (
    <span
      role="button"
      tabIndex={0}
      title="눌러서 설명 문구 수정 (비우면 기본값)"
      onClick={(e) => {
        e.stopPropagation();
        setDraft(custom);
        setEditing(true);
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.stopPropagation();
          setDraft(custom);
          setEditing(true);
        }
      }}
      className={cn(
        "block cursor-text truncate rounded px-0.5 transition hover:bg-black/[0.04]",
        !shown && "text-[calc(11.5px*var(--fs))] text-ink-400 hover:text-ink-700",
        className,
      )}
    >
      {shown || "설명 추가"}
    </span>
  );
}
