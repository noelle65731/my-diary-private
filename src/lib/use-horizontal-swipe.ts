"use client";

import { useRef } from "react";

/**
 * A123: 손가락으로 좌·우 스와이프해 이전/다음을 넘깁니다.
 *  - 수평 이동 60px 이상, 수직 대비 1.5배 이상일 때만 스와이프로 봅니다.
 *  - 입력창(input/textarea/select/contenteditable), 끌고 있는 요소(draggable·data-dragging),
 *    가로 스크롤 영역 안에서 시작한 터치는 무시합니다.
 */

export interface SwipeSample {
  dx: number;
  dy: number;
  /** 터치 지속 시간(ms)이 있으면 아주 느린 끌기는 무시합니다. */
  durationMs?: number;
}

export type SwipeDirection = -1 | 0 | 1;

export interface SwipeDecisionOptions {
  threshold?: number;
  ratio?: number;
  maxDurationMs?: number;
}

/** 스와이프 방향 판정(순수 함수). -1 = 왼쪽으로 밀기(다음), 1 = 오른쪽으로 밀기(이전), 0 = 스와이프 아님. */
export function decideHorizontalSwipe(sample: SwipeSample, options: SwipeDecisionOptions = {}): SwipeDirection {
  const threshold = options.threshold ?? 60;
  const ratio = options.ratio ?? 1.5;
  const maxDurationMs = options.maxDurationMs ?? 1200;
  const { dx, dy, durationMs } = sample;
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return 0;
  if (durationMs !== undefined && durationMs > maxDurationMs) return 0;
  if (Math.abs(dx) < threshold) return 0;
  if (Math.abs(dx) < Math.abs(dy) * ratio) return 0;
  return dx < 0 ? -1 : 1;
}

interface SwipeTargetLike {
  tagName?: string;
  isContentEditable?: boolean;
  draggable?: boolean;
  closest?: (selector: string) => unknown;
  parentElement?: SwipeTargetLike | null;
  scrollWidth?: number;
  clientWidth?: number;
  style?: { overflowX?: string };
}

const INTERACTIVE_SELECTOR =
  'input, textarea, select, [contenteditable="true"], [contenteditable=""], [draggable="true"], [data-dragging="true"], [data-no-swipe="true"]';

/** 입력창·끌고 있는 요소처럼 스와이프를 시작하면 안 되는 요소인지. */
export function isSwipeBlockedTarget(target: SwipeTargetLike | null | undefined): boolean {
  if (!target) return false;
  const tag = (target.tagName ?? "").toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || tag === "OPTION") return true;
  if (target.isContentEditable) return true;
  if (target.draggable) return true;
  try {
    if (typeof target.closest === "function" && target.closest(INTERACTIVE_SELECTOR)) return true;
  } catch {
    /* ignore */
  }
  return false;
}

/** 가로로 스크롤 가능한 영역(표·레일 등) 안에서 시작한 터치인지. */
export function isInsideHorizontalScroller(target: SwipeTargetLike | null | undefined): boolean {
  let node: SwipeTargetLike | null | undefined = target;
  let depth = 0;
  while (node && depth < 8) {
    let overflowX = node.style?.overflowX;
    /* 실제 DOM 이면 계산된 스타일을 봅니다 — Tailwind `overflow-auto` 는 인라인 style 에 없습니다. */
    if (typeof getComputedStyle === "function" && typeof Element !== "undefined" && node instanceof Element) {
      try {
        overflowX = getComputedStyle(node).overflowX;
      } catch {
        /* ignore */
      }
    }
    if (
      (overflowX === "auto" || overflowX === "scroll") &&
      typeof node.scrollWidth === "number" &&
      typeof node.clientWidth === "number" &&
      node.scrollWidth > node.clientWidth + 4
    ) {
      return true;
    }
    node = node.parentElement;
    depth += 1;
  }
  return false;
}

export interface UseHorizontalSwipeOptions {
  onSwipe: (direction: SwipeDirection) => void;
  enabled?: boolean;
  threshold?: number;
  ratio?: number;
}

/** React 터치 핸들러 묶음 — 대상 영역(div 등)에 {...handlers} 로 펼쳐 씁니다. */
export function useHorizontalSwipe({ onSwipe, enabled = true, threshold = 60, ratio = 1.5 }: UseHorizontalSwipeOptions) {
  const start = useRef<{ x: number; y: number; t: number } | null>(null);

  const onTouchStart = (event: React.TouchEvent) => {
    if (!enabled) return;
    const touch = event.touches[0];
    if (!touch || event.touches.length > 1) {
      start.current = null;
      return;
    }
    const target = event.target as unknown as SwipeTargetLike | null;
    if (isSwipeBlockedTarget(target) || isInsideHorizontalScroller(target)) {
      start.current = null;
      return;
    }
    start.current = { x: touch.clientX, y: touch.clientY, t: Date.now() };
  };

  const onTouchEnd = (event: React.TouchEvent) => {
    const s = start.current;
    start.current = null;
    if (!enabled || !s) return;
    const touch = event.changedTouches[0];
    if (!touch) return;
    const direction = decideHorizontalSwipe(
      { dx: touch.clientX - s.x, dy: touch.clientY - s.y, durationMs: Date.now() - s.t },
      { threshold, ratio },
    );
    if (direction !== 0) onSwipe(direction);
  };

  const onTouchCancel = () => {
    start.current = null;
  };

  return { onTouchStart, onTouchEnd, onTouchCancel };
}
