"""A64 — 알림(종) 아이콘이 목록·카드에 보이는지 화면에서 확인합니다.

    NEXT_DIST_DIR=.next-a64 PORT=3331 tests/run-with-server.sh tests/a64-reminder-bell.py

확인하는 것 (모의 API · 모의 알림 데이터)
  · 프로젝트 카드 할 일 / index 카드 할 일 / 우선순위 사분면: 알림 있는 항목에만 종
  · 프로젝트 서랍(TaskRow): 종
  · 주간·3일 보기(WeekBoard): 프로젝트 칸 할 일·여러 날 막대·하루 일정 칸
  · 일간 보기(DayView): 종일 일정·할 일·시간표(Timeline)
  · 월간 보기(MonthView) + 날짜 서랍(DayListPanel)
  · 알림 없는 항목에는 종이 없고, 울린 알림은 `triggered` 로 구분되는지
화면은 /workspace/downloads/web-diary-reminder-bell/ 에 저장합니다.
"""
import json
import os
import urllib.parse

from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE", "http://127.0.0.1:3331")
OUT = os.environ.get("OUT", "/workspace/downloads/web-diary-reminder-bell")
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
        event("ev-allday", "병원 예약", "2026-12-07", favorite=True),
        event("ev-multi", "워크숍", "2026-12-07", endDate="2026-12-09",
              startTime="14:00", endTime="18:00", allDay=False),
        event("ev-solo", "치과", "2026-12-07", startTime="09:00", endTime="10:00", allDay=False),
        event("ev-plain", "저녁 약속", "2026-12-07", startTime="19:00", endTime="20:00", allDay=False),
    ]
    projects = [
        task("pj-1", "브랜드 포트폴리오", kind="프로젝트", category="업무",
             date="2026-12-01", due="2026-12-20"),
        task("tk-remind", "사례 정리", category="업무", date="2026-12-07", due="2026-12-11",
             projectIds=["pj-1"], urgent=True, important=True),
        task("tk-plain", "참고 자료 모으기", category="업무", date="2026-12-07", projectIds=["pj-1"]),
        task("tk-index", "장보기 목록", category="개인", date="2026-12-07"),
    ]
    return dict(calendar=calendar, projects=projects, routines=[], binder=[], archive=[])


# 알림은 화면 밖(localStorage)에 먼저 심어 두고, 앱이 그대로 읽게 합니다.
REMINDERS = [
    {"id": "rem-task", "targetResource": "projects", "targetId": "tk-remind",
     "targetTitle": "사례 정리", "remindAt": "2026-12-08T09:00", "status": "pending",
     "createdAt": "2026-12-07T09:00:00.000Z"},
    {"id": "rem-event", "targetResource": "calendar", "targetId": "ev-solo",
     "targetTitle": "치과", "remindAt": "2026-12-08T08:30", "status": "pending",
     "createdAt": "2026-12-07T09:00:00.000Z"},
    {"id": "rem-allday", "targetResource": "calendar", "targetId": "ev-allday",
     "targetTitle": "병원 예약", "remindAt": "2026-12-08T07:00", "status": "triggered",
     "createdAt": "2026-12-07T07:00:00.000Z"},
    {"id": "rem-multi", "targetResource": "calendar", "targetId": "ev-multi",
     "targetTitle": "워크숍", "remindAt": "2026-12-08T10:00", "status": "pending",
     "createdAt": "2026-12-07T09:00:00.000Z"},
    {"id": "rem-index", "targetResource": "projects", "targetId": "tk-index",
     "targetTitle": "장보기 목록", "remindAt": "2026-12-08T11:00", "status": "pending",
     "createdAt": "2026-12-07T09:00:00.000Z"},
]


class Mock:
    def __init__(self, data):
        self.data = data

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
            return route.fulfill(json={"ok": True, "data": {}})
        return route.fulfill(json={"ok": True, "data": None})


SETTINGS_JS = """(extra) => {
  const raw = localStorage.getItem('my-diary:settings:v1');
  const base = raw ? JSON.parse(raw) : {};
  const next = { fontSize: 6, fontSizeVersion: 2, projectViewVersion: 2, weekStartsOn: 1,
                 showWeekends: true, calendarDefaultView: 'week', showScheduleCard: true,
                 showCompletedTasks: false, timeFormat: '24', ...base, ...extra };
  localStorage.setItem('my-diary:settings:v1', JSON.stringify(next));
}"""

