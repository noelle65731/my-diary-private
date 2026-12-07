"""A63 — 기간 표기·시간 표기·캘린더 배지·모바일 배치를 화면에서 확인합니다.

    PORT=3322 tests/run-with-server.sh tests/a63-period-ui.py

확인하는 것
  · 프로젝트 카드: 할 일 날짜가 `12/07 ~ 12/11` 기간으로, 프로젝트 자체 기간도 카드에
  · 주간: 여러 날 일정이 12/07 `14:00~` · 12/08 `이어짐` · 12/09 `~18:00` 로 나뉘는지
  · 주간·월간·하루 목록: 마감일 칸에만 `마감` 배지
  · 주간 제목이 달을 넘길 때 `12/28 ~ 01/03`
  · 오전·오후 설정에서 시간표 눈금이 `오후 …` 로 바뀌는지
  · 일괄 날짜 이동이 할 일의 기간(마감일)을 지키는지
  · 할 일 상세: 마감일<시작일 / 종료<시작 안내가 뜨는지
  · 폰(390): 우선순위 사분면 1열, 일간 보기 1열
화면은 /workspace/downloads/web-diary-ux-1207/ 에 저장합니다.
"""
import json
import os
import re
import sys
import urllib.parse

from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE", "http://127.0.0.1:3322")
OUT = os.environ.get("OUT", "/workspace/downloads/web-diary-ux-1207")
CHROME = "/workspace/.tools/chrome/chrome-headless-shell-linux64/chrome-headless-shell"
LIBS = "/workspace/.tools/chrome-libs"
os.makedirs(OUT, exist_ok=True)

RESULTS = []


