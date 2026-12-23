"use client";

/**
 * A105: 만다라트 9×9 격자 노트 편집기.
 *
 * - 중앙 칸: 대표 목표 1개
 * - 가운데 3×3 블록의 가장자리 8칸: 세부 목표 8개
 * - 바깥 8개 블록: 각 세부 목표를 가운데 둔 실천 항목 8×8 = 64칸 (도장·체크)
 * 저장은 노트 본문(`기록 데이터`)에 표식 + `mandalart` JSON 블록으로 들어갑니다.
 */

import { useRef, useState } from "react";
import type { BinderEntry } from "@/lib/types";
import { Modal } from "@/components/common/primitives";
import { useData } from "@/state/store";
import { useUi } from "@/state/ui";
import { cn } from "@/lib/utils";
import {
  cellIndexAt,
  createEmptyMandalart,
  mandalartProgress,
  parseMandalart,
  serializeMandalart,
  subgoalIndexAt,
  type Mandalart,
} from "@/lib/mandalart";
import { CheckIcon } from "@/components/icons";

export function MandalartEditor({
  entry,
  onClose,
  onOpenDetail,
}: {
  entry: BinderEntry;
  onClose: () => void;
  /** A105: 제목·날짜·즐겨찾기·삭제는 바인더 노트 상세 창에서 합니다 — 만다라트 노트도 그 창으로 열 수 있게. */
  onOpenDetail?: (id: string) => void;
}) {
  const { update } = useData();
  const { notify } = useUi();
  const [data, setData] = useState<Mandalart>(() => parseMandalart(entry.body) ?? createEmptyMandalart());
  const initialRef = useRef(JSON.stringify(data));
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(data) !== initialRef.current;
  const progress = mandalartProgress(data);

  const patchGoal = (value: string) => setData((current) => ({ ...current, goal: value }));
  const patchSubTitle = (s: number, value: string) =>
    setData((current) => ({
      ...current,
      subgoals: current.subgoals.map((sub, index) => (index === s ? { ...sub, title: value } : sub)),
    }));
  const patchAction = (s: number, a: number, value: string) =>
    setData((current) => ({
      ...current,
      subgoals: current.subgoals.map((sub, index) =>
        index === s ? { ...sub, actions: sub.actions.map((item, at) => (at === a ? value : item)) } : sub,
      ),
    }));
  const toggleCheck = (s: number, a: number) =>
    setData((current) => ({
      ...current,
      subgoals: current.subgoals.map((sub, index) =>
        index === s ? { ...sub, checks: sub.checks.map((item, at) => (at === a ? !item : item)) } : sub,
      ),
    }));

  const save = async (): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    const body = serializeMandalart(data, entry.title || "만다라트");
    const ok = await update("binder", entry.id, { body });
    setBusy(false);
    if (ok) {
      initialRef.current = JSON.stringify(data);
      notify("만다라트를 저장했습니다", "success");
    }
    return ok;
  };

  const close = () => {
    if (!dirty) {
      onClose();
      return;
    }
    void save().then((ok) => {
      if (ok) onClose();
    });
  };

  /* 배경 클래스를 겹쳐 쓰면 Tailwind 생성 순서에 따라 읽히므로, 기본은 배경 없이 두고 칸마다 하나만 붙입니다. */
  const cellClass = "rounded-md border border-paper-300 p-0.5 text-center align-middle";

  return (
    <Modal
      open
      onClose={close}
      title={`만다라트 · ${entry.title || "노트"}`}
      subtitle="중앙 목표 → 8개 세부 목표 → 64개 실천 항목 (도장을 눌러 체크)"
      stackHeader
      size="xl"
    >
      <div className="flex flex-wrap items-center justify-between gap-2" data-mandalart-editor={entry.id}>
        <div className="flex items-center gap-2 text-[calc(14px*var(--fs))]">
          <span className="rounded-full bg-rose-50 px-2 py-0.5 font-semibold tabular-nums text-rose-600" data-mandalart-progress="true">
            실천 {progress.done}/{progress.total}
          </span>
          <span className="text-ink-400">칸을 눌러 이름을 적고, 실천 칸의 ○를 눌러 도장을 찍습니다.</span>
        </div>
        <div className="flex items-center gap-2">
          {onOpenDetail ? (
            <button type="button" data-mandalart-open-detail="true" onClick={() => onOpenDetail(entry.id)} className="btn-outline btn-xs">
              노트 상세
            </button>
          ) : null}
          <button type="button" onClick={onClose} className="btn-ghost btn-xs">
            닫기
          </button>
          <button type="button" data-mandalart-save="true" disabled={busy || !dirty} onClick={() => void save()} className="btn-primary btn-xs">
            {busy ? "저장 중…" : dirty ? "저장" : "저장됨"}
          </button>
        </div>
      </div>

      <div className="mt-3 overflow-x-auto pb-2">
        <div className="mx-auto" style={{ minWidth: "34rem", maxWidth: "46rem" }}>
        <div
          className="grid gap-[3px]"
          data-mandalart-grid="true"
          style={{ gridTemplateColumns: "repeat(9, minmax(0, 1fr))" }}
        >
          {Array.from({ length: 9 }, (_, r) =>
            Array.from({ length: 9 }, (_, c) => {
              const br = Math.floor(r / 3);
              const bc = Math.floor(c / 3);
              const ir = r % 3;
              const ic = c % 3;
              const inCenterBlock = br === 1 && bc === 1;
              if (inCenterBlock && ir === 1 && ic === 1) {
                return (
                  <div key={`${r}-${c}`} className={cn(cellClass, "border-ink-900 bg-ink-900 text-white")} data-mandalart-cell="goal">
                    <input
                      value={data.goal}
                      onChange={(event) => patchGoal(event.target.value)}
                      placeholder="중앙 목표"
                      aria-label="중앙 목표"
                      className="h-[4.2rem] w-full bg-transparent px-1 text-center text-[calc(13px*var(--fs))] font-semibold leading-tight text-white outline-none placeholder:text-white/50"
                    />
                  </div>
                );
              }
              if (inCenterBlock) {
                const s = subgoalIndexAt(ir, ic);
                const sub = data.subgoals[s];
                return (
                  <div key={`${r}-${c}`} className={cn(cellClass, "bg-paper-100")} data-mandalart-cell="subgoal">
                    <input
                      value={sub?.title ?? ""}
                      onChange={(event) => patchSubTitle(s, event.target.value)}
                      placeholder={`목표 ${s + 1}`}
                      aria-label={`세부 목표 ${s + 1}`}
                      className="h-[4.2rem] w-full bg-transparent px-1 text-center text-[calc(12.5px*var(--fs))] font-semibold leading-tight text-ink-900 outline-none placeholder:text-ink-300"
                    />
                  </div>
                );
              }
              const s = subgoalIndexAt(br, bc);
              const sub = data.subgoals[s];
              if (ir === 1 && ic === 1) {
                return (
                  <div key={`${r}-${c}`} className={cn(cellClass, "bg-paper-100")} data-mandalart-cell="subgoal-mirror">
                    <input
                      value={sub?.title ?? ""}
                      onChange={(event) => patchSubTitle(s, event.target.value)}
                      placeholder={`목표 ${s + 1}`}
                      aria-label={`세부 목표 ${s + 1} (가운데)`}
                      className="h-[4.2rem] w-full bg-transparent px-1 text-center text-[calc(12.5px*var(--fs))] font-bold leading-tight text-ink-900 outline-none placeholder:text-ink-300"
                    />
                  </div>
                );
              }
              const a = cellIndexAt(ir, ic);
              const checked = Boolean(sub?.checks[a]);
              return (
                <div
                  key={`${r}-${c}`}
                  data-mandalart-cell="action"
                  data-mandalart-sub={s}
                  data-mandalart-action={a}
                  data-mandalart-checked={checked ? "true" : "false"}
                  className={cn(cellClass, "relative", checked ? "border-rose-200 bg-rose-50 ring-1 ring-rose-200" : "bg-white")}
                >
                  <input
                    value={sub?.actions[a] ?? ""}
                    onChange={(event) => patchAction(s, a, event.target.value)}
                    placeholder=""
                    aria-label={`목표 ${s + 1} 실천 ${a + 1}`}
                    className="h-[3.6rem] w-full bg-transparent px-1 pb-3 text-center text-[calc(11.5px*var(--fs))] leading-tight text-ink-800 outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => toggleCheck(s, a)}
                    aria-pressed={checked}
                    aria-label={`목표 ${s + 1} 실천 ${a + 1} 도장 ${checked ? "해제" : "찍기"}`}
                    title={checked ? "도장 해제" : "도장 찍기"}
                    className={cn(
                      "absolute bottom-0.5 left-1/2 flex h-[16px] w-[16px] -translate-x-1/2 items-center justify-center rounded-full border text-[calc(9px*var(--fs))] transition",
                      checked
                        ? "border-rose-400 bg-rose-400 text-white"
                        : "border-dashed border-paper-400 text-transparent hover:border-rose-400 hover:text-rose-300",
                    )}
                  >
                    {checked ? <CheckIcon size={9} /> : "○"}
                  </button>
                </div>
              );
            }),
          )}
        </div>
        </div>
      </div>

      <p className="mt-2 text-[calc(12.5px*var(--fs))] text-ink-400">
        실천 {progress.done}/{progress.total} · 노션 일기 · 노트의 본문(`기록 데이터`)에 JSON 블록으로 저장됩니다.
      </p>
    </Modal>
  );
}
