"use client";

import type { ProjectTask } from "@/lib/types";
import { cn } from "@/lib/utils";
import { addDaysISO, dueBadge, taskPeriodIncludesDay, taskPeriodLabel, todayISO } from "@/lib/date";
import { taskDdayTarget } from "@/lib/dday";
import { priorityOf, taskTone } from "@/components/common/tone";
import { PriorityBadgePicker } from "@/components/common/PriorityBadgePicker";
import { useCategoryColors } from "@/state/category-colors";
import { CheckIcon, FlagIcon, PlayTriIcon } from "@/components/icons";
import { RichText } from "@/components/common/rich";
import { ReminderBell } from "@/components/common/ReminderBell";
import { DateStampText } from "@/components/common/DateStampText";
import { useTodayISO } from "@/lib/use-today";

export function TaskRow({
  task,
  onOpen,
  onToggle,
  compact = false,
  showProjectName,
  hideCategory = false,
  draggable,
  onDragStart,
  onDragOver,
  onDrop,
  onPointerDragStart,
  onContextMenu,
  onMoveDate,
  trailing,
  className,
  dropAttrs,
  selectSlot,
}: {
  task: ProjectTask;
  onOpen: () => void;
  onToggle: () => void;
  compact?: boolean;
  showProjectName?: string | null;
  /** A105: 프로젝트 서랍에서 프로젝트와 같은 분류면 배지를 숨깁니다(다를 때만 표시). */
  hideCategory?: boolean;
  /** A10: same-date manual ordering inside a project's task list. */
  draggable?: boolean;
  onDragStart?: () => void;
  onDragOver?: () => void;
  onDrop?: () => void;
  /** A45: 서래에서 손끝·마우스로 꾸울어 다른 프로젝트로 보내는 끌기. */
  onPointerDragStart?: (event: React.PointerEvent<HTMLElement>) => void;
  /** 우클릭 메뉴 (그대로 복사 · 수정해서 복사) */
  onContextMenu?: (event: React.MouseEvent<HTMLLIElement>) => void;
  /** A122: 밀린 할 일을 편집창 없이 한 번에 오늘/내일로 미루기 */
  onMoveDate?: (date: string) => void;
  /** A45: 줄 오른쪽에 붙는 버튼(빠른 `이동`). */
  trailing?: React.ReactNode;
  className?: string;
  /** A45: 드롭 자리 표시(`data-drop-*`)를 줄 자체에 붙입니다. */
  dropAttrs?: Record<string, string>;
  /** A148: 다중 선택 모드일 때 좌측 체크박스 자리를 대체합니다. */
  selectSlot?: React.ReactNode;
}) {
  const categoryColor = useCategoryColors();
  /** A122: 자정이 지나면 마감·오늘 강조를 다시 그립니다. */
  const today = useTodayISO();
  const done = task.status === "완료";
  const inProgress = task.status === "진행 중";
  const overdue = task.due && task.due < today && !done && task.status !== "취소";
  /* A63/A114: D-day 배지가 이미 붙으면 중복 `마감 12/26 토` 문구는 생략합니다. */
  const ranged = Boolean(task.date && task.due && task.due > task.date);
  const sameDayDue = Boolean(task.date && task.due && task.due.slice(0, 10) === task.date.slice(0, 10));
  const hasDday = Boolean(taskDdayTarget(task));
  const period = taskPeriodLabel(task);
  const dueOnly = !task.date && Boolean(task.due);
  const badge = ranged || hasDday || sameDayDue || (dueOnly && Boolean(period)) ? "" : dueBadge(task);
  /** A92: 기간(`date`~`due`)이 오늘을 품으면 강조 — 완료·취소는 지난 기록이라 제외합니다. */
  const todayFlag = !done && task.status !== "취소" && taskPeriodIncludesDay(task);
  return (
    <li
      data-task-row={task.id}
      {...dropAttrs}
      onContextMenu={onContextMenu}
      className={cn("group relative flex items-start gap-2", compact ? "py-1" : "py-1.5", className)}
      draggable={draggable}
      onDragStart={
        draggable
          ? (event) => {
              event.dataTransfer.setData("text/diary-task-order", task.id);
              event.dataTransfer.effectAllowed = "move";
              onDragStart?.();
            }
          : undefined
      }
      onDragOver={
        draggable
          ? (event) => {
              if (!event.dataTransfer.types.includes("text/diary-task-order")) return;
              event.preventDefault();
              onDragOver?.();
            }
          : undefined
      }
      onDrop={
        draggable
          ? (event) => {
              if (!event.dataTransfer.types.includes("text/diary-task-order")) return;
              event.preventDefault();
              onDrop?.();
            }
          : undefined
      }
      title={draggable ? "같은 날짜 안에서 끌어 순서 바꾸기" : undefined}
    >
      {selectSlot ?? (
        <button
          type="button"
          onClick={onToggle}
          aria-label={done ? "완료 취소" : inProgress ? "진행 중 · 눌러서 완료" : "완료"}
          data-on={done ? "true" : undefined}
          data-in-progress={inProgress ? "true" : undefined}
          className={cn(
            "chk mt-0.5 flex h-4 w-4 flex-none items-center justify-center rounded-[4px] border",
            done
              ? "border-sage-400 bg-sage-400 text-white"
              : inProgress
                ? "border-sky-500 bg-sky-50 text-sky-600"
                : "border-paper-400 hover:border-ink-600",
          )}
        >
          {done ? <CheckIcon size={10} /> : inProgress ? <PlayTriIcon size={9} /> : null}
        </button>
      )}
      {/* A124: 메모의 링크도 목록에서 바로 열리도록 바깥 상자를 <button>이 아닌 <div>로 둡니다.
          링크·버튼이 아닌 곳을 누르면 상세가 열립니다. */}
      <div
        className="min-w-0 flex-1 cursor-pointer"
        onClick={(event) => {
          const target = event.target as HTMLElement | null;
          if (target?.closest("a, button, input, textarea, select")) return;
          onOpen();
        }}
        onPointerDown={(event) => {
          const target = event.target as HTMLElement | null;
          if (target?.closest("a, [data-overdue-quick-actions]")) return;
          onPointerDragStart?.(event);
        }}
      >
        <button type="button" onClick={onOpen} className="block w-full text-left">
          <span className={cn("flex items-center gap-1 truncate text-[calc(15px*var(--fs))] text-ink-800", (done || task.status === "취소") && "text-ink-400 line-through")}>
            {task.urgent ? <FlagIcon size={11} className="flex-none text-rose-400" /> : null}
            <span className="truncate">{task.title}</span>
            <ReminderBell resource="projects" targetId={task.id} size={12} />
          </span>
        </button>
        {/* A5/A124: '기타' 의 줄바꿈·서식·부분 링크를 목록에서도 그대로 — 링크는 새 탭으로 열립니다. */}
        {!compact && task.memo ? (
          <RichText
            spans={task.memoRich}
            value={task.memo}
            className="mt-0.5 line-clamp-2 block text-[calc(14px*var(--fs))] leading-snug text-ink-400"
          />
        ) : null}
        {!compact ? (
          <span className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[calc(13px*var(--fs))] text-ink-400">
            {hideCategory ? null : (
              <span className={cn("chip py-0", categoryColor.toneOf(task.category, taskTone(task.category)).bg, categoryColor.toneOf(task.category, taskTone(task.category)).solidText)}>{task.category}</span>
            )}
            {/* A124: 우선순위 배지를 누르면 상세를 열지 않고 팝오버로 바로 바꿉니다. */}
            {priorityOf(task) !== "기타" ? <PriorityBadgePicker task={task} /> : null}
            {showProjectName ? <span className="truncate">{showProjectName}</span> : null}
            {period ? (
              <DateStampText
                text={period}
                iso={hasDday ? (taskDdayTarget(task) ?? task.date ?? task.due) : (task.date ?? task.due)}
                isToday={todayFlag}
                showDday={hasDday}
                badgeMode="dday"
                closed={done || task.status === "취소"}
              />
            ) : null}
            {badge ? (
              <span data-due-badge="true" className={cn("tabular-nums", overdue && "font-medium text-rose-500")}>
                <DateStampText text={badge} iso={task.due} isToday={!done && task.status !== "취소" && Boolean(task.due?.slice(0, 10) === today)} showDday={!done && task.status !== "취소"} badgeMode="dday" closed={done || task.status === "취소"} />
              </span>
            ) : null}
            {task.status === "대기 중" ? (
              <span className="chip bg-amber-100 text-amber-700">{task.waitFor ? `${task.waitFor} 대기` : "대기 중"}</span>
            ) : null}
            {task.status === "취소" ? (
              <span data-cancel-badge="true" className="rounded bg-ink-900/[0.12] px-1 text-[calc(11.5px*var(--fs))] font-semibold leading-[1.6] tracking-tight text-ink-800">
                취소
              </span>
            ) : null}
            {/* A122: 밀린 할 일은 편집창을 열지 않고 한 번에 오늘·내일로 미룹니다. */}
            {overdue && onMoveDate ? (
              <span className="inline-flex flex-none items-center gap-1" data-overdue-quick-actions="true">
                <button
                  type="button"
                  data-overdue-quick="today"
                  onClick={(event) => {
                    event.stopPropagation();
                    onMoveDate(today);
                  }}
                  className="rounded-full border border-paper-300 bg-white px-1.5 py-[1px] text-[calc(11.5px*var(--fs))] font-medium leading-[1.5] text-ink-600 transition hover:border-ink-500 hover:text-ink-900"
                >
                  오늘
                </button>
                <button
                  type="button"
                  data-overdue-quick="tomorrow"
                  onClick={(event) => {
                    event.stopPropagation();
                    onMoveDate(addDaysISO(today, 1));
                  }}
                  className="rounded-full border border-paper-300 bg-white px-1.5 py-[1px] text-[calc(11.5px*var(--fs))] font-medium leading-[1.5] text-ink-600 transition hover:border-ink-500 hover:text-ink-900"
                >
                  내일
                </button>
              </span>
            ) : null}
          </span>
        ) : null}
      </div>
      {trailing}
    </li>
  );
}
