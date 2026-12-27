"use client";

import { useEffect, useState } from "react";
import { useData } from "@/state/store";
import { useReminders } from "@/state/reminders";
import { useUi } from "@/state/ui";
import { Drawer, Segmented } from "@/components/common/primitives";
import { BellIcon, CheckIcon, ClockIcon, PencilIcon, TrashIcon, XIcon } from "@/components/icons";
import { ReminderNoteEditor } from "@/components/common/ReminderField";
import { formatRemindAt, type ReminderItem } from "@/lib/reminders";
import { todayISO } from "@/lib/date";
import { cn } from "@/lib/utils";

type FilterTab = "triggered" | "pending" | "dismissed";

export function NotificationDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const {
    reminders,
    dismissReminder,
    dismissAllTriggered,
    removeReminder,
    updateReminderNote,
    snoozeReminder,
    clearDismissed,
    pushSupported,
    isIosNonStandalone,
    pushConfigured,
    pushSubscribed,
    deviceCount,
    pushBusy,
    enablePush,
    disablePush,
    sendTestPush,
  } = useReminders();
  const { update } = useData();
  const { openItem } = useUi();
  const [tab, setTab] = useState<FilterTab>("pending");
  const [editingId, setEditingId] = useState<string | null>(null);

  /* A138(C-06): 삭제 톰스톤(deletedAt)은 목록에서 숨깁니다 — 다른 기기로 삭제를 전파하려고 남겨 둘 뿐입니다. */
  const triggered = reminders
    .filter((r) => r.status === "triggered" && !r.deletedAt)
    .sort((a, b) => b.remindAt.localeCompare(a.remindAt));
  const pending = reminders
    .filter((r) => r.status === "pending" && !r.deletedAt)
    .sort((a, b) => a.remindAt.localeCompare(b.remindAt));
  const dismissed = reminders
    .filter((r) => r.status === "dismissed" && !r.deletedAt)
    .sort((a, b) => b.remindAt.localeCompare(a.remindAt));

  useEffect(() => {
    if (!open) return;
    setTab(triggered.length > 0 ? "triggered" : "pending");
    setEditingId(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const completeTarget = (item: ReminderItem) => {
    if (item.targetResource === "projects") {
      void update("projects", item.targetId, { status: "완료", doneAt: todayISO() });
    } else {
      void update("calendar", item.targetId, { done: true });
    }
    dismissReminder(item.id);
  };

  const currentList = tab === "triggered" ? triggered : tab === "pending" ? pending : dismissed;

  const jumpTo = (resource: "calendar" | "projects", id: string) => {
    onClose();
    openItem(resource, id);
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title={
        <span className="flex items-center gap-2">
          <BellIcon size={17} />
          알림함
        </span>
      }
      subtitle="예정된 리마인더와 울린 알림을 한눈에 모아봅니다"
      width="md"
      footer={
        <div className="flex items-center justify-between gap-2">
          {tab === "dismissed" && dismissed.length > 0 ? (
            <button
              type="button"
              onClick={clearDismissed}
              className="btn-ghost btn-xs inline-flex items-center gap-1 text-rose-500 hover:bg-rose-50"
            >
              <TrashIcon size={12} /> 지난 알림 비우기
            </button>
          ) : (
            <span />
          )}
          <button type="button" onClick={onClose} className="btn-primary btn-xs">
            닫기
          </button>
        </div>
      }
    >
      <div className="space-y-4" data-notification-drawer="true">
        {/* 기기 PUSH 알림 설정 카드 (iPhone · iPad · Android · PC 공통) */}
        <div className="space-y-2 rounded-2xl border border-paper-300 bg-paper-50/80 p-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="text-[calc(14px*var(--fs))] font-semibold text-ink-900">기기 PUSH 알림</p>
              <p className="text-[calc(12.5px*var(--fs))] text-ink-500">
                {pushSubscribed
                  ? `이 기기에서 PUSH 알림을 받습니다 (연결된 기기 ${Math.max(1, deviceCount)}대)`
                  : "켜두면 PC가 꺼져 있거나 다른 앱을 쓰는 중에도 모바일 앱처럼 알림이 옵니다"}
              </p>
            </div>
            {pushSupported && !isIosNonStandalone ? (
              <button
                type="button"
                data-push-toggle="true"
                disabled={pushBusy || (!pushSubscribed && !pushConfigured)}
                onClick={() => void (pushSubscribed ? disablePush() : enablePush())}
                className={cn(
                  "flex-none rounded-full px-3 py-1 text-[calc(12.5px*var(--fs))] font-medium transition disabled:opacity-45",
                  pushSubscribed
                    ? "bg-paper-200 text-ink-700 hover:bg-paper-300"
                    : "bg-ink-900 text-white hover:bg-ink-800",
                )}
              >
                {pushBusy ? "처리 중…" : pushSubscribed ? "PUSH 끄기" : "PUSH 켜기"}
              </button>
            ) : null}
          </div>

          {isIosNonStandalone ? (
            <p className="rounded-xl bg-amber-50 px-2.5 py-1.5 text-[calc(12px*var(--fs))] text-amber-800">
              아이폰·아이패드에서는 Safari 공유 버튼(↑) → <strong>홈 화면에 추가</strong>로 연 앱에서 PUSH 알림을 켤 수 있습니다.
            </p>
          ) : !pushConfigured ? (
            <p className="rounded-xl bg-white px-2.5 py-1.5 text-[calc(12px*var(--fs))] text-ink-500">
              모바일 백그라운드 PUSH 알림을 쓰려면 Vercel에 무료 VAPID 키가 1회 등록되어야 버튼이 활성화됩니다.
            </p>
          ) : pushSubscribed ? (
            <div className="flex items-center gap-2 pt-0.5">
              <button
                type="button"
                data-push-test="true"
                disabled={pushBusy}
                onClick={() => void sendTestPush()}
                className="btn-outline btn-xs bg-white"
              >
                테스트 PUSH 보내기
              </button>
              <span className="text-[calc(11.5px*var(--fs))] text-ink-400">
                아이폰·아이패드·갤럭시·PC 모두 지원
              </span>
            </div>
          ) : null}
        </div>

        {/* 탭 전환: 울린 알림 / 예정 알림 / 지난 알림 */}
        <Segmented<FilterTab>
          value={tab}
          onChange={setTab}
          size="sm"
          options={[
            { value: "triggered", label: `울린 알림 ${triggered.length}` },
            { value: "pending", label: `예정 ${pending.length}` },
            { value: "dismissed", label: `확인됨 ${dismissed.length}` },
          ]}
        />

        {/* 울린 알림이 여러 개일 때 하나씩 누르지 않고 한 번에 정리 */}
        {tab === "triggered" && triggered.length > 1 ? (
          <div className="flex justify-end">
            <button
              type="button"
              data-reminder-ack-all="true"
              onClick={dismissAllTriggered}
              className="btn-outline btn-xs inline-flex items-center gap-1 bg-white"
            >
              <CheckIcon size={11} /> 울린 알림 {triggered.length}개 모두 확인
            </button>
          </div>
        ) : null}

        {currentList.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-paper-300 px-4 py-10 text-center">
            <p className="text-[calc(14px*var(--fs))] text-ink-500">
              {tab === "triggered"
                ? "아직 울린 알림이 없습니다."
                : tab === "pending"
                  ? "예정된 알림이 없습니다."
                  : "확인 완료한 알림이 없습니다."}
            </p>
            <p className="mt-1 text-[calc(12.5px*var(--fs))] text-ink-400">
              일정이나 할 일을 눌러 <strong>알림</strong> 항목에서 원하는 날짜·시간을 추가해 보세요.
            </p>
          </div>
        ) : (
          <ul className="space-y-2">
            {currentList.map((item) => (
              <li
                key={item.id}
                className={cn(
                  "rounded-2xl border p-3 transition",
                  item.status === "triggered"
                    ? "border-amber-200 bg-amber-50/50"
                    : "border-paper-300 bg-white",
                )}
              >
                <div className="flex items-start gap-2">
                  <span className="mt-0.5 flex-none rounded bg-paper-200 px-1.5 py-0.5 text-[calc(11px*var(--fs))] font-medium text-ink-600">
                    {item.targetResource === "calendar" ? "일정" : "할 일"}
                  </span>
                  <button
                    type="button"
                    onClick={() => jumpTo(item.targetResource, item.targetId)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <p className="truncate text-[calc(14.5px*var(--fs))] font-semibold text-ink-900 hover:underline">
                      {item.targetTitle}
                    </p>
                    <p className="mt-0.5 flex items-center gap-1 text-[calc(12.5px*var(--fs))] tabular-nums text-ink-500">
                      <ClockIcon size={11} />
                      {formatRemindAt(item.remindAt)}
                    </p>
                    {item.note ? (
                      <p className="mt-1 text-[calc(13px*var(--fs))] text-ink-600">{item.note}</p>
                    ) : null}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingId((cur) => (cur === item.id ? null : item.id))}
                    aria-label={item.note ? "알림 메모 수정" : "알림 메모 추가"}
                    aria-expanded={editingId === item.id}
                    title={item.note ? "메모 수정" : "메모 추가"}
                    data-reminder-note-edit={item.id}
                    className={cn(
                      "flex h-6 w-6 flex-none items-center justify-center rounded-full transition hover:bg-paper-200",
                      editingId === item.id ? "bg-paper-200 text-ink-800" : "text-ink-400 hover:text-ink-800",
                    )}
                  >
                    <PencilIcon size={12} />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeReminder(item.id)}
                    aria-label="알림 삭제"
                    className="flex h-6 w-6 flex-none items-center justify-center rounded-full text-ink-400 hover:bg-paper-200 hover:text-rose-600"
                  >
                    <XIcon size={12} />
                  </button>
                </div>

                {editingId === item.id ? (
                  <div className="mt-1 pl-0">
                    <ReminderNoteEditor
                      key={item.id}
                      initialNote={item.note}
                      onSave={(value) => {
                        updateReminderNote(item.id, value);
                        setEditingId(null);
                      }}
                      onCancel={() => setEditingId(null)}
                    />
                  </div>
                ) : null}

                {item.status !== "dismissed" ? (
                  <div className="mt-2 flex flex-wrap items-center gap-1.5 border-t border-paper-200 pt-2">
                    <button
                      type="button"
                      data-reminder-ack="true"
                      onClick={() => dismissReminder(item.id)}
                      className="btn-primary btn-xs inline-flex items-center gap-1"
                    >
                      <CheckIcon size={11} /> 알림 확인
                    </button>
                    <button
                      type="button"
                      onClick={() => jumpTo(item.targetResource, item.targetId)}
                      className="btn-outline btn-xs bg-white"
                    >
                      바로 열기
                    </button>
                    <button
                      type="button"
                      onClick={() => snoozeReminder(item.id, 10)}
                      className="btn-ghost btn-xs"
                    >
                      10분 뒤
                    </button>
                    <button
                      type="button"
                      onClick={() => snoozeReminder(item.id, 60)}
                      className="btn-ghost btn-xs"
                    >
                      1시간 뒤
                    </button>
                    <button
                      type="button"
                      data-reminder-complete-target="true"
                      onClick={() => completeTarget(item)}
                      className="btn-outline btn-xs ml-auto inline-flex items-center gap-1 border-sage-300 bg-white text-sage-600 hover:border-sage-400 hover:bg-sage-50"
                    >
                      {item.targetResource === "calendar" ? "일정 완료" : "할 일 완료"}
                    </button>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Drawer>
  );
}

/** Floating alarm popup shown on PC/mobile when a reminder rings while the app is open. */
export function NotificationPopup({ onOpenDrawer }: { onOpenDrawer: () => void }) {
  const { update } = useData();
  const { activePopup, dismissReminder, snoozeReminder, closePopup } = useReminders();
  const { openItem } = useUi();

  if (!activePopup) return null;

  const completePopupTarget = () => {
    const target = activePopup;
    if (target.targetResource === "projects") {
      void update("projects", target.targetId, { status: "완료", doneAt: todayISO() });
    } else {
      void update("calendar", target.targetId, { done: true });
    }
    dismissReminder(target.id);
  };

  return (
    <div
      role="alertdialog"
      aria-label="리마인더 알림"
      data-reminder-popup="true"
      className="fixed right-3 top-[calc(0.75rem+env(safe-area-inset-top))] z-[60] w-[min(92vw,23rem)] animate-pop-in rounded-2xl border border-ink-900/15 bg-white p-3.5 shadow-lift md:right-6 md:top-6 print:hidden"
    >
      <div className="flex items-start gap-2.5">
        <span className="flex h-8 w-8 flex-none items-center justify-center rounded-full bg-ink-900 text-white">
          <BellIcon size={15} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className="rounded bg-amber-100 px-1.5 py-[1px] text-[calc(11px*var(--fs))] font-semibold text-amber-800">
              {activePopup.targetResource === "calendar" ? "일정 알림" : "할 일 알림"}
            </span>
            <span className="text-[calc(11.5px*var(--fs))] tabular-nums text-ink-400">
              {formatRemindAt(activePopup.remindAt)}
            </span>
          </div>
          <p className="mt-1 truncate text-[calc(15px*var(--fs))] font-semibold text-ink-900">
            {activePopup.targetTitle}
          </p>
          {activePopup.note ? (
            <p className="mt-0.5 text-[calc(13px*var(--fs))] text-ink-600">{activePopup.note}</p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={closePopup}
          aria-label="팝업 닫기"
          className="flex h-6 w-6 flex-none items-center justify-center rounded-full text-ink-400 hover:bg-paper-200 hover:text-ink-800"
        >
          <XIcon size={13} />
        </button>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          data-reminder-ack="true"
          onClick={() => dismissReminder(activePopup.id)}
          className="btn-primary btn-xs inline-flex items-center gap-1"
        >
          <CheckIcon size={11} /> 알림 확인
        </button>
        <button
          type="button"
          onClick={() => {
            const target = activePopup;
            dismissReminder(target.id);
            openItem(target.targetResource, target.targetId);
          }}
          className="btn-outline btn-xs bg-white"
        >
          바로 열기
        </button>
        <button
          type="button"
          onClick={() => snoozeReminder(activePopup.id, 10)}
          className="btn-ghost btn-xs"
        >
          10분 뒤
        </button>
        <button
          type="button"
          onClick={() => snoozeReminder(activePopup.id, 60)}
          className="btn-ghost btn-xs"
        >
          1시간 뒤
        </button>
        <button
          type="button"
          data-reminder-complete-target="true"
          onClick={completePopupTarget}
          className="btn-outline btn-xs inline-flex items-center gap-1 border-sage-300 bg-white text-sage-600 hover:border-sage-400 hover:bg-sage-50"
        >
          {activePopup.targetResource === "calendar" ? "일정 완료" : "할 일 완료"}
        </button>
        <button
          type="button"
          onClick={() => {
            closePopup();
            onOpenDrawer();
          }}
          className="btn-ghost btn-xs ml-auto"
        >
          알림함
        </button>
      </div>
    </div>
  );
}
