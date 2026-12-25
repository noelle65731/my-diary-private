/**
 * Shared visual theme & helpers for unified Create / Edit modals and detail sheets
 * (QuickCreateModal, EventDetail, TaskDetail, ArchiveDetail, BinderDetail, RoutineEditor).
 *
 * A118: five entry domains — palette confirmed by the user:
 * - 일정 (event):   #F7C600 (warm golden yellow, dark ink text)
 * - 할 일 (task):   #00492C (deep forest green, white text)
 * - 루틴 (routine): #1E3F7A (deep royal navy blue, white text)
 * - 아카이브 (archive): #6B1D2A (burgundy, white text)
 * - 바인더 (binder):    #5C4332 (warm brown, white text)
 */

export type EntryKind = "event" | "task" | "routine" | "archive" | "binder";

export interface EntryTheme {
  /** 6px top bar */
  bar: string;
  activeBg: string;
  activeText: string;
  border: string;
  label: string;
  /** soft 10% tint for fills */
  tint: string;
  /** ring / focus outline tint (38%) */
  ring: string;
  /** badge background (12%) */
  badgeBg: string;
  /** badge text color */
  badgeText: string;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const full = clean.length === 3 ? clean.split("").map((c) => c + c).join("") : clean;
  const n = Number.parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgba(hex: string, alpha: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function makeTheme(bar: string, activeText: string, label: string): EntryTheme {
  return {
    bar,
    activeBg: bar,
    activeText,
    border: bar,
    label,
    tint: rgba(bar, 0.1),
    ring: rgba(bar, 0.38),
    badgeBg: rgba(bar, 0.12),
    badgeText: bar,
  };
}

export const ENTRY_THEME: Record<EntryKind, EntryTheme> = {
  event: makeTheme("#F7C600", "#1F1B16", "일정"),
  task: makeTheme("#00492C", "#FFFFFF", "할 일"),
  routine: makeTheme("#1E3F7A", "#FFFFFF", "루틴"),
  archive: makeTheme("#6B1D2A", "#FFFFFF", "아카이브"),
  binder: makeTheme("#5C4332", "#FFFFFF", "바인더"),
};

export const ENTRY_KINDS: EntryKind[] = ["event", "task", "routine", "archive", "binder"];

/** 도메인 색(테마) 가져오기 — 모르는 값이면 일정으로 떨어집니다. */
export function entryThemeOf(kind: EntryKind): EntryTheme {
  return ENTRY_THEME[kind] ?? ENTRY_THEME.event;
}

/** 투명도 틴트 배경색 (기본 10%). */
export function entryTint(kind: EntryKind, alpha = 0.1): string {
  return rgba(entryThemeOf(kind).bar, alpha);
}

/** 링/포커스 테두리 색 (기본 38%). */
export function entryRing(kind: EntryKind, alpha = 0.38): string {
  return rgba(entryThemeOf(kind).bar, alpha);
}

/** 배지 색 — 진한 바탕용(글자 흰색/검정) 또는 옅은 바탕용. */
export function entryBadge(kind: EntryKind, soft = false): { backgroundColor: string; color: string; borderColor: string } {
  const theme = entryThemeOf(kind);
  if (soft) {
    return { backgroundColor: rgba(theme.bar, 0.12), color: theme.bar, borderColor: rgba(theme.bar, 0.32) };
  }
  return { backgroundColor: theme.activeBg, color: theme.activeText, borderColor: theme.activeBg };
}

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
