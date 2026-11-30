"""A55 검증 — 분류 색깔·일정 색 팔레트가 테마별 9색(--pal-1~9)으로 통일됐는지 봅니다.

  NEXT_DIST_DIR=.next-a55 PORT=3251 tests/run-with-server.sh tests/a55-category-colors.py

확인하는 것
  · 테마의 `--pal-1`~`--pal-9` 값이 기대한 9색인지 (tone·vivid)
  · 설정 → 캘린더 → `분류 색깔` 팔레트가 그 테마의 9색 원색 동그라미인지 (기본색 동그라미 제외)
  · 캘린더 상단 필터 줄의 팔레트 버튼 → 팝오버가 열리고, 9색이 테마 값과 같은지
  · 분류 색을 바꾸면 캘린더 일정이 그 테마의 원색/진한 같은 색으로 즉시 바뀌는지,
    고른 뒤에도 팝오버가 열려 있는지, localStorage 에 저장되는지
  · 개별 일정 색 팔레트(EventEditor)도 같은 9색인지
  · 390px 폰에서 팝오버가 가로로 넘치지 않는지
화면은 /workspace/downloads/diary-cat-9color/ 에 저장합니다.
"""
import json
import os

from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE", "http://127.0.0.1:3251")
OUT = os.environ.get("OUT", "/workspace/downloads/diary-cat-9color")
CHROME = "/workspace/.tools/chrome/chrome-headless-shell-linux64/chrome-headless-shell"
LIBS = "/workspace/.tools/chrome-libs"
os.makedirs(OUT, exist_ok=True)

# 테마별 --pal-1 ~ --pal-9 (globals.css 와 같아야 합니다)
PAL = {
    "tone": ["#0F3B59", "#7D929E", "#DBD4CC", "#DBA12C", "#3E251E", "#B86B4B", "#5C7672", "#C4B39D", "#8B6F78"],
    "vivid": ["#FFCA26", "#F86015", "#D42518", "#19532B", "#9ABC04", "#F3E8CC", "#1D63B8", "#169C98", "#D9387A"],
}

HEX = r"""
  const toHex = (color) => {
    const m = String(color || '').match(/[\d.]+/g);
    if (!m) return null;
    const [r, g, b, a] = m.map(Number);
    if (a !== undefined && a < 0.99) return null;   // 반투명은 원색이 아님
    return '#' + [r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase();
  };
  const cssVar = (name) => String(getComputedStyle(document.documentElement).getPropertyValue(name)).trim().toUpperCase();
"""

READ_SWATCHES = (
    "() => {"
    + HEX
    + r"""
  return [...document.querySelectorAll('[data-category-colors] [data-category-color^="업무:"]')].map((el) => ({
    key: el.dataset.categoryColor.split(':')[1],
    bg: toHex(getComputedStyle(el).backgroundColor),
    size: +(el.getBoundingClientRect().width.toFixed(1)),
  }));
}
"""
)

READ_POPOVER = (
    "() => {"
    + HEX
    + r"""
  const rows = [...document.querySelectorAll('[data-category-palette-panel] li')].map((li) => ({
    name: li.querySelector('span')?.textContent?.trim(),
    colors: [...li.querySelectorAll('[data-category-palette-color]')].map((el) => ({
      key: el.dataset.categoryPaletteColor.split(':')[1],
      bg: toHex(getComputedStyle(el).backgroundColor),
      pressed: el.getAttribute('aria-pressed'),
    })),
    reset: !!li.querySelector('[data-category-palette-reset]'),
  }));
  return {
    rows,
    pal: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => cssVar('--pal-' + n)),
    palText: [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => cssVar('--pal-' + n + '-text')),
  };
}
"""
)

PAINT = (
    "() => {"
    + HEX
    + r"""
  const pal = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => cssVar('--pal-' + n));
  const palText = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => cssVar('--pal-' + n + '-text'));
  const spanBgs = [...document.querySelectorAll('[data-month-span]')].map((el) => toHex(getComputedStyle(el).backgroundColor));
  const itemText = [...document.querySelectorAll('[data-month-item]')].map((el) => toHex(getComputedStyle(el).color));
  const hits = pal.map((hex, i) => ({
    slot: i + 1,
    spans: spanBgs.filter((c) => c === hex).length,
    items: itemText.filter((c) => c === palText[i]).length,
  }));
  return { pal, spanBgs, itemText, hits };
}
"""
)

READ_EVENT_COLORS = (
    "() => {"
    + HEX
    + r"""
  return [...document.querySelectorAll('[data-event-color]')].map((el) => ({
    key: el.dataset.eventColor,
    bg: toHex(getComputedStyle(el).backgroundColor),
  }));
}
"""
)

OVERFLOW = "() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth })"

# 업무 분류 기본 글자색으로 칠해진 일정 → 색을 바꾼 뒤 같은 일정이 pal-4 글자색이 되는지
WORK_ITEMS = (
    "() => {"
    + HEX
    + r"""
  const base = cssVar('--cat-work-text');
  return [...document.querySelectorAll('[data-month-item]')]
    .filter((el) => toHex(getComputedStyle(el).color) === base)
    .map((el) => el.dataset.monthItem);
}
"""
)

