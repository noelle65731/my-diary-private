"""A62 — 창(상세·수정·서랍)을 닫으면 들어간 역순으로 돌아오고, 탭·보기가 튀지 않는지.

    NEXT_DIST_DIR=.next-a63 PORT=3312 tests/run-with-server.sh tests/a62-close-returns.py

확인하는 것
  · 주간: 할 일/일정을 고치고 닫아도 캘린더 탭과 그 보기(주간)가 그대로인지
  · 예전 세션에서 남은 낡은 history route 가 있어도 창을 닫으면 탭이 그대로인지 (제보 원인)
  · 월간: 날짜 서랍 → 세부 수정 → 닫으면 서랍으로, 서랍을 닫으면 월간으로 돌아오는지
  · 프로젝트·아카이브: 상세를 닫아도 그 탭이 그대로인지
  · 브라우저 뒤로 가기는 예전처럼 탭을 되돌리는지 (A15 유지)
  · 할 일(시간 있음)을 일정 칸으로 끌어 옮기면 날짜·시각·길이가 그대로인지
  · 위 흐름이 1440px PC 와 390px 폰에서 같게 동작하는지
화면은 /workspace/downloads/web-diary-a62/ 에 저장합니다.
"""
import json
import os
import re
import sys
import urllib.parse

from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE", "http://127.0.0.1:3312")
OUT = os.environ.get("OUT", "/workspace/downloads/web-diary-a62")
CHROME = "/workspace/.tools/chrome/chrome-headless-shell-linux64/chrome-headless-shell"
TODAY = "2026-12-02"
os.makedirs(OUT, exist_ok=True)

RESULTS = []


def check(name, ok, detail=""):
    RESULTS.append((name, bool(ok), detail))
    print(("PASS " if ok else "FAIL ") + name + (f"  — {detail}" if detail else ""))


# ── 모의 응답 (모든 /api 호출) ───────────────────────────────────────────────


def stamp(day="2026-11-01"):
    return f"{day}T00:00:00.000Z"


def base(id_, title, **extra):
    item = dict(id=id_, url="", title=title, hidden=False, trash=False, favorite=False,
                memo="", sort=None, projectIds=[], createdAt=stamp(), updatedAt=stamp())
    item.update(extra)
    return item


def event(id_, title, date, **extra):
    item = base(id_, title, **extra)
    item.update(dict(kind="일정", category="개인", date=date, startTime=None, endDate=None,
                     endTime=None, allDay=True, done=False, canceled=False, cancelReason="",
                     cancelAt=None, weekKey="", baseDate=None))
    item.update(extra)
    return item


def task(id_, title, **extra):
    item = base(id_, title, **extra)
    item.update(dict(kind="할 일", category="개인", status="미완료", date=None, due=None,
                     doneAt=None, checkedAt=None, urgent=False, important=False, history=False,
                     waitFor="", waitNote="", cancelReason="", cancelAt=None, repeatGroupId=""))
    item.update(extra)
    return item


def build_fixture():
    calendar = [
        event("ev-1", "도서관 반납", TODAY),
        event("ev-2", "치과 예약", TODAY, startTime="14:00", endTime="15:00", allDay=False),
        event("ev-3", "주간 회의", "2026-12-01", startTime="10:00", endTime="11:00", allDay=False),
    ]
    projects = [
        task("pj-1", "브랜드 포트폴리오", kind="프로젝트", category="업무", date="2026-11-30", due="2026-12-31"),
        task("pj-2", "블로그 관리", kind="프로젝트", category="개인", date="2026-11-30"),
        task("tk-1", "사례 1 정리", category="업무", date=TODAY, urgent=True, important=True, projectIds=["pj-1"]),
        task("tk-2", "사례 2 정리", category="업무", date="2026-12-03", projectIds=["pj-1"]),
        task("tk-3", "시간 있는 할 일", category="업무", date=TODAY, startTime="15:00", endTime="16:00", projectIds=["pj-1"]),
        task("tk-4", "블로그 글쓰기", category="개인", date=TODAY, projectIds=["pj-2"]),
        task("tk-5", "추가 할 일 5", category="업무", date=TODAY, projectIds=["pj-1"]),
        task("tk-6", "추가 할 일 6", category="개인", date=TODAY, projectIds=["pj-2"]),
        task("tk-7", "추가 할 일 7", category="업무", date=TODAY, projectIds=["pj-1"]),
        task("tk-8", "추가 할 일 8", category="개인", date=TODAY, projectIds=["pj-2"]),
    ]
    routines = [
        task("rt-1", "물 마시기", kind="루틴", category="개인", targetCount=4, execCount=0,
             repeatDays=["월", "화", "수", "목", "금", "토", "일"], amount=1, unit="컵",
             date=None, history=False, routineIds=[]),
    ]
    binder = [{
        **base("bd-1", "12월 2일 일기"), "kind": "일기", "date": TODAY, "baseDate": TODAY,
        "body": "오늘의 기록", "photos": [], "mood": "", "rating": 3, "tags": [],
    }]
    archive = [{
        **base("ar-1", "아몬드"), "kind": "책", "date": "2026-11-20", "baseDate": "2026-11-20",
        "rating": 4, "link": "", "tags": ["소설"], "body": "담백한 문장", "photos": [],
    }]
    return dict(calendar=calendar, projects=projects, routines=routines, binder=binder, archive=archive)


