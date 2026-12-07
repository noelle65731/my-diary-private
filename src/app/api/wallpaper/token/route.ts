import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { isAuthorized } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Returns the wallpaper secret token for the currently authenticated diary user
 * so the Settings UI can build 1-click copyable iPhone Shortcut URLs.
 */
export async function GET(request: NextRequest) {
  if (!(await isAuthorized(request))) {
    return NextResponse.json({ ok: false, error: { message: "로그인이 필요합니다." } }, { status: 401 });
  }
  const token = process.env.CRON_SECRET?.trim() || "";
  return NextResponse.json({ ok: true, token });
}
