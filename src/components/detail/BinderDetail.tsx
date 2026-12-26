"use client";

import { useEffect, useRef, useState } from "react";
import { useData } from "@/state/store";
import { useSettings } from "@/state/settings";
import { useUi } from "@/state/ui";
import {
  DateInputWithDay,
  QuickDateBar,
  SavePhase,
  useCommitOnLeave,
  useDetailDraft,
} from "@/components/common/detail";
import { Modal } from "@/components/common/primitives";
import { ProjectPicker } from "@/components/editors/shared";
import { RichDocEditor } from "@/components/editors/RichDocEditor";
import {
  CapsuleButton,
  MetaChip,
  SheetActionButton,
  SheetBar,
  SheetHeaderRow,
  SheetTitleInput,
} from "@/components/editors/entry-sheet";
import { ENTRY_THEME } from "@/components/editors/entry-theme";
import { formatDotDate, formatStampLine, todayISO } from "@/lib/date";
import { filterSelectableProjects } from "@/lib/project-select";
import { BINDER_KINDS, type BinderEntry, type BinderKind } from "@/lib/types";
import { notionPageUrl, cn } from "@/lib/utils";
import { PhotoEditor, PhotoGallery } from "@/components/common/PhotoField";
import { docFromMarkdown, docToMarkdown, type Doc } from "@/lib/doc";
import { ArrowUpRightIcon, CalendarIcon, CopyIcon, PinIcon, TrashIcon } from "@/components/icons";
import { draftStorageKey, isDocLike, useDraftAutosave } from "@/lib/draft-autosave";
import { DraftRecoveryBanner } from "@/components/common/DraftRecoveryBanner";

interface BinderForm {
  title: string;
  kind: BinderKind;
  date: string;
  body: string;
  tags: string[];
  favorite: boolean;
  archiveFlag: boolean;
  photos: string[];
  /** A118(B8): 연결 프로젝트 — 상세에서도 확인·변경합니다. */
  projectIds: string[];
}

function formFromEntry(entry: BinderEntry): BinderForm {
  return {
    title: entry.title,
    kind: entry.kind,
    date: entry.date ?? todayISO(),
    body: entry.body,
    tags: entry.tags,
    favorite: entry.favorite,
    archiveFlag: entry.archiveFlag,
    photos: entry.photos ?? [],
    projectIds: entry.projectIds ?? [],
  };
}

function buildPatch(draft: BinderForm, changed: string[]): Record<string, unknown> {
  const patch: Record<string, unknown> = {};
  const has = (key: string) => changed.includes(key);
  if (has("title")) patch.title = draft.title.trim();
  if (has("kind")) patch.kind = draft.kind;
  if (has("date")) patch.date = draft.date;
  if (has("body")) patch.body = draft.body;
  if (has("tags")) patch.tags = draft.tags;
  if (has("favorite")) patch.favorite = draft.favorite;
  if (has("archiveFlag")) patch.archiveFlag = draft.archiveFlag;
  if (has("photos")) patch.photos = draft.photos;
  if (has("projectIds")) patch.projectIds = draft.projectIds;
  return patch;
}

/**
 * A118 (안 B · 초미니멀 읽기 중심형) 바인더 상세.
 * - 상단 6px 웜 브라운(#5C4332) 바 · 단일 닫기 ✕ · 자동 저장 상태
 * - 날씨·기분 스탬프 유지(바인더 전용 도메인) · 접이식 툴바 · 연결 프로젝트(B8)
 */
export function BinderDetail({
  open,
  entryId,
  onBack,
  onCloseDetail,
}: {
  open: boolean;
  entryId: string | null;
  onBack: () => void;
  onCloseDetail: () => void;
}) {
  const { data } = useData();
  const entry = entryId ? data.binder.find((item) => item.id === entryId) ?? null : null;
  if (!open || !entry) return null;
  return <BinderDetailInner key={entry.id} entry={entry} onBack={onBack} onCloseDetail={onCloseDetail} />;
}

