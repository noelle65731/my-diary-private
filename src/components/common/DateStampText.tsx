"use client";

import { holidayName } from "@/lib/holidays";
import { cn } from "@/lib/utils";

/**
 * Renders formatted date strings like `12/9(수)`, `12/12(토) ~ 12/13(일)`, `마감 12/11(금)`
 * with weekend/holiday color accents (`(토)` blue, `(일)` or Korean public holiday rose) and optional today highlight.
 */
export function DateStampText({
  text,
  iso,
  isToday = false,
  className,
}: {
  text: string;
  iso?: string | null;
  isToday?: boolean;
  className?: string;
}) {
  if (!text) return null;
  const holiday = iso ? holidayName(iso) : null;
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
