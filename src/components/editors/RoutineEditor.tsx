"use client";

import { useRef, useState } from "react";
import { useData } from "@/state/store";
import { useSettings } from "@/state/settings";
import { useCategoryOptions } from "@/state/categories";
import { Modal } from "@/components/common/primitives";
import { HiddenToggle } from "@/components/common/HiddenToggle";
import { EditorFooter, ErrorNote } from "@/components/editors/shared";
import { SheetBar, SheetHeaderRow, SheetTitleInput } from "@/components/editors/entry-sheet";
import { ENTRY_THEME } from "@/components/editors/entry-theme";
import { cn } from "@/lib/utils";
import { ROUTINE_DAYS, type Routine } from "@/lib/types";
import { writeRoutineNow } from "@/lib/routine-now";

interface FormState {
  title: string;
  category: string;
  repeatDays: string[];
  targetCount: string;
  hidden: boolean;
  history: boolean;
}

function formFromRoutine(routine: Routine): FormState {
  return {
    title: routine.title,
    category: routine.category,
    repeatDays: routine.repeatDays,
    targetCount: routine.targetCount ? String(routine.targetCount) : "1",
    hidden: routine.hidden,
    history: routine.history,
  };
}

/**
 * A118: 루틴 수정 — A116 통일 모달 문법(네이비 #1E3F7A 상단 바 · 통일 헤더/저장 상태 · sticky footer).
 * 새 루틴은 QuickCreateModal 의 루틴 탭에서 만듭니다.
 */
export function RoutineEditor({
  open,
  routineId,
  onClose,
}: {
  open: boolean;
  routineId?: string | null;
  onClose: () => void;
}) {
  if (!open) return null;
  return <RoutineEditorInner key={routineId ?? "new"} routineId={routineId ?? null} onClose={onClose} />;
}

