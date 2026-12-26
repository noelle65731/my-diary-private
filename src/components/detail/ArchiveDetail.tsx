"use client";

import { useState, useEffect, useRef } from "react";
import { useData } from "@/state/store";
import { useUi } from "@/state/ui";
import {
  QuickDateBar,
  SavePhase,
  useCommitOnLeave,
  useDetailDraft,
  DateInputWithDay,
  WeekdayBadge,
} from "@/components/common/detail";
import { Modal, StarRating } from "@/components/common/primitives";
import { DocView, RichDocEditor } from "@/components/editors/RichDocEditor";
import { NewKindChip } from "@/components/editors/shared";
import {
  CapsuleButton,
  MetaChip,
  SheetActionButton,
  SheetBar,
  SheetHeaderRow,
  SheetTitleInput,
} from "@/components/editors/entry-sheet";
import { ENTRY_THEME, entryTint } from "@/components/editors/entry-theme";
import { docFromMarkdown, docToMarkdown, type Doc } from "@/lib/doc";
import { sanitizeHref } from "@/lib/richtext";
import {
  archiveFormFromEntry,
  archiveLegacyMemo,
  buildArchivePatch,
  type ArchiveForm,
} from "@/lib/archive-form";
import { formatDotDate, formatStampLine } from "@/lib/date";
import type { ArchiveEntry } from "@/lib/types";
import { useArchiveKinds } from "@/state/archive-kinds";
import { useArchiveLook } from "@/state/archive-look";
import { notionPageUrl, cn } from "@/lib/utils";
import { PhotoEditor, PhotoGallery } from "@/components/common/PhotoField";
import { useArchiveSend } from "@/components/archive/use-archive-send";
import { ArchiveSendDialog } from "@/components/archive/ArchiveSendDialog";
import { ArrowUpRightIcon, CalendarIcon, CopyIcon, ListIcon, PinIcon, StarIcon, TrashIcon } from "@/components/icons";
import { draftStorageKey, isDocLike, useDraftAutosave } from "@/lib/draft-autosave";
import { DraftRecoveryBanner } from "@/components/common/DraftRecoveryBanner";

/**
 * A118 (안 B · 초미니멀 읽기 중심형) 아카이브 상세.
 * - 상단 6px 버건디(#6B1D2A) 바 · 단일 닫기 ✕ · 파스텔 분류 배지 · 자동 저장 상태
 * - 큰 제목(밑줄 없음) · 한 줄 초슬림 메타 행(날짜·별점·종료일·고정·링크)
 * - `기타(memo)` 입력 제거 — 본문(RichDoc) 하나. 기존 노션 memo 값은 읽기 전용으로만 보존(무손실).
 * - 접이식 툴바 + 테두리 없는 캔버스 · `+ 캡슐` 행 · sticky 하단 액션 바
 */
export function ArchiveDetail({
  open,
  archiveId,
  onBack,
  onCloseDetail,
}: {
  open: boolean;
  archiveId: string | null;
  onBack: () => void;
  onCloseDetail: () => void;
}) {
  const { data } = useData();
  const entry = archiveId ? data.archive.find((item) => item.id === archiveId) ?? null : null;
  if (!open || !entry) return null;
  return <ArchiveDetailInner key={entry.id} entry={entry} onBack={onBack} onCloseDetail={onCloseDetail} />;
}

