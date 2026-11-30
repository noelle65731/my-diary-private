import type { Tone } from "@/components/common/tone";
import { PASTELS } from "@/components/common/pastels";

/**
 * A55: 일정·분류 색은 프로젝트 색상 칩과 같은 **테마별 아홉 색**
 * (`globals.css` 의 `--pal-1` ~ `--pal-9`) 입니다. 설정에서 색감 테마를 바꾸면
 * 일정 막대·배지·할 일·루틴 색도 그 테마의 원색으로 함께 바뀝니다.
 *
 * `default` 는 "분류 기본색을 그대로 쓰겠다"는 뜻이라 색값(tone)이 없습니다.
 * 예전에 저장된 열 가지 이름(`회색`·`파랑`…, 프로젝트 파스텔 `mint`·`rose`…)은
 * `eventColorKeyOf` 가 아홉 슬롯으로 옮겨 읽으므로 저장값이 깨지지 않습니다.
 */
export type EventColorKey =
  | "default"
  | "c1"
  | "c2"
  | "c3"
  | "c4"
  | "c5"
  | "c6"
  | "c7"
  | "c8"
  | "c9";

export interface EventColorChoice {
  key: EventColorKey;
  /** 노션 `색` select 와 팔레트 버튼의 이름 */
  label: string;
  /** 팔레트 버튼의 동그라미 */
  swatch: string;
  /** 기본은 분류 색을 그대로 쓰므로 비어 있습니다. */
  tone: Tone | null;
}

/** 아홉 색의 원색(100%) 값은 `PASTELS` 한 곳에만 적혀 있습니다. */
function toneOfPalette(index: number): Tone {
  const pastel = PASTELS[index]!;
  return {
    text: pastel.text,
    bg: pastel.dot,
    border: pastel.edge,
    dot: pastel.dot,
    soft: pastel.bg,
    solid: pastel.dot,
    solidText: pastel.on,
  };
}

export const EVENT_COLORS: EventColorChoice[] = [
  { key: "default", label: "기본", swatch: "bg-white border border-ink-300", tone: null },
  ...PASTELS.map((pastel, index) => ({
    key: pastel.key as EventColorKey,
    label: pastel.label,
    swatch: `${pastel.dot} border border-black/10`,
    tone: toneOfPalette(index),
  })),
];

const BY_KEY = new Map(EVENT_COLORS.map((choice) => [choice.key, choice]));
const BY_LABEL = new Map(EVENT_COLORS.map((choice) => [choice.label, choice]));

/**
 * A55 이전에 저장된 색 이름 → 지금의 아홉 슬롯.
 * - A40~A54 의 노션 `색` select 이름(회색·파랑 …)
 * - A48 이전 프로젝트 파스텔 이름(mint·rose …)
 * 색감이 테마마다 달라 완벽히 같지는 않지만, 저장값이 사라지거나 깨지지 않게
 * 가장 가까운 슬롯으로 옮깁니다.
 */
const LEGACY_KEYS: Record<string, EventColorKey> = {
  회색: "c3",
  갈색: "c8",
  주황: "c6",
  노랑: "c4",
  초록: "c7",
  파랑: "c1",
  보라: "c9",
  분홍: "c9",
  연분홍: "c9",
  빨강: "c6",
  gray: "c3",
  grey: "c3",
  brown: "c8",
  orange: "c6",
  yellow: "c4",
  green: "c7",
  blue: "c1",
  purple: "c9",
  pink: "c9",
  red: "c6",
  rose: "c9",
  peach: "c6",
  lemon: "c4",
  mint: "c7",
  sky: "c1",
  lavender: "c9",
  sage: "c7",
  cream: "c8",
  aqua: "c2",
  lilac: "c9",
};

/** A55: 저장값(키·노션 이름·예전 이름) 하나를 지금의 색 키로 읽습니다. */
export function eventColorKeyOf(value: string | null | undefined): EventColorKey | null {
  if (!value) return null;
  const clean = value.trim();
  if (!clean) return null;
  const byKey = BY_KEY.get(clean as EventColorKey);
  if (byKey) return byKey.key;
  const byLabel = BY_LABEL.get(clean);
  if (byLabel) return byLabel.key;
  return LEGACY_KEYS[clean] ?? null;
}

/** 색 키를 노션 select 선택지 이름으로 — 저장할 때 씁니다. */
export function eventColorLabel(key: EventColorKey | null | undefined): string {
  if (!key || key === "default") return "";
  return BY_KEY.get(key)?.label ?? "";
}

export function eventColorTone(key: EventColorKey | null | undefined): Tone | null {
  if (!key) return null;
  return BY_KEY.get(key)?.tone ?? null;
}

export const EVENT_COLOR_KEYS = EVENT_COLORS.map((choice) => choice.key);

/** A55: 노션 선택지로 준비해 둘 이름 — `기본`은 비우는 값이라 넣지 않습니다. */
export const EVENT_COLOR_OPTION_LABELS = EVENT_COLORS.filter((choice) => choice.key !== "default").map(
  (choice) => choice.label,
);