function BinderDetailInner({
  entry,
  onBack,
  onCloseDetail,
}: {
  entry: BinderEntry;
  onBack: () => void;
  onCloseDetail: () => void;
}) {
  const { data, update, remove, fetchBody, saveBody } = useData();
  const { settings } = useSettings();
  const { notify } = useUi();
  const theme = ENTRY_THEME.binder;
  const { draft, set, markSaved, changedKeys, isDirty } = useDetailDraft<BinderForm>(formFromEntry(entry));
  const [phase, setPhase] = useState<SavePhase>("idle");

  const [kindOpen, setKindOpen] = useState(false);
  const [dateOpen, setDateOpen] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [tagOpen, setTagOpen] = useState(false);
  const [tagDraft, setTagDraft] = useState("");
  /** 연결 프로젝트 — 값이 있으면 접힌 채 이름만 보이고, 칩을 누르면 고르는 칸이 열립니다. */
  const [projOpen, setProjOpen] = useState(false);

  /** 본문 서식 문서 — 처음에는 `기록 데이터` 에서 만들고, 저장된 블록이 있으면 그것을 씁니다. */
  const [doc, setDoc] = useState<Doc>(() => docFromMarkdown(entry.body));
  const docSaved = useRef<string>(docToMarkdown(doc));

  /** A123: 작성 중 글 날아감 방지 — 미저장 초안을 localStorage 에 백업하고 다시 열 때 복구 제안 */
  const draftKey = draftStorageKey("binder", { id: entry.id });
  const draftBackup = useDraftAutosave({
    storageKey: draftKey,
    data: { draft, doc },
    initial: { draft: formFromEntry(entry), doc: docFromMarkdown(entry.body) },
    itemUpdatedAt: entry.updatedAt ?? null,
    hasContent: (d) => Boolean(d.draft.title.trim() || docToMarkdown(d.doc).trim() || d.draft.tags.length),
    /* A127: 문서는 블록 id 를 빼고 마크다운으로 비교 — 열었다 닫기만 해도 초안 배너가 뜨던 오탐 방지. */
    signature: (d) => JSON.stringify({ draft: d.draft, doc: docToMarkdown(d.doc).trim() }),
    onResume: (d) => {
      (Object.keys(d.draft) as (keyof BinderForm)[]).forEach((key) => set(key, d.draft[key]));
      setDoc(isDocLike(d.doc) ? d.doc : docFromMarkdown(entry.body));
    },
  });

  useEffect(() => {
    let alive = true;
    void fetchBody("binder", entry.id).then((payload) => {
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
    const patch = buildPatch(draft, changedKeys as string[]);
    if (bodyDirty) patch.body = docToMarkdown(doc);
    if (Object.keys(patch).length > 0) {
      const ok = await update("binder", entry.id, patch);
      if (!ok) return false;
      markSaved();
    }
    if (bodyDirty) {
      const ok = await saveBody("binder", entry.id, doc);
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

  const projects = filterSelectableProjects(data.projects, draft.projectIds);
  const linkedProjects = projects.filter((item) => draft.projectIds.includes(item.id));
  const notionUrl = notionPageUrl(entry);

  const copyText = async () => {
    const text = `${draft.title.trim()}\n\n${docToMarkdown(doc).trim()}`.trim();
    try {
      await navigator.clipboard.writeText(text);
      notify("복사했습니다");
    } catch {
      notify("복사를 하지 못했습니다", "error");
    }
  };

  const addTag = () => {
    const clean = tagDraft.trim().replace(/^#/, "");
    if (!clean) return;
    if (!draft.tags.includes(clean)) set("tags", [...draft.tags, clean]);
    setTagDraft("");
  };

  return (
    <Modal
      open
      onClose={() => leave(onCloseDetail)}
      hideHeader
      size="lg"
      bodyClassName="!px-0 !py-0"
      footer={
        <div className="flex items-center gap-1" data-binder-action-bar>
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
          <SheetActionButton data-binder-copy onClick={() => void copyText()}>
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
                onClick={() => void update("binder", entry.id, { trash: false })}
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
                  void remove("binder", entry.id);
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
      <SheetBar color={theme.bar} kind="binder" />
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
              data-binder-kind-badge
              aria-expanded={kindOpen}
              aria-label={`종류: ${draft.kind} — 눌러서 변경`}
              onClick={() => setKindOpen((v) => !v)}
              className="inline-flex flex-none items-center gap-1.5 rounded-full border border-paper-300 bg-paper-100 px-2.5 py-1 text-[calc(13px*var(--fs))] font-semibold text-ink-800 transition hover:border-ink-400"
            >
              <span className="h-2 w-2 rounded-full" style={{ backgroundColor: theme.bar }} aria-hidden="true" />
              {draft.kind}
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
              const active = draft.kind === kind;
              return (
                <button
                  key={kind}
                  type="button"
                  onClick={() => {
                    set("kind", kind);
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
          value={draft.title}
          onChange={(value) => set("title", value)}
          onEnter={() => void saveNow()}
          invalid={invalidField === "title"}
        />

        <div className="mt-1 flex flex-nowrap items-center gap-1.5 overflow-x-auto pb-1" data-binder-meta-row>
          <MetaChip
            data-binder-date-chip
            active={dateOpen}
            onClick={() => setDateOpen((v) => !v)}
            aria-label={`날짜 ${formatDotDate(draft.date) || "없음"} — 눌러서 변경`}
          >
            <CalendarIcon size={11} />
            {formatDotDate(draft.date) || "날짜 선택"}
          </MetaChip>
          <MetaChip
            data-binder-favorite
            active={draft.favorite}
            aria-label={draft.favorite ? "고정 끄기" : "고정 켜기"}
            onClick={() => set("favorite", !draft.favorite)}
          >
            <PinIcon size={11} filled={draft.favorite} /> 고정
          </MetaChip>
          <MetaChip
            data-binder-archive-flag
            active={draft.archiveFlag}
            aria-label={draft.archiveFlag ? "아카이브에 표시 끄기" : "아카이브에 표시 켜기"}
            onClick={() => set("archiveFlag", !draft.archiveFlag)}
          >
            아카이브에 표시
          </MetaChip>
          {/* A119: 상단 `연결 프로젝트` 칩과 하단 `+ 프로젝트` 캡슐이 중복이고 모바일에서 상단이 잘려
              상단 칩은 제거했습니다. 연결 프로젝트는 하단 `+ 프로젝트` 캡슐 하나로 열고 닫습니다. */}
        </div>

        {/* A119: 작성·수정 일시(시:분) */}
        {formatStampLine(entry.createdAt, entry.updatedAt) ? (
          <p data-binder-stamp="true" className="mb-1 mt-1 text-[calc(12px*var(--fs))] tabular-nums text-ink-400">
            {formatStampLine(entry.createdAt, entry.updatedAt)}
          </p>
        ) : null}

        {dateOpen ? (
          <div data-binder-date-editor className="mt-1 flex flex-wrap items-center gap-1.5 rounded-xl border border-paper-200 bg-paper-50 p-2">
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

        {/* 연결 프로젝트 (B8) — 값이 있으면 접혀 있어도 이름이 보입니다. */}
        {projOpen ? (
          <div
            data-binder-projects
            className="mt-2 rounded-xl border border-paper-200 bg-paper-50 p-2"
          >
            <p className="mb-1.5 text-[calc(12px*var(--fs))] font-semibold text-ink-500">연결 프로젝트</p>
            <ProjectPicker
              projects={projects}
              value={draft.projectIds}
              onChange={(ids) => set("projectIds", ids)}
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

        {/* 본문 — 날씨·기분 스탬프 유지(바인더 전용) + 접이식 툴바 */}
        <div className="mt-2" data-binder-body-editor>
          <RichDocEditor
            doc={doc}
            onChange={setDoc}
            paper={settings.binderPaper}
            minHeight={260}
            showStamp
            collapsibleToolbar
            minimal
            placeholder="오늘 있었던 일을 적어 보세요."
            onSaveRequest={() => void saveNow()}
          />
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5" data-binder-capsules>
          <CapsuleButton
            data-binder-capsule="photo"
            active={photoOpen || draft.photos.length > 0}
            onClick={() => setPhotoOpen((v) => !v)}
          >
            + 사진{draft.photos.length > 0 ? ` ${draft.photos.length}` : ""}
          </CapsuleButton>
          <CapsuleButton
            data-binder-capsule="tag"
            active={tagOpen || draft.tags.length > 0}
            onClick={() => setTagOpen((v) => !v)}
          >
            + 태그{draft.tags.length > 0 ? ` ${draft.tags.length}` : ""}
          </CapsuleButton>
          <CapsuleButton data-binder-capsule="project" active={projOpen} onClick={() => setProjOpen((v) => !v)}>
            + 프로젝트
          </CapsuleButton>
        </div>

        {photoOpen || draft.photos.length > 0 ? (
          <div data-binder-photos className="mt-2">
            <PhotoGallery photos={draft.photos} className="mb-2" />
            {photoOpen ? <PhotoEditor photos={draft.photos} onChange={(next) => set("photos", next)} /> : null}
          </div>
        ) : null}

        {tagOpen || draft.tags.length > 0 ? (
          <div data-binder-tags className="mt-2">
            {tagOpen ? (
              <div className="flex flex-wrap items-center gap-1 rounded-xl border border-paper-300 bg-white/80 px-2 py-1.5 focus-within:border-ink-400">
                {draft.tags.map((tag) => (
                  <span key={tag} className="chip border border-paper-300 bg-paper-100 text-ink-600">
                    #{tag}
                    <button
                      type="button"
                      onClick={() => set("tags", draft.tags.filter((item) => item !== tag))}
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
                    } else if (event.key === "Backspace" && !tagDraft && draft.tags.length > 0) {
                      set("tags", draft.tags.slice(0, -1));
                    }
                  }}
                  onBlur={addTag}
                  placeholder={draft.tags.length === 0 ? "태그 입력 후 Enter" : ""}
                  aria-label="태그 입력"
                  className="min-w-[6rem] flex-1 border-none bg-transparent px-1 py-0.5 text-[calc(14px*var(--fs))] outline-none placeholder:text-ink-400"
                />
              </div>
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
      </div>
    </Modal>
  );
}
