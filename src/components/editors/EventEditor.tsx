"use client";

import { useEffect, useRef, useState } from "react";
import { useData } from "@/state/store";
import { useSettings } from "@/state/settings";
import { useReminders } from "@/state/reminders";
import { Modal, Segmented, TextInput } from "@/components/common/primitives";
import { EditorFooter, ErrorNote, ProjectPicker } from "@/components/editors/shared";
import { DraftReminderField, ReminderField, type DraftReminder } from "@/components/common/ReminderField";
import { MemoEditor } from "@/components/editors/MemoField";
import { DocView, RichDocEditor } from "@/components/editors/RichDocEditor";
import { DateInputWithDay, FieldRow, InlineChoice, MoreOptions, QuickDateBar } from "@/components/common/detail";
import { EyeIcon, StarIcon } from "@/components/icons";
import { docFromMarkdown, docToMarkdown, emptyDoc, isEmptyDoc, type Doc } from "@/lib/doc";
import { plainOfSpans, spansFromMarkdown } from "@/lib/richtext";
import { hasDdayFlag, stripDdayFlag, withDdayFlag } from "@/lib/dday";
import { EVENT_COLORS, type EventColorKey } from "@/components/common/event-colors";
import { useEventColors } from "@/state/event-colors";
import { useCategoryOptions } from "@/state/categories";
import { addDaysISO, formatClock, formatPeriod, formatShort, memoTitle, startOfWeekISO, todayISO, weekKeyOf, weekdayKo } from "@/lib/date";
import { cn } from "@/lib/utils";
import { type CalendarCategory, type CalendarEvent, type CalendarKind, currentCalendarCategory } from "@/lib/types";

export interface EventDraft {
  title?: string;
  date?: string;
  endDate?: string;
  allDay?: boolean;
  startTime?: string | null;
  /** B5: a dragged empty slot hands over the end of the range as well. */
  endTime?: string | null;
  kind?: CalendarKind;
  category?: CalendarCategory;
  memo?: string;
  bodyMarkdown?: string;
  favorite?: boolean;
  hidden?: boolean;
  projectIds?: string[];
  color?: EventColorKey;
  isCopy?: boolean;
}

/** 일정 상태 — 예정 · 완료 · 취소 (done/canceled 두 값으로 저장됩니다). */
const STATUSES = ["예정", "완료", "취소"] as const;
type EventStatus = (typeof STATUSES)[number];

interface FormState {
  title: string;
  kind: CalendarKind;
  category: CalendarCategory;
  date: string;
  allDay: boolean;
  startTime: string;
  endTime: string;
  endDate: string;
  memo: string;
  /** A105: 일정을 D-day 보기에 직접 올릴지 — 기타 메모의 숨김 메타 `dday:1`로 저장됩니다. */
  dday: boolean;
  done: boolean;
  favorite: boolean;
  hidden: boolean;
  canceled: boolean;
  cancelReason: string;
  projectIds: string[];
  /** 노션 팔레트에서 고른 일정 색 (이 브라우저에 저장) */
  color: EventColorKey;
}

function formFromEvent(event: CalendarEvent, color: EventColorKey = "default"): FormState {
  return {
    title: event.title,
    kind: event.kind,
    // A10: saving an old record writes the current classification, never the removed one.
    category: currentCalendarCategory(event.category),
    date: event.date || todayISO(),
    allDay: event.allDay,
    startTime: event.startTime ?? "09:00",
    endTime: event.endTime ?? "",
    // A multi-day event keeps its end date; a single day one ends on its own date.
    endDate: event.endDate && event.date && event.endDate > event.date ? event.endDate : "",
    memo: stripDdayFlag(event.memo),
    dday: hasDdayFlag(event.memo),
    done: event.done,
    favorite: event.favorite,
    hidden: event.hidden,
    canceled: event.canceled,
    cancelReason: event.cancelReason,
    projectIds: event.projectIds,
    color,
  };
}