class Mock:
    def __init__(self, data):
        self.data = data
        self.posts = []
        self.patches = []

    def handle(self, route, request):
        path = urllib.parse.urlparse(request.url).path
        if path == "/api/status":
            return route.fulfill(json={
                "ok": True, "needsToken": False, "authRequired": False, "authenticated": True,
                "dbs": {k: {"label": k, "envKey": f"NOTION_{k.upper()}_DB_ID", "configured": True,
                            "ok": True, "message": "연결됨"} for k in self.data},
            })
        if path == "/api/notion/all":
            return route.fulfill(json={"ok": True, "data": self.data, "errors": {}})
        if path.endswith("/schema"):
            return route.fulfill(json={"ok": True, "data": []})
        if path.endswith("/blocks"):
            return route.fulfill(json={"ok": True, "data": {"text": "", "preserved": []}})
        if request.method in ("POST", "PATCH", "DELETE"):
            if request.method == "DELETE":
                return route.fulfill(json={"ok": True, "deleted": True})
            body = json.loads(request.post_data or "{}")
            m = re.match(r"^/api/notion/([a-z]+)(?:/([^/]+))?$", path)
            if m and m.group(2) and request.method == "PATCH":
                self.patches.append((m.group(1), m.group(2), body))
                for items in self.data.values():
                    for item in items:
                        if item["id"] == m.group(2):
                            item.update(body)
                            return route.fulfill(json={"ok": True, "data": item})
                return route.fulfill(json={"ok": True, "data": {}})
            resource = m.group(1) if m else "projects"
            self.posts.append((resource, body))
            new = dict(base("new-1", body.get("title", "새 항목")), **body)
            return route.fulfill(json={"ok": True, "data": new})
        return route.fulfill(json={"ok": True, "data": None})


# ── 화면 도우미 ─────────────────────────────────────────────────────────────

STATE_JS = """() => {
  const tab = document.querySelector('.nav-pill-active');
  const view = document.querySelector('[data-view-switch] button[aria-pressed="true"]');
  const dialogs = Array.from(document.querySelectorAll('[role=dialog]')).map(d => d.getAttribute('aria-label') || '');
  return {
    tab: tab ? (tab.getAttribute('data-tab') || tab.textContent.trim()) : null,
    view: view ? (view.getAttribute('aria-label') || view.textContent.trim()) : null,
    dialogs,
    route: history.state && history.state.diaryRoute,
  };
}"""


def state(page):
    return page.evaluate(STATE_JS)


def open_app(browser, mock, width, height, boot_tab="calendar"):
    ctx = browser.new_context(viewport={"width": width, "height": height}, locale="ko-KR",
                              timezone_id="Asia/Seoul", is_mobile=width < 640, has_touch=width < 640)
    page = ctx.new_page()
    page.set_default_timeout(9000)
    page.route("**/api/**", lambda route, request: mock.handle(route, request))
    page.goto(BASE, wait_until="domcontentloaded")
    page.wait_for_selector("h1", timeout=20000)
    page.evaluate("(t) => { localStorage.setItem('my-diary:calendar-tasks-visible:v1','1');"
                  " localStorage.setItem('my-diary:tab', t); }", boot_tab)
    page.reload(wait_until="domcontentloaded")
    page.wait_for_selector("h1", timeout=20000)
    page.wait_for_timeout(900)
    return ctx, page


def close_dialog(page):
    page.locator("[data-detail-close]").first.click()
    page.wait_for_timeout(1200)


def edit_title(page, suffix="!"):
    page.locator("[aria-label='제목 수정']").first.click()
    page.wait_for_timeout(250)
    page.keyboard.press("End")
    page.keyboard.type(suffix)
    page.wait_for_timeout(1400)


def drag(page, start, end, steps=16):
    page.mouse.move(start["x"], start["y"])
    page.mouse.down()
    page.mouse.move(start["x"] + 10, start["y"] + 10, steps=3)
    page.wait_for_timeout(140)
    page.mouse.move(end["x"], end["y"], steps=steps)
    page.wait_for_timeout(220)
    page.mouse.up()
    page.wait_for_timeout(1100)


