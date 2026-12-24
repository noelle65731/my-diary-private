"use client";

import { useEffect, useRef, useState } from "react";
import { useData } from "@/state/store";
import { useEventColors } from "@/state/event-colors";
import { EVENT_COLORS } from "@/components/common/event-colors";
import { ReminderField } from "@/components/common/ReminderField";
import {
  DetailSection,
  DetailShell,
  EmptyEditable,
  FieldRow,
  InlineChoice,
  InlineFlags,
  InlineStatus,
  InlineText,
  InlineTitle,
  MoreOptions,
  SaveState,
  ToggleRow,
  useCommitOnLeave,
  useDetailDraft,
  type SavePhase,
} from "@/components/common/detail";
import { InlineMemo } from "@/components/editors/MemoField";
import { DocView, RichDocEditor } from "@/components/editors/RichDocEditor";
import { ProjectPicker } from "@/components/editors/shared";
import { docFromMarkdown, docToMarkdown, emptyDoc, isEmptyDoc, type Doc } from "@/lib/doc";
import { editableMemo, plainOfSpans, spansFromMarkdown } from "@/lib/richtext";
import { addDaysISO, doneDateFor, formatShort, formatTimeKo, todayISO, weekdayKo } from "@/lib/date";
import {
  TASK_STATUSES,
  taskStatusLabel,
  type ExtraProperty,
  type ItemIcon,
  type ProjectTask,
  type TaskCategory,
  type TaskDraft,
  type TaskKind,
  type TaskStatus,
} from "@/lib/types";
import { DynamicProperties, type SchemaMap } from "@/components/detail/DynamicProperties";
import { ProjectIconPicker } from "@/components/common/ProjectIcon";
import { cn, notionPageUrl } from "@/lib/utils";
import { useSettings } from "@/state/settings";
import { useCategoryOptions } from "@/state/categories";
import { useUi } from "@/state/ui";
import { CopyIcon, EyeIcon, PencilIcon, StarIcon } from "@/components/icons";

interface TaskForm {
  title: string;
  kind: TaskKind;
  category: TaskCategory;
  status: TaskStatus;
  date: string;
  /** 시간 지정 — off keeps the task all-day (the day is saved without a clock). */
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
  checkedAt: string;
  cancelReason: string;
  projectIds: string[];
  icon: ItemIcon | null;
  /** B2: properties added to the Notion DB later. */
  extra: ExtraProperty[];
}

function formFromTask(task: ProjectTask): TaskForm {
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
    memo: editableMemo(task),
    waitFor: task.waitFor,
    waitNote: task.waitNote,
    checkedAt: task.checkedAt ?? "",
    cancelReason: task.cancelReason,
    projectIds: task.projectIds,
    icon: task.icon ?? null,
    extra: task.extra ?? [],
  };
}

