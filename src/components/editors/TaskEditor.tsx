"use client";

import { useEffect, useRef, useState } from "react";
import { useData } from "@/state/store";
import { useSettings } from "@/state/settings";
import { useReminders } from "@/state/reminders";
import { useCategoryOptions } from "@/state/categories";
import { Segmented, TextInput } from "@/components/common/primitives";
import { FloatingPanel } from "@/components/common/FloatingPanel";
import { EditorFooter, ErrorNote, ProjectPicker } from "@/components/editors/shared";
import { ProjectIconPicker } from "@/components/common/ProjectIcon";
import { DraftReminderField, ReminderField, type DraftReminder } from "@/components/common/ReminderField";
import { MemoEditor } from "@/components/editors/MemoField";
import { DocView, RichDocEditor } from "@/components/editors/RichDocEditor";
import { DateInputWithDay, DetailShell, FieldRow, InlineChoice, MoreOptions, QuickDateBar, ToggleRow } from "@/components/common/detail";
import { docFromMarkdown, docToMarkdown, emptyDoc, isEmptyDoc, type Doc } from "@/lib/doc";
import { plainOfSpans, spansFromMarkdown } from "@/lib/richtext";
import { doneDateFor, formatTimeKo, todayISO } from "@/lib/date";
import { cn } from "@/lib/utils";
import { taskDdayTarget, withDdayFlag } from "@/lib/dday";
import { EyeIcon, StarIcon } from "@/components/icons";
import {
  TASK_STATUSES,
  taskStatusLabel,
  type ItemIcon,
  type ProjectTask,
  type TaskCategory,
  type TaskDraft,
  type TaskKind,
  type TaskStatus,
} from "@/lib/types";

// A30: 초안 타입은 ui 상태와 함께 쓰도록 lib에 있고, 기존 import 경로도 그대로 둡니다.
export type { TaskDraft };

interface FormState {
  title: string;
  kind: TaskKind;
  category: TaskCategory;
  status: TaskStatus;
  date: string;
  /** 시간 지정 — off keeps the new task all-day (the default). */
  timed: boolean;
  startTime: string;
  endTime: string;
  due: string;
  urgent: boolean;
  important: boolean;
  hidden: boolean;
  history: boolean;
  memo: string;
  waitFor: string;
  waitNote: string;
  cancelReason: string;
  projectIds: string[];
  icon: ItemIcon | null;
}

function formFromTask(task: ProjectTask): FormState {
  return {
    title: task.title,
    kind: task.kind,
    category: task.category,
    status: task.status,
    date: task.date ?? "",
    timed: !!task.startTime,
    startTime: task.startTime ?? "09:00",
    endTime: task.endTime ?? "",
    due: task.due ?? "",
    urgent: task.urgent,
    important: task.important,
    hidden: task.hidden,
    history: task.history,
    memo: task.memo,
    waitFor: task.waitFor,
    waitNote: task.waitNote,
    cancelReason: task.cancelReason,
    projectIds: task.projectIds,
    icon: task.icon ?? null,
  };
}

function formFromDraft(draft?: TaskDraft): FormState {
  return {
    title: draft?.title ?? "",
    kind: draft?.kind ?? "할 일",
    category: draft?.category ?? "개인",
    status: draft?.status ?? "미완료",
    date: draft?.date ?? "",
    timed: Boolean(draft?.date && draft?.startTime),
    startTime: draft?.startTime ?? "09:00",
    endTime: draft?.endTime ?? "",
    due: draft?.due ?? "",
    urgent: draft?.urgent ?? false,
    important: draft?.important ?? false,
    hidden: draft?.hidden ?? false,
    history: false,
    memo: draft?.memo ?? "",
    waitFor: "",
    waitNote: "",
    cancelReason: "",
    projectIds: draft?.projectIds ? [...draft.projectIds] : draft?.projectId ? [draft.projectId] : [],
    icon: null,
  };
}

