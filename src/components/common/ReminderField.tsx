"use client";

import { useEffect, useRef, useState } from "react";
import { useReminders } from "@/state/reminders";
import { useSettings } from "@/state/settings";
import {
  formatRemindAt,
  formatReminderPresetLabel,
  hasBaseTime,
  isPastRemindAt,
  resolvePresetRemindAt,
  type ReminderPreset,
  type ReminderTargetResource,
} from "@/lib/reminders";
import { pushToast } from "@/lib/toast-bus";
import { todayISO } from "@/lib/date";
import { BellIcon, PencilIcon, PlusIcon, XIcon } from "@/components/icons";

/**
 * 알림 한 줄에 펼쳐지는 인라인 메모 편집기.
 * Enter 저장 / Escape 취소. 빈 값으로 저장하면 메모가 지워진다.
 */
export function ReminderNoteEditor({
  initialNote,
  onSave,
  onCancel,
}: {
  initialNote?: string;
  onSave: (note: string) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(initialNote ?? "");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.focus();
    el.setSelectionRange(el.value.length, el.value.length);
  }, []);

  return (
    <div className="mt-1 flex items-center gap-1.5" data-reminder-note-editor="true">
      <input
        ref={inputRef}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.stopPropagation();
            onSave(text);
          } else if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            onCancel();
          }
        }}
        placeholder="알림 메모 (선택)"
        aria-label="알림 메모"
        className="input h-7 min-w-0 flex-1 py-0 text-[calc(12.5px*var(--fs))]"
      />
      <button
        type="button"
        onClick={() => onSave(text)}
        data-reminder-note-save="true"
        className="btn-primary btn-xs flex-none"
      >
        저장
      </button>
      <button
        type="button"
        onClick={onCancel}
        data-reminder-note-cancel="true"
        className="flex-none rounded-full px-2 py-0.5 text-[calc(12px*var(--fs))] text-ink-500 transition hover:bg-paper-200 hover:text-ink-800"
      >
        취소
      </button>
    </div>
  );
}

/**
 * 등록된 알림 한 줄(ReminderField·DraftReminderField 공용).
 * 각 줄에서 바로 메모를 추가·수정(연필)하거나 삭제할 수 있다.
 */