function buildPatch(task: ProjectTask, draft: TaskForm, changed: string[]): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  const has = (key: string) => changed.includes(key);

  if (has("title")) patch.title = draft.title.trim();
  if (has("kind")) patch.kind = draft.kind;
  if (has("category")) patch.category = draft.category;
  /** A52: 프로젝트는 `완료`와 `기록(히스토리)`이 함께 움직입니다 — 한 번만 누르면 됩니다. */
  const projectKind = task.kind === "프로젝트";
  const nextStatus = has("status") ? draft.status : projectKind && has("history") && draft.history ? ("완료" as TaskStatus) : draft.status;
  const nextHistory =
    projectKind && has("status")
      ? draft.status === "완료"
        ? true
        : draft.status === "취소"
          ? draft.history
          : false
      : draft.history;
  if (has("status") || (projectKind && has("history"))) {
    patch.status = nextStatus;
    patch.doneAt = nextStatus === "완료" ? task.doneAt ?? doneDateFor(task) : null;
    patch.cancelAt = nextStatus === "취소" ? task.cancelAt ?? todayISO() : null;
    if (nextStatus !== "대기 중") {
      patch.waitFor = "";
      patch.waitNote = "";
    }
    if (nextStatus !== "취소") patch.cancelReason = "";
    if (projectKind) patch.history = nextHistory;
  }
  if (has("date") || has("timed") || has("startTime") || has("endTime")) {
    // 시간 지정: `date` stays the day, the clock goes to Notion as start/end of that day.
    // Turning 시간 지정 off writes the day alone again.
    const day = draft.date;
    const timed = draft.timed && !!day;
    const start = timed ? draft.startTime || "09:00" : null;
    const end = timed && draft.endTime && draft.endTime > (draft.startTime || "09:00") ? draft.endTime : null;
    patch.date = day || null;
    patch.startTime = start;
    patch.endTime = end;
  }
  /* A105: 마감일은 진행일과 별개로 적은 그대로 저장합니다 — 진행일을 비워 둔 할 일도 마감일만 남깁니다. */
  if (has("due") || (has("date") && draft.due)) {
    patch.due = draft.due || null;
  }
  if (has("urgent")) patch.urgent = draft.urgent;
  if (has("important")) patch.important = draft.important;
  if (has("hidden")) patch.hidden = draft.hidden;
  if (has("history") && !projectKind) patch.history = draft.history;
  if (has("waitFor")) patch.waitFor = draft.waitFor;
  if (has("waitNote")) patch.waitNote = draft.waitNote;
  if (has("cancelReason")) patch.cancelReason = draft.cancelReason;
  if (has("checkedAt")) patch.checkedAt = draft.checkedAt || null;
  if (has("extra")) {
    // B2: only writable properties are sent; formulas are read-only in Notion.
    patch.extraEntries = draft.extra
      .filter((prop) => !prop.readOnly && !prop.type.startsWith("formula"))
      .map((prop) => ({ name: prop.name, type: prop.type, value: prop.value }));
  }
  if (has("memo")) {
    const spans = spansFromMarkdown(draft.memo);
    patch.memoRich = spans;
    patch.memo = plainOfSpans(spans);
  }
  if (has("projectIds")) patch.projectIds = draft.projectIds;
  if (has("icon")) patch.icon = draft.icon;
  return patch;
}

function requiredField(draft: TaskForm): string | null {
  if (!draft.title.trim()) return "title";
  return null;
}

/** A10: waiting is amber, canceled is rose, done is sage — three distinct pills. */
function statusPill(status: TaskStatus): string {
  if (status === "진행 중") return "border-sky-300 bg-sky-50 text-sky-700 hover:bg-sky-100";
  if (status === "대기 중") return "border-amber-300 bg-amber-100 text-amber-800 hover:bg-amber-100";
  if (status === "취소") return "border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-50";
  if (status === "완료") return "border-sage-400 bg-sage-400 text-white hover:bg-sage-400";
  return "border-ink-900 bg-ink-900 text-white hover:bg-ink-800";
}

/**
 * A4: a task opens as a readable page. Every shown value edits in place, the status
 * opens its choices on one tap, and only real changes reach Notion.
 */
export function TaskDetail({
  open,
  taskId,
  sideBySide,
  onBack,
  onCloseDetail,
  onSelectTask,
  onCopyEdit,
  registerFlush,
}: {
  open: boolean;
  taskId: string | null;
  sideBySide?: boolean;
  onBack: () => void;
  onCloseDetail: () => void;
  /** 그대로 복사 후 새로 만들어진 할 일 상세로 즉시 이동할 때 사용 */
  onSelectTask?: (id: string) => void;
  /** 수정해서 복사 시 새 할 일 창을 열어 줄 때 사용 */
  onCopyEdit?: (draft: TaskDraft) => void;
  registerFlush?: (flush: (() => Promise<boolean>) | null) => void;
}) {
  const { data } = useData();
  const task = taskId ? data.projects.find((item) => item.id === taskId) ?? null : null;
  if (!open || !task) return null;
  return (
    <TaskDetailInner
      task={task}
      sideBySide={sideBySide}
      onBack={onBack}
      onCloseDetail={onCloseDetail}
      onSelectTask={onSelectTask}
      onCopyEdit={onCopyEdit}
      registerFlush={registerFlush}
    />
  );
}