COLORS_OF = (
    "(ids) => {"
    + HEX
    + r"""
  const pal4 = cssVar('--pal-4-text');
  return ids.map((id) => {
    const el = document.querySelector(`[data-month-item="${id}"]`);
    return { id, color: el ? toHex(getComputedStyle(el).color) : null, isPal4: el ? toHex(getComputedStyle(el).color) === pal4 : false };
  });
}
"""
)


def open_app(browser, theme, width, height, scale=2):
    ctx = browser.new_context(
        viewport={"width": width, "height": height},
        locale="ko-KR",
        timezone_id="Asia/Seoul",
        device_scale_factor=scale,
    )
    ctx.add_init_script("localStorage.setItem('my-diary:settings:v1', JSON.stringify({ theme: '%s' }));" % theme)
    page = ctx.new_page()
    page.goto(BASE, wait_until="domcontentloaded")
    page.wait_for_selector('button[data-tab="calendar"]', timeout=60000)
    page.wait_for_timeout(1500)
    return ctx, page


def open_chrome(page):
    """상단 메뉴(나의 다이어리·검색·휴지통·설정)는 위 가장자리에 마우스를 올리면 내려옵니다."""
    page.mouse.move(700, 420)
    page.wait_for_timeout(120)
    page.mouse.move(700, 1, steps=6)
    page.wait_for_timeout(700)


def open_settings(page):
    open_chrome(page)
    page.locator('button[aria-label="설정"]').click()


def month_view(page):
    page.click('button[data-tab="calendar"]')
    page.wait_for_timeout(1000)
    page.locator('[data-view-switch] button[aria-label="월간"]').first.click()
    page.wait_for_timeout(1500)


def open_event_editor(page):
    """월간 칸의 일정을 눌러 하루 목록을 열고, 그 안의 일정을 눌러 편집기를 엽니다."""
    item = page.locator('[data-month-item]').first
    item.click()
    page.wait_for_selector('[data-day-list]', timeout=10000)
    page.wait_for_timeout(600)
    page.locator('[data-day-list-event]').first.click()
    page.wait_for_selector('[data-event-color]', timeout=10000)
    page.wait_for_timeout(500)


