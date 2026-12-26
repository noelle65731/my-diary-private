"use client";

import { useEffect, useRef, useState } from "react";
import { useData } from "@/state/store";
import { useSettings } from "@/state/settings";
import { Modal } from "@/components/common/primitives";
import { EditorFooter, ErrorNote, ProjectPicker } from "@/components/editors/shared";
import { RichDocEditor } from "@/components/editors/RichDocEditor";
import {
  CapsuleButton,
  MetaChip,
  SheetBar,
  SheetHeaderRow,
  SheetTitleInput,
} from "@/components/editors/entry-sheet";
import { ENTRY_THEME } from "@/components/editors/entry-theme";
import { DateInputWithDay, QuickDateBar } from "@/components/common/detail";
import { diaryTitle, formatDotDate, todayISO } from "@/lib/date";
import { filterSelectableProjects } from "@/lib/project-select";
import { cn } from "@/lib/utils";
import { BINDER_KINDS, type BinderEntry, type BinderKind } from "@/lib/types";
import { docEqual, docFromMarkdown, docToMarkdown, emptyDoc, type Doc } from "@/lib/doc";
import { PhotoEditor, PhotoGallery } from "@/components/common/PhotoField";
import { CalendarIcon, PinIcon } from "@/components/icons";
import { draftStorageKey, isDocLike, useDraftAutosave } from "@/lib/draft-autosave";
import { DraftRecoveryBanner } from "@/components/common/DraftRecoveryBanner";

export interface BinderDraft {
  date?: string;
  kind?: BinderKind;
}

interface FormState {
  title: string;
  kind: BinderKind;
  date: string;
  body: string;
  tags: string[];
  favorite: boolean;
  archiveFlag: boolean;
  photos: string[];
  /** A104(P1-1): 이 기록을 보여 줄 프로젝트 — 일기·노트의 `태그`에 `proj:<id>`로 저장됩니다. */
  projectIds: string[];
}

/**
 * A118 (안 B) 바인더 새 일기·노트 — 상세와 같은 문법.
 * 웜 브라운 바 · 큰 제목 · 한 줄 메타 · 날씨·기분 스탬프 · 접이식 툴바 · 연결 프로젝트.
 */
export function BinderEditor({
  open,
  entryId,
  draft,
  onClose,
}: {
  open: boolean;
  entryId?: string | null;
  draft?: BinderDraft;
  onClose: () => void;
}) {
  if (!open) return null;
  return (
    <BinderEditorInner
      key={entryId ?? `new-${draft?.date ?? ""}-${draft?.kind ?? ""}`}
      entryId={entryId ?? null}
      draft={draft}
      onClose={onClose}
    />
  );
}

