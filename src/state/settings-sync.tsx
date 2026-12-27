"use client";

import { useCallback, useEffect, useMemo, useRef } from "react";
import { useData } from "@/state/store";
import { useSettings, type Settings } from "@/state/settings";
import { extractJsonFence } from "@/lib/reminders";
import { todayISO } from "@/lib/date";
import { pickSyncableSettings, readRemoteSettings, syncableSettingsSignature } from "@/lib/settings-sync";
import { findSystemPage, SETTINGS_PAGE_TITLE } from "@/lib/system-pages";
import { kvSignature, normalizeKv, pickSyncedKv, planKvApply, type KvMap } from "@/lib/synced-kv";

interface StoredSettingsPayload {
  version: 1;
  updatedAt: string;
  settings: Partial<Settings>;
  /** A135(S-04): 기기 간 공유 KV(순서·레이아웃·템플릿 등) — `SYNCED_KV_KEYS` 만 담깁니다. */
  kv?: Record<string, string>;
}

/** 하이드레이션(원격 읽기) 재시도 횟수·간격. */
const HYDRATE_RETRY_LIMIT = 3;
const HYDRATE_RETRY_DELAY_MS = 4000;
/** KV 폴링 간격 — localStorage 에 저장되는 다른 키 변경을 감지해 미러링합니다. */
const KV_POLL_MS = 1500;
/** 원격 KV 를 반영한 직후 한 번만 새로고침(같은 세션에서 반복 새로고침 방지). */
const KV_RELOAD_MARK = "my-diary-kv-reload-at";
const KV_RELOAD_GUARD_MS = 10_000;

/**
 * Pick all cross-device settings (excluding device-local ones).
 * A104(C): 레거시 키(`allDayCollapse`·`projectCompletedPreview`·`hiddenCategories`의 `life` 옛 루틴 분류)는
 * 여기서 빠지므로 다음 저장부터 노션 [설정목록] JSON에서도 사라집니다. 화면 밝기는 기기별 값이라 뺍니다.
 */
function pickSyncable(settings: Settings): Partial<Settings> {
  return pickSyncableSettings(settings as unknown as Record<string, unknown>) as Partial<Settings>;
}

function serializeSettingsBody(settings: Settings, kv: KvMap): string {
  const payload: StoredSettingsPayload = {
    version: 1,
    updatedAt: new Date().toISOString(),
    settings: pickSyncable(settings),
    ...(Object.keys(kv).length > 0 ? { kv } : {}),
  };
  return [
    "이 페이지는 다이어리 앱이 PC·모바일·아이패드 설정을 동기화하기 위해 자동 관리합니다. 직접 삭제하지 마세요.",
    "",
    "```json",
    JSON.stringify(payload, null, 2),
    "```",
  ].join("\n");
}

function readLocalKv(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeLocalKv(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    /* 저장 공간이 없으면 다음 로드에 다시 시도합니다. */
  }
}

/** 설정 + KV 를 합친 동기화 서명 — 같으면 노션에 쓰지 않습니다. */
export function combinedSyncSignature(settings: Record<string, unknown>, kv: KvMap): string {
  return JSON.stringify({ s: syncableSettingsSignature(settings), k: JSON.parse(kvSignature(kv)) as unknown });
}

/**
 * Syncs Settings across PC / iPhone / iPad via a hidden `[설정목록]` page
 * in the Notion Calendar DB (100% free, zero extra DBs).
 *
 * A135:
 *  - C-01/S-01: 공용 resolver 로 같은 제목 페이지가 여럿이면 **유효 JSON 우선 + 최신 `updatedAt`** 선택(중복 경고).
 *  - C-05: 원격 읽기(하이드레이션)가 끝나기 전에는 저장을 보류하고, 응답이 늦게 와도
 *    사용자가 이미 바꾼 설정(`revision > 0`)은 원격 값으로 덮어쓰지 않습니다. 읽기 실패는 재시도합니다.
 *  - S-04/W-11: `SYNCED_KV_KEYS`(순서·레이아웃·템플릿 등 25개 KV)를 payload `kv` 섹션으로 미러링합니다.
 *  - U-23: 언마운트 시 타이머를 정리합니다.
 */
