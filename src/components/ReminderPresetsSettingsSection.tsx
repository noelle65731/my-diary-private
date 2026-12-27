"use client";

import { useState } from "react";
import { useSettings } from "@/state/settings";
import {
  DEFAULT_REMINDER_PRESETS,
  describeReminderPreset,
  formatReminderPresetLabel,
  type ReminderPreset,
} from "@/lib/reminders";
import { Segmented } from "@/components/common/primitives";
import { PlusIcon, XIcon } from "@/components/icons";

type AddKind = "before" | "day";
type BeforeUnit = "minutes" | "hours";

const QUICK_BEFORE_OPTIONS: { label: string; minutes: number }[] = [
  { label: "10분 전", minutes: 10 },
  { label: "30분 전", minutes: 30 },
  { label: "1시간 전", minutes: 60 },
  { label: "2시간 전", minutes: 120 },
  { label: "3시간 전", minutes: 180 },
];

export function ReminderPresetsSettingsSection() {
  const { settings, set } = useSettings();
  const presets = settings.reminderPresets;

  const [kind, setKind] = useState<AddKind>("before");
  const [beforeAmount, setBeforeAmount] = useState("2");
  const [beforeUnit, setBeforeUnit] = useState<BeforeUnit>("hours");
  const [daysBefore, setDaysBefore] = useState("1");
  const [dayTime, setDayTime] = useState("09:00");
  const [dayUseItemTime, setDayUseItemTime] = useState(true);
  const [customLabel, setCustomLabel] = useState("");

  const updatePresets = (next: ReminderPreset[]) => {
    set("reminderPresets", next);
  };

  const addPreset = () => {
    const id = `preset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const label = customLabel.trim().slice(0, 20) || undefined;

    if (kind === "before") {
      const num = Math.max(0, Math.round(Number(beforeAmount) || 0));
      const minutesBefore = beforeUnit === "hours" ? num * 60 : num;
      if (minutesBefore <= 0 && num !== 0) return;
      updatePresets([...presets, { id, kind: "before", minutesBefore, ...(label ? { label } : {}) }]);
      setCustomLabel("");
      return;
    }

    const days = Math.max(0, Math.min(365, Math.round(Number(daysBefore) || 0)));
    const offsetDays = days === 0 ? 0 : -days;
    const time = /^\d{2}:\d{2}$/.test(dayTime) ? dayTime : "09:00";
    updatePresets([
      ...presets,
      { id, kind: "day", offsetDays, time, useItemTime: dayUseItemTime, ...(label ? { label } : {}) },
    ]);
    setCustomLabel("");
  };

  const addQuickBefore = (minutes: number) => {
    const id = `preset-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    updatePresets([...presets, { id, kind: "before", minutesBefore: minutes }]);
  };

  const removePreset = (id: string) => {
    updatePresets(presets.filter((item) => item.id !== id));
  };

  const movePreset = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= presets.length) return;
    const next = [...presets];
    const [moved] = next.splice(index, 1);
    if (!moved) return;
    next.splice(target, 0, moved);
    updatePresets(next);
  };

  const resetDefaults = () => {
    updatePresets(DEFAULT_REMINDER_PRESETS);
  };

  return (
    <div className="space-y-4" data-reminder-presets-settings="true">
      <div>
        <div className="mb-1.5 flex items-baseline justify-between gap-2">
          <p className="text-[calc(15px*var(--fs))] font-medium text-ink-800">알림 빠른 버튼</p>
          <button type="button" onClick={resetDefaults} className="btn-ghost btn-xs">
            기본값으로
          </button>
        </div>
        <p className="text-[calc(14px*var(--fs))] leading-relaxed text-ink-400">
          일정·할 일의 ‘알림’ 줄에 표시되는 빠른 추가 버튼을 원하는 대로 바꾸고 순서를 정할 수 있습니다.
        </p>

        {/* 실제 표시 미리보기 */}
        <div className="mt-2.5 rounded-xl border border-paper-300 bg-paper-50/70 px-3 py-2">
          <p className="mb-1.5 text-[calc(12.5px*var(--fs))] text-ink-400">미리보기</p>
          <div className="flex flex-wrap items-center gap-1">
            {presets.length === 0 ? (
              <span className="text-[calc(13px*var(--fs))] text-ink-400">등록된 빠른 버튼이 없습니다 (‘직접 날짜·시간’만 표시)</span>
            ) : (
              presets.map((preset) => (
                <span
                  key={preset.id}
                  className="inline-flex items-center whitespace-nowrap rounded-full border border-paper-300 bg-white px-2 py-0.5 text-[calc(12px*var(--fs))] text-ink-600"
                >
                  + {formatReminderPresetLabel(preset)}
                </span>
              ))
            )}
            <span className="inline-flex items-center gap-0.5 whitespace-nowrap rounded-full bg-paper-200 px-2 py-0.5 text-[calc(12px*var(--fs))] font-medium text-ink-700">
              <PlusIcon size={10} /> 직접 날짜·시간
            </span>
          </div>
        </div>
      </div>

      {/* 현재 등록된 프리셋 목록 */}
      <div>
        <p className="label">등록된 버튼 ({presets.length}개)</p>
        {presets.length === 0 ? (
          <p className="rounded-xl border border-dashed border-paper-300 px-3 py-3 text-[calc(14px*var(--fs))] text-ink-400">
            아래에서 자주 쓰는 알림 버튼을 추가해 보세요.
          </p>
        ) : (
          <ul className="space-y-1.5">
            {presets.map((preset, index) => (
              <li
                key={preset.id}
                data-reminder-preset-row={preset.id}
                className="flex items-center gap-2 rounded-xl border border-paper-300 bg-white px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[calc(14.5px*var(--fs))] font-medium text-ink-900">
                    + {formatReminderPresetLabel(preset)}
                  </p>
                  <p className="truncate text-[calc(12.5px*var(--fs))] text-ink-400">
                    {describeReminderPreset(preset)}
                  </p>
                </div>
                <div className="flex flex-none items-center gap-1">
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => movePreset(index, -1)}
                    aria-label="위로 이동"
                    className="flex h-6 w-6 items-center justify-center rounded-md border border-paper-300 text-[calc(12px*var(--fs))] text-ink-600 transition hover:bg-paper-100 disabled:opacity-30"
                  >
                    ↑
                  </button>
                  <button
                    type="button"
                    disabled={index === presets.length - 1}
                    onClick={() => movePreset(index, 1)}
                    aria-label="아래로 이동"
                    className="flex h-6 w-6 items-center justify-center rounded-md border border-paper-300 text-[calc(12px*var(--fs))] text-ink-600 transition hover:bg-paper-100 disabled:opacity-30"
                  >
                    ↓
                  </button>
                  <button
                    type="button"
                    onClick={() => removePreset(preset.id)}
                    aria-label={`${formatReminderPresetLabel(preset)} 삭제`}
                    className="flex h-6 w-6 items-center justify-center rounded-md text-ink-400 transition hover:bg-paper-200 hover:text-rose-600"
                  >
                    <XIcon size={12} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      {/* 새 프리셋 추가 폼 */}
      <div className="space-y-2.5 rounded-xl border border-paper-300 bg-paper-50/70 p-3">
        <p className="text-[calc(14.5px*var(--fs))] font-medium text-ink-800">새 버튼 추가</p>
        <Segmented<AddKind>
          value={kind}
          onChange={setKind}
          size="sm"
          options={[
            { value: "before", label: "시간·분 전" },
            { value: "day", label: "며칠 전 · 시각" },
          ]}
        />

        {kind === "before" ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="number"
                min={0}
                max={beforeUnit === "hours" ? 168 : 1440}
                value={beforeAmount}
                onChange={(event) => setBeforeAmount(event.target.value)}
                aria-label="몇 시간 또는 몇 분 전"
                className="input h-8 w-20 py-0 text-[calc(14px*var(--fs))] tabular-nums"
              />
              <Segmented<BeforeUnit>
                value={beforeUnit}
                onChange={setBeforeUnit}
                size="sm"
                options={[
                  { value: "hours", label: "시간 전" },
                  { value: "minutes", label: "분 전" },
                ]}
              />
            </div>
            <div className="flex flex-wrap items-center gap-1">
              <span className="mr-1 text-[calc(12.5px*var(--fs))] text-ink-400">빠른 추가:</span>
              {QUICK_BEFORE_OPTIONS.map((opt) => (
                <button
                  key={opt.minutes}
                  type="button"
                  onClick={() => addQuickBefore(opt.minutes)}
                  className="rounded-full border border-paper-300 bg-white px-2 py-0.5 text-[calc(12px*var(--fs))] text-ink-600 transition hover:border-ink-500 hover:text-ink-900"
                >
                  + {opt.label}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-[calc(14px*var(--fs))] text-ink-700">
                <input
                  type="number"
                  min={0}
                  max={365}
                  value={daysBefore}
                  onChange={(event) => setDaysBefore(event.target.value)}
                  aria-label="며칠 전 (0은 당일)"
                  className="input h-8 w-20 py-0 text-[calc(14px*var(--fs))] tabular-nums"
                />
                <span>일 전 (0 = 당일)</span>
              </label>
              <input
                type="time"
                value={dayTime}
                onChange={(event) => setDayTime(event.target.value)}
                aria-label="알림 시각"
                className="input h-8 w-[8.5rem] py-0 text-[calc(14px*var(--fs))]"
              />
            </div>
            <Segmented<"smart" | "fixed">
              value={dayUseItemTime ? "smart" : "fixed"}
              onChange={(v) => setDayUseItemTime(v === "smart")}
              size="sm"
              options={[
                { value: "smart", label: "일정 시각 따르기 (없으면 지정 시각)" },
                { value: "fixed", label: "항상 지정 시각 고정" },
              ]}
            />
          </div>
        )}

        <div className="flex items-center gap-2">
          <input
            value={customLabel}
            onChange={(event) => setCustomLabel(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                addPreset();
              }
            }}
            placeholder="버튼 이름 (비워두면 자동 생성, 예: 2시간 전)"
            className="input h-8 flex-1 py-0 text-[calc(13.5px*var(--fs))]"
          />
          <button type="button" onClick={addPreset} className="btn-primary btn-xs flex-none">
            추가
          </button>
        </div>

        <p className="text-[calc(13px*var(--fs))] leading-relaxed text-ink-400">
          ‘시간·분 전’ 버튼은 시작 시각이 없는 종일·날짜만 있는 항목에서 흐리게 표시되며, 누르면 시간 설정 안내가 뜹니다.
        </p>
      </div>
    </div>
  );
}
