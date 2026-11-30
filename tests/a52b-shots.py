"""A52b-2 — 다른 탭(진행·캘린더·아카이브)과 설정 화면을 테마별로 찍습니다."""
import os
from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE", "http://127.0.0.1:3251")
OUT = os.environ.get("OUT", "/workspace/downloads/diary-a52-fix")
CHROME = "/workspace/.tools/chrome/chrome-headless-shell-linux64/chrome-headless-shell"
LIBS = "/workspace/.tools/chrome-libs"
os.makedirs(OUT, exist_ok=True)

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox", "--disable-dev-shm-usage"],
                          env={**os.environ, "LD_LIBRARY_PATH": LIBS})
    for theme in ["tone", "vivid", "pastel", "sage", "mono"]:
        ctx = b.new_context(viewport={"width": 1440, "height": 900}, locale="ko-KR", timezone_id="Asia/Seoul",
                            device_scale_factor=2)
        ctx.add_init_script("localStorage.setItem('my-diary:settings:v1', JSON.stringify({ theme: '%s' }));" % theme)
        page = ctx.new_page()
        page.goto(BASE, wait_until="domcontentloaded")
        page.wait_for_selector('button[data-tab="projects"]', timeout=40000)
        page.wait_for_timeout(1200)
        page.click('button[data-tab="projects"]')
        page.wait_for_timeout(800)
        page.screenshot(path=f"{OUT}/v2-{theme}-tracks.png")

        page.click('button[data-tab="calendar"]')
        page.wait_for_timeout(1200)
        page.screenshot(path=f"{OUT}/v2-{theme}-calendar.png")

        page.click('button[data-tab="archive"]')
        page.wait_for_timeout(1200)
        page.screenshot(path=f"{OUT}/v2-{theme}-archive.png")

        # 설정 — 버튼 위치를 찍어 봅니다
        box = page.evaluate("""() => { const b = document.querySelector('button[aria-label="설정"]');
            if (!b) return null; const r = b.getBoundingClientRect(); return {x:r.x,y:r.y,w:r.width,h:r.height,vis:getComputedStyle(b).visibility, disp:getComputedStyle(b).display}; }""")
        print("settings button", theme, box)
        try:
            page.evaluate("document.querySelector('button[aria-label=\"설정\"]').click()")
            page.wait_for_timeout(900)
            page.screenshot(path=f"{OUT}/v2-{theme}-settings.png")
        except Exception as exc:  # noqa: BLE001
            print("settings fail", theme, str(exc)[:120])
        ctx.close()
    b.close()
print("done")
