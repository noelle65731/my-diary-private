import type { ModeFilter, ProjectTask } from "./types";

export function cn(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(" ");
}

export function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

/** A16: a 분류 chip carries the `cat:` prefix so a category named `now` is not the NOW filter. */
export function categoryModeOf(name: string): string {
  return `cat:${name}`;
}

export function categoryNameOf(mode: string): string {
  return mode.startsWith("cat:") ? mode.slice(4) : mode;
}

export function matchesMode(
  mode: ModeFilter,
  item: { hidden: boolean; trash: boolean },
  categoryMode: string,
): boolean {
  if (item.trash) return false;
  // A6: `전체` is the default on every device and shows everything, hidden included.
  if (mode === "all") return true;
  // A112: `hidden` only filters in `now` mode — category chips (e.g. `cat:체험단`) always show all items in that category.
  if (mode === "now") return !item.hidden;
  if (mode === "custom") return !item.hidden;
  return categoryMode === categoryNameOf(mode);
}

/**
 * The Notion page of a record: its own `url`, or `notion.so/<id>` built from the page id.
 * An id that is not a Notion page id (demo rows, a row not yet saved) gives `""`, so the
 * UI can leave the link out instead of opening a page that does not exist.
 */
export function notionPageUrl(item: { id: string; url?: string | null }): string {
  const saved = (item.url ?? "").trim();
  if (/^https?:\/\//i.test(saved)) return saved;
  const bare = item.id.replace(/-/g, "");
  return /^[0-9a-f]{32}$/i.test(bare) ? `https://www.notion.so/${bare}` : "";
}

export function truncate(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

export function uid(prefix = "tmp"): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-4)}`;
}

export function isTypingTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return tag === "input" || tag === "textarea" || tag === "select" || target.isContentEditable;
}
