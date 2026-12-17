"use client";

import { useState } from "react";
import { useReminders } from "@/state/reminders";
import { useSettings } from "@/state/settings";
import {
  formatRemindAt,
  formatReminderPresetLabel,
  hasBaseTime,
  resolvePresetRemindAt,
  type ReminderPreset,
  type ReminderTargetResource,
} from "@/lib/reminders";
import { pushToast } from "@/lib/toast-bus";
import { todayISO } from "@/lib/date";
import { BellIcon, PlusIcon, XIcon } from "@/components/icons";

/**
 * Separate reminder date/time picker embedded inside EventDetail & TaskDetail.
 * Allows multiple reminders per item, independent of the item's own scheduled date.
 */
export function ReminderField({
  resource,
  targetId,
  targetTitle,
  baseDate,
  baseTime,
}: {
  resource: ReminderTargetResource;
  targetId: string;
  targetTitle: string;
  baseDate?: string | null;
  baseTime?: string | null;
}) {
  const { forTarget, addReminder, removeReminder } = useReminders();
  const { settings } = useSettings();
  const list = forTarget(resource, targetId);

  const defaultDate = baseDate && /^\d{4}-\d{2}-\d{2}/.test(baseDate) ? baseDate.slice(0, 10) : todayISO();
  const [date, setDate] = useState(defaultDate);
  const [time, setTime] = useState("09:00");
  const [note, setNote] = useState("");
  const [customOpen, setCustomOpen] = useState(false);

  const addPreset = (preset: ReminderPreset) => {
    const remindAt = resolvePresetRemindAt(baseDate, baseTime, preset);
    if (!remindAt) {
      pushToast("시작 시간을 먼저 설정해 주세요");
      return;
    }
    addReminder({
      targetResource: resource,
      targetId,
      targetTitle,
      remindAt,
    });
  };
  const timeAvailable = hasBaseTime(baseDate, baseTime);

  const addCustom = () => {
    if (!date) return;
    addReminder({
      targetResource: resource,
      targetId,
      targetTitle,
      remindAt: `${date}T${time || "09:00"}`,
      note: note.trim() || undefined,
    });
    setNote("");
    setCustomOpen(false);
  };

  return (
    <div className="space-y-2" data-reminder-field="true">
      {list.length > 0 ? (
        <ul className="space-y-1">
          {list.map((item) => (
            <li
              key={item.id}
              className="flex items-center gap-1.5 rounded-xl border border-paper-300 bg-paper-50/70 px-2.5 py-1.5 text-[calc(13px*var(--fs))]"
            >
              <BellIcon size={12} className="flex-none text-ink-500" />
              <span className="tabular-nums font-medium text-ink-800">{formatRemindAt(item.remindAt)}</span>
              {item.note ? <span className="min-w-0 flex-1 truncate text-ink-500">· {item.note}</span> : <span className="flex-1" />}
              {item.status === "triggered" ? (
                <span className="rounded bg-amber-100 px-1 text-[11px] text-amber-700">울림</span>
              ) : null}
              <button
                type="button"
                onClick={() => removeReminder(item.id)}
                aria-label="알림 삭제"
                className="flex h-5 w-5 flex-none items-center justify-center rounded-full text-ink-400 hover:bg-paper-200 hover:text-rose-600"
              >
                <XIcon size={11} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {/* 빠른 리마인드 프리셋 (원래 날짜와 별도 지정) */}
      <div className="flex flex-wrap items-center gap-1">
        {settings.reminderPresets.map((preset) => {
          const needsTime = preset.kind === "before" && !timeAvailable;
          return (
            <button
              key={preset.id}
              type="button"
              data-reminder-preset={preset.id}
              data-needs-time={needsTime ? "true" : undefined}
              title={needsTime ? "시작 시간을 먼저 설정해 주세요" : undefined}
              onClick={() => addPreset(preset)}
              className={
                needsTime
                  ? "flex-none whitespace-nowrap rounded-full border border-dashed border-paper-300 bg-paper-50/70 px-2 py-0.5 text-[calc(12px*var(--fs))] text-ink-300 transition hover:border-paper-400 hover:text-ink-400"
                  : "flex-none whitespace-nowrap rounded-full border border-paper-300 bg-white px-2 py-0.5 text-[calc(12px*var(--fs))] text-ink-600 transition hover:border-ink-500 hover:text-ink-900"
              }
            >
              + {formatReminderPresetLabel(preset)}
            </button>
          );
        })}
        <button
          type="button"
          data-reminder-custom-toggle="true"
          onClick={() => setCustomOpen((o) => !o)}
          className="inline-flex flex-none whitespace-nowrap items-center gap-0.5 rounded-full bg-paper-200 px-2 py-0.5 text-[calc(12px*var(--fs))] font-medium text-ink-700 transition hover:bg-paper-300"
        >
          <PlusIcon size={10} /> 직접 날짜·시간
        </button>
      </div>

      {customOpen ? (
        <div className="space-y-1.5 rounded-xl border border-paper-300 bg-paper-50/80 p-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              aria-label="알림 날짜"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className="input h-8 w-[10rem] py-0 text-[calc(13px*var(--fs))]"
            />
            <input
              type="time"
              aria-label="알림 시각"
              value={time}
              onChange={(event) => setTime(event.target.value)}
              className="input h-8 w-[10rem] py-0 text-[calc(13px*var(--fs))]"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  addCustom();
                }
              }}
              placeholder="알림 메모 (예: 여권·환전 확인, 선택)"
              className="input h-8 flex-1 py-0 text-[calc(13px*var(--fs))]"
            />
            <button type="button" onClick={addCustom} className="btn-primary btn-xs flex-none">
              추가
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export interface DraftReminder {
  id: string;
  remindAt: string;
  note?: string;
}

/**
 * Reminder picker for unsaved/copied items inside TaskEditor & EventEditor.
 * Stores draft reminders in local form state until the item is created.
 */
export function DraftReminderField({
  value,
  onChange,
  baseDate,
  baseTime,
}: {
  value: DraftReminder[];
  onChange: (next: DraftReminder[]) => void;
  baseDate?: string | null;
  baseTime?: string | null;
}) {
  const { settings } = useSettings();
  const defaultDate = baseDate && /^\d{4}-\d{2}-\d{2}/.test(baseDate) ? baseDate.slice(0, 10) : todayISO();
  const [date, setDate] = useState(defaultDate);
  const [time, setTime] = useState("09:00");
  const [note, setNote] = useState("");
  const [customOpen, setCustomOpen] = useState(false);

  const pushDraft = (remindAt: string, memo?: string) => {
    const id = `draft-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const next = [...value, { id, remindAt: remindAt.slice(0, 16), note: memo?.trim() || undefined }].sort((a, b) =>
      a.remindAt.localeCompare(b.remindAt),
    );
    onChange(next);
  };

  const addPreset = (preset: ReminderPreset) => {
    const remindAt = resolvePresetRemindAt(baseDate, baseTime, preset);
    if (!remindAt) {
      pushToast("시작 시간을 먼저 설정해 주세요");
      return;
    }
    pushDraft(remindAt);
  };
  const timeAvailable = hasBaseTime(baseDate, baseTime);

  const addCustom = () => {
    if (!date) return;
    pushDraft(`${date}T${time || "09:00"}`, note);
    setNote("");
    setCustomOpen(false);
  };

  return (
    <div className="space-y-2" data-reminder-field="true">
      {value.length > 0 ? (
        <ul className="space-y-1">
          {value.map((item) => (
            <li
              key={item.id}
              className="flex items-center gap-1.5 rounded-xl border border-paper-300 bg-paper-50/70 px-2.5 py-1.5 text-[calc(13px*var(--fs))]"
            >
              <BellIcon size={12} className="flex-none text-ink-500" />
              <span className="tabular-nums font-medium text-ink-800">{formatRemindAt(item.remindAt)}</span>
              {item.note ? <span className="min-w-0 flex-1 truncate text-ink-500">· {item.note}</span> : <span className="flex-1" />}
              <button
                type="button"
                onClick={() => onChange(value.filter((entry) => entry.id !== item.id))}
                aria-label="알림 삭제"
                className="flex h-5 w-5 flex-none items-center justify-center rounded-full text-ink-400 hover:bg-paper-200 hover:text-rose-600"
              >
                <XIcon size={11} />
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="flex flex-wrap items-center gap-1">
        {settings.reminderPresets.map((preset) => {
          const needsTime = preset.kind === "before" && !timeAvailable;
          return (
            <button
              key={preset.id}
              type="button"
              data-reminder-preset={preset.id}
              data-needs-time={needsTime ? "true" : undefined}
              title={needsTime ? "시작 시간을 먼저 설정해 주세요" : undefined}
              onClick={() => addPreset(preset)}
              className={
                needsTime
                  ? "flex-none whitespace-nowrap rounded-full border border-dashed border-paper-300 bg-paper-50/70 px-2 py-0.5 text-[calc(12px*var(--fs))] text-ink-300 transition hover:border-paper-400 hover:text-ink-400"
                  : "flex-none whitespace-nowrap rounded-full border border-paper-300 bg-white px-2 py-0.5 text-[calc(12px*var(--fs))] text-ink-600 transition hover:border-ink-500 hover:text-ink-900"
              }
            >
              + {formatReminderPresetLabel(preset)}
            </button>
          );
        })}
        <button
          type="button"
          data-reminder-custom-toggle="true"
          onClick={() => setCustomOpen((o) => !o)}
          className="inline-flex flex-none whitespace-nowrap items-center gap-0.5 rounded-full bg-paper-200 px-2 py-0.5 text-[calc(12px*var(--fs))] font-medium text-ink-700 transition hover:bg-paper-300"
        >
          <PlusIcon size={10} /> 직접 날짜·시간
        </button>
      </div>

      {customOpen ? (
        <div className="space-y-1.5 rounded-xl border border-paper-300 bg-paper-50/80 p-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="date"
              aria-label="알림 날짜"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              className="input h-8 w-[10rem] py-0 text-[calc(13px*var(--fs))]"
            />
            <input
              type="time"
              aria-label="알림 시각"
              value={time}
              onChange={(event) => setTime(event.target.value)}
              className="input h-8 w-[10rem] py-0 text-[calc(13px*var(--fs))]"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <input
              value={note}
              onChange={(event) => setNote(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  addCustom();
                }
              }}
              placeholder="알림 메모 (예: 여권·환전 확인, 선택)"
              className="input h-8 flex-1 py-0 text-[calc(13px*var(--fs))]"
            />
            <button type="button" onClick={addCustom} className="btn-primary btn-xs flex-none">
              추가
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
