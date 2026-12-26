"use client";

import { useState } from "react";
import { useData } from "@/state/store";
import { useCategoryOptions } from "@/state/categories";
import { useUi } from "@/state/ui";
import { Modal } from "@/components/common/primitives";
import { HiddenToggle } from "@/components/common/HiddenToggle";
import { EditorFooter, ErrorNote } from "@/components/editors/shared";
import { SheetBar, SheetHeaderRow, SheetTitleInput } from "@/components/editors/entry-sheet";
import { ENTRY_THEME } from "@/components/editors/entry-theme";
import { ProjectIconPicker } from "@/components/common/ProjectIcon";
import { todayISO } from "@/lib/date";
import type { ItemIcon, TaskCategory } from "@/lib/types";

/**
 * A118: 새 프로젝트 만들기 전용 A116 모달.
 * 기존 `TaskEditor` 가 맡던 프로젝트 자체 생성(+ new) 경로를 그대로 이어받습니다.
 */
export function ProjectCreateModal({
  open,
  draft,
  onClose,
}: {
  open: boolean;
  draft?: { category?: TaskCategory; title?: string };
  onClose: () => void;
}) {
  if (!open) return null;
  return <ProjectCreateModalInner key={`${draft?.category ?? ""}-${draft?.title ?? ""}`} draft={draft} onClose={onClose} />;
}

function ProjectCreateModalInner({
  draft,
  onClose,
}: {
  draft?: { category?: TaskCategory; title?: string };
  onClose: () => void;
}) {
  const { create } = useData();
  const { notify } = useUi();
  const categories = useCategoryOptions();
  const theme = ENTRY_THEME.task;
  const [title, setTitle] = useState(draft?.title ?? "");
  const [category, setCategory] = useState<string>(draft?.category ?? "개인");
  const [icon, setIcon] = useState<ItemIcon | null>(null);
  const [hidden, setHidden] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (): Promise<boolean> => {
    const clean = title.trim();
    if (!clean) {
      setError("프로젝트 이름을 입력해 주세요.");
      return false;
    }
    const created = await create("projects", {
      title: clean,
      kind: "프로젝트",
      category,
      status: "미완료",
      date: todayISO(),
      hidden,
      icon,
    });
    if (!created) {
      setError("저장하지 못했습니다. 잠시 후 다시 시도해 주세요.");
      return false;
    }
    notify(`‘${clean}’ 프로젝트를 만들었습니다`, "success");
    return true;
  };

  /** A126: 제목 Enter·Ctrl/⌘+Enter — `만들기` 버튼과 같은 동작. */
  const saveAndClose = (): Promise<boolean> =>
    save().then((ok) => {
      if (ok) onClose();
      return ok;
    });

  return (
    <Modal
      open
      onClose={onClose}
      hideHeader
      size="md"
      bodyClassName="!px-0 !py-0"
      footer={
        <EditorFooter
          onClose={onClose}
          onSave={() => saveAndClose()}
          saveLabel="만들기"
        />
      }
    >
      <SheetBar color={theme.bar} kind="project" />

      <div
        className="px-5 pb-5 pt-2.5"
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            void saveAndClose();
          }
        }}
      >
        <SheetHeaderRow
          onClose={onClose}
          saveLabel="새 프로젝트"
          left={
            <span
              className="inline-flex flex-none items-center rounded-lg px-2.5 py-1 text-[calc(12.5px*var(--fs))] font-bold"
              style={{ backgroundColor: theme.activeBg, color: theme.activeText }}
            >
              프로젝트
            </span>
          }
        />

        <SheetTitleInput autoFocus value={title} onChange={setTitle} onEnter={() => void saveAndClose()} placeholder="프로젝트 이름" />

        <label className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-paper-300 bg-white px-3 py-2 text-[calc(12.5px*var(--fs))]">
          <span className="flex-none whitespace-nowrap text-ink-500">분류</span>
          <select
            value={category}
            onChange={(event) => setCategory(event.target.value)}
            aria-label="분류"
            className="min-w-0 bg-transparent font-semibold text-ink-900 outline-none"
          >
            {[...new Set([category, ...categories])].map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>
        </label>

        <div className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-paper-300 bg-white px-3 py-2">
          <span className="flex-none whitespace-nowrap text-[calc(12.5px*var(--fs))] text-ink-500">아이콘</span>
          <ProjectIconPicker value={icon} onChange={setIcon} seed={title || "project"} category={category as TaskCategory} />
        </div>

        <div className="mt-2 flex items-center justify-between gap-3 rounded-xl border border-paper-300 bg-white px-3 py-2">
          <span className="min-w-0">
            <span className="block text-[calc(13px*var(--fs))] font-semibold text-ink-800">숨김</span>
            <span className="mt-0.5 block text-[calc(11px*var(--fs))] text-ink-500">
              자물쇠의 ‘숨긴 항목 가리기’를 켜면 이 프로젝트와 하위 할 일·일정이 가려집니다
            </span>
          </span>
          <HiddenToggle pressed={hidden} onClick={() => setHidden((v) => !v)} className="h-8 px-3" />
        </div>

        <ErrorNote message={error} />
      </div>
    </Modal>
  );
}