function RoutineEditorInner({ routineId, onClose }: { routineId: string | null; onClose: () => void }) {
  const { data, create, update, remove } = useData();
  const { addCategory } = useSettings();
  const categories = useCategoryOptions();
  const theme = ENTRY_THEME.routine;
  const existing = routineId ? data.routines.find((item) => item.id === routineId && item.kind === "루틴") ?? null : null;
  const [form, setForm] = useState<FormState>(
    existing
      ? formFromRoutine(existing)
      : {
          title: "",
          category: "개인",
          repeatDays: ["월", "화", "수", "목", "금", "토", "일"],
          targetCount: "1",
          hidden: false,
          history: false,
        },
  );
  const [error, setError] = useState<string | null>(null);
  const initialForm = useRef<FormState | null>(null);
  if (initialForm.current === null) {
    initialForm.current = existing
      ? formFromRoutine(existing)
      : {
          title: "",
          category: "개인",
          repeatDays: ["월", "화", "수", "목", "금", "토", "일"],
          targetCount: "1",
          hidden: false,
          history: false,
        };
  }
  const closing = useRef(false);
  const [creatingCat, setCreatingCat] = useState(false);
  const [newCatName, setNewCatName] = useState("");

  const patch = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const addNewCategory = () => {
    const name = newCatName.trim();
    setCreatingCat(false);
    setNewCatName("");
    if (!name) return;
    addCategory(name);
    patch("category", name);
  };

  const toggleDay = (day: string) => {
    patch("repeatDays", form.repeatDays.includes(day) ? form.repeatDays.filter((value) => value !== day) : [...form.repeatDays, day]);
  };

  const save = async (): Promise<boolean> => {
    if (!form.title.trim()) {
      setError("제목을 입력해 주세요.");
      return false;
    }
    const target = Number(form.targetCount);
    const payload: Record<string, unknown> = {
      title: form.title.trim(),
      kind: "루틴",
      category: form.category,
      repeatDays: form.repeatDays,
      targetCount: Number.isFinite(target) && target > 0 ? Math.floor(target) : 1,
      hidden: form.hidden,
      history: form.history,
    };
    if (existing) {
      const ok = await update("routines", existing.id, payload);
      if (!ok) {
        setError("저장하지 못했습니다. 잠시 후 다시 시도해 주세요.");
        return false;
      }
      writeRoutineNow(existing.id, form.hidden);
    } else {
      const created = await create("routines", payload);
      if (!created) {
        setError("저장하지 못했습니다. 잠시 후 다시 시도해 주세요.");
        return false;
      }
      if (created.id) writeRoutineNow(created.id, form.hidden);
    }
    return true;
  };

  /** A126: 제목 Enter·Ctrl/⌘+Enter — 저장 버튼과 같은 동작(저장 후 닫기). */
  const saveAndClose = (): Promise<boolean> =>
    save().then((ok) => {
      if (ok) onClose();
      return ok;
    });

  /** A16: X · 바깥 클릭 · 뒤로 가기로 닫아도 고친 내용은 저장합니다. */
  const closeWithSave = () => {
    if (closing.current) return;
    closing.current = true;
    const changed = JSON.stringify(form) !== JSON.stringify(initialForm.current);
    void (async () => {
      try {
        if (changed && form.title.trim()) await save();
      } finally {
        onClose();
      }
    })();
  };

  return (
    <Modal
      open
      onClose={closeWithSave}
      hideHeader
      size="md"
      bodyClassName="!px-0 !py-0"
      footer={
        <EditorFooter
          onClose={closeWithSave}
          onSave={() => saveAndClose()}
          onDelete={existing ? () => void remove("routines", existing.id).then(onClose) : undefined}
          onRestore={existing ? () => void update("routines", existing.id, { trash: false }).then(onClose) : undefined}
          trashed={existing?.trash}
          saveLabel={existing ? "저장" : "추가"}
        />
      }
    >
      <SheetBar color={theme.bar} kind="routine" />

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
          onClose={closeWithSave}
          saveLabel={existing ? "루틴 수정" : "새 루틴"}
          left={
            <span
              className="inline-flex flex-none items-center rounded-lg px-2.5 py-1 text-[calc(12.5px*var(--fs))] font-bold"
              style={{ backgroundColor: theme.activeBg, color: theme.activeText }}
            >
              루틴
            </span>
          }
        />

        <SheetTitleInput
          autoFocus
          value={form.title}
          onChange={(value) => patch("title", value)}
          onEnter={() => void saveAndClose()}
          placeholder="예: 물 마시기, 스트레칭"
        />

        {/* 분류 캡슐 (A116 문법) */}
        <label className="mt-2 flex items-center justify-between gap-2 rounded-xl border border-paper-300 bg-white px-3 py-2 text-[calc(12.5px*var(--fs))]">
          <span className="flex-none whitespace-nowrap text-ink-500">분류</span>
          <select
            value={form.category}
            onChange={(event) => {
              if (event.target.value === "__new__") {
                setCreatingCat(true);
                return;
              }
              patch("category", event.target.value);
            }}
            aria-label="분류"
            className="min-w-0 bg-transparent font-semibold text-ink-900 outline-none"
          >
            {[...new Set([form.category, ...categories])].map((category) => (
              <option key={category} value={category}>
                {category}
              </option>
            ))}
            <option value="__new__">+ 새로 만들기</option>
          </select>
        </label>

        {creatingCat ? (
          <div className="mt-1.5 flex items-center gap-1.5 rounded-xl border border-paper-300 bg-paper-50 px-2.5 py-1.5">
            <input
              autoFocus
              value={newCatName}
              onChange={(event) => setNewCatName(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") {
                  event.preventDefault();
                  addNewCategory();
                }
                if (event.key === "Escape") {
                  setCreatingCat(false);
                  setNewCatName("");
                }
              }}
              onBlur={addNewCategory}
              placeholder="새 분류 이름"
              aria-label="새 분류 이름"
              className="min-w-0 flex-1 rounded-lg border border-paper-300 bg-white px-2 py-1 text-[calc(12.5px*var(--fs))] outline-none"
            />
          </div>
        ) : null}

        <div className="mt-3 space-y-3 rounded-xl border border-paper-300 bg-white p-3">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <span className="whitespace-nowrap text-[calc(12.5px*var(--fs))] font-bold text-ink-700">반복 요일</span>
              <span className="text-[calc(11px*var(--fs))] text-ink-500">모두 끄면 ‘언제든’ 루틴</span>
            </div>
            <div className="flex justify-between gap-1">
              {ROUTINE_DAYS.map((day) => {
                const active = form.repeatDays.includes(day);
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => toggleDay(day)}
                    aria-pressed={active}
                    style={
                      active
                        ? { backgroundColor: theme.activeBg, borderColor: theme.border, color: theme.activeText }
                        : undefined
                    }
                    className={cn(
                      "h-9 w-9 rounded-full border text-[calc(13px*var(--fs))] font-bold transition",
                      !active && "border-paper-300 bg-white text-ink-500",
                    )}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
          </div>

          <label className="flex items-center justify-between rounded-xl border border-paper-300 bg-paper-50 px-3 py-2.5">
            <span className="whitespace-nowrap text-[calc(13px*var(--fs))] font-semibold text-ink-800">하루 목표 횟수</span>
            <input
              type="number"
              min={1}
              value={form.targetCount}
              onChange={(event) => patch("targetCount", event.target.value)}
              aria-label="하루 목표 횟수"
              className="h-8 w-16 rounded-lg border border-paper-300 bg-white px-2 text-center font-semibold tabular-nums outline-none"
            />
          </label>

          <div className="divide-y divide-paper-200">
            <div className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0">
                <span className="block text-[calc(13px*var(--fs))] font-semibold text-ink-800">숨김</span>
                <span className="mt-0.5 block text-[calc(11px*var(--fs))] text-ink-500">
                  자물쇠의 ‘숨긴 항목 가리기’를 켜면 이 루틴이 가려집니다
                </span>
              </span>
              <HiddenToggle pressed={form.hidden} onClick={() => patch("hidden", !form.hidden)} className="h-8 px-3" />
            </div>
            {routineId ? (
              <label className="flex cursor-pointer items-center justify-between gap-3 py-2">
                <span className="min-w-0">
                  <span className="block text-[calc(13px*var(--fs))] font-semibold text-ink-800">지난 루틴으로 보내기</span>
                  <span className="mt-0.5 block text-[calc(11px*var(--fs))] text-ink-500">
                    끝난 루틴은 기록으로 옮겨 지금 목록에서 감춥니다
                  </span>
                </span>
                <input
                  type="checkbox"
                  checked={form.history}
                  onChange={(event) => patch("history", event.target.checked)}
                  className="h-4 w-4 flex-none accent-[#1E3F7A]"
                />
              </label>
            ) : null}
          </div>
        </div>

        <ErrorNote message={error} />
      </div>
    </Modal>
  );
}
