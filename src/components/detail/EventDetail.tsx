"use client";

import { useEffect, useState } from "react";
import { useData } from "@/state/store";
import { useSettings } from "@/state/settings";
import { useCategoryOptions } from "@/state/categories";
import { useEventColors } from "@/state/event-colors";
import { useProjectColors } from "@/state/project-colors";
import { useUi } from "@/state/ui";
import { ReminderField } from "@/components/common/ReminderField";
import { EVENT_COLORS } from "@/components/common/event-colors";
import { Modal } from "@/components/common/primitives";
import {
  SaveState,
  WeekdayBadge,
  useCommitOnLeave,
  useDetailDraft,
  type SavePhase,
} from "@/components/common/detail";
import { DocView, RichDocEditor } from "@/components/editors/RichDocEditor";
import { InlineMemo } from "@/components/editors/MemoField";
import { ENTRY_THEME } from "@/components/editors/entry-theme";
import { CopyIcon, PencilIcon, StarIcon, XIcon } from "@/components/icons";
import { HiddenToggle } from "@/components/common/HiddenToggle";
import { formatStampLine } from "@/lib/date";
import { filterSelectableProjects } from "@/lib/project-select";
import { docFromMarkdown, docToMarkdown, emptyDoc, isEmptyDoc, type Doc } from "@/lib/doc";
import { editableMemo, plainOfSpans, spansFromMarkdown } from "@/lib/richtext";
import { startOfWeekISO, todayISO, weekKeyOf } from "@/lib/date";
import { hasDdayFlag, stripDdayFlag, withDdayFlag } from "@/lib/dday";
import { cn, notionPageUrl } from "@/lib/utils";
import {
  currentCalendarCategory,
  type CalendarCategory,
  type CalendarEvent,
  type CalendarKind,
} from "@/lib/types";

const KINDS: CalendarKind[] = ["일정", "주간 목표", "주간 메모", "월간 메모"];
type EventStatus = "예정" | "완료" | "취소";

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
    category: currentCalendarCategory(event.category),
    date: event.date || todayISO(),
    allDay: event.allDay,
    startTime: event.allDay ? "" : (event.startTime ?? ""),
    endTime: event.allDay ? "" : (event.endTime ?? ""),
    endDate: event.endDate ?? event.date ?? "",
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
    const timed = draft.kind === "일정" && !draft.allDay && !!draft.startTime;
    const multiDay = draft.kind === "일정" && !!draft.endDate && draft.endDate > draft.date;
    patch.date = draft.date;
    patch.startTime = timed ? draft.startTime : null;
    patch.endTime = timed ? draft.endTime || null : null;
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