function ReminderRow({
  reminderId,
  remindAt,
  note,
  triggered,
  editing,
  onStartEdit,
  onCancelEdit,
  onSaveNote,
  onRemove,
}: {
  reminderId: string;
  remindAt: string;
  note?: string;
  triggered?: boolean;
  editing: boolean;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onSaveNote: (note: string) => void;
  onRemove: () => void;
}) {
  return (
    <li
      data-reminder-row={reminderId}
      className="rounded-xl border border-paper-300 bg-paper-50/70 px-2.5 py-1.5 text-[calc(13px*var(--fs))]"
    >
      <div className="flex items-center gap-1.5">
        <BellIcon size={12} className="flex-none text-ink-500" />
        <span className="tabular-nums font-medium text-ink-800">{formatRemindAt(remindAt)}</span>
        {note && !editing ? (
          <span className="min-w-0 flex-1 truncate text-ink-500" title={note} data-reminder-note-text="true">
            · {note}
          </span>
        ) : (
          <span className="flex-1" />
        )}
        {triggered ? (
          <span className="rounded bg-amber-100 px-1 text-[calc(11px*var(--fs))] text-amber-700">울림</span>
        ) : null}
        <button
          type="button"
          onClick={onStartEdit}
          aria-label={note ? "알림 메모 수정" : "알림 메모 추가"}
          aria-expanded={editing}
          title={note ? "메모 수정" : "메모 추가"}
          data-reminder-note-edit={reminderId}
          className={`flex h-5 w-5 flex-none items-center justify-center rounded-full transition hover:bg-paper-200 ${
            editing ? "bg-paper-200 text-ink-800" : "text-ink-400 hover:text-ink-800"
          }`}
        >
          <PencilIcon size={11} />
        </button>
        <button
          type="button"
          onClick={onRemove}
          aria-label="알림 삭제"
          className="flex h-5 w-5 flex-none items-center justify-center rounded-full text-ink-400 hover:bg-paper-200 hover:text-rose-600"
        >
          <XIcon size={11} />
        </button>
      </div>
      {editing ? <ReminderNoteEditor initialNote={note} onSave={onSaveNote} onCancel={onCancelEdit} /> : null}
    </li>
  );
}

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
  const { forTarget, addReminder, removeReminder, updateReminderNote } = useReminders();
  const { settings } = useSettings();
  const list = forTarget(resource, targetId);

  const today = todayISO();
  const baseDay = baseDate && /^\d{4}-\d{2}-\d{2}/.test(baseDate) ? baseDate.slice(0, 10) : today;
  const defaultDate = baseDay >= today ? baseDay : today;
  const [date, setDate] = useState(defaultDate);
  const [time, setTime] = useState("09:00");
  const [note, setNote] = useState("");
  const [customOpen, setCustomOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const addPreset = (preset: ReminderPreset) => {
    const remindAt = resolvePresetRemindAt(baseDate, baseTime, preset);
    if (!remindAt) {
      pushToast("시작 시간을 먼저 설정해 주세요");
      return;
    }
    if (isPastRemindAt(remindAt)) {
      pushToast(`이미 지난 시각이에요 (${formatRemindAt(remindAt)}) — 알림을 추가하지 않았어요`);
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
    const remindAt = `${date}T${time || "09:00"}`;
    if (isPastRemindAt(remindAt)) {
      pushToast(`이미 지난 시각이에요 (${formatRemindAt(remindAt)}) — 날짜·시간을 다시 골라 주세요`);
      return;
    }
    addReminder({
      targetResource: resource,
      targetId,
      targetTitle,
      remindAt,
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
            <ReminderRow
              key={item.id}
              reminderId={item.id}
              remindAt={item.remindAt}
              note={item.note}
              triggered={item.status === "triggered"}
              editing={editingId === item.id}
              onStartEdit={() => setEditingId((cur) => (cur === item.id ? null : item.id))}
              onCancelEdit={() => setEditingId(null)}
              onSaveNote={(value) => {
                updateReminderNote(item.id, value);
                setEditingId(null);
              }}
              onRemove={() => {
                removeReminder(item.id);
                if (editingId === item.id) setEditingId(null);
              }}
            />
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
                  event.stopPropagation();
                  addCustom();
                }
              }}
              placeholder="알림 메모 (선택)"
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
  const today = todayISO();
  const baseDay = baseDate && /^\d{4}-\d{2}-\d{2}/.test(baseDate) ? baseDate.slice(0, 10) : today;
  const defaultDate = baseDay >= today ? baseDay : today;
  const [date, setDate] = useState(defaultDate);
  const [time, setTime] = useState("09:00");
  const [note, setNote] = useState("");
  const [customOpen, setCustomOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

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
    if (isPastRemindAt(remindAt)) {
      pushToast(`이미 지난 시각이에요 (${formatRemindAt(remindAt)}) — 알림을 추가하지 않았어요`);
      return;
    }
    pushDraft(remindAt);
  };
  const timeAvailable = hasBaseTime(baseDate, baseTime);

  const addCustom = () => {
    if (!date) return;
    const remindAt = `${date}T${time || "09:00"}`;
    if (isPastRemindAt(remindAt)) {
      pushToast(`이미 지난 시각이에요 (${formatRemindAt(remindAt)}) — 날짜·시간을 다시 골라 주세요`);
      return;
    }
    pushDraft(remindAt, note);
    setNote("");
    setCustomOpen(false);
  };

  const saveDraftNote = (id: string, text: string) => {
    const trimmed = text.trim() || undefined;
    onChange(value.map((entry) => (entry.id === id ? { ...entry, note: trimmed } : entry)));
    setEditingId(null);
  };

  return (
    <div className="space-y-2" data-reminder-field="true">
      {value.length > 0 ? (
        <ul className="space-y-1">
          {value.map((item) => (
            <ReminderRow
              key={item.id}
              reminderId={item.id}
              remindAt={item.remindAt}
              note={item.note}
              editing={editingId === item.id}
              onStartEdit={() => setEditingId((cur) => (cur === item.id ? null : item.id))}
              onCancelEdit={() => setEditingId(null)}
              onSaveNote={(text) => saveDraftNote(item.id, text)}
              onRemove={() => {
                onChange(value.filter((entry) => entry.id !== item.id));
                if (editingId === item.id) setEditingId(null);
              }}
            />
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
                  event.stopPropagation();
                  addCustom();
                }
              }}
              placeholder="알림 메모 (선택)"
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
