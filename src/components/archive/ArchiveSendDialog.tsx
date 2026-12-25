"use client";

import { Modal } from "@/components/common/primitives";
import { formatFullKo, todayISO } from "@/lib/date";
import { ListIcon, CalendarIcon } from "@/components/icons";
import { archiveSendMemo, archiveSendTitle, type ArchiveSendPending } from "@/components/archive/use-archive-send";

/** A117(D12): 아카이브 메모를 할 일·일정으로 보내기 전에 한 번 확인합니다. */
export function ArchiveSendDialog({
  pending,
  busy,
  onConfirm,
  onCancel,
}: {
  pending: ArchiveSendPending | null;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!pending) return null;
  const isTask = pending.kind === "task";
  const date = pending.item.date ?? todayISO();
  const memo = archiveSendMemo(pending.item);
  return (
    <Modal
      open
      onClose={onCancel}
      title={isTask ? "할 일로 보내기" : "일정으로 보내기"}
      subtitle="확인 후 새 항목을 만듭니다"
      size="sm"
    >
      <div className="space-y-3" data-archive-send-dialog={pending.kind}>
        <div className="flex items-start gap-2 rounded-xl border border-paper-300 bg-paper-50 px-3 py-2.5">
          {isTask ? (
            <ListIcon size={14} className="mt-0.5 flex-none text-ink-400" />
          ) : (
            <CalendarIcon size={14} className="mt-0.5 flex-none text-ink-400" />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-[calc(15px*var(--fs))] font-semibold text-ink-900">{archiveSendTitle(pending.item)}</p>
            <p className="mt-0.5 text-[calc(13px*var(--fs))] text-ink-500">
              {formatFullKo(date)} · 개인 · {isTask ? "할 일" : "일정"}
            </p>
            {memo ? (
              <p className="mt-1 line-clamp-3 break-words text-[calc(13px*var(--fs))] text-ink-600">{memo}</p>
            ) : null}
          </div>
        </div>
        <p className="text-[calc(13px*var(--fs))] text-ink-500">
          보내면 {isTask ? "프로젝트 탭의 할 일" : "캘린더의 일정"} 하나가 새로 생기고, 원래 메모는 아카이브에 그대로 남습니다.
        </p>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" onClick={onCancel} className="btn-outline btn-sm">
            취소
          </button>
          <button
            type="button"
            data-archive-send-confirm
            disabled={busy}
            onClick={onConfirm}
            className="btn-primary btn-sm disabled:opacity-40"
          >
            {busy ? "보내는 중…" : isTask ? "할 일로 보내기" : "일정으로 보내기"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
