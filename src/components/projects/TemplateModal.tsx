"use client";

import { useEffect, useMemo, useState } from "react";
import { useData } from "@/state/store";
import { useUi } from "@/state/ui";
import { useCategoryOptions } from "@/state/categories";
import { formatShort, todayISO, weekdayKo } from "@/lib/date";
import {
  BUILTIN_TEMPLATES,
  loadCustomTemplates,
  resolveTemplateTasks,
  saveCustomTemplates,
  type ProjectTemplate,
  type TemplateAnchor,
  type TemplateTaskItem,
} from "@/lib/templates";
import { cn } from "@/lib/utils";
import { PlusIcon, TrashIcon, XIcon } from "@/components/icons";

interface TemplateModalProps {
  open: boolean;
  onClose: () => void;
  defaultCategory?: string;
}

export function TemplateModal({ open, onClose, defaultCategory = "개인" }: TemplateModalProps) {
  const { create } = useData();
  const { notify } = useUi();
  const categories = useCategoryOptions();

  const [tab, setTab] = useState<"custom" | "builtin">("builtin");
  const [customTemplates, setCustomTemplates] = useState<ProjectTemplate[]>([]);
  const [selected, setSelected] = useState<ProjectTemplate | null>(null);

  const [projectTitle, setProjectTitle] = useState("");
  const [category, setCategory] = useState(defaultCategory);
  const [anchor, setAnchor] = useState<TemplateAnchor>("start");
  const [anchorDate, setAnchorDate] = useState(todayISO());
  const [tasks, setTasks] = useState<TemplateTaskItem[]>([]);
  const [newTaskTitle, setNewTaskTitle] = useState("");
  const [newTaskOffset, setNewTaskOffset] = useState("0");
  const [creating, setCreating] = useState(false);
  const [progress, setProgress] = useState({ done: 0, total: 0 });

  useEffect(() => {
    if (!open) return;
    const loaded = loadCustomTemplates();
    setCustomTemplates(loaded);
    setTab(loaded.length > 0 ? "custom" : "builtin");
    setSelected(null);
    setCreating(false);
    setProgress({ done: 0, total: 0 });
  }, [open]);

  const pickTemplate = (tpl: ProjectTemplate) => {
    setSelected(tpl);
    setProjectTitle(tpl.name);
    setCategory(categories.includes(tpl.category) ? tpl.category : defaultCategory || categories[0] || "개인");
    setAnchor(tpl.anchor);
    setAnchorDate(todayISO());
    setTasks(tpl.tasks.map((t) => ({ ...t })));
    setNewTaskTitle("");
    setNewTaskOffset(String(tpl.tasks.length > 0 ? tpl.tasks[tpl.tasks.length - 1]!.offsetDays + 1 : 0));
  };

  const resolved = useMemo(
    () => resolveTemplateTasks(tasks, anchor, anchorDate),
    [tasks, anchor, anchorDate],
  );

  const handleDeleteCustom = (id: string) => {
    const next = customTemplates.filter((t) => t.id !== id);
    setCustomTemplates(next);
    saveCustomTemplates(next);
    notify("템플릿을 삭제했습니다");
  };

  const handleAddTaskRow = () => {
    const title = newTaskTitle.trim();
    if (!title) return;
    const offset = Math.max(0, Number.parseInt(newTaskOffset, 10) || 0);
    setTasks((prev) => [
      ...prev,
      { id: `row-${Date.now()}-${prev.length}`, title, offsetDays: offset },
    ]);
    setNewTaskTitle("");
    setNewTaskOffset(String(offset + 1));
  };

  const handleCreateFromTemplate = async () => {
    if (creating || !projectTitle.trim()) return;
    setCreating(true);
    const items = resolved.filter((item) => item.title.trim().length > 0);
    setProgress({ done: 0, total: items.length + 1 });
    try {
      const createdProject = await create("projects", {
        title: projectTitle.trim(),
        kind: "프로젝트",
        category,
        status: "미완료",
        date: items[0]?.date ?? anchorDate,
        due: items[items.length - 1]?.date ?? anchorDate,
        ...(selected?.icon ? { icon: { kind: "emoji" as const, value: selected.icon } } : {}),
      });
      if (!createdProject) {
        notify("프로젝트 생성에 실패했습니다", "error");
        return;
      }
      setProgress({ done: 1, total: items.length + 1 });
      for (let i = 0; i < items.length; i += 1) {
        const item = items[i]!;
        await create("projects", {
          title: item.title.trim(),
          kind: "할 일",
          category,
          status: "미완료",
          date: item.date,
          due: item.date,
          projectIds: [createdProject.id],
          ...(item.urgent ? { urgent: true } : {}),
          ...(item.important ? { important: true } : {}),
        });
        setProgress({ done: i + 2, total: items.length + 1 });
        await new Promise((resolve) => setTimeout(resolve, 110));
      }
      notify(`‘${createdProject.title}’와 할 일 ${items.length}개를 만들었습니다`, "success");
      onClose();
    } finally {
      setCreating(false);
    }
  };

  if (!open) return null;

  const list = tab === "custom" ? customTemplates : BUILTIN_TEMPLATES;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/30 p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label="프로젝트 템플릿"
      onClick={(e) => {
        if (e.target === e.currentTarget && !creating) onClose();
      }}
    >
      <div className="flex h-[min(74dvh,540px)] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-paper-300 bg-white shadow-lift">
        <header className="flex items-center justify-between border-b border-paper-200 px-4 py-3">
          <div className="flex items-center gap-2">
            {selected ? (
              <button
                type="button"
                disabled={creating}
                onClick={() => setSelected(null)}
                className="rounded-full bg-paper-200 px-2.5 py-0.5 text-[calc(12px*var(--fs))] font-medium text-ink-600 hover:bg-paper-300/70"
              >
                ← 목록
              </button>
            ) : null}
            <h2 className="text-[calc(15px*var(--fs))] font-semibold text-ink-900">
              {selected ? "템플릿으로 만들기" : "프로젝트 템플릿"}
            </h2>
          </div>
          <button
            type="button"
            disabled={creating}
            onClick={onClose}
            aria-label="닫기"
            className="icon-btn h-7 w-7"
          >
            <XIcon size={15} />
          </button>
        </header>

        {!selected ? (
          <div className="flex min-h-0 flex-1 flex-col p-4">
            <div className="mb-3 inline-flex self-start rounded-full bg-paper-200 p-0.5">
              <button
                type="button"
                onClick={() => setTab("custom")}
                className={cn(
                  "rounded-full px-3 py-1 text-[calc(13px*var(--fs))] font-medium transition",
                  tab === "custom" ? "bg-white text-ink-900 shadow-sm" : "text-ink-500 hover:text-ink-800",
                )}
              >
                내 템플릿 {customTemplates.length}
              </button>
              <button
                type="button"
                onClick={() => setTab("builtin")}
                className={cn(
                  "rounded-full px-3 py-1 text-[calc(13px*var(--fs))] font-medium transition",
                  tab === "builtin" ? "bg-white text-ink-900 shadow-sm" : "text-ink-500 hover:text-ink-800",
                )}
              >
                기본 제공 {BUILTIN_TEMPLATES.length}
              </button>
            </div>

            {list.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-paper-300 px-4 py-8 text-center">
                <p className="text-[calc(14px*var(--fs))] font-medium text-ink-600">저장한 템플릿이 없습니다.</p>
                <p className="mt-1 text-[calc(12.5px*var(--fs))] text-ink-400">
                  프로젝트 카드를 열어 상단 ‘템플릿으로 저장’을 누르면 여기에 모입니다.
                </p>
                <button
                  type="button"
                  onClick={() => setTab("builtin")}
                  className="btn-ghost btn-xs mt-3"
                >
                  기본 제공 보기
                </button>
              </div>
            ) : (
              <ul className="space-y-2 overflow-y-auto pr-0.5">
                {list.map((tpl) => {
                  const maxOffset = tpl.tasks.reduce((m, t) => Math.max(m, t.offsetDays), 0);
                  return (
                    <li
                      key={tpl.id}
                      className="flex items-center gap-2 rounded-2xl border border-paper-300 bg-paper-50/70 p-3 transition hover:border-ink-400 hover:bg-white"
                    >
                      <button
                        type="button"
                        onClick={() => pickTemplate(tpl)}
                        className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
                      >
                        <span className="flex h-8 w-8 flex-none items-center justify-center rounded-xl bg-white text-[calc(16px*var(--fs))] shadow-sm">
                          {tpl.icon || "📋"}
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-[calc(14.5px*var(--fs))] font-semibold text-ink-900">{tpl.name}</span>
                            <span className="rounded-full bg-paper-200 px-1.5 py-[1px] text-[calc(11px*var(--fs))] text-ink-600">
                              {tpl.category}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[calc(12px*var(--fs))] text-ink-500">
                            할 일 {tpl.tasks.length}개 · {tpl.anchor === "end" ? "마감일" : "시작일"} 기준 · {maxOffset + 1}일 코스
                          </p>
                        </div>
                      </button>
                      {!tpl.builtin ? (
                        <button
                          type="button"
                          onClick={() => handleDeleteCustom(tpl.id)}
                          aria-label={`${tpl.name} 템플릿 삭제`}
                          className="icon-btn h-7 w-7 flex-none text-ink-400 hover:text-rose-600"
                        >
                          <TrashIcon size={13} />
                        </button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="block sm:col-span-2">
                <span className="mb-1 block text-[calc(12px*var(--fs))] font-medium text-ink-500">프로젝트 이름</span>
                <input
                  value={projectTitle}
                  onChange={(e) => setProjectTitle(e.target.value)}
                  className="input h-9 w-full text-[calc(14px*var(--fs))]"
                  placeholder="예: 12월 체험단 OO식당"
                />
              </label>

              <label className="block">
                <span className="mb-1 block text-[calc(12px*var(--fs))] font-medium text-ink-500">분류</span>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="input h-9 w-full text-[calc(13.5px*var(--fs))]"
                >
                  {categories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-[calc(12px*var(--fs))] font-medium text-ink-500">날짜 기준</span>
                <div className="flex h-9 items-center gap-1 rounded-xl border border-paper-300 bg-paper-100 p-0.5">
                  <button
                    type="button"
                    onClick={() => setAnchor("start")}
                    className={cn(
                      "flex-1 rounded-lg py-1 text-[calc(12.5px*var(--fs))] font-medium transition",
                      anchor === "start" ? "bg-white text-ink-900 shadow-sm" : "text-ink-500",
                    )}
                  >
                    시작일
                  </button>
                  <button
                    type="button"
                    onClick={() => setAnchor("end")}
                    className={cn(
                      "flex-1 rounded-lg py-1 text-[calc(12.5px*var(--fs))] font-medium transition",
                      anchor === "end" ? "bg-white text-ink-900 shadow-sm" : "text-ink-500",
                    )}
                  >
                    마감일
                  </button>
                </div>
              </label>

              <label className="block sm:col-span-2">
                <span className="mb-1 block text-[calc(12px*var(--fs))] font-medium text-ink-500">
                  {anchor === "end" ? "마감일" : "시작일"}
                </span>
                <input
                  type="date"
                  value={anchorDate}
                  onChange={(e) => setAnchorDate(e.target.value)}
                  className="input h-9 w-full text-[calc(13.5px*var(--fs))] tabular-nums"
                />
              </label>
            </div>

            <div className="border-t border-paper-200 pt-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[calc(12.5px*var(--fs))] font-semibold text-ink-700">
                  만들어질 할 일 ({resolved.length}개)
                </span>
                <span className="text-[calc(11.5px*var(--fs))] text-ink-400">
                  {anchor === "end" ? "마감일에서 거꾸로 계산" : "시작일에서 차례로 계산"}
                </span>
              </div>
              <ul className="divide-y divide-paper-200 rounded-xl border border-paper-200 bg-paper-50/40 px-2.5">
                {resolved.map((item) => (
                  <li key={item.id} className="flex items-center gap-2 py-2">
                    <span className="w-[62px] flex-none whitespace-nowrap text-[calc(12px*var(--fs))] font-medium tabular-nums text-ink-500">
                      {formatShort(item.date)}({weekdayKo(item.date)})
                    </span>
                    <input
                      value={item.title}
                      onChange={(e) =>
                        setTasks((prev) =>
                          prev.map((row) => (row.id === item.id ? { ...row, title: e.target.value } : row)),
                        )
                      }
                      className="min-w-0 flex-1 rounded bg-transparent px-1 py-0.5 text-[calc(13.5px*var(--fs))] text-ink-800 outline-none focus:bg-white focus:ring-1 focus:ring-paper-400"
                    />
                    <button
                      type="button"
                      onClick={() => setTasks((prev) => prev.filter((row) => row.id !== item.id))}
                      aria-label="할 일 빼기"
                      className="icon-btn h-6 w-6 flex-none text-ink-300 hover:text-rose-500"
                    >
                      <XIcon size={12} />
                    </button>
                  </li>
                ))}
              </ul>

              <div className="mt-2 flex items-center gap-1.5">
                <input
                  type="number"
                  min={0}
                  value={newTaskOffset}
                  onChange={(e) => setNewTaskOffset(e.target.value)}
                  className="input h-8 w-16 text-center text-[calc(12.5px*var(--fs))] tabular-nums"
                  title="시작일 기준 +며칠"
                  aria-label="상대 일수"
                />
                <input
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddTaskRow();
                    }
                  }}
                  placeholder="+ 할 일 추가 (Enter)"
                  className="input h-8 min-w-0 flex-1 text-[calc(13px*var(--fs))]"
                />
                <button
                  type="button"
                  onClick={handleAddTaskRow}
                  className="btn-ghost btn-xs h-8 px-2"
                  aria-label="추가"
                >
                  <PlusIcon size={13} />
                </button>
              </div>
            </div>

            {creating ? (
              <div className="rounded-xl bg-paper-100 p-2.5">
                <div className="mb-1 flex justify-between text-[calc(12px*var(--fs))] text-ink-600">
                  <span>프로젝트와 할 일 생성 중…</span>
                  <span className="tabular-nums">
                    {progress.done} / {progress.total}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-paper-200">
                  <div
                    className="h-full rounded-full bg-ink-900 transition-all"
                    style={{ width: `${progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0}%` }}
                  />
                </div>
              </div>
            ) : null}

            <footer className="mt-auto flex items-center justify-end gap-2 border-t border-paper-200 pt-3">
              <button type="button" disabled={creating} onClick={onClose} className="btn-ghost btn-sm">
                취소
              </button>
              <button
                type="button"
                disabled={creating || !projectTitle.trim()}
                onClick={() => void handleCreateFromTemplate()}
                className="btn-primary btn-sm"
              >
                {creating ? "만드는 중…" : `만들기 (${resolved.length}개)`}
              </button>
            </footer>
          </div>
        )}
      </div>
    </div>
  );
}
