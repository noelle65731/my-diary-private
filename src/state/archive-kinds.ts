"use client";

/**
 * A104: 아카이브 분류(유형) 하나의 목록 — 앱 전체(아카이브 탭·편집·상세·빠른 메모·설정)가 같이 씁니다.
 *
 * 노션 `아카이브` DB의 `유형` 은 이미 select 속성이라 DB를 바꾸지 않고 새 분류 이름을 그대로
 * 저장할 수 있습니다. 기본 5종(메모·책·영화·레퍼런스·읽을거리) 뒤에
 *  ① 사용자가 새로 만든 분류(설정 `customArchiveKinds` — 노션 [설정목록]으로 동기화)
 *  ② 실제 기록이 이미 쓰고 있는 분류(다른 기기·노션에서 붙여넣은 이름도 자동으로 보임)
 * 를 합쳐 보여 줍니다.
 */

import { useCallback, useMemo } from "react";
import { ARCHIVE_KINDS } from "@/lib/types";
import { pushToast } from "@/lib/toast-bus";
import { useSettings } from "@/state/settings";
import { useData } from "@/state/store";

export function mergeArchiveKinds(custom: string[] = [], used: string[] = []): string[] {
  const out: string[] = [];
  const add = (name: string | null | undefined) => {
    const clean = (name ?? "").trim();
    if (!clean || out.includes(clean)) return;
    out.push(clean);
  };
  for (const base of ARCHIVE_KINDS) add(base);
  for (const name of custom) add(name);
  for (const name of [...used].sort((a, b) => a.localeCompare(b, "ko"))) add(name);
  return out;
}

export function cleanArchiveKind(name: string): string {
  return name.trim().replace(/^#+/, "").trim().slice(0, 14);
}

export function useArchiveKinds(): {
  kinds: string[];
  addKind: (name: string) => string | null;
  removeKind: (name: string) => void;
} {
  const { settings, set } = useSettings();
  const { data } = useData();
  const custom = settings.customArchiveKinds ?? [];

  const kinds = useMemo(() => {
    const used: string[] = [];
    for (const item of data.archive) {
      if (!item.trash && item.kind) used.push(item.kind);
    }
    return mergeArchiveKinds(custom, used);
  }, [custom, data.archive]);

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

  return { kinds, addKind, removeKind };
}
