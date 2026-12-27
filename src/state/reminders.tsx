"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useData } from "@/state/store";
import { useUi } from "@/state/ui";
import {
  REMINDERS_PAGE_TITLE,
  addMinutesKST,
  formatRemindAt,
  isDeletedReminder,
  mergeForWrite,
  mergeFromServer,
  nowKST,
  parseReminderState,
  serializeStateBody,
  tombstoneReminder,
  type ReminderItem,
  type ReminderTargetResource,
} from "@/lib/reminders";
import { uid } from "@/lib/utils";
import { todayISO } from "@/lib/date";
import { findSystemPage } from "@/lib/system-pages";

const STORAGE_KEY = "my-diary:reminders:v1";

function readLocal(): ReminderItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as ReminderItem[]) : [];
  } catch {
    return [];
  }
}

function writeLocal(items: ReminderItem[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
  } catch {
    /* ignore */
  }
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function detectDeviceLabel(): string {
  if (typeof navigator === "undefined") return "기기";
  const ua = navigator.userAgent || "";
  if (/iPhone/i.test(ua)) return "iPhone";
  if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1)) return "iPad";
  if (/Android/i.test(ua)) return "Android";
  if (/Windows/i.test(ua)) return "Windows PC";
  if (/Mac/i.test(ua)) return "Mac";
  return "웹 브라우저";
}

