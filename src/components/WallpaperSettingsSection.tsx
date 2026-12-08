"use client";

import { useEffect, useMemo, useState } from "react";
import { useUi } from "@/state/ui";
import { buildScriptableCode } from "@/lib/scriptable-template";

const CORE_PARAMS: { param: string; place: string; desc: string }[] = [
  { param: "focus1 / focus2", place: "잠금 좌·우 (추천)", desc: "4일 집중 — 어제·오늘(✓ 포함) / 내일·모레 · 13pt 굵게 · 3개까지 표시, 4개+는 +N" },
  { param: "month", place: "바탕화면 (4×4 · 4×6)", desc: "월간 달력 — 주간 가로선 + 세로 컬러 바 + 4×6 초대형 꽉 채움" },
  { param: "priority", place: "바탕화면 (4×4 · 4×6)", desc: "우선순위 4분면 — 화이트 + 아이보리 굵은 테두리(2px) 4칸" },
  { param: "week", place: "바탕화면 (중·대·4×6)", desc: "이번 주 7일 가로 표 (엑셀 스타일 · 일/월 시작 자동 연동)" },
];

const EXTRA_PARAMS: { param: string; place: string; desc: string }[] = [
  { param: "flow1 / flow2", place: "잠금 좌·우", desc: "오늘 중심 7일 롤링 (지난 3일+오늘 / 다음 3일)" },
  { param: "week1 / week2", place: "잠금 좌·우", desc: "이번 주 7일 고정 분할 (앞 3일 / 뒤 4일 · 평일 넓게)" },
  { param: "today / upcoming", place: "잠금 · 바탕화면", desc: "오늘만(바탕화면은 루틴 1줄 포함) / 내일부터 7일 미완료 (중복 없음)" },
  { param: "flow / habits", place: "바탕화면 (중·대·4×6)", desc: "오늘 중심 7일 가로 표 / 주간 해빗 상위 6개 × 7일" },
];

