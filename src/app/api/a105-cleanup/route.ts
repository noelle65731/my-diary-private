import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { archivePage, hasNotionToken, NotionError } from "@/lib/notion";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * A105 일회성 정리(2026-12-23 사용자 승인) — 정확히 승인된 아래 61개 페이지만 노션 휴지통으로
 * 옮기는 임시 엔드포인트입니다. 같은 날 실행 확인 후 이 파일은 삭제합니다.
 * 노션에 `마감일` 없음: 이 파일의 목록 외에는 어떤 ID도 받지 않습니다.
 */
const CLEANUP_TOKEN = "2f55d2e5cc8cf12a87ad7791bbfced684e6e0ebc";

const TARGETS: { resource: string; id: string; title: string; why: string }[] = [
  { resource: "calendar", id: "41d6ed96-9c5d-8174-bcdc-f17caf790239", title: "깨끗한나라 면접", why: "날짜 없는 Calendar 2건" },
  { resource: "calendar", id: "41d6ed96-9c5d-818a-92a4-e07ef5f5b52c", title: "깨끗한나라 인성검사 1시간", why: "날짜 없는 Calendar 2건" },
  { resource: "calendar", id: "4216ed96-9c5d-81e8-9911-fd6ffb9883ee", title: "완성 도자기 수령", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "calendar", id: "4206ed96-9c5d-8130-bc15-db89393442b8", title: "병규 in 자양동", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "calendar", id: "4206ed96-9c5d-81a9-9c8f-fc551a0a493f", title: "병규 in 자양동", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "calendar", id: "4206ed96-9c5d-81bd-9fdc-c73857691bd4", title: "중그룹 리트릿", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "calendar", id: "41f6ed96-9c5d-8176-b799-c28fe7725028", title: "온양온천", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "calendar", id: "41f6ed96-9c5d-8137-b18f-e937619b3ee4", title: "2026년 11월 21일 주간 메모", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "calendar", id: "41d6ed96-9c5d-812f-bb63-f0852f6d271d", title: "국민취업지원제도 Ⅰ유형 신청", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "calendar", id: "41d6ed96-9c5d-8131-8f4d-c0ea0a5eabb6", title: "채은이네 집 방문♥", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "4326ed96-9c5d-81fc-a35b-f0aa776424c5", title: "요가", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "42f6ed96-9c5d-8105-b7fb-c97c0cefcb9c", title: "성수완당(건대) 방문", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "4216ed96-9c5d-8123-ba0c-dee4f9e5dc96", title: "광진 희망 바자회(동사무소)", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "4206ed96-9c5d-8140-ad85-ef4a10bb0718", title: "채은이네 집 방문♥", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "4206ed96-9c5d-81cd-aeaa-ce584c6e42ea", title: "완성 도자기 수령", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "4206ed96-9c5d-815c-ade6-c1be8cc76741", title: "하이디라오", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "4206ed96-9c5d-814e-bb96-c68bf2abb934", title: "하이디라오", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "41f6ed96-9c5d-81bd-8ecc-ffb09d3a0531", title: "도자기 예약 꼭!", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "41f6ed96-9c5d-812b-a7ba-f7a6b475952f", title: "온담 마감일", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "41d6ed96-9c5d-814b-8722-c2a9cbe11213", title: "요가", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "41d6ed96-9c5d-81ba-98bd-d7ca47b74232", title: "요가", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "41d6ed96-9c5d-8131-b5a7-f671d399e744", title: "요가", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "41d6ed96-9c5d-8139-aed8-cb740c36c1af", title: "요가", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "41d6ed96-9c5d-813a-b0cb-c3eb3514f406", title: "요가", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "41d6ed96-9c5d-814f-a4be-d313b2eec600", title: "요가", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "41d6ed96-9c5d-8156-8e4f-eae7aba1aed2", title: "요가", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "41d6ed96-9c5d-8163-b4e3-d3bde7617b56", title: "요가", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "41d6ed96-9c5d-8176-b255-c3fd6940d51a", title: "요가", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "41d6ed96-9c5d-817b-b40a-cf86cd864afb", title: "요가", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "41d6ed96-9c5d-8181-9031-c2c6dd28b8d0", title: "요가", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "41d6ed96-9c5d-8189-b0db-e267d87af445", title: "요가", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "41d6ed96-9c5d-818f-8134-dc2c83de0e2d", title: "요가", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "41d6ed96-9c5d-81af-8add-e1c2f75f69bb", title: "요가", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "41d6ed96-9c5d-81c3-8052-c76c36394848", title: "요가", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "41d6ed96-9c5d-81f0-a848-ec2d2d07a190", title: "요가", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "41d6ed96-9c5d-81f1-b150-c50905542abf", title: "요가", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "41d6ed96-9c5d-8157-b5bd-cd101c58072f", title: "요가", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "41d6ed96-9c5d-815e-b0e6-d8abb2480cf7", title: "요가", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "41d6ed96-9c5d-816c-86f3-eac3e72b4c14", title: "요가", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "41d6ed96-9c5d-8174-a710-fb647340658a", title: "요가", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "41d6ed96-9c5d-819f-9dd3-e101b753629b", title: "요가", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "41d6ed96-9c5d-81a4-950e-c28e9a2fea2c", title: "요가", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "41d6ed96-9c5d-81c1-8bb4-f6bb4f2b852e", title: "요가", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "projects", id: "41d6ed96-9c5d-81c4-b364-d3b79c6da974", title: "요가", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "routines", id: "41f6ed96-9c5d-81b1-808e-e34af2e03bf2", title: "요가", why: "앱 휴지통(휴지통=true) 43건" },
  { resource: "routines", id: "41f6ed96-9c5d-8165-88ef-c8333792ba93", title: "요가 2026-11-20", why: "휴지통 루틴 '요가'를 참조하는 날짜별 체크 14건" },
  { resource: "routines", id: "41f6ed96-9c5d-8118-bb59-ee2dff997301", title: "요가 2026-11-16", why: "휴지통 루틴 '요가'를 참조하는 날짜별 체크 14건" },
  { resource: "routines", id: "41f6ed96-9c5d-81a3-83bd-cfaacf9c33e9", title: "요가 2026-11-13", why: "휴지통 루틴 '요가'를 참조하는 날짜별 체크 14건" },
  { resource: "routines", id: "41f6ed96-9c5d-81f1-9e5e-f16d8a344d0c", title: "요가 2026-11-09", why: "휴지통 루틴 '요가'를 참조하는 날짜별 체크 14건" },
  { resource: "routines", id: "41f6ed96-9c5d-817a-a465-ee8fe0e03598", title: "요가 2026-11-06", why: "휴지통 루틴 '요가'를 참조하는 날짜별 체크 14건" },
  { resource: "routines", id: "41f6ed96-9c5d-816c-b9dc-e9dd01f7a1cd", title: "요가 2026-11-04", why: "휴지통 루틴 '요가'를 참조하는 날짜별 체크 14건" },
  { resource: "routines", id: "41f6ed96-9c5d-814c-8abf-fea106152e87", title: "요가 2026-11-02", why: "휴지통 루틴 '요가'를 참조하는 날짜별 체크 14건" },
  { resource: "routines", id: "41f6ed96-9c5d-8133-b3be-f227883532f3", title: "요가 2026-10-28", why: "휴지통 루틴 '요가'를 참조하는 날짜별 체크 14건" },
  { resource: "routines", id: "41f6ed96-9c5d-8186-b4b2-dedbc6b5ada6", title: "요가 2026-10-26", why: "휴지통 루틴 '요가'를 참조하는 날짜별 체크 14건" },
  { resource: "routines", id: "41f6ed96-9c5d-8144-a49c-fbd87b478ef8", title: "요가 2026-10-23", why: "휴지통 루틴 '요가'를 참조하는 날짜별 체크 14건" },
  { resource: "routines", id: "41f6ed96-9c5d-8171-84c3-f921b9fc9d1b", title: "요가 2026-10-19", why: "휴지통 루틴 '요가'를 참조하는 날짜별 체크 14건" },
  { resource: "routines", id: "41f6ed96-9c5d-8158-ad84-c6186f26caa5", title: "요가 2026-10-14", why: "휴지통 루틴 '요가'를 참조하는 날짜별 체크 14건" },
  { resource: "routines", id: "41f6ed96-9c5d-81bc-900d-d40d8fc78ea6", title: "요가 2026-10-07", why: "휴지통 루틴 '요가'를 참조하는 날짜별 체크 14건" },
  { resource: "routines", id: "41f6ed96-9c5d-81b7-88b7-f6cf0fd1a1dd", title: "요가 2026-10-02", why: "휴지통 루틴 '요가'를 참조하는 날짜별 체크 14건" },
  { resource: "projects", id: "41f6ed96-9c5d-8133-a9bc-c510b5975901", title: "기와집(군자) 방문", why: "중복 의심 기와집(군자) 방문 중 날짜 없는 완료 1건" },
  { resource: "calendar", id: "41f6ed96-9c5d-81b2-acc7-c8bb61ea77ed", title: "파일 정리: 용량 크기 줄이기", why: "지난 주간 목표 2026-W47 파일 정리 1건" },
];

export async function POST(request: NextRequest) {
  if (request.headers.get("x-cleanup-token") !== CLEANUP_TOKEN) {
    return NextResponse.json({ ok: false }, { status: 404 });
  }
  if (!hasNotionToken()) {
    return NextResponse.json({ ok: false, error: "missing_token" }, { status: 503 });
  }
  const dry = new URL(request.url).searchParams.get("dry") === "1";
  if (dry) {
    return NextResponse.json({ ok: true, dry: true, count: TARGETS.length, ids: TARGETS.map((t) => t.id) });
  }
  const results: { id: string; title: string; why: string; ok: boolean; message?: string }[] = [];
  for (const target of TARGETS) {
    try {
      await archivePage(target.id);
      results.push({ id: target.id, title: target.title, why: target.why, ok: true });
    } catch (error) {
      results.push({
        id: target.id,
        title: target.title,
        why: target.why,
        ok: false,
        message: error instanceof NotionError ? `${error.code}: ${error.message}` : "failed",
      });
    }
  }
  const failed = results.filter((r) => !r.ok);
  return NextResponse.json({ ok: failed.length === 0, total: results.length, done: results.length - failed.length, failed, results });
}