function detectIosNonStandalone(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  const isIos = /iPhone|iPad|iPod/i.test(ua) || (/Macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  if (!isIos) return false;
  const standalone =
    window.matchMedia?.("(display-mode: standalone)")?.matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return !standalone;
}

interface ReminderContextValue {
  reminders: ReminderItem[];
  activePopup: ReminderItem | null;
  closePopup: () => void;
  triggeredCount: number;
  pendingCount: number;
  forTarget: (resource: ReminderTargetResource, targetId: string) => ReminderItem[];
  addReminder: (input: {
    targetResource: ReminderTargetResource;
    targetId: string;
    targetTitle: string;
    remindAt: string;
    note?: string;
  }) => ReminderItem;
  removeReminder: (id: string) => void;
  /** 알림 메모만 바꾼다. 빈 문자열/공백이면 메모를 지운다(undefined). */
  updateReminderNote: (id: string, note: string | undefined) => void;
  dismissReminder: (id: string) => void;
  /** 울린 알림(triggered)을 한 번에 모두 확인 처리한다. */
  dismissAllTriggered: () => void;
  snoozeReminder: (id: string, minutes: number) => void;
  clearDismissed: () => void;
  /* Web Push status & controls */
  pushSupported: boolean;
  isIosNonStandalone: boolean;
  pushConfigured: boolean;
  pushSubscribed: boolean;
  deviceCount: number;
  pushBusy: boolean;
  enablePush: () => Promise<void>;
  disablePush: () => Promise<void>;
  sendTestPush: () => Promise<void>;
}

const ReminderContext = createContext<ReminderContextValue | null>(null);

export function ReminderProvider({ children }: { children: ReactNode }) {
  const { data, create, fetchBody, saveBody, demo, status, onTempIdResolved } = useData();
  const { notify, openItem } = useUi();

  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const remindersRef = useRef<ReminderItem[]>([]);
  remindersRef.current = reminders;

  const [activePopup, setActivePopup] = useState<ReminderItem | null>(null);
  /** A104(B19): 같은 틱(원하는 시각)에 여러 알림이 떴을 때 하나씩 차례대로 보여 줄 대기열. */
  const popupQueueRef = useRef<ReminderItem[]>([]);
  const activePopupRef = useRef<ReminderItem | null>(null);
  activePopupRef.current = activePopup;
  const closePopup = useCallback(() => {
    setActivePopup(popupQueueRef.current.shift() ?? null);
  }, []);
  const [pushSupported, setPushSupported] = useState(false);
  const [isIosNonStandalone, setIsIosNonStandalone] = useState(false);
  const [pushConfigured, setPushConfigured] = useState(false);
  const [vapidKey, setVapidKey] = useState("");
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [deviceCount, setDeviceCount] = useState(0);
  const [pushBusy, setPushBusy] = useState(false);

  const syncedNotionRef = useRef(false);
  const hydratedFromNotionRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notifiedIdsRef = useRef<Set<string>>(new Set());

  const authenticated = status?.authenticated === true && !demo;

  useEffect(() => {
    setReminders(readLocal());
    setIsIosNonStandalone(detectIosNonStandalone());
    const supported =
      typeof window !== "undefined" &&
      "serviceWorker" in navigator &&
      "PushManager" in window &&
      "Notification" in window;
    setPushSupported(supported);
  }, []);

  /**
   * Find existing hidden `[알림목록]` page in calendar DB.
   * A135(C-02 · S-01): 공용 resolver 로 정렬(최신 `updatedAt` 우선)하고 중복이면 경고를 남깁니다 —
   * 예전 `.find()` 는 배열 순서의 첫 항목을 집어 앱/푸시 서버가 서로 다른 페이지를 볼 수 있었습니다.
   */
  const remindersPageId = useMemo(() => {
    return findSystemPage(data.calendar, REMINDERS_PAGE_TITLE).page?.id ?? null;
  }, [data.calendar]);

  /** Notion `[알림목록]` 본문 → 로컬 목록에 합치기. */
  const syncFromNotion = useCallback(async (): Promise<{ items: ReminderItem[]; meta: Record<string, unknown> } | null> => {
    if (!authenticated || !remindersPageId) return null;
    try {
      const payload = await fetchBody("calendar", remindersPageId);
      if (!payload?.text) return null;
      const { items: remote, meta } = parseReminderState(payload.text);
      const merged = mergeFromServer(remindersRef.current, remote);
      setReminders(merged);
      writeLocal(merged);
      // A104: 다른 기기에서 이미 확인(dismissed)한 알림이면 현재 열린 팝업도 즉시 닫습니다.
      const dismissedIds = new Set(merged.filter((item) => item.status === "dismissed").map((item) => item.id));
      setActivePopup((cur) => (cur && dismissedIds.has(cur.id) ? null : cur));
      return { items: merged, meta: meta as Record<string, unknown> };
    } finally {
      hydratedFromNotionRef.current = true;
    }
  }, [authenticated, fetchBody, remindersPageId]);

  /** Hydrate reminders from Notion once authenticated & calendar data loaded. */
  useEffect(() => {
    if (!authenticated || !remindersPageId) return;
    if (syncedNotionRef.current) return;
    syncedNotionRef.current = true;
    void syncFromNotion();
  }, [authenticated, remindersPageId, syncFromNotion]);

  /** 다른 기기에서 만든·울린 알림을 반영한다(화면이 보일 때 + 3분마다). */
  useEffect(() => {
    if (!authenticated || !remindersPageId) return;
    const refresh = () => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      void syncFromNotion();
    };
    const timer = setInterval(refresh, 180_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [authenticated, remindersPageId, syncFromNotion]);

  const persistReminders = useCallback(
    (next: ReminderItem[]) => {
      setReminders(next);
      writeLocal(next);
      if (!authenticated) return;
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
      saveTimerRef.current = setTimeout(() => {
        saveTimerRef.current = null;
        void (async () => {
          let pageId = remindersPageId;
          if (!pageId) {
            const created = await create(
              "calendar",
              {
                title: REMINDERS_PAGE_TITLE,
                kind: "월간 메모",
                category: "개인",
                /* A92: 시스템 페이지의 날짜는 한국 날짜 기준 — 예전에는 UTC 라 새벽에 어제 날짜가 찍혔습니다. */
                date: todayISO(),
                hidden: true,
                memo: "시스템 자동 관리 (알림/푸시)",
              },
              { silent: true, skipHistory: true },
            );
            pageId = created?.id ?? null;
          }
          if (pageId) {
            // A75: 저장 직전에 서버 목록을 다시 읽어, 서버가 찍은 발송 기록(pushedAt)을 지우지 않는다.
            // (지우면 이미 울린 알림이 다음 크론에서 또 울렸다.)
            let toWrite = next;
            let meta: Record<string, unknown> = {};
            try {
              const payload = await fetchBody("calendar", pageId);
              if (payload?.text) {
                const remoteState = parseReminderState(payload.text);
                toWrite = mergeForWrite(next, remoteState.items);
                meta = remoteState.meta as Record<string, unknown>;
              }
            } catch {
              /* 읽기 실패 시 그대로 저장 */
            }
            await saveBody("calendar", pageId, serializeStateBody({ items: toWrite, meta }), { silent: true });
          }
        })();
      }, 450);
    },
    [authenticated, create, fetchBody, remindersPageId, saveBody],
  );

  /**
   * A138(C-08): 오프라인에서 만든 항목(임시 id `new-…`)에 알림을 바로 달면 그 id 로 저장됩니다.
   * 항목이 실제 노션 id 를 받으면(flushQueue 성공) 알림의 targetId 도 그 id 로 이어받습니다.
   */
  useEffect(() => {
    return onTempIdResolved(({ tempId, realId }) => {
      const current = remindersRef.current;
      if (!current.some((item) => item.targetId === tempId)) return;
      const next = current.map((item) => (item.targetId === tempId ? { ...item, targetId: realId } : item));
      persistReminders(next);
    });
  }, [onTempIdResolved, persistReminders]);

  /** Register Service Worker + inspect server push config & existing subscription. */
  useEffect(() => {
    if (!pushSupported) return;
    let alive = true;
    void (async () => {
      try {
        const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
        const existing = await reg.pushManager.getSubscription();
        if (alive) setPushSubscribed(Boolean(existing));
      } catch {
        /* ignore SW registration failure in restricted contexts */
      }
      if (!authenticated) return;
      try {
        const res = await fetch("/api/push/subscribe", { cache: "no-store" });
        const json = (await res.json()) as {
          ok?: boolean;
          configured?: boolean;
          vapidPublicKey?: string;
          deviceCount?: number;
        };
        if (!alive || !json.ok) return;
        setPushConfigured(Boolean(json.configured));
        setVapidKey(json.vapidPublicKey ?? "");
        setDeviceCount(json.deviceCount ?? 0);
      } catch {
        /* ignore */
      }
    })();

    const onMessage = (event: MessageEvent) => {
      const msg = event.data as { type?: string; resource?: string; targetId?: string } | null;
      if (msg?.type === "OPEN_REMINDER_TARGET" && msg.resource && msg.targetId) {
        if (msg.resource === "calendar" || msg.resource === "projects") {
          openItem(msg.resource, msg.targetId);
        }
      }
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    return () => {
      alive = false;
      navigator.serviceWorker.removeEventListener("message", onMessage);
    };
  }, [authenticated, openItem, pushSupported]);

  /**
   * 앱이 열려 있을 때의 알림 확인 — 15초마다.
   *  ① 화면 안 팝업을 띄운다
   *  ② 앱이 켜져 있을 때는 서버 발송(/api/push/dispatch)을 한 번 불러, 크론을 기다리지 않고
   *     정각에 폰 푸시가 가도록 한다. A75부터 서버가 '발송 전 선점'으로 중복을 막기 때문에
   *     앱과 크론이 동시에 불려도 실제 발송은 한 번만 된다.
   *  로컬 표시만 바꾸고 노션에는 쓰지 않는다(pushedAt 기록은 서버의 몫).
   */
  useEffect(() => {
    const checkDue = () => {
      // A104: 노션 초기 동기화가 끝나기 전에는 로컬 구버전 상태로 팝업을 띄우지 않습니다.
      if (authenticated && remindersPageId && !hydratedFromNotionRef.current) return;
      const now = nowKST();
      const current = remindersRef.current;
      const due = current.filter((item) => item.status === "pending" && item.remindAt <= now);
      if (due.length === 0) return;

      const dueIds = new Set(due.map((d) => d.id));
      const updated = current.map((item) =>
        dueIds.has(item.id) ? { ...item, status: "triggered" as const } : item,
      );
      setReminders(updated);
      writeLocal(updated);

      // 앱이 켜져 있으면 서버 발송을 바로 요청한다(같은 알림은 서버 선점으로 1회만 나간다).
      if (authenticated) {
        void fetch("/api/push/dispatch", { method: "POST", cache: "no-store" }).catch(() => undefined);
      }

      /* A104(B19): due 전부를 순서대로 보여 줍니다 — 예전에는 due[0]만 팝업되고 나머지는 triggered 상태로만 남았습니다. */
      const fresh = due.filter((item) => !notifiedIdsRef.current.has(item.id));
      for (const item of fresh) notifiedIdsRef.current.add(item.id);
      let shown: ReminderItem | null = null;
      for (const item of fresh) {
        if (!activePopupRef.current && !shown) shown = item;
        else popupQueueRef.current.push(item);
      }
      if (!shown && !activePopupRef.current) shown = popupQueueRef.current.shift() ?? null;
      if (shown) {
        setActivePopup(shown);
        // PUSH 구독 중이면 서비스워커 Web Push가 이미 시스템 알림을 띄우므로
        // 브라우저 new Notification()을 중복 발송하지 않습니다.
        if (
          !pushSubscribed &&
          typeof window !== "undefined" &&
          "Notification" in window &&
          Notification.permission === "granted" &&
          document.visibilityState === "hidden"
        ) {
          try {
            const kind = shown.targetResource === "calendar" ? "일정" : "할 일";
            new Notification(`[${kind}] ${shown.targetTitle}`, {
              body: shown.note?.trim() || formatRemindAt(shown.remindAt),
              icon: "/icons/icon-192.png",
              tag: `reminder-${shown.id}`,
            });
          } catch {
            /* ignore */
          }
        }
      }
    };

    checkDue();
    const timer = setInterval(checkDue, 15_000);
    return () => clearInterval(timer);
  }, [authenticated, pushSubscribed]);

  const forTarget = useCallback(
    (resource: ReminderTargetResource, targetId: string) =>
      reminders
        .filter((r) => r.targetResource === resource && r.targetId === targetId && r.status !== "dismissed")
        .sort((a, b) => a.remindAt.localeCompare(b.remindAt)),
    [reminders],
  );

  const addReminder = useCallback<ReminderContextValue["addReminder"]>(
    (input) => {
      const remindAt = input.remindAt.slice(0, 16);
      // 같은 항목·같은 시각에 이미 알림이 있으면 하나만 유지한다(폰에 같은 알림이 2번 오던 원인).
      const duplicate = remindersRef.current.find(
        (item) =>
          item.targetResource === input.targetResource &&
          item.targetId === input.targetId &&
          item.remindAt.slice(0, 16) === remindAt &&
          item.status !== "dismissed",
      );
      if (duplicate) {
        notify(`이미 같은 시각(${formatRemindAt(duplicate.remindAt)})에 알림이 있어요`);
        return duplicate;
      }
      const item: ReminderItem = {
        id: uid("rem"),
        targetResource: input.targetResource,
        targetId: input.targetId,
        targetTitle: input.targetTitle.trim() || "제목 없음",
        remindAt,
        note: input.note?.trim() || undefined,
        status: "pending",
        pushedAt: null,
        createdAt: new Date().toISOString(),
      };
      const next = [...remindersRef.current, item].sort((a, b) => a.remindAt.localeCompare(b.remindAt));
      persistReminders(next);
      notify(`알림 설정됨 (${formatRemindAt(item.remindAt)})`, "success");
      return item;
    },
    [notify, persistReminders],
  );

  const removeReminder = useCallback(
    (id: string) => {
      /* A138(C-06): 목록에서 바로 빼던 것을 삭제 톰스톤(deletedAt)으로 남깁니다 —
         다른 기기의 mergeFromServer 가 삭제된 알림을 다시 살리지 않게. 30일 뒤 자동 정리됩니다. */
      const nowIso = new Date().toISOString();
      const next = remindersRef.current.map((item) => (item.id === id ? tombstoneReminder(item, nowIso) : item));
      persistReminders(next);
      setActivePopup((cur) => (cur?.id === id ? null : cur));
      notify("알림을 삭제했습니다");
    },
    [notify, persistReminders],
  );

  const updateReminderNote = useCallback(
    (id: string, note: string | undefined) => {
      const trimmed = note?.trim() || undefined;
      const current = remindersRef.current.find((item) => item.id === id);
      if (!current) return;
      if ((current.note?.trim() || undefined) === trimmed) return;
      const next = remindersRef.current.map((item) =>
        item.id === id ? { ...item, note: trimmed } : item,
      );
      persistReminders(next);
      notify(trimmed ? "알림 메모를 저장했습니다" : "알림 메모를 지웠습니다", "success");
    },
    [notify, persistReminders],
  );

  /** A104: 할 일·일정이 완료/취소되면 남아 있는 예정/울린 알림을 자동 확인 처리합니다. */
  useEffect(() => {
    const current = remindersRef.current;
    if (current.length === 0) return;
    const finishedEvents = new Set(
      data.calendar.filter((e) => e.done || e.canceled || e.trash).map((e) => e.id),
    );
    const finishedTasks = new Set(
      data.projects
        .filter((t) => t.status === "완료" || t.status === "취소" || t.trash)
        .map((t) => t.id),
    );
    const toDismiss = current.filter((item) => {
      if (item.status === "dismissed") return false;
      if (item.targetResource === "calendar") return finishedEvents.has(item.targetId);
      if (item.targetResource === "projects") return finishedTasks.has(item.targetId);
      return false;
    });
    if (toDismiss.length === 0) return;
    const ids = new Set(toDismiss.map((i) => i.id));
    const next = current.map((item) =>
      ids.has(item.id) ? { ...item, status: "dismissed" as const, dismissedAt: new Date().toISOString() } : item,
    );
    persistReminders(next);
    setActivePopup((cur) => (cur && ids.has(cur.id) ? null : cur));
  }, [data.calendar, data.projects, persistReminders]);

  const dismissReminder = useCallback(
    (id: string) => {
      const nowIso = new Date().toISOString();
      const next = remindersRef.current.map((item) =>
        item.id === id ? { ...item, status: "dismissed" as const, dismissedAt: nowIso } : item,
      );
      persistReminders(next);
      setActivePopup((cur) => (cur?.id === id ? (popupQueueRef.current.shift() ?? null) : cur));
    },
    [persistReminders],
  );

  const dismissAllTriggered = useCallback(() => {
    const current = remindersRef.current;
    if (!current.some((item) => item.status === "triggered")) return;
    const nowIso = new Date().toISOString();
    const next = current.map((item) =>
      item.status === "triggered" ? { ...item, status: "dismissed" as const, dismissedAt: nowIso } : item,
    );
    persistReminders(next);
    setActivePopup((cur) => (cur?.status === "triggered" ? null : cur));
    notify("울린 알림을 모두 확인했습니다", "success");
  }, [notify, persistReminders]);

  const snoozeReminder = useCallback(
    (id: string, minutes: number) => {
      const nextTime = addMinutesKST(nowKST(), minutes);
      const next = remindersRef.current.map((item) =>
        item.id === id
          ? { ...item, remindAt: nextTime, status: "pending" as const, pushedAt: null }
          : item,
      );
      notifiedIdsRef.current.delete(id);
      persistReminders(next);
      setActivePopup((cur) => (cur?.id === id ? (popupQueueRef.current.shift() ?? null) : cur));
      notify(`${minutes >= 60 ? `${Math.round(minutes / 60)}시간` : `${minutes}분`} 뒤에 다시 알려드릴게요`, "success");
    },
    [notify, persistReminders],
  );

  const clearDismissed = useCallback(() => {
    /* A138(C-06): 합집합 병합에서는 로컬에서 빼기만 하면 원격의 dismissed 가 되돌아옵니다.
       비우기는 삭제 톰스톤으로 남겨 이 기기·다른 기기 모두에서 지워지고, 30일 뒤 정리됩니다. */
    const nowIso = new Date().toISOString();
    const next = remindersRef.current.map((item) =>
      item.status === "dismissed" && !isDeletedReminder(item) ? tombstoneReminder(item, item.deletedAt ?? nowIso) : item,
    );
    persistReminders(next);
    notify("지난 알림 기록을 비웠습니다");
  }, [notify, persistReminders]);

  const enablePush = useCallback(async () => {
    if (!pushSupported) {
      notify("이 브라우저는 PUSH 알림을 지원하지 않습니다.", "error");
      return;
    }
    if (!pushConfigured || !vapidKey) {
      notify("서버에 무료 VAPID PUSH 키가 아직 설정되지 않았습니다.", "error");
      return;
    }
    setPushBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        notify("알림 권한이 거부되었습니다. 기기 설정에서 알림을 허용해 주세요.", "error");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      let sub = await reg.pushManager.getSubscription();
      if (!sub) {
        const keyBytes = urlBase64ToUint8Array(vapidKey);
        sub = await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: keyBytes.buffer as ArrayBuffer,
        });
      }
      const jsonSub = sub.toJSON();
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          subscription: {
            endpoint: jsonSub.endpoint,
            keys: jsonSub.keys,
          },
          deviceLabel: detectDeviceLabel(),
        }),
      });
      const payload = (await res.json()) as { ok?: boolean; deviceCount?: number; error?: { message?: string } };
      if (!res.ok || !payload.ok) {
        throw new Error(payload.error?.message ?? "푸시 등록에 실패했습니다.");
      }
      setPushSubscribed(true);
      setDeviceCount(payload.deviceCount ?? 1);
      notify("이 기기에서 PUSH 알림을 받도록 설정했습니다!", "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : "PUSH 알림 설정에 실패했습니다.", "error");
    } finally {
      setPushBusy(false);
    }
  }, [notify, pushConfigured, pushSupported, vapidKey]);

  const disablePush = useCallback(async () => {
    if (!pushSupported) return;
    setPushBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        const endpoint = sub.endpoint;
        await sub.unsubscribe();
        const res = await fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint }),
        });
        const payload = (await res.json()) as { deviceCount?: number };
        if (typeof payload.deviceCount === "number") setDeviceCount(payload.deviceCount);
      }
      setPushSubscribed(false);
      notify("이 기기의 PUSH 알림을 껐습니다");
    } catch {
      notify("PUSH 해제 중 오류가 발생했습니다.", "error");
    } finally {
      setPushBusy(false);
    }
  }, [notify, pushSupported]);

  const sendTestPush = useCallback(async () => {
    setPushBusy(true);
    try {
      const reg = pushSupported ? await navigator.serviceWorker.ready : null;
      const sub = reg ? await reg.pushManager.getSubscription() : null;
      const jsonSub = sub?.toJSON();
      const res = await fetch("/api/push/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          jsonSub?.endpoint && jsonSub?.keys
            ? { subscription: { endpoint: jsonSub.endpoint, keys: jsonSub.keys } }
            : {},
        ),
      });
      const payload = (await res.json()) as { ok?: boolean; sent?: number; error?: { message?: string } };
      if (!res.ok || !payload.ok) {
        throw new Error(payload.error?.message ?? "테스트 알림 발송에 실패했습니다.");
      }
      notify(`테스트 PUSH를 보냈습니다 (${payload.sent ?? 1}대)`, "success");
    } catch (error) {
      notify(error instanceof Error ? error.message : "테스트 알림 발송에 실패했습니다.", "error");
    } finally {
      setPushBusy(false);
    }
  }, [notify, pushSupported]);

  const triggeredCount = useMemo(
    () => reminders.filter((r) => r.status === "triggered").length,
    [reminders],
  );
  const pendingCount = useMemo(
    () => reminders.filter((r) => r.status === "pending").length,
    [reminders],
  );

  const value = useMemo<ReminderContextValue>(
    () => ({
      reminders,
      activePopup,
      closePopup,
      triggeredCount,
      pendingCount,
      forTarget,
      addReminder,
      removeReminder,
      updateReminderNote,
      dismissReminder,
      dismissAllTriggered,
      snoozeReminder,
      clearDismissed,
      pushSupported,
      isIosNonStandalone,
      pushConfigured,
      pushSubscribed,
      deviceCount,
      pushBusy,
      enablePush,
      disablePush,
      sendTestPush,
    }),
    [
      activePopup,
      addReminder,
      clearDismissed,
      closePopup,
      deviceCount,
      disablePush,
      dismissAllTriggered,
      dismissReminder,
      enablePush,
      forTarget,
      isIosNonStandalone,
      pendingCount,
      pushBusy,
      pushConfigured,
      pushSubscribed,
      pushSupported,
      reminders,
      removeReminder,
      sendTestPush,
      snoozeReminder,
      triggeredCount,
      updateReminderNote,
    ],
  );

  return <ReminderContext.Provider value={value}>{children}</ReminderContext.Provider>;
}

export function useReminders(): ReminderContextValue {
  const ctx = useContext(ReminderContext);
  if (!ctx) throw new Error("useReminders must be used inside ReminderProvider");
  return ctx;
}
