"use client";

import { useRef, useState, useEffect } from "react";
import { useData } from "@/state/store";
import { Modal, StarRating } from "@/components/common/primitives";
import { EditorFooter, ErrorNote, NewKindChip } from "@/components/editors/shared";
import { RichDocEditor } from "@/components/editors/RichDocEditor";
import {
  CapsuleButton,
  MetaChip,
  SheetBar,
  SheetHeaderRow,
  SheetTitleInput,
} from "@/components/editors/entry-sheet";
import { ENTRY_THEME } from "@/components/editors/entry-theme";
import {
  DateInputWithDay,
  QuickDateBar,
  WeekdayBadge,
} from "@/components/common/detail";
import { formatDotDate, todayISO } from "@/lib/date";
import { cn } from "@/lib/utils";
import type { ArchiveKind } from "@/lib/types";
import { useArchiveKinds } from "@/state/archive-kinds";
import { useArchiveLook } from "@/state/archive-look";
import { PhotoEditor, PhotoGallery } from "@/components/common/PhotoField";
import { docEqual, docFromMarkdown, docToMarkdown, type Doc } from "@/lib/doc";
import { CalendarIcon, PinIcon, StarIcon } from "@/components/icons";
import { draftStorageKey, isDocLike, useDraftAutosave } from "@/lib/draft-autosave";
import { DraftRecoveryBanner } from "@/components/common/DraftRecoveryBanner";

export interface ArchiveDraft {
  kind?: ArchiveKind;
  date?: string;
}

interface FormState {
  title: string;
  kind: ArchiveKind;
  date: string;
  rating: number | null;
  link: string;
  tags: string[];
  favorite: boolean;
  photos: string[];
  endDate: string;
  endTime: string;
}

/**
 * A118 (안 B) 아카이브 새 담기 — 상세와 같은 문법.
 * 버건디 바 · 파스텔 분류 배지 · 큰 제목 · 한 줄 메타 · 접이식 툴바 · `+` 캡슐.
 * `기타(memo)` 입력은 없습니다(본문 하나로 통합).
 */
export function ArchiveEditor({
  open,
  archiveId,
  draft,
  onClose,
}: {
  open: boolean;
  archiveId?: string | null;
  draft?: ArchiveDraft;
  onClose: () => void;
}) {
  if (!open) return null;
  return (
    <ArchiveEditorInner
      key={archiveId ?? `new-${draft?.kind ?? ""}-${draft?.date ?? ""}`}
      archiveId={archiveId ?? null}
      draft={draft}
      onClose={onClose}
    />
  );
}

