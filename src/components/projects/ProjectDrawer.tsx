"use client";

import { useEffect, useRef, useState } from "react";
import { useData } from "@/state/store";
import { useSettings } from "@/state/settings";
import { useUi } from "@/state/ui";
import { useCategoryOptions } from "@/state/categories";
import { Drawer, EmptyState, Segmented } from "@/components/common/primitives";
import { taskTone } from "@/components/common/tone";
import { useCategoryColors } from "@/state/category-colors";
import { PASTELS } from "@/components/common/pastels";
import { useProjectColors } from "@/state/project-colors";
import { CheckIcon, InboxIcon, MoveIcon, PlusIcon, TrashIcon } from "@/components/icons";
import { HiddenToggle } from "@/components/common/HiddenToggle";
import { cn, matchesMode } from "@/lib/utils";
import { doneDateFor, formatPeriod, todayISO, addDaysISO } from "@/lib/date";
import { nextTaskStatus, taskStatusLabel, type ModeFilter, type ProjectTask, type TaskCategory, type TaskDraft, type TaskStatus } from "@/lib/types";
import { TaskRow } from "@/components/projects/TaskRow";
import {
  DrawerBulkActionBar,
  DrawerFilterChip,
  DrawerSearchToolbar,
  DrawerSelectCheckbox,
  useDrawerSelection,
} from "@/components/projects/DrawerBulkBar";
import { ProjectIcon, ProjectIconPicker } from "@/components/common/ProjectIcon";
import { RichText } from "@/components/common/rich";
import { reorderSameDate, sortProjectTaskList, taskSortDate } from "@/lib/order";
import { useDnd } from "@/components/common/dnd";
import { TaskContextMenu, type TaskContextMenuState } from "@/components/common/TaskContextMenu";
import { ProjectCalendarPanel } from "@/components/projects/ProjectCalendarPanel";
import { InlineSubtitle } from "@/components/projects/InlineSubtitle";
import { copyDraftFromTask, duplicatePayloadFromTask } from "@/lib/task-duplicate";
import { buildTemplateFromProject, loadCustomTemplates, saveCustomTemplates } from "@/lib/templates";

type Filter = "all" | "ing" | "done";

/**
 * A38: index 카드도 프로젝트 카드처럼 이 서랍으로 열립니다. 프로젝트 id 와 겹치지 않는 값을
 * 하나 정해 두고, 서랍은 이 값일 때 '분류되지 않은 할 일' 목록을 보여 줍니다.
 */
export const INDEX_DRAWER_ID = "__index__";
/** 서랍에서 새로 담는 index 할 일의 기본 분류 — 카드의 빠른 추가와 같은 '개인'입니다. */
const INDEX_CATEGORY: TaskCategory = "개인";

