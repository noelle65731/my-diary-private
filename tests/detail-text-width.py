"""npm run build 후 python tests/detail-text-width.py 실행. Python Playwright와 Chromium 필요.
로컬 정적 빌드만 열고 API 요청은 기존 테스트 대역으로 처리한다.
"""
import os
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import sync_playwright

from detail_fixture import Mock, TODAY, base, build_fixture

DIST = Path(os.getenv("NEXT_DIST_DIR", ".next")).resolve()
ORIGIN = "http://127.0.0.1:3231"
WIDTHS = (1440, 1194, 897, 834, 390, 320)


def page_for(browser):
    data = build_fixture()
    data["calendar"][2]["cancelReason"] = "병원 방문"
    data["projects"][5].update(date=TODAY, cancelReason="일정 변경")
    data["archive"] = [base("archive-test", "링크 확인", kind="메모", date=TODAY,
                            baseDate=TODAY, rating=None, tags=[], photos=[], body="메모",
                            endDate=TODAY, endTime="14:30", link="https://example.org/" + "x"*115)]
    mock = Mock(data)

    def handle(route, request):
        if not request.url.startswith(ORIGIN + "/"):
            return route.abort()
        path = urlsplit(request.url).path
        if path.startswith("/api/"):
            return mock.handle(route, request)
        if path == "/":
            return route.fulfill(path=DIST / "server/app/index.html")
        if path.startswith("/_next/static/"):
            return route.fulfill(path=DIST / path.removeprefix("/_next/"))
        return route.abort()

    page = browser.new_page(viewport={"width": 1440, "height": 900}, locale="ko-KR",
                            timezone_id="Asia/Seoul", service_workers="block")
    page.clock.set_fixed_time("2026-11-21T03:00:00Z")
    page.route("**/*", handle)
    page.goto(ORIGIN, wait_until="domcontentloaded")
    page.wait_for_selector("button[data-tab]")
    page.set_default_timeout(5000)
    page.diary_mock = mock
    return page


def lines(locator):
    return locator.evaluate("""el => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return new Set([...range.getClientRects()].filter(r=>r.width>0)
        .map(r=>Math.round(r.top))).size;
    }""")


def verify_detail(browser, item, labels):
    page = page_for(browser)
    tab = "archive" if item == "링크 확인" else "projects"
    page.locator(f'[data-tab="{tab}"]:visible').first.click()
    page.get_by_text(item, exact=True).first.click()
    if tab == "projects":
        page.get_by_role("dialog").last.get_by_text(item, exact=True).first.click()
    def value(label):
        return page.get_by_role("button", name=label+" 수정", exact=True).locator("span").first
    value(labels[0]).wait_for()
    # 원문과 빈칸 안내 문구, 편집 후 미리보기, 실제 저장 요청을 개별 검사한다.
    for width in WIDTHS:
        page.set_viewport_size({"width": width, "height": 900})
        for scale in (15, 17.7):
            page.evaluate("""px => {
              document.documentElement.style.fontSize = px+'px';
              document.documentElement.style.setProperty('--fs',String(px/15));
            }""", scale)
            for label in labels:
                node = value(label)
                assert node.is_visible()
                box = node.bounding_box()
                assert box["x"] >= -1 and box["x"]+box["width"] <= width+1, (label, width, scale, box)
                # 한 줄 실측 폭이 칸 안에 들어갈 때만 한 줄을 요구한다.
                fits = node.evaluate("""el => {
                  const clone=el.cloneNode(true);
                  clone.style.cssText='position:absolute;white-space:pre;width:max-content;visibility:hidden';
                  el.parentElement.appendChild(clone);
                  const w=clone.getBoundingClientRect().width;
                  clone.remove();
                  return w+parseFloat(getComputedStyle(el.parentElement).paddingInlineStart)*2
                      <= el.parentElement.parentElement.parentElement.clientWidth;
                }""")
                if fits:
                    assert lines(node) == 1, (label, width, scale, node.inner_text())
                if label == "링크":
                    assert lines(node) > 1
            if item in ("동네 모임", "옷장 비우기", "견적 회신 기다리기"):
                for label in labels:
                    previous = value(label).inner_text()
                    value(label).click()
                    field = page.get_by_role("textbox", name=label+" 입력")
                    assert field.evaluate('el => el.tagName === "INPUT"')
                    placeholder = field.get_attribute("placeholder")
                    field.fill("")
                    field.press("Enter")
                    node = value(label)
                    assert node.inner_text() == placeholder and lines(node) == 1, (label,width,scale,placeholder)
                    node.click()
                    field.fill(previous)
                    field.press("Enter")
                    assert value(label).inner_text() == previous and lines(value(label)) == 1
    if item == "동네 모임":
        text = "외부 일정 변경으로 다음 달에 재예약 예정 " * 6
        value("취소 사유").click()
        field = page.get_by_role("textbox", name="취소 사유 입력")
        field.fill(text.strip())
        field.press("Enter")
        node = value("취소 사유")
        assert node.inner_text() == text.strip() and lines(node) > 1
        assert node.bounding_box()["width"] <= 320
        node.click()
        field.fill("외부 일정")
        field.press("Enter")
        page.locator("[data-detail-close]").last.click()
        for _ in range(40):
            if page.diary_mock.patches("calendar"):
                break
            page.wait_for_timeout(100)
        assert page.diary_mock.item("calendar", "ev-3")["cancelReason"] == "외부 일정"
        assert all(set(body) == {"cancelReason"} for _, _, _, body in page.diary_mock.patches("calendar"))
    print("PASS",item,labels)
    page.context.close()


def verify_week(browser):
    page = page_for(browser)
    for view in ("주간", "3일"):
        page.get_by_role("button", name=view, exact=True).first.click()
        panel = page.locator("[data-week-panel] aside")
        panel.wait_for()
        for width in (1280, 1440):
            page.set_viewport_size({"width":width,"height":900})
            assert panel.evaluate("el => el.scrollWidth <= el.clientWidth+1"), (view,width)
            for title in ("이번 주 꼭", "이번 주 목표", "주간 메모"):
                assert lines(panel.get_by_text(title,exact=True).first) == 1, (view,width,title)
        print("PASS", view, "오른쪽 패널")
    page.context.close()


if __name__ == "__main__":
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=os.getenv("CHROME"))
        verify_detail(browser, "동네 모임", ["취소 사유"])
        verify_detail(browser, "옷장 비우기", ["취소 사유"])
        verify_detail(browser, "견적 회신 기다리기", ["대기 대상", "대기 내용"])
        verify_detail(browser, "링크 확인", ["날짜", "종료일", "종료 시간", "링크"])
        verify_week(browser)
        browser.close()
