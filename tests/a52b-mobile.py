"""A52b-3 — 폰(390×844)에서 프로젝트 진행·우선순위 화면을 찍습니다."""
import os
from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE", "http://127.0.0.1:3251")
OUT = "/workspace/downloads/diary-a52-fix"
CHROME = "/workspace/.tools/chrome/chrome-headless-shell-linux64/chrome-headless-shell"
LIBS = "/workspace/.tools/chrome-libs"

with sync_playwright() as p:
    b = p.chromium.launch(executable_path=CHROME, args=["--no-sandbox", "--disable-dev-shm-usage"],
                          env={**os.environ, "LD_LIBRARY_PATH": LIBS})
    for theme in ["tone", "vivid"]:
        ctx = b.new_context(viewport={"width": 390, "height": 844}, locale="ko-KR", timezone_id="Asia/Seoul",
                            device_scale_factor=2, has_touch=True, is_mobile=True)
        ctx.add_init_script("localStorage.setItem('my-diary:settings:v1', JSON.stringify({ theme: '%s' }));" % theme)
        page = ctx.new_page()
        page.goto(BASE, wait_until="domcontentloaded")
        page.wait_for_selector('button[data-tab="projects"]', timeout=40000)
        page.wait_for_timeout(1200)
        page.click('button[data-tab="projects"]')
        page.wait_for_timeout(700)
        page.screenshot(path=f"{OUT}/v2-{theme}-mobile-tracks.png", full_page=True)
        page.locator(".seg-item", has_text="우선순위").first.click()
        page.wait_for_timeout(900)
        page.screenshot(path=f"{OUT}/v2-{theme}-mobile-priority.png", full_page=True)
        ctx.close()
    b.close()
print("done")