/**
 * Unified Event Edit modal — matches QuickCreateModal layout pixel-for-pixel,
 * themed with 일정 = #F7C600 (warm yellow). Auto-saves on change & leave.
 */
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
  const { settings, addCategory } = useSettings();
  const { openItem, notify, openQuickCreate } = useUi();
  const { colorOf, setColor } = useEventColors();
  const { pastelOf } = useProjectColors();
  const { draft, set, markSaved, changedKeys, isDirty } = useDetailDraft(formFromEvent(event));

  const [phase, setPhase] = useState<SavePhase>("idle");
  const [copying, setCopying] = useState(false);
  const [bodyDoc, setBodyDoc] = useState<Doc | null>(null);
  const [bodySaved, setBodySaved] = useState("");
  const [bodyEditing, setBodyEditing] = useState(false);
  const [memoEditing, setMemoEditing] = useState(false);

  const [showAlarm, setShowAlarm] = useState(false);
  const [showBody, setShowBody] = useState(false);
  const [showColor, setShowColor] = useState((colorOf(event.id) ?? "default") !== "default");
  const [showKind, setShowKind] = useState(event.kind !== "일정");

  const [creatingCat, setCreatingCat] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [creatingProj, setCreatingProj] = useState(false);
  const [newProjName, setNewProjName] = useState("");

  useEffect(() => {
    let alive = true;
    void fetchBody("calendar", event.id).then((payload) => {
      if (!alive) return;
      const loaded = payload?.doc ?? docFromMarkdown(payload?.text ?? "");
      setBodyDoc(loaded);
      setBodySaved(docToMarkdown(loaded));
      if (!isEmptyDoc(loaded)) setShowBody(true);
    });
    return () => {
      alive = false;
    };
  }, [event.id, fetchBody]);

  const bodyDirty = bodyDoc !== null && docToMarkdown(bodyDoc) !== bodySaved;
  const categoryOptions = useCategoryOptions() as CalendarCategory[];
  const projects = filterSelectableProjects(data.projects, draft.projectIds);
  const selectedProjectId = draft.projectIds[0] ?? "";
  const selectedProject = selectedProjectId ? projects.find((p) => p.id === selectedProjectId) ?? null : null;

  const invalidField = requiredField(draft);
  const status = statusOf(draft);
  const isAllDay = !draft.startTime && !draft.endTime;
  const canDday = !!draft.date;
  const multiDay = draft.kind === "일정" && !!draft.endDate && draft.endDate > draft.date;
  /** A117(B17): 주간 목표·주간 메모·월간 메모는 날짜 한 줄만 — 시작·종료 시각을 쓰지 않습니다. */
  const isScheduled = draft.kind === "일정";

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
    onInvalid: () => {},
    commit,
    onPhase: setPhase,
  });

  /** A126: `저장` 버튼·Ctrl/⌘+Enter·제목 Enter — 자동 저장을 기다리지 않고 바로 저장합니다. */
  const saveNow = async () => {
    if (!isDirty && !bodyDirty) return;
    const ok = await run();
    if (ok) notify("저장됐어요", "success");
  };
  const dirty = isDirty || bodyDirty;

  // 자동 저장 (입력 멈춤 600ms 후 저장)
  useEffect(() => {
    if ((!isDirty && !bodyDirty) || invalidField) return;
    const timer = window.setTimeout(() => {
      void run();
    }, 600);
    return () => window.clearTimeout(timer);
  }, [isDirty, bodyDirty, invalidField, draft, bodyDoc, run]);

  const leave = (action: () => void) => {
    void run().then((ok) => {
      if (ok) action();
    });
  };

  const handleCreateCategory = () => {
    const name = newCatName.trim();
    if (!name) return;
    addCategory(name);
    set("category", name as CalendarCategory);
    setNewCatName("");
    setCreatingCat(false);
  };

  const handleCreateProject = async () => {
    const name = newProjName.trim();
    if (!name) return;
    const created = await create("projects", {
      title: name,
      kind: "프로젝트",
      category: draft.category,
      status: "미완료",
      date: todayISO(),
    });
    if (created) set("projectIds", [created.id]);
    setNewProjName("");
    setCreatingProj(false);
  };

  const handleQuickCopy = async () => {
    if (copying) return;
    setCopying(true);
    try {
      const ok = await run();
      if (!ok) return;
      const spans = spansFromMarkdown(withDdayFlag(draft.memo, draft.dday));
      const timed = draft.kind === "일정" && !isAllDay && !!draft.startTime;
      const isMulti = draft.kind === "일정" && !!draft.endDate && draft.endDate > draft.date;
      const weekStart = startOfWeekISO(draft.date, settings.weekStartsOn);
      const created = await create("calendar", {
        title: draft.title.trim() || "제목 없음",
        kind: draft.kind,
        category: draft.category,
        date: draft.date,
        endDate: draft.kind === "일정" ? (isMulti ? draft.endDate : draft.date) : draft.date,
        startTime: timed ? draft.startTime : null,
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

  const handleEditCopy = async () => {
    if (copying) return;
    const ok = await run();
    if (!ok) return;
    onCloseDetail();
    openQuickCreate({
      tab: "event",
      kind: "일정",
      title: draft.title,
      category: draft.category,
      date: draft.date,
      endDate: multiDay ? draft.endDate : "",
      startTime: isAllDay ? null : draft.startTime || "09:00",
      endTime: isAllDay ? null : draft.endTime || null,
      /* A124: 숨김 dday 표시는 메모 글자에 붙이지 않고 dday 값으로 넘깁니다. */
      memo: draft.memo,
      dday: draft.dday,
      bodyMarkdown: bodyDoc && !isEmptyDoc(bodyDoc) ? docToMarkdown(bodyDoc) : "",
      isCopy: true,
      projectIds: [...draft.projectIds],
    });
  };

  const notionUrl = notionPageUrl(event);
  const theme = ENTRY_THEME.event;

  return (
    <Modal open onClose={() => leave(onCloseDetail)} title="" size="md" hideHeader>
      {/* 상단 컬러 바 (일정 = 노랑) */}
      <div className="-mx-5 -mt-4 overflow-hidden rounded-t-2xl">
        <div className="h-[6px] w-full" style={{ backgroundColor: theme.bar }} />
      </div>

      <div className="mt-3 space-y-3">
        {/* 상단 헤더: 일정 배지 · 자동 저장 상태 · 닫기 (A117 B16: 빈 헤더·중복 ‹ 제거) */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className="inline-flex flex-none items-center rounded-lg px-2.5 py-1 text-[calc(12.5px*var(--fs))] font-bold"
              style={{ backgroundColor: theme.activeBg, color: theme.activeText }}
            >
              {draft.kind}
            </span>
            {selectedProject ? (
              <span className="truncate text-[calc(12px*var(--fs))] font-medium text-ink-500">· {selectedProject.title}</span>
            ) : null}
          </div>
          <div className="flex flex-none items-center gap-1.5">
            <SaveState
              dirty={isDirty || bodyDirty}
              saving={phase === "saving"}
              saved={phase === "saved"}
              error={invalidField === "title" ? "제목을 입력해 주세요" : null}
            />
            <button
              type="button"
              onClick={() => leave(onCloseDetail)}
              aria-label="닫기"
              className="icon-btn -mr-1"
            >
              <XIcon size={18} />
            </button>
          </div>
        </div>

        {/* 상태 | 숨김 · 이번 주 꼭 */}
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            value={status}
            onChange={(e) => {
              const next = e.target.value as EventStatus;
              set("done", next === "완료");
              set("canceled", next === "취소");
            }}
            aria-label="일정 상태"
            className="h-7 rounded-lg border border-paper-300 bg-white px-2 text-[calc(12.5px*var(--fs))] font-semibold text-ink-900"
          >
            <option value="예정">예정</option>
            <option value="완료">완료</option>
            <option value="취소">취소</option>
          </select>
          <span className="mx-0.5 h-3.5 w-px bg-paper-300" aria-hidden="true" />
          <HiddenToggle
            data-event-now="true"
            pressed={draft.hidden}
            onClick={() => set("hidden", !draft.hidden)}
            title={
              draft.hidden
                ? "숨김 켜짐 — 누르면 다시 보입니다"
                : "숨김 — 자물쇠를 켜면 이 일정이 가려집니다"
            }
          />
          <button
            type="button"
            aria-pressed={draft.favorite}
            onClick={() => set("favorite", !draft.favorite)}
            className={cn(
              "inline-flex h-7 items-center gap-1 rounded-lg border px-2.5 text-[calc(12px*var(--fs))] font-medium transition",
              draft.favorite
                ? "border-rose-500 bg-rose-50 font-semibold text-rose-700"
                : "border-paper-300 bg-white text-ink-600",
            )}
          >
            <StarIcon size={12} filled={draft.favorite} className={draft.favorite ? "text-rose-500" : undefined} />
            이번 주 꼭
          </button>
        </div>

        {/* 취소 사유 */}
        {status === "취소" ? (
          <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50/50 px-2.5 py-1.5">
            <span className="flex-none whitespace-nowrap text-[calc(12px*var(--fs))] font-semibold text-rose-700">취소 사유</span>
            <input
              value={draft.cancelReason}
              onChange={(e) => set("cancelReason", e.target.value)}
              placeholder="취소 사유 (선택)"
              className="min-w-0 flex-1 bg-transparent text-[calc(13px*var(--fs))] text-ink-900 outline-none placeholder:text-rose-300"
            />
          </div>
        ) : null}

        {/* 제목 */}
        <div className="flex items-center gap-2.5 border-b border-paper-300 pb-2">
          <input
            value={draft.title}
            onChange={(e) => set("title", e.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void saveNow();
              }
            }}
            placeholder="일정 제목"
            className={cn(
              "min-w-0 flex-1 bg-transparent text-[calc(19px*var(--fs))] font-bold text-ink-900 outline-none placeholder:text-ink-300",
              invalidField === "title" && "placeholder:text-rose-400",
            )}
          />
        </div>

        {/* 분류(왼쪽) ↔ 프로젝트(오른쪽) */}
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="flex items-center justify-between gap-2 rounded-xl border-2 border-paper-400 bg-white px-3 py-2 text-[calc(12.5px*var(--fs))]">
            <span className="flex-none whitespace-nowrap text-ink-500">분류</span>
            <select
              value={draft.category}
              onChange={(e) => {
                if (e.target.value === "__new__") {
                  setCreatingCat(true);
                  return;
                }
                set("category", e.target.value as CalendarCategory);
              }}
              className="min-w-0 bg-transparent font-semibold text-ink-900 outline-none"
            >
              {categoryOptions.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
              <option value="__new__">+ 새로 만들기</option>
            </select>
          </label>
          <label className="flex items-center justify-between gap-2 rounded-xl border-2 border-paper-400 bg-white px-3 py-2 text-[calc(12.5px*var(--fs))]">
            <span className="flex-none whitespace-nowrap text-ink-500">프로젝트</span>
            <span className="flex min-w-0 items-center gap-1.5">
              {selectedProject ? (
                <span
                  className="h-2.5 w-2.5 flex-none rounded-full"
                  style={{ backgroundColor: pastelOf(selectedProject.id).line }}
                />
              ) : null}
              <select
                value={selectedProjectId}
                onChange={(e) => {
                  if (e.target.value === "__new__") {
                    setCreatingProj(true);
                    return;
                  }
                  set("projectIds", e.target.value ? [e.target.value] : []);
                }}
                className="min-w-0 truncate bg-transparent font-semibold text-ink-900 outline-none"
              >
                <option value="">선택 안 함</option>
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>{p.title}</option>
                ))}
                <option value="__new__">+ 새로 만들기</option>
              </select>
            </span>
          </label>
        </div>

        {/* 인라인 새 분류 / 새 프로젝트 */}
        {creatingCat ? (
          <div className="flex items-center gap-1.5 rounded-xl border-2 border-paper-300 bg-paper-50 px-2.5 py-1.5">
            <input
              autoFocus
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleCreateCategory();
                }
              }}
              placeholder="새 분류 이름"
              className="min-w-0 flex-1 rounded-lg border border-paper-300 bg-white px-2 py-1 text-[calc(12.5px*var(--fs))] outline-none"
            />
            <button type="button" onClick={handleCreateCategory} className="btn-primary btn-xs px-2.5">추가</button>
            <button type="button" onClick={() => setCreatingCat(false)} className="btn-ghost btn-xs px-2">취소</button>
          </div>
        ) : null}
        {creatingProj ? (
          <div className="flex items-center gap-1.5 rounded-xl border-2 border-paper-300 bg-paper-50 px-2.5 py-1.5">
            <input
              autoFocus
              value={newProjName}
              onChange={(e) => setNewProjName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleCreateProject();
                }
              }}
              placeholder="새 프로젝트 이름"
              className="min-w-0 flex-1 rounded-lg border border-paper-300 bg-white px-2 py-1 text-[calc(12.5px*var(--fs))] outline-none"
            />
            <button type="button" onClick={() => void handleCreateProject()} className="btn-primary btn-xs px-2.5">추가</button>
            <button type="button" onClick={() => setCreatingProj(false)} className="btn-ghost btn-xs px-2">취소</button>
          </div>
        ) : null}

        {/* 일시 카드 (단일 줄) — 주간 목표·메모 유형은 날짜 한 줄만 (A117 B17) */}
        <div className="space-y-2 rounded-xl border-2 border-paper-400 bg-white p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="whitespace-nowrap text-[calc(12.5px*var(--fs))] font-bold text-ink-700">{isScheduled ? "일시" : "날짜"}</span>
            <div className="flex items-center gap-1.5">
              {isScheduled ? (
                <button
                  type="button"
                  onClick={() => {
                    set("allDay", true);
                    set("startTime", "");
                    set("endTime", "");
                  }}
                  style={
                    isAllDay
                      ? { backgroundColor: theme.activeBg, color: theme.activeText }
                      : undefined
                  }
                  className={cn(
                    "whitespace-nowrap rounded-full px-2.5 py-0.5 text-[calc(11.5px*var(--fs))] font-semibold transition",
                    !isAllDay && "border border-paper-300 bg-paper-50 text-ink-500 hover:border-ink-500",
                  )}
                >
                  {isAllDay ? "● 종일" : "○ 종일"}
                </button>
              ) : null}
              <button
                type="button"
                data-event-dday-toggle="true"
                disabled={!canDday}
                onClick={() => set("dday", !draft.dday)}
                className={cn(
                  "whitespace-nowrap rounded-full px-2.5 py-0.5 text-[calc(11.5px*var(--fs))] font-semibold transition",
                  !canDday && "cursor-not-allowed opacity-40",
                  canDday && draft.dday ? "bg-ink-900 text-white" : "border border-paper-300 bg-paper-50 text-ink-600",
                )}
              >
                {canDday && draft.dday ? "● D-day 켜짐" : "○ D-day 꺼짐"}
              </button>
            </div>
          </div>

          {isScheduled ? (
            <>
              <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto text-[calc(12.5px*var(--fs))]">
                <span className="w-9 flex-none whitespace-nowrap font-semibold text-ink-700">시작</span>
                <span className="flex min-w-0 flex-1 items-center gap-1">
                  <input
                    type="date"
                    value={draft.date}
                    onChange={(e) => {
                      const value = e.target.value;
                      set("date", value);
                      if (draft.endDate && value && draft.endDate < value) set("endDate", value);
                    }}
                    aria-label="시작 날짜"
                    className="h-7 min-w-0 flex-1 rounded-lg border border-paper-300 bg-paper-50 px-1.5 text-[calc(12px*var(--fs))] tabular-nums outline-none focus:border-ink-500 focus:bg-white"
                  />
                  <WeekdayBadge value={draft.date} />
                </span>
                <button
                  type="button"
                  onClick={() => set("date", "")}
                  className="flex-none px-0.5 text-ink-400 hover:text-ink-800"
                  aria-label="시작일 지우기"
                >
                  ×
                </button>
                <input
                  type="time"
                  value={draft.startTime}
                  onChange={(e) => {
                    const v = e.target.value;
                    set("startTime", v);
                    set("allDay", !v && !draft.endTime);
                    /* A127: 시작 시간을 넣어도 종료 시간을 몰래 채우지 않습니다.
                       이미 있던 종료 시간이 새 시작 시간보다 이르거나 같으면 비웁니다. */
                    if (draft.endTime && (!v || draft.endTime <= v)) set("endTime", "");
                  }}
                  aria-label="시작 시간"
                  className="h-7 min-w-[6.8rem] flex-none rounded-lg border border-paper-300 bg-paper-50 px-1.5 text-[calc(12px*var(--fs))] tabular-nums outline-none focus:border-ink-500 focus:bg-white"
                />
              </div>

              <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto text-[calc(12.5px*var(--fs))]">
                <span className="w-9 flex-none whitespace-nowrap font-semibold text-ink-700">종료</span>
                <span className="flex min-w-0 flex-1 items-center gap-1">
                  <input
                    type="date"
                    value={draft.endDate}
                    onChange={(e) => set("endDate", e.target.value)}
                    aria-label="종료 날짜"
                    className="h-7 min-w-0 flex-1 rounded-lg border border-paper-300 bg-paper-50 px-1.5 text-[calc(12px*var(--fs))] tabular-nums outline-none focus:border-ink-500 focus:bg-white"
                  />
                  <WeekdayBadge value={draft.endDate} />
                </span>
                <button
                  type="button"
                  onClick={() => set("endDate", "")}
                  className="flex-none px-0.5 text-ink-400 hover:text-ink-800"
                  aria-label="종료일 지우기"
                >
                  ×
                </button>
                <input
                  type="time"
                  value={draft.endTime}
                  onChange={(e) => {
                    const v = e.target.value;
                    set("endTime", v);
                    set("allDay", !draft.startTime && !v);
                  }}
                  aria-label="종료 시간"
                  className="h-7 min-w-[6.8rem] flex-none rounded-lg border border-paper-300 bg-paper-50 px-1.5 text-[calc(12px*var(--fs))] tabular-nums outline-none focus:border-ink-500 focus:bg-white"
                />
              </div>
            </>
          ) : (
            <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto text-[calc(12.5px*var(--fs))]">
              <span className="flex min-w-0 flex-1 items-center gap-1">
                <input
                  type="date"
                  value={draft.date}
                  onChange={(e) => {
                    const value = e.target.value;
                    set("date", value);
                    if (draft.endDate && value && draft.endDate < value) set("endDate", value);
                  }}
                  aria-label="날짜"
                  className="h-7 min-w-0 flex-1 rounded-lg border border-paper-300 bg-paper-50 px-1.5 text-[calc(12px*var(--fs))] tabular-nums outline-none focus:border-ink-500 focus:bg-white"
                />
                <WeekdayBadge value={draft.date} />
              </span>
              <button
                type="button"
                onClick={() => set("date", "")}
                className="flex-none px-0.5 text-ink-400 hover:text-ink-800"
                aria-label="날짜 지우기"
              >
                ×
              </button>
            </div>
          )}
        </div>

        {/* A124: 알림 설정 패널은 일시 바로 아래에 두고, 여는 `+ 알림` 토글은 하단 점선 칩 줄로 내렸습니다. */}
        {showAlarm ? (
          <div className="rounded-xl border border-paper-300 bg-paper-50 p-2.5">
            <ReminderField
              resource="calendar"
              targetId={event.id}
              targetTitle={draft.title || event.title}
              baseDate={draft.date || event.date}
              baseTime={isAllDay ? null : draft.startTime || event.startTime}
            />
          </div>
        ) : null}

        {/* A124: 메모 — 읽기 모드에서는 서식·링크(새 탭) 그대로, 글자·빈 공간을 누르면 툴바(🔗 링크)와 함께 편집 */}
        <InlineMemo
          label="메모"
          value={draft.memo}
          onChange={(value) => set("memo", value)}
          active={memoEditing}
          onActivate={() => setMemoEditing(true)}
          onDone={() => setMemoEditing(false)}
          placeholder="메모"
          showLabel={false}
          rows={3}
          accent="event"
          hint="자동 저장"
        />

        {/* 동적 섹션: 내용 (Notion 본문) */}
        {showBody ? (
          <div className="rounded-xl border border-paper-300 bg-paper-50 p-2.5">
            {bodyDoc === null ? (
              <p className="text-[calc(12.5px*var(--fs))] text-ink-400">불러오는 중…</p>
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
                  placeholder="내용을 적어 보세요"
                  onBlurOutside={() => setBodyEditing(false)}
                  onSaveRequest={() => void saveNow()}
                />
              </div>
            ) : !isEmptyDoc(bodyDoc) ? (
              /* A124: `<button>` 안 `<DocView>`(링크) 중첩을 없앴습니다 — 링크는 새 탭, 나머지는 편집 진입 */
              <div
                role="button"
                tabIndex={0}
                data-doc-view-trigger="true"
                onClick={(e) => {
                  if ((e.target as HTMLElement | null)?.closest("a")) return;
                  setBodyEditing(true);
                }}
                onKeyDown={(e) => {
                  if (e.key !== "Enter" && e.key !== " ") return;
                  if ((e.target as HTMLElement | null)?.closest("a")) return;
                  e.preventDefault();
                  setBodyEditing(true);
                }}
                className="w-full cursor-text text-left text-[calc(13.5px*var(--fs))] leading-relaxed text-ink-700"
              >
                <DocView
                  doc={bodyDoc}
                  onToggleTodo={(blockId, nextChecked) =>
                    setBodyDoc((prev) =>
                      prev
                        ? { ...prev, blocks: prev.blocks.map((item) => (item.id === blockId ? { ...item, checked: nextChecked } : item)) }
                        : prev,
                    )
                  }
                />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  if (!bodyDoc) setBodyDoc(emptyDoc());
                  setBodyEditing(true);
                }}
                className="w-full text-left text-[calc(12.5px*var(--fs))] text-ink-400 hover:text-ink-700"
              >
                눌러서 내용 적기
              </button>
            )}
          </div>
        ) : null}

        {/* 동적 섹션: 색상 */}
        {showColor ? (
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-paper-300 bg-paper-50 p-2.5">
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
                    "h-[20px] w-[20px] rounded-full border border-black/10 transition",
                    choice.swatch,
                    active ? "ring-2 ring-ink-900 ring-offset-1" : "hover:scale-110",
                  )}
                />
              );
            })}
          </div>
        ) : null}

        {/* 동적 섹션: 종류(유형) — 일정·주간 목표·주간 메모·월간 메모 전환 */}
        {showKind ? (
          <div data-event-kind-panel="true" className="space-y-1 rounded-xl border border-paper-300 bg-paper-50 p-2.5 text-[calc(12px*var(--fs))]">
            <p className="font-semibold text-ink-700">
              종류 <span className="font-normal text-ink-400">— 일정 · 주간 목표 · 주간 메모 · 월간 메모 중 무엇으로 저장할지 고릅니다</span>
            </p>
            <div className="flex flex-wrap items-center gap-1.5">
              {KINDS.map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => set("kind", k)}
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 font-medium transition",
                    draft.kind === k ? "border-ink-900 bg-ink-900 text-white" : "border-paper-300 bg-white text-ink-600",
                  )}
                >
                  {k}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {/* 점선 동적 버튼 — `+ 알림` 토글도 이 줄에 나란히 */}
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            data-event-alarm-toggle="true"
            onClick={() => setShowAlarm((v) => !v)}
            className={cn(
              "whitespace-nowrap rounded-full border border-dashed border-paper-400 px-2.5 py-1 text-[calc(12px*var(--fs))] font-medium text-ink-600 hover:border-ink-700",
              showAlarm && "border-solid border-ink-900 bg-paper-200 text-ink-900",
            )}
          >
            + 알림
          </button>
          <button
            type="button"
            onClick={() => {
              setShowBody((v) => !v);
              if (!showBody && bodyDoc && isEmptyDoc(bodyDoc)) setBodyEditing(true);
            }}
            className={cn(
              "whitespace-nowrap rounded-full border border-dashed border-paper-400 px-2.5 py-1 text-[calc(12px*var(--fs))] font-medium text-ink-600 hover:border-ink-700",
              showBody && "border-solid border-ink-900 bg-paper-200 text-ink-900",
            )}
          >
            + 내용(본문)
          </button>
          <button
            type="button"
            onClick={() => setShowColor((v) => !v)}
            className={cn(
              "whitespace-nowrap rounded-full border border-dashed border-paper-400 px-2.5 py-1 text-[calc(12px*var(--fs))] font-medium text-ink-600 hover:border-ink-700",
              showColor && "border-solid border-ink-900 bg-paper-200 text-ink-900",
            )}
          >
            + 색상
          </button>
          <button
            type="button"
            onClick={() => setShowKind((v) => !v)}
            className={cn(
              "whitespace-nowrap rounded-full border border-dashed border-paper-400 px-2.5 py-1 text-[calc(12px*var(--fs))] font-medium text-ink-600 hover:border-ink-700",
              showKind && "border-solid border-ink-900 bg-paper-200 text-ink-900",
            )}
          >
            + 종류
          </button>
        </div>

        {/* 하단 푸터 — A124: 390px 모바일에서도 한 줄에 들어가게 문구·간격을 줄였습니다. */}
        <div data-detail-footer="true" className="flex flex-nowrap items-center justify-between gap-1.5 border-t border-paper-200 pt-3">
          <div className="flex min-w-0 items-center gap-0.5">
            {notionUrl ? (
              <a
                href={notionUrl}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="노션에서 열기"
                className="inline-flex flex-none items-center gap-0.5 whitespace-nowrap rounded-lg px-1.5 py-1 text-[calc(12px*var(--fs))] font-medium text-ink-500 hover:bg-paper-100 hover:text-ink-900"
              >
                ↗ 노션
              </a>
            ) : null}
            {!event.trash ? (
              <>
                <button
                  type="button"
                  data-event-detail-copy="quick"
                  disabled={copying}
                  onClick={() => void handleQuickCopy()}
                  aria-label="그대로 복사"
                  className="inline-flex flex-none items-center gap-0.5 whitespace-nowrap rounded-lg px-1.5 py-1 text-[calc(12px*var(--fs))] font-medium text-ink-500 hover:bg-paper-100 hover:text-ink-900 disabled:opacity-40"
                >
                  <CopyIcon size={11} /> 복사
                </button>
                <button
                  type="button"
                  data-event-detail-copy="edit"
                  disabled={copying}
                  onClick={() => void handleEditCopy()}
                  aria-label="수정해서 복사"
                  className="inline-flex flex-none items-center gap-0.5 whitespace-nowrap rounded-lg px-1.5 py-1 text-[calc(12px*var(--fs))] font-medium text-ink-500 hover:bg-paper-100 hover:text-ink-900 disabled:opacity-40"
                >
                  <PencilIcon size={11} /> 수정 복사
                </button>
              </>
            ) : null}
          </div>
          <div className="flex flex-none items-center gap-1">
            <button
              type="button"
              data-detail-save="true"
              disabled={!dirty || phase === "saving"}
              aria-label={dirty ? "저장" : "저장됨"}
              onClick={() => void saveNow()}
              className={cn(
                "whitespace-nowrap rounded-lg px-2 py-1 text-[calc(12px*var(--fs))] font-semibold transition",
                dirty
                  ? "bg-ink-900 text-white hover:bg-ink-700"
                  : "bg-paper-200/70 text-ink-400",
              )}
            >
              {phase === "saving" ? "저장 중…" : dirty ? "저장" : "저장됨"}
            </button>
            {event.trash ? (
              <button
                type="button"
                onClick={() => void update("calendar", event.id, { trash: false })}
                className="whitespace-nowrap rounded-lg border border-paper-300 bg-white px-2 py-1 text-[calc(12px*var(--fs))] font-semibold text-ink-700 hover:bg-paper-100"
              >
                복원
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  void remove("calendar", event.id);
                  onCloseDetail();
                }}
                className="whitespace-nowrap rounded-lg px-1.5 py-1 text-[calc(12px*var(--fs))] font-semibold text-rose-600 hover:bg-rose-50"
              >
                삭제
              </button>
            )}
          </div>
        </div>

        {/* A119: 작성·수정 일시(시:분) — 아주 작고 차분하게 */}
        {formatStampLine(event.createdAt, event.updatedAt) ? (
          <p data-event-stamp="true" className="text-right text-[calc(11.5px*var(--fs))] tabular-nums text-ink-400">
            {formatStampLine(event.createdAt, event.updatedAt)}
          </p>
        ) : null}
      </div>
    </Modal>
  );
}
