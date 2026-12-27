"use client";

import { diffDays, todayISO } from "@/lib/date";
import { dateStampBadge } from "@/lib/dday";
import { holidayName } from "@/lib/holidays";
import { cn } from "@/lib/utils";

/**
 * Renders formatted date strings like `12/9(수)`, `12/12(토) ~ 12/13(일)`, `마감 12/11(금)`
 * with weekend/holiday color accents (`(토)` blue, `(일)` or Korean public holiday rose) and optional today/D-day badge.
 *
 * A138(#3): `badgeMode="dday"` — 프로젝트 할 일 카드·우선순위·목록은 A136 배지 규칙으로 통일합니다.
 *   미완료는 `D-N` · `D-day`(오늘도 `오늘` 대신) · `D+N` 전부 붉은 톤(`DDAY_BADGE_CLASS`), 완료·취소는 회색 `done` 톤.
 *   기본값 `"today"` 는 프로젝트 일정 카드 등에서 쓰는 기존 `오늘` 검정 배지 그대로입니다.
 */
export function DateStampText({
  text,
  iso,
  isToday = false,
  showDday = true,
  urgentImportant = false,
  badgeMode = "today",
  closed = false,
  className,
}: {
  text: string;
  iso?: string | null;
  isToday?: boolean;
  showDday?: boolean;
  urgentImportant?: boolean;
  /** A138(#3): `"dday"` = A136 배지 통일(프로젝트 할 일) · `"today"` = 기존 `오늘` 검정 배지(일정 카드 등). */
  badgeMode?: "today" | "dday";
  /** A138(#3): 완료·취소 항목 — dday 모드에서 회색 `done` 톤만 씁니다. */
  closed?: boolean;
  className?: string;
}) {
  if (!text) return null;
  const holiday = iso ? holidayName(iso) : null;
  const normalizedIso = iso ? iso.slice(0, 10) : "";
  const hasIsoDate = /^\d{4}-\d{2}-\d{2}$/.test(normalizedIso);
  const dow = hasIsoDate ? new Date(`${normalizedIso}T12:00:00`).getDay() : -1;
  const isSun = dow === 0 || /\(일\)|\s일(?=$|\s|~)/.test(text);
  const isSat = dow === 6 || /\(토\)|\s토(?=$|\s|~)/.test(text);
  const isRed = Boolean(holiday) || isSun;
  const isBlue = !isRed && isSat;
  const delta = hasIsoDate && !/D[+-]\d+/.test(text) ? diffDays(normalizedIso, todayISO()) : null;
  const badge = dateStampBadge({ mode: badgeMode, isToday, showDday, closed, urgentImportant, delta });
  return (
    <span
      title={holiday ?? undefined}
      className={cn(
        "tabular-nums",
        /* A112: 일요일·공휴일은 날짜+요일 전체 빨강, 토요일은 전체 파랑으로 통일 */
        isRed && "font-medium text-rose-500",
        isBlue && "font-medium text-blue-500",
        /* A92: 오늘이 공휴일이어도 `오늘` 배지와 굵은 강조는 그대로 유지합니다. */
        isToday && "font-semibold",
        isToday && !isRed && !isBlue && "text-ink-900",
        className,
      )}
    >
      {badge ? (
        badgeMode === "today" && isToday ? (
          <span className={cn("mr-1 inline-block rounded px-1 py-[0.5px] text-[0.86em] font-semibold leading-tight", badge.className)}>
            {badge.label}
          </span>
        ) : (
          <span
            data-stamp-badge={badgeMode}
            className={cn(
              "mr-1 inline-block rounded px-1.5 py-[0.5px] text-[0.84em] leading-tight",
              badgeMode === "dday" && "font-semibold",
              badge.className,
            )}
          >
            {badge.label}
          </span>
        )
      ) : null}
      <span>{text}</span>
    </span>
  );
}
