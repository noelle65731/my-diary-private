"use client";

import { useEffect, useMemo, useRef } from "react";
import { useData } from "@/state/store";
import { useSettings, type Settings } from "@/state/settings";
import { extractJsonFence } from "@/lib/reminders";
import { todayISO } from "@/lib/date";
import { pickSyncableSettings, syncableSettingsSignature } from "@/lib/settings-sync";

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
  return pickSyncableSettings(settings as unknown as Record<string, unknown>) as Partial<Settings>;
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
  /** A119: 직전에 노션으로 보낸 동기화 값의 서명 — 같으면 API 쓰기를 건너뜁니다. */
  const lastSentSignatureRef = useRef<string | null>(null);
  /** 원격 설정을 막 반영한 직후 한 번, 그 값을 기준선(서명)으로 삼기 위한 표시. */
  const awaitingBaselineRef = useRef(false);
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
        awaitingBaselineRef.current = true;
      }
    });
  }, [applyRemote, authenticated, fetchBody, settingsPageId]);

  // 1-b. A119: 원격 설정을 막 반영했으면 그 시점의 동기화 값을 기준선으로 기억합니다.
  useEffect(() => {
    if (!awaitingBaselineRef.current) return;
    awaitingBaselineRef.current = false;
    lastSentSignatureRef.current = syncableSettingsSignature(settings as unknown as Record<string, unknown>);
  }, [settings]);

  // 2. Save to Notion whenever the user changes a setting locally
  useEffect(() => {
    if (!authenticated || revision === 0 || revision === lastSavedRevRef.current) return;
    lastSavedRevRef.current = revision;

    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      void (async () => {
        const signature = syncableSettingsSignature(settingsRef.current as unknown as Record<string, unknown>);
        /* A119: 밝기·글자 크기·밀도처럼 기기별 값만 바뀌었으면 동기화 페이로드가 같습니다 → 노션 쓰기 생략 */
        if (signature === lastSentSignatureRef.current) return;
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
          lastSentSignatureRef.current = signature;
        }
      })();
    }, 600);
  }, [authenticated, create, revision, saveBody]);

  return null;
}
