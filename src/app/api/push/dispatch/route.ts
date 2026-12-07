import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isAuthorized, safeEqual } from "@/lib/auth";
import {
  isPushConfigured,
  loadPushSubsFromNotion,
  loadRemindersFromNotion,
  savePushSubsToNotion,
  saveRemindersToNotion,
  sendPushToSubscriptions,
} from "@/lib/push-server";
import { formatRemindAt, nowKST } from "@/lib/reminders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function checkDispatchAuth(request: NextRequest): Promise<boolean> {
  const secret = (process.env.CRON_SECRET ?? "").trim();
  if (secret) {
    const querySecret = request.nextUrl.searchParams.get("secret") ?? "";
    const headerSecret = request.headers.get("x-cron-secret") ?? "";
    const bearer = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    if (
      (querySecret && safeEqual(querySecret, secret)) ||
      (headerSecret && safeEqual(headerSecret, secret)) ||
      (bearer && safeEqual(bearer, secret))
    ) {
      return true;
    }
  }
  return isAuthorized(request);
}

async function handleDispatch(request: NextRequest) {
  if (!(await checkDispatchAuth(request))) {
    return NextResponse.json({ ok: false, error: { message: "인증이 필요합니다." } }, { status: 401 });
  }
  if (!isPushConfigured()) {
    return NextResponse.json({ ok: true, skipped: true, reason: "vapid_not_configured", sent: 0 });
  }

  try {
    const now = nowKST();
    const [{ items }, { subs }] = await Promise.all([loadRemindersFromNotion(), loadPushSubsFromNotion()]);
    // Send push for any non-dismissed due reminder that hasn't been pushed yet
    // (even if PC already marked it `triggered` locally).
    const due = items.filter((item) => item.status !== "dismissed" && !item.pushedAt && item.remindAt <= now);

    if (due.length === 0 || subs.length === 0) {
      return NextResponse.json({ ok: true, now, due: due.length, devices: subs.length, sent: 0 });
    }

    let totalSent = 0;
    const expiredAll = new Set<string>();
    const pushedIds = new Set<string>();

    for (const reminder of due) {
      const kindLabel = reminder.targetResource === "calendar" ? "일정" : "할 일";
      const bodyParts = [reminder.note?.trim(), formatRemindAt(reminder.remindAt)].filter(Boolean);
      const res = await sendPushToSubscriptions(subs, {
        title: `[${kindLabel}] ${reminder.targetTitle}`,
        body: bodyParts.join(" · ") || "설정한 알림 시각입니다.",
        tag: `reminder-${reminder.id}`,
        url: `/?openResource=${encodeURIComponent(reminder.targetResource)}&openId=${encodeURIComponent(reminder.targetId)}`,
        resource: reminder.targetResource,
        targetId: reminder.targetId,
        reminderId: reminder.id,
      });
      totalSent += res.sent;
      for (const ep of res.expiredEndpoints) expiredAll.add(ep);
      if (res.sent > 0) pushedIds.add(reminder.id);
    }

    if (pushedIds.size > 0) {
      const stamp = new Date().toISOString();
      const updated = items.map((item) =>
        pushedIds.has(item.id) ? { ...item, status: "triggered" as const, pushedAt: stamp } : item,
      );
      await saveRemindersToNotion(updated);
    }

    if (expiredAll.size > 0) {
      await savePushSubsToNotion(subs.filter((s) => !expiredAll.has(s.endpoint)));
    }

    return NextResponse.json({
      ok: true,
      now,
      due: due.length,
      dispatched: pushedIds.size,
      sent: totalSent,
      prunedDevices: expiredAll.size,
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: { message: error instanceof Error ? error.message : "알림 발송 처리에 실패했습니다." } },
      { status: 500 },
    );
  }
}

export async function GET(request: NextRequest) {
  return handleDispatch(request);
}

export async function POST(request: NextRequest) {
  return handleDispatch(request);
}
