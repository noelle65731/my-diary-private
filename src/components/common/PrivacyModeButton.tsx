"use client";

/**
 * A119: 자물쇠(프라이버시) 버튼 — 캘린더·프로젝트 툴바에 하나만 둡니다.
 *
 * · 탭(한 번 누르기): `settings.nowOnly`(숨긴 항목 가리기)와 `privacy.enabled`(고른 분류만 보기)를
 *   함께 켜고 끕니다.
 * · 길게 누르기(500ms) 또는 우클릭: 보여 줄 분류(allowlist)·숨긴 항목 가리기 세부 설정을 엽니다.
 *   같은 설정은 `설정 → 프라이버시`에서도 바꿀 수 있습니다.
 *
 * 선택은 이 기기(localStorage)에만 저장되고, 숨긴 항목 가리기 값은 기존처럼 노션 설정으로도 동기화됩니다.
 */

import { useEffect, useRef, useState } from "react";
import { Modal, Toggle } from "@/components/common/primitives";
import { LockIcon } from "@/components/icons";
import { cn } from "@/lib/utils";
import { lockActive, nextLockFlags } from "@/lib/privacy";
import { useCategoryOptions } from "@/state/categories";
import { usePrivacy } from "@/state/privacy";
import { useSettings } from "@/state/settings";
import { useData } from "@/state/store";

const LONG_PRESS_MS = 500;

export function PrivacyModeButton({ className }: { className?: string }) {
  const privacy = usePrivacy();
  const { settings, set: setSetting } = useSettings();
  const { data } = useData();
  const categories = useCategoryOptions();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>([]);
  const pressTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const longPressed = useRef(false);

  const locked = lockActive({ privacyEnabled: privacy.enabled, nowOnly: settings.nowOnly });

  useEffect(() => {
    if (open) setDraft(privacy.shown.length > 0 ? privacy.shown : [...categories]);
  }, [open, privacy.shown, categories]);

  useEffect(
    () => () => {
      if (pressTimer.current) clearTimeout(pressTimer.current);
    },
    [],
  );

  const toggle = (name: string) =>
    setDraft((current) => (current.includes(name) ? current.filter((item) => item !== name) : [...current, name]));

  const pressStart = () => {
    longPressed.current = false;
    if (pressTimer.current) clearTimeout(pressTimer.current);
    pressTimer.current = setTimeout(() => {
      pressTimer.current = null;
      longPressed.current = true;
      setOpen(true);
    }, LONG_PRESS_MS);
  };

  const pressCancel = () => {
    if (pressTimer.current) clearTimeout(pressTimer.current);
    pressTimer.current = null;
  };

  const handleClick = () => {
    if (longPressed.current) {
      longPressed.current = false;
      return;
    }
    const next = nextLockFlags({ privacyEnabled: privacy.enabled, nowOnly: settings.nowOnly });
    privacy.setEnabled(next.privacyEnabled);
    setSetting("nowOnly", next.nowOnly);
  };

  const hiddenCount =
    data.calendar.filter((item) => !item.trash && item.hidden).length +
    data.projects.filter((item) => !item.trash && item.hidden).length +
    data.routines.filter((item) => !item.trash && item.hidden).length;

  return (
    <>
      <button
        type="button"
        data-privacy-toggle="true"
        data-calendar-now="true"
        aria-pressed={locked}
        aria-label={locked ? "자물쇠 켜짐 — 눌러서 숨기기 끄기, 길게 눌러 세부 설정" : "자물쇠 — 눌러서 숨기기 켜기, 길게 눌러 세부 설정"}
        title={
          locked
            ? "자물쇠 켜짐 — 누르면 끄기 · 길게 누르거나 우클릭하면 세부 설정"
            : "자물쇠 — 누르면 숨긴 항목과 고른 분류만 가리기 · 길게 누르거나 우클릭하면 세부 설정"
        }
        onPointerDown={(event) => {
          if (event.pointerType === "mouse" && event.button !== 0) return;
          pressStart();
        }}
        onPointerUp={pressCancel}
        onPointerLeave={pressCancel}
        onPointerCancel={pressCancel}
        onClick={handleClick}
        onContextMenu={(event) => {
          event.preventDefault();
          pressCancel();
          longPressed.current = true;
          setOpen(true);
        }}
        className={cn(
          "relative inline-flex h-7 w-7 flex-none touch-manipulation items-center justify-center rounded-full border transition",
          locked
            ? "border-ink-900 bg-ink-900 text-white"
            : "border-paper-400 bg-white text-ink-700 hover:border-ink-400 hover:bg-paper-100 hover:text-ink-900",
          className,
        )}
      >
        <LockIcon size={15} />
        {locked ? (
          <span
            aria-hidden="true"
            className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full border border-white bg-accent-500"
          />
        ) : null}
      </button>

      {open ? (
        <Modal
          open
          onClose={() => setOpen(false)}
          title="프라이버시"
          subtitle={
            <span className="break-keep">
              <span className="whitespace-nowrap">이 기기에만 저장</span> ·{" "}
              <span className="whitespace-nowrap">캘린더·프로젝트·바인더</span>
            </span>
          }
          stackHeader
          size="sm"
        >
          <Toggle
            checked={privacy.enabled}
            onChange={(value) => privacy.setEnabled(value)}
            label="프라이버시 모드 — 고른 분류만 보기"
            description={
              privacy.enabled
                ? "지금 고른 분류만 보이고 있습니다"
                : "켜면 아래에서 고른 분류의 일정·할 일·프로젝트·루틴만 보입니다"
            }
          />
          <div className="mt-3">
            <p className="label">보여 줄 분류</p>
            <div className="flex flex-wrap gap-1.5">
              {categories.map((name) => {
                const checked = draft.includes(name);
                return (
                  <button
                    key={name}
                    type="button"
                    data-privacy-category={name}
                    aria-pressed={checked}
                    onClick={() => toggle(name)}
                    className={cn(
                      "chip border transition",
                      checked ? "border-ink-900 bg-ink-900 text-paper-50" : "border-paper-400 bg-white/60 text-ink-500 hover:border-ink-400",
                    )}
                  >
                    {checked ? "✓ " : ""}
                    {name}
                  </button>
                );
              })}
            </div>
            <p className="mt-1.5 break-keep text-[calc(13px*var(--fs))] leading-relaxed text-ink-500">
              고른 분류가 없으면 모든 분류를 보여 줍니다.
            </p>
          </div>

          <div className="mt-4 border-t border-paper-200 pt-3">
            <Toggle
              checked={settings.nowOnly}
              onChange={(value) => setSetting("nowOnly", value)}
              label="숨긴 항목 가리기"
              description={
                settings.nowOnly
                  ? `숨김 표시한 항목 ${hiddenCount}개를 모든 화면에서 가리고 있습니다`
                  : `켜면 숨김 표시한 항목 ${hiddenCount}개를 모든 화면에서 가립니다`
              }
            />
            <p className="mt-1 break-keep text-[calc(12.5px*var(--fs))] leading-relaxed text-ink-400">
              숨긴 항목 가리기는 노션 설정으로 PC·폰에 함께 동기화됩니다.
            </p>
          </div>

          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} className="btn-outline btn-sm">
              닫기
            </button>
            <button
              type="button"
              data-privacy-apply
              onClick={() => {
                privacy.setShown(draft);
                setOpen(false);
              }}
              className="btn-primary btn-sm"
            >
              적용
            </button>
          </div>
        </Modal>
      ) : null}
    </>
  );
}
