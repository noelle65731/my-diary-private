/**
 * A125: 아카이브 분류 순서 편집 — 단위 테스트
 *  - archive-kind-order.ts: mergeArchiveKinds 순서 지정 · 미지정 항목 뒤로 · 중복/빈 값/전체 무시 ·
 *    목록에서 빠진 분류 무시 · 기본값 복원 · order 미전달 하위호환 · moveArchiveKind
 *  - settings-sync.ts: archiveKindOrder 직렬화/역직렬화 보존, 비배열·누락 폴백 [], 서명 비교
 *  - UI 소스 계약: ArchiveTab `+ 순서 편집` 버튼(data-archive-kind-order)·순서 편집 모달·↑/↓ 접근성·
 *    저장/취소/기본 순서로 흐름, 기존 `분류 편집` 셀렉터 보존, 해시 기반 상태/설정 필드
 *
 * 실행:
 *   npx tsc src/lib/archive-kind-order.ts src/lib/types.ts src/lib/settings-sync.ts \
 *     --outDir .test-build --rootDir src --target es2022 --module commonjs --moduleResolution node --skipLibCheck --esModuleInterop
 *   node tests/a125-archive-kind-order.test.mjs
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const root = process.cwd();
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const B = (name) => require(path.resolve(".test-build/lib", `${name}.js`));

const kinds = B("archive-kind-order");
const sync = B("settings-sync");

let passed = 0;
const failures = [];
let assertions = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  ok  ${name}`);
  } catch (err) {
    failures.push({ name, err });
    console.error(`  FAIL ${name}:`, err instanceof Error ? err.message : err);
  }
}
const eq = (a, b, msg) => {
  assertions++;
  assert.deepEqual(a, b, msg);
};
const ok = (v, msg) => {
  assertions++;
  assert.ok(v, msg);
};
const same = (a, b, msg) => {
  assertions++;
  assert.equal(a, b, msg);
};

/* ───────────────────────── mergeArchiveKinds ───────────────────────── */

test("merge: order 미전달 — 기본 5종 → 사용자 지정 → 사용 중(가나다순) 하위호환", () => {
  eq(kinds.mergeArchiveKinds(["리뷰"], ["여행", "책"]), ["메모", "책", "영화", "레퍼런스", "읽을거리", "리뷰", "여행"]);
  eq(kinds.mergeArchiveKinds(), ["메모", "책", "영화", "레퍼런스", "읽을거리"]);
});

test("merge: order에 있는 분류가 앞으로, 없는 분류는 기존 순서대로 뒤에 붙는다", () => {
  const out = kinds.mergeArchiveKinds([], [], ["영화", "메모"]);
  eq(out, ["영화", "메모", "책", "레퍼런스", "읽을거리"]);
});

test("merge: order에 지정되지 않은 새 분류·사용 중 분류도 목록 끝에 자연스럽게 남는다", () => {
  const out = kinds.mergeArchiveKinds(["리뷰"], ["여행"], ["읽을거리", "책"]);
  same(out[0], "읽을거리");
  same(out[1], "책");
  ok(out.includes("리뷰") && out.includes("여행"), "미지정 분류 유지");
  same(out.length, 7);
  const reviewAt = out.indexOf("리뷰");
  const travelAt = out.indexOf("여행");
  ok(reviewAt < travelAt, "기존 병합 순서(사용자 지정 → 사용 중) 유지");
});

test("merge: order의 중복·빈 값·공백·`전체`는 무시한다", () => {
  const out = kinds.mergeArchiveKinds([], [], ["영화", "영화", "  ", "전체", "", "  영화 "]);
  eq(out, ["영화", "메모", "책", "레퍼런스", "읽을거리"]);
});

test("merge: 목록에서 빠진 분류(지운 사용자 분류)는 order에 있어도 무시한다", () => {
  const out = kinds.mergeArchiveKinds(["리뷰"], [], ["없어진분류", "리뷰", "책"]);
  eq(out, ["리뷰", "책", "메모", "영화", "레퍼런스", "읽을거리"]);
});

test("merge: 기본값 복원(order = [])은 order 미전달과 같다", () => {
  const custom = ["리뷰"];
  const used = ["여행", "책"];
  eq(kinds.mergeArchiveKinds(custom, used, []), kinds.mergeArchiveKinds(custom, used));
});

test("merge: 결과에 중복이 없다", () => {
  const out = kinds.mergeArchiveKinds(["책", "책", "리뷰"], ["리뷰", "여행", "책"], ["책", "리뷰"]);
  same(new Set(out).size, out.length);
});

/* ───────────────────────── normalize / move / isDefault ───────────────────────── */

test("normalizeArchiveKindOrder: 문자열 배열만 남기고 빈 값·전체·중복 제외", () => {
  eq(kinds.normalizeArchiveKindOrder([" 책 ", 3, null, "", "전체", "책", "영화"]), ["책", "영화"]);
  eq(kinds.normalizeArchiveKindOrder(undefined), []);
  eq(kinds.normalizeArchiveKindOrder("책,영화"), []);
  eq(kinds.normalizeArchiveKindOrder({ 0: "책" }), []);
});

