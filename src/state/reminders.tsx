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
  extractJsonFence,
  formatRemindAt,
  nowKST,
  serializeRemindersBody,
  type ReminderItem,
  type ReminderTargetResource,
} from "@/lib/reminders";
import { uid } from "@/lib/utils";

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
  dismissReminder: (id: string) => void;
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
  const { data, create, fetchBody, saveBody, demo, status } = useData();
  const { notify, openItem } = useUi();

  const [reminders, setReminders] = useState<ReminderItem[]>([]);
  const remindersRef = useRef<ReminderItem[]>([]);
  remindersRef.current = reminders;

  const [activePopup, setActivePopup] = useState<ReminderItem | null>(null);
  const [pushSupported, setPushSupported] = useState(false);
  const [isIosNonStandalone, setIsIosNonStandalone] = useState(false);
  const [pushConfigured, setPushConfigured] = useState(false);
  const [vapidKey, setVapidKey] = useState("");
  const [pushSubscribed, setPushSubscribed] = useState(false);
  const [deviceCount, setDeviceCount] = useState(0);
  const [pushBusy, setPushBusy] = useState(false);

  const syncedNotionRef = useRef(false);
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

  /** Find existing hidden `[알림목록]` page in calendar DB. */
  const remindersPageId = useMemo(() => {
    const found = data.calendar.find((item) => !item.trash && item.title === REMINDERS_PAGE_TITLE);
    return found?.id ?? null;
  }, [data.calendar]);

  /** Hydrate reminders from Notion once authenticated & calendar data loaded. */
  useEffect(() => {
    if (!authenticated || !remindersPageId || syncedNotionRef.current) return;
    syncedNotionRef.current = true;
    void fetchBody("calendar", remindersPageId).then((payload) => {
      if (!payload?.text) return;
      const remote = extractJsonFence<ReminderItem[]>(payload.text);
      if (!Array.isArray(remote)) return;
      // Merge remote & local by ID (prefer triggered/dismissed or pushedAt from remote)
      const map = new Map<string, ReminderItem>();
      for (const item of remindersRef.current) map.set(item.id, item);
      for (const item of remote) map.set(item.id, item);
      const merged = Array.from(map.values()).sort((a, b) => a.remindAt.localeCompare(b.remindAt));
      setReminders(merged);
      writeLocal(merged);
    });
  }, [authenticated, fetchBody, remindersPageId]);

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
                date: new Date().toISOString().slice(0, 10),
                hidden: true,
                memo: "시스템 자동 관리 (알림/푸시)",
              },
              { silent: true, skipHistory: true },
            );
            pageId = created?.id ?? null;
          }
          if (pageId) {
            await saveBody("calendar", pageId, serializeRemindersBody(next), { silent: true });
          }
        })();
      }, 450);
    },
    [authenticated, create, remindersPageId, saveBody],
  );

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

  /** Client-side 15-second alarm check for PC/mobile in-app popup + background tab notification. */
  useEffect(() => {
    const checkDue = () => {
      const now = nowKST();
      const current = remindersRef.current;
      const due = current.filter((item) => item.status === "pending" && item.remindAt <= now);
      if (due.length === 0) return;

      const dueIds = new Set(due.map((d) => d.id));
      const stamp = new Date().toISOString();
      const updated = current.map((item) =>
        dueIds.has(item.id) ? { ...item, status: "triggered" as const } : item,
      );
      setReminders(updated);
      writeLocal(updated);

      // Immediately dispatch real server Web Push to ALL registered devices (iPhone/iPad/Galaxy/PC).
      // Server writes `pushedAt` + `status: "triggered"` directly to Notion (race-free).
      if (authenticated) {
        void fetch("/api/push/dispatch", { method: "POST" })
          .then((res) => {
            if (!res.ok) throw new Error("dispatch_failed");
            const marked = remindersRef.current.map((item) =>
              dueIds.has(item.id) ? { ...item, status: "triggered" as const, pushedAt: stamp } : item,
            );
            setReminders(marked);
            writeLocal(marked);
          })
          .catch(() => {
            persistReminders(updated);
          });
      } else {
        persistReminders(updated);
      }

      const first = due[0]!;
      if (!notifiedIdsRef.current.has(first.id)) {
        notifiedIdsRef.current.add(first.id);
        setActivePopup(first);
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
            const kind = first.targetResource === "calendar" ? "일정" : "할 일";
            new Notification(`[${kind}] ${first.targetTitle}`, {
              body: first.note?.trim() || formatRemindAt(first.remindAt),
              icon: "/icons/icon-192.png",
              tag: `reminder-${first.id}`,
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
  }, [authenticated, persistReminders, pushSubscribed]);

  const forTarget = useCallback(
    (resource: ReminderTargetResource, targetId: string) =>
      reminders
        .filter((r) => r.targetResource === resource && r.targetId === targetId && r.status !== "dismissed")
        .sort((a, b) => a.remindAt.localeCompare(b.remindAt)),
    [reminders],
  );

  const addReminder = useCallback<ReminderContextValue["addReminder"]>(
    (input) => {
      const item: ReminderItem = {
        id: uid("rem"),
        targetResource: input.targetResource,
        targetId: input.targetId,
        targetTitle: input.targetTitle.trim() || "제목 없음",
        remindAt: input.remindAt.slice(0, 16),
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
      const next = remindersRef.current.filter((item) => item.id !== id);
      persistReminders(next);
      setActivePopup((cur) => (cur?.id === id ? null : cur));
      notify("알림을 삭제했습니다");
    },
    [notify, persistReminders],
  );

  const dismissReminder = useCallback(
    (id: string) => {
      const next = remindersRef.current.map((item) =>
        item.id === id ? { ...item, status: "dismissed" as const } : item,
      );
      persistReminders(next);
      setActivePopup((cur) => (cur?.id === id ? null : cur));
    },
    [persistReminders],
  );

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
      setActivePopup((cur) => (cur?.id === id ? null : cur));
      notify(`${minutes >= 60 ? `${Math.round(minutes / 60)}시간` : `${minutes}분`} 뒤에 다시 알려드릴게요`, "success");
    },
    [notify, persistReminders],
  );

  const clearDismissed = useCallback(() => {
    const next = remindersRef.current.filter((item) => item.status !== "dismissed");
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
      closePopup: () => setActivePopup(null),
      triggeredCount,
      pendingCount,
      forTarget,
      addReminder,
      removeReminder,
      dismissReminder,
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
      deviceCount,
      disablePush,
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
    ],
  );

  return <ReminderContext.Provider value={value}>{children}</ReminderContext.Provider>;
}

export function useReminders(): ReminderContextValue {
  const ctx = useContext(ReminderContext);
  if (!ctx) throw new Error("useReminders must be used inside ReminderProvider");
  return ctx;
}
