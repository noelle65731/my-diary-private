import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isAuthorized, safeEqual } from "@/lib/auth";
import {
  isPushConfigured,
  loadPushSubsFromNotion,
  loadReminderStateFromNotion,
  savePushSubsToNotion,
  saveReminderStateToNotion,
  sendPushToSubscriptions,
} from "@/lib/push-server";
import {
  buildReminderPayload,
  claimSurvived,
  nowKST,
  planDueReminders,
} from "@/lib/push-schedule";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
/** 선점 확인 대기(약 3초) + 노션 쓰기가 길어질 수 있어 여유를 둔다. */
export const maxDuration = 60;

/**
 * A75 수정 요약
 *  - 예전에는 "발송 → pushedAt 기록" 순서라, 클라이언트(앱)와 크론이 동시에 돌면
 *    같은 알림이 두 번 발송됐다. 이제는 "선점 기록 → 확인 → 발송" 순서다.
 *  - 발송 뒤의 구독 정리 단계가 실패해도 500으로 끝나지 않는다(실제로 12/8 09:31 실행이 500).
 *  - 너무 늦은 알림(기본 6시간 초과)은 보내지 않아, 크론이 오래 멈췄다 풀릴 때 밀린 알림이
 *    한꺼번에 쏟아지지 않는다.
 */

/** 발송이 이 시간(분)보다 늦어지면 보내지 않는다. */
const MAX_LATE_MINUTES = 6 * 60;
/** 선점을 기록한 뒤 다른 실행이 덮어썼는지 확인하기 전 대기(ms). */
const CLAIM_VERIFY_DELAY_MS = 2500;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function checkDispatchAuth(request: NextRequest): Promise<boolean> {
  const secrets = [process.env.CRON_SECRET, process.env.PUSH_CRON_SECRET]
    .map((value) => (value ?? "").trim())
    .filter(Boolean);
  if (secrets.length > 0) {
    const querySecret = request.nextUrl.searchParams.get("secret") ?? "";
    const headerSecret = request.headers.get("x-cron-secret") ?? "";
    const bearer = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
    const given = [querySecret, headerSecret, bearer].filter(Boolean);
    if (given.some((value) => secrets.some((secret) => safeEqual(value, secret)))) return true;
  }
  return isAuthorized(request);
}

function dispatchSource(request: NextRequest): string {
  const explicit = (request.headers.get("x-cron-source") ?? "").trim();
  if (explicit) return explicit;
  if (request.nextUrl.searchParams.get("secret") || request.headers.get("x-cron-secret")) {
    return "external-cron";
  }
  return "app";
}

/** 선점 기록이 살아남았는지 확인한다. 동시에 돌던 다른 실행이 덮어썼으면 발송하지 않는다. */
async function handleDispatch(request: NextRequest) {
  if (!(await checkDispatchAuth(request))) {
    return NextResponse.json({ ok: false, error: { message: "인증이 필요합니다." } }, { status: 401 });
  }
  if (!isPushConfigured()) {
    return NextResponse.json({ ok: true, skipped: true, reason: "vapid_not_configured", sent: 0 });
  }

  const now = nowKST();
  const source = dispatchSource(request);

  try {
    // 1) 알림 목록 먼저 읽는다(보낼 게 없으면 구독 조회도 하지 않는다).
    const { state } = await loadReminderStateFromNotion();
    const plan = planDueReminders(state.items, now, { maxLateMinutes: MAX_LATE_MINUTES });
    if (plan.groups.length === 0) {
      return NextResponse.json({
        ok: true,
        now,
        due: 0,
        skippedLate: plan.skippedLate.length,
        sent: 0,
      });
    }

    // 2) 기기 목록
    const { subs } = await loadPushSubsFromNotion();
    if (subs.length === 0) {
      return NextResponse.json({ ok: true, now, due: plan.groups.length, devices: 0, sent: 0 });
    }

    // 3) 발송 전에 '보냈다'를 먼저 기록한다(선점). 여기서 죽으면 다음 실행이 이어받는다.
    const stamp = new Date().toISOString();
    const groupItemIds = new Set(plan.groups.flatMap((group) => group.items.map((item) => item.id)));
    const claimedItems = state.items.map((item) =>
      groupItemIds.has(item.id) ? { ...item, status: "triggered" as const, pushedAt: stamp } : item,
    );
    const claimedState = {
      items: claimedItems,
      meta: { ...state.meta, lastDispatchAt: stamp, lastDispatchSource: source },
    };
    const saved = await saveReminderStateToNotion(claimedState);
    if (!saved) throw new Error("알림 목록을 저장하지 못했습니다.");

    // 4) 잠시 뒤 다시 읽어, 동시에 돌던 다른 실행이 덮어쓰지 않았는지 확인한다.
    //    (마지막에 쓴 쪽만 자기 기록을 보게 되므로, 실제 발송은 한 번만 일어난다.)
    await sleep(CLAIM_VERIFY_DELAY_MS + Math.floor(Math.random() * 400));
    const after = await loadReminderStateFromNotion();
    const survived = plan.groups.filter((group) => claimSurvived(after.state.items, group.items.map((i) => i.id), stamp));
    const skippedRace = plan.groups.length - survived.length;
    if (survived.length === 0) {
      return NextResponse.json({
        ok: true,
        now,
        due: plan.groups.length,
        claimed: 0,
        skippedRace,
        sent: 0,
        reason: "another_dispatch_in_progress",
      });
    }

    // 5) 발송
    let totalSent = 0;
    const expiredAll = new Set<string>();
    const failedGroups: string[] = [];

    for (const group of survived) {
      const payload = buildReminderPayload(group.primary);
      const res = await sendPushToSubscriptions(subs, payload);
      totalSent += res.sent;
      for (const endpoint of res.expiredEndpoints) expiredAll.add(endpoint);
      if (res.sent === 0 && res.errors.length > 0) failedGroups.push(group.key);
    }

    // 6) 일시 오류로 아무 기기에도 못 보낸 알림은 선점을 되돌려 다음 실행에서 다시 시도한다.
    if (failedGroups.length > 0) {
      const failedKeys = new Set(failedGroups);
      const retryIds = new Set(survived.filter((g) => failedKeys.has(g.key)).flatMap((g) => g.items.map((i) => i.id)));
      const reverted = (await loadReminderStateFromNotion()).state;
      await saveReminderStateToNotion({
        items: reverted.items.map((item) =>
          retryIds.has(item.id) && item.pushedAt === stamp
            ? { ...item, status: "pending" as const, pushedAt: null }
            : item,
        ),
        meta: { ...reverted.meta, lastDispatchAt: stamp, lastDispatchSource: source },
      });
    }

    // 7) 만료된 구독 정리 — 실패해도 발송 결과는 성공으로 돌려준다.
    let prunedDevices = 0;
    if (expiredAll.size > 0) {
      try {
        const { subs: latestSubs } = await loadPushSubsFromNotion();
        const kept = latestSubs.filter((sub) => !expiredAll.has(sub.endpoint));
        if (kept.length !== latestSubs.length) {
          await savePushSubsToNotion(kept);
          prunedDevices = latestSubs.length - kept.length;
        }
      } catch (error) {
        console.error("[push/dispatch] 구독 정리 실패", error);
      }
    }

    return NextResponse.json({
      ok: true,
      now,
      due: plan.groups.length,
      skippedRace,
      skippedLate: plan.skippedLate.length,
      dispatched: survived.length,
      sent: totalSent,
      retryQueued: failedGroups.length,
      prunedDevices,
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
