"use client";

import { useEffect, useState } from "react";

/**
 * A123: 오프라인·온라인 상태 — navigator.onLine + online/offline 이벤트.
 * 서버 렌더·미지원 환경에서는 온라인(true)으로 봅니다.
 */
export function useOnlineStatus(): boolean {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    if (typeof window === "undefined" || typeof navigator === "undefined") return;
    const update = () => setOnline(navigator.onLine !== false);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online;
}
