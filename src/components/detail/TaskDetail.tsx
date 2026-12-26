"use client";

import { useEffect, useRef, useState } from "react";
import { useData } from "@/state/store";
import { useEventColors } from "@/state/event-colors";
import { useProjectColors } from "@/state/project-colors";
import { EVENT_COLORS } from "@/components/common/event-colors";
import { ReminderField } from "@/components/common/ReminderField";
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
import { docFromMarkdown, docToMarkdown, emptyDoc, isEmptyDoc, type Doc } from "@/lib/doc";
import { editableMemo, plainOfSpans, spansFromMarkdown } from "@/lib/richtext";
import { hasDdayFlag, stripDdayFlag, withDdayFlag } from "@/lib/dday";
import { addDaysISO, doneDateFor, todayISO } from "@/lib/date";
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
import { CheckIcon, CopyIcon, PencilIcon, PlayTriIcon, StarIcon, XIcon } from "@/components/icons";
import { HiddenToggle } from "@/components/common/HiddenToggle";
import { formatStampLine } from "@/lib/date";
import { filterSelectableProjects } from "@/lib/project-select";

interface TaskForm {
  title: string;
  kind: TaskKind;
  category: TaskCategory;
  status: TaskStatus;
  date: string;
  startTime: string;
  endTime: string;
  due: string;
  /** A122: 마감 시간(HH:MM) */
  dueTime: string;
  doneAt: string;
  dday: boolean;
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
  extra: ExtraProperty[];
}

