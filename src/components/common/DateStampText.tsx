"use client";

import { cn } from "@/lib/utils";

/**
 * Renders formatted date strings like `12/9(수)`, `12/12(토) ~ 12/13(일)`, `마감 12/11(금)`
 * with subtle weekend color accents (`(토)` blue, `(일)` rose) and optional today highlight.
 */
export function DateStampText({
  text,
  isToday = false,
  className,
}: {
  text: string;
  isToday?: boolean;
  className?: string;
}) {
  if (!text) return null;
  const parts = text.split(/(\(토\)|\(일\))/g);
  return (
    <span
      className={cn(
        "tabular-nums",
        isToday && "font-semibold text-ink-900",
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
