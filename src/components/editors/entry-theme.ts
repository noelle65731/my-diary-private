/**
 * Shared visual theme & helpers for unified Create / Edit modals
 * (QuickCreateModal, EventDetail, TaskDetail).
 *
 * Palette from user swatch:
 * - 일정 (event):   #F7C600 (warm golden yellow, dark ink text)
 * - 할 일 (task):   #00492C (deep forest green, white text)
 * - 루틴 (routine): #1E3F7A (deep royal navy blue, white text)
 */

export type EntryKind = "event" | "task" | "routine";

export const ENTRY_THEME: Record<
  EntryKind,
  { bar: string; activeBg: string; activeText: string; border: string; label: string }
> = {
  event: {
    bar: "#F7C600",
    activeBg: "#F7C600",
    activeText: "#1F1B16",
    border: "#E0B300",
    label: "일정",
  },
  task: {
    bar: "#00492C",
    activeBg: "#00492C",
    activeText: "#FFFFFF",
    border: "#00492C",
    label: "할 일",
  },
  routine: {
    bar: "#1E3F7A",
    activeBg: "#1E3F7A",
    activeText: "#FFFFFF",
    border: "#1E3F7A",
    label: "루틴",
  },
};

export function wrapMemoSelection(
  el: HTMLTextAreaElement,
  marker: string,
  onChange: (next: string) => void,
) {
  const start = el.selectionStart ?? 0;
  const end = el.selectionEnd ?? 0;
  const val = el.value;
  const next = `${val.slice(0, start)}${marker}${val.slice(start, end)}${marker}${val.slice(end)}`;
  onChange(next);
  requestAnimationFrame(() => {
    el.focus();
    el.setSelectionRange(start + marker.length, end + marker.length);
  });
}
