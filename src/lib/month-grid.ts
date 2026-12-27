/**
 * A135(W-01): 월간 달력 그리드의 주 수 — 35칸(5주)으로 충분한지, 42칸(6주)이 필요한지.
 *
 * 예전 판정(`addDaysISO(mStart, 28).slice(0,7) !== month ? 28 : 35`)은 29번째 칸만 봐서
 * 6주가 필요한 달(예: 월요일 시작 2026-03·2026-08·2026-11·2027-05, 일요일 시작 2026-05 등)의
 * 월말을 잘라냈습니다.
 *
 * 판정은 "35번째 칸(마지막 칸)이 이 달의 말일 이상인가"입니다 — 35번째 칸이 아직 같은 달이어도
 * 그 달 말일 전이면(예: 월요일 시작 2026-03 → 35번째 칸 = 3/29) 말일(3/31)이 잘립니다.
 * 35번째 칸이 말일 이상이면 35칸으로 충분하고, 아니면 42칸(6주)입니다.
 */
import { addDaysISO } from "./date";

function lastDayOfMonth(month: string): string {
  const year = Number(month.slice(0, 4));
  const month0 = Number(month.slice(5, 7)) - 1;
  const last = new Date(year, month0 + 1, 0).getDate();
  return `${month.slice(0, 7)}-${String(last).padStart(2, "0")}`;
}

export function monthGridLength(monthStartISO: string, month: string): 35 | 42 {
  const lastCell = addDaysISO(monthStartISO, 34);
  return lastCell >= lastDayOfMonth(month) ? 35 : 42;
}
