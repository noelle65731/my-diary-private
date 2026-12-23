"use client";

import { useEffect, useMemo, useRef } from "react";
import { useData } from "@/state/store";
import { useSettings, type Settings } from "@/state/settings";
import { extractJsonFence } from "@/lib/reminders";
import { todayISO } from "@/lib/date";

const SETTINGS_PAGE_TITLE = "[설정목록]";

interface StoredSettingsPayload {
  version: 1;
  updatedAt: string;
  settings: Partial<Settings>;
}

/**
 * Pick all cross-device settings (excluding device-local ones).
 * A104(C): 레거시 키(`allDayCollapse`·`projectCompletedPreview`·`hiddenCategories`의 `life` 옛 루틴 분류)는
 * 여기서 빠지므로 다음 저장부터 노션 [설정목록] JSON에서도 사라집니다. 화면 밝기는 기기별 값이라 뺍니다.
 */
function pickSyncable(settings: Settings): Partial<Settings> {
  const { fontSize: _f, density: _d, appearance: _a, ...rest } = settings;
  void _f;
  void _d;
  void _a;
  const legacyHidden = rest.hiddenCategories.filter((name) => name !== "life");
  const { allDayCollapse: _x, projectCompletedPreview: _y, ...clean } = rest as Partial<Settings> & {
    allDayCollapse?: unknown;
    projectCompletedPreview?: unknown;
  };
  void _x;
  void _y;
  return {
    ...clean,
    hiddenCategories: legacyHidden,
    customArchiveKinds: Array.isArray(rest.customArchiveKinds) ? rest.customArchiveKinds : [],
  };
}

function serializeSettingsBody(settings: Settings): string {
  const payload: StoredSettingsPayload = {
    version: 1,
    updatedAt: new Date().toISOString(),
    settings: pickSyncable(settings),
  };
  return [
    "이 페이지는 다이어리 앱이 PC·모바일·아이패드 설정을 동기화하기 위해 자동 관리합니다. 직접 삭제하지 마세요.",
    "",
    "```json",
    JSON.stringify(payload, null, 2),
    "```",
  ].join("\n");
}

/**
 * Syncs Settings across PC / iPhone / iPad via a hidden `[설정목록]` page
 * in the Notion Calendar DB (100% free, zero extra DBs).
 */
export function SettingsSyncBridge() {
  const { data, create, fetchBody, saveBody, demo, status } = useData();
  const { settings, applyRemote, revision } = useSettings();

  const authenticated = status?.authenticated === true && !demo;
  const loadedRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSavedRevRef = useRef(0);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const settingsPageId = useMemo(() => {
    const found = data.calendar.find((item) => !item.trash && item.title === SETTINGS_PAGE_TITLE);
    return found?.id ?? null;
  }, [data.calendar]);

  const pageIdRef = useRef<string | null>(settingsPageId);
  pageIdRef.current = settingsPageId;

  // 1. Hydrate from Notion once authenticated & calendar loaded
  useEffect(() => {
    if (!authenticated || !settingsPageId || loadedRef.current) return;
    loadedRef.current = true;
    void fetchBody("calendar", settingsPageId).then((payload) => {
      if (!payload?.text) return;
      const parsed = extractJsonFence<StoredSettingsPayload>(payload.text);
      if (parsed?.settings && typeof parsed.settings === "object") {
        // A104(C): 레거시 키와 옛 루틴 분류 `life`는 원격에서 읽을 때도 버립니다.
        const { allDayCollapse: _a, projectCompletedPreview: _b, ...remote } = parsed.settings as Partial<Settings> & {
          allDayCollapse?: unknown;
          projectCompletedPreview?: unknown;
        };
        void _a;
        void _b;
        const cleaned: Partial<Settings> = {
          ...remote,
          ...(Array.isArray(remote.hiddenCategories)
            ? { hiddenCategories: remote.hiddenCategories.filter((name) => name !== "life") }
            : {}),
        };
        applyRemote(cleaned);
      }
    });
  }, [applyRemote, authenticated, fetchBody, settingsPageId]);

  // 2. Save to Notion whenever the user changes a setting locally
  useEffect(() => {
    if (!authenticated || revision === 0 || revision === lastSavedRevRef.current) return;
    lastSavedRevRef.current = revision;

    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      void (async () => {
        let pageId = pageIdRef.current;
        if (!pageId) {
          const created = await create(
            "calendar",
            {
              title: SETTINGS_PAGE_TITLE,
              kind: "월간 메모",
              category: "개인",
              /* A92: 시스템 페이지의 날짜는 한국 날짜 기준 — 예전에는 UTC 라 새벽에 어제 날짜가 찍혔습니다. */
              date: todayISO(),
              hidden: true,
              memo: "시스템 자동 관리 (PC·모바일 설정 동기화)",
            },
            { silent: true, skipHistory: true },
          );
          pageId = created?.id ?? null;
          pageIdRef.current = pageId;
        }
        if (pageId) {
          await saveBody("calendar", pageId, serializeSettingsBody(settingsRef.current), { silent: true });
        }
      })();
    }, 600);
  }, [authenticated, create, revision, saveBody]);

  return null;
}
