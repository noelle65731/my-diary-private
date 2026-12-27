"use client";

import type { ReactNode } from "react";
import { DDAY_BADGE_CLASS, type DdayBadge } from "@/lib/dday";
import { cn } from "@/lib/utils";

/**
 * A129: 캘린더 칸·목록에 붙는 디데이 배지 알약.
 *
 * 할 일은 `data-due-badge="true"`, 일정은 `data-event-dday-badge="true"` 로 구분하고
 * 색 톤(`data-dday-tone`)과 글자(`data-dday-text`)를 함께 남겨 화면·테스트에서 확인하기 쉽게 합니다.
 * 글자 크기·여백은 쓰는 화면이 `className` 으로 정합니다(월간 칸은 작게, 일간 목록은 크게).
 */
export function DdayPill({
  badge,
  kind,
  className,
  title,
}: {
  badge: DdayBadge;
  kind: "task" | "event";
  className?: string;
  title?: string;
}) {
  return (
    <span
      data-due-badge={kind === "task" ? "true" : undefined}
      data-event-dday-badge={kind === "event" ? "true" : undefined}
      data-dday-tone={badge.tone}
      data-dday-text={badge.text}
      title={title ?? badge.text}
      className={cn(
        "flex-none whitespace-nowrap rounded font-semibold leading-[1.4]",
        DDAY_BADGE_CLASS[badge.tone],
        className,
      )}
    >
      {badge.text}
    </span>
  );
}

/** 배지가 있을 때만 알약을 그리고 없으면 아무것도 그리지 않습니다. */
export function DdayPillIf({
  badge,
  kind,
  className,
  title,
}: {
  badge: DdayBadge | null;
  kind: "task" | "event";
  className?: string;
  title?: string;
}): ReactNode {
  if (!badge) return null;
  return <DdayPill badge={badge} kind={kind} className={className} title={title} />;
}