function ArchiveDetailInner({
  entry,
  onBack,
  onCloseDetail,
}: {
  entry: ArchiveEntry;
  onBack: () => void;
  onCloseDetail: () => void;
}) {
  const { update, remove, fetchBody, saveBody } = useData();
  const { notify } = useUi();
  const send = useArchiveSend();
  const sending = useRef(false);
  const { kinds: archiveKinds, addKind } = useArchiveKinds();
  const look = useArchiveLook();
  const theme = ENTRY_THEME.archive;
  const badgeStyle = look.styleOf(entry.kind);

  const { draft, set, markSaved, changedKeys, isDirty } = useDetailDraft<ArchiveForm>(archiveFormFromEntry(entry));
  const [phase, setPhase] = useState<SavePhase>("idle");

  /** 종료일·시간 — 값이 없어도 상세에서 켜고 끌 수 있습니다. */
  const [showEnd, setShowEnd] = useState(Boolean(entry.endDate || entry.endTime));
  const toggleEnd = () => {
    if (showEnd) {
      set("endDate", "");
      set("endTime", "");
    }
    setShowEnd((v) => !v);
  };

  const [kindOpen, setKindOpen] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  const [ratingOpen, setRatingOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [tagOpen, setTagOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);

  /** 메모의 서식 문서 — 저장된 블록이 있으면 그것을, 없으면 `기록 데이터` 에서 만듭니다. */
  const [doc, setDoc] = useState<Doc>(() => docFromMarkdown(entry.body));
  const docSaved = useRef(docToMarkdown(doc));

  /** A123: 작성 중 글 날아감 방지 — 미저장 초안을 localStorage 에 백업하고 다시 열 때 복구 제안 */
  const draftKey = draftStorageKey("archive", { id: entry.id });
  const draftBackup = useDraftAutosave({
    storageKey: draftKey,
    data: { draft, doc },
    initial: { draft: archiveFormFromEntry(entry), doc: docFromMarkdown(entry.body) },
    itemUpdatedAt: entry.updatedAt ?? null,
    hasContent: (d) => Boolean(d.draft.title.trim() || docToMarkdown(d.doc).trim() || d.draft.tags.length),
    /* A127: 문서는 블록 id 를 빼고 마크다운으로 비교 — 열었다 닫기만 해도 초안 배너가 뜨던 오탐 방지. */
    signature: (d) => JSON.stringify({ draft: d.draft, doc: docToMarkdown(d.doc).trim() }),
    onResume: (d) => {
      (Object.keys(d.draft) as (keyof ArchiveForm)[]).forEach((key) => set(key, d.draft[key]));
      setDoc(isDocLike(d.doc) ? d.doc : docFromMarkdown(entry.body));
    },
  });

  useEffect(() => {
    let alive = true;
    void fetchBody("archive", entry.id).then((payload) => {
      if (!alive || !payload?.doc) return;
      if ((entry.body ?? "").trim() && docToMarkdown(payload.doc) !== (entry.body ?? "").trim()) return;
      setDoc(payload.doc);
      docSaved.current = docToMarkdown(payload.doc);
    });
    return () => {
      alive = false;
    };
  }, [entry.id, entry.body, fetchBody]);

  const invalidField = draft.title.trim() ? null : "title";
  const bodyDirty = docToMarkdown(doc) !== docSaved.current;
  const dirty = isDirty || bodyDirty;

  const commit = async (): Promise<boolean> => {
    const patch = buildArchivePatch(draft, changedKeys as string[]);
    if (bodyDirty) patch.body = docToMarkdown(doc);
    if (Object.keys(patch).length > 0) {
      const ok = await update("archive", entry.id, patch);
      if (!ok) return false;
      markSaved();
    }
    if (bodyDirty) {
      const ok = await saveBody("archive", entry.id, doc);
      if (!ok) return false;
      docSaved.current = docToMarkdown(doc);
    }
    draftBackup.clear();
    return true;
  };

  const run = useCommitOnLeave({
    isDirty: dirty,
    invalid: invalidField,
    onInvalid: () => setKindOpen(false),
    commit,
    onPhase: setPhase,
  });

  /** A126: `저장` 버튼·Ctrl/⌘+Enter·제목 Enter — 자동 저장을 기다리지 않고 바로 저장합니다. */
  const saveNow = async () => {
    if (!dirty) return;
    const ok = await run();
    if (ok) notify("저장됐어요", "success");
  };

  const leave = (action: () => void) => {
    void run().then((ok) => {
      if (ok) action();
    });
  };

  const saveLabel = invalidField
    ? "제목을 입력해 주세요"
    : phase === "saving"
      ? "저장 중…"
      : dirty
        ? "저장 대기"
        : "저장됨";

  const legacyMemo = archiveLegacyMemo(entry);
  const notionUrl = notionPageUrl(entry);
  const linkDomain = (() => {
    const value = draft.link.trim();
    if (!value) return "";
    /* A124: `javascript:` 같은 위험한 주소는 링크로 만들지 않습니다. */
    const safe = sanitizeHref(value);
    if (!safe) return value.slice(0, 28);
    try {
      return new URL(safe).hostname.replace(/^www\./, "") || value.slice(0, 28);
    } catch {
      return value.slice(0, 28);
    }
  })();
  const openLinkHref = sanitizeHref(draft.link);

  const copyText = async () => {
    const text = `${draft.title.trim()}\n\n${docToMarkdown(doc).trim()}`.trim();
    try {
      await navigator.clipboard.writeText(text);
      notify("복사했습니다");
    } catch {
      notify("복사를 하지 못했습니다", "error");
    }
  };

  return (
    <Modal
      open
      onClose={() => leave(onCloseDetail)}
      hideHeader
      size="lg"
      bodyClassName="!px-0 !py-0"
      footer={
        <div className="flex items-center gap-1" data-archive-action-bar>
          {notionUrl ? (
            <a
              href={notionUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="노션에서 열기"
              className="inline-flex flex-none items-center gap-1 whitespace-nowrap rounded-full px-2 py-1 text-[calc(13px*var(--fs))] font-medium text-ink-500 transition hover:bg-paper-200 hover:text-ink-900"
            >
              <ArrowUpRightIcon size={13} />
              <span className="sm:hidden">노션</span>
              <span className="hidden sm:inline">노션에서 열기</span>
            </a>
          ) : null}
          <SheetActionButton data-archive-copy onClick={() => void copyText()}>
            <CopyIcon size={13} /> 복사
          </SheetActionButton>
          <span className="ml-auto flex flex-none items-center gap-1.5">
            <button
              type="button"
              data-detail-save="true"
              disabled={!dirty || phase === "saving"}
              aria-label={dirty ? "저장" : "저장됨"}
              onClick={() => void saveNow()}
              className={cn(
                "flex-none whitespace-nowrap rounded-full px-2.5 py-1 text-[calc(13px*var(--fs))] font-semibold transition",
                dirty ? "bg-ink-900 text-white hover:bg-ink-700" : "bg-paper-200/70 text-ink-400",
              )}
            >
              {phase === "saving" ? "저장 중…" : dirty ? "저장" : "저장됨"}
            </button>
            {entry.trash ? (
              <button
                type="button"
                onClick={() => void update("archive", entry.id, { trash: false })}
                className="btn-outline btn-xs whitespace-nowrap"
              >
                휴지통에서 복원
              </button>
            ) : (
              <SheetActionButton
                tone="danger"
                aria-label="삭제 (휴지통으로)"
                onClick={() => {
                  draftBackup.clear();
                  void remove("archive", entry.id);
                  onCloseDetail();
                }}
              >
                <TrashIcon size={13} /> 삭제
              </SheetActionButton>
            )}
          </span>
        </div>
      }
    >
      <SheetBar color={theme.bar} kind="archive" />
      {draftBackup.pendingSavedAt ? (
        <div className="px-4 pt-2 sm:px-6">
          <DraftRecoveryBanner savedAt={draftBackup.pendingSavedAt} onResume={draftBackup.resume} onDiscard={draftBackup.discard} />
        </div>
      ) : null}

      <div className="px-4 pb-5 pt-2.5 sm:px-6">
        <SheetHeaderRow
          onClose={() => leave(onCloseDetail)}
          saveLabel={saveLabel}
          saveTone={invalidField ? "danger" : phase === "saving" ? "info" : "muted"}
          left={
            <button
              type="button"
              data-archive-kind-badge
              aria-expanded={kindOpen}
              aria-label={`분류: ${draft.kind} — 눌러서 변경`}
              onClick={() => setKindOpen((v) => !v)}
              className={cn(
                "inline-flex flex-none items-center gap-1.5 rounded-full px-2.5 py-1 text-[calc(13px*var(--fs))] font-semibold transition",
                badgeStyle.pill,
              )}
              style={kindOpen ? { boxShadow: `0 0 0 2px ${theme.bar}` } : undefined}
            >
              <span className={cn("h-2 w-2 rounded-full", badgeStyle.dot)} aria-hidden="true" />
              {draft.kind}
              <span aria-hidden="true" className="text-[0.72em] opacity-60">▾</span>
            </button>
          }
        />

        {kindOpen ? (
          <div
            data-archive-kind-picker
            className="mt-2 flex flex-wrap items-center gap-1.5 rounded-xl border border-paper-200 bg-paper-50 p-2"
          >
            {archiveKinds.map((kind) => {
              const kStyle = look.styleOf(kind);
              return (
                <button
                  key={kind}
                  type="button"
                  onClick={() => {
                    set("kind", kind);
                    setKindOpen(false);
                  }}
                  aria-pressed={draft.kind === kind}
                  className={cn(
                    "chip inline-flex items-center gap-1.5 border transition",
                    kStyle.pill,
                    draft.kind === kind ? "border-ink-900" : "border-transparent hover:border-paper-400",
                  )}
                >
                  <span className={cn("h-2 w-2 rounded-full", kStyle.dot)} aria-hidden="true" />
                  {kind}
                </button>
              );
            })}
            <NewKindChip
              onAdd={(name) => {
                addKind(name);
                set("kind", name);
                setKindOpen(false);
              }}
            />
          </div>
        ) : null}

        <SheetTitleInput
          value={draft.title}
          onChange={(value) => set("title", value)}
          onEnter={() => void saveNow()}
          invalid={invalidField === "title"}
        />

        {/* 한 줄 초슬림 메타 행 */}
        <div className="mt-1 flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1" data-archive-meta-row>
          <MetaChip
            data-archive-date-chip
            active={dateOpen}
            onClick={() => setDateOpen((v) => !v)}
            aria-label={`날짜 ${formatDotDate(draft.date) || "없음"} — 눌러서 변경`}
          >
            <CalendarIcon size={11} />
            {formatDotDate(draft.date) || "날짜 선택"}
          </MetaChip>
          <MetaChip
            data-archive-rating-chip
            active={ratingOpen || Boolean(draft.rating)}
            onClick={() => setRatingOpen((v) => !v)}
            aria-label="별점"
          >
            <StarIcon size={11} filled={Boolean(draft.rating)} className={draft.rating ? "text-amber-400" : undefined} />
            {draft.rating ? draft.rating : "별점"}
          </MetaChip>
          {!showEnd ? (
            <MetaChip data-archive-end-toggle aria-pressed={false} onClick={toggleEnd}>
              + 종료일·시간
            </MetaChip>
          ) : (
            <MetaChip data-archive-end-toggle aria-pressed={true} active onClick={toggleEnd}>
              종료일·시간
            </MetaChip>
          )}
          <MetaChip
            data-archive-favorite
            active={draft.favorite}
            aria-label={draft.favorite ? "고정 끄기" : "고정 켜기"}
            onClick={() => set("favorite", !draft.favorite)}
          >
            <PinIcon size={11} filled={draft.favorite} /> 고정
          </MetaChip>
          {draft.link.trim() ? (
            <MetaChip data-archive-link-chip active={linkOpen} onClick={() => setLinkOpen((v) => !v)} aria-label="링크 편집">
              🔗 {linkDomain}
            </MetaChip>
          ) : null}
        </div>

        {/* A119: 작성·수정 일시(시:분) */}
        {formatStampLine(entry.createdAt, entry.updatedAt) ? (
          <p data-archive-stamp="true" className="mb-1 mt-1 text-[calc(12px*var(--fs))] tabular-nums text-ink-400">
            {formatStampLine(entry.createdAt, entry.updatedAt)}
          </p>
        ) : null}

        {dateOpen ? (
          <div
            data-archive-date-editor
            className="mt-1 flex flex-wrap items-center gap-1.5 rounded-xl border border-paper-200 bg-paper-50 p-2"
            onBlur={(event) => {
              if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
            }}
          >
            <DateInputWithDay
              autoFocus
              ariaLabel="기록 날짜"
              value={draft.date}
              onChange={(value) => set("date", value)}
              onClear={() => set("date", "")}
            />
            <QuickDateBar onPick={(iso) => { set("date", iso); setDateOpen(false); }} />
            <button
              type="button"
              onClick={() => setDateOpen(false)}
              className="ml-auto whitespace-nowrap rounded-full px-2 py-0.5 text-[calc(12px*var(--fs))] text-ink-400 hover:text-ink-800"
            >
              닫기
            </button>
          </div>
        ) : null}

        {ratingOpen ? (
          <div data-archive-rating-editor className="mt-1 flex items-center gap-2 rounded-xl border border-paper-200 bg-paper-50 p-2">
            <StarRating value={draft.rating} onChange={(value) => set("rating", value)} size={20} />
            <button
              type="button"
              onClick={() => setRatingOpen(false)}
              className="ml-auto whitespace-nowrap rounded-full px-2 py-0.5 text-[calc(12px*var(--fs))] text-ink-400 hover:text-ink-800"
            >
              닫기
            </button>
          </div>
        ) : null}

        {showEnd ? (
          <div
            data-archive-detail-end
            className="mt-1 flex flex-wrap items-center gap-1.5 rounded-xl border border-paper-200 bg-paper-50 p-2 text-[calc(12.5px*var(--fs))]"
          >
            <span className="flex-none whitespace-nowrap font-medium text-ink-500">종료일</span>
            <input
              type="date"
              value={draft.endDate}
              aria-label="종료일"
              onChange={(event) => set("endDate", event.target.value)}
              className="h-7 w-[8.8rem] min-w-[8.8rem] flex-1 rounded-lg border border-paper-300 bg-white px-2 text-[calc(12px*var(--fs))] tabular-nums outline-none focus:border-ink-500"
            />
            <WeekdayBadge value={draft.endDate} />
            <span className="flex-none whitespace-nowrap font-medium text-ink-500">종료 시간</span>
            <input
              type="time"
              value={draft.endTime}
              aria-label="종료 시간"
              onChange={(event) => set("endTime", event.target.value)}
              className="h-7 w-[6.5rem] flex-none rounded-lg border border-paper-300 bg-white px-1.5 text-[calc(12px*var(--fs))] tabular-nums outline-none focus:border-ink-500"
            />
            <button
              type="button"
              onClick={toggleEnd}
              className="ml-auto whitespace-nowrap rounded-full px-2 py-0.5 text-[calc(12px*var(--fs))] text-ink-400 hover:text-rose-500"
            >
              끄기
            </button>
          </div>
        ) : null}

        {/* 기존 `기타(memo)` 값 — 입력 칸 없이 읽기 전용 보조 줄로만 남깁니다(무손실). */}
        {legacyMemo ? (
          <div
            data-archive-legacy-memo
            className="mt-2 rounded-lg border border-dashed border-paper-300 bg-paper-50/60 px-2.5 py-1.5"
          >
            <p className="text-[calc(11.5px*var(--fs))] font-semibold text-ink-400">예전에 적은 짧은 설명 (읽기 전용)</p>
            <p className="whitespace-pre-wrap break-words text-[calc(13.5px*var(--fs))] leading-relaxed text-ink-600">
              {legacyMemo}
            </p>
          </div>
        ) : null}

        {/* 본문(메모) — 테두리 없는 읽기형 캔버스 + 접이식 툴바 */}
        <div className="mt-2" data-archive-body-editor>
          <RichDocEditor
            doc={doc}
            onChange={setDoc}
            paper="plain"
            minHeight={220}
            compact
            showStamp={false}
            collapsibleToolbar
            minimal
            placeholder="내용을 적어 보세요"
            onSaveRequest={() => void saveNow()}
          />
        </div>

        {/* `+` 캡슐 행 */}
        <div className="mt-2 flex flex-wrap items-center gap-1.5" data-archive-capsules>
          <CapsuleButton
            data-archive-capsule="link"
            active={linkOpen || Boolean(draft.link)}
            onClick={() => setLinkOpen((v) => !v)}
          >
            + 링크
          </CapsuleButton>
          <CapsuleButton
            data-archive-capsule="photo"
            active={photoOpen || draft.photos.length > 0}
            onClick={() => setPhotoOpen((v) => !v)}
          >
            + 사진{draft.photos.length > 0 ? ` ${draft.photos.length}` : ""}
          </CapsuleButton>
          <CapsuleButton
            data-archive-capsule="tag"
            active={tagOpen || draft.tags.length > 0}
            onClick={() => setTagOpen((v) => !v)}
          >
            + 태그{draft.tags.length > 0 ? ` ${draft.tags.length}` : ""}
          </CapsuleButton>
          <CapsuleButton data-archive-capsule="send" active={sendOpen} onClick={() => setSendOpen((v) => !v)}>
            + 보내기
          </CapsuleButton>
        </div>

        {linkOpen ? (
          <div data-archive-link-editor className="mt-2 flex items-center gap-1.5">
            <input
              value={draft.link}
              onChange={(event) => set("link", event.target.value)}
              placeholder="https://"
              inputMode="url"
              aria-label="링크"
              className="min-w-0 flex-1 rounded-lg border border-paper-300 bg-white px-2.5 py-1.5 text-[calc(13.5px*var(--fs))] outline-none focus:border-ink-500"
            />
            {draft.link.trim() && openLinkHref ? (
              <a
                href={openLinkHref}
                target="_blank"
                rel="noopener noreferrer"
                className="flex-none whitespace-nowrap rounded-full px-2 py-1 text-[calc(12.5px*var(--fs))] font-medium text-ink-500 hover:bg-paper-200 hover:text-ink-900"
              >
                열기 ↗
              </a>
            ) : null}
          </div>
        ) : null}

        {photoOpen || draft.photos.length > 0 ? (
          <div data-archive-photos className="mt-2">
            <PhotoGallery photos={draft.photos} className="mb-2" />
            {photoOpen ? <PhotoEditor photos={draft.photos} onChange={(next) => set("photos", next)} /> : null}
          </div>
        ) : null}

        {tagOpen || draft.tags.length > 0 ? (
          <div data-archive-tags className="mt-2 space-y-1.5">
            {tagOpen ? (
              <TagPickerInline tags={draft.tags} onChange={(tags) => set("tags", tags)} />
            ) : (
              <div className="flex flex-wrap gap-1">
                {draft.tags.map((tag) => (
                  <span key={tag} className="chip border border-paper-300 bg-paper-100 text-ink-600">
                    #{tag}
                  </span>
                ))}
              </div>
            )}
          </div>
        ) : null}

        {sendOpen ? (
          <div data-archive-send-row className="mt-2 flex flex-wrap items-center gap-1.5 rounded-xl border border-paper-300 bg-paper-50 p-2">
            <span className="mr-1 whitespace-nowrap text-[calc(12px*var(--fs))] font-semibold text-ink-500">보내기</span>
            <button
              type="button"
              data-archive-send-task
              onClick={() => {
                send.toTask(entry);
                setSendOpen(false);
              }}
              className="btn-outline btn-xs"
            >
              <ListIcon size={11} /> 할 일로 보내기
            </button>
            <button
              type="button"
              data-archive-send-event
              onClick={() => {
                send.toEvent(entry);
                setSendOpen(false);
              }}
              className="btn-outline btn-xs"
            >
              <CalendarIcon size={11} /> 일정으로 보내기
            </button>
          </div>
        ) : null}

        <ArchiveSendDialog
          pending={send.pending}
          busy={sending.current}
          onCancel={send.cancel}
          onConfirm={(overrides) => {
            sending.current = true;
            void send.confirm(overrides).finally(() => {
              sending.current = false;
            });
          }}
        />
      </div>
    </Modal>
  );
}

/** 본문 캡슐 옆 인라인 태그 입력 — TagInput 과 같은 규칙(Enter/쉼표로 추가, ×로 삭제). */
function TagPickerInline({ tags, onChange }: { tags: string[]; onChange: (tags: string[]) => void }) {
  const [value, setValue] = useState("");
  const commit = () => {
    const clean = value.trim().replace(/^#/, "");
    if (!clean) return;
    if (!tags.includes(clean)) onChange([...tags, clean]);
    setValue("");
  };
  return (
    <div className="flex flex-wrap items-center gap-1 rounded-xl border border-paper-300 bg-white/80 px-2 py-1.5 focus-within:border-ink-400">
      {tags.map((tag) => (
        <span key={tag} className="chip border border-paper-300 bg-paper-100 text-ink-600">
          #{tag}
          <button
            type="button"
            onClick={() => onChange(tags.filter((item) => item !== tag))}
            aria-label={`${tag} 삭제`}
            className="ml-0.5 text-ink-400 hover:text-rose-500"
          >
            ×
          </button>
        </span>
      ))}
      <input
        value={value}
        onChange={(event) => setValue(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === ",") {
            event.preventDefault();
            commit();
          } else if (event.key === "Backspace" && !value && tags.length > 0) {
            onChange(tags.slice(0, -1));
          }
        }}
        onBlur={commit}
        placeholder={tags.length === 0 ? "태그 입력 후 Enter" : ""}
        aria-label="태그 입력"
        className="min-w-[6rem] flex-1 border-none bg-transparent px-1 py-0.5 text-[calc(14px*var(--fs))] outline-none placeholder:text-ink-400"
      />
    </div>
  );
}

/** 다른 곳에서 쓰던 읽기 보기 helper — DocView 를 상세 안에서도 접근할 수 있게 재수출합니다. */
export { DocView };
