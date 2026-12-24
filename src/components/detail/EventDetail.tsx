"use client";

import { useEffect, useState } from "react";
import { useData } from "@/state/store";
import { useSettings } from "@/state/settings";
import { useCategoryOptions } from "@/state/categories";
import { useEventColors } from "@/state/event-colors";
import { useUi } from "@/state/ui";
import { ReminderField } from "@/components/common/ReminderField";
import { cn } from "@/lib/utils";
import { EVENT_COLORS } from "@/components/common/event-colors";
import {
  DetailShell,
  FieldRow,
  InlineChoice,
  InlineStatus,
  InlineText,
  InlineTitle,
  MoreOptions,
  SaveState,
  useCommitOnLeave,
  useDetailDraft,
  type SavePhase,
} from "@/components/common/detail";
import { InlineMemo } from "@/components/editors/MemoField";
import { DocView, RichDocEditor } from "@/components/editors/RichDocEditor";
import { EventEditor, type EventDraft } from "@/components/editors/EventEditor";
import { ProjectPicker } from "@/components/editors/shared";
import { CopyIcon, EyeIcon, PencilIcon, StarIcon } from "@/components/icons";
import { docFromMarkdown, docToMarkdown, emptyDoc, isEmptyDoc, type Doc } from "@/lib/doc";
import { editableMemo, plainOfSpans, spansFromMarkdown } from "@/lib/richtext";
import { addDaysISO, formatShort, startOfWeekISO, todayISO, weekKeyOf, weekdayKo } from "@/lib/date";
import { eventDdayTarget, hasDdayFlag, stripDdayFlag, withDdayFlag } from "@/lib/dday";
import { notionPageUrl } from "@/lib/utils";
import {
  currentCalendarCategory,
  isLegacyCalendarCategory,
  type CalendarCategory,
  type CalendarEvent,
  type CalendarKind,
} from "@/lib/types";

const KINDS: CalendarKind[] = ["일정", "주간 목표", "주간 메모", "월간 메모"];
/** 일정 상태 — 예정 · 완료 · 취소 (done/canceled 두 값으로 저장됩니다). */
const STATUSES = ["예정", "완료", "취소"] as const;
type EventStatus = (typeof STATUSES)[number];

interface EventForm {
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
}

function formFromEvent(event: CalendarEvent): EventForm {
  return {
    title: event.title,
    kind: event.kind,
    // A10: the old 외부일정·성과·휴먼네트워크 value is never offered again — the sheet
    // shows its current equivalent, and saving another value replaces it.
    category: currentCalendarCategory(event.category),
    date: event.date || todayISO(),
    allDay: event.allDay,
    startTime: event.startTime ?? "09:00",
    endTime: event.endTime ?? "",
    endDate: event.endDate ?? "",
    memo: stripDdayFlag(editableMemo(event)),
    dday: hasDdayFlag(event.memo),
    done: event.done,
    favorite: event.favorite,
    hidden: event.hidden,
    canceled: event.canceled,
    cancelReason: event.cancelReason,
    projectIds: event.projectIds,
  };
}

function statusOf(draft: EventForm): EventStatus {
  if (draft.canceled) return "취소";
  if (draft.done) return "완료";
  return "예정";
}

