"use client";

import { useEffect, useState } from "react";
import { useSettings } from "@/state/settings";
import { useUi } from "@/state/ui";
import { Segmented } from "@/components/common/primitives";
import { cn } from "@/lib/utils";

type WallpaperMode = "month" | "priority-today" | "priority-week" | "split" | "week-board" | "habits";
type WallpaperTheme = "dark" | "light";

const MODES: { key: WallpaperMode; label: string; desc: string }[] = [
  { key: "month", label: "월간 캘린더", desc: "올해 진행률 + 35칸 달력" },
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

  const [mode, setMode] = useState<WallpaperMode>("priority-week");
  const [theme, setTheme] = useState<WallpaperTheme>("dark");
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
  const previewSrc = `/api/wallpaper?mode=${mode}&theme=${theme}&weekStart=${weekStart}&t=${previewTick}`;
  const shortcutUrl = `${origin}/api/wallpaper?mode=${mode}&theme=${theme}&weekStart=${weekStart}${token ? `&secret=${token}` : ""}`;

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
        <p className="text-[calc(15.5px*var(--fs))] font-semibold text-ink-900">아이폰 잠금화면 위젯 (100% 무료)</p>
        <p className="mt-0.5 text-[calc(13.5px*var(--fs))] leading-relaxed text-ink-500">
          내 노션 일정을 실시간 배경화면 이미지로 만들어 줍니다. 아이폰 기본 <strong>단축어</strong> 앱과 연결하면 다이어리를 닫을 때마다 또는 잠금화면 버튼 한 번으로 자동 갱신됩니다.
        </p>
      </div>

      {/* 6가지 보기 선택 */}
      <div className="space-y-1.5">
        <p className="label">보기 선택 (6종)</p>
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

      {/* 다크 / 라이트 테마 선택 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented<WallpaperTheme>
          value={theme}
          onChange={setTheme}
          size="sm"
          options={[
            { value: "dark", label: "다크 반투명" },
            { value: "light", label: "라이트 화이트" },
          ]}
        />
        <button
          type="button"
          onClick={() => setPreviewTick((n) => n + 1)}
          className="btn-outline btn-xs bg-white"
        >
          미리보기 새로고침
        </button>
      </div>

      {/* 실시간 미리보기 + 단축어 URL 복사 */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-[190px_minmax(0,1fr)]">
        <div className="mx-auto w-[190px] overflow-hidden rounded-[26px] border-4 border-ink-900 bg-ink-900 shadow-soft">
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
            <p className="text-[calc(13.5px*var(--fs))] font-semibold text-ink-800">2. 아이폰 단축어 3단계 설정</p>
            <ol className="space-y-1 text-[calc(12.5px*var(--fs))] leading-relaxed text-ink-600">
              <li>
                <b>① 단축어 생성</b>: 아이폰 <b>단축어</b> 앱 → <code>+</code> → <b>URL 내용 가져오기</b>(위 주소 붙여넣기) → <b>배경화면 사진 설정</b>(잠금 화면 선택, ‘미리보기 보기’ 끄기).
              </li>
              <li>
                <b>② 자동 갱신</b>: 단축어 하단 <b>자동화</b> → <b>앱</b> → 다이어리 앱 <b>닫힐 때</b> → 방금 만든 단축어 실행 (즉시 실행).
              </li>
              <li>
                <b>③ 원클릭 새로고침</b>: 잠금화면 꾸미기 → 하단 위젯에 방금 만든 단축어 아이콘을 놓으면 언제든 1초 만에 최신 노션 내용으로 갱신!
              </li>
            </ol>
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
