"use client";

/**
 * A51: 아카이브 분류(유형) 알약 색.
 *
 * 다섯 분류(메모·책·영화·레퍼런스·읽을거리)는 각자 다른 파스텔 색을 씁니다. 색값은
 * `globals.css` 의 `--pastel-*` 변수라 설정의 색감 테마를 바꾸면 다섯 색도 함께
 * 그 테마의 톤으로 바뀌면서도 서로 또렷하게 구분됩니다. 사용자가 분류마다 다른 색을
 * 고르면 그 선택은 이 브라우저에 남습니다(노션 속성을 새로 만들지 않습니다).
 *
 * 카드 배경은 건드리지 않습니다 — 모든 카드는 테마의 기본 카드 바탕을 그대로 씁니다.
 */

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import type { ArchiveKind } from "@/lib/types";

export type ArchivePastelKey = "rose" | "peach" | "lemon" | "mint" | "sky" | "lavender" | "sage" | "cream" | "aqua" | "lilac";

export interface KindColorStyle {
  /** 알약 바탕 + 글자 */
  pill: string;
  /** 알약 앞의 작은 점 */
  dot: string;
  /** 색 고르기 단추의 동그라미 */
  swatch: string;
  /** A121: 아카이브 카드 2px 테두리 — 분류 색 점을 바탕 잉크와 조금 섞어 라이트·다크 모두 또렷하게 */
  border: string;
  label: string;
}

/** Tailwind 가 글자 그대로 읽도록 클래스 문자열을 표에 적어 둡니다(동적 조합 금지). */
export const KIND_COLOR_STYLES: Record<ArchivePastelKey, KindColorStyle> = {
  rose: { pill: "bg-[var(--pastel-rose-bg)] text-ink-800", dot: "bg-[var(--pastel-rose-dot)]", swatch: "bg-[var(--pastel-rose-dot)]", border: "color-mix(in srgb, var(--pastel-rose-dot) 78%, rgb(var(--c-ink-900)))", label: "로즈" },
  peach: { pill: "bg-[var(--pastel-peach-bg)] text-ink-800", dot: "bg-[var(--pastel-peach-dot)]", swatch: "bg-[var(--pastel-peach-dot)]", border: "color-mix(in srgb, var(--pastel-peach-dot) 78%, rgb(var(--c-ink-900)))", label: "피치" },
  lemon: { pill: "bg-[var(--pastel-lemon-bg)] text-ink-800", dot: "bg-[var(--pastel-lemon-dot)]", swatch: "bg-[var(--pastel-lemon-dot)]", border: "color-mix(in srgb, var(--pastel-lemon-dot) 78%, rgb(var(--c-ink-900)))", label: "레몬" },
  mint: { pill: "bg-[var(--pastel-mint-bg)] text-ink-800", dot: "bg-[var(--pastel-mint-dot)]", swatch: "bg-[var(--pastel-mint-dot)]", border: "color-mix(in srgb, var(--pastel-mint-dot) 78%, rgb(var(--c-ink-900)))", label: "민트" },
  sky: { pill: "bg-[var(--pastel-sky-bg)] text-ink-800", dot: "bg-[var(--pastel-sky-dot)]", swatch: "bg-[var(--pastel-sky-dot)]", border: "color-mix(in srgb, var(--pastel-sky-dot) 78%, rgb(var(--c-ink-900)))", label: "스카이" },
  lavender: { pill: "bg-[var(--pastel-lavender-bg)] text-ink-800", dot: "bg-[var(--pastel-lavender-dot)]", swatch: "bg-[var(--pastel-lavender-dot)]", border: "color-mix(in srgb, var(--pastel-lavender-dot) 78%, rgb(var(--c-ink-900)))", label: "라벤더" },
  sage: { pill: "bg-[var(--pastel-sage-bg)] text-ink-800", dot: "bg-[var(--pastel-sage-dot)]", swatch: "bg-[var(--pastel-sage-dot)]", border: "color-mix(in srgb, var(--pastel-sage-dot) 78%, rgb(var(--c-ink-900)))", label: "세이지" },
  cream: { pill: "bg-[var(--pastel-cream-bg)] text-ink-800", dot: "bg-[var(--pastel-cream-dot)]", swatch: "bg-[var(--pastel-cream-dot)]", border: "color-mix(in srgb, var(--pastel-cream-dot) 78%, rgb(var(--c-ink-900)))", label: "크림" },
  aqua: { pill: "bg-[var(--pastel-aqua-bg)] text-ink-800", dot: "bg-[var(--pastel-aqua-dot)]", swatch: "bg-[var(--pastel-aqua-dot)]", border: "color-mix(in srgb, var(--pastel-aqua-dot) 78%, rgb(var(--c-ink-900)))", label: "아쿠아" },
  lilac: { pill: "bg-[var(--pastel-lilac-bg)] text-ink-800", dot: "bg-[var(--pastel-lilac-dot)]", swatch: "bg-[var(--pastel-lilac-dot)]", border: "color-mix(in srgb, var(--pastel-lilac-dot) 78%, rgb(var(--c-ink-900)))", label: "라일락" },
};

