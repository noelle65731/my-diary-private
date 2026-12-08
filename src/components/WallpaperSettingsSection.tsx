"use client";

import { useEffect, useMemo, useState } from "react";
import { useUi } from "@/state/ui";
import { buildScriptableCode } from "@/lib/scriptable-template";

const PARAM_GUIDE: { param: string; place: string; desc: string }[] = [
  { param: "flow1", place: "잠금 왼쪽 (추천)", desc: "오늘 중심 롤링 — 지난 3일(3등분) + 오늘(넓게 강조, +N 표기)" },
  { param: "flow2", place: "잠금 오른쪽 (추천)", desc: "오늘 중심 롤링 — 다음 3일(내일·모레·글피, 오늘과 동일 크기)" },
  { param: "week1", place: "잠금 왼쪽", desc: "이번 주 앞 3일 (평일 넓게 / 토·일 살짝 좁게, 일·월 시작 자동 동기화)" },
  { param: "week2", place: "잠금 오른쪽", desc: "이번 주 뒤 4일 (평일 넓게 / 토·일 살짝 좁게, +N 표기)" },
  { param: "today", place: "잠금 · 바탕화면", desc: "오늘 일정·할 일 (바탕화면에서는 하단 루틴 1줄 포함)" },
  { param: "upcoming", place: "잠금 · 바탕화면", desc: "내일부터 7일간 미완료 일정·할 일 (today와 중복 없음)" },
  { param: "month", place: "바탕화면 (4×4 · 4×6)", desc: "이번 달 달력 (세로 컬러 바 + 4~5글자 선명, 4×6 초대형 꽉 채움)" },
  { param: "week / flow", place: "바탕화면 (중 · 대 · 4×6)", desc: "이번 주 7일 표(week) 또는 오늘 중심 7일 표(flow)" },
  { param: "priority", place: "바탕화면 (4×4 · 4×6)", desc: "우선순위 4분면 (빈 칸이어도 꽉 채움 2×2)" },
  { param: "habits", place: "바탕화면 (중 · 대 · 4×6)", desc: "주간 해빗 (활성 루틴 상위 6개 × 7일 + N/7)" },
];

export function WallpaperSettingsSection() {
  const { notify } = useUi();

  const [token, setToken] = useState<string>("");
  const [origin, setOrigin] = useState<string>("https://my-diary-private.vercel.app");
  const [showCode, setShowCode] = useState(false);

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
      notify("Scriptable 완성 코드를 복사했습니다! 앱에 그대로 붙여넣기 하세요.", "success");
    } catch {
      notify("복사에 실패했습니다. 아래 '코드 펼쳐보기'에서 직접 복사해 주세요.", "error");
    }
  };

  return (
    <div className="space-y-4" data-widget-settings="true">
      <div>
        <p className="text-[calc(15.5px*var(--fs))] font-semibold text-ink-900">
          아이폰 진짜 네이티브 위젯 (Scriptable · 100% 무료)
        </p>
        <p className="mt-0.5 text-[calc(13.5px*var(--fs))] leading-relaxed text-ink-500">
          내 기존 배경화면(사진 셔플)은 <strong>1도 건드리지 않고</strong>, 잠금화면과 홈 화면에 진짜 iOS 위젯을 띄워 노션과 자동 동기화합니다. <strong>NOW 숨김 항목은 자동 제외</strong>되어 회사에서도 안심하고 쓸 수 있어요!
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
            <b>② 코드 붙여넣기</b>: 오른쪽 위 <code>+</code> → 위에서 복사한 코드 붙여넣기 → 상단 제목 눌러 <b>나의 다이어리</b>로 이름 저장 → <b>Done</b>.
          </li>
          <li>
            <b>③ 잠금화면·홈 화면에 위젯 추가</b>:
            <br />• <b>잠금화면</b>: 배경화면 길게 누르기 → 사용자화 → 시계 아래 위젯 추가 → <b>Scriptable</b> 직사각형(최대 2개 나란히 가능!) → 위젯 탭해서 스크립트 <b>나의 다이어리</b> 선택.
            <br />• <b>홈 화면</b>: 빈 공간 길게 누르기 → <code>+</code> → <b>Scriptable</b>(소/중/대 선택) → 위젯 길게 눌러 <b>위젯 편집</b> → 스크립트 <b>나의 다이어리</b> 선택 후 아래 <b>매개변수(Parameter)</b>에 원하는 보기 입력!
          </li>
        </ol>
      </div>

      {/* 매개변수(보기) 표 */}
      <div className="space-y-2 rounded-2xl border border-paper-300 bg-paper-50/70 p-3.5">
        <p className="text-[calc(14px*var(--fs))] font-semibold text-ink-900">3. 위젯 편집 → 매개변수(Parameter) 종류</p>
        <p className="text-[calc(12.5px*var(--fs))] text-ink-500">
          뒤에 <code>-sun</code>(일요일 시작), <code>-mon</code>(월요일 시작), <code>-dark</code>, <code>-light</code>를 붙일 수 있어요! (예: <code>month-mon</code>, <code>priority-dark</code>) · 위젯 터치 시 해당 다이어리 화면으로 열리려면 <b>When Interacting = Open App</b>으로 두세요.
        </p>
        <div className="overflow-hidden rounded-xl border border-paper-200 bg-white">
          <table className="w-full text-left text-[calc(12.5px*var(--fs))]">
            <thead className="bg-paper-100 text-ink-600">
              <tr>
                <th className="px-2.5 py-1.5 font-semibold">매개변수</th>
                <th className="px-2.5 py-1.5 font-semibold">추천 위치</th>
                <th className="px-2.5 py-1.5 font-semibold">표시 내용</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-paper-200 text-ink-700">
              {PARAM_GUIDE.map((row) => (
                <tr key={row.param}>
                  <td className="px-2.5 py-1.5 font-mono font-semibold text-ink-900">{row.param}</td>
                  <td className="px-2.5 py-1.5 text-ink-500">{row.place}</td>
                  <td className="px-2.5 py-1.5">{row.desc}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