export function TaskEditor({
  open,
  taskId,
  draft,
  sideBySide = false,
  onClose,
}: {
  open: boolean;
  taskId?: string | null;
  draft?: TaskDraft;
  /** 프로젝트 서랍 왼쪽에 나란히 띄워 목록을 보면서 새 할 일을 추가할 때 사용 */
  sideBySide?: boolean;
  onClose: () => void;
}) {
  if (!open) return null;
  return (
    <TaskEditorInner
      taskId={taskId ?? null}
      draft={draft}
      sideBySide={sideBySide}
      onClose={onClose}
    />
  );
}

function TaskEditorInner({
  taskId,
  draft,
  sideBySide,
  onClose,
}: {
  taskId: string | null;
  draft?: TaskDraft;
  sideBySide: boolean;
  onClose: () => void;
}) {
  const { data, create, update, remove, fetchBody, saveBody } = useData();
  const { addCategory } = useSettings();
  const { addReminder } = useReminders();
  const existing = taskId ? data.projects.find((item) => item.id === taskId) ?? null : null;
  const [form, setForm] = useState<FormState>(existing ? formFromTask(existing) : formFromDraft(draft));
  const [draftReminders, setDraftReminders] = useState<DraftReminder[]>([]);
  const [bodyDoc, setBodyDoc] = useState<Doc>(() => (draft?.bodyMarkdown ? docFromMarkdown(draft.bodyMarkdown) : emptyDoc()));
  const [bodySaved, setBodySaved] = useState<string>(() => (draft?.bodyMarkdown ? docToMarkdown(docFromMarkdown(draft.bodyMarkdown)) : ""));
  const [bodyEditing, setBodyEditing] = useState(false);
  const [quickDateFor, setQuickDateFor] = useState<"date" | "due" | null>(null);

  /** A104(B2): 본문은 이 할 일 id 가 바뀔 때만, 그리고 본문을 편집하는 중에는 불러오지 않습니다 —
   * 2분 백그라운드 동기화로 `existing` 객체가 새로 만들어져 저장 안 한 편집을 덮어쓰던 문제. */
  const existingId = existing?.id ?? null;
  const bodyEditingRef = useRef(false);
  bodyEditingRef.current = bodyEditing;
  const bodyLoadedIdRef = useRef<string | null>(null);
  useEffect(() => {
    if (!existingId) return;
    if (bodyLoadedIdRef.current === existingId) return;
    let alive = true;
    void fetchBody("projects", existingId).then((payload) => {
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
  /** A16: 자동 저장은 무엇이 바뀌었는지 비교할 수 있게 처음 상태를 기억합니다. */
  const initialForm = useRef<FormState | null>(null);
  if (initialForm.current === null) initialForm.current = existing ? formFromTask(existing) : formFromDraft(draft);
  const closing = useRef(false);
  const [error, setError] = useState<string | null>(null);
  /**
   * A30: 창을 열어 둔 채 다른 곳에서 + new / + 할 일을 다시 눌러도 적던 내용은 지우지 않고,
   * 새로 고른 종류·분류·날짜·프로젝트만 반영합니다.
   */
  const draftRef = useRef<TaskDraft | undefined>(draft);
  useEffect(() => {
    if (draft === draftRef.current) return;
    draftRef.current = draft;
    if (!draft) return;
    if (draft.isCopy) {
      const next = formFromDraft(draft);
      setForm(next);
      initialForm.current = next;
      return;
    }
    setForm((current) => ({
      ...current,
      kind: draft.kind ?? current.kind,
      category: draft.category ?? current.category,
      date: draft.date !== undefined ? (draft.date ?? "") : current.date,
      urgent: draft.urgent ?? current.urgent,
      important: draft.important ?? current.important,
      projectIds: draft.projectIds ? [...draft.projectIds] : draft.projectId ? [draft.projectId] : current.projectIds,
    }));
  }, [draft]);
  // A6: History projects are not offered for a new task.
  const projects = data.projects.filter((item) => item.kind === "프로젝트" && !item.trash && !item.history && item.id !== existing?.id);
  // A7/A16: 업무·개인·공부 plus every category the user made or a record already has.
  const categories = useCategoryOptions();
  // A11: 분류와 프로젝트는 여기서 바로 새로 만들 수 있습니다.
  const [newCategory, setNewCategory] = useState<string | null>(null);
  /** A105: 프로젝트를 고르면 그 프로젝트의 분류를 따라가되, 사용자가 분류를 직접 고른 뒤에는 건드리지 않습니다. */
  const categoryTouched = useRef(false);
  const createProject = async (title: string): Promise<string | null> => {
    const created = await create("projects", { title, kind: "프로젝트", category: form.category, status: "미완료", date: todayISO() });
    return created?.id ?? null;
  };

  const patch = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  /** A10: a project has no 대기/긴급/중요 of its own — those belong to its tasks. */
  const isProject = form.kind === "프로젝트";
  const statuses = TASK_STATUSES.filter((status) => status !== "대기 중" || !isProject || form.status === "대기 중");
  const weeklyMust = form.urgent && form.important;
  const statusChip = (status: TaskStatus) => {
    if (status === "진행 중") return "border-sky-300 bg-sky-50 text-sky-700";
    if (status === "대기 중") return "border-amber-300 bg-amber-100 text-amber-800";
    if (status === "취소") return "border-rose-200 bg-rose-50 text-rose-600";
    if (status === "완료") return "border-sage-400 bg-sage-400 text-white";
    return "border-ink-900 bg-ink-900 text-paper-50";
  };

  const addNewCategory = () => {
    const name = (newCategory ?? "").trim();
    setNewCategory(null);
    if (!name) return;
    addCategory(name);
    patch("category", name as TaskCategory);
  };

  const save = async (): Promise<boolean> => {
    if (!form.title.trim()) {
      setError("제목을 입력해 주세요.");
      return false;
    }
    const completed = form.status === "완료";
    /** A52: 프로젝트는 `완료`와 `기록(히스토리)`이 함께 움직입니다. */
    const projectKind = form.kind === "프로젝트";
    const payload: Record<string, unknown> = {
      title: form.title.trim(),
      kind: form.kind,
      category: form.category,
      status: projectKind && form.history ? "완료" : form.status,
      date: form.date || null,
      // 시간 지정: a start/end on the day, or the day alone when it is off.
      startTime: form.timed && form.date ? form.startTime || "09:00" : null,
      endTime: form.timed && form.date && form.endTime && form.endTime > (form.startTime || "09:00") ? form.endTime : null,
      /* A105: 마감일은 진행일과 별개로 적은 그대로 저장합니다(예전에는 진행일보다 빠르면 조용히 지워졌습니다).
         진행일은 비워 둘 수 있고, 마감일만 있는 할 일도 그대로 저장됩니다. */
      due: form.due || null,
      doneAt: completed ? existing?.doneAt ?? doneDateFor({ date: form.date || null, due: form.due || null }) : null,
      urgent: form.urgent,
      important: form.important,
      hidden: form.hidden,
      history: projectKind && completed ? true : form.history,
      ...(() => {
        const spans = spansFromMarkdown(form.memo);
        return { memo: plainOfSpans(spans), memoRich: spans };
      })(),
      waitFor: form.status === "대기 중" ? form.waitFor : "",
      waitNote: form.status === "대기 중" ? form.waitNote : "",
      cancelReason: form.status === "취소" ? form.cancelReason : "",
      cancelAt: form.status === "취소" ? existing?.cancelAt ?? todayISO() : null,
      projectIds: form.kind === "프로젝트" ? [] : form.projectIds,
      icon: form.kind === "프로젝트" ? form.icon : null,
    };
    if (existing) {
      const ok = await update("projects", existing.id, payload);
      if (!ok) {
        setError("저장하지 못했습니다. 잠시 후 다시 시도해 주세요.");
        return false;
      }
      if (docToMarkdown(bodyDoc) !== bodySaved) {
        await saveBody("projects", existing.id, bodyDoc);
        setBodySaved(docToMarkdown(bodyDoc));
      }
    } else {
      const created = await create("projects", payload);
      if (!created) {
        setError("저장하지 못했습니다. 잠시 후 다시 시도해 주세요.");
        return false;
      }
      if (created.id && !isEmptyDoc(bodyDoc)) {
        void saveBody("projects", created.id, bodyDoc);
      }
      if (created.id && draftReminders.length > 0) {
        for (const rem of draftReminders) {
          addReminder({
            targetResource: "projects",
            targetId: created.id,
            targetTitle: form.title.trim(),
            remindAt: rem.remindAt,
            note: rem.note,
          });
        }
        setDraftReminders([]);
      }
    }
    return true;
  };

  /** A16: X · 바깥 클릭 · 뒤로 가기로 닫아도 고친 내용은 저장합니다. */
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
    /* A41: 프로젝트 자체에는 긴급·중요가 없습니다 — 배지도 개별 할 일에만 붙입니다. */
    !isProject && (form.urgent || form.important)
      ? [form.urgent ? "긴급" : "", form.important ? "중요" : ""].filter(Boolean).join("·")
      : null,
    form.hidden ? "숨김" : null,
    form.history ? "기록" : null,
    isProject ? "프로젝트" : null,
  ].filter((badge): badge is string => !!badge);

  const saveAndContinue = async () => {
    const ok = await save();
    if (!ok) return;
    setError(null);
    const nextForm: FormState = {
      ...formFromDraft({ kind: form.kind }),
      category: form.category,
      date: form.date,
      projectIds: form.projectIds,
    };
    setForm(nextForm);
    initialForm.current = nextForm;
    setBodyDoc(emptyDoc());
    setBodySaved("");
    setBodyEditing(false);
  };

  const editorFooter = (
    <div className="flex w-full items-center gap-2">
      {!existing && sideBySide ? (
        <button
          type="button"
          data-task-save-continue="true"
          onClick={() => void saveAndContinue()}
          className="btn-outline btn-xs flex-none"
        >
          저장 후 계속 추가
        </button>
      ) : null}
      <div className="min-w-0 flex-1">
        <EditorFooter
          onClose={closeWithSave}
          onSave={() => save().then((ok) => { if (ok) onClose(); return ok; })}
          onDelete={existing ? () => void remove("projects", existing.id).then(onClose) : undefined}
          onRestore={existing ? () => void update("projects", existing.id, { trash: false }).then(onClose) : undefined}
          trashed={existing?.trash}
          saveLabel={existing ? "저장" : "추가"}
        />
      </div>
    </div>
  );

  const editorBody = (
      <div>
        <TextInput
          autoFocus
          value={form.title}
          onChange={(event) => patch("title", event.target.value)}
          placeholder={form.kind === "프로젝트" ? "프로젝트 이름" : "무엇을 해야 하나요?"}
          className="border-0 border-b border-paper-300 bg-transparent px-0 text-[calc(18px*var(--fs))] font-medium focus:ring-0"
        />

        {/* 상태 | 긴급·중요 | NOW·이번 주 꼭 — TaskDetail과 동일한 상단 빠른 줄 */}
        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
          {statuses.map((status) => (
            <button
              key={status}
              type="button"
              aria-pressed={form.status === status}
              onClick={() => {
                patch("status", status);
                /* A52: 프로젝트를 완료로 바꾸면 기록으로도 함께 넘어갑니다. */
                if (isProject) patch("history", status === "완료");
              }}
              className={cn(
                "flex-none whitespace-nowrap rounded-full border px-2.5 py-[3px] text-[calc(13.5px*var(--fs))] font-medium leading-5 transition",
                form.status === status
                  ? statusChip(status)
                  : "border-paper-300 bg-white text-ink-400 hover:border-ink-400 hover:text-ink-700",
              )}
            >
              {taskStatusLabel(status)}
            </button>
          ))}
          {!isProject ? (
            <>
              <span aria-hidden="true" className="mx-0.5 text-paper-300">|</span>
              <button
                type="button"
                aria-pressed={form.urgent}
                aria-label={`긴급 ${form.urgent ? "끄기" : "켜기"}`}
                onClick={() => patch("urgent", !form.urgent)}
                className={cn(
                  "flex-none whitespace-nowrap rounded-full border px-2.5 py-[3px] text-[calc(13.5px*var(--fs))] leading-5 transition",
                  form.urgent ? "border-ink-900 bg-ink-900 text-paper-50" : "border-paper-300 bg-white text-ink-400 hover:border-ink-400 hover:text-ink-700",
                )}
              >
                긴급
              </button>
              <button
                type="button"
                aria-pressed={form.important}
                aria-label={`중요 ${form.important ? "끄기" : "켜기"}`}
                onClick={() => patch("important", !form.important)}
                className={cn(
                  "flex-none whitespace-nowrap rounded-full border px-2.5 py-[3px] text-[calc(13.5px*var(--fs))] leading-5 transition",
                  form.important ? "border-ink-900 bg-ink-900 text-paper-50" : "border-paper-300 bg-white text-ink-400 hover:border-ink-400 hover:text-ink-700",
                )}
              >
                중요
              </button>
            </>
          ) : null}
          <span aria-hidden="true" className="mx-0.5 text-paper-300">|</span>
          <button
            type="button"
            data-editor-now="true"
            aria-pressed={form.hidden}
            aria-label={form.hidden ? "숨김 해제" : "숨김"}
            title={form.hidden ? "숨김 켜짐 — 누르면 다시 보입니다" : "숨김 — 누르면 프라이버시 모드에서 이 항목을 가립니다"}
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
          {!isProject ? (
            <button
              type="button"
              aria-pressed={weeklyMust}
              aria-label={`이번 주 꼭 ${weeklyMust ? "끄기" : "켜기"}`}
              title="이번 주 꼭 — 긴급과 중요를 함께 켭니다"
              onClick={() => {
                patch("urgent", !weeklyMust);
                patch("important", !weeklyMust);
              }}
              className={cn(
                "inline-flex h-[26px] flex-none whitespace-nowrap items-center gap-1 rounded-full border px-2 text-[calc(13px*var(--fs))] transition",
                weeklyMust ? "border-amber-300 bg-amber-50 text-amber-700" : "border-paper-300 bg-white text-ink-400 hover:border-ink-400 hover:text-ink-700",
              )}
            >
              <StarIcon size={12} filled={weeklyMust} className={weeklyMust ? "text-amber-400" : undefined} />
              이번 주 꼭
            </button>
          ) : null}
        </div>

        {isProject ? (
          <div className="mt-2">
            <ProjectIconPicker
              value={form.icon}
              onChange={(next) => patch("icon", next)}
              seed={existing?.id ?? form.title ?? "project"}
              category={form.category}
            />
          </div>
        ) : null}

        <div className="mt-2.5 border-t border-paper-200 pt-1.5">

          {form.status === "대기 중" && !isProject ? (
            <FieldRow label="대기" align="start">
              <div className="space-y-1.5 pt-[3px]">
                <TextInput
                  value={form.waitFor}
                  onChange={(event) => patch("waitFor", event.target.value)}
                  placeholder="누구·무엇을 기다리는지"
                  aria-label="대기 대상"
                  className="h-9 py-1"
                />
                <TextInput
                  value={form.waitNote}
                  onChange={(event) => patch("waitNote", event.target.value)}
                  placeholder="다음에 할 일"
                  aria-label="대기 내용"
                  className="h-9 py-1"
                />
              </div>
            </FieldRow>
          ) : null}

          {form.status === "취소" ? (
            <FieldRow label="취소 사유">
              <TextInput
                value={form.cancelReason}
                onChange={(event) => patch("cancelReason", event.target.value)}
                placeholder="왜 취소되었나요? (선택)"
                aria-label="취소 사유"
                className="h-9 py-1"
              />
            </FieldRow>
          ) : null}

          {!isProject ? (
            <FieldRow label="프로젝트" align="start">
              <div className="pt-[2px]">
                <ProjectPicker
                  projects={projects}
                  value={form.projectIds}
                  onChange={(ids) => {
                    patch("projectIds", ids);
                    if (!categoryTouched.current && ids.length > 0) {
                      const picked = projects.find((project) => project.id === ids[0]);
                      if (picked && picked.category !== form.category) patch("category", picked.category as TaskCategory);
                    }
                  }}
                  onCreate={createProject}
                />
              </div>
            </FieldRow>
          ) : null}

          <FieldRow label="일시" align="start">
            <div
              className="space-y-1.5"
              onBlur={(event) => {
                if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
                setQuickDateFor(null);
              }}
            >
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="flex-none whitespace-nowrap text-[calc(12.5px*var(--fs))] text-ink-400">진행일</span>
                <DateInputWithDay
                  ariaLabel="진행일"
                  value={form.date}
                  onFocus={() => setQuickDateFor("date")}
                  onChange={(value) => patch("date", value)}
                  onClear={() => patch("date", "")}
                />
                <span aria-hidden="true" className="text-paper-400">|</span>
                <span className="flex-none whitespace-nowrap text-[calc(12.5px*var(--fs))] text-ink-400">마감일</span>
                <DateInputWithDay
                  ariaLabel="마감일"
                  value={form.due}
                  onFocus={() => setQuickDateFor("due")}
                  onChange={(value) => patch("due", value)}
                  onClear={() => patch("due", "")}
                />
                <button
                  type="button"
                  aria-pressed={form.timed}
                  aria-label={form.timed ? "시간 지정 끄기" : "시간 지정 켜기"}
                  /* A105: 진행일을 비워 둔 채 시간 지정만 켤 수 있습니다 — 날짜를 오늘로 강제로 채우지 않습니다. */
                  onClick={() => patch("timed", !form.timed)}
                  className={cn(
                    "flex-none whitespace-nowrap rounded-full border px-2 py-[2px] text-[calc(12.5px*var(--fs))] leading-5 transition",
                    form.timed
                      ? "border-ink-900 bg-ink-900 text-paper-50"
                      : "border-paper-300 bg-white text-ink-400 hover:border-ink-400 hover:text-ink-700",
                  )}
                >
                  시간 지정
                </button>
              </div>
              {form.timed && !form.date ? (
                <p data-timed-without-date="true" className="text-[calc(12.5px*var(--fs))] leading-snug text-ink-400">
                  진행일을 비워 두면 시각은 저장되지 않습니다. 진행일을 정하면 함께 저장됩니다.
                </p>
              ) : null}
              {quickDateFor ? (
                <QuickDateBar
                  onPick={(iso) => {
                    patch(quickDateFor, iso);
                    setQuickDateFor(null);
                  }}
                />
              ) : null}
              {form.date && form.due && form.due < form.date ? (
                <p data-due-before-date="true" className="text-[calc(12.5px*var(--fs))] leading-snug text-rose-600">
                  마감일이 진행일보다 빠릅니다 — 적은 그대로 저장됩니다.
                </p>
              ) : null}
              {form.timed && form.endTime && form.endTime <= (form.startTime || "09:00") ? (
                <p data-end-before-start="true" className="text-[calc(12.5px*var(--fs))] leading-snug text-rose-600">
                  종료가 시작보다 빠릅니다. 할 일은 자정을 넘길 수 없어 종료 시간 없이 저장됩니다 — 자정을 넘는 일정은 캘린더에서 `여러 날`로 적어 주세요.
                </p>
              ) : null}
              {form.timed ? (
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
            </div>
          </FieldRow>

          <FieldRow label="분류">
            <div className="flex flex-wrap items-center gap-1">
              {categories.map((category) => (
                <button
                  key={category}
                  type="button"
                  aria-pressed={form.category === category}
                  onClick={() => {
                    categoryTouched.current = true;
                    patch("category", category as TaskCategory);
                  }}
                  className={cn(
                    "flex-none whitespace-nowrap rounded-full border px-2.5 py-[3px] text-[calc(13.5px*var(--fs))] leading-5 transition",
                    form.category === category
                      ? "border-ink-900 bg-ink-900 text-paper-50"
                      : "border-paper-300 bg-white text-ink-400 hover:border-ink-400 hover:text-ink-700",
                  )}
                >
                  {category}
                </button>
              ))}
              {newCategory === null ? (
                <button
                  type="button"
                  onClick={() => setNewCategory("")}
                  aria-label="분류 새로 추가"
                  className="inline-flex h-[26px] flex-none whitespace-nowrap items-center gap-0.5 rounded-full border border-dashed border-paper-300 px-2 text-[calc(13px*var(--fs))] text-ink-400 transition hover:border-ink-400 hover:text-ink-700"
                >
                  <span className="text-[calc(14px*var(--fs))] leading-none">+</span> 분류
                </button>
              ) : (
                <input
                  autoFocus
                  value={newCategory}
                  onChange={(event) => setNewCategory(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addNewCategory();
                    }
                    if (event.key === "Escape") setNewCategory(null);
                  }}
                  onBlur={addNewCategory}
                  placeholder="새 분류 이름"
                  aria-label="새 분류 이름"
                  className="input h-7 w-[7.5rem] py-0 text-[calc(13.5px*var(--fs))]"
                />
              )}
            </div>
          </FieldRow>

          <FieldRow label="알림" align="start">
            <div className="pt-[2px]">
              {existing ? (
                <ReminderField
                  resource="projects"
                  targetId={existing.id}
                  targetTitle={form.title.trim() || existing.title}
                  baseDate={form.date || form.due}
                  baseTime={form.timed && form.date ? form.startTime : null}
                />
              ) : (
                <DraftReminderField
                  value={draftReminders}
                  onChange={setDraftReminders}
                  baseDate={form.date || form.due}
                  baseTime={form.timed && form.date ? form.startTime : null}
                />
              )}
            </div>
          </FieldRow>
        </div>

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

        <MoreOptions badges={badges} className="mt-1">
          <FieldRow label="유형">
            <Segmented<TaskKind>
              value={form.kind}
              onChange={(value) => patch("kind", value)}
              size="sm"
              options={[
                { value: "할 일", label: "할 일" },
                { value: "프로젝트", label: "프로젝트" },
              ]}
            />
          </FieldRow>
          {isProject ? (
            <ToggleRow checked={form.hidden} onChange={(value) => patch("hidden", value)} label="프라이버시 모드 시 가림" description="상단 눈 아이콘을 감았을 때 이 프로젝트와 하위 항목을 가립니다" />
          ) : (
            <ToggleRow
              checked={Boolean(taskDdayTarget({ date: form.date, due: form.due, memo: form.memo }))}
              onChange={(value) => patch("memo", withDdayFlag(form.memo, value && Boolean(form.date || form.due)))}
              label="D-day로 표시"
              description={form.date || form.due ? "프로젝트 D-day 탭과 월간 마감·디데이에 표시합니다" : "예정일 또는 마감일을 먼저 입력해 주세요"}
            />
          )}
          <ToggleRow
            checked={form.history}
            onChange={(value) => {
              patch("history", value);
              /* A52: 기록으로 보내면 프로젝트는 완료로 함께 바뀝니다. */
              if (isProject && value) patch("status", "완료");
            }}
            label="기록"
            description="끝난 기록으로 옮겨 목록에서 감춥니다 — 프로젝트는 완료로 함께 바뀝니다"
          />
        </MoreOptions>

        <ErrorNote message={error} />
      </div>
  );

  const panelTitle = existing
    ? form.kind === "프로젝트"
      ? "프로젝트 수정"
      : "할 일 수정"
    : draft?.isCopy
      ? form.kind === "프로젝트"
        ? "프로젝트 복사"
        : "할 일 복사"
      : form.kind === "프로젝트"
        ? "새 프로젝트"
        : "새 할 일";

  if (sideBySide) {
    return (
      <DetailShell
        open
        sideBySide
        onBack={closeWithSave}
        onClose={closeWithSave}
        label={panelTitle}
        footer={editorFooter}
      >
        {editorBody}
      </DetailShell>
    );
  }

  return (
    <FloatingPanel
      open
      onClose={closeWithSave}
      label={existing ? "수정" : form.kind}
      title={panelTitle}
      footer={editorFooter}
    >
      {editorBody}
    </FloatingPanel>
  );
}
