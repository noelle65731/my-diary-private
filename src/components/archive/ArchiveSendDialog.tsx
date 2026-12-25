"use client";

import { useEffect, useState } from "react";
import { Modal } from "@/components/common/primitives";
import { useCategoryOptions } from "@/state/categories";
import { formatDotDate, todayISO } from "@/lib/date";
import { ListIcon, CalendarIcon } from "@/components/icons";
import {
  archiveSendMemo,
  archiveSendTitle,
  type ArchiveSendOverrides,
  type ArchiveSendPending,
} from "@/components/archive/use-archive-send";

/**
 * A117(D12): 아카이브 메모를 할 일·일정으로 보내기 전에 한 번 확인합니다.
 * A118: 확인 단계에서 제목·분류·날짜를 간단히 고칠 수 있습니다.
 */
export function ArchiveSendDialog({
  pending,
  busy,
  onConfirm,
  onCancel,
}: {
  pending: ArchiveSendPending | null;
  busy?: boolean;
  onConfirm: (overrides: ArchiveSendOverrides) => void;
  onCancel: () => void;
}) {
  const categories = useCategoryOptions();
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("개인");
  const [date, setDate] = useState("");

  useEffect(() => {
    if (!pending) return;
    setTitle(archiveSendTitle(pending.item));
    setCategory("개인");
    setDate(pending.item.date ?? todayISO());
  }, [pending]);

  if (!pending) return null;
  const isTask = pending.kind === "task";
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
          <div className="min-w-0 flex-1 space-y-2">
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              aria-label="보낼 제목"
              placeholder="제목"
              className="w-full rounded-lg border border-paper-300 bg-white px-2 py-1.5 text-[calc(15px*var(--fs))] font-semibold text-ink-900 outline-none focus:border-ink-500"
            />
            <div className="grid grid-cols-2 gap-2">
              <label className="flex items-center justify-between gap-1.5 rounded-lg border border-paper-300 bg-white px-2 py-1.5 text-[calc(12.5px*var(--fs))]">
                <span className="flex-none whitespace-nowrap text-ink-500">분류</span>
                <select
                  value={category}
                  onChange={(event) => setCategory(event.target.value)}
                  aria-label="보낼 분류"
                  className="min-w-0 bg-transparent font-semibold text-ink-900 outline-none"
                >
                  {[...new Set([category, ...categories])].map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center justify-between gap-1.5 rounded-lg border border-paper-300 bg-white px-2 py-1.5 text-[calc(12.5px*var(--fs))]">
                <span className="flex-none whitespace-nowrap text-ink-500">날짜</span>
                <input
                  type="date"
                  value={date}
                  onChange={(event) => setDate(event.target.value)}
                  aria-label="보낼 날짜"
                  className="min-w-0 bg-transparent text-[calc(12px*var(--fs))] font-semibold tabular-nums text-ink-900 outline-none"
                />
              </label>
            </div>
            <p className="text-[calc(12px*var(--fs))] text-ink-400">
              {formatDotDate(date)} · {isTask ? "할 일" : "일정"}
            </p>
            {memo ? (
              <p className="line-clamp-3 break-words text-[calc(13px*var(--fs))] text-ink-600">{memo}</p>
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
            disabled={busy || !title.trim()}
            onClick={() => onConfirm({ title: title.trim(), category, date })}
            className="btn-primary btn-sm disabled:opacity-40"
          >
            {busy ? "보내는 중…" : isTask ? "할 일로 보내기" : "일정으로 보내기"}
          </button>
        </div>
      </div>
    </Modal>
  );
}