export function ProjectDrawer({
  projectId,
  mode = "all",
  onClose,
  onOpenTask,
  onEditProject,
  onNewTask,
  showBackdrop = true,
  onDragHiddenChange,
}: {
  projectId: string | null;
  /** A38: index 서랍은 카드와 같은 목록을 보여 줘야 해서 지금 화면의 분류 필터를 그대로 받습니다. */
  mode?: ModeFilter;
  onClose: () => void;
  onOpenTask: (id: string) => void;
  onEditProject: (id: string) => void;
  /** 프로젝트 서랍 왼쪽에 세부 '새 할 일' 패널 열기 */
  onNewTask?: (draft: TaskDraft) => void;
  showBackdrop?: boolean;
  /** A45: 서랍 안에서 끌기가 시작되면 서랍·어두운 배경을 감춥니다(바깥 배경도 같이). */
  onDragHiddenChange?: (hidden: boolean) => void;
}) {
  const { data, create, update, remove, runBatch, fetchBody, saveBody } = useData();
  const { settings, addCategory } = useSettings();
  const { notify, openQuickCreate } = useUi();
  const { pastelOf, chosenOf, setColor } = useProjectColors();
  const categoryColor = useCategoryColors();
  /** A16: 이 화면에서 바로 분류를 바꾸거나 새로 만듭니다. */
  const categories = useCategoryOptions();
  const [newCategory, setNewCategory] = useState<string | null>(null);
  const [iconOpen, setIconOpen] = useState(false);
  const [filter, setFilter] = useState<Filter>("all");
  /** A148: 서랍 검색·세부 필터·다중 선택 일괄 작업 */
  const [searchQuery, setSearchQuery] = useState("");
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [statusChip, setStatusChip] = useState<"all" | TaskStatus>("all");
  const [prioChip, setPrioChip] = useState<"all" | "ui" | "i" | "u" | "none">("all");
  const [dateChip, setDateChip] = useState<"all" | "today" | "overdue" | "nodate" | "dueonly">("all");
  const [lockChip, setLockChip] = useState<"all" | "locked" | "unlocked">("all");
  const [bulkDateInput, setBulkDateInput] = useState("");
  const [bulkDueInput, setBulkDueInput] = useState("");
  useEffect(() => {
    setSearchQuery("");
    setStatusChip("all");
    setPrioChip("all");
    setDateChip("all");
    setLockChip("all");
    setFilterPanelOpen(false);
  }, [projectId]);
  /** A113 (B안 확장): 기본은 목록 서랍, '캘린더로 보기' 클릭 시 중앙(58%)까지 확장. */
  const [drawerView, setDrawerView] = useState<"list" | "week" | "month">("list");
  useEffect(() => {
    setDrawerView("list");
  }, [projectId]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  /** A105 → A118: `+ 새 일정` — 통합 생성 모달(일정 탭)로 이 프로젝트 분류·연결을 물려 오늘 종일 일정을 적습니다. */
  const [addEventOpen, setAddEventOpen] = useState(false);
  /** A45: 끄는 동안 서랍과 배경을 감춥니다 — 뒤의 프로젝트 카드에 놓을 수 있게. */
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [dragHidden, setDragHidden] = useState(false);
  /** A45: 연필 옆 작은 `이동` 버튼이 열어 둔 할 일 id. */
  const [moveFor, setMoveFor] = useState<string | null>(null);
  /** 우클릭 메뉴 (그대로 복사 · 수정해서 복사) */
  const [ctxMenu, setCtxMenu] = useState<TaskContextMenuState | null>(null);
  const dnd = useDnd();

  const quickCopyTask = async (task: ProjectTask) => {
    const created = await create("projects", duplicatePayloadFromTask(task));
    if (!created) return;
    void fetchBody("projects", task.id).then((body) => {
      if (body?.doc) void saveBody("projects", created.id, body.doc);
      else if (body?.text?.trim()) void saveBody("projects", created.id, body.text);
    });
    notify(`‘${created.title}’을(를) 복사했습니다`, "success");
  };

  const editCopyTask = (task: ProjectTask) => {
    const copyDraft = copyDraftFromTask(task);
    if (onNewTask) onNewTask(copyDraft);
    else openQuickCreate({ ...copyDraft, tab: "task" });
  };

  const isIndex = projectId === INDEX_DRAWER_ID;
  const project = !isIndex && projectId ? data.projects.find((item) => item.id === projectId && item.kind === "프로젝트") ?? null : null;
  /**
   * A38: index 서랍의 목록은 index 카드와 같은 조건 — 분류가 없는(projectIds 가 빈) 할 일 중
   * 히스토리로 보내지 않은 것. 카드와 개수가 어긋나지 않게 지금 화면의 분류 필터와
   * NOW 숨김 설정도 카드와 똑같이 적용합니다.
   */
  const indexTasks = data.projects.filter(
    (task) =>
      task.kind === "할 일" &&
      !task.trash &&
      !task.history &&
      task.projectIds.length === 0 &&
      matchesMode(mode, task, task.category) &&
      (!settings.nowOnly || !task.hidden),
  );
  // A28: 서랍에서도 카드와 같은 날짜 방향을 씁니다 — 완료 기록은 늘 아래에 최근 것부터.
  const tasks = sortProjectTaskList(
    isIndex
      ? indexTasks
      : project
        ? data.projects.filter(
            (task) =>
              task.kind === "할 일" &&
              task.projectIds.includes(project.id) &&
              !task.trash &&
              /* A119: 프로젝트 서랍의 할 일 목록에도 숨긴 항목 가리기(nowOnly) 적용 */
              (!settings.nowOnly || !task.hidden),
          )
        : [],
    settings.projectTaskOrder,
  );
  /** A40: 완료와 취소는 함께 '완료' 영역에 — 취소를 완료로 세지 않고 상태 그대로 남깁니다. */
  const completed = tasks.filter((task) => task.status === "완료").length;
  const done = completed + tasks.filter((task) => task.status === "취소").length;
  const openCount = tasks.filter((task) => task.status !== "완료" && task.status !== "취소").length;
  const progress = tasks.length > 0 ? Math.round((completed / tasks.length) * 100) : 0;
  const today = todayISO();
  const q = searchQuery.trim().toLowerCase();
  const filtered = tasks.filter((task) => {
    if (filter === "ing" && (task.status === "완료" || task.status === "취소")) return false;
    if (filter === "done" && task.status !== "완료" && task.status !== "취소") return false;
    if (statusChip !== "all" && task.status !== statusChip) return false;
    if (prioChip === "ui" && !(task.urgent && task.important)) return false;
    if (prioChip === "i" && !(!task.urgent && task.important)) return false;
    if (prioChip === "u" && !(task.urgent && !task.important)) return false;
    if (prioChip === "none" && (task.urgent || task.important)) return false;
    if (dateChip === "today") {
      const hit = task.date?.slice(0, 10) === today || task.due?.slice(0, 10) === today;
      if (!hit) return false;
    } else if (dateChip === "overdue") {
      const closed = task.status === "완료" || task.status === "취소";
      const due = (task.due ?? task.date ?? "").slice(0, 10);
      if (closed || !due || due >= today) return false;
    } else if (dateChip === "nodate" && task.date) return false;
    else if (dateChip === "dueonly" && !(task.due && !task.date)) return false;
    if (lockChip === "locked" && !task.hidden) return false;
    if (lockChip === "unlocked" && task.hidden) return false;
    if (q) {
      const hay = `${task.title} ${task.memo ?? ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
  const activeFilterCount =
    (statusChip !== "all" ? 1 : 0) +
    (prioChip !== "all" ? 1 : 0) +
    (dateChip !== "all" ? 1 : 0) +
    (lockChip !== "all" ? 1 : 0);
  const filteredIds = filtered.map((t) => t.id);
  const sel = useDrawerSelection(filteredIds);
  const selectedTasks = filtered.filter((t) => sel.selected.has(t.id));
  const resetDrawerFilters = () => {
    setSearchQuery("");
    setStatusChip("all");
    setPrioChip("all");
    setDateChip("all");
    setLockChip("all");
  };
  const filteredOpenCount = filtered.filter((t) => t.status !== "완료" && t.status !== "취소").length;
  const filteredDoneCount = filtered.length - filteredOpenCount;
  const copySelectedTitles = () => {
    if (selectedTasks.length === 0) return;
    const text = selectedTasks.map((t) => t.title).join("\n");
    void navigator.clipboard?.writeText(text).then(
      () => notify(`${selectedTasks.length}건 제목을 복사했습니다`, "success"),
      () => notify("클립보드에 복사하지 못했습니다", "error"),
    );
  };
  const runBulkTaskUpdate = (label: string, buildPatch: (task: ProjectTask) => Record<string, unknown>) => {
    if (selectedTasks.length === 0) return;
    const targets = [...selectedTasks];
    void runBatch(`${label} (${targets.length}건)`, async () => {
      for (const t of targets) {
        await update("projects", t.id, buildPatch(t), { silent: true });
      }
    }).then(() => {
      notify(`${targets.length}건 · ${label}`, "success");
    });
  };

  /** A10: a drag may reorder only items that share a date, so the date order never breaks. */
  const moveWithinDate = (movedId: string, targetId: string) => {
    if (movedId === targetId) return;
    const moved = tasks.find((task) => task.id === movedId);
    const target = tasks.find((task) => task.id === targetId);
    if (!moved || !target) return;
    if (taskSortDate(moved) !== taskSortDate(target)) return;
    const group = tasks.filter((task) => taskSortDate(task) === taskSortDate(moved));
    for (const change of reorderSameDate(group, movedId, targetId)) {
      const current = group.find((task) => task.id === change.id);
      if (current && current.sort !== change.sort) void update("projects", change.id, { sort: change.sort });
    }
  };

  const toggle = (task: ProjectTask) => {
    // A40: 취소한 일은 누르면 완료로 바뀌지 않습니다 — 상태 그대로, 되돌리기는 상세에서.
    if (task.status === "취소") return;
    const next = nextTaskStatus(task.status, settings.taskTwoClickDone);
    void update("projects", task.id, {
      status: next,
      doneAt: next === "완료" ? doneDateFor(task) : null,
    });
  };

  /** A45: 끄는 동안 서랍·배경을 즉시 감춥니다(뒤의 프로젝트 카드를 그대로 집도록 인라인 스타일). */
  const hideForDrag = () => {
    setDragHidden(true);
    onDragHiddenChange?.(true);
    const node = rootRef.current;
    if (node) {
      // A46: 서랍 안쪽 패널은 `pointer-events-auto` 라서 부모의 none 만으로는 손끝을 계속
      // 가로챕니다. `visibility` 로 통째로 내려야 뒤의 카드가 그 자리에서 잡힙니다.
      node.style.opacity = "0";
      node.style.pointerEvents = "none";
      node.style.visibility = "hidden";
    }
  };
  const restoreAfterDrag = () => {
    setDragHidden(false);
    onDragHiddenChange?.(false);
    const node = rootRef.current;
    if (node) {
      node.style.opacity = "";
      node.style.pointerEvents = "";
      node.style.visibility = "";
    }
  };

  /** A45: 할 일 하나를 프로젝트(또는 index)로 옴깁니다 — 서랍·카드·빠른 이동 버튼이 함께 씁니다. */
  const moveTaskTo = (task: ProjectTask | undefined, targetId: string | null) => {
    if (!task || task.kind !== "할 일") return;
    const project = targetId ? data.projects.find((item) => item.id === targetId && item.kind === "프로젝트") ?? null : null;
    const nextIds = project ? [project.id] : [];
    const currentIds = task.projectIds ?? [];
    if (currentIds.length === nextIds.length && currentIds.every((id, index) => id === nextIds[index])) return;
    void update(
      "projects",
      task.id,
      { projectIds: nextIds, ...(project ? { category: project.category } : {}) },
      { silent: true },
    ).then((ok) => {
      if (!ok) return;
      notify(
        project ? `‘${task.title}’을(를) ${project.title}로 옮겼습니다` : `‘${task.title}’을(를) index 로 옮겼습니다`,
        "success",
      );
    });
  };

  /**
   * 서랍 안에서 드래그하면 같은 날짜 할 일끼리 순서를 바꾸고,
   * 서랍 바깥(뒤의 프로젝트 카드 쪽)으로 끌고 나가면 그때만 서랍을 비켜 다른 프로젝트로 옮깁니다.
   */
  const startTaskDrag = (event: React.PointerEvent<HTMLElement>, task: ProjectTask) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    let moveListener: ((ev: PointerEvent) => void) | null = null;
    let hiddenNow = false;

    const cleanupMove = () => {
      if (moveListener) {
        window.removeEventListener("pointermove", moveListener);
        moveListener = null;
      }
      if (hiddenNow) {
        hiddenNow = false;
        restoreAfterDrag();
      }
    };

    dnd.start(
      event,
      { kind: "task", id: task.id, label: task.title },
      (target) => {
        if (!target) return;
        if (target.zone === "project-card") {
          const key = target.data.project;
          moveTaskTo(task, key && key !== "index" ? key : null);
          return;
        }
        if (target.zone === "drawer-task" && target.data.task) moveWithinDate(task.id, target.data.task);
      },
      {
        onStart: () => {
          const panel = rootRef.current?.querySelector<HTMLElement>("[role='dialog']") ?? rootRef.current;
          const rect = panel?.getBoundingClientRect();
          if (!rect) return;
          moveListener = (ev: PointerEvent) => {
            if (hiddenNow) return;
            const outside =
              ev.clientX < rect.left - 12 ||
              ev.clientX > rect.right + 12 ||
              ev.clientY < rect.top - 12 ||
              ev.clientY > rect.bottom + 12;
            if (outside) {
              hiddenNow = true;
              hideForDrag();
            }
          };
          window.addEventListener("pointermove", moveListener);
        },
        onEnd: cleanupMove,
        getHint: (target) => {
          if (target.zone === "project-card") {
            const key = target.data.project;
            if (!key) return null;
            const name = key === "index" ? "index" : data.projects.find((item) => item.id === key)?.title ?? "프로젝트";
            return `${name}로 옮기기`;
          }
          if (target.zone === "drawer-task" && target.data.task) {
            const other = tasks.find((item) => item.id === target.data.task);
            if (other && other.id !== task.id && taskSortDate(other) === taskSortDate(task)) {
              return "같은 날짜 안에서 순서 바꾸기";
            }
          }
          return null;
        },
      },
    );
  };

  /** A52: `기록으로 보내기` ↔ `기록에서 꺼내기` — 보낼 때는 완료, 꺼낼 때는 시작 전으로 돌립니다. */
  const toggleProjectHistory = () => {
    if (!project) return;
    if (project.history) {
      void update("projects", project.id, { status: "미완료", history: false, doneAt: null });
      return;
    }
    void update("projects", project.id, {
      status: "완료",
      history: true,
      doneAt: project.doneAt ?? todayISO(),
      hidden: false,
    });
  };

  const addTask = async () => {
    if ((!project && !isIndex) || !draft.trim() || busy) return;
    setBusy(true);
    await create("projects", {
      title: draft.trim(),
      kind: "할 일",
      category: project ? project.category : INDEX_CATEGORY,
      status: "미완료",
      date: todayISO(),
      // A38: index 서랍에서 담은 할 일은 분류 없이 바로 index 에 들어갑니다(카드와 같게).
      projectIds: project ? [project.id] : [],
    });
    setDraft("");
    setBusy(false);
  };

  /** 완료 / 전체 와 진행률 — 프로젝트·index 가 같은 규격으로 씁니다. */
  const progressBlock = (
    <div>
      <div className="mb-1 flex items-center justify-between text-[calc(14px*var(--fs))] text-ink-500">
        <span>
          완료 {done} / 전체 {tasks.length}
        </span>
        <span>{progress}%</span>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-paper-200">
        <div className="h-full rounded-full bg-sage-400 transition-all" style={{ width: `${progress}%` }} />
      </div>
    </div>
  );

  /** 필터 탭 — 지난(완료한) 할 일도 여기서 한 번에 봅니다. */
  const filterBlock = (
    <div className="space-y-2">
      <Segmented<Filter>
        value={filter}
        onChange={setFilter}
        size="sm"
        options={[
          { value: "all", label: `전체 ${tasks.length}` },
          { value: "ing", label: `진행 ${openCount}` },
          { value: "done", label: `완료·취소 ${done}` },
        ]}
      />
      {/* A105: `+ 새 할 일`·`+ 새 일정`을 또렷한 크기로 나란히 — 바로 아래 분류 칩 줄과 겹치는 중복 분류 배지는 뺐습니다. */}
      <div className="flex flex-wrap items-center gap-1.5" data-drawer-actions="true">
        {onNewTask ? (
          <button
            type="button"
            data-drawer-new-task="true"
            onClick={() =>
              onNewTask({
                kind: "할 일",
                projectId: project?.id,
                category: project ? project.category : INDEX_CATEGORY,
                /* A126: 프로젝트 서랍은 날짜 문맥이 아니라 새 할 일 날짜를 비워 둡니다. */
                date: undefined,
              })
            }
            className="btn-primary inline-flex h-8 items-center gap-1 whitespace-nowrap px-3 text-[calc(14px*var(--fs))]"
            title="서랍 왼쪽에서 세부 새 할 일 추가"
          >
            <PlusIcon size={12} /> 새 할 일
          </button>
        ) : null}
        {project ? (
          <button
            type="button"
            data-drawer-new-event="true"
            onClick={() => {
              setAddEventOpen(false);
              openQuickCreate({
                tab: "event",
                kind: "일정",
                category: project.category,
                projectId: project.id,
                date: todayISO(),
              });
            }}
            aria-expanded={addEventOpen}
            className={cn(
              "inline-flex h-8 items-center gap-1 whitespace-nowrap rounded-full border px-3 text-[calc(14px*var(--fs))] font-medium transition",
              addEventOpen
                ? "border-ink-900 bg-ink-900 text-white"
                : "border-paper-400 bg-white text-ink-700 hover:border-ink-400 hover:bg-paper-100 hover:text-ink-900",
            )}
            title={`${project.title} 분류(${project.category})로 오늘 일정 추가`}
          >
            <PlusIcon size={12} /> 새 일정
          </button>
        ) : null}
        {project ? (
          <button
            type="button"
            data-drawer-save-template="true"
            onClick={() => {
              const sourceTasks = tasks.filter((t) => t.kind === "할 일" && !t.trash);
              const tpl = buildTemplateFromProject({
                name: project.title,
                category: project.category,
                icon: project.icon?.kind === "emoji" ? project.icon.value : undefined,
                tasks: sourceTasks.map((t) => ({
                  title: t.title,
                  date: t.date,
                  due: t.due,
                  urgent: t.urgent,
                  important: t.important,
                })),
                anchor: "start",
              });
              const existing = loadCustomTemplates();
              saveCustomTemplates([tpl, ...existing]);
              notify(`‘${tpl.name}’ 템플릿을 저장했습니다 (${tpl.tasks.length}개 할 일)`, "success");
            }}
            className="btn-outline inline-flex h-8 items-center gap-1 whitespace-nowrap px-3 text-[calc(14px*var(--fs))]"
            title="이 프로젝트와 할 일을 재사용할 템플릿으로 저장"
          >
            템플릿 저장
          </button>
        ) : null}
      </div>
    </div>
  );

  const searchToolbar = (
    <DrawerSearchToolbar
      query={searchQuery}
      onQuery={setSearchQuery}
      filterOpen={filterPanelOpen}
      onToggleFilter={() => setFilterPanelOpen((cur) => !cur)}
      activeFilterCount={activeFilterCount}
      onResetFilters={resetDrawerFilters}
      summaryText={`결과 ${filtered.length}건 · 진행 ${filteredOpenCount} · 완료·취소 ${filteredDoneCount}`}
      selecting={sel.selecting}
      onToggleSelecting={() => (sel.selecting ? sel.exit() : sel.setSelecting(true))}
      selectedCount={sel.selectedIds.length}
      onSelectAll={sel.selectAll}
      onInvert={sel.invert}
      onClearSelection={sel.clear}
      filterPanel={
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-1">
            <span className="mr-1 w-10 flex-none text-ink-400">상태</span>
            {(["all", "미완료", "진행 중", "대기 중", "완료", "취소"] as const).map((st) => (
              <DrawerFilterChip
                key={st}
                active={statusChip === st}
                label={st === "all" ? "전체" : taskStatusLabel(st)}
                onClick={() => setStatusChip(st)}
              />
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <span className="mr-1 w-10 flex-none text-ink-400">긴급도</span>
            {([
              ["all", "전체"],
              ["ui", "긴급·중요"],
              ["i", "중요"],
              ["u", "긴급"],
              ["none", "기타"],
            ] as const).map(([val, label]) => (
              <DrawerFilterChip key={val} active={prioChip === val} label={label} onClick={() => setPrioChip(val)} />
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <span className="mr-1 w-10 flex-none text-ink-400">날짜</span>
            {([
              ["all", "전체"],
              ["today", "오늘"],
              ["overdue", "지남"],
              ["nodate", "예정 없음"],
              ["dueonly", "마감만 있음"],
            ] as const).map(([val, label]) => (
              <DrawerFilterChip key={val} active={dateChip === val} label={label} onClick={() => setDateChip(val)} />
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-1">
            <span className="mr-1 w-10 flex-none text-ink-400">잠금</span>
            {([
              ["all", "전체"],
              ["locked", "잠금만"],
              ["unlocked", "잠금 제외"],
            ] as const).map(([val, label]) => (
              <DrawerFilterChip key={val} active={lockChip === val} label={label} onClick={() => setLockChip(val)} />
            ))}
          </div>
        </div>
      }
    />
  );

  const bulkActionBar = sel.selecting ? (
    <DrawerBulkActionBar
      count={selectedTasks.length}
      onCopyTitles={copySelectedTitles}
      onDelete={() => {
        const targets = [...selectedTasks];
        void runBatch(`일괄 삭제 (${targets.length}건)`, async () => {
          for (const t of targets) await remove("projects", t.id);
        }).then(() => {
          notify(`${targets.length}건을 휴지통으로 옮겼습니다`, "success");
          sel.exit();
        });
      }}
      onCancel={sel.exit}
      tabs={[
        {
          id: "status",
          label: "상태",
          panel: (
            <div className="flex flex-wrap gap-1">
              {(["미완료", "진행 중", "완료", "취소", "대기 중"] as TaskStatus[]).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() =>
                    runBulkTaskUpdate(`상태 → ${taskStatusLabel(st)}`, (t) => ({
                      status: st,
                      doneAt: st === "완료" ? doneDateFor(t) : null,
                      cancelAt: st === "취소" ? today : null,
                    }))
                  }
                  className="rounded-md bg-white px-2 py-1 text-[calc(12px*var(--fs))] font-medium text-ink-700 ring-1 ring-paper-300 hover:bg-paper-200"
                >
                  {taskStatusLabel(st)}
                </button>
              ))}
            </div>
          ),
        },
        {
          id: "prio",
          label: "긴급도",
          panel: (
            <div className="flex flex-wrap gap-1">
              {([
                ["긴급·중요", true, true],
                ["중요", false, true],
                ["긴급", true, false],
                ["기타(해제)", false, false],
              ] as const).map(([label, urgent, important]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => runBulkTaskUpdate(`긴급도 → ${label}`, () => ({ urgent, important }))}
                  className="rounded-md bg-white px-2 py-1 text-[calc(12px*var(--fs))] font-medium text-ink-700 ring-1 ring-paper-300 hover:bg-paper-200"
                >
                  {label}
                </button>
              ))}
            </div>
          ),
        },
        {
          id: "lock",
          label: "잠금",
          panel: (
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => runBulkTaskUpdate("잠금 켜기", () => ({ hidden: true }))}
                className="rounded-md bg-white px-2 py-1 text-[calc(12px*var(--fs))] font-medium text-ink-700 ring-1 ring-paper-300 hover:bg-paper-200"
              >
                잠금 켜기
              </button>
              <button
                type="button"
                onClick={() => runBulkTaskUpdate("잠금 해제", () => ({ hidden: false }))}
                className="rounded-md bg-white px-2 py-1 text-[calc(12px*var(--fs))] font-medium text-ink-700 ring-1 ring-paper-300 hover:bg-paper-200"
              >
                잠금 해제
              </button>
            </div>
          ),
        },
        {
          id: "date",
          label: "일시",
          panel: (
            <div className="space-y-1.5 text-[calc(12px*var(--fs))]">
              <div className="flex flex-wrap gap-1">
                {([
                  ["오늘", today],
                  ["내일", addDaysISO(today, 1)],
                  ["+3일", addDaysISO(today, 3)],
                  ["다음 주", addDaysISO(today, 7)],
                ] as const).map(([label, day]) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => runBulkTaskUpdate(`예정일 → ${label}`, () => ({ date: day }))}
                    className="rounded-md bg-white px-2 py-0.5 font-medium text-ink-700 ring-1 ring-paper-300 hover:bg-paper-200"
                  >
                    {label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => runBulkTaskUpdate("날짜 비우기", () => ({ date: null, due: null, startTime: null, endTime: null }))}
                  className="rounded-md bg-white px-2 py-0.5 text-ink-500 ring-1 ring-paper-300 hover:bg-paper-200"
                >
                  날짜 비우기
                </button>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <input
                  type="date"
                  value={bulkDateInput}
                  onChange={(e) => setBulkDateInput(e.target.value)}
                  className="input h-7 w-[8.6rem] py-0 text-[calc(12px*var(--fs))]"
                  aria-label="일괄 예정일"
                />
                <button
                  type="button"
                  disabled={!bulkDateInput}
                  onClick={() => runBulkTaskUpdate(`예정일 → ${bulkDateInput}`, () => ({ date: bulkDateInput }))}
                  className="rounded-md bg-ink-900 px-2 py-1 font-medium text-white disabled:opacity-40"
                >
                  예정일 적용
                </button>
                <input
                  type="date"
                  value={bulkDueInput}
                  onChange={(e) => setBulkDueInput(e.target.value)}
                  className="input h-7 w-[8.6rem] py-0 text-[calc(12px*var(--fs))]"
                  aria-label="일괄 마감일"
                />
                <button
                  type="button"
                  disabled={!bulkDueInput}
                  onClick={() => runBulkTaskUpdate(`마감일 → ${bulkDueInput}`, () => ({ due: bulkDueInput }))}
                  className="rounded-md bg-ink-900 px-2 py-1 font-medium text-white disabled:opacity-40"
                >
                  마감일 적용
                </button>
              </div>
            </div>
          ),
        },
        {
          id: "move",
          label: "이동",
          panel: (
            <div className="space-y-1.5 text-[calc(12px*var(--fs))]">
              <div className="flex flex-wrap gap-1">
                <button
                  type="button"
                  onClick={() => runBulkTaskUpdate("Inbox로 이동", () => ({ projectIds: [] }))}
                  className="rounded-md bg-white px-2 py-0.5 font-medium text-ink-700 ring-1 ring-paper-300 hover:bg-paper-200"
                >
                  Inbox
                </button>
                {data.projects
                  .filter((p) => p.kind === "프로젝트" && !p.trash && !p.history && p.id !== project?.id)
                  .map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => runBulkTaskUpdate(`${p.title}로 이동`, () => ({ projectIds: [p.id], category: p.category }))}
                      className="rounded-md bg-white px-2 py-0.5 font-medium text-ink-700 ring-1 ring-paper-300 hover:bg-paper-200"
                    >
                      {p.title}
                    </button>
                  ))}
              </div>
              <div className="flex flex-wrap gap-1 border-t border-paper-200 pt-1.5">
                <span className="mr-1 text-ink-400">분류:</span>
                {categories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => runBulkTaskUpdate(`분류 → ${cat}`, () => ({ category: cat }))}
                    className="rounded-md bg-white px-2 py-0.5 text-ink-600 ring-1 ring-paper-300 hover:bg-paper-200"
                  >
                    {cat}
                  </button>
                ))}
              </div>
            </div>
          ),
        },
        {
          id: "clone",
          label: "복제",
          panel: (
            <button
              type="button"
              onClick={() => {
                const targets = [...selectedTasks];
                void runBatch(`일정으로 복제 (${targets.length}건)`, async () => {
                  for (const t of targets) {
                    await create("calendar", {
                      title: t.title,
                      kind: "일정",
                      category: t.category,
                      date: t.date || t.due || today,
                      startTime: t.startTime || null,
                      endTime: t.endTime || null,
                      allDay: !t.startTime,
                      memo: t.memo,
                      memoRich: t.memoRich,
                      projectIds: t.projectIds,
                    });
                  }
                }).then(() => notify(`${targets.length}건을 일정으로 복제했습니다`, "success"));
              }}
              className="rounded-md bg-white px-2.5 py-1 text-[calc(12px*var(--fs))] font-medium text-ink-700 ring-1 ring-paper-300 hover:bg-paper-200"
            >
              선택 항목을 일정으로 복제
            </button>
          ),
        },
      ]}
    />
  ) : null;

  const listBlock =
    filtered.length === 0 ? (
      <div className="space-y-2">
        {searchToolbar}
        <EmptyState
          title={searchQuery || activeFilterCount > 0 ? "조건에 맞는 할 일이 없습니다" : "아직 할 일이 없습니다"}
          description={
            searchQuery || activeFilterCount > 0
              ? "검색어나 필터 조건을 지워 보세요."
              : isIndex
                ? "아래 칸에 적고 Enter를 누르면 Inbox에 바로 담깁니다."
                : "아래 칸에 적고 Enter를 누르면 이 프로젝트에 바로 담깁니다."
          }
          icon={<PlusIcon size={20} />}
        />
      </div>
    ) : (
      <div className="space-y-2">
        {searchToolbar}
        <ul className="divide-y divide-paper-300/40">
          {filtered.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              /* A105: 프로젝트 서랍에서는 프로젝트와 같은 분류 배지를 숨깁니다(다를 때만 표시). index 서랍은 그대로. */
              hideCategory={!isIndex && !!project && task.category === project.category}
              className={cn(moveFor === task.id && "z-20 bg-white", sel.selecting && sel.selected.has(task.id) && "bg-paper-100/80")}
              selectSlot={
                sel.selecting ? (
                  <DrawerSelectCheckbox
                    checked={sel.selected.has(task.id)}
                    label={task.title}
                    onClick={(shiftKey) => sel.toggle(task.id, shiftKey)}
                  />
                ) : undefined
              }
              dropAttrs={{ "data-drop-zone": "drawer-task", "data-drop-task": task.id }}
              onPointerDragStart={sel.selecting ? undefined : (event) => startTaskDrag(event, task)}
              onContextMenu={(event) => {
                event.preventDefault();
                setMoveFor(null);
                setCtxMenu({ task, x: event.clientX, y: event.clientY });
              }}
              onOpen={() => (sel.selecting ? sel.toggle(task.id) : onOpenTask(task.id))}
              onToggle={() => toggle(task)}
              onMoveDate={(date) => {
                /* A122: 밀린 할 일 원탭 미루기 — 날짜가 있으면 그 날짜를, 마감일이 있으면 마감일을 옮깁니다. */
                const patch: Record<string, unknown> = {};
                if (task.date) patch.date = date;
                if (task.due) patch.due = date;
                if (!task.date && !task.due) patch.date = date;
                void update("projects", task.id, patch);
              }}
              trailing={
                sel.selecting ? undefined : (
                  <button
                    type="button"
                    data-task-move={task.id}
                    aria-label={`${task.title} 이동`}
                    title="다른 프로젝트·Inbox 로 옮기기"
                    onClick={() => setMoveFor((current) => (current === task.id ? null : task.id))}
                    className={cn(
                      "flex h-6 flex-none items-center gap-0.5 rounded-full px-1.5 text-[calc(12.5px*var(--fs))] transition",
                      moveFor === task.id ? "bg-ink-900 text-white" : "text-ink-400 hover:bg-paper-200 hover:text-ink-800",
                    )}
                  >
                    <MoveIcon size={11} /> 이동
                  </button>
                )
              }
            />
          ))}
        </ul>
        {bulkActionBar}
      </div>
    );

  /** A45: 연필 옆 `이동` 이 여는 프로젝트 목록 — 한 번 탭으로 확실하게 옮깁니다. */
  const moveMenu = moveFor ? (
    <div
      data-task-move-menu={moveFor}
      role="menu"
      aria-label="옮길 곳 고르기"
      className="fixed inset-x-3 bottom-[calc(4.6rem+env(safe-area-inset-bottom))] z-50 max-h-[60vh] overflow-y-auto rounded-2xl border border-paper-300 bg-white p-1.5 shadow-lift sm:absolute sm:inset-x-auto sm:bottom-auto sm:right-0 sm:top-full sm:mt-1 sm:w-56"
    >
      <p className="px-2 py-1 text-[calc(12.5px*var(--fs))] text-ink-400">옮길 곳</p>
      {[
        { id: null as string | null, label: "index (분류 없음)" },
        ...data.projects
          .filter((item) => item.kind === "프로젝트" && !item.trash)
          .map((item) => ({ id: item.id as string | null, label: item.title })),
      ].map((option) => {
        const task = data.projects.find((item) => item.id === moveFor) ?? null;
        const active = option.id ? (task?.projectIds ?? []).includes(option.id) : (task?.projectIds ?? []).length === 0;
        return (
          <button
            key={option.id ?? "index"}
            type="button"
            role="menuitem"
            data-move-target={option.id ?? "index"}
            onClick={() => {
              moveTaskTo(task ?? undefined, option.id);
              setMoveFor(null);
            }}
            className={cn(
              "flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-[calc(14px*var(--fs))] transition",
              active ? "bg-paper-200 text-ink-900" : "text-ink-700 hover:bg-paper-100",
            )}
          >
            {option.id ? <span className="h-2 w-2 flex-none rounded-full bg-sage-400" /> : <InboxIcon size={12} />}
            <span className="min-w-0 flex-1 truncate">{option.label}</span>
            {active ? <CheckIcon size={11} className="flex-none text-ink-500" /> : null}
          </button>
        );
      })}
      <button
        type="button"
        onClick={() => setMoveFor(null)}
        className="mt-0.5 w-full rounded-lg px-2 py-1 text-center text-[calc(13px*var(--fs))] text-ink-400 hover:bg-paper-100"
      >
        닫기
      </button>
    </div>
  ) : null;

  const addForm = (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void addTask();
      }}
      className="flex items-center gap-2 rounded-xl border border-paper-300 bg-paper-50/60 px-2 py-0.5"
    >
      <PlusIcon size={13} className="flex-none text-ink-400" />
      <input
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        placeholder="할 일을 적고 Enter"
        aria-label={isIndex ? "index 에 할 일 추가" : "이 프로젝트에 할 일 추가"}
        className="min-w-0 flex-1 border-none bg-transparent px-1 py-1 text-[calc(15px*var(--fs))] outline-none placeholder:text-ink-400"
      />
      <button type="submit" disabled={!draft.trim() || busy} className="btn-primary btn-xs flex-none whitespace-nowrap">
        추가
      </button>
    </form>
  );

  return (
    <Drawer
      open={!!project || isIndex}
      onClose={onClose}
      rootRef={rootRef}
      hidden={dragHidden}
      title={
        project ? (
          <span className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setIconOpen((open) => !open)}
              className="flex h-7 w-7 flex-none items-center justify-center overflow-hidden rounded-lg bg-paper-200 text-[calc(16px*var(--fs))] transition hover:bg-paper-300"
              aria-label="프로젝트 아이콘 바꾸기"
              title="아이콘 바꾸기"
            >
              <ProjectIcon icon={project.icon} seed={project.id} category={project.category} className="h-full w-full" />
            </button>
            <span className="min-w-0 flex-1 truncate">{project.title}</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setDrawerView((cur) => (cur === "list" ? "week" : "list"));
              }}
              className={cn(
                "flex-none whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[calc(11.5px*var(--fs))] font-semibold transition",
                drawerView !== "list"
                  ? "border-blue-600 bg-blue-600 text-white"
                  : "border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100",
              )}
            >
              {drawerView === "list" ? "📅 캘린더로 보기" : "목록으로"}
            </button>
          </span>
        ) : isIndex ? (
          <span className="flex items-center gap-2" data-index-drawer-title="true">
            <span className="flex h-7 w-7 flex-none items-center justify-center rounded-lg bg-paper-200 text-ink-500">
              <InboxIcon size={14} />
            </span>
            <span className="min-w-0 flex-1 truncate">index</span>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setDrawerView((cur) => (cur === "list" ? "week" : "list"));
              }}
              className={cn(
                "flex-none whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[calc(11.5px*var(--fs))] font-semibold transition",
                drawerView !== "list"
                  ? "border-blue-600 bg-blue-600 text-white"
                  : "border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100",
              )}
            >
              {drawerView === "list" ? "📅 캘린더로 보기" : "목록으로"}
            </button>
          </span>
        ) : (
          ""
        )
      }
      subtitle={project ? `${project.category} · ${taskStatusLabel(project.status)}` : isIndex ? "아직 분류되지 않은 할 일" : ""}
      width={drawerView === "list" ? "lg" : "wide"}
      showBackdrop={showBackdrop}
      footer={
        project ? (
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                void remove("projects", project.id);
                onClose();
              }}
              className="trash-btn btn-ghost btn-xs flex items-center gap-1 text-rose-500 hover:bg-rose-50"
            >
              <TrashIcon size={12} /> 삭제
            </button>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={toggleProjectHistory}
                className={cn("btn-ghost btn-xs", project.history && "text-ink-900")}
                aria-pressed={!!project.history}
                data-project-history-toggle="true"
              >
                {project.history ? "기록에서 꺼내기" : "기록으로 보내기"}
              </button>
              <button type="button" onClick={() => onEditProject(project.id)} className="btn-outline btn-xs">
                프로젝트 수정
              </button>
              <button type="button" onClick={onClose} className="btn-primary btn-xs">
                닫기
              </button>
            </div>
          </div>
        ) : isIndex ? (
          // A38: index 는 프로젝트가 아니라서 삭제·히스토리·수정 없이 닫기만 둡니다.
          <div className="flex justify-end">
            <button type="button" onClick={onClose} className="btn-primary btn-xs">
              닫기
            </button>
          </div>
        ) : null
      }
    >
      {project && drawerView !== "list" ? (
        <ProjectCalendarPanel
          project={project}
          tasks={tasks}
          mode={drawerView}
          onModeChange={setDrawerView}
          onOpenTask={onOpenTask}
          onToggleTask={toggle}
        />
      ) : project ? (
        <div className="space-y-4">
          {/* 프로젝트 색 — 자동 배정된 파스텔을 직접 바꿀 수 있습니다. */}
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[calc(13.5px*var(--fs))] text-ink-400">색</span>
            {PASTELS.map((pastel) => {
              const active = chosenOf(project.id) === pastel.key;
              return (
                <button
                  key={pastel.key}
                  type="button"
                  data-project-color={pastel.key}
                  onClick={() => setColor(project.id, pastel.key)}
                  aria-label={pastel.label}
                  aria-pressed={active}
                  title={pastel.label}
                  className={cn(
                    "h-6 w-6 rounded-full border border-black/10 transition",
                    pastel.dot,
                    active ? "ring-2 ring-ink-900 ring-offset-1" : "hover:scale-110",
                  )}
                />
              );
            })}
            <button
              type="button"
              onClick={() => setColor(project.id, null)}
              className="ml-1 rounded-full bg-paper-200 px-2 py-[2px] text-[calc(12.5px*var(--fs))] text-ink-500 transition hover:bg-paper-300"
            >
              자동
            </button>
            <span className="text-[calc(12.5px*var(--fs))] text-ink-400">{pastelOf(project.id).label}</span>
          </div>

          <div className="flex items-center gap-2 rounded-xl bg-paper-100/70 px-3 py-1.5 text-[calc(13px*var(--fs))]">
            <span className="flex-none font-semibold text-ink-500">설명</span>
            <div className="min-w-0 flex-1">
              <InlineSubtitle
                cardKey={`p:${project.id}`}
                fallback=""
                className="text-[calc(13px*var(--fs))] text-ink-700"
              />
            </div>
          </div>

          {project.memo ? (
            <p className="rounded-xl bg-paper-100/70 px-3 py-2 text-[calc(15px*var(--fs))] leading-relaxed text-ink-600">
              <RichText spans={project.memoRich} value={project.memo} />
            </p>
          ) : null}

          {progressBlock}

          {filterBlock}

          {/* A16: 분류를 이 화면에서 바로 바꾸고, 없으면 새로 만듭니다. */}
          <div className="flex flex-wrap items-center gap-1">
            {categories.map((category) => (
              <button
                key={category}
                type="button"
                onClick={() => void update("projects", project.id, { category })}
                className={cn(
                  "rounded-full px-2 py-[2px] text-[calc(13.5px*var(--fs))] font-medium transition",
                  project.category === category ? "bg-ink-900 text-white" : "bg-paper-200 text-ink-500 hover:bg-paper-300/80 hover:text-ink-800",
                )}
                aria-pressed={project.category === category}
              >
                {category}
              </button>
            ))}
            {newCategory === null ? (
              <button
                type="button"
                onClick={() => setNewCategory("")}
                aria-label="분류 새로 추가"
                className="inline-flex h-6 items-center gap-0.5 rounded-full border border-dashed border-paper-400 px-2 text-[calc(13px*var(--fs))] text-ink-500 transition hover:border-ink-500 hover:text-ink-900"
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
                    const name = newCategory.trim();
                    setNewCategory(null);
                    if (!name) return;
                    addCategory(name);
                    void update("projects", project.id, { category: name });
                  }
                  if (event.key === "Escape") setNewCategory(null);
                }}
                onBlur={() => setNewCategory(null)}
                placeholder="새 분류 이름"
                aria-label="새 분류 이름"
                className="input h-6 w-[7rem] py-0 text-[calc(13.5px*var(--fs))]"
              />
            )}
          </div>

          {iconOpen ? (
            <div className="rounded-xl border border-paper-300 px-2 py-1.5">
              <ProjectIconPicker
                value={project.icon ?? null}
                onChange={(next) => void update("projects", project.id, { icon: next })}
                seed={project.id}
                category={project.category}
              />
            </div>
          ) : null}

          {/* A16: 프로젝트 수정 창에 들어가지 않고 바로 바꾸는 속성들 */}
          <div className="space-y-1.5 rounded-xl border border-paper-300/80 bg-paper-50/60 px-2.5 py-2">
            <div className="flex flex-wrap items-center gap-1">
              <span className="mr-1 text-[calc(13px*var(--fs))] text-ink-400">표시</span>
              {/* A41 → A119: 숨김은 글자 붙은 자물쇠 알약으로 통일(서랍의 눈 아이콘 제거) */}
              <HiddenToggle
                data-project-flag="hidden"
                pressed={project.hidden}
                onClick={() => void update("projects", project.id, { hidden: !project.hidden })}
                size="sm"
                className="px-2 py-[2px] text-[calc(13px*var(--fs))]"
                title={
                  project.hidden
                    ? "숨김 켜짐 — 누르면 다시 보입니다"
                    : "숨김 — 자물쇠를 켜면 이 프로젝트와 하위 할 일·일정이 가려집니다"
                }
              />
              <button
                type="button"
                data-project-flag="history"
                onClick={toggleProjectHistory}
                className={cn(
                  "rounded-full px-2 py-[2px] text-[calc(13px*var(--fs))] font-medium transition",
                  project.history ? "bg-ink-900 text-white" : "bg-white text-ink-500 ring-1 ring-paper-300 hover:text-ink-800",
                )}
                aria-pressed={project.history}
              >
                기록
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[calc(13px*var(--fs))] text-ink-400">진행일</span>
              <span className="relative inline-flex items-center">
                <input
                  type="date"
                  value={project.date ?? ""}
                  onChange={(event) => void update("projects", project.id, { date: event.target.value || null })}
                  className="input h-7 w-[8.4rem] py-0 pr-6 text-[calc(13px*var(--fs))]"
                  aria-label="프로젝트 진행일"
                />
                {project.date ? (
                  <button
                    type="button"
                    data-project-clear="date"
                    aria-label="프로젝트 진행일 비우기"
                    title="진행일 비우기"
                    onClick={() => void update("projects", project.id, { date: null })}
                    className="absolute right-0.5 flex h-5 w-5 items-center justify-center rounded-full text-[calc(14px*var(--fs))] leading-none text-ink-400 transition hover:bg-paper-200 hover:text-rose-500"
                  >
                    ×
                  </button>
                ) : null}
              </span>
              <span className="text-[calc(13px*var(--fs))] text-ink-400">마감일</span>
              <span className="relative inline-flex items-center">
                <input
                  type="date"
                  value={project.due ?? ""}
                  onChange={(event) => void update("projects", project.id, { due: event.target.value || null })}
                  className="input h-7 w-[8.4rem] py-0 pr-6 text-[calc(13px*var(--fs))]"
                  aria-label="프로젝트 마감일"
                />
                {project.due ? (
                  <button
                    type="button"
                    data-project-clear="due"
                    aria-label="프로젝트 마감일 비우기"
                    title="마감일 비우기"
                    onClick={() => void update("projects", project.id, { due: null })}
                    className="absolute right-0.5 flex h-5 w-5 items-center justify-center rounded-full text-[calc(14px*var(--fs))] leading-none text-ink-400 transition hover:bg-paper-200 hover:text-rose-500"
                  >
                    ×
                  </button>
                ) : null}
              </span>
            </div>
          </div>

          {/* A147: 마감일은 있고 예정일이 비어 있는 기존 할 일을 한 번에 채우기 */}
          {(() => {
            const missingDate = tasks.filter((t) => !t.date && Boolean(t.due));
            if (missingDate.length === 0) return null;
            return (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-[calc(12.5px*var(--fs))] text-amber-800">
                <span>예정일 빈 할 일 {missingDate.length}건(마감일만 있음)</span>
                <button
                  type="button"
                  onClick={() => {
                    missingDate.forEach((t) => {
                      if (t.due) void update("projects", t.id, { date: t.due }, { silent: true });
                    });
                    notify(`예정일 빈 할 일 ${missingDate.length}건을 마감일로 채웠습니다`, "success");
                  }}
                  className="rounded-md bg-amber-600 px-2 py-0.5 text-[calc(12px*var(--fs))] font-medium text-white transition hover:bg-amber-700"
                >
                  마감일로 채우기
                </button>
              </div>
            );
          })()}

          {listBlock}

          {addForm}

          {tasks.length > 0 && tasks.every((task) => task.status === "완료") ? (
            <p className="flex items-center gap-1 text-[calc(14px*var(--fs))] text-sage-500">
              <CheckIcon size={12} /> 모든 할 일을 마쳤습니다.
            </p>
          ) : null}

          {moveMenu}
        </div>
      ) : isIndex && drawerView !== "list" ? (
        <ProjectCalendarPanel
          project={null}
          tasks={tasks}
          mode={drawerView}
          onModeChange={setDrawerView}
          onOpenTask={onOpenTask}
          onToggleTask={toggle}
        />
      ) : isIndex ? (
        /* A38: index 서랍 — 분류되지 않은 할 일의 지난 기록까지 한 화면에서 봅니다. */
        <div className="space-y-4" data-index-drawer="true">
          {progressBlock}

          {filterBlock}

          {/* A147: 마감일은 있고 예정일이 비어 있는 기존 할 일을 한 번에 채우기 */}
          {(() => {
            const missingDate = tasks.filter((t) => !t.date && Boolean(t.due));
            if (missingDate.length === 0) return null;
            return (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50/70 px-2.5 py-1.5 text-[calc(12.5px*var(--fs))] text-amber-800">
                <span>예정일 빈 할 일 {missingDate.length}건(마감일만 있음)</span>
                <button
                  type="button"
                  onClick={() => {
                    missingDate.forEach((t) => {
                      if (t.due) void update("projects", t.id, { date: t.due }, { silent: true });
                    });
                    notify(`예정일 빈 할 일 ${missingDate.length}건을 마감일로 채웠습니다`, "success");
                  }}
                  className="rounded-md bg-amber-600 px-2 py-0.5 text-[calc(12px*var(--fs))] font-medium text-white transition hover:bg-amber-700"
                >
                  마감일로 채우기
                </button>
              </div>
            );
          })()}

          {listBlock}

          {addForm}

          <p className="text-[calc(13.5px*var(--fs))] leading-relaxed text-ink-400">
            여기서 담은 할 일은 프로젝트 없이 index 에 남습니다. 카드로 끌어 프로젝트에 옮길 수 있습니다.
          </p>

          {tasks.length > 0 && tasks.every((task) => task.status === "완료") ? (
            <p className="flex items-center gap-1 text-[calc(14px*var(--fs))] text-sage-500">
              <CheckIcon size={12} /> 모든 할 일을 마쳤습니다.
            </p>
          ) : null}

          {moveMenu}
        </div>
      ) : null}
      <TaskContextMenu
        state={ctxMenu}
        onClose={() => setCtxMenu(null)}
        onQuickCopy={(task) => void quickCopyTask(task)}
        onEditCopy={editCopyTask}
        onSetStatus={(task, status) => {
          void update("projects", task.id, {
            status,
            doneAt: status === "완료" ? doneDateFor(task) : null,
            cancelAt: status === "취소" ? todayISO() : null,
          });
        }}
        onMoveDate={(task, date) => void update("projects", task.id, { date })}
        onDelete={(task) => void remove("projects", task.id)}
      />
    </Drawer>
  );
}
