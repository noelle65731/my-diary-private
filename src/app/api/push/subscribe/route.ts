import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isAuthorized } from "@/lib/auth";
import {
  isPushConfigured,
  loadPushSubsFromNotion,
  savePushSubsToNotion,
  vapidPublicKey,
} from "@/lib/push-server";
import type { StoredPushSubscription } from "@/lib/reminders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  if (!(await isAuthorized(request))) {
    return NextResponse.json({ ok: false, error: { message: "로그인이 필요합니다." } }, { status: 401 });
  }
  try {
    const { subs } = await loadPushSubsFromNotion();
    return NextResponse.json({
      ok: true,
      configured: isPushConfigured(),
      vapidPublicKey: vapidPublicKey(),
      deviceCount: subs.length,
    });
  } catch {
    return NextResponse.json({
      ok: true,
      configured: isPushConfigured(),
      vapidPublicKey: vapidPublicKey(),
      deviceCount: 0,
    });
  }
}

export async function POST(request: NextRequest) {
  if (!(await isAuthorized(request))) {
    return NextResponse.json({ ok: false, error: { message: "로그인이 필요합니다." } }, { status: 401 });
  }
  let body: { subscription?: Partial<StoredPushSubscription>; deviceLabel?: string };
  try {
    body = (await request.json()) as { subscription?: Partial<StoredPushSubscription>; deviceLabel?: string };
  } catch {
    return NextResponse.json({ ok: false, error: { message: "잘못된 요청입니다." } }, { status: 400 });
  }
  const sub = body.subscription;
  if (!sub?.endpoint || !sub.keys?.p256dh || !sub.keys?.auth) {
    return NextResponse.json({ ok: false, error: { message: "유효하지 않은 푸시 구독 정보입니다." } }, { status: 400 });
  }
  try {
    const { subs } = await loadPushSubsFromNotion();
    const nextEntry: StoredPushSubscription = {
      endpoint: sub.endpoint,
      keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth },
      deviceLabel: body.deviceLabel?.slice(0, 60) || "기기",
      createdAt: new Date().toISOString(),
    };
    const filtered = subs.filter((s) => s.endpoint !== nextEntry.endpoint);
    const nextSubs = [...filtered, nextEntry];
    await savePushSubsToNotion(nextSubs);
    return NextResponse.json({ ok: true, deviceCount: nextSubs.length });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: { message: error instanceof Error ? error.message : "구독을 저장하지 못했습니다." } },
      { status: 500 },
    );
  }
}

export async function DELETE(request: NextRequest) {
  if (!(await isAuthorized(request))) {
    return NextResponse.json({ ok: false, error: { message: "로그인이 필요합니다." } }, { status: 401 });
  }
  let body: { endpoint?: string };
  try {
    body = (await request.json()) as { endpoint?: string };
  } catch {
    return NextResponse.json({ ok: false, error: { message: "잘못된 요청입니다." } }, { status: 400 });
  }
  if (!body.endpoint) {
    return NextResponse.json({ ok: false, error: { message: "endpoint가 필요합니다." } }, { status: 400 });
  }
  try {
    const { subs } = await loadPushSubsFromNotion();
    const nextSubs = subs.filter((s) => s.endpoint !== body.endpoint);
    await savePushSubsToNotion(nextSubs);
    return NextResponse.json({ ok: true, deviceCount: nextSubs.length });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: { message: error instanceof Error ? error.message : "구독을 해제하지 못했습니다." } },
      { status: 500 },
    );
  }
}
