"use client";

/**
 * A104(RowDay P2-3): 프라이버시 모드(자물쇠) 버튼 + 설정 모달.
 *
 * 캘린더·프로젝트 툴바에 같은 버튼을 둡니다. 누르면 보여 줄 분류를 체크하는 작은 창이 열리고,
 * `켜기`를 누르면 그 분류만 화면에 남습니다. 선택은 이 기기(localStorage)에만 저장됩니다.
 */

import { useEffect, useState } from "react";
import { Modal, Toggle } from "@/components/common/primitives";
import { LockIcon } from "@/components/icons";
import { cn } from "@/lib/utils";
import { useCategoryOptions } from "@/state/categories";
import { usePrivacy } from "@/state/privacy";

export function PrivacyModeButton() {
  const privacy = usePrivacy();
  const categories = useCategoryOptions();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>([]);

  useEffect(() => {
    if (open) setDraft(privacy.shown.length > 0 ? privacy.shown : [...categories]);
  }, [open, privacy.shown, categories]);

  const toggle = (name: string) =>
    setDraft((current) => (current.includes(name) ? current.filter((item) => item !== name) : [...current, name]));

  return (
    <>
      <button
        type="button"
        data-privacy-toggle="true"
        aria-pressed={privacy.enabled}
        aria-label={privacy.enabled ? "프라이버시 모드 켜짐 — 눌러서 바꾸기" : "프라이버시 모드"}
        title={privacy.enabled ? `프라이버시 모드 켜짐 · ${privacy.shown.join(", ") || "보이는 분류 없음"}` : "프라이버시 모드 (자물쇠)"}
        onClick={() => setOpen(true)}
        className={cn(
          "inline-flex h-7 w-7 items-center justify-center rounded-full border transition",
          /* A105: 흐린 회색 대신 평소에도 또렷이 — 흰 바탕 + 진한 테두리·잉크색 아이콘. */
          privacy.enabled
            ? "border-ink-900 bg-ink-900 text-white"
            : "border-paper-400 bg-white text-ink-700 hover:border-ink-400 hover:bg-paper-100 hover:text-ink-900",
        )}
      >
        <LockIcon size={15} />
      </button>

      {open ? (
        <Modal
          open
          onClose={() => setOpen(false)}
          title="프라이버시 모드"
          subtitle={
            <span className="break-keep">
              <span className="whitespace-nowrap">고른 분류만 보여요</span> ·{" "}
              <span className="whitespace-nowrap">이 기기에만 저장</span>
            </span>
          }
          stackHeader
          size="sm"
        >
          <Toggle
            checked={privacy.enabled}
            onChange={(value) => privacy.setEnabled(value)}
            label="프라이버시 모드 켜기"
            description={privacy.enabled ? "지금 고른 분류만 보이고 있습니다" : "끄면 모든 분류가 다시 보입니다"}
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
              <span className="block">일정·할 일·프로젝트·루틴 중 고른 분류만</span>
              <span className="block">캘린더와 프로젝트 화면에 보여요.</span>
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
