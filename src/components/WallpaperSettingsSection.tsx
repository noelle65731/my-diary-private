"use client";

import { useEffect, useState } from "react";
import { useSettings } from "@/state/settings";
import { useUi } from "@/state/ui";
import { Segmented } from "@/components/common/primitives";
import { cn } from "@/lib/utils";

type WallpaperMode = "month" | "week-strip" | "priority-today" | "priority-week" | "split" | "week-board" | "habits";
type WallpaperTheme = "dark" | "light";
type WallpaperBg = "transparent" | "solid";

const MODES: { key: WallpaperMode; label: string; desc: string }[] = [
  { key: "month", label: "월간 캘린더", desc: "올해 진행률 + 4~5주 달력" },
  { key: "week-strip", label: "이번 주 1줄 (접기)", desc: "올해 진행률 + 이번 주 7칸만" },
  { key: "priority-today", label: "우선순위 (오늘)", desc: "오늘 기준 4분면" },
  { key: "priority-week", label: "우선순위 (이번 주)", desc: "상단 7일 + 주간 4분면" },
  { key: "split", label: "오늘 + 미니달력", desc: "좌측 오늘 일정·할일 / 우측 달력·루틴" },
  { key: "week-board", label: "주간 진행 보드", desc: "시작 전 · 진행 중 · 완료" },
  { key: "habits", label: "주간 해빗 (6개)", desc: "활성 루틴 상위 6개 × 월~일" },
];

const SHORTCUT_LINKS: { label: string; path: string }[] = [
  { label: "주간 캘린더", path: "/?tab=calendar&view=week" },
  { label: "월간 캘린더", path: "/?tab=calendar&view=month" },
  { label: "프로젝트 목록", path: "/?tab=projects&view=tracks" },
  { label: "우선순위 4분면", path: "/?tab=projects&view=priority" },
  { label: "회고 탭", path: "/?tab=review" },
];

