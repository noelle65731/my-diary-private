"use client";

import { diffDays, todayISO } from "@/lib/date";
import { holidayName } from "@/lib/holidays";
import { cn } from "@/lib/utils";

/**
 * Renders formatted date strings like `12/9(수)`, `12/12(토) ~ 12/13(일)`, `마감 12/11(금)`
 * with weekend/holiday color accents (`(토)` blue, `(일)` or Korean public holiday rose) and optional today/D-day badge.
 */
export function DateStampText({
  text,
  iso,
  isToday = false,
  showDday = true,
  urgentImportant = false,
  className,
}: {
  text: string;
  iso?: string | null;
  isToday?: boolean;
  showDday?: boolean;
  urgentImportant?: boolean;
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
  const ddayDelta = !isToday && showDday && hasIsoDate && !/D[+-]\d+/.test(text) ? diffDays(normalizedIso, todayISO()) : null;
  const ddayLabel = ddayDelta === null || ddayDelta === 0 ? null : ddayDelta > 0 ? `D-${ddayDelta}` : `D+${Math.abs(ddayDelta)}`;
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
      {isToday ? (
        <span className="mr-1 inline-block rounded bg-ink-900 px-1 py-[0.5px] text-[0.86em] font-semibold leading-tight text-white">
          오늘
        </span>
      ) : ddayLabel ? (
        <span
          className={cn(
            "mr-1 inline-block rounded px-1.5 py-[0.5px] text-[0.84em] leading-tight",
            urgentImportant || (ddayDelta !== null && ddayDelta < 0)
              ? "bg-rose-100 font-bold text-rose-700"
              : "bg-ink-900/[0.12] font-semibold text-ink-800",
          )}
        >
          {ddayLabel}
        </span>
      ) : null}
      <span>{text}</span>
    </span>
  );
}
