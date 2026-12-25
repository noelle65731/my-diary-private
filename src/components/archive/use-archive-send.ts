"use client";

/**
 * A51/A117: 아카이브 메모를 다이어리로 보내기.
 *
 * 카드 메뉴나 상세 화면의 단추를 누르면 곧바로 만들지 않고 **확인 단계**를 거칩니다(D12).
 * 확인하면 그 메모를 `프로젝트 · 할 일`의 할 일로, 또는 캘린더의 일정으로 만듭니다.
 * 메모는 그대로 두고 새 항목을 하나 더 만드는 방식이라, 보낸 뒤에도 원래 기록은 아카이브에 남습니다.
 */

import { useCallback, useState } from "react";
import { useData } from "@/state/store";
import { useUi } from "@/state/ui";
import { todayISO } from "@/lib/date";
import { plainBodyText } from "@/lib/archive-card";
import type { ArchiveEntry } from "@/lib/types";

export type ArchiveSendKind = "task" | "event";
export interface ArchiveSendPending {
  kind: ArchiveSendKind;
  item: ArchiveEntry;
}
/** A118: 확인 모달에서 제목·분류·날짜를 간단히 고쳐 보낼 수 있습니다. */
export interface ArchiveSendOverrides {
  title?: string;
  category?: string;
  date?: string;
}

export function archiveSendTitle(item: ArchiveEntry): string {
  const title = (item.title ?? "").trim();
  if (title) return title;
  const text = plainBodyText(item.body);
  return text ? text.slice(0, 40) : "아카이브 메모";
}

export function archiveSendMemo(item: ArchiveEntry): string {
  const text = plainBodyText(item.body);
  return text.slice(0, 500);
}

export function useArchiveSend() {
  const { create } = useData();
  const { notify } = useUi();
  const [pending, setPending] = useState<ArchiveSendPending | null>(null);

  const toTask = useCallback((item: ArchiveEntry) => setPending({ kind: "task", item }), []);
  const toEvent = useCallback((item: ArchiveEntry) => setPending({ kind: "event", item }), []);
  const cancel = useCallback(() => setPending(null), []);

  const confirm = useCallback(
    async (overrides?: ArchiveSendOverrides) => {
      if (!pending) return;
      const { kind, item } = pending;
      setPending(null);
      const title = (overrides?.title ?? "").trim() || archiveSendTitle(item);
      const category = overrides?.category || "개인";
      const date = overrides?.date || item.date || todayISO();
      if (kind === "task") {
        const created = await create("projects", {
          title,
          kind: "할 일",
          category,
          date,
          memo: archiveSendMemo(item),
        });
        if (created) notify("할 일로 보냈습니다 · 프로젝트 탭", "success");
        return;
      }
      const created = await create("calendar", {
        title,
        kind: "일정",
        category,
        date,
        memo: archiveSendMemo(item),
      });
      if (created) notify("일정으로 보냈습니다 · 캘린더", "success");
    },
    [pending, create, notify],
  );

  return { toTask, toEvent, pending, confirm, cancel };
}
