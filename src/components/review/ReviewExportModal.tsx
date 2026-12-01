"use client";

import { useMemo, useState } from "react";
import { Modal } from "@/components/common/primitives";
import { CopyIcon, PrinterIcon } from "@/components/icons";
import {
  DEFAULT_EXPORT_OPTIONS,
  buildReviewText,
  type ExportOptions,
  type ReviewRecord,
  type ReviewStats,
  type ReviewTaskSummary,
} from "@/lib/review";
import { useUi } from "@/state/ui";

export function ReviewExportModal({
  open,
  onClose,
  title,
  rangeLabel,
  record,
  completed,
  inProgress,
  nextSteps,
  stats,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  rangeLabel: string;
  record: ReviewRecord;
  completed: ReviewTaskSummary[];
  inProgress: ReviewTaskSummary[];
  nextSteps: ReviewTaskSummary[];
  stats: ReviewStats;
}) {
  const { notify } = useUi();
  const [opts, setOpts] = useState<ExportOptions>({ ...DEFAULT_EXPORT_OPTIONS });
  const [previewMode, setPreviewMode] = useState<"markdown" | "plain">("markdown");

  const toggle = (key: keyof ExportOptions) =>
    setOpts((current) => ({ ...current, [key]: !current[key] }));

  const previewText = useMemo(
    () =>
      buildReviewText({
        format: previewMode,
        title,
        rangeLabel,
        record,
        completed,
        inProgress,
        nextSteps,
        stats,
        opts,
      }),
    [completed, inProgress, nextSteps, opts, previewMode, rangeLabel, record, stats, title],
  );

  const copyAs = async (format: "markdown" | "plain") => {
    const text = buildReviewText({
      format,
      title,
      rangeLabel,
      record,
      completed,
      inProgress,
      nextSteps,
      stats,
      opts,
    });
    try {
      await navigator.clipboard.writeText(text);
      notify(format === "markdown" ? "마크다운으로 복사했습니다" : "일반 텍스트로 복사했습니다", "success");
    } catch {
      notify("클립보드 복사에 실패했습니다", "error");
    }
  };

  const printPdf = () => {
    onClose();
    window.setTimeout(() => window.print(), 120);
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title="회고 내보내기 · 공유"
      subtitle="포함할 항목을 선택해 복사하거나 PDF로 인쇄할 수 있습니다 (개인 메모는 기본 제외)"
      footer={
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-review-copy-plain="true"
            onClick={() => void copyAs("plain")}
            className="btn-outline btn-xs inline-flex items-center gap-1"
          >
            <CopyIcon size={12} /> 텍스트 복사
          </button>
          <button
            type="button"
            data-review-copy-md="true"
            onClick={() => void copyAs("markdown")}
            className="btn-primary btn-xs inline-flex items-center gap-1"
          >
            <CopyIcon size={12} /> 마크다운 복사
          </button>
          <button
            type="button"
            data-review-print="true"
            onClick={printPdf}
            className="btn-outline btn-xs inline-flex items-center gap-1"
          >
            <PrinterIcon size={12} /> 인쇄 · PDF 저장
          </button>
          <button type="button" onClick={onClose} className="btn-ghost btn-xs ml-auto">
            닫기
          </button>
        </div>
      }
    >
      <div className="space-y-3">
        <div className="rounded-xl border border-paper-300 bg-paper-50/60 p-3">
          <p className="mb-2 text-[calc(13px*var(--fs))] font-medium text-ink-700">포함할 항목</p>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 sm:grid-cols-3">
            {(
              [
                ["includeCompleted", "완료 업무"],
                ["includeInProgress", "진행 중 업무"],
                ["includeImprovements", "개선 항목"],
                ["includeNextSteps", "다음 기간 계획"],
                ["includeSectionComments", "영역별 코멘트"],
                ["includeItemComments", "개별 개선 코멘트"],
                ["includeFreeMemo", "자유 회고 메모"],
                ["includeStats", "상단 통계"],
                ["includeProject", "프로젝트명"],
                ["includeDates", "날짜 정보"],
              ] as const
            ).map(([key, label]) => (
              <label key={key} className="flex cursor-pointer items-center gap-1.5 text-[calc(13.5px*var(--fs))] text-ink-700">
                <input
                  type="checkbox"
                  checked={Boolean(opts[key])}
                  onChange={() => toggle(key)}
                  className="h-3.5 w-3.5 accent-ink-900"
                />
                <span>{label}</span>
              </label>
            ))}
          </div>
          <div className="mt-2.5 flex flex-wrap items-center gap-2 border-t border-paper-300/70 pt-2">
            <span className="text-[calc(12.5px*var(--fs))] text-ink-500">영역별 내보내기 개수</span>
            {[
              { value: 0, label: "전체" },
              { value: 5, label: "5개" },
              { value: 10, label: "10개" },
              { value: 20, label: "20개" },
            ].map((choice) => (
              <button
                key={choice.value}
                type="button"
                onClick={() => setOpts((cur) => ({ ...cur, maxItems: choice.value }))}
                className={
                  opts.maxItems === choice.value
                    ? "rounded-full bg-ink-900 px-2 py-0.5 text-[calc(12.5px*var(--fs))] font-medium text-white"
                    : "rounded-full bg-paper-200 px-2 py-0.5 text-[calc(12.5px*var(--fs))] text-ink-600 hover:bg-paper-300"
                }
              >
                {choice.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[calc(13px*var(--fs))] font-medium text-ink-600">미리보기</span>
            <div className="flex gap-1">
              {(["markdown", "plain"] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setPreviewMode(mode)}
                  className={
                    previewMode === mode
                      ? "rounded-full bg-ink-900 px-2 py-0.5 text-[calc(12px*var(--fs))] text-white"
                      : "rounded-full bg-paper-200 px-2 py-0.5 text-[calc(12px*var(--fs))] text-ink-500"
                  }
                >
                  {mode === "markdown" ? "마크다운" : "일반 텍스트"}
                </button>
              ))}
            </div>
          </div>
          <pre className="max-h-[42vh] overflow-auto whitespace-pre-wrap rounded-xl border border-paper-300 bg-white p-3 font-sans text-[calc(13.5px*var(--fs))] leading-relaxed text-ink-700">
            {previewText}
          </pre>
        </div>
      </div>
    </Modal>
  );
}