export function WallpaperSettingsSection() {
  const { notify } = useUi();

  const [token, setToken] = useState<string>("");
  const [origin, setOrigin] = useState<string>("https://my-diary-private.vercel.app");
  const [showCode, setShowCode] = useState(false);
  const [showExtra, setShowExtra] = useState(false);

  useEffect(() => {
    if (typeof window !== "undefined") setOrigin(window.location.origin);
    let alive = true;
    void fetch("/api/wallpaper/token", { cache: "no-store" })
      .then((res) => res.json())
      .then((json: { ok?: boolean; token?: string }) => {
        if (alive && json.ok && json.token) setToken(json.token);
      })
      .catch(() => {
        /* ignore */
      });
    return () => {
      alive = false;
    };
  }, []);

  const scriptCode = useMemo(() => buildScriptableCode({ origin, token }), [origin, token]);

  const copyScript = async () => {
    try {
      await navigator.clipboard.writeText(scriptCode);
      notify("Scriptable v3 완성 코드를 복사했습니다! 앱에 그대로 붙여넣기 하세요.", "success");
    } catch {
      notify("복사에 실패했습니다. 아래 '코드 펼쳐보기'에서 직접 복사해 주세요.", "error");
    }
  };

  return (
    <div className="space-y-4" data-widget-settings="true">
      <div>
        <p className="text-[calc(15.5px*var(--fs))] font-semibold text-ink-900">
          아이폰 진짜 네이티브 위젯 (Scriptable v3 · 100% 무료)
        </p>
        <p className="mt-0.5 text-[calc(13.5px*var(--fs))] leading-relaxed text-ink-500">
          내 배경화면(사진 셔플)은 유지하면서 잠금화면·바탕화면에 자동 동기화됩니다. <strong>NOW 숨김 항목 자동 제외</strong> · <strong>오프라인 캐시 내장</strong> · <strong>라이트/다크 자동 전환</strong>.
        </p>
      </div>

      {/* 1클릭 스크립트 복사 카드 */}
      <div className="space-y-2.5 rounded-2xl border border-paper-300 bg-paper-50/80 p-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-[calc(14px*var(--fs))] font-semibold text-ink-900">1. 완성 위젯 코드 복사 (비밀 키 자동 포함)</p>
            <p className="text-[calc(12.5px*var(--fs))] text-ink-500">
              주 시작 요일(일/월)도 노션 설정과 자동으로 맞춰집니다.
            </p>
          </div>
          <button type="button" onClick={() => void copyScript()} className="btn-primary btn-xs">
            완성 코드 1클릭 복사
          </button>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowCode((v) => !v)}
            className="btn-ghost btn-xs text-ink-500"
          >
            {showCode ? "코드 접기" : "코드 미리보기 / 수동 복사"}
          </button>
        </div>
        {showCode ? (
          <textarea
            readOnly
            value={scriptCode}
            rows={8}
            className="w-full rounded-xl border border-paper-300 bg-white p-2 font-mono text-[11px] text-ink-700"
          />
        ) : null}
      </div>

      {/* 3단계 1분 설치 가이드 */}
      <div className="space-y-2 rounded-2xl border border-paper-300 bg-white p-3.5">
        <p className="text-[calc(14px*var(--fs))] font-semibold text-ink-900">2. 아이폰 1분 설치 방법</p>
        <ol className="space-y-1.5 text-[calc(13px*var(--fs))] leading-relaxed text-ink-600">
          <li>
            <b>① 앱 설치</b>: App Store에서 무료 앱 <b>Scriptable</b> 설치 후 실행.
          </li>
          <li>
            <b>② 코드 붙여넣기</b>: 오른쪽 위 <code>+</code> → 복사한 코드 붙여넣기 → 이름 <b>나의 다이어리</b> 저장 → <b>Done</b>.
          </li>
          <li>
            <b>③ 위젯 추가 &amp; 터치 설정</b>: 잠금화면(직사각형 2개) 또는 홈 화면(소·중·대·4×6)에 <b>Scriptable</b> 추가 → <b>위젯 편집</b> → 스크립트 선택, <b>When Interacting = Run Script</b>(터치 시 새로고침 후 바로 홈 복귀!), <b>Parameter</b>에 아래 단어 입력!
          </li>
        </ol>
      </div>

      {/* 추천 핵심 4종 + 보조 목록 */}
      <div className="space-y-2 rounded-2xl border border-paper-300 bg-paper-50/70 p-3.5">
        <p className="text-[calc(14px*var(--fs))] font-semibold text-ink-900">3. 자주 쓰는 핵심 Parameter 4종</p>
        <p className="text-[calc(12.5px*var(--fs))] text-ink-500">
          뒤에 <code>-sun</code>(일요일 시작), <code>-mon</code>(월요일 시작), <code>-dark</code>, <code>-light</code>, <code>-link</code>(Safari 열기)를 붙일 수 있어요!
        </p>
        <div className="overflow-hidden rounded-xl border border-paper-200 bg-white">
          <table className="w-full text-left text-[calc(12.5px*var(--fs))]">
            <thead className="bg-paper-100 text-ink-600">
              <tr>
                <th className="px-2.5 py-1.5 font-semibold">Parameter</th>
                <th className="px-2.5 py-1.5 font-semibold">추천 위치</th>
                <th className="px-2.5 py-1.5 font-semibold">표시 내용</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-paper-200 text-ink-700">
              {CORE_PARAMS.map((row) => (
                <tr key={row.param}>
                  <td className="px-2.5 py-1.5 font-mono font-semibold text-ink-900">{row.param}</td>
                  <td className="px-2.5 py-1.5 text-ink-500">{row.place}</td>
                  <td className="px-2.5 py-1.5">{row.desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <button
          type="button"
          onClick={() => setShowExtra((v) => !v)}
          className="btn-ghost btn-xs text-ink-500"
        >
          {showExtra ? "보조 매개변수 접기" : "보조 매개변수 4종 더 보기 (flow · week1/2 · today · habits)"}
        </button>

        {showExtra ? (
          <div className="overflow-hidden rounded-xl border border-paper-200 bg-white">
            <table className="w-full text-left text-[calc(12.5px*var(--fs))]">
              <tbody className="divide-y divide-paper-200 text-ink-700">
                {EXTRA_PARAMS.map((row) => (
                  <tr key={row.param}>
                    <td className="px-2.5 py-1.5 font-mono font-semibold text-ink-900">{row.param}</td>
                    <td className="px-2.5 py-1.5 text-ink-500">{row.place}</td>
                    <td className="px-2.5 py-1.5">{row.desc}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </div>
    </div>
  );
}