function formFromDraft(draft?: EventDraft): FormState {
  const kind = draft?.kind ?? "일정";
  const date = draft?.date ?? todayISO();
  return {
    // A8/A9: a new 주간·월간 메모 is named after the day it is written.
    title: draft?.title ?? (kind === "주간 메모" || kind === "월간 메모" ? memoTitle(todayISO(), kind) : ""),
    kind,
    category: draft?.category ?? "개인",
    date,
    allDay: draft?.allDay ?? !draft?.startTime,
    startTime: draft?.startTime ?? "09:00",
    endTime: draft?.endTime ?? "",
    endDate: draft?.endDate ?? "",
    memo: stripDdayFlag(draft?.memo ?? ""),
    dday: hasDdayFlag(draft?.memo ?? ""),
    done: false,
    favorite: draft?.favorite ?? false,
    hidden: draft?.hidden ?? false,
    canceled: false,
    cancelReason: "",
    projectIds: draft?.projectIds ? [...draft.projectIds] : [],
    color: draft?.color ?? "default",
  };
}

export function EventEditor({
  open,
  eventId,
  draft,
  onClose,
}: {
  open: boolean;
  eventId?: string | null;
  draft?: EventDraft;
  onClose: () => void;
}) {
  if (!open) return null;
  return <EventEditorInner key={eventId ?? `new-${draft?.date ?? ""}-${draft?.startTime ?? ""}-${draft?.kind ?? ""}`} eventId={eventId ?? null} draft={draft} onClose={onClose} />;
}