function BinderEditorInner({
  entryId,
  draft,
  onClose,
}: {
  entryId: string | null;
  draft?: BinderDraft;
  onClose: () => void;
}) {
  const { data, create, update, remove, fetchBody, saveBody } = useData();
  const { settings } = useSettings();
  const theme = ENTRY_THEME.binder;
  const existing = entryId ? data.binder.find((item) => item.id === entryId) ?? null : null;
  const initial = (): FormState =>
    existing
      ? {
          title: existing.title,
          kind: existing.kind,
          date: existing.date ?? todayISO(),
          body: existing.body,
          tags: existing.tags,
          favorite: existing.favorite,
          archiveFlag: existing.archiveFlag,
          photos: existing.photos ?? [],
          projectIds: existing.projectIds ?? [],
        }
      : {
          title: "",
          kind: draft?.kind ?? "일기",
          date: draft?.date ?? todayISO(),
          body: "",
          tags: [],
          favorite: false,
          archiveFlag: false,
          photos: [],
          projectIds: [],
        };

  const [form, setForm] = useState<FormState>(initial);
  const [doc, setDoc] = useState<Doc>(() => docFromMarkdown(existing?.body ?? ""));
  const [error, setError] = useState<string | null>(null);
  /** A16: closing the window saves what was written — compare with the opening state. */
  const initialForm = useRef<FormState | null>(null);
  const initialDoc = useRef<Doc | null>(null);
  if (initialForm.current === null) initialForm.current = initial();
  if (initialDoc.current === null) initialDoc.current = docFromMarkdown(existing?.body ?? "");

  const closing = useRef(false);
  const [kindOpen, setKindOpen] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [tagOpen, setTagOpen] = useState(false);
  const [tagDraft, setTagDraft] = useState("");
  const [projOpen, setProjOpen] = useState(false);
  /** A123: 작성 중 글 날아감 방지 — 미저장 초안을 localStorage 에 백업하고 다시 열 때 복구 제안 */
  const draftKey = draftStorageKey("binder", { id: entryId, date: draft?.date ?? null, kind: draft?.kind ?? null });
  const draftBackup = useDraftAutosave({
    storageKey: draftKey,
    data: { form, doc },
    initial: { form: initialForm.current, doc: initialDoc.current },
    itemUpdatedAt: existing?.updatedAt ?? null,
    hasContent: (d) => Boolean(d.form.title.trim() || docToMarkdown(d.doc).trim() || d.form.tags.length || d.form.photos.length),
    /* A127: 문서는 블록 id 를 빼고 마크다운으로 비교 — 열었다 닫기만 해도 초안 배너가 뜨던 오탐 방지. */
    signature: (d) => JSON.stringify({ form: d.form, doc: docToMarkdown(d.doc).trim() }),
    onResume: (d) => {
      setForm({ ...(initialForm.current as typeof d.form | null ?? d.form), ...d.form });
      setDoc(isDocLike(d.doc) ? d.doc : docFromMarkdown(""));
    },
  });

  /** A45: 저장된 서식 문서를 먼저 읽어 옵니다 — 없으면 `기록 데이터`(마크다운)에서 만듭니다. */
  useEffect(() => {
    if (!entryId) return;
    let alive = true;
    void fetchBody("binder", entryId).then((payload) => {
      if (!alive || !payload?.doc) return;
      const incoming = payload.doc;
      // 본문 글이 속성과 다르면(주간 칸에서 바로 쓴 경우) 속성 쪽을 따릅니다.
      if (docToMarkdown(incoming) !== (existing?.body ?? "").trim() && (existing?.body ?? "").trim()) return;
      setDoc(incoming);
      initialDoc.current = incoming;
    });
    return () => {
      alive = false;
    };
  }, [entryId, fetchBody, existing?.body]);

  const patch = <K extends keyof FormState>(key: K, value: FormState[K]) =>
    setForm((current) => ({ ...current, [key]: value }));

  const save = async (): Promise<boolean> => {
    const title = form.title.trim() || (form.kind === "일기" ? diaryTitle(form.date) : "제목 없는 노트");
    const markdown = docToMarkdown(doc);
    const payload: Record<string, unknown> = {
      title,
      kind: form.kind,
      date: form.date,
      body: markdown,
      tags: form.tags,
      projectIds: form.projectIds,
      favorite: form.favorite,
      archiveFlag: form.archiveFlag,
      photos: form.photos,
    };
    let id = existing?.id ?? null;
    if (existing) {
      const ok = await update("binder", existing.id, payload);
      if (!ok) {
        setError("저장하지 못했습니다. 잠시 후 다시 시도해 주세요.");
        return false;
      }
    } else {
      const created = await create("binder", payload);
      if (!created) {
        setError("저장하지 못했습니다. 잠시 후 다시 시도해 주세요.");
        return false;
      }
      id = created.id;
    }
    // A45: 서식(글자색·형광펜·인용구·강조 박스·체크리스트)은 노션 페이지 블록으로 저장합니다.
    if (id) {
      const ok = await saveBody("binder", id, doc);
      initialDoc.current = doc;
      if (!ok) {
        draftBackup.clear();
        setError("본문 서식을 저장하지 못했습니다. 글은 저장되었습니다.");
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

  /** A16: X · 바깥 클릭 · 뒤로 가기로 닫아도 쓴 내용은 저장합니다(빈 새 기록은 만들지 않음). */
  const closeWithSave = () => {
    if (closing.current) return;
    closing.current = true;
    const changed =
      JSON.stringify(form) !== JSON.stringify(initialForm.current) || !docEqual(doc, initialDoc.current ?? emptyDoc());
    const hasSomething = Boolean(form.title.trim() || docToMarkdown(doc).trim() || form.photos.length);
    void (async () => {
      try {
        if (changed && hasSomething) await save();
      } finally {
        onClose();
      }
    })();
  };

  const projects = filterSelectableProjects(data.projects, form.projectIds);
  const linkedProjects = projects.filter((item) => form.projectIds.includes(item.id));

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
          onDelete={existing ? () => void remove("binder", existing.id).then(() => { draftBackup.clear(); onClose(); }) : undefined}
          onRestore={existing ? () => void update("binder", existing.id, { trash: false }).then(onClose) : undefined}
          trashed={existing?.trash}
          saveLabel={existing ? "저장" : "추가"}
        />
      }
    >
      <SheetBar color={theme.bar} kind="binder" />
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
          saveLabel={existing ? "기록 수정" : form.kind === "일기" ? "새 일기" : "새 노트"}
          left={
            <button
              type="button"
              data-binder-kind-badge
              aria-expanded={kindOpen}
              aria-label={`종류: ${form.kind} — 눌러서 변경`}
              onClick={() => setKindOpen((v) => !v)}
              className="inline-flex flex-none items-center gap-1.5 rounded-full border border-paper-300 bg-paper-100 px-2.5 py-1 text-[calc(13px*var(--fs))] font-semibold text-ink-800 transition hover:border-ink-400"
            >
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: theme.bar }} aria-hidden="true" />
              {form.kind}
              <span aria-hidden="true" className="text-[0.72em] opacity-60">▾</span>
            </button>
          }
        />

        {kindOpen ? (
          <div
            data-binder-kind-picker
            className="mt-2 flex flex-wrap items-center gap-1.5 rounded-xl border border-paper-200 bg-paper-50 p-2"
          >
            {BINDER_KINDS.map((kind) => {
              const active = form.kind === kind;
              return (
                <button
                  key={kind}
                  type="button"
                  onClick={() => {
                    patch("kind", kind);
                    setKindOpen(false);
                  }}
                  aria-pressed={active}
                  className={cn(
                    "chip border transition",
                    active ? "border-transparent text-white" : "border-paper-300 bg-white text-ink-600 hover:border-ink-400",
                  )}
                  style={active ? { backgroundColor: theme.bar } : undefined}
                >
                  {kind}
                </button>
              );
            })}
          </div>
        ) : null}

        <SheetTitleInput
          autoFocus
          value={form.title}
          onChange={(value) => patch("title", value)}
          onEnter={() => void saveAndClose()}
          placeholder={form.kind === "일기" ? "오늘의 제목" : "노트 제목"}
        />

        <div className="mt-1 flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1" data-binder-meta-row>
          <MetaChip
            data-binder-date-chip
            active={dateOpen}
            onClick={() => setDateOpen((v) => !v)}
            aria-label={`날짜 ${formatDotDate(form.date) || "없음"} — 눌러서 변경`}
          >
            <CalendarIcon size={11} />
            {formatDotDate(form.date) || "날짜 선택"}
          </MetaChip>
          <MetaChip
            data-binder-favorite
            active={form.favorite}
            aria-label={form.favorite ? "고정 끄기" : "고정 켜기"}
            onClick={() => patch("favorite", !form.favorite)}
          >
            <PinIcon size={11} filled={form.favorite} /> 고정
          </MetaChip>
          <MetaChip
            data-binder-archive-flag
            active={form.archiveFlag}
            aria-label={form.archiveFlag ? "아카이브에 표시 끄기" : "아카이브에 표시 켜기"}
            onClick={() => patch("archiveFlag", !form.archiveFlag)}
          >
            아카이브에 표시
          </MetaChip>
          <MetaChip
            data-binder-project-chip
            active={projOpen}
            onClick={() => setProjOpen((v) => !v)}
            aria-label="연결 프로젝트"
          >
            연결 프로젝트 {form.projectIds.length > 0 ? form.projectIds.length : ""}
          </MetaChip>
        </div>

        {dateOpen ? (
          <div data-binder-date-editor className="mt-1 flex flex-wrap items-center gap-1.5 rounded-xl border border-paper-200 bg-paper-50 p-2">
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

        {projOpen ? (
          <div data-binder-projects className="mt-2 rounded-xl border border-paper-200 bg-paper-50 p-2">
            <p className="mb-1.5 text-[calc(12px*var(--fs))] font-semibold text-ink-500">연결 프로젝트</p>
            <ProjectPicker
              projects={projects}
              value={form.projectIds}
              onChange={(ids) => patch("projectIds", ids)}
            />
          </div>
        ) : linkedProjects.length > 0 ? (
          <div data-binder-projects-summary className="mt-2 flex flex-wrap items-center gap-1">
            <span className="text-[calc(12px*var(--fs))] font-semibold text-ink-400">연결 프로젝트</span>
            {linkedProjects.map((project) => (
              <span key={project.id} className="chip border border-paper-300 bg-paper-100 text-ink-600">
                {project.title}
              </span>
            ))}
          </div>
        ) : null}

        <div className="mt-2">
          <RichDocEditor
            doc={doc}
            onChange={setDoc}
            paper={settings.binderPaper}
            minHeight={240}
            showStamp
            collapsibleToolbar
            minimal
            placeholder="오늘 있었던 일을 적어 보세요."
            onSaveRequest={() => void saveAndClose()}
          />
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5" data-binder-capsules>
          <CapsuleButton
            data-binder-capsule="photo"
            active={photoOpen || form.photos.length > 0}
            onClick={() => setPhotoOpen((v) => !v)}
          >
            + 사진{form.photos.length > 0 ? ` ${form.photos.length}` : ""}
          </CapsuleButton>
          <CapsuleButton
            data-binder-capsule="tag"
            active={tagOpen || form.tags.length > 0}
            onClick={() => setTagOpen((v) => !v)}
          >
            + 태그{form.tags.length > 0 ? ` ${form.tags.length}` : ""}
          </CapsuleButton>
          <CapsuleButton data-binder-capsule="project" active={projOpen} onClick={() => setProjOpen((v) => !v)}>
            + 프로젝트
          </CapsuleButton>
        </div>

        {photoOpen || form.photos.length > 0 ? (
          <div data-binder-photos className="mt-2">
            <PhotoGallery photos={form.photos} className="mb-2" />
            {photoOpen ? <PhotoEditor photos={form.photos} onChange={(next) => patch("photos", next)} /> : null}
          </div>
        ) : null}

        {tagOpen || form.tags.length > 0 ? (
          <div data-binder-tags className="mt-2">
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