function TaskDetailInner({
  task,
  sideBySide,
  onBack,
  onCloseDetail,
  onSelectTask,
  onCopyEdit,
  registerFlush,
}: {
  task: ProjectTask;
  sideBySide?: boolean;
  onBack: () => void;
  onCloseDetail: () => void;
  onSelectTask?: (id: string) => void;
  onCopyEdit?: (draft: TaskDraft) => void;
  registerFlush?: (flush: (() => Promise<boolean>) | null) => void;
}) {
  const { data, update, remove, fetchBody, saveBody, fetchSchema, demo, create } = useData();
  const { openTaskDraft, openItem, notify } = useUi();
  const { taskColorOf, setTaskColor } = useEventColors();
  const { addCategory } = useSettings();
  const [copying, setCopying] = useState(false);
  // A16: the same 분류 list as the top filters and the routine window.
  const categoryOptions = useCategoryOptions();
  const [schema, setSchema] = useState<SchemaMap>({});
  const { draft, set, markSaved, reset, changedKeys, isDirty } = useDetailDraft(formFromTask(task));
  const [field, setField] = useState<string | null>(null);
  const [phase, setPhase] = useState<SavePhase>("idle");

  const [bodyDoc, setBodyDoc] = useState<Doc | null>(null);
  const [bodySaved, setBodySaved] = useState("");
  const [preserved, setPreserved] = useState<string[]>([]);
  const [bodyEditing, setBodyEditing] = useState(false);

  /** Switching to another task in the right list swaps the content in place. */
  const loadedId = useRef(task.id);
  useEffect(() => {
    if (loadedId.current === task.id) return;
    loadedId.current = task.id;
    reset(formFromTask(task));
    setField(null);
    setBodyDoc(null);
    setBodyEditing(false);
  }, [task, reset]);

  useEffect(() => {
    let alive = true;
    void fetchSchema("projects").then((map) => {
      if (alive) setSchema(map);
    });
    return () => {
      alive = false;
    };
  }, [fetchSchema]);

  useEffect(() => {
    let alive = true;
    void fetchBody("projects", task.id).then((payload) => {
      if (!alive) return;
      const loaded = payload?.doc ?? docFromMarkdown(payload?.text ?? "");
      setBodyDoc(loaded);
      setBodySaved(docToMarkdown(loaded));
      setPreserved(payload?.preserved ?? []);
    });
    return () => {
      alive = false;
    };
  }, [task.id, fetchBody]);

  const bodyDirty = bodyDoc !== null && docToMarkdown(bodyDoc) !== bodySaved;
  const invalidField = requiredField(draft);

  const commit = async (): Promise<boolean> => {
    if (isDirty) {
      const patch = buildPatch(task, draft, changedKeys as string[]);
      const ok = await update("projects", task.id, patch);
      if (!ok) return false;
      markSaved();
    }
    if (bodyDirty && bodyDoc !== null) {
      const ok = await saveBody("projects", task.id, bodyDoc);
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

  useEffect(() => {
    registerFlush?.(run);
    return () => registerFlush?.(null);
  }, [registerFlush, run]);

  const leave = (action: () => void) => {
    void run().then((ok) => {
      if (ok) action();
    });
  };

  /** 그대로 복사 — 현재 내용 그대로 복제한 뒤 새로 생긴 할 일 상세로 즉시 이동합니다. */
  const handleQuickCopy = async () => {
    if (copying || isProject) return;
    setCopying(true);
    try {
      const ok = await run();
      if (!ok) return;
      const spans = spansFromMarkdown(draft.memo);
      const day = draft.date || null;
      const timed = draft.timed && !!day;
      const start = timed ? draft.startTime || "09:00" : null;
      const end = timed && draft.endTime && draft.endTime > (draft.startTime || "09:00") ? draft.endTime : null;
      const created = await create("projects", {
        title: draft.title.trim() || "제목 없음",
        kind: "할 일",
        category: draft.category,
        status: "미완료",
        date: day,
        startTime: start,
        endTime: end,
        due: draft.due || null,
        doneAt: null,
        urgent: draft.urgent,
        important: draft.important,
        hidden: draft.hidden,
        history: false,
        memo: plainOfSpans(spans),
        memoRich: spans,
        waitFor: "",
        waitNote: "",
        cancelReason: "",
        cancelAt: null,
        projectIds: [...draft.projectIds],
        icon: null,
      });
      if (!created) return;
      if (bodyDoc && !isEmptyDoc(bodyDoc)) {
        void saveBody("projects", created.id, bodyDoc);
      }
      notify(`‘${created.title}’을(를) 복사했습니다`, "success");
      if (onSelectTask) onSelectTask(created.id);
      else openItem("projects", created.id);
    } finally {
      setCopying(false);
    }
  };

  /** 수정해서 복사 — 원본 날짜와 내용을 채운 새 할 일 창을 열어 프로젝트·내용을 고쳐 추가합니다. */
  const handleEditCopy = async () => {
    if (copying || isProject) return;
    const ok = await run();
    if (!ok) return;
    const copyDraft: TaskDraft = {
      kind: "할 일",
      title: draft.title,
      category: draft.category,
      status: "미완료",
      date: draft.date,
      startTime: draft.timed && draft.date ? draft.startTime || "09:00" : null,
      endTime: draft.timed && draft.date && draft.endTime ? draft.endTime : null,
      due: draft.due,
      projectIds: [...draft.projectIds],
      urgent: draft.urgent,
      important: draft.important,
      hidden: draft.hidden,
      memo: draft.memo,
      bodyMarkdown: bodyDoc && !isEmptyDoc(bodyDoc) ? docToMarkdown(bodyDoc) : "",
      isCopy: true,
    };
    if (onCopyEdit) {
      onCopyEdit(copyDraft);
    } else {
      onCloseDetail();
      openTaskDraft(copyDraft);
    }
  };

  const project = task.projectIds.length > 0 ? data.projects.find((item) => item.id === task.projectIds[0]) ?? null : null;
  const categories = categoryOptions;
  /** 새 프로젝트를 만들고 이 할 일에 바로 연결합니다 (Notion DB에 생성). */
  const createProject = async (title: string): Promise<string | null> => {
    const created = await create("projects", {
      title,
      kind: "프로젝트",
      category: draft.category,
      status: "미완료",
      date: todayISO(),
    });
    if (!created) return null;
    return created.id;
  };
  /** A10: a project itself carries no 대기/긴급/중요 — only its tasks do. */
  const isProject = draft.kind === "프로젝트";
  const statusOptions = isProject ? TASK_STATUSES.filter((status) => status !== "대기 중") : TASK_STATUSES;
  /** A29: 할 일의 `이번 주 꼭` 은 긴급·중요를 함께 켠 표시입니다. */
  const weeklyMust = draft.urgent && draft.important;

  const badges = [
    /* A41: 프로젝트 자체에는 긴급·중요가 없습니다 — 배지도 개별 할 일에만 붙입니다. */
    !isProject && (draft.urgent || draft.important)
      ? [draft.urgent ? "긴급" : "", draft.important ? "중요" : ""].filter(Boolean).join("·")
      : null,
    draft.hidden ? "숨김" : null,
    draft.history ? "기록" : null,
    draft.extra.length > 0 ? `추가 속성 ${draft.extra.length}` : null,
    isProject ? "프로젝트" : null,
  ].filter((badge): badge is string => !!badge);

  return (
    <DetailShell
      open
      onBack={() => leave(onBack)}
      onClose={() => leave(onCloseDetail)}
      label={isProject ? "프로젝트" : "할 일"}
      ariaLabel={`${task.kind} · ${draft.category}`}
      subtitle={project ? project.title : undefined}
      notionUrl={notionPageUrl(task)}
      sideBySide={sideBySide}
      status={
        <SaveState
          dirty={isDirty || bodyDirty}
          saving={phase === "saving"}
          saved={phase === "saved"}
          error={invalidField === "title" && field !== "title" ? "제목을 입력해 주세요" : null}
        />
      }
      trashed={task.trash}
      extraActions={
        !isProject && !task.trash ? (
          <>
            <button
              type="button"
              data-task-detail-copy="quick"
              disabled={copying}
              onClick={() => void handleQuickCopy()}
              aria-label="그대로 복사"
              title="같은 내용으로 즉시 복사하고 새 할 일로 이동"
              className="inline-flex flex-none items-center gap-1 whitespace-nowrap rounded-full px-2 py-1 text-[calc(13px*var(--fs))] font-medium text-ink-500 transition hover:bg-paper-200 hover:text-ink-900 disabled:opacity-40 sm:text-[calc(13.5px*var(--fs))]"
            >
              <CopyIcon size={13} />
              <span className="sm:hidden">바로복사</span>
              <span className="hidden sm:inline">그대로 복사</span>
            </button>
            <button
              type="button"
              data-task-detail-copy="edit"
              disabled={copying}
              onClick={() => void handleEditCopy()}
              aria-label="수정해서 복사"
              title="내용·프로젝트를 수정해서 복사"
              className="inline-flex flex-none items-center gap-1 whitespace-nowrap rounded-full px-2 py-1 text-[calc(13px*var(--fs))] font-medium text-ink-500 transition hover:bg-paper-200 hover:text-ink-900 disabled:opacity-40 sm:text-[calc(13.5px*var(--fs))]"
            >
              <PencilIcon size={13} />
              <span className="sm:hidden">수정복사</span>
              <span className="hidden sm:inline">수정해서 복사</span>
            </button>
          </>
        ) : null
      }
      onRestore={() => void update("projects", task.id, { trash: false })}
      onTrash={() => {
        void remove("projects", task.id);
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
          placeholder={isProject ? "프로젝트 이름" : "제목 없음"}
        />
      </div>

      {isProject ? (
        <div className="mt-1">
          <ProjectIconPicker
            value={draft.icon}
            onChange={(next) => set("icon", next)}
            seed={task.id}
            category={draft.category}
          />
        </div>
      ) : null}

      {/* 상태 | 긴급·중요 | NOW·이번 주 꼭 */}
      <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
        <InlineStatus
          value={draft.status}
          options={statusOptions}
          toneOf={statusPill}
          labelOf={taskStatusLabel}
          onChange={(value) => {
            set("status", value);
            /* A52: 프로젝트를 완료로 바꾸면 기록으로도 함께 넘어갑니다. */
            if (isProject) set("history", value === "완료");
            setField(null);
          }}
        />
        {!isProject ? (
          <>
            <span aria-hidden="true" className="mx-0.5 text-paper-300">|</span>
            <InlineFlags
              flags={[
                { key: "urgent", label: "긴급", on: draft.urgent },
                { key: "important", label: "중요", on: draft.important },
              ]}
              onToggle={(key) => {
                if (key === "urgent") set("urgent", !draft.urgent);
                if (key === "important") set("important", !draft.important);
              }}
            />
          </>
        ) : null}
        <span aria-hidden="true" className="mx-0.5 text-paper-300">|</span>
        {/* 숨김 토글 — 눈 뜸(보임) / 눈 감김(일코 시 숨김) */}
        <button
          type="button"
          data-task-now="true"
          aria-pressed={draft.hidden}
          aria-label={draft.hidden ? "숨김 해제" : "숨김"}
          title={draft.hidden ? "숨김 켜짐 — 누르면 다시 보입니다" : "숨김 — 누르면 프라이버시 모드에서 이 항목을 가립니다"}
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
        {!isProject ? (
          <button
            type="button"
            aria-pressed={weeklyMust}
            aria-label={`이번 주 꼭 ${weeklyMust ? "끄기" : "켜기"}`}
            title="이번 주 꼭 — 긴급과 중요를 함께 켭니다. 주간 화면 위쪽에 고정됩니다."
            onClick={() => {
              set("urgent", !weeklyMust);
              set("important", !weeklyMust);
            }}
            className={cn(
              "inline-flex h-[26px] flex-none whitespace-nowrap items-center gap-1 rounded-full border px-2 text-[calc(13.5px*var(--fs))] transition",
              weeklyMust
                ? "border-amber-300 bg-amber-50 text-amber-700"
                : "border-paper-300 bg-white text-ink-400 hover:border-ink-400 hover:text-ink-700",
            )}
          >
            <StarIcon size={13} filled={weeklyMust} className={weeklyMust ? "text-amber-400" : undefined} />
            이번 주 꼭
          </button>
        ) : null}
      </div>

      {draft.status === "대기 중" && !isProject ? (
        <DetailSection
          title={
            <span className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400" />
              기다리는 중
            </span>
          }
        >
          <FieldRow label="대기 대상">
            <InlineText
              label="대기 대상"
              bare
              value={draft.waitFor}
              onChange={(value) => set("waitFor", value)}
              active={field === "waitFor"}
              onActivate={() => setField("waitFor")}
              onDone={() => setField(null)}
              placeholder="누구·무엇을 기다리는지"
            />
          </FieldRow>
          <FieldRow label="대기 내용">
            <InlineText
              label="대기 내용"
              bare
              value={draft.waitNote}
              onChange={(value) => set("waitNote", value)}
              active={field === "waitNote"}
              onActivate={() => setField("waitNote")}
              onDone={() => setField(null)}
              placeholder="다음에 할 일"
            />
          </FieldRow>
          <FieldRow label="확인일">
            <div className="flex flex-wrap items-center gap-1">
              <InlineText
                label="확인일"
                bare
                nowrap
                type="date"
                value={draft.checkedAt}
                onChange={(value) => set("checkedAt", value)}
                active={field === "checkedAt"}
                onActivate={() => setField("checkedAt")}
                onDone={() => setField(null)}
                display={draft.checkedAt ? `${formatShort(draft.checkedAt)}(${weekdayKo(draft.checkedAt)})` : undefined}
                placeholder="확인일 없음"
              />
              <button type="button" onClick={() => set("checkedAt", addDaysISO(todayISO(), 3))} className="btn-outline btn-xs whitespace-nowrap">
                3일 뒤
              </button>
              <button type="button" onClick={() => set("checkedAt", addDaysISO(todayISO(), 7))} className="btn-outline btn-xs whitespace-nowrap">
                1주 뒤
              </button>
              {draft.checkedAt ? (
                <button type="button" onClick={() => set("checkedAt", "")} className="btn-ghost btn-xs whitespace-nowrap">
                  지우기
                </button>
              ) : null}
            </div>
          </FieldRow>
        </DetailSection>
      ) : null}

      {draft.status === "취소" ? (
        <DetailSection title="취소 사유">
          <InlineText
            label="취소 사유"
            bare
            singleLine
            value={draft.cancelReason}
            onChange={(value) => set("cancelReason", value)}
            active={field === "cancelReason"}
            onActivate={() => setField("cancelReason")}
            onDone={() => setField(null)}
            placeholder="왜 취소되었나요? (선택)"
          />
          <div className="mt-1 flex flex-wrap gap-1">
            {["일정 변경", "필요 없어짐", "다른 일 우선", "외부 사정"].map((reason) => (
              <button
                key={reason}
                type="button"
                onClick={() => set("cancelReason", reason)}
                className={cn(
                  "rounded-full border px-2 py-[2px] text-[calc(13px*var(--fs))] transition",
                  draft.cancelReason === reason
                    ? "border-ink-900 bg-ink-900 text-paper-50"
                    : "border-paper-300 bg-white text-ink-400 hover:border-ink-400",
                )}
              >
                {reason}
              </button>
            ))}
          </div>
        </DetailSection>
      ) : null}

      <div className="mt-2.5 border-t border-paper-200 pt-1.5">
        {!isProject ? (
          <FieldRow label="프로젝트" align="start">
            <div className="pt-[2px]">
              <ProjectPicker
                projects={data.projects.filter((item) => item.kind === "프로젝트" && !item.trash && item.id !== task.id)}
                value={draft.projectIds}
                onChange={(ids) => set("projectIds", ids)}
                onCreate={createProject}
              />
            </div>
          </FieldRow>
        ) : null}

        <FieldRow label="일시" align="start">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="inline-flex flex-none items-center gap-1 whitespace-nowrap">
                <span className="whitespace-nowrap text-[calc(12.5px*var(--fs))] text-ink-400">진행일</span>
                <InlineText
                  label="진행일"
                  bare
                  nowrap
                  type="date"
                  value={draft.date}
                  onChange={(value) => set("date", value)}
                  active={field === "date"}
                  onActivate={() => setField("date")}
                  onDone={() => setField(null)}
                  display={draft.date ? `${formatShort(draft.date)}(${weekdayKo(draft.date)})` : undefined}
                  placeholder="없음"
                  onClear={() => set("date", "")}
                />
              </span>
              <span aria-hidden="true" className="text-paper-400">|</span>
              <span className="inline-flex flex-none items-center gap-1.5 whitespace-nowrap">
                <span className="whitespace-nowrap text-[calc(12.5px*var(--fs))] text-ink-400">마감일</span>
                <InlineText
                  label="마감일"
                  bare
                  nowrap
                  type="date"
                  value={draft.due}
                  onChange={(value) => set("due", value)}
                  active={field === "due"}
                  onActivate={() => setField("due")}
                  onDone={() => setField(null)}
                  display={draft.due ? `${formatShort(draft.due)}(${weekdayKo(draft.due)})` : undefined}
                  placeholder="없음"
                  onClear={() => set("due", "")}
                />
              </span>
              <span aria-hidden="true" className="text-paper-400">|</span>
              <button
                type="button"
                aria-pressed={draft.timed}
                aria-label={draft.timed ? "시간 지정 끄기" : "시간 지정 켜기"}
                /* A105: 진행일을 비워 둔 채로도 시간 지정을 켤 수 있습니다 — 날짜를 강제로 채우지 않습니다. */
                onClick={() => set("timed", !draft.timed)}
                className={cn(
                  "flex-none whitespace-nowrap rounded-full border px-2 py-[2px] text-[calc(12.5px*var(--fs))] leading-5 transition",
                  draft.timed
                    ? "border-ink-900 bg-ink-900 text-paper-50"
                    : "border-paper-300 bg-white text-ink-400 hover:border-ink-400 hover:text-ink-700",
                )}
              >
                시간 지정
              </button>
              {draft.timed ? (
                <span className="flex flex-nowrap items-center gap-0.5">
                  <InlineText
                    label="시작"
                    bare
                    type="time"
                    value={draft.startTime}
                    onChange={(value) => set("startTime", value)}
                    active={field === "startTime"}
                    onActivate={() => setField("startTime")}
                    onDone={() => setField(null)}
                    display={formatTimeKo(draft.startTime)}
                    nowrap
                  />
                  <span className="px-0.5 text-[calc(13.5px*var(--fs))] text-ink-300">–</span>
                  <InlineText
                    label="종료"
                    bare
                    type="time"
                    value={draft.endTime}
                    onChange={(value) => set("endTime", value)}
                    active={field === "endTime"}
                    onActivate={() => setField("endTime")}
                    onDone={() => setField(null)}
                    display={draft.endTime ? formatTimeKo(draft.endTime) : undefined}
                    placeholder="종료"
                    nowrap
                  />
                </span>
              ) : null}
            </div>
            {draft.timed && !draft.date ? (
              <p data-timed-without-date="true" className="text-[calc(12.5px*var(--fs))] leading-snug text-ink-400">
                진행일을 비워 두면 시각은 저장되지 않습니다. 진행일을 정하면 함께 저장됩니다.
              </p>
            ) : null}
            {draft.date && draft.due && draft.due < draft.date ? (
              <p data-due-before-date="true" className="text-[calc(12.5px*var(--fs))] leading-snug text-rose-600">
                마감일이 진행일보다 빠릅니다 — 적은 그대로 저장됩니다.
              </p>
            ) : null}
            {draft.timed && draft.endTime && draft.endTime <= (draft.startTime || "09:00") ? (
              <p data-end-before-start="true" className="text-[calc(12.5px*var(--fs))] leading-snug text-rose-600">
                종료가 시작보다 빠릅니다. 할 일은 자정을 넘길 수 없어 종료 시간 없이 저장됩니다.
              </p>
            ) : null}
          </div>
        </FieldRow>

        <FieldRow label="분류">
          <InlineChoice<string>
            label="분류"
            bare
            value={draft.category}
            options={categories}
            onChange={(value) => set("category", value as TaskCategory)}
            onCreate={(name) => addCategory(name)}
          />
        </FieldRow>

        {!isProject ? (
          <FieldRow label="색">
            <div className="flex flex-wrap items-center gap-1.5 py-0.5">
              {EVENT_COLORS.map((choice) => {
                const current = taskColorOf(task.id) ?? "default";
                const active = current === choice.key;
                return (
                  <button
                    key={choice.key}
                    type="button"
                    data-task-detail-color={choice.key}
                    onClick={() => setTaskColor(task.id, choice.key)}
                    aria-label={choice.key === "default" ? "기본색(프로젝트·분류 따름)" : choice.label}
                    aria-pressed={active}
                    title={choice.key === "default" ? "기본색(프로젝트·분류 따름)" : choice.label}
                    className={cn(
                      "h-5 w-5 rounded-full border border-black/10 transition",
                      choice.swatch,
                      active ? "ring-2 ring-ink-900 ring-offset-1" : "hover:scale-110",
                    )}
                  />
                );
              })}
              {taskColorOf(task.id) ? (
                <button
                  type="button"
                  onClick={() => setTaskColor(task.id, "default")}
                  className="ml-1 rounded-full bg-paper-200 px-2 py-0.5 text-[calc(12px*var(--fs))] text-ink-500 transition hover:bg-paper-300"
                >
                  기본색
                </button>
              ) : (
                <span className="text-[calc(12px*var(--fs))] text-ink-400">분류 기본색</span>
              )}
            </div>
          </FieldRow>
        ) : null}

        {!isProject ? (
          <FieldRow label="알림" align="start">
            <div className="pt-[2px]">
              <ReminderField
                resource="projects"
                targetId={task.id}
                targetTitle={draft.title || task.title}
                baseDate={draft.date || draft.due || task.date || task.due}
                baseTime={draft.timed && draft.date ? draft.startTime || task.startTime : null}
              />
            </div>
          </FieldRow>
        ) : null}
      </div>

      {/* 메모(위) · 내용(아래) — 왼쪽 라벨 + 오른쪽 입력칸(비어 있으면 1줄, 작성 시 내용만큼 확장) */}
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

      {/* A92/A95: 반복 할 일 묶음 일괄 관리 (순차 실행 + 빈 날짜 가드 + 속성 전체 동기화) */}
      {task.repeatGroupId ? (() => {
        const currentDate = (task.date || task.due || "").slice(0, 10);
        const hasValidDate = /^\d{4}-\d{2}-\d{2}$/.test(currentDate);
        const upcoming = data.projects.filter((item) => {
          if (item.trash || item.repeatGroupId !== task.repeatGroupId) return false;
          if (!hasValidDate) return item.id === task.id;
          const itemDate = (item.date || item.due || "").slice(0, 10);
          return Boolean(itemDate && itemDate >= currentDate);
        });
        if (upcoming.length <= 1) return null;
        const runSequential = async (
          fn: (item: ProjectTask) => Record<string, unknown> | null,
          doneMsg: (count: number) => string,
        ) => {
          let count = 0;
          for (const item of upcoming) {
            const patch = fn(item);
            if (!patch) continue;
            await update("projects", item.id, patch, { silent: true });
            count += 1;
            await new Promise((resolve) => setTimeout(resolve, 120));
          }
          notify(doneMsg(count), "success");
        };
        return (
          <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded-xl border border-paper-300 bg-paper-50/70 px-3 py-2 text-[calc(12.5px*var(--fs))]" data-repeat-bulk="true">
            <span className="font-medium text-ink-700">반복 할 일 · 이후 {upcoming.length}건</span>
            <button
              type="button"
              onClick={() => {
                void runSequential(
                  (item) =>
                    item.id === task.id
                      ? null
                      : {
                          title: draft.title.trim() || item.title,
                          memo: draft.memo,
                          category: draft.category,
                          startTime: draft.timed ? draft.startTime || null : null,
                          urgent: draft.urgent,
                          important: draft.important,
                        },
                  (c) => `이후 반복 할 일 ${c}건에 내용을 일괄 적용했습니다`,
                );
              }}
              className="btn-outline btn-xs bg-white"
            >
              이후 모두 내용·속성 적용
            </button>
            <button
              type="button"
              onClick={() => {
                void runSequential(
                  (item) => ({ status: "완료", doneAt: doneDateFor(item) }),
                  (c) => `이후 반복 할 일 ${c}건을 완료했습니다`,
                );
              }}
              className="btn-outline btn-xs bg-white"
            >
              이후 모두 완료
            </button>
            <button
              type="button"
              onClick={() => {
                void runSequential(
                  () => ({ trash: true }),
                  (c) => `이후 반복 할 일 ${c}건을 휴지통으로 옮겼습니다`,
                ).then(() => onCloseDetail?.());
              }}
              className="btn-ghost btn-xs text-rose-500 hover:bg-rose-50"
            >
              이후 모두 삭제
            </button>
          </div>
        );
      })() : null}

      {/* 자주 쓰지 않는 설정 — 기본은 접힘, 켜 둔 값은 배지로 보입니다. */}
      <MoreOptions badges={badges}>
        <FieldRow label="유형">
          <InlineChoice label="유형" bare value={draft.kind} options={["할 일", "프로젝트"]} onChange={(value) => set("kind", value)} />
        </FieldRow>
        <ToggleRow
          checked={draft.hidden}
          onChange={(value) => set("hidden", value)}
          label="프라이버시 모드 시 가림"
          description="상단 눈 아이콘을 감았을 때 이 항목을 가립니다"
        />
        <ToggleRow
          checked={draft.history}
          onChange={(value) => {
            set("history", value);
            /* A52: 기록으로 보내면 프로젝트는 완료로 함께 바뀝니다. */
            if (isProject && value) set("status", "완료");
          }}
          label="기록"
          description="끝난 기록으로 옮겨 목록에서 감춥니다 — 프로젝트는 완료로 함께 바뀝니다"
        />
        {draft.extra.length > 0 ? (
          <div className="pt-1.5">
            <p className="mb-1 text-[calc(13px*var(--fs))] text-ink-400">추가 속성 (Notion)</p>
            <DynamicProperties extra={draft.extra} schema={schema} onChange={(next) => set("extra", next)} />
          </div>
        ) : null}
      </MoreOptions>
    </DetailShell>
  );
}