function EventEditorInner({
  eventId,
  draft,
  onClose,
}: {
  eventId: string | null;
  draft?: EventDraft;
  onClose: () => void;
}) {
  const { data, create, update, remove, fetchBody, saveBody } = useData();
  /** A40: 주간 키·기준일을 설정의 주 시작(일요일/월요일)에 맞춥니다. */
  const { settings } = useSettings();
  const { addReminder } = useReminders();
  const existing = eventId ? data.calendar.find((item) => item.id === eventId) ?? null : null;
  const [draftReminders, setDraftReminders] = useState<DraftReminder[]>([]);
  const [bodyDoc, setBodyDoc] = useState<Doc>(() => (draft?.bodyMarkdown ? docFromMarkdown(draft.bodyMarkdown) : emptyDoc()));
  const [bodySaved, setBodySaved] = useState<string>(() => (draft?.bodyMarkdown ? docToMarkdown(docFromMarkdown(draft.bodyMarkdown)) : ""));
  const [bodyEditing, setBodyEditing] = useState(false);
  const [quickDateFor, setQuickDateFor] = useState<"date" | "endDate" | null>(null);

  /** A104(B2): 본문은 이 일정 id 가 바뀔 때만, 그리고 편집 중에는 불러오지 않습니다. */
  const existingId = existing?.id ?? null;
  const bodyEditingRef = useRef(false);
  bodyEditingRef.current = bodyEditing;
  const bodyLoadedIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!existingId) return;
    if (bodyLoadedIdRef.current === existingId) return;
    let alive = true;
    void fetchBody("calendar", existingId).then((payload) => {
      if (!alive || bodyEditingRef.current) return;
      bodyLoadedIdRef.current = existingId;
      const loaded = payload?.doc ?? docFromMarkdown(payload?.text ?? "");
      setBodyDoc(loaded);
      setBodySaved(docToMarkdown(loaded));
    });
    return () => {
      alive = false;
    };
  }, [existingId, fetchBody]);
  const { colorOf, setColor } = useEventColors();
  const categories = useCategoryOptions();
  /** A16: what the window opened with, so closing saves only when something changed. */
  const initialForm = useRef<FormState | null>(null);
  if (initialForm.current === null) {
    initialForm.current = existing ? formFromEvent(existing, colorOf(existing.id) ?? "default") : formFromDraft(draft);
  }
  const [form, setForm] = useState<FormState>(initialForm.current);
  const closing = useRef(false);
  const [error, setError] = useState<string | null>(null);
  /**
   * B6 → A44: 여러 날을 켜면 기본은 '하나로 이어서'(한 일정)입니다 — 연결 막대로 이어집니다.
   * `날짜마다 따로`를 고르면 그때만 날짜 수만큼 기록을 만듭니다.
   */
  const [multiMode, setMultiMode] = useState<"days" | "range">("range");
  const projects = data.projects.filter((item) => item.kind === "프로젝트" && !item.trash);

  const patch = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((current) => ({ ...current, [key]: value }));
  const multiDayDraft = form.kind === "일정" && !!form.endDate && form.endDate > form.date;
  /** A44: 상태 칩 — 예정·완료·취소를 한 번에 고릅니다. */
  const status: EventStatus = form.canceled ? "취소" : form.done ? "완료" : "예정";
  const setStatus = (next: EventStatus) =>
    setForm((current) => ({ ...current, done: next === "완료", canceled: next === "취소", cancelReason: next === "취소" ? current.cancelReason : "" }));
  /**
   * A44: `여러 날`은 종일/시간 지정과 별개인 토글입니다.
   * 켜면 바로 아래에 종료 날짜가 펼쳐지고(기본 내일), 끄면 하루짜리로 접힙니다.
   */
  const toggleMultiDay = () => {
    if (multiDayDraft) {
      patch("endDate", "");
      return;
    }
    patch("endDate", addDaysISO(form.date || todayISO(), 1));
  };

  /**
   * A63(B4): 종료 시각이 시작보다 빠르고 하루짜리면 자정을 넘긴 일정으로 봅니다 —
   * 22:00~01:00 을 적으면 15분짜리로 보이거나 종료가 사라지지 않게, 끝일을 다음 날로 저장합니다.
   */
  const crossesMidnight =
    form.kind === "일정" && !form.allDay && !!form.startTime && !!form.endTime && form.endTime <= form.startTime && !multiDayDraft;

  const buildPayload = (state: FormState): Record<string, unknown> => {
    const weekStart = startOfWeekISO(state.date, settings.weekStartsOn);
    const multi = state.kind === "일정" && !!state.endDate && state.endDate > state.date;
    const midnight = state.kind === "일정" && !state.allDay && !!state.startTime && !!state.endTime && state.endTime <= state.startTime && !multi;
    const spans = spansFromMarkdown(withDdayFlag(state.memo, state.kind === "일정" ? state.dday : false));
    return {
      title: state.title.trim(),
      kind: state.kind,
      category: state.category,
      date: state.date,
      startTime: state.allDay ? null : state.startTime,
      endTime: state.allDay || state.kind !== "일정" ? null : state.endTime || null,
      // Bug fix: an all-day multi-day event used to lose its end date here.
      endDate:
        state.kind === "일정"
          ? multi && multiMode === "range"
            ? state.endDate
            : midnight
              ? addDaysISO(state.date, 1)
              : state.date
          : state.date,
      memo: plainOfSpans(spans),
      memoRich: spans,
      done: state.done,
      favorite: state.favorite,
      hidden: state.hidden,
      canceled: state.canceled,
      cancelReason: state.cancelReason,
      cancelAt: state.canceled ? existing?.cancelAt ?? todayISO() : null,
      projectIds: state.projectIds,
      weekKey: state.kind === "일정" ? "" : weekKeyOf(weekStart, settings.weekStartsOn),
      baseDate: state.kind === "일정" ? null : weekStart,
    };
  };

  const save = async (): Promise<boolean> => {
    if (!form.title.trim()) {
      setError("제목을 입력해 주세요.");
      return false;
    }
    const payload = buildPayload(form);
    /** 바뀐 것이 색뿐이면 노션은 건드리지 않고 이 브라우저에만 색을 남깁니다. */
    const bodyChanged = JSON.stringify(payload) !== JSON.stringify(buildPayload(initialForm.current ?? form));
    const colorKey = form.color;
    if (existing) {
      if (bodyChanged) {
        const ok = await update("calendar", existing.id, payload);
        if (!ok) {
          setError("저장하지 못했습니다. 잠시 후 다시 시도해 주세요.");
          return false;
        }
      }
      setColor(existing.id, colorKey);
      if (docToMarkdown(bodyDoc) !== bodySaved) {
        await saveBody("calendar", existing.id, bodyDoc);
        setBodySaved(docToMarkdown(bodyDoc));
      }
    } else if (multiDayDraft && multiMode === "days") {
      // B6: '날짜마다' makes one record per day, each with the same time range.
      let cursor = form.date;
      let ok = true;
      while (cursor <= form.endDate) {
        const created = await create("calendar", { ...payload, date: cursor, endDate: cursor });
        if (!created) {
          ok = false;
          break;
        }
        if (created.id) {
          setColor(created.id, colorKey);
          if (!isEmptyDoc(bodyDoc)) void saveBody("calendar", created.id, bodyDoc);
          /* A104(B18): 날짜마다 따로 만들 때도 입력한 리마인더를 그 날짜마다 등록합니다. */
          for (const rem of draftReminders) {
            addReminder({
              targetResource: "calendar",
              targetId: created.id,
              targetTitle: form.title.trim(),
              remindAt: rem.remindAt,
              note: rem.note,
            });
          }
        }
        cursor = addDaysISO(cursor, 1);
      }
      if (ok && draftReminders.length > 0) setDraftReminders([]);
      if (!ok) {
        setError("일부 날짜를 저장하지 못했습니다. 잠시 후 다시 시도해 주세요.");
        return false;
      }
    } else {
      const created = await create("calendar", payload);
      if (!created) {
        setError("저장하지 못했습니다. 잠시 후 다시 시도해 주세요.");
        return false;
      }
      if (created.id) {
        setColor(created.id, colorKey);
        if (!isEmptyDoc(bodyDoc)) void saveBody("calendar", created.id, bodyDoc);
        if (draftReminders.length > 0) {
          for (const rem of draftReminders) {
            addReminder({
              targetResource: "calendar",
              targetId: created.id,
              targetTitle: form.title.trim(),
              remindAt: rem.remindAt,
              note: rem.note,
            });
          }
          setDraftReminders([]);
        }
      }
    }
    return true;
  };

  /** A16: X · 바깥 클릭 · 뒤로 가기 · 닫기 all keep what was written. */
  const closeWithSave = () => {
    if (closing.current) return;
    closing.current = true;
    const changed = JSON.stringify(form) !== JSON.stringify(initialForm.current) || docToMarkdown(bodyDoc) !== bodySaved;
    void (async () => {
      try {
        if (changed && form.title.trim()) await save();
      } finally {
        onClose();
      }
    })();
  };

  const badges = [
    form.favorite ? "이번 주 꼭" : null,
    form.done ? "완료" : null,
    form.hidden ? "숨김" : null,
    form.canceled ? "취소" : null,
    multiDayDraft ? "여러 날" : null,
  ].filter((badge): badge is string => !!badge);

  return (
    <Modal
      open
      onClose={closeWithSave}
      title={existing ? "일정 수정" : draft?.isCopy ? "일정 복사" : form.kind === "일정" ? "새 일정" : `${form.kind} 추가`}
      subtitle={
        form.date
          ? formatPeriod(
              form.date,
              multiDayDraft ? form.endDate : null,
              form.allDay ? null : form.startTime,
              form.allDay ? null : form.endTime,
            )
          : undefined
      }
      size="md"
      footer={
        <EditorFooter
          onClose={closeWithSave}
          onSave={() => save().then((ok) => { if (ok) onClose(); return ok; })}
          onDelete={existing ? () => void remove("calendar", existing.id).then(onClose) : undefined}
          onRestore={existing ? () => void update("calendar", existing.id, { trash: false }).then(onClose) : undefined}
          trashed={existing?.trash}
          saveLabel={existing ? "저장" : "추가"}
        />
      }
    >
      <div>
        <TextInput
          autoFocus
          value={form.title}
          onChange={(event) => patch("title", event.target.value)}
          placeholder="무엇을 기록할까요?"
          className="border-0 border-b border-paper-300 bg-transparent px-0 text-[calc(18px*var(--fs))] font-medium focus:ring-0"
        />

        {/* ① 상태·빠른 토글 — 제목 바로 아래: 예정(검정) / 완료(초록) / 취소(빨강) · NOW · 이번 주 꼭 */}
        <div data-editor-quick-row="true" className="mt-2 flex flex-wrap items-center gap-1.5">
          {STATUSES.map((s) => {
            const active = status === s;
            const activeCls =
              s === "취소"
                ? "border-rose-200 bg-rose-50 text-rose-600"
                : s === "완료"
                  ? "border-sage-400 bg-sage-400 text-white"
                  : "border-ink-900 bg-ink-900 text-white";
            return (
              <button
                key={s}
                type="button"
                aria-pressed={active}
                onClick={() => setStatus(s)}
                className={cn(
                  "flex-none whitespace-nowrap rounded-full border px-2.5 py-[3px] text-[calc(13.5px*var(--fs))] font-medium leading-5 transition",
                  active ? activeCls : "border-paper-300 bg-white text-ink-400 hover:border-ink-400 hover:text-ink-700",
                )}
              >
                {s}
              </button>
            );
          })}
          <span aria-hidden="true" className="mx-0.5 text-paper-300">|</span>
          <button
            type="button"
            data-editor-now="true"
            aria-pressed={form.hidden}
            aria-label={form.hidden ? "숨김 해제" : "숨김"}
            title={form.hidden ? "숨김 켜짐 — 누르면 다시 보입니다" : "숨김 — 누르면 프라이버시 모드에서 이 일정을 가립니다"}
            onClick={() => patch("hidden", !form.hidden)}
            className={cn(
              "inline-flex h-[26px] w-[30px] flex-none items-center justify-center rounded-full border transition",
              form.hidden
                ? "border-ink-900 bg-ink-900 text-white"
                : "border-paper-300 bg-white text-ink-400 hover:border-ink-400 hover:text-ink-700",
            )}
          >
            <EyeIcon off={form.hidden} size={14} />
          </button>
          <button
            type="button"
            data-editor-favorite="true"
            aria-pressed={form.favorite}
            aria-label={`이번 주 꼭 ${form.favorite ? "끄기" : "켜기"}`}
            title="이번 주 꼭 — 주간 화면 위쪽에 고정합니다"
            onClick={() => patch("favorite", !form.favorite)}
            className={cn(
              "inline-flex h-[26px] flex-none whitespace-nowrap items-center gap-1 rounded-full border px-2 text-[calc(13px*var(--fs))] transition",
              form.favorite
                ? "border-amber-300 bg-amber-50 text-amber-700"
                : "border-paper-300 bg-white text-ink-400 hover:border-ink-400 hover:text-ink-700",
            )}
          >
            <StarIcon size={12} filled={form.favorite} className={form.favorite ? "text-amber-400" : undefined} />
            이번 주 꼭
          </button>
        </div>
        {form.canceled ? (
          <div className="mt-1.5">
            <FieldRow label="취소 사유">
              <TextInput
                value={form.cancelReason}
                onChange={(event) => patch("cancelReason", event.target.value)}
                placeholder="취소 사유 (선택)"
                aria-label="취소 사유"
                className="h-9 py-1"
              />
            </FieldRow>
          </div>
        ) : null}

        {/* ② 통합 정보 섹션 — 프로젝트 · 일시 · 분류 · 색 · 알림 */}
        <div className="mt-2.5 border-t border-paper-200 pt-1.5">
          <FieldRow label="프로젝트" align="start">
            <div className="pt-[2px]">
              <ProjectPicker projects={projects} value={form.projectIds} onChange={(ids) => patch("projectIds", ids)} />
            </div>
          </FieldRow>

          <FieldRow label="일시" align="start">
            <div
              className="space-y-1.5"
              onBlur={(event) => {
                if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
                setQuickDateFor(null);
              }}
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <DateInputWithDay
                  ariaLabel="날짜"
                  value={form.date}
                  onFocus={() => setQuickDateFor("date")}
                  onChange={(value) => {
                    setForm((current) => ({
                      ...current,
                      date: value,
                      /* A44: 시작일을 미룬 뒤에도 `여러 날`이 접히지 않게 종료 날짜를 같이 밀어 줍니다. */
                      endDate: current.endDate && value && current.endDate <= value ? addDaysISO(value, 1) : current.endDate,
                    }));
                  }}
                />
                {form.kind === "일정" ? (
                  <>
                    <span aria-hidden="true" className="text-paper-400">|</span>
                    <button
                      type="button"
                      aria-pressed={form.allDay}
                      aria-label={form.allDay ? "종일 (켜짐)" : "종일"}
                      onClick={() => patch("allDay", true)}
                      className={cn(
                        "flex-none whitespace-nowrap rounded-full border px-2 py-[2px] text-[calc(12.5px*var(--fs))] leading-5 transition",
                        form.allDay ? "border-ink-900 bg-ink-900 text-paper-50" : "border-paper-300 bg-white text-ink-400 hover:border-ink-400",
                      )}
                    >
                      종일
                    </button>
                    <button
                      type="button"
                      aria-pressed={!form.allDay}
                      aria-label={!form.allDay ? "시간 지정 (켜짐)" : "시간 지정"}
                      onClick={() => patch("allDay", false)}
                      className={cn(
                        "flex-none whitespace-nowrap rounded-full border px-2 py-[2px] text-[calc(12.5px*var(--fs))] leading-5 transition",
                        !form.allDay ? "border-ink-900 bg-ink-900 text-paper-50" : "border-paper-300 bg-white text-ink-400 hover:border-ink-400",
                      )}
                    >
                      시간 지정
                    </button>
                    <button
                      type="button"
                      data-editor-multi-day="true"
                      aria-pressed={multiDayDraft}
                      aria-label={multiDayDraft ? "여러 날 (켜짐)" : "여러 날"}
                      onClick={toggleMultiDay}
                      className={cn(
                        "flex-none whitespace-nowrap rounded-full border px-2 py-[2px] text-[calc(12.5px*var(--fs))] leading-5 transition",
                        multiDayDraft ? "border-ink-900 bg-ink-900 text-paper-50" : "border-paper-300 bg-white text-ink-400 hover:border-ink-400",
                      )}
                    >
                      여러 날
                    </button>
                    <button
                      type="button"
                      data-editor-dday="true"
                      aria-pressed={form.dday}
                      aria-label={form.dday ? "D-day로 표시 (켜짐)" : "D-day로 표시"}
                      title="켜면 프로젝트 탭 D-day 보기에 이 일정이 뜹니다 (끝나는 날 기준)"
                      onClick={() => patch("dday", !form.dday)}
                      className={cn(
                        "flex-none whitespace-nowrap rounded-full border px-2 py-[2px] text-[calc(12.5px*var(--fs))] leading-5 transition",
                        form.dday ? "border-rose-300 bg-rose-50 text-rose-600" : "border-paper-300 bg-white text-ink-400 hover:border-ink-400",
                      )}
                    >
                      {form.dday ? "✓ D-day로 표시" : "D-day로 표시"}
                    </button>
                  </>
                ) : null}
              </div>

              {quickDateFor ? (
                <QuickDateBar
                  allowClear={quickDateFor === "endDate"}
                  onPick={(iso) => {
                    if (quickDateFor === "date") {
                      if (!iso) return;
                      setForm((current) => ({
                        ...current,
                        date: iso,
                        endDate: current.endDate && current.endDate <= iso ? addDaysISO(iso, 1) : current.endDate,
                      }));
                    } else {
                      patch("endDate", iso);
                    }
                    setQuickDateFor(null);
                  }}
                />
              ) : null}

              {form.kind === "일정" && !form.allDay ? (
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <span className="label">시작 시각</span>
                    <span className="relative block">
                      <input
                        type="time"
                        value={form.startTime}
                        onChange={(event) => patch("startTime", event.target.value)}
                        className="input h-8 w-full py-0 pr-7"
                      />
                      {form.startTime ? (
                        <button
                          type="button"
                          data-event-clear="startTime"
                          aria-label="시작 시각 비우기"
                          title="시작 시각 비우기"
                          onClick={() => patch("startTime", "")}
                          className="absolute right-1 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-[calc(14px*var(--fs))] leading-none text-ink-400 transition hover:bg-paper-200 hover:text-ink-800"
                        >
                          ×
                        </button>
                      ) : null}
                    </span>
                  </label>
                  <label className="block">
                    <span className="label">종료 시각</span>
                    <span className="relative block">
                      <input
                        type="time"
                        value={form.endTime}
                        onChange={(event) => patch("endTime", event.target.value)}
                        className="input h-8 w-full py-0 pr-7"
                      />
                      {form.endTime ? (
                        <button
                          type="button"
                          data-event-clear="endTime"
                          aria-label="종료 시각 비우기"
                          title="종료 시각 비우기"
                          onClick={() => patch("endTime", "")}
                          className="absolute right-1 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-[calc(14px*var(--fs))] leading-none text-ink-400 transition hover:bg-paper-200 hover:text-ink-800"
                        >
                          ×
                        </button>
                      ) : null}
                    </span>
                  </label>
                </div>
              ) : null}

              {crossesMidnight ? (
                <p data-crosses-midnight="true" className="text-[calc(12.5px*var(--fs))] leading-snug text-amber-700">
                  종료가 시작보다 빠르니 자정을 넘기는 일정으로 보고, {formatShort(form.date)} 다음 날 {formatClock(form.endTime)}에 끝나는 것으로 저장합니다.
                </p>
              ) : null}

              {form.kind === "일정" && multiDayDraft ? (
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="flex-none whitespace-nowrap text-[calc(12.5px*var(--fs))] text-ink-400">종료 날짜</span>
                    <DateInputWithDay
                      ariaLabel="종료 날짜"
                      value={form.endDate}
                      min={form.date}
                      onFocus={() => setQuickDateFor("endDate")}
                      onChange={(value) => patch("endDate", value)}
                      onClear={() => patch("endDate", "")}
                    />
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { value: "days", label: "날짜마다 따로" },
                        { value: "range", label: "하나로 이어서" },
                      ] as const
                    ).map((option) => (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => setMultiMode(option.value)}
                        aria-pressed={multiMode === option.value}
                        className={cn(
                          "flex-none whitespace-nowrap rounded-full border px-2 py-[2px] text-[calc(13px*var(--fs))] transition",
                          multiMode === option.value
                            ? "border-ink-900 bg-ink-900 text-paper-50"
                            : "border-paper-300 bg-white text-ink-400 hover:border-ink-400",
                        )}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
            </div>
          </FieldRow>

          <FieldRow label="분류">
            <InlineChoice
              label="분류"
              bare
              value={form.category}
              options={categories as CalendarCategory[]}
              onChange={(value) => patch("category", value)}
            />
          </FieldRow>

          {form.kind === "일정" ? (
            <FieldRow label="색">
              <div className="flex flex-wrap items-center gap-1.5">
                {EVENT_COLORS.map((choice) => (
                  <button
                    key={choice.key}
                    type="button"
                    data-event-color={choice.key}
                    aria-pressed={form.color === choice.key}
                    aria-label={choice.label}
                    title={choice.label}
                    onClick={() => patch("color", choice.key)}
                    className={cn(
                      "h-[18px] w-[18px] rounded-full border border-black/5 transition",
                      choice.swatch,
                      form.color === choice.key ? "ring-2 ring-ink-900 ring-offset-1" : "hover:scale-110",
                    )}
                  />
                ))}
              </div>
            </FieldRow>
          ) : null}

          {form.kind === "일정" ? (
            <FieldRow label="알림" align="start">
              <div className="pt-[2px]">
                {existing ? (
                  <ReminderField
                    resource="calendar"
                    targetId={existing.id}
                    targetTitle={form.title.trim() || existing.title}
                    baseDate={form.date}
                    baseTime={form.allDay ? null : form.startTime}
                  />
                ) : (
                  <DraftReminderField
                    value={draftReminders}
                    onChange={setDraftReminders}
                    baseDate={form.date}
                    baseTime={form.allDay ? null : form.startTime}
                  />
                )}
              </div>
            </FieldRow>
          ) : null}
        </div>

        {/* ③ 메모(위) · 내용(아래) */}
        <div className="mt-2 border-t border-paper-200 pt-1.5">
          <FieldRow label="메모" align="start">
            <div className="w-full">
              <MemoEditor value={form.memo} onChange={(value) => patch("memo", value)} rows={1} placeholder="눌러서 메모 · 링크 적기 (줄바꿈 유지)" />
            </div>
          </FieldRow>

          <FieldRow label="내용" align="start">
            <div className="w-full">
              {bodyEditing ? (
                <RichDocEditor
                  doc={bodyDoc}
                  onChange={setBodyDoc}
                  paper="plain"
                  compact
                  showStamp={false}
                  toolbarOnFocus={false}
                  autoFocus
                  minHeight={88}
                  placeholder="Notion 페이지 본문 (제목·굵게·코드·링크·체크리스트 등)"
                  onBlurOutside={() => setBodyEditing(false)}
                />
              ) : !isEmptyDoc(bodyDoc) ? (
                <button
                  type="button"
                  onClick={() => setBodyEditing(true)}
                  aria-label="내용 수정"
                  className="w-full rounded-xl border border-paper-300/80 bg-paper-50/70 px-2.5 py-1.5 text-left text-[calc(14px*var(--fs))] leading-relaxed text-ink-700 transition hover:bg-paper-100"
                >
                  <DocView doc={bodyDoc} />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setBodyEditing(true)}
                  className="w-full rounded-xl border border-dashed border-paper-300 bg-paper-50/60 px-2.5 py-1.5 text-left text-[calc(13.5px*var(--fs))] text-ink-400 transition hover:border-ink-400 hover:text-ink-700"
                >
                  눌러서 내용 적기 (Notion 본문)
                </button>
              )}
            </div>
          </FieldRow>
        </div>

        {/* ⑤ 세부 옵션 — 잘 안 쓰는 것만 (유형 변경) */}
        <MoreOptions badges={badges} className="mt-1">
          <FieldRow label="유형">
            <Segmented<CalendarKind>
              value={form.kind}
              onChange={(value) => patch("kind", value)}
              size="sm"
              options={[
                { value: "일정", label: "일정" },
                { value: "주간 목표", label: "주간 목표" },
                { value: "주간 메모", label: "주간 메모" },
                { value: "월간 메모", label: "월간 메모" },
              ]}
            />
          </FieldRow>
        </MoreOptions>

        <ErrorNote message={error} />
      </div>
    </Modal>
  );
}