def check(name, ok, detail=""):
    RESULTS.append((name, bool(ok), detail))
    print(("PASS " if ok else "FAIL ") + name + (f"  — {detail}" if detail else ""))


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
        # A63: 여러 날 + 시간 일정 — 12/07 14:00 ~ 12/09 18:00
        event("ev-multi", "워크숍", "2026-12-07", endDate="2026-12-09",
              startTime="14:00", endTime="18:00", allDay=False, favorite=True),
        event("ev-solo", "치과", "2026-12-07", startTime="09:00", endTime="10:00", allDay=False),
        event("ev-allday", "공휴일 준비", "2026-12-09"),
    ]
    projects = [
        task("pj-1", "브랜드 포트폴리오", kind="프로젝트", category="업무",
             date="2026-12-01", due="2026-12-20"),
        task("tk-range", "사례 정리", category="업무", date="2026-12-07", due="2026-12-11",
             startTime="14:00", endTime="15:00", projectIds=["pj-1"], urgent=True, important=True),
        task("tk-due", "마감만 있는 일", category="업무", due="2026-12-09", projectIds=["pj-1"]),
        task("tk-time", "시간 있는 할 일", category="업무", date="2026-12-07",
             startTime="16:00", endTime="16:30", projectIds=["pj-1"]),
        task("tk-mid", "중간 날 할 일", category="업무", date="2026-12-08", projectIds=["pj-1"]),
    ]
    routines = [
        task("rt-1", "물 마시기", kind="루틴", category="개인", targetCount=4, execCount=0,
             repeatDays=["월", "화", "수", "목", "금", "토", "일"], amount=1, unit="컵",
             routineIds=[]),
    ]
    binder = [{
        **base("bd-1", "12월 7일 일기"), "kind": "일기", "date": "2026-12-07",
        "baseDate": "2026-12-07", "body": "오늘의 기록", "photos": [], "mood": "", "rating": 3, "tags": [],
    }]
    archive = [{
        **base("ar-1", "아몬드"), "kind": "책", "date": "2026-12-05", "baseDate": "2026-12-05",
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


SETTINGS_JS = """(extra) => {
  const raw = localStorage.getItem('my-diary:settings:v1');
  const base = raw ? JSON.parse(raw) : {};
  const next = { fontSize: 6, fontSizeVersion: 2, projectViewVersion: 2, weekStartsOn: 1,
                 showWeekends: true, calendarDefaultView: 'week', showScheduleCard: true,
                 showCompletedTasks: false, timeFormat: '24', ...base, ...extra };
  localStorage.setItem('my-diary:settings:v1', JSON.stringify(next));
}"""


def open_app(browser, mock, width, height, boot_tab="calendar", settings=None):
    ctx = browser.new_context(viewport={"width": width, "height": height}, locale="ko-KR",
                              timezone_id="Asia/Seoul", is_mobile=width < 640, has_touch=width < 640)
    page = ctx.new_page()
    page.set_default_timeout(9000)
    page.route("**/api/**", lambda route, request: mock.handle(route, request))
    page.goto(BASE, wait_until="domcontentloaded")
    page.wait_for_selector("h1", timeout=20000)
    page.evaluate(SETTINGS_JS, settings or {})
    page.evaluate("(t) => { localStorage.setItem('my-diary:calendar-tasks-visible:v1','1');"
                  " localStorage.setItem('my-diary:tab', t); }", boot_tab)
    page.reload(wait_until="domcontentloaded")
    page.wait_for_selector("h1", timeout=20000)
    page.wait_for_timeout(1000)
    return ctx, page


def text_of(page, selector):
    loc = page.locator(selector).first
    try:
        return loc.inner_text().strip()
    except Exception:
        return ""


def run_device(browser, width, height, tag):
    mobile = width < 640
    suffix = "mobile" if mobile else "pc"

    # 1) 프로젝트 탭 — 할 일 기간 표기·프로젝트 기간·우선순위 열
    mock = Mock(build_fixture())
    ctx, page = open_app(browser, mock, width, height, boot_tab="projects")
    page.wait_for_timeout(600)
    period = text_of(page, "[data-project-period='pj-1']")
    check(f"{tag} 프로젝트 카드 기간 = 12/01 ~ 12/20", period == "12/01 ~ 12/20", period)
    row = text_of(page, "[data-project-card='pj-1'] [data-task-id='tk-range']")
    check(f"{tag} 할 일 카드 기간 = 12/07 ~ 12/11", "12/07 ~ 12/11" in row, row)
    due_row = text_of(page, "[data-project-card='pj-1'] [data-task-id='tk-due']")
    check(f"{tag} 마감만 있는 할 일 = 12/09", "12/09" in due_row, due_row)
    page.screenshot(path=f"{OUT}/01-projects-{suffix}.png")

    # 우선순위 — 사분면 배치
    page.locator("button[aria-label='우선순위'], button:has-text('우선순위')").first.click()
    page.wait_for_timeout(800)
    boxes = []
    for key in ("do", "plan", "delegate", "later"):
        box = page.locator(f"[data-quadrant='{key}']").first.bounding_box()
        boxes.append(box)
    if mobile:
        same_col = all(b and abs(b["x"] - boxes[0]["x"]) < 2 for b in boxes)
        stacked = all(boxes[i]["y"] < boxes[i + 1]["y"] for i in range(3))
        check(f"{tag} 우선순위 사분면 1열(세로 4단)", same_col and stacked, str([(round(b["x"]), round(b["y"])) for b in boxes if b]))
        scroll = page.evaluate("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
        check(f"{tag} 우선순위 가로 스크롤 없음", scroll <= 2, f"넘침 {scroll}px")
    else:
        grid = boxes[0] and boxes[1] and abs(boxes[0]["y"] - boxes[1]["y"]) < 2 and boxes[1]["x"] > boxes[0]["x"]
        check(f"{tag} 우선순위 사분면 2×2", bool(grid), str([(round(b["x"]), round(b["y"])) for b in boxes if b]))
    page.screenshot(path=f"{OUT}/02-priority-{suffix}.png")
    ctx.close()

    # 2) 주간 — 여러 날 일정의 날짜별 시간, 마감 배지, 기간 제목
    mock = Mock(build_fixture())
    ctx, page = open_app(browser, mock, width, height)
    page.wait_for_timeout(900)
    bar_text = text_of(page, "[data-all-day-bar='ev-multi']")
    if mobile:
        check(f"{tag} 주간 연결 막대 표시", "워크숍" in bar_text, bar_text[:100])
    else:
        check(f"{tag} 주간 연결 막대: 기간 전체를 한 번만", "14:00" in bar_text and "18:00" in bar_text, bar_text[:100])
    due_badge = page.locator("[data-week-task-day='2026-12-11'] [data-due-badge]").count()
    start_badge = page.locator("[data-week-task-day='2026-12-07'] [data-due-badge]").count()
    check(f"{tag} 주간 마감일 칸에만 마감 배지", due_badge >= 1 and start_badge == 0, f"12/11 {due_badge} · 12/07 {start_badge}")
    page.screenshot(path=f"{OUT}/03-week-{suffix}.png")

    # 주간 제목: 12/07 → 3주 뒤(12/28)는 달을 넘김 (해도 넘기므로 연도까지)
    for _ in range(3):
        page.locator("button[aria-label='다음']").first.click()
        page.wait_for_timeout(350)
    title = text_of(page, "[data-calendar-header] h1")
    check(f"{tag} 주간 제목 12/28 ~ 01/03", title.replace(" ", "") in ("12/28~01/03", "2026/12/28~2027/01/03"), title)
    page.screenshot(path=f"{OUT}/04-week-cross-month-{suffix}.png")

    # 일간 보기 — 여러 날 일정이 그 날의 몫만 적는지 (A7)
    page.get_by_role("button", name="오늘", exact=True).first.click()
    page.wait_for_timeout(500)
    page.locator("[data-view-switch] button[aria-label='일간']").first.click()
    page.wait_for_timeout(900)
    d1 = text_of(page, "[data-timeline-event='ev-multi']")
    check(f"{tag} 일간 12/07 = 14:00~ (시작)", "14:00~" in d1 and "18:00" not in d1, d1[:80])
    page.locator("button[aria-label='다음']").first.click()
    page.wait_for_timeout(800)
    d2 = text_of(page, "[data-timeline-event='ev-multi']")
    check(f"{tag} 일간 12/08 = 이어짐 (중간)", "이어짐" in d2, d2[:80])
    page.locator("button[aria-label='다음']").first.click()
    page.wait_for_timeout(800)
    d3 = text_of(page, "[data-timeline-event='ev-multi']")
    check(f"{tag} 일간 12/09 = ~18:00 (마지막)", "~18:00" in d3 and "14:00" not in d3, d3[:80])
    page.screenshot(path=f"{OUT}/04b-day-multiday-{suffix}.png")
    ctx.close()

    # 3) 월간 — 마감 배지가 마감일 칸에만
    mock = Mock(build_fixture())
    ctx, page = open_app(browser, mock, width, height)
    page.locator("[data-view-switch] button[aria-label='월간']").first.click()
    page.wait_for_timeout(900)
    due_cell = page.locator("[data-month-cell='2026-12-11'] [data-due-badge]").count()
    start_cell = page.locator("[data-month-cell='2026-12-07'] [data-due-badge]").count()
    check(f"{tag} 월간 마감일 칸에만 마감 배지", due_cell >= 1 and start_cell == 0, f"12/11 {due_cell} · 12/07 {start_cell}")
    page.screenshot(path=f"{OUT}/05-month-{suffix}.png")

    # 하루 목록 — 여러 날 일정의 그 날 시간 + 마감 배지
    cell_box = page.locator("[data-month-cell='2026-12-09']").first.bounding_box()
    if cell_box:
        page.mouse.click(cell_box["x"] + cell_box["width"] - 8, cell_box["y"] + cell_box["height"] - 8)
    page.wait_for_timeout(800)
    sheet = page.locator("[data-day-list='2026-12-09']")
    sheet_ok = sheet.count() > 0
    check(f"{tag} 하루 목록 열림(12/09)", sheet_ok)
    if sheet_ok:
        body = sheet.first.inner_text()
        check(f"{tag} 하루 목록 시간 = ~18:00", "~18:00" in body, body.replace("\n", " | ")[:160])
        check(f"{tag} 하루 목록 마감 배지", "마감" in body, body.replace("\n", " | ")[:160])
        page.screenshot(path=f"{OUT}/06-daylist-{suffix}.png")
    ctx.close()

    # 4) 오전·오후 설정 — 시간표 눈금과 기간 표기
    mock = Mock(build_fixture())
    ctx, page = open_app(browser, mock, width, height, settings={"timeFormat": "ampm"})
    page.wait_for_timeout(900)
    page.locator("[data-view-switch] button[aria-label='일간']").first.click()
    page.wait_for_timeout(900)
    marks = page.evaluate(
        "() => Array.from(document.querySelectorAll('div'))"
        "  .map((d) => (d.children.length === 0 ? d.textContent.trim() : ''))"
        "  .filter((t) => /^(오전|오후) \\d+$/.test(t)).length"
    )
    check(f"{tag} 시간표 눈금이 오전·오후 표기", marks > 0, f"{marks}개")
    day_text = page.locator("body").first.inner_text()
    check(f"{tag} 일간 보기 시간 오전·오후", "오후 2:00" in day_text or "오후 4:00" in day_text, "")
    if mobile:
        timeline = page.locator("[data-timeline-column]").first.bounding_box()
        aside = page.locator("aside").first.bounding_box()
        stacked = bool(timeline and aside and aside["y"] > timeline["y"] and aside["width"] > 300)
        check(f"{tag} 일간 보기 1열(타임라인 위·할 일 아래)", stacked,
              json.dumps({"timeline": timeline, "aside": aside}, ensure_ascii=False)[:200])
    page.screenshot(path=f"{OUT}/07-ampm-{suffix}.png")
    ctx.close()

    # 5) 일괄 날짜 이동 — 할 일의 기간(4일) 유지
    mock = Mock(build_fixture())
    ctx, page = open_app(browser, mock, width, height)
    page.locator("[data-bulk-open='calendar']").first.click()
    page.wait_for_timeout(900)
    if mobile:
        page.locator("[data-bulk-card='projects:tk-range']").first.click()
    else:
        page.locator("[data-bulk-row='projects:tk-range'] input[type=checkbox]").first.check()
    page.wait_for_timeout(300)
    page.locator("[data-bulk-move-date]").first.fill("2026-12-14")
    page.locator("[data-bulk-action='move']").first.click()
    page.wait_for_timeout(1400)
    moved = [p for p in mock.patches if p[1] == "tk-range"]
    ok = bool(moved) and moved[-1][2].get("date") == "2026-12-14" and moved[-1][2].get("due") == "2026-12-18"
    check(f"{tag} 일괄 이동이 기간 유지(12/14~12/18)", ok, json.dumps(moved[-1:], ensure_ascii=False)[:300])
    page.screenshot(path=f"{OUT}/08-bulk-move-{suffix}.png")
    ctx.close()

    # 6) 할 일 상세 안내 — 마감일<시작일, 종료<시작
    mock = Mock(build_fixture())
    ctx, page = open_app(browser, mock, width, height, boot_tab="projects")
    page.locator("[data-task-edit='tk-range']").first.click()
    page.wait_for_timeout(900)
    page.locator("[aria-label='날짜 수정']").first.click()
    page.wait_for_timeout(300)
    page.locator("[aria-label='날짜 입력']").first.fill("2026-12-20")
    page.keyboard.press("Enter")
    page.wait_for_timeout(900)
    due_warn = page.locator("[data-due-before-date]").count()
    check(f"{tag} 마감일<시작일 안내 표시", due_warn >= 1, f"{due_warn}개")
    page.screenshot(path=f"{OUT}/09-due-warning-{suffix}.png")

    timed_toggle = page.locator("[aria-label='시간 지정 끄기']").first
    if timed_toggle.count() == 0:
        page.locator("[aria-label='시간 지정 켜기']").first.click()
        page.wait_for_timeout(400)
    page.locator("[aria-label='시작 수정']").first.click()
    page.wait_for_timeout(300)
    page.locator("[aria-label='시작 입력']").first.fill("22:00")
    page.keyboard.press("Enter")
    page.wait_for_timeout(600)
    page.locator("[aria-label='종료 수정']").first.click()
    page.wait_for_timeout(300)
    page.locator("[aria-label='종료 입력']").first.fill("01:00")
    page.keyboard.press("Enter")
    page.wait_for_timeout(900)
    end_warn = page.locator("[data-end-before-start]").count()
    check(f"{tag} 종료<시작 안내 표시", end_warn >= 1, f"{end_warn}개")
    page.screenshot(path=f"{OUT}/10-time-warning-{suffix}.png")
    ctx.close()

    # 7) 빠른 추가 — `노트` 항목이 실제로 새 노트를 여는지 (B14)
    mock = Mock(build_fixture())
    ctx, page = open_app(browser, mock, width, height)
    page.locator("button[aria-label='빠른 추가']").first.click()
    page.wait_for_timeout(500)
    has_note = page.get_by_text("바인더 노트").count()
    check(f"{tag} 빠른 추가 메뉴에 노트", has_note >= 1, f"{has_note}개")
    if has_note:
        page.get_by_text("바인더 노트").first.click()
        page.wait_for_timeout(900)
        body = page.locator("[role=dialog]").first.inner_text() if page.locator("[role=dialog]").count() else ""
        check(f"{tag} 노트를 누르면 새 노트 창", "새 노트" in body, body.replace("\n", " | ")[:120])
        page.screenshot(path=f"{OUT}/11-quick-note-{suffix}.png")
    ctx.close()


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path=CHROME,
            args=["--no-sandbox", "--disable-dev-shm-usage"],
            env={**os.environ, "LD_LIBRARY_PATH": LIBS},
        )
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
