import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isAuthorized } from "@/lib/auth";
import {
  isPushConfigured,
  loadPushSubsFromNotion,
  savePushSubsToNotion,
  sendPushToSubscriptions,
} from "@/lib/push-server";
import type { StoredPushSubscription } from "@/lib/reminders";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  if (!(await isAuthorized(request))) {
    return NextResponse.json({ ok: false, error: { message: "로그인이 필요합니다." } }, { status: 401 });
  }
  if (!isPushConfigured()) {
    return NextResponse.json(
      { ok: false, error: { message: "서버에 VAPID 푸시 키가 아직 설정되지 않았습니다." } },
      { status: 503 },
    );
  }

  let body: { endpoint?: string; subscription?: StoredPushSubscription } = {};
  try {
    body = (await request.json()) as { endpoint?: string; subscription?: StoredPushSubscription };
  } catch {
    /* optional body */
  }

  try {
    let targets: StoredPushSubscription[] = [];
    let allSubs: StoredPushSubscription[] = [];
    if (body.subscription?.endpoint && body.subscription?.keys?.p256dh && body.subscription?.keys?.auth) {
      targets = [body.subscription];
    } else {
      const loaded = await loadPushSubsFromNotion();
      allSubs = loaded.subs;
      targets = body.endpoint ? allSubs.filter((s) => s.endpoint === body.endpoint) : allSubs;
    }

    if (targets.length === 0) {
      return NextResponse.json(
        { ok: false, error: { message: "등록된 푸시 기기가 없습니다. 먼저 '푸시 켜기'를 눌러 주세요." } },
        { status: 400 },
      );
    }

    const result = await sendPushToSubscriptions(targets, {
      title: "나의 다이어리 테스트 알림",
      body: "푸시 알림이 정상적으로 연결되었습니다! 🎉",
      tag: "diary-test",
      url: "/",
    });

    if (result.expiredEndpoints.length > 0 && allSubs.length > 0) {
      const expired = new Set(result.expiredEndpoints);
      await savePushSubsToNotion(allSubs.filter((s) => !expired.has(s.endpoint)));
    }

    return NextResponse.json({ ok: true, sent: result.sent, errors: result.errors });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: { message: error instanceof Error ? error.message : "테스트 알림 발송에 실패했습니다." } },
      { status: 500 },
    );
  }
}