export function WallpaperSettingsSection() {
  const { settings } = useSettings();
  const { notify } = useUi();

  const [mode, setMode] = useState<WallpaperMode>("split");
  const [theme, setTheme] = useState<WallpaperTheme>("dark");
  const [bg, setBg] = useState<WallpaperBg>("transparent");
  const [token, setToken] = useState<string>("");
  const [origin, setOrigin] = useState<string>("https://my-diary-private.vercel.app");
  const [previewTick, setPreviewTick] = useState(0);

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

  const weekStart = settings.weekStartsOn;
  const bgParam = bg === "transparent" ? "&bg=transparent" : "";
  const previewSrc = `/api/wallpaper?mode=${mode}&theme=${theme}${bgParam}&weekStart=${weekStart}&t=${previewTick}`;
  const shortcutUrl = `${origin}/api/wallpaper?mode=${mode}&theme=${theme}${bgParam}&weekStart=${weekStart}${token ? `&secret=${token}` : ""}`;

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      notify(`${label} 주소를 복사했습니다!`, "success");
    } catch {
      notify("복사에 실패했습니다. 직접 길게 눌러 복사해 주세요.", "error");
    }
  };

  return (
    <div className="space-y-4" data-wallpaper-settings="true">
      <div>
        <p className="text-[calc(15.5px*var(--fs))] font-semibold text-ink-900">아이폰 잠금화면 위젯 (Pretendard · 100% 무료)</p>
        <p className="mt-0.5 text-[calc(13.5px*var(--fs))] leading-relaxed text-ink-500">
          <strong>배경 투명(내 사진 위 얹기)</strong>을 고르면 내 아이폰 배경화면 사진(셔플 포함) 위에 반투명 위젯만 깔끔하게 올라갑니다!
        </p>
      </div>

      {/* 7가지 보기 선택 */}
      <div className="space-y-1.5">
        <p className="label">보기 선택 (7종)</p>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
          {MODES.map((m) => (
            <button
              key={m.key}
              type="button"
              onClick={() => setMode(m.key)}
              className={cn(
                "rounded-xl border px-2.5 py-2 text-left transition",
                mode === m.key
                  ? "border-ink-900 bg-ink-900 text-white"
                  : "border-paper-300 bg-white text-ink-800 hover:border-ink-400",
              )}
            >
              <span className="block text-[calc(13.5px*var(--fs))] font-semibold">{m.label}</span>
              <span className={cn("mt-0.5 block text-[calc(11.5px*var(--fs))]", mode === m.key ? "text-white/75" : "text-ink-400")}>
                {m.desc}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* 테마 & 배경 투명 선택 */}
      <div className="flex flex-wrap items-center gap-2">
        <Segmented<WallpaperTheme>
          value={theme}
          onChange={setTheme}
          size="sm"
          options={[
            { value: "dark", label: "다크 글래스" },
            { value: "light", label: "라이트 글래스" },
          ]}
        />
        <Segmented<WallpaperBg>
          value={bg}
          onChange={setBg}
          size="sm"
          options={[
            { value: "transparent", label: "내 사진 위 투명" },
            { value: "solid", label: "단색 배경" },
          ]}
        />
        <button
          type="button"
          onClick={() => setPreviewTick((n) => n + 1)}
          className="btn-outline btn-xs ml-auto bg-white"
        >
          새로고침
        </button>
      </div>

      {/* 실시간 미리보기 + 단축어 URL 복사 */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[195px_minmax(0,1fr)]">
        <div
          className="mx-auto w-[195px] overflow-hidden rounded-[26px] border-4 border-ink-900 shadow-soft"
          style={{
            background:
              bg === "transparent"
                ? "linear-gradient(155deg, #2563EB 0%, #1E40AF 45%, #3B82F6 100%)"
                : "#0B1120",
          }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={previewSrc}
            alt="잠금화면 위젯 미리보기"
            className="block aspect-[1170/2532] w-full object-cover"
          />
        </div>

        <div className="space-y-3">
          <div className="space-y-1.5 rounded-2xl border border-paper-300 bg-paper-50/80 p-3">
            <p className="text-[calc(13.5px*var(--fs))] font-semibold text-ink-800">1. 이 보기의 위젯 이미지 주소</p>
            <p className="break-all rounded-lg bg-white px-2 py-1.5 font-mono text-[11px] text-ink-600">
              {shortcutUrl}
            </p>
            <button
              type="button"
              onClick={() => void copyText(shortcutUrl, "위젯 이미지")}
              className="btn-primary btn-xs w-full justify-center"
            >
              위젯 이미지 주소 복사
            </button>
          </div>

          <div className="space-y-1.5 rounded-2xl border border-paper-300 bg-white p-3">
            <p className="text-[calc(13.5px*var(--fs))] font-semibold text-ink-800">
              2. 아이폰 단축어 설정 ({bg === "transparent" ? "내 사진 위 얹기" : "단색 배경"})
            </p>
            {bg === "transparent" ? (
              <ol className="space-y-1 text-[calc(12.5px*var(--fs))] leading-relaxed text-ink-600">
                <li>
                  <b>① 사진 찾기</b>: 앨범 = 내 <b>배경화면</b> 앨범, 정렬 = <b>임의</b>, 제한 켜고 <b>1개</b> (매번 다른 배경사진 자동 회전!)
                </li>
                <li>
                  <b>② URL 콘텐츠 가져오기</b>: 위 주소 붙여넣기
                </li>
                <li>
                  <b>③ 이미지 오버레이</b>: <b>URL의 콘텐츠</b>를 <b>사진</b> 위에 오버레이 (<code>&gt;</code> 눌러 <b>이미지 편집기 보기</b> 끄기)
                </li>
                <li>
                  <b>④ 배경화면 사진 설정</b>: <b>오버레이된 이미지</b>로 잠금화면 설정 (<code>&gt;</code> 눌러 <b>미리보기 보기</b> 끄기)
                </li>
                <li>
                  <b>⑤ 자동화</b>: 단축어 하단 <b>자동화 → 특정 시간</b>으로 하루 4~5회 등록 + 잠금화면 단축어 버튼으로 언제든 1초 새로고침!
                </li>
              </ol>
            ) : (
              <ol className="space-y-1 text-[calc(12.5px*var(--fs))] leading-relaxed text-ink-600">
                <li>
                  <b>① URL 콘텐츠 가져오기</b>: 위 주소 붙여넣기
                </li>
                <li>
                  <b>② 배경화면 사진 설정</b>: <b>URL의 콘텐츠</b>로 잠금화면 설정 (<code>&gt;</code> 눌러 <b>미리보기 보기</b> 끄기)
                </li>
                <li>
                  <b>③ 자동화</b>: 단축어 하단 <b>자동화 → 특정 시간</b>으로 하루 4~5회 등록 + 잠금화면 단축어 버튼으로 언제든 1초 새로고침!
                </li>
              </ol>
            )}
          </div>
        </div>
      </div>

      {/* 화면별 바로가기 주소 */}
      <div className="space-y-1.5 rounded-2xl border border-paper-300 bg-paper-50/70 p-3">
        <p className="text-[calc(13.5px*var(--fs))] font-semibold text-ink-800">3. 잠금화면 바로가기 아이콘 주소 (화면별)</p>
        <p className="text-[calc(12px*var(--fs))] text-ink-500">
          단축어에서 <b>URL 열기</b> 동작에 아래 주소를 넣으면 잠금화면에서 원하는 화면으로 바로 열립니다.
        </p>
        <div className="flex flex-wrap gap-1.5 pt-1">
          {SHORTCUT_LINKS.map((item) => (
            <button
              key={item.path}
              type="button"
              onClick={() => void copyText(`${origin}${item.path}`, item.label)}
              className="btn-outline btn-xs bg-white"
            >
              {item.label} 주소 복사
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
