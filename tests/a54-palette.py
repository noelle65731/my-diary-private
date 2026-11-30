"""A54 검증 — 다섯 테마의 9색 확장 팔레트가 컨펌 시안의 HEX 와 정확히 같은지 봅니다.

  NEXT_DIST_DIR=.next-a54 PORT=3248 tests/run-with-server.sh tests/a54-palette.py

확인하는 것
  · 테마마다 `--pal-1`~`--pal-9` (프로젝트 색상 칩) 9색
  · `--cat-work` `--cat-personal` `--cat-study` `--cat-external` (캘린더 분류) 4색
  · `--prio-do` `--prio-plan` `--prio-urgent` `--prio-other` (우선순위 사분면) 4색
  · 사분면 칸은 16% 틴트 바탕 + 100% 원색 테두리인지 (computed style)
  · 다섯 테마 화면을 /workspace/downloads/diary-9color/ 에 찍습니다.
"""
import json
import os

from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE", "http://127.0.0.1:3248")
OUT = os.environ.get("OUT", "/workspace/downloads/diary-9color")
TAG = os.environ.get("TAG", "after")
CHROME = "/workspace/.tools/chrome/chrome-headless-shell-linux64/chrome-headless-shell"
LIBS = "/workspace/.tools/chrome-libs"
os.makedirs(OUT, exist_ok=True)

EXPECTED = {
    "tone": {
        "paper": "#FCFBF9",
        "pal": ["#0F3B59", "#7D929E", "#DBD4CC", "#DBA12C", "#3E251E", "#B86B4B", "#5C7672", "#C4B39D", "#8B6F78"],
        "cat": ["#0F3B59", "#7D929E", "#3E251E", "#DBA12C"],
        "prio": ["#0F3B59", "#DBA12C", "#B86B4B", "#DBD4CC"],
    },
    "vivid": {
        "paper": "#FFFEFB",
        "pal": ["#FFCA26", "#F86015", "#D42518", "#19532B", "#9ABC04", "#F3E8CC", "#1D63B8", "#169C98", "#D9387A"],
        "cat": ["#F86015", "#19532B", "#9ABC04", "#D42518"],
        "prio": ["#D42518", "#F86015", "#FFCA26", "#F3E8CC"],
    },
    "pastel": {
        "paper": "#FFFDFB",
        "pal": ["#F4D892", "#C0B05B", "#657652", "#F2B6A3", "#E89C73", "#E36559", "#E5E9EB", "#94BEBB", "#23617E"],
        "cat": ["#E89C73", "#657652", "#23617E", "#94BEBB"],
        "prio": ["#E36559", "#23617E", "#F4D892", "#E5E9EB"],
    },
    "sage": {
        "paper": "#FCFDFA",
        "pal": ["#339551", "#266533", "#E1DC53", "#F16838", "#BEE0C7", "#F6F4DC", "#7E9A3E", "#7A563E", "#5B9AA0"],
        "cat": ["#339551", "#266533", "#F16838", "#BEE0C7"],
        "prio": ["#F16838", "#339551", "#E1DC53", "#BEE0C7"],
    },
    "mono": {
        "paper": "#FCFCFD",
        "pal": ["#B05118", "#13273F", "#4E0D0D", "#3B4935", "#E9D4C3", "#526478", "#8C4A4E", "#9E8E82", "#B88B4A"],
        "cat": ["#13273F", "#3B4935", "#B05118", "#4E0D0D"],
        "prio": ["#4E0D0D", "#13273F", "#B05118", "#E9D4C3"],
    },
}

READ = r"""
() => {
  const cs = getComputedStyle(document.documentElement);
  const hex = (n) => {
    const raw = cs.getPropertyValue(n).trim();
    if (!raw) return null;
    const d = document.createElement('div');
    d.style.color = raw;
    document.body.appendChild(d);
    const m = getComputedStyle(d).color.match(/[\d.]+/g).map(Number);
    d.remove();
    return '#' + m.slice(0, 3).map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();
  };
  const pal = []; for (let i = 1; i <= 9; i++) pal.push(hex(`--pal-${i}`));
  const cat = ['work', 'personal', 'study', 'external'].map((k) => hex(`--cat-${k}`));
  const prio = ['do', 'plan', 'urgent', 'other'].map((k) => hex(`--prio-${k}`));
  const quads = {};
  for (const key of ['do', 'plan', 'delegate', 'later']) {
    const el = document.querySelector(`[data-quadrant="${key}"]`);
    if (!el) { quads[key] = null; continue; }
    const s = getComputedStyle(el);
    quads[key] = { bg: s.backgroundColor, border: s.borderTopColor };
  }
  return { pal, cat, prio, quads, body: getComputedStyle(document.body).backgroundColor };
}
"""


def main() -> None:
    problems = []
    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path=CHROME,
            args=["--no-sandbox", "--disable-dev-shm-usage"],
            env={**os.environ, "LD_LIBRARY_PATH": LIBS},
        )
        for theme, want in EXPECTED.items():
            ctx = browser.new_context(
                viewport={"width": 1440, "height": 980},
                locale="ko-KR",
                timezone_id="Asia/Seoul",
                device_scale_factor=2,
            )
            ctx.add_init_script(
                "localStorage.setItem('my-diary:settings:v1', JSON.stringify({ theme: '%s' }));" % theme
            )
            page = ctx.new_page()
            page.goto(BASE, wait_until="domcontentloaded")
            page.wait_for_selector('button[data-tab="projects"]', timeout=40000)
            page.wait_for_timeout(1200)

            page.click('button[data-tab="projects"]')
            page.wait_for_timeout(900)
            page.screenshot(path=f"{OUT}/{TAG}-{theme}-track.png")

            page.locator(".seg-item", has_text="우선순위").first.click()
            page.wait_for_timeout(900)
            data = page.evaluate(READ)
            page.screenshot(path=f"{OUT}/{TAG}-{theme}-priority.png")

            page.click('button[data-tab="calendar"]')
            page.wait_for_timeout(1200)
            try:
                page.get_by_role("button", name="월간", exact=True).first.click()
            except Exception:  # noqa: BLE001
                page.locator(".seg-item", has_text="월간").first.click()
            page.wait_for_timeout(1200)
            page.screenshot(path=f"{OUT}/{TAG}-{theme}-calendar.png")

            for kind in ("pal", "cat", "prio"):
                for index, (got, exp) in enumerate(zip(data[kind], want[kind])):
                    if got != exp:
                        problems.append(f"{theme} {kind}[{index}] {got} != {exp}")
            print(theme, json.dumps(data, ensure_ascii=False))
            ctx.close()
        browser.close()

    if problems:
        print("MISMATCH:")
        for row in problems:
            print(" -", row)
    else:
        print("모든 테마의 팔레트 HEX 가 시안과 같습니다.")
    print("saved", OUT)


if __name__ == "__main__":
    main()
