"use client";

import { useEffect, useMemo, useState } from "react";
import { useData } from "@/state/store";
import { useSettings } from "@/state/settings";
import { useReminders } from "@/state/reminders";
import { useCategoryOptions } from "@/state/categories";
import { useProjectColors } from "@/state/project-colors";
import { useEventColors } from "@/state/event-colors";
import { todayISO } from "@/lib/date";
import { defaultWeeklyWeekdays, eventDoneFlags, eventStatusOf, memoForTab, taskStatusForEvent, prefillQuickCreate, continueQuickCreate, type QuickCreateDraft } from "@/lib/quick-create";
import { withDdayFlag } from "@/lib/dday";
import { docFromMarkdown, isEmptyDoc } from "@/lib/doc";
import { plainOfSpans, spansFromMarkdown } from "@/lib/richtext";
import { formatReminderPresetLabel, resolvePresetRemindAt } from "@/lib/reminders";
import { expandRecurrenceRule, plusOneHour, type RecurrenceFreq } from "@/lib/recurrence";
import { cn, uid } from "@/lib/utils";
import { Modal } from "@/components/common/primitives";
import { EVENT_COLORS, type EventColorKey } from "@/components/common/event-colors";
import { CheckIcon, PlayTriIcon, StarIcon } from "@/components/icons";
import { HiddenToggle } from "@/components/common/HiddenToggle";
import { filterSelectableProjects } from "@/lib/project-select";
import { addDaysYmd, parseQuickNaturalInput, type QuickNaturalHint, type QuickNaturalRepeat, type QuickNaturalReminder } from "@/lib/quick-natural";
import type { TaskCategory, TaskStatus } from "@/lib/types";

import { ENTRY_THEME, wrapMemoSelection as wrapSelection } from "@/components/editors/entry-theme";

type TabKind = "event" | "task" | "routine";

const WEEKDAY_LABELS = ["월", "화", "수", "목", "금", "토", "일"];
const WEEKDAY_INDEX = [1, 2, 3, 4, 5, 6, 0];

/**
 * A114/A117/A118: 통합 생성 모달 (일정 = 노랑 #F7C600 · 할 일 = 딥그린 #00492C · 루틴 = 네이비 #1E3F7A)
 * - 분류 왼쪽 / 프로젝트 오른쪽 (일정은 프로젝트 기본 비움)
 * - 두 드롭다운 맨 아래 '+ 새로 만들기' 지원 (작성 중 내용 유지)
 * - 상단 상태: 일정은 예정/완료/취소 3종, 할 일은 긴급·중요·이번 주 꼭까지
 * - 일시 카드 완전 1줄 정렬 + 일정 '● 종일' 자동 토글
 * - 메모 서식 툴바는 포커스 시에만 노출
 * - '+ 알림' 실제 프리셋/직접 일시 선택 및 저장 시 등록
 * - '+ 내용(본문)'은 저장 시 노션 본문 블록으로, '+ 색상'은 실제 스와치로 저장
 * - A118: copy·빠른추가·프로젝트 서랍 등 모든 새로 만들기 경로가 draft(prefill)로 이 모달 하나에 모입니다.
 *   `저장 후 계속 추가` 체크 시 저장 뒤에도 창을 닫지 않고 분류·날짜·프로젝트를 유지합니다.
 */
