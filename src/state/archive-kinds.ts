"use client";

/**
 * A104: 아카이브 분류(유형) 하나의 목록 — 앱 전체(아카이브 탭·편집·상세·빠른 메모·설정)가 같이 씁니다.
 *
 * 노션 `아카이브` DB의 `유형` 은 이미 select 속성이라 DB를 바꾸지 않고 새 분류 이름을 그대로
 * 저장할 수 있습니다. 기본 5종(메모·책·영화·레퍼런스·읽을거리) 뒤에
 *  ① 사용자가 새로 만든 분류(설정 `customArchiveKinds` — 노션 [설정목록]으로 동기화)
 *  ② 실제 기록이 이미 쓰고 있는 분류(다른 기기·노션에서 붙여넣은 이름도 자동으로 보임)
 * 를 합쳐 보여 줍니다.
 *
 * A125: 사용자가 정한 분류 순서(설정 `archiveKindOrder` — 노션 [설정목록]으로 동기화)를
 * `mergeArchiveKinds(custom, used, order)`로 얹어, 아카이브 탭·편집·상세·빠른 메모·설정이
 * 모두 같은 순서를 쓰게 합니다.
 */

import { useCallback, useMemo } from "react";
import { ARCHIVE_KINDS } from "@/lib/types";
import { pushToast } from "@/lib/toast-bus";
import { useSettings } from "@/state/settings";
import { useData } from "@/state/store";
import {
  cleanArchiveKind,
  isDefaultArchiveKindOrder,
  mergeArchiveKinds,
  normalizeArchiveKindOrder,
} from "@/lib/archive-kind-order";

export { cleanArchiveKind, mergeArchiveKinds, normalizeArchiveKindOrder } from "@/lib/archive-kind-order";

export function useArchiveKinds(): {
  kinds: string[];
  addKind: (name: string) => string | null;
  removeKind: (name: string) => void;
  /** A125: 분류 순서를 저장합니다. 기본 순서와 같으면 archiveKindOrder를 `[]`로 비웁니다. */
  reorderKinds: (nextOrder: string[], options?: { silent?: boolean }) => void;
  /** A125: 분류 순서를 기본 순서로 되돌립니다(archiveKindOrder → `[]`). */
  resetKindOrder: (options?: { silent?: boolean }) => void;
} {
  const { settings, set } = useSettings();
  const { data } = useData();
  const custom = settings.customArchiveKinds ?? [];
  const order = settings.archiveKindOrder ?? [];

  const used = useMemo(() => {
    const list: string[] = [];
    for (const item of data.archive) {
      if (!item.trash && item.kind) list.push(item.kind);
    }
    return list;
  }, [data.archive]);

  const kinds = useMemo(() => mergeArchiveKinds(custom, used, order), [custom, used, order]);

  const addKind = useCallback(
    (name: string): string | null => {
      const clean = cleanArchiveKind(name);
      if (!clean) return null;
      if (ARCHIVE_KINDS.includes(clean)) {
        pushToast(`기본 분류 '${clean}'가 이미 있습니다`);
        return clean;
      }
      if (custom.includes(clean)) {
        pushToast(`'${clean}' 분류가 이미 있습니다`);
        return clean;
      }
      pushToast(`'${clean}' 분류를 더했습니다`, "success");
      set("customArchiveKinds", [...custom, clean]);
      return clean;
    },
    [custom, set],
  );

  const removeKind = useCallback(
    (name: string) => {
      if (!custom.includes(name)) return;
      pushToast(`'${name}' 분류를 목록에서 뺐습니다 (기록에 쓰인 분류는 남아 있습니다)`);
      set(
        "customArchiveKinds",
        custom.filter((item) => item !== name),
      );
    },
    [custom, set],
  );

  const reorderKinds = useCallback(
    (nextOrder: string[], options?: { silent?: boolean }) => {
      const clean = normalizeArchiveKindOrder(nextOrder);
      /* A125: 새 분류가 생겨도 맨 뒤에 자연스럽게 붙도록, 기본 순서와 같으면 빈 배열로 둡니다. */
      set("archiveKindOrder", isDefaultArchiveKindOrder(clean, custom, used) ? [] : clean);
      if (!options?.silent) pushToast("분류 순서를 저장했습니다", "success");
    },
    [custom, used, set],
  );

  const resetKindOrder = useCallback(
    (options?: { silent?: boolean }) => {
      set("archiveKindOrder", []);
      if (!options?.silent) pushToast("분류 순서를 기본 순서로 되돌렸습니다");
    },
    [set],
  );

  return { kinds, addKind, removeKind, reorderKinds, resetKindOrder };
}