test("moveArchiveKind: 위/아래 이동, 범위 밖이면 그대로", () => {
  const list = ["메모", "책", "영화"];
  eq(kinds.moveArchiveKind(list, 1, 0), ["책", "메모", "영화"]);
  eq(kinds.moveArchiveKind(list, 0, 2), ["책", "영화", "메모"]);
  eq(kinds.moveArchiveKind(list, 0, -1), list);
  eq(kinds.moveArchiveKind(list, 2, 3), list);
  eq(kinds.moveArchiveKind(list, 1, 1), list);
  eq(list, ["메모", "책", "영화"], "원본 배열은 바뀌지 않는다");
});

test("isDefaultArchiveKindOrder: 기본 병합 순서와 같을 때만 true", () => {
  const base = kinds.mergeArchiveKinds(["리뷰"], ["여행"]);
  same(kinds.isDefaultArchiveKindOrder(base, ["리뷰"], ["여행"]), true);
  same(kinds.isDefaultArchiveKindOrder(["책", "메모", "영화", "레퍼런스", "읽을거리", "리뷰", "여행"], ["리뷰"], ["여행"]), false);
  same(kinds.isDefaultArchiveKindOrder([], ["리뷰"], ["여행"]), false);
});

/* ───────────────────────── settings-sync 직렬화/역직렬화 ───────────────────────── */

test("settings-sync: pickSyncableSettings가 archiveKindOrder를 배열로 보존한다", () => {
  const picked = sync.pickSyncableSettings({
    theme: "tone",
    fontSize: 6,
    archiveKindOrder: ["영화", "책", " ", "전체", "영화"],
  });
  eq(picked.archiveKindOrder, ["영화", "책"]);
  same("fontSize" in picked, false, "기기 로컬 값 제외");
});

test("settings-sync: archiveKindOrder가 없거나 배열이 아니면 []로 폴백", () => {
  eq(sync.pickSyncableSettings({ theme: "tone" }).archiveKindOrder, []);
  eq(sync.pickSyncableSettings({ theme: "tone", archiveKindOrder: "영화,책" }).archiveKindOrder, []);
  eq(sync.pickSyncableSettings({ theme: "tone", archiveKindOrder: null }).archiveKindOrder, []);
});

test("settings-sync: JSON 직렬화/역직렬화 왕복에서 순서가 그대로다", () => {
  const settings = { theme: "tone", archiveKindOrder: ["읽을거리", "메모", "리뷰"], customArchiveKinds: ["리뷰"] };
  const payload = { version: 1, updatedAt: "2026-12-26T00:00:00.000Z", settings: sync.pickSyncableSettings(settings) };
  const back = JSON.parse(JSON.stringify(payload));
  eq(back.settings.archiveKindOrder, ["읽을거리", "메모", "리뷰"]);
  const remote = sync.readRemoteSettings(back.settings);
  eq(remote.archiveKindOrder, ["읽을거리", "메모", "리뷰"]);
});

test("settings-sync: readRemoteSettings — 기존 데이터에 필드가 없어도 [], 비배열도 []", () => {
  eq(sync.readRemoteSettings({ theme: "tone" }).archiveKindOrder, []);
  eq(sync.readRemoteSettings({ theme: "tone", archiveKindOrder: 5 }).archiveKindOrder, []);
  eq(sync.readRemoteSettings(null).archiveKindOrder, []);
  same("allDayCollapse" in sync.readRemoteSettings({ allDayCollapse: true, theme: "tone" }), false, "레거시 키 제거");
});

test("settings-sync: 서명은 순서가 바뀌면 달라지고 같으면 같다", () => {
  const a = { theme: "tone", archiveKindOrder: ["영화", "책"] };
  const b = { theme: "tone", archiveKindOrder: ["책", "영화"] };
  const c = { theme: "tone", archiveKindOrder: ["영화", "책"] };
  ok(sync.syncableSettingsSignature(a) !== sync.syncableSettingsSignature(b));
  same(sync.syncableSettingsSignature(a), sync.syncableSettingsSignature(c));
  eq(sync.pickSyncableSettings({ theme: "tone" }), sync.pickSyncableSettings({ theme: "tone", archiveKindOrder: [] }), "누락과 빈 배열은 같은 페이로드");
});

/* ───────────────────────── 소스 계약 ───────────────────────── */

test("소스: 설정에 archiveKindOrder 필드·기본값·동기화 반영·레거시 이전", () => {
  const src = read("src/state/settings.tsx");
  ok(/archiveKindOrder: string\[\];/.test(src), "Settings 필드");
  ok(/archiveKindOrder: \[\],/.test(src), "DEFAULT_SETTINGS 기본값 []");
  ok(src.includes('set("archiveKindOrder"') === false, "set은 훅에서 호출");
  ok(src.includes("normalizeArchiveKindOrder"), "원격·로컬 정리");
  ok(src.includes("LEGACY_ARCHIVE_KIND_ORDER_KEY"), "예전 브라우저 전용 순서 이전");
  ok(src.includes("partial.archiveKindOrder !== undefined"), "applyRemote 반영");
});