export function QuickCreateModal({
  open,
  initialTab = "event",
  draft,
  seq,
  onClose,
}: {
  open: boolean;
  initialTab?: TabKind;
  /** A118: 새로 만들기 경로의 초기값(제목·날짜·시각·분류·프로젝트·메모·본문·우선순위·루틴 설정). */
  draft?: QuickCreateDraft | null;
  /** A118: 같은 draft 로 다시 열어도 초기화되도록 열 때마다 증가하는 번호. */
  seq?: number;
  onClose: () => void;
}) {
  const { data, create, saveBody } = useData();
  const { settings, addCategory } = useSettings();
  const { addReminder } = useReminders();
  const categories = useCategoryOptions();
  const { pastelOf } = useProjectColors();
  const { setColor: setEventColor, setTaskColor } = useEventColors();
  const today = todayISO();

  const [tab, setTab] = useState<TabKind>(initialTab);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState<TaskCategory>("개인");
  /** A117(B12): 메모·본문은 탭마다 따로 — 루틴 탭으로 다른 탭의 메모가 새지 않습니다. */
  const [memoByTab, setMemoByTab] = useState<Record<TabKind, string>>({ event: "", task: "", routine: "" });
  const [memoFocused, setMemoFocused] = useState(false);
  const [bodyByTab, setBodyByTab] = useState<Record<TabKind, string>>({ event: "", task: "", routine: "" });
  const memo = memoForTab(tab, memoByTab);
  const setMemo = (value: string) => setMemoByTab((cur) => ({ ...cur, [tab]: value }));
  const bodyNote = bodyByTab[tab];
  const setBodyNote = (value: string) => setBodyByTab((cur) => ({ ...cur, [tab]: value }));
  const [colorKey, setColorKey] = useState<EventColorKey>("default");
  const [busy, setBusy] = useState(false);

  const [date, setDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [startTime, setStartTime] = useState("");
  const [endTime, setEndTime] = useState("");
  const [due, setDue] = useState("");
  /** A122: 마감 시간(HH:MM) */
  const [dueTime, setDueTime] = useState("");
  const [doneAt, setDoneAt] = useState("");
  const [ddayOn, setDdayOn] = useState(false);

  const [status, setStatus] = useState<TaskStatus>("미완료");
  const [cancelReason, setCancelReason] = useState("");
  const [urgent, setUrgent] = useState(false);
  const [important, setImportant] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [projectId, setProjectId] = useState("");
  /** A118: 저장 후 계속 추가 — 저장해도 창을 닫지 않고 내용만 비웁니다. */
  const [keepOpen, setKeepOpen] = useState(false);

  const [creatingCat, setCreatingCat] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [creatingProj, setCreatingProj] = useState(false);
  const [newProjName, setNewProjName] = useState("");

  const [repeatDays, setRepeatDays] = useState<string[]>(["월", "화", "수", "목", "금", "토", "일"]);
  const [targetCount, setTargetCount] = useState("1");
  const [routineHidden, setRoutineHidden] = useState(false);

  const [showRepeat, setShowRepeat] = useState(false);
  const [showAlarm, setShowAlarm] = useState(false);
  const [showBody, setShowBody] = useState(false);
  const [showColor, setShowColor] = useState(false);
  const [repeatFreq, setRepeatFreq] = useState<RecurrenceFreq>("none");
  const [repeatWeekdays, setRepeatWeekdays] = useState<number[]>([]);
  const [repeatEnd, setRepeatEnd] = useState("");

  // 선택된 알림 목록
  const [selectedPresetIds, setSelectedPresetIds] = useState<string[]>([]);
  const [customAlarmAt, setCustomAlarmAt] = useState("");

  /** A123: 제목 한 줄에서 읽은 자연어 힌트 — 미리보기 칩으로만 보여 주고, 탭해야 적용합니다. */
  const natural = useMemo(
    () => (tab !== "routine" && title.trim() ? parseQuickNaturalInput(title, today, { categories }) : null),
    [tab, title, today, categories],
  );
  const [appliedNaturalKeys, setAppliedNaturalKeys] = useState<string[]>([]);
  useEffect(() => {
    setAppliedNaturalKeys([]);
  }, [title]);
  const naturalHints = natural ? natural.hints.filter((hint) => !appliedNaturalKeys.includes(hint.key)) : [];

  /** 자연어 힌트 칩을 눌렀을 때만 해당 입력칸에 반영합니다(강제 덮어쓰기 없음). */
  const applyNaturalHint = (hint: QuickNaturalHint) => {
    if (hint.kind === "date") {
      const value = String(hint.value);
      setDate(value);
      if (tab === "event" && (!endDate || endDate === today || endDate < value)) setEndDate(value);
    } else if (hint.kind === "time") {
      if (Array.isArray(hint.value)) {
        setStartTime(String(hint.value[0] ?? ""));
        setEndTime(String(hint.value[1] ?? ""));
      } else {
        setStartTime(String(hint.value));
      }
    } else if (hint.kind === "due") {
      const pair = Array.isArray(hint.value) ? hint.value : [String(hint.value), ""];
      setTab("task");
      setDue(String(pair[0] ?? ""));
      setDueTime(String(pair[1] ?? ""));
    } else if (hint.kind === "repeat") {
      const repeat = hint.value as QuickNaturalRepeat;
      setShowRepeat(true);
      if (repeat.freq === "daily") {
        setRepeatFreq("daily");
        setRepeatWeekdays([]);
      } else if (repeat.freq === "monthly") {
        setRepeatFreq("monthly");
        setRepeatWeekdays([]);
      } else {
        setRepeatFreq("weekly");
        setRepeatWeekdays(repeat.weekdays && repeat.weekdays.length > 0 ? repeat.weekdays : defaultWeeklyWeekdays(date));
      }
    } else if (hint.kind === "priority") {
      const value = hint.value as unknown as { urgent: boolean; important: boolean };
      setUrgent(Boolean(value.urgent));
      setImportant(Boolean(value.important));
    } else if (hint.kind === "reminder") {
      const reminder = hint.value as QuickNaturalReminder;
      const baseDay = due || date || today;
      const baseClock = (due ? dueTime : startTime) || dueTime || startTime || "09:00";
      let remindDate = baseDay;
      let remindClock = baseClock;
      if (reminder.kind === "before") {
        const anchor = new Date(`${baseDay}T${baseClock}:00`);
        if (!Number.isNaN(anchor.getTime())) {
          const target = new Date(anchor.getTime() - reminder.minutesBefore * 60000);
          remindDate = `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, "0")}-${String(target.getDate()).padStart(2, "0")}`;
          remindClock = `${String(target.getHours()).padStart(2, "0")}:${String(target.getMinutes()).padStart(2, "0")}`;
        }
      } else {
        remindDate = addDaysYmd(baseDay, reminder.offsetDays);
        remindClock = reminder.time;
      }
      setCustomAlarmAt(`${remindDate}T${remindClock}`);
      setShowAlarm(true);
    } else if (hint.kind === "category") {
      setCategory(String(hint.value) as TaskCategory);
    } else if (hint.kind === "kind") {
      setTab(hint.value === "task" ? "task" : "event");
    }
    setAppliedNaturalKeys((current) => (current.includes(hint.key) ? current : [...current, hint.key]));
  };

  useEffect(() => {
    if (!open) return;
    const pre = prefillQuickCreate(draft, today);
    setTab(pre.tab);
    setTitle(pre.title);
    setMemoByTab({ event: "", task: "", routine: "", [pre.tab]: pre.tab === "routine" ? "" : pre.memo });
    setMemoFocused(false);
    setBodyByTab({ event: "", task: "", routine: "", [pre.tab]: pre.bodyNote });
    setColorKey("default");
    setDate(pre.date);
    setEndDate(pre.endDate || pre.date || today);
    setStartTime(pre.startTime);
    setEndTime(pre.endTime);
    setDue(pre.due);
    setDueTime(pre.dueTime);
    setDoneAt(pre.doneAt);
    setDdayOn(false);
    setStatus(pre.status);
    setCancelReason("");
    setUrgent(pre.urgent);
    setImportant(pre.important);
    setHidden(pre.hidden);
    setProjectId(pre.projectId);
    setCategory(pre.category as TaskCategory);
    setCreatingCat(false);
    setNewCatName("");
    setCreatingProj(false);
    setNewProjName("");
    setRepeatDays(pre.repeatDays);
    setTargetCount(pre.targetCount);
    setRoutineHidden(false);
    setShowRepeat(false);
    setShowAlarm(false);
    setShowBody(Boolean(pre.bodyNote));
    setShowColor(false);
    setRepeatFreq("none");
    setRepeatWeekdays([]);
    setRepeatEnd("");
    setSelectedPresetIds([]);
    setCustomAlarmAt("");
    setKeepOpen(false);
  }, [open, initialTab, today, draft, seq]);

  const projects = useMemo(
    () => filterSelectableProjects(data.projects, [projectId]),
    [data.projects, projectId],
  );
  const selectedProject = projects.find((p) => p.id === projectId) ?? null;

  const isAllDay = tab === "event" && !startTime;
  const canDday = tab === "event" ? Boolean(date || endDate) : Boolean(date || due);
  const mustOn = urgent && important;
  /** A117(B3): 일정 탭 상태는 예정 / 완료 / 취소 3종 — 내부 상태(미완료·진행 중·대기 중)를 예정으로 읽습니다. */
  const eventStatus = eventStatusOf(status);
  /** A117(B14): 매주 반복의 기본 요일 — 시작일의 요일 */
  const startWeekday = defaultWeeklyWeekdays(date || due || today)[0]!;

  const cycleTaskChk = () => {
    const next: TaskStatus =
      status === "미완료" || status === "대기 중" || status === "취소"
        ? "진행 중"
        : status === "진행 중"
          ? "완료"
          : "미완료";
    setStatus(next);
    setDoneAt(next === "완료" ? today : "");
  };

  const handleCreateCategory = () => {
    const clean = newCatName.trim();
    if (!clean) return;
    addCategory(clean);
    setCategory(clean as TaskCategory);
    setNewCatName("");
    setCreatingCat(false);
  };

  const handleCreateProject = async () => {
    const clean = newProjName.trim();
    if (!clean) return;
    const created = await create("projects", {
      title: clean,
      kind: "프로젝트",
      category,
      status: "미완료",
    });
    if (created) setProjectId(created.id);
    setNewProjName("");
    setCreatingProj(false);
  };

  /** A118: `저장 후 계속 추가` — 적은 내용만 비우고 종류·분류·날짜·프로젝트는 그대로 둡니다. */
  const resetForContinue = () => {
    const next = continueQuickCreate({
      tab,
      title,
      category,
      status,
      date,
      endDate,
      startTime,
      endTime,
      due,
      dueTime,
      doneAt,
      projectId,
      urgent,
      important,
      hidden,
      memo,
      bodyNote,
      repeatDays,
      targetCount,
    });
    setTitle(next.title);
    setMemoByTab((cur) => ({ ...cur, [tab]: "" }));
    setBodyByTab((cur) => ({ ...cur, [tab]: "" }));
    setStatus(next.status as TaskStatus);
    setDoneAt(next.doneAt);
    setUrgent(next.urgent);
    setImportant(next.important);
    setCancelReason("");
    setShowBody(false);
    setShowRepeat(false);
    setShowAlarm(false);
    setShowColor(false);
    setRepeatFreq("none");
    setSelectedPresetIds([]);
    setCustomAlarmAt("");
    setDdayOn(false);
  };

  const submit = async () => {
    const clean = title.trim();
    if (!clean || busy) return;
    setBusy(true);
    try {
      const bodyDoc = bodyNote.trim() ? docFromMarkdown(bodyNote.trim()) : null;
      const saveBodyIfAny = async (resource: "calendar" | "projects", id: string) => {
        if (bodyDoc && !isEmptyDoc(bodyDoc)) await saveBody(resource, id, bodyDoc);
      };

      if (tab === "routine") {
        await create("routines", {
          title: clean,
          kind: "루틴",
          category,
          repeatDays,
          targetCount: Math.max(1, Number(targetCount) || 1),
          hidden: routineHidden,
          history: false,
          memo: "",
        });
        if (keepOpen) setTitle("");
        else onClose();
        return;
      }

      const rawMemo = memo.trim();
      const memoSpans = rawMemo ? spansFromMarkdown(rawMemo) : [];
      const finalMemo = withDdayFlag(memoSpans.length > 0 ? plainOfSpans(memoSpans) : rawMemo, canDday && ddayOn);
      const baseStart = date || due || today;
      const dates =
        showRepeat && repeatFreq !== "none"
          ? expandRecurrenceRule(baseStart, { freq: repeatFreq, weekdays: repeatWeekdays, endDate: repeatEnd || undefined })
          : [date];

      const registerRemindersFor = (
        targetResource: "calendar" | "projects",
        targetId: string,
        itemDate: string | null,
        itemTime: string | null = null,
      ) => {
        for (const presetId of selectedPresetIds) {
          const preset = settings.reminderPresets.find((p) => p.id === presetId);
          if (!preset || !itemDate) continue;
          const remindAt = resolvePresetRemindAt(itemDate, itemTime, preset);
          if (remindAt) {
            addReminder({
              targetResource,
              targetId,
              targetTitle: clean,
              remindAt,
              note: formatReminderPresetLabel(preset),
            });
          }
        }
        if (customAlarmAt) {
          addReminder({
            targetResource,
            targetId,
            targetTitle: clean,
            remindAt: customAlarmAt,
            note: "직접 일시",
          });
        }
      };

      if (tab === "event") {
        for (const d of dates) {
          const hasTime = Boolean(startTime);
          const created = await create("calendar", {
            title: clean,
            kind: "일정",
            category: category as never,
            date: d || today,
            endDate: dates.length > 1 ? d : endDate || d || today,
            startTime: startTime || null,
            endTime: hasTime ? endTime || plusOneHour(startTime) || null : null,
            allDay: !hasTime,
            ...eventDoneFlags(status),
            cancelReason: eventStatus === "취소" ? cancelReason.trim() : "",
            projectIds: projectId ? [projectId] : [],
            memo: finalMemo,
            memoRich: memoSpans.length > 0 ? memoSpans : undefined,
            hidden,
          });
          if (created) {
            if (colorKey !== "default") setEventColor(created.id, colorKey);
            await saveBodyIfAny("calendar", created.id);
            registerRemindersFor("calendar", created.id, d || today, startTime || null);
          }
        }
      } else {
        const groupId = dates.length > 1 ? uid("rpt") : "";
        for (const d of dates) {
          const created = await create("projects", {
            title: clean,
            kind: "할 일",
            category,
            status,
            cancelReason: status === "취소" ? cancelReason.trim() : "",
            date: d || null,
            due: dates.length > 1 ? (due ? d : null) : due || null,
            dueTime: due && dueTime ? dueTime : null,
            startTime: startTime || null,
            endTime: startTime ? endTime || null : null,
            urgent,
            important,
            projectIds: projectId ? [projectId] : [],
            repeatGroupId: groupId,
            doneAt: status === "완료" ? doneAt || today : null,
            memo: finalMemo,
            memoRich: memoSpans.length > 0 ? memoSpans : undefined,
            hidden,
          });
          if (created) {
            if (colorKey !== "default") setTaskColor(created.id, colorKey);
            await saveBodyIfAny("projects", created.id);
            registerRemindersFor("projects", created.id, d || due || null, (date ? startTime : dueTime) || null);
          }
        }
      }
      if (keepOpen) resetForContinue();
      else onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title=""
      size="md"
      footer={
        <div className="flex flex-wrap items-center justify-end gap-x-2 gap-y-1" data-quickcreate-footer>
          <label className="mr-auto flex cursor-pointer items-center gap-1.5 whitespace-nowrap text-[calc(12px*var(--fs))] text-ink-600">
            <input
              type="checkbox"
              checked={keepOpen}
              onChange={(event) => setKeepOpen(event.target.checked)}
              data-quickcreate-keep-open
              aria-label="저장 후 계속 추가"
              className="h-4 w-4 accent-ink-900"
            />
            저장 후 계속 추가
          </label>
          <button type="button" onClick={onClose} className="rounded-lg border border-paper-300 bg-white px-3.5 py-1.5 text-[calc(13px*var(--fs))] font-semibold text-ink-700 hover:bg-paper-100">
            닫기
          </button>
          <button
            type="button"
            disabled={!title.trim() || busy}
            onClick={() => void submit()}
            className="rounded-lg px-4 py-1.5 text-[calc(13px*var(--fs))] font-bold transition disabled:opacity-40"
            style={{ backgroundColor: ENTRY_THEME[tab].activeBg, color: ENTRY_THEME[tab].activeText }}
          >
            {busy ? "저장 중…" : "추가"}
          </button>
        </div>
      }
    >
      <div className="-mx-5 -mt-4 overflow-hidden rounded-t-2xl">
        <div className="h-[6px] w-full transition-colors" style={{ backgroundColor: ENTRY_THEME[tab].bar }} />
      </div>

      <div className="mt-3 space-y-3">
        {/* 3탭 전환 */}
        <div className="inline-flex rounded-xl bg-paper-200/80 p-1">
          {(
            [
              { key: "event", label: "일정" },
              { key: "task", label: "할 일" },
              { key: "routine", label: "루틴" },
            ] as const
          ).map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              className={cn(
                "rounded-lg px-3.5 py-1.5 text-[calc(13px*var(--fs))] font-semibold transition",
                tab === item.key ? "bg-white text-ink-900 shadow-sm" : "text-ink-500 hover:text-ink-800",
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        {/* 일정·할 일: 상태(취소 포함) + (할 일만) 긴급 / 중요 / 이번 주 꼭 */}
        {tab !== "routine" ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {tab === "event" ? (
              <select
                value={eventStatus}
                onChange={(e) => {
                  const next = e.target.value as "예정" | "완료" | "취소";
                  setStatus(taskStatusForEvent(next));
                  if (next === "완료" && !doneAt) setDoneAt(today);
                  if (next !== "완료") setDoneAt("");
                }}
                aria-label="일정 상태"
                className="h-7 rounded-lg border border-paper-300 bg-white px-2 text-[calc(13px*var(--fs))] font-semibold text-ink-900"
              >
                <option value="예정">예정</option>
                <option value="완료">완료</option>
                <option value="취소">취소</option>
              </select>
            ) : (
              <>
                <select
                  value={status}
                  onChange={(e) => {
                    const next = e.target.value as TaskStatus;
                    setStatus(next);
                    if (next === "완료" && !doneAt) setDoneAt(today);
                    if (next !== "완료") setDoneAt("");
                  }}
                  aria-label="진행 상태"
                  className="h-7 rounded-lg border border-paper-300 bg-white px-2 text-[calc(13px*var(--fs))] font-semibold text-ink-900"
                >
                  <option value="미완료">시작 전</option>
                  <option value="진행 중">진행 중</option>
                  <option value="대기 중">대기 중</option>
                  <option value="완료">완료</option>
                  <option value="취소">취소</option>
                </select>
                <span className="mx-0.5 h-3.5 w-px bg-paper-300" aria-hidden="true" />
                <button
                  type="button"
                  onClick={() => setUrgent((v) => !v)}
                  className={cn(
                    "rounded-lg border px-2.5 py-1 text-[calc(12px*var(--fs))] font-medium transition",
                    urgent ? "border-emerald-500 bg-emerald-50 text-emerald-700" : "border-paper-300 bg-white text-ink-600",
                  )}
                >
                  긴급
                </button>
                <button
                  type="button"
                  onClick={() => setImportant((v) => !v)}
                  className={cn(
                    "rounded-lg border px-2.5 py-1 text-[calc(12px*var(--fs))] font-medium transition",
                    important ? "border-blue-500 bg-blue-50 text-blue-700" : "border-paper-300 bg-white text-ink-600",
                  )}
                >
                  중요
                </button>
                <button
                  type="button"
                  title="이번 주 꼭 — 긴급·중요 동시 선택"
                  onClick={() => {
                    const next = !mustOn;
                    setUrgent(next);
                    setImportant(next);
                  }}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[calc(12px*var(--fs))] font-medium transition",
                    mustOn ? "border-rose-500 bg-rose-50 font-semibold text-rose-700" : "border-paper-300 bg-white text-ink-600",
                  )}
                >
                  <StarIcon size={12} filled={mustOn} className={mustOn ? "text-rose-500" : undefined} />
                  이번 주 꼭
                </button>
              </>
            )}
            <HiddenToggle
              data-quickcreate-hidden="true"
              pressed={hidden}
              onClick={() => setHidden((v) => !v)}
              size="sm"
              title={hidden ? "숨김 켜짐 — 누르면 다시 보입니다" : "숨김 — 자물쇠를 켜면 이 항목을 가립니다"}
            />
          </div>
        ) : null}

        {/* 취소 사유 (취소 상태일 때만 1줄 노출) */}
        {tab !== "routine" && status === "취소" ? (
          <div className="flex items-center gap-2 rounded-lg border border-rose-200 bg-rose-50/50 px-2.5 py-1.5">
            <span className="flex-none whitespace-nowrap text-[calc(12px*var(--fs))] font-semibold text-rose-700">취소 사유</span>
            <input
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="취소 사유 (선택)"
              className="min-w-0 flex-1 bg-transparent text-[calc(13px*var(--fs))] text-ink-900 outline-none placeholder:text-rose-300"
            />
          </div>
        ) : null}

        {/* 제목 줄 */}
        <div className="flex items-center gap-2.5 border-b border-paper-300 pb-2">
          {tab === "task" ? (
            <button
              type="button"
              onClick={cycleTaskChk}
              aria-label="상태 전환"
              className={cn(
                "flex h-[22px] w-[22px] flex-none items-center justify-center rounded-md border-2 transition",
                status === "완료"
                  ? "border-[#00492C] bg-[#00492C] text-white"
                  : status === "진행 중"
                    ? "border-[#00492C] bg-emerald-50 text-[#00492C]"
                    : "border-[#00492C] bg-white",
              )}
            >
              {status === "완료" ? <CheckIcon size={12} /> : status === "진행 중" ? <PlayTriIcon size={10} /> : null}
            </button>
          ) : null}
          <input
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                void submit();
              }
            }}
            placeholder={tab === "event" ? "일정 제목" : tab === "task" ? "할 일 제목" : "루틴 이름"}
            className="min-w-0 flex-1 bg-transparent text-[calc(19px*var(--fs))] font-bold text-ink-900 outline-none placeholder:text-ink-300"
          />
        </div>

        {/* A123: 제목 한 줄에서 읽은 힌트 미리보기 — 누르면 그 칸에 적용됩니다. */}
        {naturalHints.length > 0 ? (
          <div data-quick-natural-chips="true" className="mt-1.5 flex flex-wrap items-center gap-1">
            <span className="text-[calc(12px*var(--fs))] text-ink-400">읽은 힌트</span>
            {naturalHints.map((hint) => (
              <button
                key={hint.key}
                type="button"
                data-quick-natural-chip={hint.kind}
                onClick={() => applyNaturalHint(hint)}
                className="rounded-full border border-paper-300 bg-paper-50 px-2 py-0.5 text-[calc(12px*var(--fs))] font-medium text-ink-700 transition hover:border-ink-500 hover:text-ink-900"
              >
                {hint.kind === "repeat" && (hint.value as QuickNaturalRepeat).freq === "biweekly"
                  ? `${hint.label} (매주로 저장)`
                  : hint.label}
              </button>
            ))}
          </div>
        ) : null}

        {/* 분류(왼쪽) ↔ 프로젝트(오른쪽) 캡슐 + 새로 만들기 */}
        {tab !== "routine" ? (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <label className="flex items-center justify-between gap-2 rounded-xl border-2 border-paper-400 bg-white px-3 py-2 text-[calc(12.5px*var(--fs))]">
              <span className="flex-none whitespace-nowrap text-ink-500">분류</span>
              <select
                value={category}
                onChange={(e) => {
                  if (e.target.value === "__new__") {
                    setCreatingCat(true);
                    return;
                  }
                  setCategory(e.target.value as TaskCategory);
                }}
                className="min-w-0 bg-transparent font-semibold text-ink-900 outline-none"
              >
                {categories.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
                <option value="__new__">+ 새로 만들기</option>
              </select>
            </label>
            <label className="flex items-center justify-between gap-2 rounded-xl border-2 border-paper-400 bg-white px-3 py-2 text-[calc(12.5px*var(--fs))]">
              <span className="flex-none whitespace-nowrap text-ink-500">프로젝트</span>
              <span className="flex min-w-0 items-center gap-1.5">
                {selectedProject ? (
                  <span
                    className="h-2.5 w-2.5 flex-none rounded-full"
                    style={{ backgroundColor: pastelOf(selectedProject.id).line }}
                  />
                ) : null}
                <select
                  value={projectId}
                  onChange={(e) => {
                    if (e.target.value === "__new__") {
                      setCreatingProj(true);
                      return;
                    }
                    setProjectId(e.target.value);
                  }}
                  className="min-w-0 truncate bg-transparent font-semibold text-ink-900 outline-none"
                >
                  <option value="">{tab === "event" ? "선택 안 함" : "없음 (Inbox)"}</option>
                  {projects.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
                  <option value="__new__">+ 새로 만들기</option>
                </select>
              </span>
            </label>
          </div>
        ) : (
          <label className="flex items-center justify-between gap-2 rounded-xl border-2 border-paper-400 bg-white px-3 py-2 text-[calc(12.5px*var(--fs))]">
            <span className="flex-none whitespace-nowrap text-ink-500">분류</span>
            <select
              value={category}
              onChange={(e) => {
                if (e.target.value === "__new__") {
                  setCreatingCat(true);
                  return;
                }
                setCategory(e.target.value as TaskCategory);
              }}
              className="bg-transparent font-semibold text-ink-900 outline-none"
            >
              {categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
              <option value="__new__">+ 새로 만들기</option>
            </select>
          </label>
        )}

        {/* 인라인 새 분류 / 새 프로젝트 추가 */}
        {creatingCat ? (
          <div className="flex items-center gap-1.5 rounded-xl border-2 border-paper-300 bg-paper-50 px-2.5 py-1.5">
            <input
              autoFocus
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleCreateCategory();
                }
              }}
              placeholder="새 분류 이름"
              className="min-w-0 flex-1 rounded-lg border border-paper-300 bg-white px-2 py-1 text-[calc(12.5px*var(--fs))] outline-none"
            />
            <button type="button" onClick={handleCreateCategory} className="btn-primary btn-xs px-2.5">추가</button>
            <button type="button" onClick={() => setCreatingCat(false)} className="btn-ghost btn-xs px-2">취소</button>
          </div>
        ) : null}
        {creatingProj ? (
          <div className="flex items-center gap-1.5 rounded-xl border-2 border-paper-300 bg-paper-50 px-2.5 py-1.5">
            <input
              autoFocus
              value={newProjName}
              onChange={(e) => setNewProjName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  void handleCreateProject();
                }
              }}
              placeholder="새 프로젝트 이름"
              className="min-w-0 flex-1 rounded-lg border border-paper-300 bg-white px-2 py-1 text-[calc(12.5px*var(--fs))] outline-none"
            />
            <button type="button" onClick={() => void handleCreateProject()} className="btn-primary btn-xs px-2.5">추가</button>
            <button type="button" onClick={() => setCreatingProj(false)} className="btn-ghost btn-xs px-2">취소</button>
          </div>
        ) : null}

        {/* 본문: 일시 카드 (완전 1줄 정렬) */}
        {tab !== "routine" ? (
          <div className="space-y-2 rounded-xl border-2 border-paper-400 bg-white p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="whitespace-nowrap text-[calc(12.5px*var(--fs))] font-bold text-ink-700">일시</span>
              <div className="flex items-center gap-1.5">
                {tab === "event" ? (
                  <button
                    type="button"
                    onClick={() => {
                      setStartTime("");
                      setEndTime("");
                    }}
                    style={
                      isAllDay
                        ? { backgroundColor: ENTRY_THEME.event.activeBg, color: ENTRY_THEME.event.activeText }
                        : undefined
                    }
                    className={cn(
                      "whitespace-nowrap rounded-full px-2.5 py-0.5 text-[calc(11.5px*var(--fs))] font-semibold transition",
                      !isAllDay && "border border-paper-300 bg-paper-50 text-ink-500 hover:border-ink-500",
                    )}
                  >
                    {isAllDay ? "● 종일" : "○ 종일"}
                  </button>
                ) : null}
                <button
                  type="button"
                  disabled={!canDday}
                  onClick={() => setDdayOn((v) => !v)}
                  className={cn(
                    "whitespace-nowrap rounded-full px-2.5 py-0.5 text-[calc(11.5px*var(--fs))] font-semibold transition",
                    !canDday && "cursor-not-allowed opacity-40",
                    canDday && ddayOn ? "bg-ink-900 text-white" : "border border-paper-300 bg-paper-50 text-ink-600",
                  )}
                >
                  {canDday && ddayOn ? "● D-day 켜짐" : "○ D-day 꺼짐"}
                </button>
              </div>
            </div>

            <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto text-[calc(12.5px*var(--fs))]">
              <span className="w-9 flex-none whitespace-nowrap font-semibold text-ink-700">
                {tab === "event" ? "시작" : "예정"}
              </span>
              <input
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                aria-label={tab === "event" ? "시작 날짜" : "예정일"}
                className="h-7 min-w-[9.2rem] flex-1 rounded-lg border border-paper-300 bg-paper-50 px-2 text-[calc(12px*var(--fs))] tabular-nums outline-none focus:border-ink-500 focus:bg-white"
              />
              <button
                type="button"
                onClick={() => setDate("")}
                className="flex-none px-0.5 text-ink-400 hover:text-ink-800"
                aria-label="날짜 지우기"
              >
                ×
              </button>
              <input
                type="time"
                value={startTime}
                onChange={(e) => {
                  const v = e.target.value;
                  setStartTime(v);
                  if (v && !endTime) setEndTime(plusOneHour(v));
                }}
                aria-label="시작 시간"
                className="h-7 min-w-[6.8rem] flex-none rounded-lg border border-paper-300 bg-paper-50 px-1.5 text-[calc(12px*var(--fs))] tabular-nums outline-none focus:border-ink-500 focus:bg-white"
              />
            </div>

            <div className="flex flex-nowrap items-center gap-1.5 overflow-x-auto text-[calc(12.5px*var(--fs))]">
              <span className="w-9 flex-none whitespace-nowrap font-semibold text-ink-700">
                {tab === "event" ? "종료" : "마감"}
              </span>
              {tab === "event" ? (
                <>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    aria-label="종료 날짜"
                    className="h-7 min-w-[9.2rem] flex-1 rounded-lg border border-paper-300 bg-paper-50 px-2 text-[calc(12px*var(--fs))] tabular-nums outline-none focus:border-ink-500 focus:bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => setEndDate("")}
                    className="flex-none px-0.5 text-ink-400 hover:text-ink-800"
                    aria-label="종료일 지우기"
                  >
                    ×
                  </button>
                  <input
                    type="time"
                    value={endTime}
                    onChange={(e) => setEndTime(e.target.value)}
                    aria-label="종료 시간"
                    className="h-7 min-w-[6.8rem] flex-none rounded-lg border border-paper-300 bg-paper-50 px-1.5 text-[calc(12px*var(--fs))] tabular-nums outline-none focus:border-ink-500 focus:bg-white"
                  />
                </>
              ) : (
                <>
                  <input
                    type="date"
                    value={due}
                    onChange={(e) => setDue(e.target.value)}
                    aria-label="마감일"
                    className="h-7 min-w-[9.2rem] flex-1 rounded-lg border border-paper-300 bg-paper-50 px-2 text-[calc(12px*var(--fs))] tabular-nums outline-none focus:border-ink-500 focus:bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setDue("");
                      setDueTime("");
                    }}
                    className="flex-none px-0.5 text-ink-400 hover:text-ink-800"
                    aria-label="마감일 지우기"
                  >
                    ×
                  </button>
                  <input
                    type="time"
                    value={dueTime}
                    onChange={(e) => setDueTime(e.target.value)}
                    aria-label="마감 시간"
                    className="h-7 min-w-[6.8rem] flex-none rounded-lg border border-paper-300 bg-paper-50 px-1.5 text-[calc(12px*var(--fs))] tabular-nums outline-none focus:border-ink-500 focus:bg-white"
                  />
                  <button
                    type="button"
                    onClick={() => setDueTime("")}
                    className="flex-none px-0.5 text-ink-400 hover:text-ink-800"
                    aria-label="마감 시간 지우기"
                  >
                    ×
                  </button>
                </>
              )}
            </div>

            {tab === "task" ? (
              <div className="flex flex-nowrap items-center gap-1.5 border-t border-paper-200 pt-2 text-[calc(12.5px*var(--fs))]">
                <span className="w-9 flex-none whitespace-nowrap font-semibold text-[#00492C]">완료일</span>
                <input
                  type="date"
                  value={doneAt}
                  onChange={(e) => setDoneAt(e.target.value)}
                  aria-label="완료일"
                  className="h-7 min-w-[9.2rem] flex-1 rounded-lg border border-paper-300 bg-paper-50 px-2 text-[calc(12px*var(--fs))] tabular-nums outline-none focus:border-ink-500 focus:bg-white"
                />
                <span className="ml-auto whitespace-nowrap text-[calc(11px*var(--fs))] text-ink-400">체크 2번 시 자동</span>
              </div>
            ) : null}
          </div>
        ) : (
          <div className="space-y-3">
            <div>
              <div className="mb-1.5 flex items-center justify-between">
                <span className="whitespace-nowrap text-[calc(12.5px*var(--fs))] font-bold text-ink-700">반복 요일</span>
                <span className="text-[calc(11px*var(--fs))] text-ink-500">모두 끄면 ‘언제든’ 루틴</span>
              </div>
              <div className="flex justify-between gap-1">
                {WEEKDAY_LABELS.map((lbl) => {
                  const active = repeatDays.includes(lbl);
                  return (
                    <button
                      key={lbl}
                      type="button"
                      onClick={() =>
                        setRepeatDays((cur) => (cur.includes(lbl) ? cur.filter((d) => d !== lbl) : [...cur, lbl]))
                      }
                      style={
                        active
                          ? {
                              backgroundColor: ENTRY_THEME.routine.activeBg,
                              borderColor: ENTRY_THEME.routine.border,
                              color: ENTRY_THEME.routine.activeText,
                            }
                          : undefined
                      }
                      className={cn(
                        "h-9 w-9 rounded-full border text-[calc(13px*var(--fs))] font-bold transition",
                        !active && "border-paper-300 bg-white text-ink-500",
                      )}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>
            </div>
            <label className="flex items-center justify-between rounded-xl border border-paper-300 bg-white px-3 py-2.5">
              <span className="whitespace-nowrap text-[calc(13px*var(--fs))] font-semibold text-ink-800">하루 목표 횟수</span>
              <input
                type="number"
                min={1}
                value={targetCount}
                onChange={(e) => setTargetCount(e.target.value)}
                className="h-8 w-16 rounded-lg border border-paper-300 bg-paper-50 px-2 text-center font-semibold tabular-nums outline-none"
              />
            </label>
            <div className="flex items-center justify-between gap-3 rounded-xl border border-paper-300 bg-white px-3 py-2.5">
              <div className="min-w-0">
                <p className="text-[calc(13px*var(--fs))] font-semibold text-ink-800">숨김</p>
                <p className="text-[calc(11px*var(--fs))] text-ink-500">자물쇠의 ‘숨긴 항목 가리기’를 켜면 이 루틴이 가려집니다</p>
              </div>
              <HiddenToggle pressed={routineHidden} onClick={() => setRoutineHidden((v) => !v)} className="h-8 px-3" />
            </div>
          </div>
        )}

        {/* A119: 알림 — 일시 바로 밑에 둡니다 (일시 → 알림 → 메모) */}
        {tab !== "routine" ? (
          <>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                data-quickcreate-alarm-toggle="true"
                onClick={() => setShowAlarm((v) => !v)}
                className={cn(
                  "whitespace-nowrap rounded-full border border-dashed border-paper-400 px-2.5 py-1 text-[calc(12px*var(--fs))] font-medium text-ink-600 hover:border-ink-700",
                  showAlarm && "border-solid border-ink-900 bg-paper-200 text-ink-900",
                )}
              >
                + 알림
              </button>
            </div>
            {showAlarm ? (
              <div className="space-y-2 rounded-xl border border-paper-300 bg-paper-50 p-2.5 text-[calc(12px*var(--fs))]">
                <div className="flex flex-wrap gap-1.5">
                  {settings.reminderPresets.map((preset) => {
                    const active = selectedPresetIds.includes(preset.id);
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          setSelectedPresetIds((cur) =>
                            cur.includes(preset.id) ? cur.filter((id) => id !== preset.id) : [...cur, preset.id],
                          )
                        }
                        className={cn(
                          "whitespace-nowrap rounded-full border px-2.5 py-0.5 font-medium transition",
                          active ? "border-ink-900 bg-ink-900 text-white" : "border-paper-300 bg-white text-ink-600",
                        )}
                      >
                        + {formatReminderPresetLabel(preset)}
                      </button>
                    );
                  })}
                </div>
                <div className="flex flex-nowrap items-center gap-2">
                  <span className="flex-none whitespace-nowrap font-medium text-ink-600">직접 일시</span>
                  <input
                    type="datetime-local"
                    value={customAlarmAt}
                    onChange={(e) => setCustomAlarmAt(e.target.value)}
                    aria-label="직접 알림 일시"
                    className="h-7 min-w-[12.5rem] flex-1 rounded-lg border border-paper-300 bg-white px-2 text-[calc(12px*var(--fs))] tabular-nums outline-none"
                  />
                </div>
              </div>
            ) : null}
          </>
        ) : null}

        {/* 메모 — 서식 툴바는 포커스 시에만 표시 */}
        {tab !== "routine" ? (
          <div
            className="space-y-1"
            onFocus={() => setMemoFocused(true)}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setMemoFocused(false);
            }}
          >
            {memoFocused ? (
              <div className="flex items-center gap-1 text-[calc(11px*var(--fs))] text-ink-500">
                <span className="rounded border border-paper-300 bg-paper-50 px-1.5 py-0.5 font-bold">Ctrl+B</span>
                <span className="rounded border border-paper-300 bg-paper-50 px-1.5 py-0.5 italic">Ctrl+I</span>
                <span className="rounded border border-paper-300 bg-paper-50 px-1.5 py-0.5 line-through">Ctrl+Shift+S</span>
                <span className="ml-auto text-[calc(10.5px*var(--fs))] text-ink-400">Ctrl+Enter 저장</span>
              </div>
            ) : null}
            <textarea
              value={memo}
              onChange={(e) => setMemo(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  void submit();
                } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "b") {
                  e.preventDefault();
                  wrapSelection(e.currentTarget, "**", setMemo);
                } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "i") {
                  e.preventDefault();
                  wrapSelection(e.currentTarget, "*", setMemo);
                } else if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === "s") {
                  e.preventDefault();
                  wrapSelection(e.currentTarget, "~~", setMemo);
                }
              }}
              rows={2}
              placeholder="메모"
              className="w-full resize-y rounded-xl border border-paper-300 bg-white px-3 py-2 text-[calc(14px*var(--fs))] text-ink-900 outline-none focus:border-ink-600"
            />
          </div>
        ) : null}

        {/* 반복 동적 섹션 (1줄 정렬) */}
        {tab !== "routine" && showRepeat ? (
          <div className="space-y-2 rounded-xl border border-paper-300 bg-paper-50 p-2.5 text-[calc(12px*var(--fs))]">
            <div className="flex items-center justify-between">
              <span className="whitespace-nowrap font-semibold text-ink-700">반복 설정 (종료 비우면 3개월치)</span>
              <button
                type="button"
                onClick={() => {
                  setShowRepeat(false);
                  setRepeatFreq("none");
                }}
                className="flex-none whitespace-nowrap text-ink-400 hover:text-ink-800"
              >
                제거
              </button>
            </div>
            <div className="flex flex-wrap gap-1">
              {([{ k: "daily", l: "매일" }, { k: "weekly", l: "매주" }, { k: "monthly", l: "매월" }, { k: "yearly", l: "매년" }] as const).map((opt) => (
                <button
                  key={opt.k}
                  type="button"
                  onClick={() => {
                    setRepeatFreq(opt.k);
                    /* A117(B14): 매주는 시작일 요일을 기본으로 체크 */
                    if (opt.k === "weekly" && repeatWeekdays.length === 0) setRepeatWeekdays([startWeekday]);
                  }}
                  className={cn(
                    "whitespace-nowrap rounded-full border px-2.5 py-0.5 font-medium",
                    repeatFreq === opt.k ? "border-ink-900 bg-ink-900 text-white" : "border-paper-300 bg-white text-ink-600",
                  )}
                >
                  {opt.l}
                </button>
              ))}
            </div>
            {repeatFreq === "weekly" ? (
              <div className="flex gap-1">
                {WEEKDAY_LABELS.map((lbl, i) => {
                  const idx = WEEKDAY_INDEX[i]!;
                  return (
                    <button
                      key={lbl}
                      type="button"
                      onClick={() =>
                        setRepeatWeekdays((cur) => (cur.includes(idx) ? cur.filter((x) => x !== idx) : [...cur, idx]))
                      }
                      className={cn(
                        "h-7 w-7 rounded-full border",
                        repeatWeekdays.includes(idx) ? "border-ink-900 bg-ink-900 text-white" : "border-paper-300 bg-white text-ink-600",
                      )}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>
            ) : null}
            <div className="flex flex-nowrap items-center gap-2">
              <span className="flex-none whitespace-nowrap font-medium text-ink-600">반복 종료</span>
              <input
                type="date"
                value={repeatEnd}
                onChange={(e) => setRepeatEnd(e.target.value)}
                aria-label="반복 종료일"
                className="h-7 min-w-[9.2rem] flex-1 rounded-lg border border-paper-300 bg-white px-2 text-[calc(12px*var(--fs))] tabular-nums outline-none"
              />
            </div>
          </div>
        ) : null}

        {tab !== "routine" && showBody ? (
          <textarea
            value={bodyNote}
            onChange={(e) => setBodyNote(e.target.value)}
            rows={2}
            placeholder="내용(본문)"
            className="w-full resize-y rounded-xl border border-paper-300 bg-paper-50 px-3 py-2 text-[calc(13px*var(--fs))] outline-none focus:bg-white"
          />
        ) : null}

        {tab !== "routine" && showColor ? (
          <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-paper-300 bg-paper-50 p-2.5">
            {EVENT_COLORS.map((choice) => {
              const active = colorKey === choice.key;
              return (
                <button
                  key={choice.key}
                  type="button"
                  data-quickcreate-color={choice.key}
                  aria-label={choice.label}
                  aria-pressed={active}
                  title={choice.label}
                  onClick={() => setColorKey(choice.key)}
                  className={cn(
                    "h-[20px] w-[20px] rounded-full border border-black/10 transition",
                    choice.swatch,
                    active ? "ring-2 ring-ink-900 ring-offset-1" : "hover:scale-110",
                  )}
                />
              );
            })}
          </div>
        ) : null}

        {/* 점선 동적 버튼 4종 */}
        {tab !== "routine" ? (
          <div className="flex flex-wrap gap-1.5">
            <button type="button" onClick={() => { const next = !showRepeat; setShowRepeat(next); if (next) { setRepeatFreq("weekly"); setRepeatWeekdays([startWeekday]); } }} className={cn("whitespace-nowrap rounded-full border border-dashed border-paper-400 px-2.5 py-1 text-[calc(12px*var(--fs))] font-medium text-ink-600 hover:border-ink-700", showRepeat && "border-solid border-ink-900 bg-paper-200 text-ink-900")}>+ 반복</button>
            <button type="button" onClick={() => setShowBody((v) => !v)} className={cn("whitespace-nowrap rounded-full border border-dashed border-paper-400 px-2.5 py-1 text-[calc(12px*var(--fs))] font-medium text-ink-600 hover:border-ink-700", showBody && "border-solid border-ink-900 bg-paper-200 text-ink-900")}>+ 내용(본문)</button>
            <button type="button" onClick={() => setShowColor((v) => !v)} className={cn("whitespace-nowrap rounded-full border border-dashed border-paper-400 px-2.5 py-1 text-[calc(12px*var(--fs))] font-medium text-ink-600 hover:border-ink-700", showColor && "border-solid border-ink-900 bg-paper-200 text-ink-900")}>+ 색상</button>
          </div>
        ) : null}

        {/* 하단 푸터는 Modal footer 로 고정 (A117 B15) — 섹션을 펼쳐도 항상 보입니다. */}
      </div>
    </Modal>
  );
}
