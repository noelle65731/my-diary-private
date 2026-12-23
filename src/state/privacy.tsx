"use client";

/**
 * A104(RowDay P2-3): 프라이버시 모드(자물쇠).
 *
 * 남이 볼 수 있는 자리에서 고른 분류만 화면에 띄웁니다. 켜고 끄는 상태와 보여 줄 분류는
 * 이 기기의 localStorage에만 저장합니다(노션 쓰기 없음).
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";

const STORAGE_KEY = "my-diary:privacy-mode:v1";

export interface PrivacyState {
  enabled: boolean;
  /** 보여 줄 분류 이름 목록 */
  shown: string[];
}

interface PrivacyValue extends PrivacyState {
  setEnabled: (enabled: boolean) => void;
  setShown: (shown: string[]) => void;
  /** 프라이버시 모드가 꺼져 있으면 늘 true. 켜져 있으면 고른 분류만 통과합니다. */
  allowed: (category: string | null | undefined) => boolean;
}

const PrivacyContext = createContext<PrivacyValue | null>(null);

function readStored(): PrivacyState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { enabled: false, shown: [] };
    const parsed = JSON.parse(raw) as Partial<PrivacyState>;
    return {
      enabled: parsed.enabled === true,
      shown: Array.isArray(parsed.shown) ? parsed.shown.filter((v): v is string => typeof v === "string") : [],
    };
  } catch {
    return { enabled: false, shown: [] };
  }
}

export function PrivacyProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<PrivacyState>({ enabled: false, shown: [] });

  useEffect(() => {
    setState(readStored());
  }, []);

  const persist = useCallback((next: PrivacyState) => {
    setState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }, []);

  const setEnabled = useCallback(
    (enabled: boolean) => {
      setState((current) => {
        const next = { ...current, enabled };
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch {
          /* ignore */
        }
        return next;
      });
    },
    [],
  );

  const setShown = useCallback(
    (shown: string[]) => {
      setState((current) => {
        const next = { ...current, shown };
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch {
          /* ignore */
        }
        return next;
      });
    },
    [],
  );

  const value = useMemo<PrivacyValue>(
    () => ({
      enabled: state.enabled,
      shown: state.shown,
      setEnabled,
      setShown,
      allowed: (category) => {
        if (!state.enabled) return true;
        const name = (category ?? "").trim();
        if (!name) return false;
        return state.shown.includes(name);
      },
    }),
    [state, setEnabled, setShown, persist],
  );

  return <PrivacyContext.Provider value={value}>{children}</PrivacyContext.Provider>;
}

export function usePrivacy(): PrivacyValue {
  const context = useContext(PrivacyContext);
  if (!context) throw new Error("usePrivacy must be used inside PrivacyProvider");
  return context;
}
