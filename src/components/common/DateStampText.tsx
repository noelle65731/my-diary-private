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
  className,
}: {
  text: string;
  iso?: string | null;
  isToday?: boolean;
  showDday?: boolean;
  className?: string;
}) {
  if (!text) return null;
  const holiday = iso ? holidayName(iso) : null;
  const normalizedIso = iso ? iso.slice(0, 10) : "";
  const hasIsoDate = /^\d{4}-\d{2}-\d{2}$/.test(normalizedIso);
  const ddayDelta = !isToday && showDday && hasIsoDate && !/D[+-]\d+/.test(text) ? diffDays(normalizedIso, todayISO()) : null;
  const ddayLabel = ddayDelta === null || ddayDelta === 0 ? null : ddayDelta > 0 ? `D-${ddayDelta}` : `D+${Math.abs(ddayDelta)}`;
  const parts = text.split(/(\(토\)|\(일\))/g);
  return (
    <span
      title={holiday ?? undefined}
      className={cn(
        "tabular-nums",
        holiday && "font-medium text-rose-500",
        /* A92: 오늘이 공휴일이어도 `오늘` 배지와 굵은 강조는 그대로 유지합니다. */
        isToday && "font-semibold",
        isToday && !holiday && "text-ink-900",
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
            "mr-1 inline-block rounded px-1 py-[0.5px] text-[0.82em] font-medium leading-tight",
            ddayDelta !== null && ddayDelta < 0 ? "bg-rose-50 text-rose-500" : "bg-paper-200/80 text-ink-500",
          )}
        >
          {ddayLabel}
        </span>
      ) : null}
      {parts.map((part, idx) => {
        if (part === "(토)") {
          return (
            <span key={idx} className="font-medium text-blue-500">
              {part}
            </span>
          );
        }
        if (part === "(일)") {
          return (
            <span key={idx} className="font-medium text-rose-500">
              {part}
            </span>
          );
        }
        return <span key={idx}>{part}</span>;
      })}
    </span>
  );
}