def run_device(browser, width, height, tag):
    mobile = width < 640
    suffix = "mobile" if mobile else "pc"

    # 1) 주간 — 할 일 수정 후 X 로 닫기
    mock = Mock(build_fixture())
    ctx, page = open_app(browser, mock, width, height)
    page.click('[data-tab="calendar"]')
    page.wait_for_timeout(500)
    before = state(page)
    page.locator("[data-week-task='tk-1']").first.click()
    page.wait_for_timeout(600)
    page.locator("[role=dialog]").first.get_by_role("button", name="사례 1 정리", exact=True).first.click()
    page.wait_for_timeout(700)
    edit_title(page)
    check(f"{tag} 주간 할 일: 수정 저장됨", any(p[1] == "tk-1" for p in mock.patches), str(mock.patches[:2]))
    close_dialog(page)
    after = state(page)
    check(f"{tag} 주간 할 일 수정 후 닫기 → 캘린더 탭·주간 유지",
          after["tab"] == "calendar" and after["view"] == "주간", json.dumps(after, ensure_ascii=False))
    page.screenshot(path=f"{OUT}/01-week-task-{suffix}.png")
    ctx.close()

    # 2) 주간 — 일정 수정 후 Esc 로 닫기
    mock = Mock(build_fixture())
    ctx, page = open_app(browser, mock, width, height)
    page.click('[data-tab="calendar"]')
    page.wait_for_timeout(500)
    page.locator("[data-week-event='ev-2']").first.click()
    page.wait_for_timeout(700)
    edit_title(page)
    page.keyboard.press("Escape")
    page.wait_for_timeout(1200)
    after = state(page)
    check(f"{tag} 주간 일정 수정 후 닫기 → 캘린더 탭·주간 유지",
          after["tab"] == "calendar" and after["view"] == "주간", json.dumps(after, ensure_ascii=False))
    page.screenshot(path=f"{OUT}/02-week-event-{suffix}.png")
    ctx.close()

    # 3) 낡은 history route (예전 세션에서 남은 값) — 닫아도 탭이 튀지 않아야 함
    mock = Mock(build_fixture())
    ctx, page = open_app(browser, mock, width, height, boot_tab="projects")
    page.click('[data-tab="calendar"]')
    page.wait_for_timeout(500)
    page.evaluate("""() => {
      const s = history.state || {};
      history.replaceState({ ...s, diaryRoute: { tab: 'projects', view: 'tracks' } }, '');
    }""")
    page.locator("[data-week-task='tk-2']").first.click()
    page.wait_for_timeout(600)
    page.locator("[role=dialog]").first.get_by_role("button", name="사례 2 정리", exact=True).first.click()
    page.wait_for_timeout(700)
    close_dialog(page)
    after = state(page)
    check(f"{tag} 낡은 route 가 있어도 창을 닫으면 캘린더 유지", after["tab"] == "calendar", json.dumps(after, ensure_ascii=False))
    page.screenshot(path=f"{OUT}/03-stale-route-{suffix}.png")
    ctx.close()

    # 4) 월간 — 날짜 서랍 → 세부 수정 → 닫기 → 서랍 → 월간
    mock = Mock(build_fixture())
    ctx, page = open_app(browser, mock, width, height)
    page.click('[data-tab="calendar"]')
    page.wait_for_timeout(400)
    page.locator("[data-view-switch] button[aria-label='월간']").first.click()
    page.wait_for_timeout(900)
    page.locator("[data-month-more='2026-12-02']").first.click()
    page.wait_for_timeout(700)
    drawer = state(page)
    check(f"{tag} 월간: 날짜 서랍 열림", any("하루 목록" in d for d in drawer["dialogs"]), str(drawer["dialogs"]))
    dlg = page.locator("[role=dialog]").first
    for i in range(dlg.locator("button").count()):
        b = dlg.locator("button").nth(i)
        try:
            txt = b.inner_text().strip()
        except Exception:
            continue
        if txt and txt != "닫기" and not txt.startswith("+") and len(txt) < 30:
            b.click()
            break
    page.wait_for_timeout(800)
    edit_title(page)
    close_dialog(page)
    after = state(page)
    check(f"{tag} 세부 닫기 → 날짜 서랍 + 월간 유지",
          after["view"] == "월간" and any("하루 목록" in d for d in after["dialogs"]),
          json.dumps(after, ensure_ascii=False))
    page.screenshot(path=f"{OUT}/04-month-drawer-{suffix}.png")
    page.keyboard.press("Escape")
    page.wait_for_timeout(1000)
    after = state(page)
    check(f"{tag} 서랍 닫기(Esc) → 월간 유지",
          after["view"] == "월간" and not after["dialogs"], json.dumps(after, ensure_ascii=False))
    page.screenshot(path=f"{OUT}/05-month-after-drawer-{suffix}.png")
    ctx.close()

    # 5) 프로젝트 탭 — 상세를 닫아도 프로젝트 탭
    mock = Mock(build_fixture())
    ctx, page = open_app(browser, mock, width, height, boot_tab="projects")
    page.click('[data-tab="projects"]')
    page.wait_for_timeout(900)
    rows = page.locator("[data-task-edit]")
    if rows.count():
        rows.first.click()
        page.wait_for_timeout(900)
        opened = state(page)
        close_dialog(page)
        after = state(page)
        check(f"{tag} 프로젝트: 상세 닫기 → 프로젝트 탭 유지",
              after["tab"] == "projects" and not after["dialogs"], json.dumps(after, ensure_ascii=False))
        page.screenshot(path=f"{OUT}/06-projects-{suffix}.png")
    else:
        check(f"{tag} 프로젝트: 상세 닫기 → 프로젝트 탭 유지", False, "data-task-edit 없음")
    ctx.close()

    # 6) 아카이브 탭 — 카드 상세를 닫아도 아카이브 탭
    mock = Mock(build_fixture())
    ctx, page = open_app(browser, mock, width, height, boot_tab="archive")
    page.click('[data-tab="archive"]')
    page.wait_for_timeout(1000)
    cards = page.locator("[data-archive-card]")
    if cards.count():
        cards.first.click()
        page.wait_for_timeout(900)
        close_dialog(page)
        after = state(page)
        check(f"{tag} 아카이브: 상세 닫기 → 아카이브 탭 유지", after["tab"] == "archive", json.dumps(after, ensure_ascii=False))
        page.screenshot(path=f"{OUT}/07-archive-{suffix}.png")
    else:
        check(f"{tag} 아카이브: 상세 닫기 → 아카이브 탭 유지", False, "data-archive-card 없음")
    ctx.close()

    # 7) 브라우저 뒤로 가기는 예전처럼 탭을 되돌린다 (A15)
    mock = Mock(build_fixture())
    ctx, page = open_app(browser, mock, width, height, boot_tab="projects")
    page.click('[data-tab="projects"]')
    page.wait_for_timeout(500)
    page.click('[data-tab="calendar"]')
    page.wait_for_timeout(600)
    page.go_back()
    page.wait_for_timeout(900)
    after = state(page)
    check(f"{tag} 뒤로 가기 → 프로젝트 탭 (A15 유지)", after["tab"] == "projects", json.dumps(after, ensure_ascii=False))
    ctx.close()

    # 8) 할 일(15:00~16:00)을 일정 칸으로 끌어 옮기면 시간이 그대로
    mock = Mock(build_fixture())
    ctx, page = open_app(browser, mock, width, height)
    page.click('[data-tab="calendar"]')
    page.wait_for_timeout(600)
    page.locator("[data-week-task='tk-3']").first.scroll_into_view_if_needed()
    page.wait_for_timeout(300)
    src = page.locator("[data-week-task='tk-3']").first.bounding_box()
    zones = page.locator("[data-drop-zone='week-day-list']")
    target = None
    if src:
        center_x = src["x"] + src["width"] / 2
        for i in range(zones.count()):
            box = zones.nth(i).bounding_box()
            if box and box["x"] <= center_x <= box["x"] + box["width"]:
                target = box
                break
    if src and target:
        drag(page, {"x": src["x"] + src["width"] / 2, "y": src["y"] + src["height"] / 2},
             {"x": target["x"] + target["width"] / 2, "y": target["y"] + target["height"] - 6})
        created = [b for (res, b) in mock.posts if res == "calendar"]
        ok = bool(created) and created[-1].get("startTime") == "15:00" and created[-1].get("endTime") == "16:00"
        check(f"{tag} 할 일→일정 드래그: 날짜·시간·길이 승계", ok, json.dumps(created[-1:] , ensure_ascii=False)[:300])
        page.screenshot(path=f"{OUT}/08-convert-{suffix}.png")
    else:
        check(f"{tag} 할 일→일정 드래그: 날짜·시간·길이 승계", False, "끌 대상/놓을 칸을 찾지 못함")
    ctx.close()


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME)
        run_device(browser, 1440, 900, "PC")
        run_device(browser, 390, 844, "폰")
        browser.close()

    failed = [r for r in RESULTS if not r[1]]
    print()
    print(f"PASSED {len(RESULTS) - len(failed)} / FAILED {len(failed)}")
    for name, _, detail in failed:
        print("  ✗", name, detail)
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
