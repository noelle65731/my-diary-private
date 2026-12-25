/**
 * A104(RowDay P1-4): 음력 1일·15일 라벨 — 외부 패키지 없이 브라우저·Node의 국제화 API
 * (`Intl.DateTimeFormat` 의 `dangi` 역법 = 한국 단기/음력)를 그대로 씁니다.
 *
 *  · 로컬 시간대(KST) 정오 기준으로 그 날의 음력 월·일을 읽습니다.
 *  · 1일과 15일만 `음 11.15` 처럼 보여 줍니다(그 밖의 날은 null).
 *  · 윤달은 `음 윤6.1` 처럼 그대로 적습니다.
 */

const FORMATTER =
  typeof Intl !== "undefined" ? new Intl.DateTimeFormat("ko-KR-u-ca-dangi", { month: "numeric", day: "numeric" }) : null;

export interface LunarMonthDay {
  /** 표시용 월 — 윤달이면 `윤6` */
  month: string;
  day: number;
}

export function lunarMonthDay(iso: string | null | undefined): LunarMonthDay | null {
  if (!FORMATTER || !iso) return null;
  const day = iso.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  try {
    const at = new Date(`${day}T12:00:00`);
    if (Number.isNaN(at.getTime())) return null;
    let monthRaw = "";
    let dayRaw = "";
    for (const part of FORMATTER.formatToParts(at)) {
      if (part.type === "month") monthRaw = part.value;
      if (part.type === "day") dayRaw = part.value;
    }
    const month = monthRaw.replace(/[^0-9윤]/g, "");
    const dayNumber = Number(dayRaw.replace(/[^0-9]/g, ""));
    if (!month || !Number.isFinite(dayNumber) || dayNumber <= 0) return null;
    return { month, day: dayNumber };
  } catch {
    return null;
  }
}

/** 음력 1일·15일이면 `음 11.15`, 아니면 null. */
export function lunarLabel(iso: string | null | undefined): string | null {
  const md = lunarMonthDay(iso);
  if (!md) return null;
  if (md.day !== 1 && md.day !== 15) return null;
  return `음 ${md.month}.${md.day}`;
}

/**
 * A119: 월간 보기 날짜 숫자 옆 초소형 음력 — 같은 규칙(1일·15일만)을 `11.15` 처럼 짧게 적습니다.
 * `showLunar` 설정이 꺼져 있으면 null 입니다.
 */
export function lunarShortLabel(iso: string | null | undefined, showLunar = true): string | null {
  if (!showLunar) return null;
  const md = lunarMonthDay(iso);
  if (!md) return null;
  if (md.day !== 1 && md.day !== 15) return null;
  return `${md.month}.${md.day}`;
}