REMINDERS_JS = """(items) => {
  localStorage.setItem('my-diary:reminders:v1', JSON.stringify(items));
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
    page.evaluate(REMINDERS_JS, REMINDERS)
    page.evaluate("(t) => { localStorage.setItem('my-diary:calendar-tasks-visible:v1','1');"
                  " localStorage.setItem('my-diary:tab', t); }", boot_tab)
    page.reload(wait_until="domcontentloaded")
    page.wait_for_selector("h1", timeout=20000)
    page.wait_for_timeout(1200)
    return ctx, page


def pick_view(page, label):
    """연간·월간·주간·3일·일간 세그먼트를 눌러 보기를 바꿉니다(설정 대신 실제 버튼)."""
    page.locator(f"button:has-text('{label}')").first.click()
    page.wait_for_timeout(1100)


def bells_in(page, scope, target_id):
    """`scope` 안에 그 항목의 종이 몇 개 그려졌는지 — 목록이 두 곳에 겹쳐 그려도 개수로 판단합니다."""
    return page.locator(f"{scope} [data-reminder-bell='{target_id}']").count()


def run_device(browser, width, height, tag):
    suffix = "mobile" if width < 640 else "pc"

    # 1) 프로젝트 화면 — 카드 할 일 + index 카드 + 우선순위
    mock = Mock(build_fixture())
    ctx, page = open_app(browser, mock, width, height, boot_tab="projects")
    check(f"{tag} 프로젝트 카드: 알림 있는 할 일에 종",
          bells_in(page, "[data-project-card='pj-1'] [data-task-id='tk-remind']", "tk-remind") >= 1)
    check(f"{tag} 프로젝트 카드: 알림 없는 할 일엔 종 없음",
          bells_in(page, "[data-project-card='pj-1'] [data-task-id='tk-plain']", "tk-plain") == 0)
    check(f"{tag} index 카드: 알림 있는 할 일에 종",
          bells_in(page, "[data-task-id='tk-index']", "tk-index") >= 1)
    state = page.locator("[data-reminder-bell='tk-remind']").first.get_attribute("data-reminder-state")
    check(f"{tag} 아직 안 울린 알림 = pending", state == "pending", state)
    tip = page.locator("[data-reminder-bell='tk-remind']").first.get_attribute("title")
    check(f"{tag} 종 툴팁에 알림 시각", tip and "12/8" in tip and "09:00" in tip, tip)
    page.screenshot(path=f"{OUT}/01-projects-{suffix}.png", full_page=False)

    # 우선순위 사분면
    page.locator("button[aria-label='우선순위'], button:has-text('우선순위')").first.click()
    page.wait_for_timeout(900)
    check(f"{tag} 우선순위 사분면: 종",
          bells_in(page, "[data-priority-task='tk-remind']", "tk-remind") >= 1)
    page.screenshot(path=f"{OUT}/02-priority-{suffix}.png", full_page=False)

    # 2) 프로젝트 서랍 (TaskRow) — 진행 탭으로 돌아온 뒤 카드에서 엽니다.
    page.locator("button:has-text('진행')").first.click()
    page.wait_for_timeout(800)
    page.locator("button[aria-label='프로젝트 열기']").first.click()
    page.wait_for_timeout(900)
    check(f"{tag} 프로젝트 서랍: 종",
          bells_in(page, "[data-task-row='tk-remind']", "tk-remind") >= 1)
    check(f"{tag} 프로젝트 서랍: 알림 없는 줄엔 종 없음",
          bells_in(page, "[data-task-row='tk-plain']", "tk-plain") == 0)
    page.screenshot(path=f"{OUT}/03-drawer-{suffix}.png", full_page=False)
    ctx.close()

    # 3) 주간 보기 / 3일 보기
    mock = Mock(build_fixture())
    ctx, page = open_app(browser, mock, width, height, boot_tab="calendar")
    pick_view(page, "주간")
    check(f"{tag} 주간: 프로젝트 칸 할 일 종",
          bells_in(page, "[data-week-task='tk-remind']", "tk-remind") >= 1)
    check(f"{tag} 주간: 알림 없는 할 일엔 종 없음",
          bells_in(page, "[data-week-task='tk-plain']", "tk-plain") == 0)
    check(f"{tag} 주간: 여러 날 막대 종",
          bells_in(page, "[data-all-day-bar='ev-allday']", "ev-allday") >= 1)
    check(f"{tag} 주간: 하루 일정 칸 종",
          bells_in(page, "[data-week-event='ev-solo']", "ev-solo") >= 1)
    check(f"{tag} 주간: 알림 없는 일정엔 종 없음",
          bells_in(page, "[data-week-event='ev-plain']", "ev-plain") == 0)
    state = page.locator("[data-reminder-bell='ev-allday']").first.get_attribute("data-reminder-state")
    check(f"{tag} 울린 알림 = triggered", state == "triggered", state)
    page.screenshot(path=f"{OUT}/04-week-{suffix}.png", full_page=False)

    pick_view(page, "3일")
    check(f"{tag} 3일: 프로젝트 칸 할 일 종",
          bells_in(page, "[data-week-task='tk-remind']", "tk-remind") >= 1)
    check(f"{tag} 3일: 하루 일정 칸 종",
          bells_in(page, "[data-week-event='ev-solo']", "ev-solo") >= 1)
    page.screenshot(path=f"{OUT}/05-three-{suffix}.png", full_page=False)
    ctx.close()

    # 4) 일간 보기
    mock = Mock(build_fixture())
    ctx, page = open_app(browser, mock, width, height, boot_tab="calendar")
    pick_view(page, "일간")
    check(f"{tag} 일간: 할 일에 종", page.locator("[data-reminder-bell='tk-remind']").count() >= 1)
    check(f"{tag} 일간: 종일 일정에 종", page.locator("[data-reminder-bell='ev-allday']").count() >= 1)
    check(f"{tag} 일간: 시간 일정(타임라인)에 종", page.locator("[data-reminder-bell='ev-solo']").count() >= 1)
    check(f"{tag} 일간: 알림 없는 할 일엔 종 없음", page.locator("[data-reminder-bell='tk-plain']").count() == 0)
    page.screenshot(path=f"{OUT}/06-day-{suffix}.png", full_page=False)
    ctx.close()

    # 5) 월간 보기 + 날짜 서랍
    mock = Mock(build_fixture())
    ctx, page = open_app(browser, mock, width, height, boot_tab="calendar")
    pick_view(page, "월간")
    check(f"{tag} 월간: 일정 칩 종",
          bells_in(page, "[data-month-item='ev-solo']", "ev-solo") >= 1)
    check(f"{tag} 월간: 할 일 칸 종",
          bells_in(page, "[data-month-item='tk-remind']", "tk-remind") >= 1)
    check(f"{tag} 월간: 알림 없는 일정엔 종 없음",
          bells_in(page, "[data-month-item='ev-plain']", "ev-plain") == 0)
    page.screenshot(path=f"{OUT}/07-month-{suffix}.png", full_page=False)

    page.locator("[data-month-cell='2026-12-07']").first.click()
    page.wait_for_timeout(1000)
    check(f"{tag} 날짜 서랍: 할 일 종",
          bells_in(page, "[data-day-list-task='tk-remind']", "tk-remind") >= 1)
    check(f"{tag} 날짜 서랍: 일정 종",
          bells_in(page, "[data-day-list-event='ev-solo']", "ev-solo") >= 1)
    check(f"{tag} 날짜 서랍: 알림 없는 할 일엔 종 없음",
          bells_in(page, "[data-day-list-task='tk-plain']", "tk-plain") == 0)
    page.screenshot(path=f"{OUT}/08-daylist-{suffix}.png", full_page=False)
    ctx.close()

    # 6) 폰에서 레이아웃이 깨지지 않는지 — 종이 붙은 줄의 높이가 그 줄 글자 높이의 2배를 넘지 않아야 합니다.
    mock = Mock(build_fixture())
    ctx, page = open_app(browser, mock, width, height, boot_tab="projects")
    box = page.locator("[data-project-card='pj-1'] [data-task-id='tk-remind']").first.bounding_box()
    check(f"{tag} 종이 붙어도 카드 줄 높이 유지", box is not None and box["height"] <= 30,
          f"{box['height']:.1f}px" if box else "없음")
    ctx.close()


def main():
    with sync_playwright() as pw:
        browser = pw.chromium.launch(
            executable_path=CHROME,
            args=["--no-sandbox", "--font-render-hinting=none"],
            env={**os.environ, "LD_LIBRARY_PATH": LIBS},
        )
        try:
            run_device(browser, 1440, 900, "PC")
            run_device(browser, 390, 844, "모바일")
        finally:
            browser.close()

    passed = sum(1 for _, ok, _ in RESULTS if ok)
    print(f"\n{passed}/{len(RESULTS)} PASS")
    print(json.dumps([{"name": n, "ok": o, "detail": d} for n, o, d in RESULTS], ensure_ascii=False, indent=1))
    raise SystemExit(0 if passed == len(RESULTS) else 1)


if __name__ == "__main__":
    main()