def main() -> None:
    problems = []
    report = {}

    with sync_playwright() as p:
        browser = p.chromium.launch(
            executable_path=CHROME,
            args=["--no-sandbox", "--disable-dev-shm-usage"],
            env={**os.environ, "LD_LIBRARY_PATH": LIBS},
        )

        for theme in ("tone", "vivid"):
            want = PAL[theme]
            ctx, page = open_app(browser, theme, 1440, 980)

            # ── 1. 테마의 --pal 값
            css = page.evaluate(
                "() => { const cs = getComputedStyle(document.documentElement);"
                " return [1,2,3,4,5,6,7,8,9].map((n) => String(cs.getPropertyValue('--pal-' + n)).trim().toUpperCase()); }"
            )
            report[f"{theme}-css"] = css
            if css != want:
                problems.append(f"{theme} --pal-1~9 {css} != {want}")

            # ── 2. 설정 → 캘린더 → 분류 색깔 팔레트
            open_settings(page)
            page.wait_for_selector('[role="dialog"]', timeout=20000)
            page.wait_for_timeout(600)
            page.locator('[role="dialog"] button', has_text="캘린더").first.click()
            page.wait_for_selector('[data-category-colors]', timeout=20000)
            page.wait_for_timeout(600)
            page.locator('[data-category-colors]').scroll_into_view_if_needed()
            page.wait_for_timeout(300)
            page.screenshot(path=f"{OUT}/{theme}-settings-full.png")
            page.locator('[data-category-colors]').screenshot(path=f"{OUT}/{theme}-settings-category.png")
            swatches = page.evaluate(READ_SWATCHES)
            report[f"{theme}-settings"] = swatches
            picked = [row for row in swatches if row["key"] != "default"]
            got = [row["bg"] for row in picked]
            if got != want:
                problems.append(f"{theme} 설정 팔레트 {got} != {want}")
            sizes = sorted({row["size"] for row in swatches})
            if len(sizes) != 1 or not (16 <= sizes[0] <= 20):
                problems.append(f"{theme} 설정 동그라미 크기 {sizes} (같은 크기 16~20px 이어야 함)")

            page.keyboard.press("Escape")
            page.wait_for_timeout(500)

            # ── 3. 캘린더 상단 팔레트 팝오버
            month_view(page)
            before = page.evaluate(PAINT)
            work_items = page.evaluate(WORK_ITEMS)
            report[f"{theme}-before"] = {
                "hits": before["hits"][3],
                "spans": len(before["spanBgs"]),
                "workItems": len(work_items),
            }
            if not work_items:
                problems.append(f"{theme} 업무 기본색 일정을 찾지 못해 반영을 확인할 수 없음")
            page.click('[data-category-palette-toggle]')
            page.wait_for_selector('[data-category-palette-panel]', timeout=10000)
            page.wait_for_timeout(400)
            page.screenshot(path=f"{OUT}/{theme}-calendar-popover.png")
            page.locator('[data-category-palette-panel]').screenshot(path=f"{OUT}/{theme}-popover-panel.png")
            pop = page.evaluate(READ_POPOVER)
            report[f"{theme}-popover"] = pop
            if pop["pal"] != want:
                problems.append(f"{theme} 팝오버 CSS 변수 {pop['pal']} != {want}")
            if len(pop["rows"]) < 3:
                problems.append(f"{theme} 팝오버 분류 줄이 {len(pop['rows'])}개뿐")
            for row in pop["rows"]:
                row_colors = [c["bg"] for c in row["colors"]]
                if row_colors != want:
                    problems.append(f"{theme} 팝오버 {row['name']} 색 {row_colors} != {want}")
                if not row["reset"]:
                    problems.append(f"{theme} 팝오버 {row['name']} 에 기본색으로 버튼 없음")

            # 업무 → 색 4 로 바꾸고 캘린더 반영 확인
            page.click('[data-category-palette-color="업무:c4"]')
            page.wait_for_timeout(1200)
            page.screenshot(path=f"{OUT}/{theme}-calendar-after.png")
            after = page.evaluate(PAINT)
            after_work = page.evaluate(COLORS_OF, work_items)
            report[f"{theme}-after"] = {
                "hits4": after["hits"][3],
                "spans": after["spanBgs"][:8],
                "items": after["itemText"][:8],
                "workItems": after_work,
            }
            if not all(row["isPal4"] for row in after_work):
                problems.append(f"{theme} 업무 일정이 색 4 글자색으로 바뀌지 않음 {after_work}")
            painted = after["hits"][3]["spans"] + after["hits"][3]["items"]
            if painted == 0:
                problems.append(f"{theme} 업무를 색 4({want[3]})로 바꿨는데 그 색으로 칠해진 일정이 없음")
            still_open = page.locator('[data-category-palette-panel]').count()
            if still_open == 0:
                problems.append(f"{theme} 색을 고른 뒤 팝오버가 닫힘")
            stored = page.evaluate("() => window.localStorage.getItem('my-diary:category-colors:v1')")
            report[f"{theme}-stored"] = stored
            if not stored or '"업무":"c4"' not in stored.replace(" ", ""):
                problems.append(f"{theme} 고른 색이 저장되지 않음: {stored}")
            page.keyboard.press("Escape")
            page.wait_for_timeout(400)

            # ── 4. 개별 일정 색 팔레트 (EventEditor)
            open_event_editor(page)
            editor = page.evaluate(READ_EVENT_COLORS)
            report[f"{theme}-editor"] = editor
            got_editor = [row["bg"] for row in editor if row["key"] != "default"]
            if got_editor != want:
                problems.append(f"{theme} 일정 색 팔레트 {got_editor} != {want}")
            page.screenshot(path=f"{OUT}/{theme}-event-editor.png")
            ctx.close()

        # ── 5. 390px 폰: 팝오버가 가로로 넘치지 않는지
        ctx, page = open_app(browser, "tone", 390, 844, scale=2)
        month_view(page)
        page.click('[data-category-palette-toggle]')
        page.wait_for_selector('[data-category-palette-panel]', timeout=10000)
        page.wait_for_timeout(500)
        page.screenshot(path=f"{OUT}/mobile-calendar-popover.png")
        page.locator('[data-category-palette-panel]').screenshot(path=f"{OUT}/mobile-popover-panel.png")
        size = page.evaluate(OVERFLOW)
        box = page.locator('[data-category-palette-panel]').bounding_box()
        mobile_rows = page.evaluate(READ_POPOVER)["rows"]
        report["mobile"] = {"page": size, "panel": box, "rows": len(mobile_rows)}
        if size["scrollWidth"] > size["innerWidth"] + 1:
            problems.append(f"390px 에서 가로 스크롤 생김 {size}")
        if box and (box["x"] < 0 or box["x"] + box["width"] > size["innerWidth"] + 1):
            problems.append(f"390px 에서 팝오버가 화면 밖으로 나감 {box} / {size}")
        page.click('[data-category-palette-color="공부:c9"]')
        page.wait_for_timeout(1000)
        page.screenshot(path=f"{OUT}/mobile-calendar-after.png")
        size2 = page.evaluate(OVERFLOW)
        report["mobile-after"] = size2
        if size2["scrollWidth"] > size2["innerWidth"] + 1:
            problems.append(f"390px 색을 고른 뒤 가로 스크롤 생김 {size2}")
        if page.locator('[data-category-palette-panel]').count() == 0:
            problems.append("390px 에서 색을 고른 뒤 팝오버가 닫힘")
        ctx.close()
        browser.close()

    print(json.dumps(report, ensure_ascii=False, indent=1))
    if problems:
        print("PROBLEMS:")
        for row in problems:
            print(" -", row)
    else:
        print("OK — 설정·일정 색 팔레트가 테마 9색과 같고, 캘린더 팝오버 반영·390px 배치 모두 정상입니다.")
    print("saved", OUT)


if __name__ == "__main__":
    main()