export function SettingsSyncBridge() {
  const { data, create, fetchBody, saveBody, demo, status, loading } = useData();
  const { settings, applyRemote, revision } = useSettings();

  const authenticated = status?.authenticated === true && !demo;
  /** 원격 읽기가 성공해 기준선(baseline)이 잡혔는지. */
  const remoteLoadedRef = useRef(false);
  /** 읽기 시도가 끝났는지(성공·포기 모두) — 이 전에는 저장을 보류합니다(C-05). */
  const hydratedRef = useRef(false);
  const hydrateAttemptsRef = useRef(0);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastSavedRevRef = useRef(0);
  const revisionRef = useRef(revision);
  revisionRef.current = revision;
  /** 직전에 노션으로 보낸(또는 원격에서 읽은 기준선) 서명. */
  const lastSentSignatureRef = useRef<string | null>(null);
  const lastAttemptAtRef = useRef(0);
  const savingRef = useRef(false);
  const awaitingBaselineRef = useRef(false);
  /** 마지막으로 알고 있는 원격 KV. */
  const remoteKvRef = useRef<KvMap>({});
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  /**
   * A135(C-01 · S-01): `[설정목록]` 후보 — 휴지통 제외, 최신 `updatedAt` 우선으로 정렬.
   * 같은 제목이 2개 이상이면 공용 resolver 가 경고를 남깁니다(선택은 아래에서 유효 JSON 우선으로).
   */
  const settingsCandidates = useMemo(
    () => findSystemPage(data.calendar, SETTINGS_PAGE_TITLE).candidates,
    [data.calendar],
  );
  const candidatesRef = useRef(settingsCandidates);
  candidatesRef.current = settingsCandidates;

  const pageIdRef = useRef<string | null>(settingsCandidates[0]?.id ?? null);
  pageIdRef.current = settingsCandidates[0]?.id ?? null;

  /** 지금 로컬 상태(설정 + KV)의 동기화 서명. */
  const currentSignature = useCallback(
    () => combinedSyncSignature(settingsRef.current as unknown as Record<string, unknown>, pickSyncedKv(readLocalKv)),
    [],
  );

  /** 노션 `[설정목록]` 본문 쓰기 — 보류 중인 저장이 있으면 한 번만 실행합니다. */
  const flushSave = useCallback(async () => {
    if (!authenticated || !hydratedRef.current || savingRef.current) return;
    const signature = currentSignature();
    if (signature === lastSentSignatureRef.current) return;
    savingRef.current = true;
    lastAttemptAtRef.current = Date.now();
    try {
      const kvNow = pickSyncedKv(readLocalKv);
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
      if (!pageId) return;
      await saveBody("calendar", pageId, serializeSettingsBody(settingsRef.current, kvNow), { silent: true });
      lastSentSignatureRef.current = signature;
      remoteKvRef.current = kvNow;
    } finally {
      savingRef.current = false;
    }
  }, [authenticated, create, currentSignature, saveBody]);

  const flushSaveRef = useRef(flushSave);
  flushSaveRef.current = flushSave;

  /** 저장 예약(600ms 디바운스). 하이드레이션 전에는 아무것도 하지 않습니다(C-05). */
  const scheduleSave = useCallback(() => {
    if (!authenticated || !hydratedRef.current) return;
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      void flushSaveRef.current();
    }, 600);
  }, [authenticated]);
  const scheduleSaveRef = useRef(scheduleSave);
  scheduleSaveRef.current = scheduleSave;

  // 1. Hydrate from Notion once authenticated & calendar loaded (A135: 유효 JSON 우선 + 재시도)
  useEffect(() => {
    if (!authenticated || settingsCandidates.length === 0 || remoteLoadedRef.current) return;
    let cancelled = false;

    const attempt = async () => {
      if (cancelled || remoteLoadedRef.current) return;
      hydrateAttemptsRef.current += 1;
      /* A135(C-01): 중복이면 경고 로그 — 어떤 페이지를 쓰는지 남깁니다. */
      const candidates = candidatesRef.current;
      if (candidates.length > 1) {
        console.warn(
          `[settings-sync] 중복 "${SETTINGS_PAGE_TITLE}" 페이지 ${candidates.length}개 감지 — 유효 JSON 우선·최신 페이지를 고릅니다. (${candidates
            .map((item) => item.id)
            .join(", ")})`,
        );
      }
      let chosen: { id: string; parsed: StoredSettingsPayload } | null = null;
      for (const candidate of candidates) {
        const payload = await fetchBody("calendar", candidate.id);
        if (cancelled) return;
        if (!payload?.text) continue;
        const parsed = extractJsonFence<StoredSettingsPayload>(payload.text);
        if (parsed?.settings && typeof parsed.settings === "object") {
          chosen = { id: candidate.id, parsed };
          break;
        }
      }
      if (cancelled) return;
      if (!chosen) {
        /* 읽기 실패 — 잠시 뒤 다시 시도(최대 HYDRATE_RETRY_LIMIT 번). 그래도 안 되면 저장을 열어 페이지를 복구합니다. */
        if (hydrateAttemptsRef.current < HYDRATE_RETRY_LIMIT) {
          if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
          retryTimerRef.current = setTimeout(() => {
            retryTimerRef.current = null;
            void attempt();
          }, HYDRATE_RETRY_DELAY_MS);
          return;
        }
        console.warn(`[settings-sync] "${SETTINGS_PAGE_TITLE}" 본문을 읽지 못해 이 기기 설정을 먼저 저장합니다.`);
        hydratedRef.current = true;
        lastSentSignatureRef.current = null;
        scheduleSaveRef.current();
        return;
      }

      remoteLoadedRef.current = true;
      hydratedRef.current = true;
      pageIdRef.current = chosen.id;
      const parsed = chosen.parsed;
      const remoteKv = normalizeKv(parsed.kv);
      remoteKvRef.current = remoteKv;

      /* A135(S-04): 원격 KV 를 이 기기에 적용 — 다른 키만 덮어씁니다. */
      const { apply, changed } = planKvApply(parsed.kv, readLocalKv);
      for (const [key, value] of apply) writeLocalKv(key, value);

      /* A135(C-05): 사용자가 이미 로컬에서 바꿨으면(revision > 0) 원격으로 덮지 않습니다. */
      if (revisionRef.current === 0) {
        const remoteRaw = parsed.settings as Partial<Settings> & { allDayCollapse?: unknown; projectCompletedPreview?: unknown };
        const cleaned = readRemoteSettings(remoteRaw) as Partial<Settings>;
        if (!("archiveKindOrder" in remoteRaw)) delete cleaned.archiveKindOrder;
        applyRemote(cleaned);
        awaitingBaselineRef.current = true;
      } else {
        /* 로컬 변경이 우선 — 기준선을 비워 지금 로컬 상태가 노션으로 저장되게 합니다. */
        lastSentSignatureRef.current = null;
        scheduleSaveRef.current();
      }

      /* 원격 KV 가 이 기기의 값을 바꿨으면 화면 상태를 다시 읽도록 한 번 새로고침합니다(같은 세션에서는 1회). */
      if (changed.length > 0) {
        let recent = 0;
        try {
          recent = Number(window.sessionStorage.getItem(KV_RELOAD_MARK) ?? 0);
        } catch {
          recent = 0;
        }
        if (Date.now() - recent > KV_RELOAD_GUARD_MS) {
          try {
            window.sessionStorage.setItem(KV_RELOAD_MARK, String(Date.now()));
          } catch {
            /* ignore */
          }
          window.location.reload();
        }
      }
    };

    void attempt();
    return () => {
      cancelled = true;
    };
  }, [applyRemote, authenticated, fetchBody, settingsCandidates]);

  // 1-b. A119/A135: 원격 설정을 막 반영했으면 그 시점의 동기화 값을 기준선으로 기억하고,
  //      로컬 KV 가 원격과 다르면(예: 원격에 아직 kv 섹션이 없는 구버전 페이로드) 저장을 예약합니다.
  useEffect(() => {
    if (!awaitingBaselineRef.current) return;
    awaitingBaselineRef.current = false;
    const baseline = combinedSyncSignature(settings as unknown as Record<string, unknown>, remoteKvRef.current);
    lastSentSignatureRef.current = baseline;
    if (currentSignature() !== baseline) scheduleSaveRef.current();
  }, [settings, currentSignature]);

  // 1-c. 아직 `[설정목록]` 페이지가 없는 첫 사용 — 읽을 원격이 없으니 로컬 KV·변경이 있으면 첫 저장으로 페이지를 만듭니다.
  useEffect(() => {
    if (!authenticated || loading || remoteLoadedRef.current) return;
    if (settingsCandidates.length > 0) return;
    hydratedRef.current = true;
    remoteLoadedRef.current = true;
    lastSentSignatureRef.current = combinedSyncSignature(settingsRef.current as unknown as Record<string, unknown>, {});
    if (currentSignature() !== lastSentSignatureRef.current) scheduleSaveRef.current();
  }, [authenticated, currentSignature, loading, settingsCandidates]);

  // 2. 사용자가 설정을 바꾸면 저장 — 하이드레이션이 끝난 뒤에만(C-05).
  useEffect(() => {
    if (!authenticated || revision === 0 || revision === lastSavedRevRef.current) return;
    lastSavedRevRef.current = revision;
    if (!hydratedRef.current) return;
    scheduleSave();
  }, [authenticated, revision, scheduleSave]);

  // 3. A135(S-04): localStorage KV 변경 감지(폴링 + 포커스) → 설정 payload 의 `kv` 섹션으로 미러링.
  useEffect(() => {
    if (!authenticated) return;
    const check = () => {
      if (!hydratedRef.current || awaitingBaselineRef.current || savingRef.current) return;
      const signature = currentSignature();
      if (signature === lastSentSignatureRef.current) return;
      if (Date.now() - lastAttemptAtRef.current < 2500) return;
      scheduleSaveRef.current();
    };
    const timer = setInterval(check, KV_POLL_MS);
    window.addEventListener("focus", check);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", check);
    };
  }, [authenticated, currentSignature]);

  // 4. U-23: 언마운트 시 타이머 정리 — 예약된 저장이 남아 있으면 마지막으로 한 번 흘려보냅니다.
  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
        void flushSaveRef.current();
      }
      if (retryTimerRef.current) {
        clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
    };
  }, []);

  return null;
}
