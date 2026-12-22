"use client";

import { useReminders } from "@/state/reminders";
import { formatRemindAt, type ReminderTargetResource } from "@/lib/reminders";
import { BellIcon } from "@/components/icons";
import { cn } from "@/lib/utils";

/**
 * A64: 목록·카드에서 `이 항목에 알림이 걸려 있다`를 한눈에 보여 주는 작은 종.
 *
 * 알림은 `state/reminders` 가 아이템 id 로 들고 있습니다(할 일 = `projects`, 일정 = `calendar`).
 * 그래서 어느 화면에서든 같은 id 로 조회하면 그 항목의 알림을 그대로 찾을 수 있습니다.
 * - 알림이 없거나 모두 지운( dismissed ) 알림이면 아무것도 그리지 않습니다.
 * - 아직 울리지 않은 알림은 호박색, 울린 알림만 남았으면 더 진한 호박색 — 목록에서 바로 구분됩니다.
 * - 좁은 화면에서도 제목을 밀지 않도록 `flex-none` 이고, 툴팁( title )에 알림 시각을 적습니다.
 * - 9~12px 로 작게 그려도 종으로 읽히도록 선 대신 채운 실루엣을 기본으로 씁니다.
 */
export function ReminderBell({
  resource,
  targetId,
  size = 15,
  compact = false,
  className,
}: {
  resource: ReminderTargetResource;
  targetId: string;
  size?: number;
  /** 좁은 캘린더 칸(주간·월간·시간표)에서는 11~12px로 압축해 줄을 밀지 않습니다. */
  compact?: boolean;
  className?: string;
}) {
  const { forTarget } = useReminders();
  const list = forTarget(resource, targetId);
  if (list.length === 0) return null;

  const displaySize = compact
    ? Math.max(10, Math.min(12, size))
    : Math.max(14, size >= 14 ? size : size + 3);
  const next = list.find((item) => item.status === "pending") ?? list[0]!;
  const fired = next.status === "triggered";
  const label = `${list.length > 1 ? `알림 ${list.length}개 · ` : "알림 · "}${formatRemindAt(next.remindAt)}${fired ? " · 울림" : ""}`;

  return (
    <span
      role="img"
      aria-label={label}
      title={label}
      data-reminder-bell={targetId}
      data-reminder-state={fired ? "triggered" : "pending"}
      className={cn(
        "inline-flex flex-none items-center justify-center align-middle",
        fired ? "text-amber-600" : "text-amber-500",
        className,
      )}
    >
      <BellIcon size={displaySize} fill="currentColor" strokeWidth={1.3} />
    </span>
  );
}
