"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Portal } from "@/components/common/primitives";
import { cn } from "@/lib/utils";

export interface CtxChipOption {
  label: string;
  active?: boolean;
  tone?: "default" | "warn" | "danger";
  onClick: () => void;
}

export interface CtxMenuEntry {
  key: string;
  label: string;
  icon?: React.ReactNode;
  tone?: "default" | "warn" | "danger";
  dividerBefore?: boolean;
  onClick: () => void;
  dataAttr?: string;
}

export interface CtxChipRow {
  key: string;
  label: string;
  options: CtxChipOption[];
  dividerBefore?: boolean;
}

/**
 * A131: 전 탭 공용 우클릭 컨텍스트 메뉴
 * - 상태/미루기 등 한 줄 칩 버튼(현재 상태 = 눌린 표시)
 * - 일반 액션 / 구분선 / 위험 액션(취소·삭제)
 */
export function ContextMenu({
  open,
  x,
  y,
  title,
  onClose,
  chipRows = [],
  items = [],
  dataTestId,
}: {
  open: boolean;
  x: number;
  y: number;
  title?: string;
  onClose: () => void;
  chipRows?: CtxChipRow[];
  items?: CtxMenuEntry[];
  dataTestId?: string;
}) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });

  useLayoutEffect(() => {
    if (!open) return;
    const width = menuRef.current?.offsetWidth ?? 232;
    const height = menuRef.current?.offsetHeight ?? 180;
    const margin = 8;
    const left = Math.max(margin, Math.min(x, window.innerWidth - width - margin));
    const top = Math.max(margin, Math.min(y, window.innerHeight - height - margin));
    setPos({ left, top });
  }, [open, x, y, chipRows.length, items.length]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (menuRef.current?.contains(event.target as Node)) return;
      onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    const onDismiss = () => onClose();
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("scroll", onDismiss, true);
    window.addEventListener("resize", onDismiss);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("scroll", onDismiss, true);
      window.removeEventListener("resize", onDismiss);
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <Portal>
      <div
        ref={menuRef}
        role="menu"
        data-context-menu={dataTestId}
        aria-label={title ? `${title} 메뉴` : "메뉴"}
        style={{ left: pos.left, top: pos.top }}
        className="fixed z-[70] min-w-[14.5rem] max-w-[18.5rem] animate-pop-in rounded-xl border border-paper-300 bg-white p-1.5 shadow-lift"
        onContextMenu={(event) => event.preventDefault()}
        onMouseDown={(event) => event.stopPropagation()}
        onClick={(event) => event.stopPropagation()}
      >
        {title ? (
          <p className="truncate px-2 py-1 text-[calc(11.5px*var(--fs))] font-semibold text-ink-400">
            {title}
          </p>
        ) : null}

        {chipRows.map((row) => (
          <div key={row.key}>
            {row.dividerBefore ? <div className="my-1 border-t border-paper-200" /> : null}
            <div className="flex flex-wrap items-center gap-1 px-2 py-1">
              <span className="mr-0.5 flex-none text-[calc(11px*var(--fs))] font-semibold text-ink-400">
                {row.label}
              </span>
              {row.options.map((opt) => (
                <button
                  key={opt.label}
                  type="button"
                  aria-pressed={!!opt.active}
                  onClick={() => {
                    onClose();
                    opt.onClick();
                  }}
                  className={cn(
                    "flex-none whitespace-nowrap rounded-md border px-1.5 py-0.5 text-[calc(11px*var(--fs))] font-semibold transition",
                    opt.active
                      ? opt.tone === "warn"
                        ? "border-amber-600 bg-amber-600 text-white"
                        : opt.tone === "danger"
                          ? "border-rose-600 bg-rose-600 text-white"
                          : "border-ink-900 bg-ink-900 text-white"
                      : opt.tone === "warn"
                        ? "border-amber-200 bg-amber-50/70 text-amber-700 hover:border-amber-400"
                        : opt.tone === "danger"
                          ? "border-rose-200 bg-rose-50/70 text-rose-600 hover:border-rose-400"
                          : "border-paper-300 bg-paper-50 text-ink-700 hover:border-ink-500 hover:bg-white",
                  )}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        ))}

        {items.map((item) => (
          <div key={item.key}>
            {item.dividerBefore ? <div className="my-1 border-t border-paper-200" /> : null}
            <button
              type="button"
              role="menuitem"
              data-ctx-item={item.dataAttr ?? item.key}
              onClick={() => {
                onClose();
                item.onClick();
              }}
              className={cn(
                "flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[calc(13.5px*var(--fs))] transition",
                item.tone === "danger"
                  ? "text-rose-600 hover:bg-rose-50"
                  : item.tone === "warn"
                    ? "text-amber-700 hover:bg-amber-50"
                    : "text-ink-800 hover:bg-paper-100",
              )}
            >
              {item.icon ? <span className="flex-none">{item.icon}</span> : null}
              <span className="truncate">{item.label}</span>
            </button>
          </div>
        ))}
      </div>
    </Portal>
  );
}
