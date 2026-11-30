/**
 * 프로젝트 색상 칩 — 테마마다 아홉 색(1~9번 슬롯).
 *
 * A54: nami님이 컨펌한 9색 확장 팔레트를 그대로 씁니다. 색값은 `globals.css` 의
 * `--pal-1` ~ `--pal-9` 변수에 있고, 설정에서 색감 테마를 바꾸면 아홉 색이 함께
 * 바뀝니다. 동그라미·점·밑줄은 원색 그대로(`--pal-N`), 카드 바탕만 아주 옅은
 * 틴트(`--pal-N-soft`)를 씁니다.
 *
 * Tailwind 는 소스에 그대로 적힌 클래스만 만들어 주므로, 아홉 색은 계산하지 말고
 * 한 줄씩 적어 둡니다.
 */
export type PastelKey = "c1" | "c2" | "c3" | "c4" | "c5" | "c6" | "c7" | "c8" | "c9";

export interface Pastel {
  key: PastelKey;
  /** 슬롯 이름 — 서랍의 색 버튼 설명에 씁니다. */
  label: string;
  /** 카드·행 바탕 (원색 16% 틴트) */
  bg: string;
  /** 카드 테두리 */
  border: string;
  /** 원색 100% 실선 테두리 — 배지·막대처럼 원색으로 꽉 채울 때 */
  edge: string;
  /** 팔레트 버튼·점의 동그라미 (원색 100%) */
  dot: string;
  /** A19: 월간 할 일 밑줄처럼 선으로 쓰는 같은 색(hex) */
  line: string;
  /** A55: 틴트·종이 위에서 읽히는 진한 같은 색 글자 */
  text: string;
  /** 원색 위에 얹는 글자색 */
  on: string;
}

export const PASTELS: Pastel[] = [
  {
    key: "c1",
    label: "색 1",
    bg: "bg-[var(--pal-1-soft)]",
    border: "border-[var(--pal-1-line)]",
    edge: "border-[var(--pal-1)]",
    dot: "bg-[var(--pal-1)]",
    line: "var(--pal-1)",
    text: "text-[color:var(--pal-1-text)]",
    on: "text-[color:var(--pal-1-on)]",
  },
  {
    key: "c2",
    label: "색 2",
    bg: "bg-[var(--pal-2-soft)]",
    border: "border-[var(--pal-2-line)]",
    edge: "border-[var(--pal-2)]",
    dot: "bg-[var(--pal-2)]",
    line: "var(--pal-2)",
    text: "text-[color:var(--pal-2-text)]",
    on: "text-[color:var(--pal-2-on)]",
  },
  {
    key: "c3",
    label: "색 3",
    bg: "bg-[var(--pal-3-soft)]",
    border: "border-[var(--pal-3-line)]",
    edge: "border-[var(--pal-3)]",
    dot: "bg-[var(--pal-3)]",
    line: "var(--pal-3)",
    text: "text-[color:var(--pal-3-text)]",
    on: "text-[color:var(--pal-3-on)]",
  },
  {
    key: "c4",
    label: "색 4",
    bg: "bg-[var(--pal-4-soft)]",
    border: "border-[var(--pal-4-line)]",
    edge: "border-[var(--pal-4)]",
    dot: "bg-[var(--pal-4)]",
    line: "var(--pal-4)",
    text: "text-[color:var(--pal-4-text)]",
    on: "text-[color:var(--pal-4-on)]",
  },
  {
    key: "c5",
    label: "색 5",
    bg: "bg-[var(--pal-5-soft)]",
    border: "border-[var(--pal-5-line)]",
    edge: "border-[var(--pal-5)]",
    dot: "bg-[var(--pal-5)]",
    line: "var(--pal-5)",
    text: "text-[color:var(--pal-5-text)]",
    on: "text-[color:var(--pal-5-on)]",
  },
  {
    key: "c6",
    label: "색 6",
    bg: "bg-[var(--pal-6-soft)]",
    border: "border-[var(--pal-6-line)]",
    edge: "border-[var(--pal-6)]",
    dot: "bg-[var(--pal-6)]",
    line: "var(--pal-6)",
    text: "text-[color:var(--pal-6-text)]",
    on: "text-[color:var(--pal-6-on)]",
  },
  {
    key: "c7",
    label: "색 7",
    bg: "bg-[var(--pal-7-soft)]",
    border: "border-[var(--pal-7-line)]",
    edge: "border-[var(--pal-7)]",
    dot: "bg-[var(--pal-7)]",
    line: "var(--pal-7)",
    text: "text-[color:var(--pal-7-text)]",
    on: "text-[color:var(--pal-7-on)]",
  },
  {
    key: "c8",
    label: "색 8",
    bg: "bg-[var(--pal-8-soft)]",
    border: "border-[var(--pal-8-line)]",
    edge: "border-[var(--pal-8)]",
    dot: "bg-[var(--pal-8)]",
    line: "var(--pal-8)",
    text: "text-[color:var(--pal-8-text)]",
    on: "text-[color:var(--pal-8-on)]",
  },
  {
    key: "c9",
    label: "색 9",
    bg: "bg-[var(--pal-9-soft)]",
    border: "border-[var(--pal-9-line)]",
    edge: "border-[var(--pal-9)]",
    dot: "bg-[var(--pal-9)]",
    line: "var(--pal-9)",
    text: "text-[color:var(--pal-9-text)]",
    on: "text-[color:var(--pal-9-on)]",
  },
];

const BY_KEY = new Map(PASTELS.map((pastel) => [pastel.key, pastel]));

/** A48 이전에 저장된 열 가지 파스텔 이름 → 지금의 아홉 슬롯. */
const LEGACY_KEYS: Record<string, PastelKey> = {
  rose: "c1",
  peach: "c2",
  lemon: "c3",
  mint: "c4",
  sky: "c5",
  lavender: "c6",
  sage: "c7",
  cream: "c8",
  aqua: "c9",
  lilac: "c9",
};

export function pastelByKey(key: PastelKey | string | null | undefined): Pastel | null {
  if (!key) return null;
  const direct = BY_KEY.get(key as PastelKey);
  if (direct) return direct;
  const legacy = LEGACY_KEYS[key];
  return legacy ? (BY_KEY.get(legacy) ?? null) : null;
}
