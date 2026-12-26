"use client";

/**
 * A51: 아카이브 — 구글 킵 스타일 메모 보드.
 *
 * 바뀐 것
 *  · 카드가 벽돌형(메이슨리)으로, 최신 메모부터 왼쪽→오른쪽으로 놓입니다(`MasonryGrid`).
 *  · 제목·길이에 따라 본문 글자 크기와 줄 수가 달라지고, 넘치면 `…` 로 접힙니다.
 *  · 대표 사진 한 장을 카드 위에 풀폭으로 보여 줍니다(세로로 긴 사진은 잘라서).
 *  · 분류 알약이 카드 아래로 내려가고, 알약 옆에 수정 일시가 작게 붙습니다.
 *  · 고정핀이 오른쪽 위 모서리 끝으로 가고, 고정한 메모는 `고정됨` 구역에 모입니다.
 *  · 별점은 목록에서 숨기고, 위쪽 `별점` 단추로 켜고 끕니다.
 *  · 하단은 접이식 한 줄 입력 바(`QuickMemoBar`) — 누르면 펼쳐지고 바깥을 누르면 저장됩니다.
 *  · 카드 안에서 체크리스트를 바로 체크하고, 메모를 할 일·일정으로 보냅니다.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useData } from "@/state/store";
import { useSettings, type ArchiveViewKey } from "@/state/settings";
import { useTabReset, useUi } from "@/state/ui";
import { cn, truncate } from "@/lib/utils";
import { formatPeriod, formatShort, todayISO } from "@/lib/date";
import type { CalendarEvent } from "@/lib/types";
import { ARCHIVE_KINDS, isArchiveStatusMetaTag, type ArchiveEntry, type ArchiveKind as ArchiveKindType } from "@/lib/types";
import { cleanArchiveKind, useArchiveKinds } from "@/state/archive-kinds";
import { mergeArchiveKinds, moveArchiveKind } from "@/lib/archive-kind-order";
import { Modal } from "@/components/common/primitives";
import { ArchiveIcon, ArrowUpRightIcon, CheckIcon, PaletteIcon, PinIcon, PlusIcon, SearchIcon, StarIcon, TrashIcon, XIcon } from "@/components/icons";
import { EmptyState, StarRating, Switch } from "@/components/common/primitives";
import { ArchiveEditor } from "@/components/editors/ArchiveEditor";
import { ArchiveDetail } from "@/components/detail/ArchiveDetail";
import { useDnd } from "@/components/common/dnd";
import { ArchiveCard } from "@/components/archive/ArchiveCard";
import { ContextMenu } from "@/components/common/ContextMenu";
import { MasonryGrid } from "@/components/archive/MasonryGrid";
import { QuickMemoBar } from "@/components/archive/QuickMemo";
import { usePhotoAttach } from "@/components/archive/use-photo-attach";
import { useArchiveLook, KIND_COLOR_KEYS, KIND_COLOR_STYLES } from "@/state/archive-look";
import { plainBodyText } from "@/lib/archive-card";

type SortKey = "recent" | "rating" | "title";

interface MarqueeRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function ArchiveTab() {
  const { data, update, remove } = useData();
  const [ctxMenu, setCtxMenu] = useState<{ item: ArchiveEntry; x: number; y: number } | null>(null);
  const { settings, set: setSetting } = useSettings();
  const view = settings.archiveView;
  const { focus, clearFocus, notify, openTrash } = useUi();
  const dnd = useDnd();
  const look = useArchiveLook();

  /** A122: 아카이브 탭 기본은 늘 `전체` — 탭에 들어오거나 다시 누르면 전체로 돌아옵니다. */
  const [category, setCategory] = useState<"전체" | ArchiveKindType>("전체");
  /** A104/A115/A125: 기본 5종 + 사용자가 만든 분류 + 사용자 지정 순서(설정 archiveKindOrder — 기기 간 동기화). */
  const { kinds: archiveKinds, addKind, removeKind, reorderKinds, resetKindOrder } = useArchiveKinds();
  const shiftArchiveKind = (kind: string, delta: -1 | 1) => {
    const idx = archiveKinds.indexOf(kind);
    const target = idx + delta;
    if (idx < 0 || target < 0 || target >= archiveKinds.length) return;
    reorderKinds(moveArchiveKind(archiveKinds, idx, target), { silent: true });
  };
  /** A125: 분류 순서 편집 모달 — `+ 순서 편집` 버튼으로 열고, 저장을 눌러야 반영됩니다. */
  const [orderModal, setOrderModal] = useState(false);
  const [orderDraft, setOrderDraft] = useState<string[]>([]);
  const [orderDragKind, setOrderDragKind] = useState<string | null>(null);
  const [orderDragOver, setOrderDragOver] = useState<string | null>(null);
  const [kindModal, setKindModal] = useState(false);
  const [kindName, setKindName] = useState("");
  const [tag, setTag] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("recent");
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [editorId, setEditorId] = useState<string | null>(null);
  const [draft, setDraft] = useState<{ kind?: ArchiveKindType; date?: string } | null>(null);
  const [colorOpen, setColorOpen] = useState(false);
  /** A120: 모바일(<sm) 도구 더보기 시트 — 헤더를 2~3줄로 줄입니다. */
  const [moreOpen, setMoreOpen] = useState(false);
  /** A51: 하단 접이식 입력 바 */
  const [memoOpen, setMemoOpen] = useState(false);
  const [memoPhotos, setMemoPhotos] = useState<string[]>([]);
  const [dropActive, setDropActive] = useState(false);
  const photo = usePhotoAttach(memoPhotos, setMemoPhotos);

  /* A46: 여러 개 고르기 — PC 는 여백에서 끌어 상자 선택, 모바일은 `선택` 버튼. */
  const [selectMode, setSelectMode] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [marquee, setMarquee] = useState<MarqueeRect | null>(null);
  const [moveOpen, setMoveOpen] = useState(false);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const gridRef = useRef<HTMLDivElement | null>(null);
  const marqueeStart = useRef<{ x: number; y: number } | null>(null);
  const colorRef = useRef<HTMLDivElement | null>(null);

  /** A122: 탭 기본은 `전체`지만, 사용자가 설정에서 기본 분류를 바꿀 때는 그 값을 따릅니다. */
  const defaultKindRef = useRef(settings.archiveDefaultCategory);
  useEffect(() => {
    if (defaultKindRef.current === settings.archiveDefaultCategory) return;
    defaultKindRef.current = settings.archiveDefaultCategory;
    setCategory(settings.archiveDefaultCategory);
  }, [settings.archiveDefaultCategory]);

  /** A104: 고른 분류가 목록에서 사라졌으면 전체로 돌아갑니다. */
  useEffect(() => {
    if (category !== "전체" && !archiveKinds.includes(category)) setCategory("전체");
  }, [archiveKinds, category]);

  useTabReset("archive", () => {
    /* A122: 재탭(더블탭) — 전체 분류·빈 검색·기본 정렬·선택 해제로 되돌립니다. */
    setCategory("전체");
    setTag(null);
    setQuery("");
    setSort("recent");
    setPinnedOnly(false);
    setEditorId(null);
    setDraft(null);
    setSelectMode(false);
    setSelected([]);
    setMemoOpen(false);
  });

  useEffect(() => {
    if (!focus || focus.resource !== "archive") return;
    setEditorId(focus.id);
    clearFocus();
  }, [focus, clearFocus]);

  useEffect(() => {
    if (!colorOpen) return;
    const close = (event: MouseEvent) => {
      if (!colorRef.current?.contains(event.target as Node)) setColorOpen(false);
    };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, [colorOpen]);

  /** A51: 그림을 붙여넣으면(Ctrl+V) 바가 펼쳐지고 사진이 붙습니다 — PC·모바일 공통. */
  const pastePhotos = useCallback(
    (files: File[]) => {
      if (files.length === 0) return;
      setMemoOpen(true);
      void photo.addFiles(files);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [photo.addFiles],
  );

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const items = event.clipboardData?.items;
      if (!items) return;
      const files: File[] = [];
      for (const item of Array.from(items)) {
        if (item.kind !== "file" || !item.type.startsWith("image/")) continue;
        const file = item.getAsFile();
        if (file) files.push(file);
      }
      if (files.length === 0) return;
      event.preventDefault();
      pastePhotos(files);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [pastePhotos]);

  /* A120: 아카이브 휴지통은 통합 휴지통(TrashDialog · 아카이브 필터) 하나로 — 인페이지 휴지통 모드 제거 */
  const base = useMemo(() => data.archive.filter((item) => !item.trash), [data.archive]);

  /** A125: 기본 순서(사용자 순서 없음) — 모달의 `기본 순서로`가 초안을 되돌릴 때 씁니다. */
  const defaultKindOrder = useMemo(
    () => mergeArchiveKinds(settings.customArchiveKinds ?? [], base.map((item) => item.kind)),
    [settings.customArchiveKinds, base],
  );

  const openOrderModal = () => {
    setOrderDraft([...archiveKinds]);
    setOrderDragKind(null);
    setOrderDragOver(null);
    setOrderModal(true);
  };

  const moveOrderDraft = (kind: string, delta: -1 | 1) => {
    setOrderDraft((current) => {
      const idx = current.indexOf(kind);
      return moveArchiveKind(current, idx, idx + delta);
    });
  };

  /** A125: 데스크톱 끌어서 순서 바꾸기 — 핸들(⋮⋮)에서 시작해 다른 항목 위에 놓으면 그 자리로 옵니다. */
  const dropOrderKind = (from: string | null, to: string) => {
    setOrderDragKind(null);
    setOrderDragOver(null);
    if (!from || from === to) return;
    setOrderDraft((current) => {
      const fromIdx = current.indexOf(from);
      const toIdx = current.indexOf(to);
      if (fromIdx < 0 || toIdx < 0) return current;
      return moveArchiveKind(current, fromIdx, toIdx);
    });
  };

  const items = useMemo(() => {
    const filtered = base
      .filter((item) => (category === "전체" ? true : item.kind === category))
      /* A117(B6/D3): 폴더는 태그로 통합 — 태그 필터 하나만 씁니다. */
      /* A128(I14): `status:…` 내부 상태 메타 태그는 필터·검색 대상에서 제외합니다. */
      .filter((item) => (tag ? item.tags.some((itemTag) => itemTag === tag && !isArchiveStatusMetaTag(itemTag)) : true))
      .filter((item) => (pinnedOnly ? item.favorite : true))
      .filter((item) =>
        /* A117(B11): 검색에 기타(memo) 글도 포함 */
        query.trim()
          ? `${item.title} ${item.body} ${item.memo ?? ""} ${item.tags.filter((itemTag) => !isArchiveStatusMetaTag(itemTag)).join(" ")}`
              .toLowerCase()
              .includes(query.trim().toLowerCase())
          : true,
      );
    return filtered.sort((a, b) => {
      // A46: 상단 고정핀을 켠 기록이 늘 맨 위에 옵니다.
      const pinned = Number(!!b.favorite) - Number(!!a.favorite);
      if (pinned !== 0) return pinned;
      if (sort === "rating") return (b.rating ?? 0) - (a.rating ?? 0);
      if (sort === "title") return a.title.localeCompare(b.title, "ko");
      return (b.date ?? "").localeCompare(a.date ?? "");
    });
  }, [base, category, tag, pinnedOnly, query, sort]);

  /** 걸러진 목록이 바뀌면 사라진 항목은 선택에서 뺍니다. */
  useEffect(() => {
    const ids = new Set(items.map((item) => item.id));
    setSelected((current) => current.filter((id) => ids.has(id)));
  }, [items]);

  const counts = useMemo(() => {
    const map: Record<string, number> = { 전체: base.length };
    for (const kind of archiveKinds) map[kind] = 0;
    for (const item of base) map[item.kind] = (map[item.kind] ?? 0) + 1;
    return map;
  }, [base, archiveKinds]);

  const tags = useMemo(() => {
    const seen = new Map<string, number>();
    for (const item of data.archive) {
      if (item.trash) continue;
      for (const itemTag of item.tags) {
        /* A128(I14): `status:reading` 같은 내부 상태 메타 태그는 태그 필터 칩에 보이지 않습니다. */
        if (isArchiveStatusMetaTag(itemTag)) continue;
        /* A117(B6/D3): 예전 폴더 이름 태그도 일반 태그로 그대로 보입니다. */
        seen.set(itemTag, (seen.get(itemTag) ?? 0) + 1);
      }
    }
    return [...seen.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  }, [data.archive]);

  /* ── 선택 helpers ── */
  const selectedItems = items.filter((item) => selected.includes(item.id));
  const toggleSelected = (id: string) =>
    setSelected((current) => (current.includes(id) ? current.filter((value) => value !== id) : [...current, id]));
  const clearSelection = () => {
    setSelected([]);
    setSelectMode(false);
    setMoveOpen(false);
  };

  const bulkTrash = async () => {
    const targets = selectedItems;
    if (targets.length === 0) return;
    for (const item of targets) {
      await update("archive", item.id, { trash: true }, { silent: true });
    }
    notify(`${targets.length}개를 휴지통으로 옮겼습니다 — 상단 휴지통에서 되살릴 수 있어요`, "success");
    clearSelection();
  };

  /** A46: 여러 개를 한 번에 다른 분류로 옮깁니다. */
  const moveItems = async (targets: ArchiveEntry[], to: { kind?: ArchiveKindType }) => {
    if (targets.length === 0) return;
    for (const item of targets) {
      if (!to.kind) continue;
      await update("archive", item.id, { kind: to.kind }, { silent: true });
    }
    const label = to.kind ?? "";
    notify(targets.length > 1 ? `${targets.length}개를 ${label}(으)로 옮겼습니다` : `${label}(으)로 옮겼습니다`, "success");
    clearSelection();
  };

  /* ── 드래그: 카드(들)를 분류 칩 위로 ── */
  const startCardDrag = (event: React.PointerEvent<HTMLElement>, item: ArchiveEntry) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    const targets = selected.includes(item.id) && selected.length > 1 ? selectedItems : [item];
    dnd.start(
      event,
      { kind: "archive", id: item.id, label: targets.length > 1 ? `${targets.length}개` : item.title },
      (target) => {
        setDropTarget(null);
        if (!target) return;
        if (target.zone === "archive-kind" && target.data.kind) {
          void moveItems(targets, { kind: target.data.kind as ArchiveKindType });
        }
      },
      {
        getHint: (target) => {
          if (target.zone === "archive-kind" && target.data.kind) {
            const name = target.data.kind;
            setDropTarget(name);
            return `${targets.length > 1 ? `${targets.length}개를 ` : ""}${name}(으)로 옮기기`;
          }
          setDropTarget(null);
          return null;
        },
        onEnd: () => setDropTarget(null),
      },
    );
  };

  /* ── 여백에서 끌어 상자 선택 (PC) ── */
  const onGridPointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "touch") return;
    if (event.target !== event.currentTarget) return;
    if (event.button !== 0) return;
    if (!(event.currentTarget as HTMLElement).querySelector("[data-archive-card]")) return;
    event.preventDefault();
    marqueeStart.current = { x: event.clientX, y: event.clientY };
    setSelectMode(true);
    try {
      (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
    } catch {
      /* pointer capture is a nicety — the drag still works without it */
    }
  };

  const onGridPointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const start = marqueeStart.current;
    if (!start) return;
    const x = Math.min(start.x, event.clientX);
    const y = Math.min(start.y, event.clientY);
    const w = Math.abs(event.clientX - start.x);
    const h = Math.abs(event.clientY - start.y);
    setMarquee({ x, y, w, h });
    const box = { left: x, top: y, right: x + w, bottom: y + h };
    const next: string[] = [];
    gridRef.current?.querySelectorAll<HTMLElement>("[data-archive-card]").forEach((node) => {
      const rect = node.getBoundingClientRect();
      const hit = rect.left < box.right && rect.right > box.left && rect.top < box.bottom && rect.bottom > box.top;
      if (hit && node.dataset.archiveCard) next.push(node.dataset.archiveCard);
    });
    setSelected(next);
  };

  const endMarquee = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!marqueeStart.current) return;
    marqueeStart.current = null;
    setMarquee(null);
    try {
      (event.currentTarget as HTMLElement).releasePointerCapture(event.pointerId);
    } catch {
      /* capture may already be gone */
    }
  };

  const marqueeHandlers = {
    onPointerDown: onGridPointerDown,
    onPointerMove: onGridPointerMove,
    onPointerUp: endMarquee,
    onPointerCancel: endMarquee,
  };

  const openNew = () => {
    setDraft({ kind: category === "전체" ? "메모" : category, date: todayISO() });
    setEditorId(null);
  };

  /** 고정한 메모는 위 `고정됨` 구역, 나머지는 아래 벽돌 목록으로 나눕니다. */
  const pinnedItems = view === "card" ? items.filter((item) => item.favorite) : [];
  const restItems = view === "card" ? items.filter((item) => !item.favorite) : items;

  const renderCard = (item: ArchiveEntry) => (
    <ArchiveCard
      item={item}
      selectMode={selectMode}
      selected={selected.includes(item.id)}
      showRating={settings.archiveShowRating}
      onOpen={setEditorId}
      onToggleSelected={toggleSelected}
      onStartDrag={startCardDrag}
      onContextMenu={(event, target) => {
        event.preventDefault();
        event.stopPropagation();
        setCtxMenu({ item: target, x: event.clientX, y: event.clientY });
      }}
    />
  );

  return (
    <div
      className="pb-28"
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        setDropActive(true);
        setMemoOpen(true);
      }}
      onDragLeave={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        setDropActive(false);
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.files?.length) return;
        event.preventDefault();
        setDropActive(false);
        setMemoOpen(true);
        void photo.addFiles(event.dataTransfer.files);
      }}
    >
      {/* ── 머리글 ── */}
      <ContextMenu
        open={!!ctxMenu}
        x={ctxMenu?.x ?? 0}
        y={ctxMenu?.y ?? 0}
        title={ctxMenu?.item.title || "아카이브"}
        dataTestId={ctxMenu ? `archive-${ctxMenu.item.id}` : undefined}
        onClose={() => setCtxMenu(null)}
        items={
          ctxMenu
            ? [
                {
                  key: "pin",
                  label: ctxMenu.item.favorite ? "고정핀 해제" : "고정핀 켜기",
                  onClick: () => void update("archive", ctxMenu.item.id, { favorite: !ctxMenu.item.favorite }),
                },
                ...(ctxMenu.item.link
                  ? [
                      {
                        key: "link",
                        label: "링크 열기",
                        onClick: () => window.open(ctxMenu.item.link, "_blank", "noopener,noreferrer"),
                      },
                    ]
                  : []),
                {
                  key: "open",
                  label: "상세 열기",
                  onClick: () => setEditorId(ctxMenu.item.id),
                },
                {
                  key: "delete",
                  label: "삭제",
                  tone: "danger" as const,
                  dividerBefore: true,
                  onClick: () => {
                    if (!window.confirm(`‘${ctxMenu.item.title || "이 항목"}’을(를) 휴지통으로 삭제할까요?`)) return;
                    void remove("archive", ctxMenu.item.id);
                  },
                },
              ]
            : []
        }
      />
      <div className="flex flex-wrap items-end justify-between gap-x-3 gap-y-2">
        <div className="min-w-[8.5rem] flex-1">
          <p className="truncate text-[calc(13.5px*var(--fs))] text-ink-400">
            {archiveKinds.filter((kind) => (counts[kind] ?? 0) > 0)
              .map((kind) => `${kind} ${counts[kind]}`)
              .join(" · ") || "아직 남긴 메모가 없어요"}
          </p>
          <h1 className="mt-1.5 text-[calc(20px*var(--fs))] font-semibold leading-none tracking-[-0.02em] text-ink-900 md:text-[calc(21px*var(--fs))]">아카이브</h1>
        </div>

        <div className="flex flex-none items-center gap-1.5">
          {/* A120: 별점·휴지통·선택은 데스크톱은 그대로, 모바일은 ⋯ 시트 안으로 */}
          <div className="hidden items-center gap-1.5 sm:flex">
            <button
              type="button"
              data-archive-rating-toggle
              aria-pressed={settings.archiveShowRating}
              onClick={() => setSetting("archiveShowRating", !settings.archiveShowRating)}
              aria-label={settings.archiveShowRating ? "별점 숨기기" : "별점 보기"}
              title={settings.archiveShowRating ? "별점 숨기기" : "별점 보기"}
              className={cn(
                "flex h-9 w-9 items-center justify-center rounded-full transition",
                settings.archiveShowRating ? "bg-amber-100 text-amber-700" : "bg-paper-200 text-ink-500 hover:bg-paper-300/70",
              )}
            >
              <StarIcon size={15} filled={settings.archiveShowRating} />
            </button>
            <button
              type="button"
              data-archive-trash-open="true"
              onClick={() => openTrash("archive")}
              aria-label="휴지통 열기"
              title="휴지통 열기 — 삭제한 아카이브 메모 복원·완전 삭제"
              className="flex h-9 w-9 items-center justify-center rounded-full bg-paper-200 text-ink-500 transition hover:bg-paper-300/70"
            >
              <TrashIcon size={15} />
            </button>
            <button
              type="button"
              data-archive-select-toggle
              aria-pressed={selectMode}
              onClick={() => {
                if (selectMode) clearSelection();
                else setSelectMode(true);
              }}
              className={cn(
                "flex h-9 items-center gap-1 rounded-full px-3 text-[calc(14px*var(--fs))] font-medium transition",
                selectMode ? "bg-ink-900 text-white" : "bg-paper-200 text-ink-600 hover:bg-paper-300/70",
              )}
            >
              {selectMode ? <XIcon size={13} /> : <CheckIcon size={13} />}
              {selectMode ? "취소" : "선택"}
            </button>
          </div>
          <button
            type="button"
            data-archive-more="true"
            aria-label="아카이브 도구 더보기"
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen(true)}
            className="flex h-9 w-8 items-center justify-center rounded-full bg-paper-200 text-[calc(16px*var(--fs))] font-semibold leading-none text-ink-600 transition hover:bg-paper-300/70 sm:hidden"
          >
            ⋯
          </button>
          <div className="flex items-center gap-0.5 rounded-full bg-paper-200 p-0.5" data-archive-view-toggle="true" role="group" aria-label="보기 방식">
            {(
              [
                { value: "card", label: "카드" },
                { value: "list", label: "목록" },
              ] as { value: ArchiveViewKey; label: string }[]
            ).map((option) => (
              <button
                key={option.value}
                type="button"
                data-archive-view={option.value}
                aria-pressed={view === option.value}
                onClick={() => setSetting("archiveView", option.value)}
                className={cn(
                  "rounded-full px-2 py-0.5 text-[calc(13.5px*var(--fs))] font-medium transition",
                  view === option.value ? "bg-white text-ink-900 shadow-[0_1px_2px_rgba(17,24,39,0.12)]" : "text-ink-500 hover:text-ink-800",
                )}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── 검색 + 정렬 ── */}
      <div className="mt-3 flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <SearchIcon size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-300" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="제목·내용·태그 검색"
            aria-label="아카이브 검색"
            className="w-full rounded-full bg-paper-200 py-2 pl-8 pr-8 text-[calc(15px*var(--fs))] text-ink-900 placeholder:text-ink-400 focus:bg-paper-200 focus:outline-none"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label="검색어 지우기"
              className="absolute right-2.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full text-ink-400 hover:bg-paper-300/70 hover:text-ink-700"
            >
              <XIcon size={11} />
            </button>
          ) : null}
        </div>
        <select
          value={sort}
          onChange={(event) => setSort(event.target.value as SortKey)}
          aria-label="정렬"
          className="flex-none rounded-full bg-paper-200 px-2.5 py-2 text-[calc(14px*var(--fs))] text-ink-500 focus:outline-none"
        >
          <option value="recent">최신순</option>
          <option value="rating">별점순</option>
          <option value="title">제목순</option>
        </select>
      </div>

      {/* ── 분류 칩 한 줄 ── */}
      <div className="-mx-1 mt-2 flex items-center gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {(["전체", ...archiveKinds] as const).map((kind) => {
          const active = category === kind;
          const drop = dropTarget === kind;
          const style = kind === "전체" ? null : look.styleOf(kind);
          return (
            <button
              key={kind}
              type="button"
              data-archive-kind={kind}
              data-drop-zone={kind === "전체" ? undefined : "archive-kind"}
              data-drop-kind={kind === "전체" ? undefined : kind}
              aria-pressed={active}
              onClick={() => {
                setCategory(kind);
                setTag(null);
              }}
              className={cn(
                "inline-flex flex-none items-center gap-1 rounded-full px-2.5 py-1 text-[calc(13.5px*var(--fs))] font-medium transition",
                active ? "bg-ink-900 text-white" : style ? cn(style.pill, "hover:brightness-[0.97]") : "bg-paper-200 text-ink-500 hover:bg-paper-300/70 hover:text-ink-800",
                drop && "ring-2 ring-ink-300 ring-offset-1",
              )}
            >
              {kind !== "전체" && !active ? <span className={cn("h-[5px] w-[5px] rounded-full", style!.dot)} aria-hidden /> : null}
              {kind}
              {counts[kind] ? (
                <span className={cn("text-[calc(12px*var(--fs))]", active ? "text-white/70" : "text-ink-400")}>{counts[kind]}</span>
              ) : null}
            </button>
          );
        })}
        <button
          type="button"
          data-archive-kind-add
          onClick={() => {
            setKindName("");
            setKindModal(true);
          }}
          className="inline-flex flex-none items-center gap-1 rounded-full border border-dashed border-paper-400 px-2.5 py-1 text-[calc(13.5px*var(--fs))] text-ink-400 transition hover:border-ink-300 hover:text-ink-700"
        >
          <PlusIcon size={11} /> 분류 편집
        </button>
        <button
          type="button"
          data-archive-kind-order
          onClick={openOrderModal}
          aria-label="아카이브 분류 순서 편집"
          className="inline-flex flex-none items-center gap-1 rounded-full border border-dashed border-paper-400 px-2.5 py-1 text-[calc(13.5px*var(--fs))] text-ink-400 transition hover:border-ink-300 hover:text-ink-700"
        >
          <PlusIcon size={11} /> 순서 편집
        </button>
      </div>

      {/* ── 보조 도구: 고정 · 태그 · 새 메모 · 알약 색 (A120: 모바일은 ⋯ 시트 안) ── */}
      <div className="mt-2 hidden flex-wrap items-center gap-1.5 text-[calc(13.5px*var(--fs))] sm:flex">
        <button
          type="button"
          data-archive-pinned-filter
          onClick={() => setPinnedOnly((current) => !current)}
          aria-pressed={pinnedOnly}
          className={cn(
            "inline-flex items-center gap-1 rounded-full px-2 py-0.5 transition",
            pinnedOnly ? "bg-amber-100 text-amber-700" : "text-ink-400 hover:bg-paper-200 hover:text-ink-700",
          )}
        >
          <PinIcon size={11} filled={pinnedOnly} /> 고정
        </button>
        {tags.map(([itemTag]) => (
          <button
            key={itemTag}
            type="button"
            onClick={() => setTag(tag === itemTag ? null : itemTag)}
            className={cn(
              "rounded-full px-2 py-0.5 transition",
              tag === itemTag ? "bg-ink-900 text-white" : "bg-paper-200/70 text-ink-500 hover:bg-paper-300/60",
            )}
          >
            #{itemTag}
          </button>
        ))}
        <button
          type="button"
          onClick={openNew}
          className="rounded-full border border-dashed border-paper-400 px-2.5 py-0.5 text-ink-400 transition hover:border-ink-300 hover:text-ink-700"
        >
          새 메모 작성
        </button>

        {/* A106: `●●●●● 분류 색 N개` 장식 문구 제거 — 오른쪽 위에는 색 설정을 여는 작은 팔레트 버튼만 둡니다. */}
        <div className="relative ml-auto flex items-center gap-2" ref={colorRef}>
          <button
            type="button"
            data-archive-color-open
            onClick={() => setColorOpen((current) => !current)}
            aria-expanded={colorOpen}
            aria-label="분류별 알약 색"
            title="분류별 알약 색 바꾸기"
            className={cn(
              "inline-flex h-6 w-6 items-center justify-center rounded-full transition",
              colorOpen ? "bg-ink-900 text-white" : "text-ink-400 hover:bg-paper-200 hover:text-ink-700",
            )}
          >
            <PaletteIcon size={13} />
          </button>
          {colorOpen ? (
            <div
              data-archive-color-menu
              role="dialog"
              aria-label="분류별 알약 색"
              className="absolute right-0 top-7 z-40 w-[16rem] rounded-xl border border-paper-300 bg-white p-2 shadow-lift"
            >
              <p className="px-1 pb-1 text-[calc(12.5px*var(--fs))] text-ink-400">분류마다 알약 색 고르기</p>
              {archiveKinds.map((kind) => (
                <div key={kind} className="flex items-center gap-1 py-0.5">
                  <span className="w-[3.4rem] flex-none text-[calc(13px*var(--fs))] text-ink-600">{kind}</span>
                  <div className="flex flex-1 items-center gap-[3px]">
                    {KIND_COLOR_KEYS.map((key) => (
                      <button
                        key={key}
                        type="button"
                        data-archive-kind-color={`${kind}:${key}`}
                        aria-label={`${kind} 알약 색 ${KIND_COLOR_STYLES[key].label}`}
                        aria-pressed={look.kindColor(kind) === key}
                        title={KIND_COLOR_STYLES[key].label}
                        onClick={() => look.setKindColor(kind, key)}
                        className={cn(
                          "h-3 w-3 rounded-full border transition",
                          KIND_COLOR_STYLES[key].swatch,
                          look.kindColor(kind) === key ? "border-ink-900 ring-1 ring-ink-900/30" : "border-transparent hover:border-ink-300",
                        )}
                      />
                    ))}
                  </div>
                </div>
              ))}
              <button
                type="button"
                onClick={() => {
                  look.resetKindColors();
                  setColorOpen(false);
                }}
                className="mt-1 w-full rounded-lg px-1 py-1 text-left text-[calc(12.5px*var(--fs))] text-ink-400 hover:bg-paper-100"
              >
                기본 색으로 되돌리기
              </button>
            </div>
          ) : null}
        </div>
      </div>

      {/* A120: 모바일 ⋯ 시트 — 별점 · 선택 · 고정 · 태그 · 새 메모 · 분류 색 · 휴지통 */}
      {moreOpen ? (
        <Modal open onClose={() => setMoreOpen(false)} title="아카이브 도구" size="sm">
          <div className="space-y-3" data-archive-more-sheet="true">
            <Switch checked={settings.archiveShowRating} onChange={(next) => setSetting("archiveShowRating", next)} label="카드에 별점 보기">
              별점 보기
            </Switch>
            <Switch
              checked={selectMode}
              onChange={(next) => {
                if (next) setSelectMode(true);
                else clearSelection();
                setMoreOpen(false);
              }}
              label="여러 개 선택"
            >
              여러 개 선택
            </Switch>
            <Switch checked={pinnedOnly} onChange={(next) => setPinnedOnly(next)} label="고정한 메모만 보기">
              고정한 메모만
            </Switch>
            {tags.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="flex-none text-[calc(13.5px*var(--fs))] text-ink-400">태그</span>
                {tags.map(([itemTag]) => (
                  <button
                    key={itemTag}
                    type="button"
                    onClick={() => setTag(tag === itemTag ? null : itemTag)}
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[calc(13.5px*var(--fs))] transition",
                      tag === itemTag ? "bg-ink-900 text-white" : "bg-paper-200/70 text-ink-500 hover:bg-paper-300/60",
                    )}
                  >
                    #{itemTag}
                  </button>
                ))}
              </div>
            ) : null}
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  openNew();
                }}
                className="btn-outline btn-sm"
              >
                <PlusIcon size={12} /> 새 메모 작성
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoreOpen(false);
                  openTrash("archive");
                }}
                className="btn-outline btn-sm"
              >
                <TrashIcon size={13} /> 휴지통
              </button>
            </div>
            <div className="rounded-xl border border-paper-200 p-2">
              <p className="text-[calc(13px*var(--fs))] font-medium text-ink-600">분류별 알약 색</p>
              <div className="mt-1 space-y-1">
                {archiveKinds.map((kind) => (
                  <div key={kind} className="flex items-center gap-1">
                    <span className="w-[3.4rem] flex-none text-[calc(13px*var(--fs))] text-ink-600">{kind}</span>
                    <div className="flex flex-1 items-center gap-[3px]">
                      {KIND_COLOR_KEYS.map((key) => (
                        <button
                          key={key}
                          type="button"
                          aria-label={`${kind} 알약 색 ${KIND_COLOR_STYLES[key].label}`}
                          aria-pressed={look.kindColor(kind) === key}
                          onClick={() => look.setKindColor(kind, key)}
                          className={cn(
                            "h-4 w-4 rounded-full border transition",
                            KIND_COLOR_STYLES[key].swatch,
                            look.kindColor(kind) === key ? "border-ink-900 ring-1 ring-ink-900/30" : "border-transparent",
                          )}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </Modal>
      ) : null}

      {items.length === 0 ? (
        <div className="mt-3">
          {base.length > 0 ? (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-paper-300 bg-paper-50/60 px-3 py-2 text-[calc(15px*var(--fs))] text-ink-500">
              <span>고른 필터에 맞는 항목이 없습니다. {base.length}개가 다른 분류·태그에 있습니다.</span>
              <button
                type="button"
                onClick={() => {
                  setCategory("전체");
                  setTag(null);
                  setQuery("");
                  setPinnedOnly(false);
                }}
                className="btn-outline btn-xs"
              >
                필터 지우기
              </button>
            </div>
          ) : (
            <EmptyState
              icon={<ArchiveIcon size={22} />}
              title="첫 기록을 남겨 볼까요?"
              description="책, 영화, 레퍼런스, 읽을거리 — 떠오른 대로 짧게 적어 두면 나중에 찾기 쉬워요."
              action={
                <button type="button" onClick={openNew} className="btn-outline btn-xs">
                  <PlusIcon size={12} /> 첫 메모 작성
                </button>
              }
            />
          )}
        </div>
      ) : (
        <div ref={gridRef} data-archive-grid data-archive-current-view={view} className={cn("select-none", selectMode && "pb-44")}>
          {view === "list" ? (
            <div className="mt-3 flex flex-col gap-1.5">
              {items.map((item) => {
                const isSelected = selected.includes(item.id);
                const style = look.styleOf(item.kind);
                return (
                  <article
                    key={item.id}
                    data-archive-card={item.id}
                    data-archive-row={item.id}
                    data-archive-selected={isSelected ? "true" : undefined}
                    onPointerDown={(event) => {
                      const target = event.target as HTMLElement | null;
                      if (selectMode) {
                        if (target?.closest("button, a, input, textarea, select")) return;
                        event.preventDefault();
                        toggleSelected(item.id);
                        return;
                      }
                      if (target?.closest("[data-archive-row-check], [data-archive-row-pin], [data-archive-card-menu], .trash-btn, a")) return;
                      startCardDrag(event, item);
                    }}
                    /* A121: 목록 보기의 아카이브 항목도 카드 보기와 같은 4면 2px 분류 색 테두리 */
                    style={isSelected ? undefined : { borderColor: style.border }}
                    className={cn(
                      "group relative flex items-center gap-2 rounded-xl border-2 px-2.5 py-2 transition",
                      isSelected
                        ? "border-ink-900 bg-paper-200/70 ring-1 ring-ink-900"
                        : item.favorite
                          ? "bg-paper-100/60"
                          : "bg-white",
                    )}
                  >
                    <button
                      type="button"
                      data-archive-row-check={item.id}
                      aria-label={isSelected ? `${item.title || "메모"} 선택 해제` : `${item.title || "메모"} 선택`}
                      aria-pressed={isSelected}
                      onClick={() => toggleSelected(item.id)}
                      className={cn(
                        "flex h-[17px] w-[17px] flex-none items-center justify-center rounded-[4px] border text-[calc(10px*var(--fs))] transition",
                        isSelected ? "border-ink-900 bg-ink-900 text-white" : "border-paper-400 bg-white text-transparent hover:border-ink-400",
                      )}
                    >
                      ✓
                    </button>
                    <span className={cn("inline-flex flex-none items-center gap-1 rounded-full px-1.5 py-[1px] text-[calc(12.5px*var(--fs))] font-medium", style.pill)}>
                      <span className={cn("h-[5px] w-[5px] rounded-full", style.dot)} aria-hidden />
                      {item.kind}
                    </span>
                    <button
                      type="button"
                      data-archive-row-title={item.id}
                      onClick={() => (selectMode ? toggleSelected(item.id) : setEditorId(item.id))}
                      className="min-w-0 flex-1 text-left"
                    >
                      <span className="block truncate text-[calc(15px*var(--fs))] font-medium text-ink-900">
                        {item.title || truncate(plainBodyText(item.body), 80) || "제목 없음"}
                      </span>
                      {!item.title && item.body ? (
                        <span className="block truncate text-[calc(13px*var(--fs))] text-ink-400">{truncate(item.body.replace(/\n/g, " "), 90)}</span>
                      ) : null}
                    </button>
                    {item.tags.some((itemTag) => !isArchiveStatusMetaTag(itemTag)) ? (
                      <span className="hidden flex-none items-center gap-1 sm:flex">
                        {item.tags
                          .filter((itemTag) => !isArchiveStatusMetaTag(itemTag))
                          .slice(0, 2)
                          .map((itemTag) => (
                          <button
                            key={itemTag}
                            type="button"
                            onClick={() => setTag(itemTag)}
                            className="rounded-full bg-paper-200/70 px-1.5 py-0.5 text-[calc(12.5px*var(--fs))] text-ink-500 hover:bg-paper-300/60"
                          >
                            #{itemTag}
                          </button>
                        ))}
                      </span>
                    ) : null}
                    {settings.archiveShowRating ? (
                      <span className="hidden flex-none sm:block">
                        <StarRating value={item.rating} size={11} onChange={(value) => void update("archive", item.id, { rating: value })} />
                      </span>
                    ) : null}
                    <span className="hidden w-[4.6rem] flex-none text-right text-[calc(13px*var(--fs))] tabular-nums text-ink-400 md:block">
                      {item.date ? formatPeriod(item.date, null, null, null, { weekday: false }) : ""}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        void update("archive", item.id, { favorite: !item.favorite }, { silent: true }).then((ok) => {
                          if (ok) notify(item.favorite ? "상단 고정을 해제했습니다" : "맨 위에 고정했습니다", "success");
                        });
                      }}
                      aria-pressed={item.favorite}
                      data-archive-row-pin={item.id}
                      aria-label={item.favorite ? "상단 고정 해제" : "상단 고정"}
                      title={item.favorite ? "상단 고정 해제" : "상단 고정"}
                      className={cn(
                        "flex h-6 w-6 flex-none items-center justify-center rounded-full transition",
                        item.favorite ? "bg-ink-900 text-white" : "text-ink-300 hover:bg-paper-200 hover:text-ink-700",
                      )}
                    >
                      <PinIcon size={12} filled={item.favorite} />
                    </button>
                    <button
                      type="button"
                      onClick={() => void update("archive", item.id, { trash: true })}
                      className="trash-btn flex h-6 w-6 flex-none items-center justify-center rounded-full text-ink-300 transition hover:bg-paper-200 hover:text-red-500"
                      aria-label="휴지통으로"
                    >
                      <TrashIcon size={12} />
                    </button>
                  </article>
                );
              })}
            </div>
          ) : (
            <>
              {pinnedItems.length > 0 ? (
                <section data-archive-pinned-section className="mt-3">
                  <p className="mb-1.5 flex items-center gap-1 text-[calc(12.5px*var(--fs))] font-medium text-ink-500">
                    <PinIcon size={10} filled /> 고정됨 {pinnedItems.length}
                  </p>
                  <MasonryGrid
                    items={pinnedItems}
                    itemKey={(item) => item.id}
                    renderItem={renderCard}
                    gap={10}
                    containerProps={marqueeHandlers}
                  />
                </section>
              ) : null}
              <section className={pinnedItems.length > 0 ? "mt-4" : "mt-3"} data-archive-main-section>
                <MasonryGrid
                  items={restItems}
                  itemKey={(item) => item.id}
                  renderItem={renderCard}
                  gap={10}
                  containerProps={marqueeHandlers}
                />
              </section>
            </>
          )}
        </div>
      )}

      {/* A46: 상자 선택 — 마우스로 여백에서 그린 사각형 */}
      {marquee ? (
        <div
          aria-hidden
          data-archive-marquee
          className="pointer-events-none fixed z-30 rounded-md border border-ink-700/60 bg-ink-900/[0.06]"
          style={{ left: marquee.x, top: marquee.y, width: marquee.w, height: marquee.h }}
        />
      ) : null}

      {/* A46: 선택한 항목이 있을 때만 뜨는 일괄 작업 줄 */}
      {selected.length > 0 ? (
        /* A128(B4): 모바일 토스트 2개(최대 높이 약 90px) 위로 올리고 z-index도 토스트(50)보다 높여 절대 가려지지 않게 합니다. */
        <div className="pointer-events-none fixed inset-x-0 bottom-[calc(10.2rem+env(safe-area-inset-bottom))] z-[55] px-4 md:px-8 lg:px-10">
          <div className="pointer-events-auto mx-auto flex w-full max-w-[46rem] items-center gap-2 rounded-2xl border border-ink-900/15 bg-white/95 px-3 py-2 shadow-lift backdrop-blur">
            <span className="flex-none text-[calc(14px*var(--fs))] font-medium text-ink-800">{selected.length}개 선택</span>
            <button
              type="button"
              data-archive-bulk-move
              onClick={() => setMoveOpen((current) => !current)}
              className="ml-auto rounded-full bg-paper-200 px-2.5 py-1 text-[calc(13.5px*var(--fs))] text-ink-700 transition hover:bg-paper-300"
            >
              이동
            </button>
            <button
              type="button"
              data-archive-bulk-trash
              onClick={() => void bulkTrash()}
              className="trash-btn flex items-center gap-1 rounded-full bg-rose-50 px-2.5 py-1 text-[calc(13.5px*var(--fs))] text-rose-600 hover:bg-rose-100"
            >
              <TrashIcon size={11} /> 삭제
            </button>
            <button
              type="button"
              onClick={clearSelection}
              className="rounded-full px-2 py-1 text-[calc(13.5px*var(--fs))] text-ink-400 transition hover:text-ink-800"
            >
              해제
            </button>
          </div>
        </div>
      ) : null}

      {/* A46: 일괄 이동 — 분류 고르기 */}
      {moveOpen && selected.length > 0 ? (
        <div
          data-archive-move-menu
          role="dialog"
          aria-label="옮길 분류 고르기"
          className="fixed inset-x-3 bottom-[calc(4.6rem+env(safe-area-inset-bottom))] z-[56] max-h-[60vh] overflow-y-auto rounded-2xl border border-paper-300 bg-white p-2 shadow-lift"
        >
          <p className="px-2 py-1 text-[calc(13px*var(--fs))] text-ink-400">분류로 옮기기</p>
          <div className="flex flex-wrap gap-1.5 px-1 pb-2">
            {archiveKinds.map((kind) => (
              <button
                key={kind}
                type="button"
                data-archive-move-kind={kind}
                onClick={() => void moveItems(selectedItems, { kind })}
                className="rounded-full bg-paper-200 px-2.5 py-1 text-[calc(14px*var(--fs))] text-ink-700 transition hover:bg-paper-300"
              >
                {kind}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setMoveOpen(false)}
            className="mt-1 w-full rounded-lg px-2 py-1.5 text-center text-[calc(13.5px*var(--fs))] text-ink-400 hover:bg-paper-100"
          >
            닫기
          </button>
        </div>
      ) : null}

      {/* A104/A117(B10): 분류 편집 — 순서 이동은 칩 안이 아니라 이 모달에서 합니다. */}
      {kindModal ? (
        <Modal
          open
          onClose={() => setKindModal(false)}
          title="아카이브 분류 편집"
          subtitle="순서를 바꾸거나 새 분류를 더할 수 있습니다"
          size="sm"
        >
          <div data-archive-kind-edit-list>
            <p className="label">분류 순서</p>
            <ul className="space-y-1">
              {archiveKinds.map((kind, i) => (
                <li
                  key={kind}
                  className="flex items-center gap-1.5 rounded-lg border border-paper-300 bg-white px-2.5 py-1.5"
                >
                  <span className="min-w-0 flex-1 truncate text-[calc(14px*var(--fs))] font-medium text-ink-800">{kind}</span>
                  <button
                    type="button"
                    data-archive-kind-move-left={kind}
                    aria-label={`${kind} 왼쪽으로 이동`}
                    disabled={i === 0}
                    onClick={() => shiftArchiveKind(kind, -1)}
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-paper-300 bg-paper-50 text-ink-600 transition hover:bg-paper-200 disabled:opacity-30"
                  >
                    ‹
                  </button>
                  <button
                    type="button"
                    data-archive-kind-move-right={kind}
                    aria-label={`${kind} 오른쪽으로 이동`}
                    disabled={i === archiveKinds.length - 1}
                    onClick={() => shiftArchiveKind(kind, 1)}
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-paper-300 bg-paper-50 text-ink-600 transition hover:bg-paper-200 disabled:opacity-30"
                  >
                    ›
                  </button>
                </li>
              ))}
            </ul>
          </div>
          <div className="mt-4">
            <label className="block">
              <span className="label">새 분류 이름</span>
              <input
                autoFocus
                data-archive-kind-name
                value={kindName}
                onChange={(event) => setKindName(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter") return;
                  const clean = cleanArchiveKind(kindName);
                  if (!clean) return;
                  addKind(clean);
                  setCategory(clean);
                  setKindModal(false);
                }}
                placeholder="예: 레시피 · 여행 · 리뷰"
                maxLength={14}
                className="input"
              />
            </label>
          </div>
          {settings.customArchiveKinds.length > 0 ? (
            <div className="mt-3">
              <p className="label">내가 더한 분류</p>
              <div className="flex flex-wrap gap-1.5">
                {settings.customArchiveKinds.map((kind) => (
                  <span key={kind} className="inline-flex items-center gap-1 rounded-full bg-paper-200 px-2.5 py-1 text-[calc(13.5px*var(--fs))] text-ink-600">
                    {kind}
                    <button
                      type="button"
                      onClick={() => removeKind(kind)}
                      aria-label={`${kind} 분류 목록에서 빼기`}
                      className="text-ink-300 hover:text-rose-500"
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
              <p className="mt-1 text-[calc(12.5px*var(--fs))] text-ink-400">기록에 쓰인 분류는 목록에서 빼도 그대로 남아 있습니다.</p>
            </div>
          ) : null}
          <div className="mt-4 flex justify-end gap-2">
            <button type="button" onClick={() => setKindModal(false)} className="btn-outline btn-sm">
              닫기
            </button>
            <button
              type="button"
              data-archive-kind-save
              disabled={!cleanArchiveKind(kindName)}
              onClick={() => {
                const clean = cleanArchiveKind(kindName);
                if (!clean) return;
                addKind(clean);
                setCategory(clean);
                setKindModal(false);
              }}
              className="btn-primary btn-sm"
            >
              분류 추가
            </button>
          </div>
        </Modal>
      ) : null}

      {/* A125: 분류 순서 편집 — `+ 순서 편집` 버튼 옆에 열리는 전용 모달(저장을 눌러야 반영) */}
      {orderModal ? (
        <Modal
          open
          onClose={() => setOrderModal(false)}
          title="분류 순서 편집"
          subtitle="↑ ↓ 버튼이나 드래그로 순서를 바꾸고 저장하세요"
          size="sm"
          stackHeader
        >
          <div data-archive-kind-order-modal="true">
            <p className="label">분류 순서 (전체 다음부터)</p>
            <ul data-archive-kind-order-list="true" className="space-y-1">
              {orderDraft.map((kind, i) => {
                const style = look.styleOf(kind);
                const dragging = orderDragKind === kind;
                const over = orderDragOver === kind && orderDragKind !== kind;
                return (
                  <li
                    key={kind}
                    data-archive-kind-order-row={kind}
                    onDragOver={(event) => {
                      if (!orderDragKind || orderDragKind === kind) return;
                      event.preventDefault();
                      event.dataTransfer.dropEffect = "move";
                      if (orderDragOver !== kind) setOrderDragOver(kind);
                    }}
                    onDragLeave={() => {
                      if (orderDragOver === kind) setOrderDragOver(null);
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      dropOrderKind(orderDragKind, kind);
                    }}
                    className={cn(
                      "flex items-center gap-1.5 rounded-lg border bg-white px-2 py-1.5 transition",
                      over ? "border-ink-900 ring-1 ring-ink-900/20" : "border-paper-300",
                      dragging && "opacity-50",
                    )}
                  >
                    <span
                      data-archive-kind-order-handle={kind}
                      draggable
                      aria-hidden="true"
                      title="끌어서 순서 바꾸기 (PC)"
                      onDragStart={(event) => {
                        setOrderDragKind(kind);
                        event.dataTransfer.effectAllowed = "move";
                        try {
                          event.dataTransfer.setData("text/plain", kind);
                        } catch {
                          /* ignore */
                        }
                      }}
                      onDragEnd={() => {
                        setOrderDragKind(null);
                        setOrderDragOver(null);
                      }}
                      className="flex h-7 w-5 flex-none cursor-grab select-none items-center justify-center rounded-md text-[calc(13px*var(--fs))] leading-none text-ink-300 transition hover:text-ink-500 active:cursor-grabbing"
                    >
                      ⋮⋮
                    </span>
                    <span className={cn("h-[7px] w-[7px] flex-none rounded-full", style.dot)} aria-hidden />
                    <span className="min-w-0 flex-1 truncate text-[calc(14px*var(--fs))] font-medium text-ink-800">{kind}</span>
                    {counts[kind] ? (
                      <span className="flex-none text-[calc(12.5px*var(--fs))] tabular-nums text-ink-400">{counts[kind]}</span>
                    ) : null}
                    <button
                      type="button"
                      data-archive-kind-order-up={kind}
                      aria-label={`${kind} 위로 이동`}
                      disabled={i === 0}
                      onClick={() => moveOrderDraft(kind, -1)}
                      className="flex h-7 w-7 flex-none items-center justify-center rounded-lg border border-paper-300 bg-paper-50 text-[calc(14px*var(--fs))] leading-none text-ink-600 transition hover:bg-paper-200 disabled:opacity-30"
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      data-archive-kind-order-down={kind}
                      aria-label={`${kind} 아래로 이동`}
                      disabled={i === orderDraft.length - 1}
                      onClick={() => moveOrderDraft(kind, 1)}
                      className="flex h-7 w-7 flex-none items-center justify-center rounded-lg border border-paper-300 bg-paper-50 text-[calc(14px*var(--fs))] leading-none text-ink-600 transition hover:bg-paper-200 disabled:opacity-30"
                    >
                      ↓
                    </button>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-[calc(12.5px*var(--fs))] leading-relaxed text-ink-400">
              전체 칩은 늘 맨 앞에 있고, 새 분류는 목록 맨 뒤에 붙습니다. 저장하면 기기끼리 같은 순서로 맞춰 집니다.
            </p>
          </div>
          <div className="mt-4 flex items-center justify-between gap-2">
            <button
              type="button"
              data-archive-kind-order-reset
              onClick={() => {
                resetKindOrder();
                setOrderDraft([...defaultKindOrder]);
              }}
              className="rounded-lg px-2 py-1 text-[calc(13px*var(--fs))] text-ink-400 transition hover:bg-paper-100 hover:text-ink-700"
            >
              기본 순서로
            </button>
            <div className="flex gap-2">
              <button type="button" data-archive-kind-order-cancel onClick={() => setOrderModal(false)} className="btn-outline btn-sm">
                취소
              </button>
              <button
                type="button"
                data-archive-kind-order-save
                onClick={() => {
                  reorderKinds(orderDraft);
                  setOrderModal(false);
                }}
                className="btn-primary btn-sm"
              >
                저장
              </button>
            </div>
          </div>
        </Modal>
      ) : null}

      {/* A51: 하단 접이식 한 줄 입력 — 누르면 펼쳐지고 바깥을 누르면 저장됩니다. */}
      <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4.9rem+env(safe-area-inset-bottom))] z-20 px-4 md:px-8 lg:px-10">
        <QuickMemoBar
          kind={category}
          onKindChange={setCategory}
          photos={memoPhotos}
          onPhotosChange={setMemoPhotos}
          expanded={memoOpen}
          onExpandedChange={setMemoOpen}
          onPickPhoto={(files) => void photo.addFiles(files)}
          busy={photo.busy}
        />
      </div>

      {/* 사진을 끌어다 놓는 동안의 안내 */}
      {dropActive ? (
        <div className="pointer-events-none fixed inset-0 z-30 flex items-center justify-center bg-ink-900/10">
          <p className="rounded-2xl border border-dashed border-ink-700/50 bg-white/95 px-5 py-3 text-[calc(15px*var(--fs))] font-medium text-ink-800 shadow-lift">
            여기에 놓으면 새 메모에 사진이 붙습니다
          </p>
        </div>
      ) : null}

      <ArchiveDetail
        open={editorId !== null}
        archiveId={editorId}
        onBack={() => setEditorId(null)}
        onCloseDetail={() => {
          setEditorId(null);
          setDraft(null);
        }}
      />

      <ArchiveEditor
        open={draft !== null}
        draft={draft ?? undefined}
        onClose={() => {
          setEditorId(null);
          setDraft(null);
        }}
      />
    </div>
  );
}
