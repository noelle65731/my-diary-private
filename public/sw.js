/* Service Worker for My Diary PWA Web Push Notifications (iOS 16.4+ PWA, Android, PC) */

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = {
    title: "나의 다이어리 알림",
    body: "예정된 리마인더가 있습니다.",
    url: "/",
    tag: "diary-reminder",
    resource: "",
    targetId: "",
    reminderId: "",
  };
  try {
    if (event.data) {
      const parsed = event.data.json();
      payload = { ...payload, ...parsed };
    }
  } catch {
    if (event.data) {
      payload.body = event.data.text();
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      // 같은 알림(reminder-<id>)이 두 번 도착해도 배너·소리로 다시 울리지 않고 교체만 되도록 한다.
      // renotify: true 였을 때는 같은 알림이 두 번 울리는 원인이 됐다.
      tag: payload.tag || "diary-reminder",
      renotify: false,
      data: {
        url: payload.url || "/",
        resource: payload.resource || "",
        targetId: payload.targetId || "",
        reminderId: payload.reminderId || "",
      },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const targetUrl =
    data.resource && data.targetId
      ? `/?openResource=${encodeURIComponent(data.resource)}&openId=${encodeURIComponent(data.targetId)}`
      : data.url || "/";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ("focus" in client) {
          client.postMessage({
            type: "OPEN_REMINDER_TARGET",
            resource: data.resource || "",
            targetId: data.targetId || "",
            reminderId: data.reminderId || "",
          });
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    }),
  );
});