function buildPatch(
  event: CalendarEvent,
  draft: EventForm,
  changed: string[],
  weekStartsOn: 0 | 1 = 1,
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  const has = (key: string) => changed.includes(key);

  if (has("title")) patch.title = draft.title.trim();
  if (has("category")) patch.category = draft.category;
  if (has("kind")) patch.kind = draft.kind;

  const touchesWhen =
    has("date") || has("startTime") || has("endTime") || has("endDate") || has("allDay") || has("kind");
  if (touchesWhen) {
    const timed = draft.kind === "일정" && !draft.allDay;
    const multiDay = draft.kind === "일정" && !!draft.endDate && draft.endDate > draft.date;
    patch.date = draft.date;
    patch.startTime = timed ? draft.startTime || "09:00" : null;
    patch.endTime = timed ? draft.endTime || null : null;
    // The end date is kept for a multi-day event; a single day event ends on its own date.
    patch.endDate = draft.kind === "일정" ? (multiDay ? draft.endDate : draft.date) : draft.date;
    const weekStart = startOfWeekISO(draft.date, weekStartsOn);
    patch.weekKey = draft.kind === "일정" ? "" : weekKeyOf(weekStart, weekStartsOn);
    patch.baseDate = draft.kind === "일정" ? null : weekStart;
  }

  if (has("memo") || has("dday")) {
    const spans = spansFromMarkdown(withDdayFlag(draft.memo, draft.dday));
    patch.memoRich = spans;
    patch.memo = plainOfSpans(spans);
  }
  if (has("done")) patch.done = draft.done;
  if (has("favorite")) patch.favorite = draft.favorite;
  if (has("hidden")) patch.hidden = draft.hidden;
  if (has("canceled")) {
    patch.canceled = draft.canceled;
    patch.cancelAt = draft.canceled ? event.cancelAt ?? todayISO() : null;
  }
  if (has("cancelReason")) patch.cancelReason = draft.cancelReason;
  if (has("projectIds")) patch.projectIds = draft.projectIds;
  return patch;
}

function requiredField(draft: EventForm): string | null {
  if (!draft.title.trim()) return "title";
  if (draft.kind === "일정" && !draft.date) return "date";
  return null;
}

/** A4 for the calendar: readable detail first, every value edits in place. */
export function EventDetail({
  open,
  eventId,
  onBack,
  onCloseDetail,
}: {
  open: boolean;
  eventId: string | null;
  onBack: () => void;
  onCloseDetail: () => void;
}) {
  const { data } = useData();
  const event = eventId ? data.calendar.find((item) => item.id === eventId) ?? null : null;
  if (!open || !event) return null;
  return <EventDetailInner key={event.id} event={event} onBack={onBack} onCloseDetail={onCloseDetail} />;
}