function formFromTask(task: ProjectTask): TaskForm {
  return {
    title: task.title,
    kind: task.kind,
    category: task.category,
    status: task.status,
    date: task.date ?? "",
    startTime: task.startTime ?? "",
    endTime: task.endTime ?? "",
    due: task.due ?? "",
    dueTime: task.dueTime ?? "",
    doneAt: task.doneAt ?? "",
    dday: hasDdayFlag(task.memo) || (!!task.due && !/dday\s*[:=]\s*0\b/i.test(task.memo ?? "")),
    urgent: task.urgent,
    important: task.important,
    hidden: task.hidden,
    history: task.history,
    memo: stripDdayFlag(editableMemo(task)),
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

  const projectKind = task.kind === "프로젝트";
  const nextStatus = has("status")
    ? draft.status
    : projectKind && has("history") && draft.history
      ? ("완료" as TaskStatus)
      : draft.status;
  const nextHistory =
    projectKind && has("status")
      ? draft.status === "완료"
        ? true
        : draft.status === "취소"
          ? draft.history
          : false
      : draft.history;

  if (has("status") || has("doneAt") || (projectKind && has("history"))) {
    patch.status = nextStatus;
    patch.doneAt =
      nextStatus === "완료"
        ? draft.doneAt || task.doneAt || doneDateFor(task)
        : null;
    patch.cancelAt = nextStatus === "취소" ? task.cancelAt ?? todayISO() : null;
    if (nextStatus !== "대기 중") {
      patch.waitFor = "";
      patch.waitNote = "";
    }
    if (nextStatus !== "취소") patch.cancelReason = "";
    if (projectKind) patch.history = nextHistory;
  }

  if (has("date") || has("startTime") || has("endTime")) {
    const day = draft.date;
    const timed = !!day && !!draft.startTime;
    const start = timed ? draft.startTime : null;
    const end = timed && draft.endTime && draft.endTime > draft.startTime ? draft.endTime : null;
    patch.date = day || null;
    patch.startTime = start;
    patch.endTime = end;
  }

  if (has("due") || (has("date") && draft.due)) {
    patch.due = draft.due || null;
  }
  /* A122: 마감 시간 — 날짜를 비우면 시간도 함께 비웁니다. */
  if (has("dueTime") || (has("due") && draft.due)) {
    patch.dueTime = draft.due ? draft.dueTime || null : null;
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
    patch.extraEntries = draft.extra
      .filter((prop) => !prop.readOnly && !prop.type.startsWith("formula"))
      .map((prop) => ({ name: prop.name, type: prop.type, value: prop.value }));
  }

  if (has("memo") || has("dday")) {
    const memoWithFlag = withDdayFlag(draft.memo, draft.dday);
    const spans = spansFromMarkdown(memoWithFlag);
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

/**
 * Unified Task / Project Edit modal — matches QuickCreateModal layout pixel-for-pixel,
 * themed with 할 일 = #00492C (deep forest green). Auto-saves on change & leave.
 * Fixes leaked `dday:0`/`dday:1` in memo via `stripDdayFlag` / `withDdayFlag`.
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
  onSelectTask?: (id: string) => void;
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
  const { data, update, remove, fetchBody, saveBody, fetchSchema, create } = useData();
  const { openQuickCreate, openItem, notify } = useUi();
  const { taskColorOf, setTaskColor } = useEventColors();
  const { pastelOf } = useProjectColors();
  const { addCategory } = useSettings();
  const categoryOptions = useCategoryOptions();
  const [schema, setSchema] = useState<SchemaMap>({});
  const { draft, set, markSaved, reset, changedKeys, isDirty } = useDetailDraft(formFromTask(task));

  const [copying, setCopying] = useState(false);
  const [phase, setPhase] = useState<SavePhase>("idle");
  const [bodyDoc, setBodyDoc] = useState<Doc | null>(null);
  const [bodySaved, setBodySaved] = useState("");
  const [bodyEditing, setBodyEditing] = useState(false);
  const [memoEditing, setMemoEditing] = useState(false);
  /** A124: 대기 대상·대기 내용·확인일이 이미 있을 때만 펼쳐 보이고, 비었으면 `+ 대기 메모`로 접습니다. */
  const [waitOpen, setWaitOpen] = useState(Boolean(task.waitFor || task.waitNote || task.checkedAt));

  const [showAlarm, setShowAlarm] = useState(false);
  const [showBody, setShowBody] = useState(false);
  const [showColor, setShowColor] = useState((taskColorOf(task.id) ?? "default") !== "default");
  const [showExtra, setShowExtra] = useState((task.extra ?? []).length > 0);
  /** A127: 종료 시간(선택) — 이미 값이 있으면 처음부터 펼쳐 보이고, 없으면 `+ 종료 시간`으로만 엽니다. */
  const [endOpen, setEndOpen] = useState(Boolean(task.endTime));

  const [creatingCat, setCreatingCat] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [creatingProj, setCreatingProj] = useState(false);
  const [newProjName, setNewProjName] = useState("");

  const loadedId = useRef(task.id);
  useEffect(() => {
    if (loadedId.current === task.id) return;
    loadedId.current = task.id;
    reset(formFromTask(task));
    setBodyDoc(null);
    setBodyEditing(false);
    setMemoEditing(false);
    setWaitOpen(Boolean(task.waitFor || task.waitNote || task.checkedAt));
    setShowColor((taskColorOf(task.id) ?? "default") !== "default");
    setShowExtra((task.extra ?? []).length > 0);
    setEndOpen(Boolean(task.endTime));
  }, [task, reset, taskColorOf]);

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
      if (!isEmptyDoc(loaded)) setShowBody(true);
    });
    return () => {
      alive = false;
    };
  }, [task.id, fetchBody]);

  const bodyDirty = bodyDoc !== null && docToMarkdown(bodyDoc) !== bodySaved;
  const invalidField = requiredField(draft);
  const isProject = draft.kind === "프로젝트";
  const statusOptions = isProject ? TASK_STATUSES.filter((s) => s !== "대기 중") : TASK_STATUSES;
  const weeklyMust = draft.urgent && draft.important;
  const canDday = !!draft.date || !!draft.due;
  const projects = filterSelectableProjects(
    data.projects.filter((item) => item.id !== task.id),
    task.projectIds,
  );
  const selectedProjectId = draft.projectIds[0] ?? "";
  const selectedProject = selectedProjectId ? projects.find((p) => p.id === selectedProjectId) ?? null : null;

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

  useEffect(() => {
    registerFlush?.(run);
    return () => registerFlush?.(null);
  }, [registerFlush, run]);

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

  const cycleTaskChk = () => {
    if (draft.status === "미완료" || draft.status === "대기 중" || draft.status === "취소") {
      set("status", "진행 중");
    } else if (draft.status === "진행 중") {
      set("status", "완료");
      set("doneAt", draft.doneAt || todayISO());
    } else {
      set("status", "미완료");
      set("doneAt", "");
    }
  };

  const handleCreateCategory = () => {
    const name = newCatName.trim();
    if (!name) return;
    addCategory(name);
    set("category", name as TaskCategory);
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
    if (copying || isProject) return;
    setCopying(true);
    try {
      const ok = await run();
      if (!ok) return;
      const spans = spansFromMarkdown(withDdayFlag(draft.memo, draft.dday));
      const day = draft.date || null;
      const timed = !!day && !!draft.startTime;
      const created = await create("projects", {
        title: draft.title.trim() || "제목 없음",
        kind: "할 일",
        category: draft.category,
        status: "미완료",
        date: day,
        startTime: timed ? draft.startTime : null,
        endTime: timed && draft.endTime && draft.endTime > draft.startTime ? draft.endTime : null,
        due: draft.due || null,
        dueTime: draft.due ? draft.dueTime || null : null,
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
      startTime: draft.date && draft.startTime ? draft.startTime : null,
      endTime: draft.date && draft.startTime && draft.endTime ? draft.endTime : null,
      due: draft.due,
      dueTime: draft.due ? draft.dueTime : "",
      projectIds: [...draft.projectIds],
      urgent: draft.urgent,
      important: draft.important,
      hidden: draft.hidden,
      /* A124: `dday:1` 같은 숨김 표시는 메모 글자로 넘기지 않고 dday 값으로 따로 넘깁니다. */
      memo: draft.memo,
      dday: draft.dday,
      bodyMarkdown: bodyDoc && !isEmptyDoc(bodyDoc) ? docToMarkdown(bodyDoc) : "",
      isCopy: true,
    };
    if (onCopyEdit) {
      onCopyEdit(copyDraft);
    } else {
      onCloseDetail();
      openQuickCreate({ ...copyDraft, tab: "task" });
    }
  };

  const notionUrl = notionPageUrl(task);
  const theme = ENTRY_THEME.task;

  const content = (
    <>
      {/* 상단 컬러 바 (할 일 = 딥 그린 #00492C) */}
      <div className="-mx-5 -mt-4 overflow-hidden rounded-t-2xl">
        <div className="h-[6px] w-full" style={{ backgroundColor: theme.bar }} />
      </div>

      <div className="mt-3 space-y-3">
        {/* 상단 헤더: 할 일 배지 · 자동 저장 상태 · 닫기 (A117 B16: 빈 헤더·중복 ‹ 제거) */}
        <div className="mt-1 flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className="inline-flex flex-none items-center rounded-lg px-2.5 py-1 text-[calc(12.5px*var(--fs))] font-bold"
              style={{ backgroundColor: theme.activeBg, color: theme.activeText }}
            >
              {isProject ? "프로젝트" : "할 일"}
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

        {/* 상태 | 긴급 / 중요 / 이번 주 꼭 */}
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            value={draft.status}
            onChange={(e) => {
              const next = e.target.value as TaskStatus;
              set("status", next);
              if (next === "완료" && !draft.doneAt) set("doneAt", todayISO());
              if (next !== "완료") set("doneAt", "");
              if (isProject) set("history", next === "완료");
            }}
            aria-label="진행 상태"
            className="h-7 rounded-lg border border-paper-300 bg-white px-2 text-[calc(12.5px*var(--fs))] font-semibold text-ink-900"
          >
            {statusOptions.map((s) => (
              <option key={s} value={s}>{taskStatusLabel(s)}</option>
            ))}
          </select>
          {!isProject ? (
            <>
              <span className="mx-0.5 h-3.5 w-px bg-paper-300" aria-hidden="true" />
              <button
                type="button"
                onClick={() => set("urgent", !draft.urgent)}
                className={cn(
                  "rounded-lg border px-2.5 py-1 text-[calc(12px*var(--fs))] font-medium transition",
                  draft.urgent ? "border-emerald-500 bg-emerald-50 text-emerald-700" : "border-paper-300 bg-white text-ink-600",
                )}
              >
                긴급
              </button>
              <button
                type="button"
                onClick={() => set("important", !draft.important)}
                className={cn(
                  "rounded-lg border px-2.5 py-1 text-[calc(12px*var(--fs))] font-medium transition",
                  draft.important ? "border-blue-500 bg-blue-50 text-blue-700" : "border-paper-300 bg-white text-ink-600",
                )}
              >
                중요
              </button>
              <button
                type="button"
                title="이번 주 꼭 — 긴급·중요 동시 선택"
                onClick={() => {
                  const next = !weeklyMust;
                  set("urgent", next);
                  set("important", next);
                }}
                className={cn(
                  "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[calc(12px*var(--fs))] font-medium transition",
                  weeklyMust ? "border-rose-500 bg-rose-50 font-semibold text-rose-700" : "border-paper-300 bg-white text-ink-600",
                )}
              >
                <StarIcon size={12} filled={weeklyMust} className={weeklyMust ? "text-rose-500" : undefined} />
                이번 주 꼭
              </button>
            </>
          ) : (
            <>
              <span className="mx-0.5 h-3.5 w-px bg-paper-300" aria-hidden="true" />
              <button
                type="button"
                onClick={() => set("urgent", !draft.urgent)}
                className={cn(
                  "rounded-lg border px-2.5 py-1 text-[calc(12px*var(--fs))] font-medium transition",
                  draft.urgent ? "border-emerald-500 bg-emerald-50 text-emerald-700" : "border-paper-300 bg-white text-ink-600",
                )}
              >
                긴급
              </button>
              <button
                type="button"
                onClick={() => set("important", !draft.important)}
                className={cn(
                  "rounded-lg border px-2.5 py-1 text-[calc(12px*var(--fs))] font-medium transition",
                  draft.important ? "border-blue-500 bg-blue-50 text-blue-700" : "border-paper-300 bg-white text-ink-600",
                )}
              >
                중요
              </button>
              <button
                type="button"
                title="이번 주 꼭 — 긴급·중요 동시 선택"
                onClick={() => {
                  const next = !weeklyMust;
                  set("urgent", next);
                  set("important", next);
                }}
                className={cn(
                  "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[calc(12px*var(--fs))] font-medium transition",
                  weeklyMust ? "border-rose-500 bg-rose-50 font-semibold text-rose-700" : "border-paper-300 bg-white text-ink-600",
                )}
              >
                <StarIcon size={12} filled={weeklyMust} className={weeklyMust ? "text-rose-500" : undefined} />
                이번 주 꼭
              </button>
            </>
          )}
          <HiddenToggle
            data-task-now="true"
            pressed={draft.hidden}
            onClick={() => set("hidden", !draft.hidden)}
            className="h-7 px-2.5 text-[calc(12px*var(--fs))]"
            title={
              draft.hidden
                ? "숨김 켜짐 — 누르면 다시 보입니다"
                : isProject
                  ? "숨김 — 자물쇠를 켜면 이 프로젝트와 하위 할 일·일정까지 가려집니다"
                  : "숨김 — 자물쇠를 켜면 이 할 일이 가려집니다"
            }
          />
        </div>

        {/* 대기 중 상세 — 값이 있을 때만 펼치고, 비었으면 작은 `+ 대기 메모` 한 줄로 접습니다. (기존 값은 지우지 않습니다) */}
        {draft.status === "대기 중" && !isProject ? (
          waitOpen || draft.waitFor.trim() || draft.waitNote.trim() || draft.checkedAt ? (
          <div data-task-wait-detail="true" className="space-y-1.5 rounded-xl border border-amber-200 bg-amber-50/50 p-2.5 text-[calc(12px*var(--fs))]">
            <div className="flex items-center gap-2">
              <span className="w-14 flex-none font-semibold text-amber-800">대기 대상</span>
              <input
                value={draft.waitFor}
                onChange={(e) => set("waitFor", e.target.value)}
                placeholder="누구·무엇을 기다리는지"
                className="min-w-0 flex-1 rounded-lg border border-paper-300 bg-white px-2 py-1 text-[calc(12.5px*var(--fs))] outline-none"
              />
            </div>
            <div className="flex items-center gap-2">
              <span className="w-14 flex-none font-semibold text-amber-800">대기 내용</span>
              <input
                value={draft.waitNote}
                onChange={(e) => set("waitNote", e.target.value)}
                placeholder="다음에 할 일"
                className="min-w-0 flex-1 rounded-lg border border-paper-300 bg-white px-2 py-1 text-[calc(12.5px*var(--fs))] outline-none"
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="w-14 flex-none font-semibold text-amber-800">확인일</span>
              <input
                type="date"
                value={draft.checkedAt}
                onChange={(e) => set("checkedAt", e.target.value)}
                aria-label="확인일"
                className="h-7 w-[8.4rem] flex-none rounded-lg border border-paper-300 bg-white px-2 text-[calc(12px*var(--fs))] tabular-nums outline-none"
              />
              {/* A124: 날짜 입력 옆 한 글자 요일 배지 */}
              <WeekdayBadge value={draft.checkedAt} />
              <button type="button" onClick={() => set("checkedAt", addDaysISO(todayISO(), 3))} className="btn-outline btn-xs">3일 뒤</button>
              <button type="button" onClick={() => set("checkedAt", addDaysISO(todayISO(), 7))} className="btn-outline btn-xs">1주 뒤</button>
            </div>
          </div>
          ) : (
            <button
              type="button"
              data-task-wait-memo="true"
              onClick={() => setWaitOpen(true)}
              className="whitespace-nowrap rounded-full border border-dashed border-amber-300 bg-amber-50/40 px-2.5 py-1 text-[calc(12px*var(--fs))] font-medium text-amber-800 transition hover:border-amber-500"
            >
              + 대기 메모
            </button>
          )
        ) : null}

        {/* 취소 사유 */}
        {draft.status === "취소" ? (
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

        {/* 제목 + 3단계 체크박스 */}
        <div className="flex items-center gap-2.5 border-b border-paper-300 pb-2">
          {!isProject ? (
            <button
              type="button"
              onClick={cycleTaskChk}
              aria-label="상태 전환"
              className={cn(
                "flex h-[22px] w-[22px] flex-none items-center justify-center rounded-md border-2 transition",
                draft.status === "완료"
                  ? "border-[#00492C] bg-[#00492C] text-white"
                  : draft.status === "진행 중"
                    ? "border-[#00492C] bg-emerald-50 text-[#00492C]"
                    : "border-[#00492C] bg-white",
              )}
            >
              {draft.status === "완료" ? <CheckIcon size={12} /> : draft.status === "진행 중" ? <PlayTriIcon size={10} /> : null}
            </button>
          ) : null}
          <input
            value={draft.title}
            onChange={(e) => set("title", e.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void saveNow();
              }
            }}
            placeholder={isProject ? "프로젝트 이름" : "할 일 제목"}
            className={cn(
              "min-w-0 flex-1 bg-transparent text-[calc(19px*var(--fs))] font-bold text-ink-900 outline-none placeholder:text-ink-300",
              invalidField === "title" && "placeholder:text-rose-400",
            )}
          />
        </div>

        {/* 프로젝트 아이콘 선택 (프로젝트 카드 전용) */}
        {isProject ? (
          <ProjectIconPicker
            value={draft.icon}
            onChange={(next) => set("icon", next)}
            seed={task.id}
            category={draft.category}
          />
        ) : null}

        {/* 분류(왼쪽) ↔ 프로젝트(오른쪽) */}
        <div className={cn("grid grid-cols-1 gap-2", !isProject && "sm:grid-cols-2")}>
          <label className="flex items-center justify-between gap-2 rounded-xl border-2 border-paper-400 bg-white px-3 py-2 text-[calc(12.5px*var(--fs))]">
            <span className="flex-none whitespace-nowrap text-ink-500">분류</span>
            <select
              value={draft.category}
              onChange={(e) => {
                if (e.target.value === "__new__") {
                  setCreatingCat(true);
                  return;
                }
                set("category", e.target.value as TaskCategory);
              }}
              className="min-w-0 bg-transparent font-semibold text-ink-900 outline-none"
            >
              {categoryOptions.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
              <option value="__new__">+ 새로 만들기</option>
            </select>
          </label>
          {!isProject ? (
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
                  <option value="">없음 (Inbox)</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>{p.title}</option>
                  ))}
                  <option value="__new__">+ 새로 만들기</option>
                </select>
              </span>
            </label>
          ) : null}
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

        {/* 일시 카드 (단일 줄) */}
        <div className="space-y-2 rounded-xl border-2 border-paper-400 bg-white p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="whitespace-nowrap text-[calc(12.5px*var(--fs))] font-bold text-ink-700">일시</span>
            <button
              type="button"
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

          <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto text-[calc(12.5px*var(--fs))]">
            <span className="w-9 flex-none whitespace-nowrap font-semibold text-ink-700">예정</span>
            <span className="flex min-w-0 flex-1 items-center gap-1">
              <input
                type="date"
                value={draft.date}
                onChange={(e) => set("date", e.target.value)}
                aria-label="예정일"
                className="h-7 min-w-0 flex-1 rounded-lg border border-paper-300 bg-paper-50 px-1.5 text-[calc(12px*var(--fs))] tabular-nums outline-none focus:border-ink-500 focus:bg-white"
              />
              <WeekdayBadge value={draft.date} />
            </span>
            <button
              type="button"
              data-task-date-clear="true"
              onClick={() => {
                set("date", "");
                /* A127: 날짜를 비우면 그날의 시각(시작·종료)도 함께 비웁니다. */
                set("startTime", "");
                set("endTime", "");
                setEndOpen(false);
              }}
              className="flex-none px-0.5 text-ink-400 hover:text-ink-800"
              aria-label="예정일 지우기"
            >
              ×
            </button>
            <input
              type="time"
              value={draft.startTime}
              data-task-start-time="true"
              onChange={(e) => {
                const v = e.target.value;
                set("startTime", v);
                /* A127: 시작 시간을 넣어도 종료 시간을 몰래 채우지 않습니다.
                   이미 있던 종료 시간이 새 시작 시간보다 이르거나 같으면 비웁니다. */
                if (draft.endTime && (!v || draft.endTime <= v)) set("endTime", "");
              }}
              aria-label="시작 시간"
              className="h-7 min-w-[6.8rem] flex-none rounded-lg border border-paper-300 bg-paper-50 px-1.5 text-[calc(12px*var(--fs))] tabular-nums outline-none focus:border-ink-500 focus:bg-white"
            />
            <button
              type="button"
              data-task-start-time-clear="true"
              disabled={!draft.startTime && !draft.endTime}
              onClick={() => {
                set("startTime", "");
                set("endTime", "");
                setEndOpen(false);
              }}
              className="flex-none px-0.5 text-ink-400 hover:text-ink-800 disabled:opacity-30"
              aria-label="시작 시간 지우기"
            >
              ×
            </button>
          </div>

          {/* A127: 종료 시간(선택) — 값이 있으면 항상 보이고 지울 수 있습니다. 없으면 `+ 종료 시간`으로만 펼칩니다. */}
          {draft.startTime || draft.endTime || endOpen ? (
            endOpen || draft.endTime ? (
              <div
                data-task-end-time-row="true"
                className="flex flex-nowrap items-center gap-1.5 text-[calc(12.5px*var(--fs))]"
              >
                <span className="w-9 flex-none whitespace-nowrap font-semibold text-ink-700">종료</span>
                <span className="flex min-w-0 flex-1 items-center gap-1">
                  <input
                    type="time"
                    value={draft.endTime}
                    onChange={(e) => {
                      const v = e.target.value;
                      if (v && draft.startTime && v <= draft.startTime) {
                        notify("종료 시간은 시작 시간보다 늦어야 해요", "error");
                        return;
                      }
                      set("endTime", v);
                    }}
                    aria-label="종료 시간"
                    className="h-7 min-w-[6.8rem] flex-none rounded-lg border border-paper-300 bg-paper-50 px-1.5 text-[calc(12px*var(--fs))] tabular-nums outline-none focus:border-ink-500 focus:bg-white"
                  />
                </span>
                <button
                  type="button"
                  data-task-end-time-clear="true"
                  onClick={() => {
                    set("endTime", "");
                    setEndOpen(false);
                  }}
                  className="flex-none px-0.5 text-ink-400 hover:text-ink-800"
                  aria-label="종료 시간 지우기"
                >
                  ×
                </button>
              </div>
            ) : (
              <div className="flex">
                <button
                  type="button"
                  data-task-end-time-toggle="true"
                  onClick={() => setEndOpen(true)}
                  className="whitespace-nowrap rounded-full border border-dashed border-paper-400 px-2.5 py-0.5 text-[calc(11.5px*var(--fs))] font-medium text-ink-600 hover:border-ink-700"
                >
                  + 종료 시간
                </button>
              </div>
            )
          ) : null}

          <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto text-[calc(12.5px*var(--fs))]">
            <span className="w-9 flex-none whitespace-nowrap font-semibold text-ink-700">마감</span>
            <span className="flex min-w-0 flex-1 items-center gap-1">
              <input
                type="date"
                value={draft.due}
                onChange={(e) => set("due", e.target.value)}
                aria-label="마감일"
                className="h-7 min-w-0 flex-1 rounded-lg border border-paper-300 bg-paper-50 px-1.5 text-[calc(12px*var(--fs))] tabular-nums outline-none focus:border-ink-500 focus:bg-white"
              />
              <WeekdayBadge value={draft.due} />
            </span>
            <button
              type="button"
              onClick={() => {
                set("due", "");
                set("dueTime", "");
              }}
              className="flex-none px-0.5 text-ink-400 hover:text-ink-800"
              aria-label="마감일 지우기"
            >
              ×
            </button>
            <input
              type="time"
              value={draft.dueTime}
              onChange={(e) => set("dueTime", e.target.value)}
              aria-label="마감 시간"
              className="h-7 min-w-[6.8rem] flex-none rounded-lg border border-paper-300 bg-paper-50 px-1.5 text-[calc(12px*var(--fs))] tabular-nums outline-none focus:border-ink-500 focus:bg-white"
            />
            <button
              type="button"
              onClick={() => set("dueTime", "")}
              className="flex-none px-0.5 text-ink-400 hover:text-ink-800"
              aria-label="마감 시간 지우기"
            >
              ×
            </button>
          </div>

          <div className="flex flex-nowrap items-center gap-1.5 border-t border-paper-200 pt-2 text-[calc(12.5px*var(--fs))]">
            <span className="w-9 flex-none whitespace-nowrap font-semibold text-[#00492C]">완료일</span>
            <span className="flex min-w-0 flex-1 items-center gap-1">
              <input
                type="date"
                value={draft.doneAt}
                onChange={(e) => set("doneAt", e.target.value)}
                aria-label="완료일"
                className="h-7 min-w-0 flex-1 rounded-lg border border-paper-300 bg-paper-50 px-1.5 text-[calc(12px*var(--fs))] tabular-nums outline-none focus:border-ink-500 focus:bg-white"
              />
              <WeekdayBadge value={draft.doneAt} />
            </span>
            <span className="ml-auto whitespace-nowrap text-[calc(11px*var(--fs))] text-ink-400">체크 2번 시 자동</span>
          </div>
        </div>

        {/* A124: 알림 설정 패널은 일시 바로 아래에 두고, 여는 `+ 알림` 토글은 하단 점선 칩 줄로 내렸습니다. */}
        {showAlarm ? (
          <div className="rounded-xl border border-paper-300 bg-paper-50 p-2.5">
            <ReminderField
              resource="projects"
              targetId={task.id}
              targetTitle={draft.title || task.title}
              baseDate={draft.date || task.date || draft.due || task.due}
              baseTime={
                draft.date || task.date ? draft.startTime || task.startTime : draft.dueTime || task.dueTime
              }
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
          accent="task"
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
              /* A124: `<button>` 안에 `<DocView>`(링크 `<a>`)를 넣지 않습니다 — 링크는 새 탭으로 열리고,
                 본문·빈 공간을 눌렀을 때만 편집 모드로 들어갑니다. */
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
              const active = (taskColorOf(task.id) ?? "default") === choice.key;
              return (
                <button
                  key={choice.key}
                  type="button"
                  data-task-color={choice.key}
                  aria-label={choice.label}
                  aria-pressed={active}
                  title={choice.label}
                  onClick={() => setTaskColor(task.id, choice.key)}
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

        {/* 동적 섹션: 세부 속성 — 노션 DB 에 커스텀 속성이 실제로 있을 때만 그립니다(빈 상자 방지). */}
        {showExtra && draft.extra.length > 0 ? (
          <div className="rounded-xl border border-paper-300 bg-paper-50 p-2.5">
            <DynamicProperties
              extra={draft.extra}
              schema={schema}
              onChange={(next) => set("extra", next)}
            />
          </div>
        ) : null}

        {/* 점선 동적 버튼 — `+ 알림` 토글도 이 줄에 나란히 */}
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            data-task-alarm-toggle="true"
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
          {/* A124: 커스텀 속성이 하나도 없으면 `+ 세부 속성` 토글 자체를 숨깁니다. 나중에 노션 DB 에 열이 추가되면 자동으로 다시 보입니다. */}
          {draft.extra.length > 0 ? (
            <button
              type="button"
              data-task-extra-toggle="true"
              onClick={() => setShowExtra((v) => !v)}
              className={cn(
                "whitespace-nowrap rounded-full border border-dashed border-paper-400 px-2.5 py-1 text-[calc(12px*var(--fs))] font-medium text-ink-600 hover:border-ink-700",
                showExtra && "border-solid border-ink-900 bg-paper-200 text-ink-900",
              )}
            >
              + 세부 속성
            </button>
          ) : null}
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
            {!isProject && !task.trash ? (
              <>
                <button
                  type="button"
                  data-task-detail-copy="quick"
                  disabled={copying}
                  onClick={() => void handleQuickCopy()}
                  aria-label="그대로 복사"
                  className="inline-flex flex-none items-center gap-0.5 whitespace-nowrap rounded-lg px-1.5 py-1 text-[calc(12px*var(--fs))] font-medium text-ink-500 hover:bg-paper-100 hover:text-ink-900 disabled:opacity-40"
                >
                  <CopyIcon size={11} /> 복사
                </button>
                <button
                  type="button"
                  data-task-detail-copy="edit"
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
            {task.trash ? (
              <button
                type="button"
                onClick={() => void update("projects", task.id, { trash: false })}
                className="whitespace-nowrap rounded-lg border border-paper-300 bg-white px-2 py-1 text-[calc(12px*var(--fs))] font-semibold text-ink-700 hover:bg-paper-100"
              >
                복원
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  void remove("projects", task.id);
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
        {formatStampLine(task.createdAt, task.updatedAt) ? (
          <p data-task-stamp="true" className="text-right text-[calc(11.5px*var(--fs))] tabular-nums text-ink-400">
            {formatStampLine(task.createdAt, task.updatedAt)}
          </p>
        ) : null}
      </div>
    </>
  );

  if (sideBySide) {
    return (
      <div
        role="dialog"
        aria-modal="false"
        aria-label={`${task.kind} · ${draft.category}`}
        style={{ "--fs": "max(1.05, var(--fs-app, 1))" } as React.CSSProperties}
        className="fixed left-4 top-1/2 z-50 max-h-[88vh] w-[min(92vw,520px)] -translate-y-1/2 overflow-y-auto rounded-2xl border border-paper-300 bg-paper-50 px-5 pb-4 pt-4 shadow-2xl"
      >
        {content}
      </div>
    );
  }

  return (
    <Modal open onClose={() => leave(onCloseDetail)} title="" size="md" hideHeader>
      {content}
    </Modal>
  );
}