test("소스: useArchiveKinds가 순서 반영·reorderKinds·resetKindOrder 노출", () => {
  const src = read("src/state/archive-kinds.ts");
  ok(src.includes("mergeArchiveKinds(custom, used, order)"), "병합에 순서 전달");
  ok(src.includes("reorderKinds"), "reorderKinds 노출");
  ok(src.includes("resetKindOrder"), "resetKindOrder 노출");
  ok(src.includes('set("archiveKindOrder"'), "설정에 저장");
  ok(src.includes("isDefaultArchiveKindOrder"), "기본 순서면 []로 비움");
});

test("소스: ArchiveTab — `+ 순서 편집` 버튼이 `분류 편집` 바로 옆에 있다", () => {
  const src = read("src/components/archive/ArchiveTab.tsx");
  const addAt = src.indexOf("data-archive-kind-add");
  const orderAt = src.indexOf("data-archive-kind-order\n");
  ok(addAt > 0 && orderAt > addAt, "분류 편집 다음에 순서 편집 버튼");
  ok(src.includes("<PlusIcon size={11} /> 순서 편집"), "라벨 + 순서 편집");
  const between = src.slice(addAt, orderAt);
  ok(between.includes("</button>"), "버튼이 따로 분리");
  ok(src.includes("data-archive-kind-order-modal"), "순서 편집 모달");
  ok(src.includes('title="분류 순서 편집"'), "모달 제목");
});

test("소스: ArchiveTab — ↑/↓ 버튼 접근성과 양 끝 비활성, 저장·취소·기본 순서로 흐름", () => {
  const src = read("src/components/archive/ArchiveTab.tsx");
  ok(src.includes("data-archive-kind-order-up={kind}"), "위로 버튼");
  ok(src.includes("data-archive-kind-order-down={kind}"), "아래로 버튼");
  ok(src.includes("aria-label={`${kind} 위로 이동`}"), "위로 aria-label");
  ok(src.includes("aria-label={`${kind} 아래로 이동`}"), "아래로 aria-label");
  ok(src.includes("disabled={i === 0}"), "첫 항목 ↑ 비활성");
  ok(src.includes("disabled={i === orderDraft.length - 1}"), "마지막 항목 ↓ 비활성");
  ok(src.includes("data-archive-kind-order-handle={kind}"), "드래그 핸들 ⋮⋮");
  ok(src.includes("onDragStart="), "데스크톱 드래그 시작");
  ok(src.includes("data-archive-kind-order-reset"), "기본 순서로");
  ok(src.includes("data-archive-kind-order-cancel"), "취소");
  ok(src.includes("data-archive-kind-order-save"), "저장");
  ok(src.includes("reorderKinds(orderDraft)"), "저장 시 반영");
  ok(src.includes("setOrderDraft([...archiveKinds])"), "모달 열 때 현재 순서로 초기화");
  ok(src.includes("resetKindOrder();"), "기본 순서로 즉시 복원");
  ok(src.includes("setOrderDraft([...defaultKindOrder])"), "초안도 기본 순서로");
  ok(src.includes("전체 칩은 늘 맨 앞"), "전체 고정 안내");
});

test("소스: ArchiveTab — 기존 `분류 편집` 모달 셀렉터·기능 보존, localStorage 순서 코드 제거", () => {
  const src = read("src/components/archive/ArchiveTab.tsx");
  for (const sel of ["data-archive-kind-add", "data-archive-kind-name", "data-archive-kind-save", "data-archive-kind-move-left", "data-archive-kind-move-right", "title=\"아카이브 분류 편집\""]) {
    ok(src.includes(sel), `기존 셀렉터 유지: ${sel}`);
  }
  same(src.includes("ARCHIVE_KIND_ORDER_KEY"), false, "로컬 전용 순서 키 제거(설정으로 통일)");
  ok(src.includes('shiftArchiveKind(kind, -1)') && src.includes('shiftArchiveKind(kind, 1)'), "기존 좌우 이동 그대로");
  ok(src.includes("reorderKinds(moveArchiveKind(archiveKinds, idx, target), { silent: true })"), "좌우 이동도 같은 순서에 저장");
});

test("소스: A125 모달은 고정 text-[Npx]를 쓰지 않고 calc(Npx*var(--fs))만 쓴다", () => {
  const src = read("src/components/archive/ArchiveTab.tsx");
  const start = src.indexOf("A125: 분류 순서 편집 —");
  const end = src.indexOf("A51: 하단 접이식", start);
  ok(start > 0 && end > start, "A125 블록 위치");
  const block = src.slice(start, end);
  same(/text-\[\d+(\.\d+)?px\]/.test(block), false, "고정 px 없음");
  ok(block.includes("text-[calc("), "calc 배율 사용");
});

console.log(`\nA125 tests: ${passed} passed, ${failures.length} failed · assertions ${assertions}`);
if (failures.length > 0) process.exit(1);
