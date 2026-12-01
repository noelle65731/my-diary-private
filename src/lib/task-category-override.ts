/**
 * Tracks tasks whose category was explicitly overridden individually
 * (different from their parent project's category).
 *
 * When a project's category changes (e.g. 개인 → 체험단), child tasks that are NOT
 * marked as overridden (and still match the project's previous category) automatically
 * inherit the new category, while individually overridden tasks keep their own category.
 */
const STORAGE_KEY = "my-diary:task-cat-override:v1";

function readMap(): Record<string, true> {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") return {};
    const out: Record<string, true> = {};
    for (const [key, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (value === true) out[key] = true;
    }
    return out;
  } catch {
    return {};
  }
}

function writeMap(map: Record<string, true>) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
  } catch {
    /* ignore storage quota */
  }
}

export function isTaskCategoryOverridden(taskId: string): boolean {
  return readMap()[taskId] === true;
}

export function setTaskCategoryOverridden(taskId: string, overridden: boolean): void {
  const map = readMap();
  if (overridden) {
    if (map[taskId]) return;
    map[taskId] = true;
  } else {
    if (!map[taskId]) return;
    delete map[taskId];
  }
  writeMap(map);
}