function ArchiveEditorInner({
  archiveId,
  draft,
  onClose,
}: {
  archiveId: string | null;
  draft?: ArchiveDraft;
  onClose: () => void;
}) {
  const { data, create, update, remove, fetchBody, saveBody } = useData();
  const existing = archiveId ? data.archive.find((item) => item.id === archiveId) ?? null : null;
  const initialForm = (): FormState =>
    existing
      ? {
          title: existing.title,
          kind: existing.kind,
          date: existing.date ?? todayISO(),
          rating: existing.rating,
          link: existing.link,
          tags: existing.tags,
          favorite: existing.favorite,
          photos: existing.photos ?? [],
          endDate: existing.endDate ?? "",
          endTime: existing.endTime ?? "",
        }
      : {
          title: "",
          kind: draft?.kind ?? "메모",
          date: draft?.date ?? todayISO(),
          rating: null,
          link: "",
          tags: [],
          favorite: false,
          photos: [],
          endDate: "",
          endTime: "",
        };
  const [form, setForm] = useState<FormState>(initialForm);
  const initialRef = useRef<FormState | null>(null);
  if (initialRef.current === null) initialRef.current = initialForm();

  const [doc, setDoc] = useState<Doc>(() => docFromMarkdown(existing?.body ?? ""));
  const initialDoc = useRef<Doc>(docFromMarkdown(existing?.body ?? ""));
  const [error, setError] = useState<string | null>(null);
  const closing = useRef(false);
  const [showEnd, setShowEnd] = useState(Boolean(existing?.endDate || existing?.endTime));
  const { kinds: archiveKinds, addKind } = useArchiveKinds();
  const look = useArchiveLook();
  const theme = ENTRY_THEME.archive;

  const [kindOpen, setKindOpen] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  const [ratingOpen, setRatingOpen] = useState(false);
  const [linkOpen, setLinkOpen] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [tagOpen, setTagOpen] = useState(false);
  const [tagDraft, setTagDraft] = useState("");
  /** A123: 작성 중 글 날아감 방지 — 미저장 초안을 localStorage 에 백업하고 다시 열 때 복구 제안 */
  const draftKey = draftStorageKey("archive", { id: archiveId, date: draft?.date ?? null, kind: draft?.kind ?? null });
  const draftBackup = useDraftAutosave({
    storageKey: draftKey,
    data: { form, doc },
    initial: { form: initialRef.current, doc: initialDoc.current },
    itemUpdatedAt: existing?.updatedAt ?? null,
    hasContent: (d) => Boolean(d.form.title.trim() || docToMarkdown(d.doc).trim() || d.form.tags.length || d.form.photos.length),
    /* A127: 문서는 블록 id 를 빼고 마크다운으로 비교 — 열었다 닫기만 해도 초안 배너가 뜨던 오탐 방지. */
    signature: (d) => JSON.stringify({ form: d.form, doc: docToMarkdown(d.doc).trim() }),
    onResume: (d) => {
      setForm({ ...(initialRef.current as typeof d.form | null ?? d.form), ...d.form });
      setDoc(isDocLike(d.doc) ? d.doc : docFromMarkdown(""));
    },
  });

  useEffect(() => {
    if (!archiveId) return;
    let alive = true;
    void fetchBody("archive", archiveId).then((payload) => {
      if (!alive || !payload?.doc) return;
      if ((existing?.body ?? "").trim() && docToMarkdown(payload.doc) !== (existing?.body ?? "").trim()) return;
      setDoc(payload.doc);
      initialDoc.current = payload.doc;
    });
    return () => {
      alive = false;
    };
  }, [archiveId, fetchBody, existing?.body]);

  const patch = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const save = async (): Promise<boolean> => {
    if (!form.title.trim()) {
      setError("제목을 입력해 주세요.");
      return false;
    }
    const payload: Record<string, unknown> = {
      title: form.title.trim(),
      kind: form.kind,
      date: form.date,
      baseDate: form.date,
      rating: form.rating,
      link: form.link,
      body: docToMarkdown(doc).replace(/\r\n/g, "\n"),
      favorite: form.favorite,
      photos: form.photos,
      endDate: showEnd ? form.endDate || null : null,
      endTime: showEnd ? form.endTime || null : null,
      tags: form.tags,
    };
    let id = existing?.id ?? null;
    if (existing) {
      const ok = await update("archive", existing.id, payload);
      if (!ok) {
        setError("저장하지 못했습니다. 잠시 후 다시 시도해 주세요.");
        return false;
      }
    } else {
      const created = await create("archive", payload);
      if (!created) {
        setError("저장하지 못했습니다. 잠시 후 다시 시도해 주세요.");
        return false;
      }
      id = created.id;
    }
    if (id) {
      const ok = await saveBody("archive", id, doc);
      initialDoc.current = doc;
      if (!ok) {
        draftBackup.clear();
        setError("메모 서식을 저장하지 못했습니다. 글은 저장되었습니다.");
        return true;
      }
    }
    draftBackup.clear();
    return true;
  };

  /** A126: 제목 Enter·Ctrl/⌘+Enter — 저장 버튼과 같은 동작(저장 후 닫기). */
  const saveAndClose = (): Promise<boolean> =>
    save().then((ok) => {
      if (ok) onClose();
      return ok;
    });

  /** X · 바깥 클릭 · 뒤로 가기로 닫아도 고친 내용은 저장합니다. */
  const closeWithSave = () => {
    if (closing.current) return;
    closing.current = true;
    const changed = JSON.stringify(form) !== JSON.stringify(initialRef.current) || !docEqual(doc, initialDoc.current);
    void (async () => {
      try {
        if (changed && form.title.trim()) await save();
      } finally {
        onClose();
      }
    })();
  };

  const badgeStyle = look.styleOf(form.kind);
  const linkDomain = (() => {
    const value = form.link.trim();
    if (!value) return "";
    try {
      return new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`).hostname.replace(/^www\./, "");
    } catch {
      return value.slice(0, 28);
    }
  })();

  const addTag = () => {
    const clean = tagDraft.trim().replace(/^#/, "");
    if (!clean) return;
    if (!form.tags.includes(clean)) patch("tags", [...form.tags, clean]);
    setTagDraft("");
  };

  return (
    <Modal
      open
      onClose={closeWithSave}
      hideHeader
      size="lg"
      bodyClassName="!px-0 !py-0"
      footer={
        <EditorFooter
          onClose={closeWithSave}
          onSave={() => saveAndClose()}
          onDelete={existing ? () => void remove("archive", existing.id).then(() => { draftBackup.clear(); onClose(); }) : undefined}
          onRestore={existing ? () => void update("archive", existing.id, { trash: false }).then(onClose) : undefined}
          trashed={existing?.trash}
          saveLabel="저장"
        />
      }
    >
      <SheetBar color={theme.bar} kind="archive" />
      {draftBackup.pendingSavedAt ? (
        <div className="px-4 pt-2 sm:px-6">
          <DraftRecoveryBanner savedAt={draftBackup.pendingSavedAt} onResume={draftBackup.resume} onDiscard={draftBackup.discard} />
        </div>
      ) : null}

      <div
        className="px-4 pb-5 pt-2.5 sm:px-6"
        onKeyDown={(event) => {
          if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            void saveAndClose();
          }
        }}
      >
        <SheetHeaderRow
          onClose={closeWithSave}
          saveLabel={existing ? "아카이브 수정" : "새 메모"}
          left={
            <button
              type="button"
              data-archive-kind-badge
              aria-expanded={kindOpen}
              aria-label={`분류: ${form.kind} — 눌러서 변경`}
              onClick={() => setKindOpen((v) => !v)}
              className={cn(
                "inline-flex flex-none items-center gap-1.5 rounded-full px-2.5 py-1 text-[calc(13px*var(--fs))] font-semibold transition",
                badgeStyle.pill,
              )}
              style={kindOpen ? { boxShadow: `0 0 0 2px ${theme.bar}` } : undefined}
            >
              <span className={cn("h-2 w-2 rounded-full", badgeStyle.dot)} aria-hidden="true" />
              {form.kind}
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
                    patch("kind", kind);
                    setKindOpen(false);
                  }}
                  aria-pressed={form.kind === kind}
                  className={cn(
                    "chip inline-flex items-center gap-1.5 border transition",
                    kStyle.pill,
                    form.kind === kind ? "border-ink-900" : "border-transparent hover:border-paper-400",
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
                patch("kind", name);
                setKindOpen(false);
              }}
            />
          </div>
        ) : null}

        <SheetTitleInput
          autoFocus
          value={form.title}
          onChange={(value) => patch("title", value)}
          onEnter={() => void saveAndClose()}
          placeholder="제목 없음"
        />

        <div className="mt-1 flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1" data-archive-meta-row>
          <MetaChip
            data-archive-date-chip
            active={dateOpen}
            onClick={() => setDateOpen((v) => !v)}
            aria-label={`날짜 ${formatDotDate(form.date) || "없음"} — 눌러서 변경`}
          >
            <CalendarIcon size={11} />
            {formatDotDate(form.date) || "날짜 선택"}
          </MetaChip>
          <MetaChip
            data-archive-rating-chip
            active={ratingOpen || Boolean(form.rating)}
            onClick={() => setRatingOpen((v) => !v)}
            aria-label="별점"
          >
            <StarIcon size={11} filled={Boolean(form.rating)} className={form.rating ? "text-amber-400" : undefined} />
            {form.rating ? form.rating : "별점"}
          </MetaChip>
          {!showEnd ? (
            <MetaChip data-archive-end-toggle aria-pressed={false} onClick={() => setShowEnd(true)}>
              + 종료일·시간
            </MetaChip>
          ) : (
            <MetaChip
              data-archive-end-toggle
              aria-pressed={true}
              active
              onClick={() => {
                patch("endDate", "");
                patch("endTime", "");
                setShowEnd(false);
              }}
            >
              종료일·시간
            </MetaChip>
          )}
          <MetaChip
            data-archive-favorite
            active={form.favorite}
            aria-label={form.favorite ? "고정 끄기" : "고정 켜기"}
            onClick={() => patch("favorite", !form.favorite)}
          >
            <PinIcon size={11} filled={form.favorite} /> 고정
          </MetaChip>
          {form.link.trim() ? (
            <MetaChip data-archive-link-chip active={linkOpen} onClick={() => setLinkOpen((v) => !v)} aria-label="링크 편집">
              🔗 {linkDomain}
            </MetaChip>
          ) : null}
        </div>

        {dateOpen ? (
          <div data-archive-date-editor className="mt-1 flex flex-wrap items-center gap-1.5 rounded-xl border border-paper-200 bg-paper-50 p-2">
            <DateInputWithDay
              autoFocus
              ariaLabel="기록 날짜"
              value={form.date}
              onChange={(value) => patch("date", value)}
              onClear={() => patch("date", "")}
            />
            <QuickDateBar onPick={(iso) => { patch("date", iso); setDateOpen(false); }} />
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
            <StarRating value={form.rating} onChange={(value) => patch("rating", value)} size={20} />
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
              value={form.endDate}
              min={form.date || undefined}
              aria-label="종료일"
              onChange={(event) => patch("endDate", event.target.value)}
              className="h-7 w-[8.8rem] flex-none rounded-lg border border-paper-300 bg-white px-2 text-[calc(12px*var(--fs))] tabular-nums outline-none focus:border-ink-500"
            />
            <WeekdayBadge value={form.endDate} />
            <span className="flex-none whitespace-nowrap font-medium text-ink-500">종료 시간</span>
            <input
              type="time"
              value={form.endTime}
              aria-label="종료 시간"
              onChange={(event) => patch("endTime", event.target.value)}
              className="h-7 w-[6.5rem] flex-none rounded-lg border border-paper-300 bg-white px-1.5 text-[calc(12px*var(--fs))] tabular-nums outline-none focus:border-ink-500"
            />
          </div>
        ) : null}

        <div className="mt-2">
          <RichDocEditor
            doc={doc}
            onChange={setDoc}
            paper="plain"
            minHeight={200}
            compact
            showStamp={false}
            collapsibleToolbar
            minimal
            placeholder="내용을 적어 보세요"
            onSaveRequest={() => void saveAndClose()}
          />
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5" data-archive-capsules>
          <CapsuleButton
            data-archive-capsule="link"
            active={linkOpen || Boolean(form.link)}
            onClick={() => setLinkOpen((v) => !v)}
          >
            + 링크
          </CapsuleButton>
          <CapsuleButton
            data-archive-capsule="photo"
            active={photoOpen || form.photos.length > 0}
            onClick={() => setPhotoOpen((v) => !v)}
          >
            + 사진{form.photos.length > 0 ? ` ${form.photos.length}` : ""}
          </CapsuleButton>
          <CapsuleButton
            data-archive-capsule="tag"
            active={tagOpen || form.tags.length > 0}
            onClick={() => setTagOpen((v) => !v)}
          >
            + 태그{form.tags.length > 0 ? ` ${form.tags.length}` : ""}
          </CapsuleButton>
        </div>

        {linkOpen ? (
          <div data-archive-link-editor className="mt-2 flex items-center gap-1.5">
            <input
              value={form.link}
              onChange={(event) => patch("link", event.target.value)}
              placeholder="https://"
              inputMode="url"
              aria-label="링크"
              className="min-w-0 flex-1 rounded-lg border border-paper-300 bg-white px-2.5 py-1.5 text-[calc(13.5px*var(--fs))] outline-none focus:border-ink-500"
            />
          </div>
        ) : null}

        {photoOpen || form.photos.length > 0 ? (
          <div data-archive-photos className="mt-2">
            <PhotoGallery photos={form.photos} className="mb-2" />
            {photoOpen ? <PhotoEditor photos={form.photos} onChange={(next) => patch("photos", next)} /> : null}
          </div>
        ) : null}

        {tagOpen || form.tags.length > 0 ? (
          <div data-archive-tags className="mt-2">
            {tagOpen ? (
              <div className="flex flex-wrap items-center gap-1 rounded-xl border border-paper-300 bg-white/80 px-2 py-1.5 focus-within:border-ink-400">
                {form.tags.map((tag) => (
                  <span key={tag} className="chip border border-paper-300 bg-paper-100 text-ink-600">
                    #{tag}
                    <button
                      type="button"
                      onClick={() => patch("tags", form.tags.filter((item) => item !== tag))}
                      aria-label={`${tag} 삭제`}
                      className="ml-0.5 text-ink-400 hover:text-rose-500"
                    >
                      ×
                    </button>
                  </span>
                ))}
                <input
                  value={tagDraft}
                  onChange={(event) => setTagDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter" || event.key === ",") {
                      event.preventDefault();
                      addTag();
                    } else if (event.key === "Backspace" && !tagDraft && form.tags.length > 0) {
                      patch("tags", form.tags.slice(0, -1));
                    }
                  }}
                  onBlur={addTag}
                  placeholder={form.tags.length === 0 ? "태그 입력 후 Enter" : ""}
                  aria-label="태그 입력"
                  className="min-w-[6rem] flex-1 border-none bg-transparent px-1 py-0.5 text-[calc(14px*var(--fs))] outline-none placeholder:text-ink-400"
                />
              </div>
            ) : (
              <div className="flex flex-wrap gap-1">
                {form.tags.map((tag) => (
                  <span key={tag} className="chip border border-paper-300 bg-paper-100 text-ink-600">
                    #{tag}
                  </span>
                ))}
              </div>
            )}
          </div>
        ) : null}

        <ErrorNote message={error} />
      </div>
    </Modal>
  );
}
