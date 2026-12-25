/**
 * A122: `오늘` 버튼으로 이동했을 때 오늘 칸/행을 스크롤 영역 한가운데로 옮깁니다.
 * 말일(25~31일)이 화면 아래에 있어도 스크롤하지 않고 오늘이 보이도록.
 */

export interface ScrollRect {
  top: number;
  height: number;
}

/**
 * 오늘 요소가 스크롤 영역 가운데 오도록 하는 scrollTop 값을 계산합니다.
 * 순수 함수라 단위 테스트로 검증합니다(범위 밖은 0~maxScroll 로 자른다).
 */
export function centeredScrollTop(
  currentTop: number,
  elTop: number,
  viewTop: number,
  viewHeight: number,
  elHeight: number,
  maxScroll: number,
): number {
  const raw = currentTop + (elTop - viewTop) - (viewHeight - elHeight) / 2;
  if (!Number.isFinite(raw)) return Math.max(0, currentTop || 0);
  return Math.max(0, Math.min(Math.max(0, maxScroll), raw));
}

/** A122: 오늘을 가리키는 화면 요소를 찾습니다 — 월간 칸·주간 오늘 열·기타 앵커 순. */
export function pickTodaySelector(today: string): string[] {
  const clean = today.slice(0, 10);
  return [`[data-month-cell="${clean}"]`, `[data-today-anchor="${clean}"]`, `[data-today="true"]`];
}

/** 오늘 요소를 찾습니다. (DOM 없이 단위 테스트할 때는 querySelector 만 있는 가짜 root 도 받습니다.) */
export function findTodayElement(root: ParentNode | null, today: string): HTMLElement | null {
  if (!root) return null;
  for (const selector of pickTodaySelector(today)) {
    const el = root.querySelector<HTMLElement>(selector);
    if (el) return el;
  }
  return null;
}

/** 가장 가까운 세로 스크롤 영역을 찾습니다. */
export function findScrollableAncestor(el: HTMLElement | null): HTMLElement | null {
  if (!el || typeof getComputedStyle !== "function") return null;
  let node: HTMLElement | null = el.parentElement;
  while (node) {
    const style = getComputedStyle(node);
    const overflowY = style.overflowY;
    if ((overflowY === "auto" || overflowY === "scroll") && node.scrollHeight > node.clientHeight + 4) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

export function prefersReducedMotion(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") return false;
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/**
 * 오늘 요소를 스크롤 영역 한가운데로 부드럽게 옮깁니다.
 * 안쪽 스크롤 영역이 있으면 그 영역만 움직이고(바깥 화면은 그대로),
 * 없으면 scrollIntoView(block: center)로 처리합니다.
 */
export function scrollTodayIntoCenter(
  root: ParentNode | null,
  today: string,
  options?: { smooth?: boolean },
): boolean {
  const el = findTodayElement(root, today);
  if (!el) return false;
  const smooth = options?.smooth !== false && !prefersReducedMotion();
  const behavior: ScrollBehavior = smooth ? "smooth" : "auto";
  const scroller = findScrollableAncestor(el);
  if (scroller) {
    const elRect = scroller ? el.getBoundingClientRect() : null;
    const viewRect = scroller.getBoundingClientRect();
    const top = elRect
      ? centeredScrollTop(
          scroller.scrollTop,
          elRect.top,
          viewRect.top,
          viewRect.height,
          elRect.height,
          scroller.scrollHeight - scroller.clientHeight,
        )
      : 0;
    try {
      scroller.scrollTo({ top, behavior });
    } catch {
      scroller.scrollTop = top;
    }
    return true;
  }
  try {
    el.scrollIntoView({ block: "center", inline: "nearest", behavior });
  } catch {
    try {
      el.scrollIntoView();
    } catch {
      /* ignore */
    }
  }
  return true;
}
