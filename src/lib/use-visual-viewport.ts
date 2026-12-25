"use client";

import { useEffect, useState } from "react";

/**
 * A123: 아이폰 키보드가 올라올 때 시각적 뷰포트(visualViewport)가 줄어든 만큼(px)을 돌려줍니다.
 * 데스크톱·미지원 브라우저에서는 항상 0 — 아무 영향이 없습니다.
 */
export function keyboardInset(
  layoutHeight: number,
  viewportHeight: number | null | undefined,
  viewportOffsetTop = 0,
): number {
  if (!viewportHeight || !Number.isFinite(viewportHeight) || !Number.isFinite(layoutHeight)) return 0;
  const inset = Math.round(layoutHeight - viewportHeight - (viewportOffsetTop || 0));
  /* 주소창이 접히는 정도(수십 px)는 키보드로 보지 않습니다. */
  return inset > 60 ? inset : 0;
}

export function useVisualViewportOffset(enabled = true): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    if (!enabled || typeof window === "undefined" || !window.visualViewport) {
      setInset(0);
      return;
    }
    const vv = window.visualViewport;
    const update = () => setInset(keyboardInset(window.innerHeight, vv.height, vv.offsetTop));
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    window.addEventListener("orientationchange", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
      window.removeEventListener("orientationchange", update);
    };
  }, [enabled]);
  return inset;
}