function EventDetailInner({
  event,
  onBack,
  onCloseDetail,
}: {
  event: CalendarEvent;
  onBack: () => void;
  onCloseDetail: () => void;
}) {
  const { data, create, update, remove, fetchBody, saveBody } = useData();
  /** A40: 저장할 때 주간 키를 설정의 주 시작에 맞춥니다. */
  const { settings } = useSettings();
  const { openItem, notify } = useUi();
  const { colorOf, setColor } = useEventColors();
  const { draft, set, markSaved, changedKeys, isDirty } = useDetailDraft(formFromEvent(event));
  const [field, setField] = useState<string | null>(null);
  const [phase, setPhase] = useState<SavePhase>("idle");
  const [copying, setCopying] = useState(false);
  const [copyDraft, setCopyDraft] = useState<EventDraft | null>(null);
  const [bodyDoc, setBodyDoc] = useState<Doc | null>(null);
  const [bodySaved, setBodySaved] = useState("");
  const [preserved, setPreserved] = useState<string[]>([]);
  const [bodyEditing, setBodyEditing] = useState(false);

  useEffect(() => {
    let alive = true;
    void fetchBody("calendar", event.id).then((payload) => {
      if (!alive) return;
      const loaded = payload?.doc ?? docFromMarkdown(payload?.text ?? "");
      setBodyDoc(loaded);
      setBodySaved(docToMarkdown(loaded));
      setPreserved(payload?.preserved ?? []);
    });
    return () => {
      alive = false;
    };
  }, [event.id, fetchBody]);

  const bodyDirty = bodyDoc !== null && docToMarkdown(bodyDoc) !== bodySaved;
  /** A10/A16: 업무 · 개인 · 공부 and the categories the user added — nothing older. */
  const categoryOptions = useCategoryOptions() as CalendarCategory[];
  const legacyCategory = isLegacyCalendarCategory(event.category) ? event.category : null;

  const invalidField = requiredField(draft);
  const status = statusOf(draft);
  const multiDay = draft.kind === "일정" && !!draft.endDate && draft.endDate > draft.date;
  const endDateLabel = draft.endDate && draft.endDate > draft.date ? `${formatShort(draft.endDate)} ${weekdayKo(draft.endDate)}까지` : undefined;

  const commit = async (): Promise<boolean> => {
    const patch = buildPatch(event, draft, changedKeys as string[], settings.weekStartsOn);
    if (Object.keys(patch).length > 0) {
      const ok = await update("calendar", event.id, patch);
      if (!ok) return false;
      markSaved();
    }
    if (bodyDirty && bodyDoc !== null) {
      const ok = await saveBody("calendar", event.id, bodyDoc);
      if (!ok) return false;
      setBodySaved(docToMarkdown(bodyDoc));
    }
    return true;
  };

  const run = useCommitOnLeave({
    isDirty: isDirty || bodyDirty,
    invalid: invalidField,
    onInvalid: () => setField(invalidField ?? "title"),
    commit,
    onPhase: setPhase,
  });

  const leave = (action: () => void) => {
    void run().then((ok) => {
      if (ok) action();
    });
  };

  /** 그대로 복사 — 원본 날짜·메모·내용 그대로 복제 후 새 일정 상세로 이동 */
  const handleQuickCopy = async () => {
    if (copying) return;
    setCopying(true);
    try {
      const ok = await run();
      if (!ok) return;
      const spans = spansFromMarkdown(withDdayFlag(draft.memo, draft.dday));
      const timed = draft.kind === "일정" && !draft.allDay;
      const isMulti = draft.kind === "일정" && !!draft.endDate && draft.endDate > draft.date;
      const weekStart = startOfWeekISO(draft.date, settings.weekStartsOn);
      const created = await create("calendar", {
        title: draft.title.trim() || "제목 없음",
        kind: draft.kind,
        category: draft.category,
        date: draft.date,
        endDate: draft.kind === "일정" ? (isMulti ? draft.endDate : draft.date) : draft.date,
        startTime: timed ? draft.startTime || "09:00" : null,
        endTime: timed ? draft.endTime || null : null,
        weekKey: draft.kind === "일정" ? "" : weekKeyOf(weekStart, settings.weekStartsOn),
        baseDate: draft.kind === "일정" ? null : weekStart,
        memo: plainOfSpans(spans),
        memoRich: spans,
        done: false,
        favorite: draft.favorite,
        hidden: draft.hidden,
        canceled: false,
        cancelReason: "",
        cancelAt: null,
        projectIds: [...draft.projectIds],
      });
      if (!created) return;
      const currentColor = colorOf(event.id);
      if (currentColor && currentColor !== "default") setColor(created.id, currentColor);
      if (bodyDoc && !isEmptyDoc(bodyDoc)) {
        void saveBody("calendar", created.id, bodyDoc);
      }
      notify(`‘${created.title}’을(를) 복사했습니다`, "success");
      openItem("calendar", created.id);
    } finally {
      setCopying(false);
    }
  };

  /** 수정해서 복사 — 원본 날짜·메모·내용을 채운 새 일정 창 열기 */
  const handleEditCopy = async () => {
    if (copying) return;
    const ok = await run();
    if (!ok) return;
    setCopyDraft({
      kind: draft.kind,
      title: draft.title,
      category: draft.category,
      date: draft.date,
      allDay: draft.allDay,
      startTime: draft.allDay ? null : draft.startTime || "09:00",
      endTime: draft.allDay ? null : draft.endTime || null,
      endDate: multiDay ? draft.endDate : "",
      memo: withDdayFlag(draft.memo, draft.dday),
      bodyMarkdown: bodyDoc && !isEmptyDoc(bodyDoc) ? docToMarkdown(bodyDoc) : "",
      favorite: draft.favorite,
      hidden: draft.hidden,
      projectIds: [...draft.projectIds],
      color: colorOf(event.id) ?? "default",
      isCopy: true,
    });
  };

  if (copyDraft) {
    return (
      <EventEditor
        open
        draft={copyDraft}
        onClose={() => {
          setCopyDraft(null);
          onCloseDetail();
        }}
      />
    );
  }

  /** A44: 시작일을 미룬 뒤에도 `여러 날`이 접히지 않게 종료 날짜를 같이 밀어 줍니다. */
  const setDate = (value: string) => {
    set("date", value);
    if (draft.endDate && value && draft.endDate <= value) set("endDate", addDaysISO(value, 1));
  };

  const setStatus = (next: EventStatus) => {
    set("done", next === "완료");
    set("canceled", next === "취소");
    setField(null);
  };

  /**
   * A44: `여러 날`은 종일/시간 지정과 별개인 토글 — 켜면 종료 날짜 줄이 바로 펼쳐지고,
   * 끄면 하루짜리(종료 날짜 = 시작 날짜)로 접힙니다. 예전처럼 `세부 옵션`에 숨기지 않습니다.
   */
  const toggleMultiDay = () => {
    if (multiDay) {
      set("endDate", "");
      return;
    }
    set("endDate", addDaysISO(draft.date || todayISO(), 1));
  };

  const badges = [
    draft.hidden ? "숨김" : null,
    status === "취소" ? "취소" : null,
    multiDay ? "여러 날" : null,
    draft.kind !== "일정" ? draft.kind : null,
  ].filter((badge): badge is string => !!badge);

  return (
    <DetailShell
      open
      onBack={() => leave(onBack)}
      onClose={() => leave(onCloseDetail)}
      label={`일정`}
      ariaLabel={`${draft.kind} · ${draft.category}`}
      notionUrl={notionPageUrl(event)}
      status={<SaveState dirty={isDirty || bodyDirty} saving={phase === "saving"} saved={phase === "saved"} error={invalidField === "title" && field !== "title" ? "제목을 입력해 주세요" : null} />}
      trashed={event.trash}
      extraActions={
        !event.trash ? (
          <>
            <button
              type="button"
              data-event-detail-copy="quick"
              disabled={copying}
              onClick={() => void handleQuickCopy()}
              aria-label="그대로 복사"
              title="같은 내용으로 즉시 복사하고 새 일정으로 이동"
              className="inline-flex flex-none items-center gap-1 whitespace-nowrap rounded-full px-2 py-1 text-[calc(13px*var(--fs))] font-medium text-ink-500 transition hover:bg-paper-200 hover:text-ink-900 disabled:opacity-40 sm:text-[calc(13.5px*var(--fs))]"
            >
              <CopyIcon size={13} />
              <span className="sm:hidden">바로복사</span>
              <span className="hidden sm:inline">그대로 복사</span>
            </button>
            <button
              type="button"
              data-event-detail-copy="edit"
              disabled={copying}
              onClick={() => void handleEditCopy()}
              aria-label="수정해서 복사"
              title="내용·날짜를 수정해서 복사"
              className="inline-flex flex-none items-center gap-1 whitespace-nowrap rounded-full px-2 py-1 text-[calc(13px*var(--fs))] font-medium text-ink-500 transition hover:bg-paper-200 hover:text-ink-900 disabled:opacity-40 sm:text-[calc(13.5px*var(--fs))]"
            >
              <PencilIcon size={13} />
              <span className="sm:hidden">수정복사</span>
              <span className="hidden sm:inline">수정해서 복사</span>
            </button>
          </>
        ) : null
      }
      onRestore={() => void update("calendar", event.id, { trash: false })}
      onTrash={() => {
        void remove("calendar", event.id);
        onCloseDetail();
      }}
    >
      <div className="pt-1">
        <InlineTitle
          value={draft.title}
          onChange={(value) => set("title", value)}
          active={field === "title"}
          onActivate={() => setField("title")}
          onDone={() => setField(null)}
          invalid={invalidField === "title"}
        />
      </div>

      {/* 상태 | NOW · 이번 주 꼭 */}
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <InlineStatus value={status} options={STATUSES} onChange={setStatus} toneOf={statusTone} />
        <span aria-hidden="true" className="mx-0.5 text-paper-300">|</span>
        {/* 숨김 토글 — 눈 뜸(보임) / 눈 감김(일코 시 숨김) */}
        <button
          type="button"
          data-event-now="true"
          aria-pressed={draft.hidden}
          aria-label={draft.hidden ? "숨김 해제" : "숨김"}
          title={draft.hidden ? "숨김 켜짐 — 누르면 다시 보입니다" : "숨김 — 누르면 프라이버시 모드에서 이 일정을 가립니다"}
          onClick={() => set("hidden", !draft.hidden)}
          className={cn(
            "inline-flex h-[26px] w-[30px] flex-none items-center justify-center rounded-full border transition",
            draft.hidden
              ? "border-ink-900 bg-ink-900 text-white"
              : "border-paper-300 bg-white text-ink-400 hover:border-ink-400 hover:text-ink-700",
          )}
        >
          <EyeIcon off={draft.hidden} size={14} />
        </button>
        <button
          type="button"
          aria-pressed={draft.favorite}
          aria-label={`이번 주 꼭 ${draft.favorite ? "끄기" : "켜기"}`}
          title="이번 주 꼭 — 주간 화면 위쪽에 고정합니다"
          onClick={() => set("favorite", !draft.favorite)}
          className={cn(
            "inline-flex h-[26px] flex-none whitespace-nowrap items-center gap-1 rounded-full border px-2 text-[calc(13.5px*var(--fs))] transition",
            draft.favorite
              ? "border-amber-300 bg-amber-50 text-amber-700"
              : "border-paper-300 bg-white text-ink-400 hover:border-ink-400 hover:text-ink-700",
          )}
        >
          <StarIcon size={13} filled={draft.favorite} className={draft.favorite ? "text-amber-400" : undefined} />
          이번 주 꼭
        </button>
      </div>

      {draft.canceled ? (
        <div className="mt-1.5">
          <FieldRow label="취소 사유">
            <InlineText
              label="취소 사유"
              bare
              singleLine
              value={draft.cancelReason}
              onChange={(value) => set("cancelReason", value)}
              active={field === "cancelReason"}
              onActivate={() => setField("cancelReason")}
              onDone={() => setField(null)}
              placeholder="왜 취소했는지 (선택)"
            />
          </FieldRow>
        </div>
      ) : null}

      <div className="mt-2.5 border-t border-paper-200 pt-1.5">
        <FieldRow label="프로젝트" align="start">
          <div className="pt-[2px]">
            <ProjectPicker
              projects={data.projects.filter((item) => item.kind === "프로젝트" && !item.trash)}
              value={draft.projectIds}
              onChange={(ids) => set("projectIds", ids)}
            />
          </div>
        </FieldRow>

        <FieldRow label="일시" align="start">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <InlineText
                label="날짜"
                bare
                nowrap
                type="date"
                required
                invalid={invalidField === "date"}
                value={draft.date}
                onChange={setDate}
                active={field === "date"}
                onActivate={() => setField("date")}
                onDone={() => setField(null)}
                display={draft.date ? `${formatShort(draft.date)}(${weekdayKo(draft.date)})` : undefined}
                placeholder="날짜를 정해 주세요"
              />
              {draft.kind === "일정" ? (
                <>
                  <span aria-hidden="true" className="text-paper-400">|</span>
                  <TimeMode pressed={draft.allDay} onClick={() => set("allDay", true)} label="종일" />
                  <TimeMode pressed={!draft.allDay} onClick={() => set("allDay", false)} label="시간 지정" />
                  <TimeMode pressed={multiDay} onClick={toggleMultiDay} label="여러 날" />
                  {draft.allDay ? null : (
                    <span className="flex flex-nowrap items-center gap-0.5 text-[calc(13.5px*var(--fs))] text-ink-300">
                      <InlineText
                        label="시작"
                        bare
                        type="time"
                        value={draft.startTime}
                        onChange={(value) => set("startTime", value)}
                        active={field === "startTime"}
                        onActivate={() => setField("startTime")}
                        onDone={() => setField(null)}
                        nowrap
                        onClear={() => set("startTime", "")}
                      />
                      <span className="px-0.5">–</span>
                      <InlineText
                        label="종료"
                        bare
                        type="time"
                        value={draft.endTime}
                        onChange={(value) => set("endTime", value)}
                        active={field === "endTime"}
                        onActivate={() => setField("endTime")}
                        onDone={() => setField(null)}
                        placeholder="종료 시각"
                        nowrap
                        onClear={() => set("endTime", "")}
                      />
                    </span>
                  )}
                </>
              ) : null}
            </div>
            {draft.kind === "일정" && multiDay ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="flex-none whitespace-nowrap text-[calc(12.5px*var(--fs))] text-ink-400">종료 날짜</span>
                <InlineText
                  label="종료 날짜"
                  bare
                  nowrap
                  type="date"
                  value={draft.endDate}
                  onChange={(value) => set("endDate", value)}
                  active={field === "endDate"}
                  onActivate={() => setField("endDate")}
                  onDone={() => setField(null)}
                  display={endDateLabel}
                  onClear={() => set("endDate", "")}
                />
              </div>
            ) : null}
            {/* A105: 일정은 기간이 있다고 무조건 D-day에 뜨지 않습니다 — 여기서 켠 일정만. */}
            {draft.kind === "일정" ? (
              <div className="flex flex-wrap items-center gap-1.5" data-event-dday-row="true">
                <button
                  type="button"
                  data-event-dday-toggle="true"
                  aria-pressed={draft.dday}
                  onClick={() => set("dday", !draft.dday)}
                  className={cn(
                    "flex-none whitespace-nowrap rounded-full border px-2 py-[2px] text-[calc(12.5px*var(--fs))] font-medium leading-5 transition",
                    draft.dday
                      ? "border-rose-300 bg-rose-50 text-rose-600 hover:bg-rose-100"
                      : "border-paper-300 bg-white text-ink-500 hover:border-ink-400 hover:text-ink-700",
                  )}
                >
                  {draft.dday ? "✓ D-day로 표시" : "D-day로 표시"}
                </button>
                <span className="text-[calc(12px*var(--fs))] text-ink-400">
                  {draft.dday
                    ? `${formatShort(eventDdayTarget({ ...draft, memo: "dday:1" }))}(${weekdayKo(eventDdayTarget({ ...draft, memo: "dday:1" }))}) 기준으로 D-day 보기에 뜹니다`
                    : "마감일이 아니라 D-day 보기에 뜨지 않습니다"}
                </span>
              </div>
            ) : null}
          </div>
        </FieldRow>

        <FieldRow label="분류">
          <InlineChoice
            label="분류"
            bare
            value={draft.category}
            options={categoryOptions}
            onChange={(value) => set("category", value)}
          />
          {legacyCategory ? (
            <p className="mt-1 text-[calc(12.5px*var(--fs))] text-ink-400">
              옛 분류 ‘{legacyCategory}’은(는) ‘{currentCalendarCategory(legacyCategory)}’로 보입니다. 다른 분류를 고르면 그 값으로 저장됩니다.
            </p>
          ) : null}
        </FieldRow>

        <FieldRow label="색">
          <div className="flex flex-wrap items-center gap-1.5">
            {EVENT_COLORS.map((choice) => {
              const active = (colorOf(event.id) ?? "default") === choice.key;
              return (
                <button
                  key={choice.key}
                  type="button"
                  data-event-color={choice.key}
                  aria-label={choice.label}
                  aria-pressed={active}
                  title={choice.label}
                  onClick={() => setColor(event.id, choice.key)}
                  className={cn(
                    "h-[18px] w-[18px] rounded-full border border-black/5 transition",
                    choice.swatch,
                    active ? "ring-2 ring-ink-900 ring-offset-1" : "hover:scale-110",
                  )}
                />
              );
            })}
          </div>
        </FieldRow>

        <FieldRow label="알림" align="start">
          <div className="pt-[2px]">
            <ReminderField
              resource="calendar"
              targetId={event.id}
              targetTitle={draft.title || event.title}
              baseDate={draft.date || event.date}
              baseTime={draft.allDay ? null : draft.startTime || event.startTime}
            />
          </div>
        </FieldRow>
      </div>

      {/* 메모(위) · 내용(아래) — 할 일 상세와 동일한 구조 */}
      <div className="mt-2 border-t border-paper-200 pt-1.5">
        <FieldRow label="메모" align="start">
          <div className="w-full rounded-xl border border-paper-300/80 bg-paper-50/70 px-2.5 py-1.5">
            <InlineMemo
              label="메모"
              value={draft.memo}
              onChange={(value) => set("memo", value)}
              active={field === "memo"}
              onActivate={() => setField("memo")}
              onDone={() => setField(null)}
              showLabel={false}
              bare
              placeholder="눌러서 메모 · 링크 적기"
            />
          </div>
        </FieldRow>

        <FieldRow label="내용" align="start">
          <div className="w-full">
            {bodyDoc === null ? (
              <p className="rounded-xl border border-dashed border-paper-300 bg-paper-50/60 px-2.5 py-1.5 text-[calc(13px*var(--fs))] text-ink-300">
                불러오는 중…
              </p>
            ) : bodyEditing ? (
              <div>
                <RichDocEditor
                  doc={bodyDoc}
                  onChange={setBodyDoc}
                  paper="plain"
                  compact
                  showStamp={false}
                  toolbarOnFocus={false}
                  autoFocus
                  minHeight={96}
                  placeholder="Notion 페이지 본문 (제목·굵게·코드·링크·체크리스트 등)"
                  onBlurOutside={() => setBodyEditing(false)}
                />
                {preserved.length > 0 ? (
                  <p className="mt-1 text-[calc(12px*var(--fs))] text-ink-400">
                    보존된 노션 블록: {preserved.slice(0, 3).join(", ")}
                  </p>
                ) : null}
              </div>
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
                onClick={() => {
                  if (!bodyDoc) setBodyDoc(emptyDoc());
                  setBodyEditing(true);
                }}
                className="w-full rounded-xl border border-dashed border-paper-300 bg-paper-50/60 px-2.5 py-1.5 text-left text-[calc(13.5px*var(--fs))] text-ink-400 transition hover:border-ink-400 hover:text-ink-700"
              >
                눌러서 내용 적기 (Notion 본문)
              </button>
            )}
          </div>
        </FieldRow>
      </div>

      {/* ⑤ 세부 옵션 — 잘 안 쓰는 것만 (유형 변경). 종료 날짜는 위 `여러 날`이 맡습니다. */}
      <MoreOptions badges={badges}>
        <FieldRow label="유형">
          <InlineChoice label="유형" bare value={draft.kind} options={KINDS} onChange={(value) => set("kind", value)} />
        </FieldRow>
      </MoreOptions>
    </DetailShell>
  );
}

function statusTone(status: EventStatus): string {
  if (status === "취소") return "border-rose-200 bg-rose-50 text-rose-600";
  if (status === "완료") return "border-sage-400 bg-sage-400 text-white";
  return "border-ink-900 bg-ink-900 text-white";
}

/** 종일 / 시간 지정 — 두 칩 중 하나가 켜져 있습니다. */
function TimeMode({ pressed, onClick, label }: { pressed: boolean; onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={pressed ? `${label} (켜짐)` : label}
      onClick={onClick}
      className={cn(
        "flex-none whitespace-nowrap rounded-full border px-2.5 py-[3px] text-[calc(13.5px*var(--fs))] leading-5 transition",
        pressed
          ? "border-ink-900 bg-ink-900 text-paper-50"
          : "border-paper-300 bg-white text-ink-400 hover:border-ink-400 hover:text-ink-700",
      )}
    >
      {label}
    </button>
  );
}