export const KIND_COLOR_KEYS: ArchivePastelKey[] = Object.keys(KIND_COLOR_STYLES) as ArchivePastelKey[];

/** 기본 배분 — 다섯 기본 분류가 한 화면에서 서로 겹치지 않는 색을 갖습니다. A104: 새 분류는 이름으로 고정 색을 잡습니다. */
export const DEFAULT_KIND_COLORS: Record<string, ArchivePastelKey> = {
  메모: "lavender",
  책: "cream",
  영화: "rose",
  레퍼런스: "sky",
  읽을거리: "sage",
};

/** A115: 사용자가 만든 분류의 기본 색 — 붉은색 쏠림을 피하고 차분한 10색에 고르게 분산합니다. */
const BALANCED_FALLBACK_KEYS: ArchivePastelKey[] = [
  "sky",
  "mint",
  "lavender",
  "lemon",
  "aqua",
  "sage",
  "peach",
  "lilac",
  "cream",
  "rose",
];
function fallbackKindColor(kind: string): ArchivePastelKey {
  let sum = 2166136261;
  for (let i = 0; i < kind.length; i += 1) {
    sum ^= kind.charCodeAt(i);
    sum = Math.imul(sum, 16777619) >>> 0;
  }
  return BALANCED_FALLBACK_KEYS[sum % BALANCED_FALLBACK_KEYS.length] ?? "sky";
}

const STORAGE_KEY = "my-diary:archive-kinds:v1";

interface ArchiveLookValue {
  kindColor: (kind: ArchiveKind) => ArchivePastelKey;
  styleOf: (kind: ArchiveKind) => KindColorStyle;
  setKindColor: (kind: ArchiveKind, color: ArchivePastelKey) => void;
  resetKindColors: () => void;
}

const LookContext = createContext<ArchiveLookValue | null>(null);

function readStored(): Partial<Record<string, ArchivePastelKey>> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Partial<Record<string, ArchivePastelKey>> = {};
    for (const [kind, value] of Object.entries(parsed ?? {})) {
      if (typeof value === "string" && value in KIND_COLOR_STYLES) out[kind] = value as ArchivePastelKey;
    }
    return out;
  } catch {
    return {};
  }
}

export function ArchiveLookProvider({ children }: { children: ReactNode }) {
  const [custom, setCustom] = useState<Partial<Record<string, ArchivePastelKey>>>({});

  useEffect(() => {
    setCustom(readStored());
  }, []);

  const persist = useCallback((next: Partial<Record<string, ArchivePastelKey>>) => {
    setCustom(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* 저장 공간이 막혀도 이번 화면에서는 그대로 보입니다 */
    }
  }, []);

  const kindColor = useCallback(
    (kind: ArchiveKind) => custom[kind] ?? DEFAULT_KIND_COLORS[kind] ?? fallbackKindColor(kind),
    [custom],
  );

  const setKindColor = useCallback(
    (kind: ArchiveKind, color: ArchivePastelKey) => {
      persist({ ...custom, [kind]: color });
    },
    [custom, persist],
  );

  const resetKindColors = useCallback(() => persist({}), [persist]);

  const value = useMemo<ArchiveLookValue>(
    () => ({
      kindColor,
      styleOf: (kind) => KIND_COLOR_STYLES[kindColor(kind)] ?? KIND_COLOR_STYLES.lavender,
      setKindColor,
      resetKindColors,
    }),
    [kindColor, setKindColor, resetKindColors],
  );

  return <LookContext.Provider value={value}>{children}</LookContext.Provider>;
}

export function useArchiveLook(): ArchiveLookValue {
  const context = useContext(LookContext);
  if (!context) throw new Error("useArchiveLook must be used inside ArchiveLookProvider");
  return context;
}
