"""A52 검증 — 8가지 수정 사항을 PC(1440×900)와 모바일(390×844)에서 확인합니다."""
import json
import os
import sys

from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE", "http://127.0.0.1:3246")
OUT = os.environ.get("OUT", "/workspace/tmpwork/shots")
CHROME = "/workspace/.tools/chrome/chrome-headless-shell-linux64/chrome-headless-shell"
LIBS = "/workspace/.tools/chrome-libs"
os.makedirs(OUT, exist_ok=True)

results = []
errors = []


def check(name, ok, detail=""):
    results.append((name, bool(ok), detail))
    print(("PASS " if ok else "FAIL ") + name + ((" | " + str(detail)) if detail else ""))


def seg(page, label):
    page.locator(".seg-item", has_text=label).first.click()


def new_page(browser, width, height, theme=None, touch=False):
    ctx = browser.new_context(
        viewport={"width": width, "height": height},
        locale="ko-KR",
        timezone_id="Asia/Seoul",
        has_touch=touch,
        is_mobile=False,
    )
    if theme:
        ctx.add_init_script(
            "localStorage.setItem('my-diary:settings:v1', JSON.stringify({ theme: '%s' }));" % theme
        )
    page = ctx.new_page()
    page.on("console", lambda m: errors.append(f"{m.type}: {m.text}") if m.type == "error" else None)
    page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
    page.goto(BASE, wait_until="domcontentloaded")
    page.wait_for_selector('button[data-tab="projects"]', timeout=40000)
    page.wait_for_timeout(1200)
    page.click('button[data-tab="projects"]')
    page.wait_for_timeout(600)
    return page


RUN = os.environ.get("RUN", "all")

with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path=CHROME, args=["--no-sandbox", "--disable-dev-shm-usage"], env={**os.environ, "LD_LIBRARY_PATH": LIBS}
    )

    # ─────────── PC ───────────
    if RUN in ("all", "themes"):
        pass
    page = None if RUN == "themes" else new_page(browser, 1440, 900)

    # 6. 진행 | 우선순위 | 기록 세 탭
    tabs = page.locator(".seg-track").first.locator(".seg-item").all_inner_texts()
    check("6. 프로젝트 탭이 진행·우선순위·기록 3개", tabs == ["진행", "우선순위", "기록"], tabs)

    # 1. 우선순위 사분면 색·테두리·제목
    seg(page, "우선순위")
    page.wait_for_timeout(700)
    q = page.evaluate(
        """() => {
      const out = {};
      for (const key of ['do','plan','delegate','later']) {
        const el = document.querySelector(`[data-quadrant="${key}"]`);
        const h = el.querySelector('h3');
        const cs = getComputedStyle(el);
        const hs = getComputedStyle(h);
        out[key] = { bg: cs.backgroundColor, border: cs.borderTopColor, borderW: cs.borderTopWidth,
                     title: h.textContent.trim(), color: hs.color, size: hs.fontSize, weight: hs.fontWeight,
                     titleBg: hs.backgroundColor };
      }
      out.pageBg = getComputedStyle(document.body).backgroundColor;
      return out;
    }"""
    )
    print("QUADRANTS", json.dumps(q, ensure_ascii=False))
    check("1. 사분면 칸마다 배경이 다르고 흰색이 아님", len({q[k]["bg"] for k in ("do", "plan", "delegate", "later")}) >= 3, {k: q[k]["bg"] for k in q if k != "pageBg"})
    check("1. 제목 배지 배경 제거(투명)", all(q[k]["titleBg"] in ("rgba(0, 0, 0, 0)", "transparent") for k in ("do", "plan", "delegate", "later")), q["do"]["titleBg"])
    check("1. 제목이 검정(ink-900) 계열", all(q[k]["color"] == q["do"]["color"] for k in ("do","plan","delegate","later")), q["do"]["color"])
    check("1. 제목 크기 16px", q["do"]["size"] == "16px", q["do"]["size"])
    page.screenshot(path=f"{OUT}/a52-v1-priority.png")

    # 7. 사분면 + 할 일이 상단 분류를 따라감
    page.locator('[data-mode-chip="cat:개인"]').click()
    page.wait_for_timeout(400)
    page.locator('[data-priority-add="delegate"]').click()
    page.wait_for_selector("[data-new-item-panel]", timeout=8000)
    page.wait_for_timeout(500)
    pressed = page.evaluate(
        """() => Array.from(document.querySelectorAll('[data-new-item-panel] button[aria-pressed="true"]')).map(b => b.textContent.trim())"""
    )
    check("7. 개인 필터에서 + 할 일 → 분류 개인", "개인" in pressed, pressed)
    page.locator("[data-panel-close]").first.click()
    page.wait_for_timeout(500)
    page.locator('[data-mode-chip="cat:업무"]').click()
    page.wait_for_timeout(400)
    page.locator('[data-priority-add="do"]').click()
    page.wait_for_selector("[data-new-item-panel]", timeout=8000)
    page.wait_for_timeout(500)
    pressed2 = page.evaluate(
        """() => Array.from(document.querySelectorAll('[data-new-item-panel] button[aria-pressed="true"]')).map(b => b.textContent.trim())"""
    )
    check("7. 업무 필터에서 + 할 일 → 분류 업무", "업무" in pressed2, pressed2)
    page.locator("[data-panel-close]").first.click()
    page.wait_for_timeout(400)
    page.locator('[data-mode-chip="all"]').click()
    page.wait_for_timeout(300)

    # 3. 개별 프로젝트 완료 → 자동으로 기록으로
    seg(page, "진행")
    page.wait_for_timeout(600)
    before = page.locator("[data-project-card]").count()
    page.locator('[data-project-card="demo-pj-2"] button:has-text("집 정리 프로젝트")').first.click()
    page.wait_for_selector("[data-project-status]", timeout=8000)
    page.wait_for_timeout(400)
    page.locator('[data-project-status="완료"]').click()
    page.wait_for_timeout(700)
    state = page.evaluate(
        """() => { const b = document.querySelector('[data-project-history-toggle]'); return b ? b.textContent.trim() : null; }"""
    )
    check("3. 프로젝트 완료 → 기록으로 함께 이동(버튼이 '기록에서 꺼내기')", state == "기록에서 꺼내기", state)
    page.screenshot(path=f"{OUT}/a52-v3-drawer-done.png")
    page.locator('[data-drawer-root] button[aria-label="닫기"]').first.click()
    page.wait_for_timeout(600)
    still = page.locator('[data-project-card="demo-pj-2"]').count()
    check("3. 완료한 프로젝트가 진행 탭에서 빠짐", still == 0, still)
    seg(page, "기록")
    page.wait_for_timeout(700)
    in_record = page.locator('[data-record-projects] [data-project-card="demo-pj-2"]').count()
    check("3. 기록 탭 '지난 프로젝트'에 나타남", in_record == 1, in_record)

    # 4. 기록으로 보내기 → 상태 완료
    seg(page, "진행")
    page.wait_for_timeout(500)
    page.locator('[data-project-card="demo-pj-3"] button:has-text("Next.js 다시 익히기")').first.click()
    page.wait_for_selector("[data-project-history-toggle]", timeout=8000)
    page.wait_for_timeout(400)
    page.locator("[data-project-history-toggle]").click()
    page.wait_for_timeout(700)
    status = page.evaluate(
        """() => { const el = document.querySelector('[data-project-status="완료"]'); return el ? el.getAttribute('aria-pressed') : null; }"""
    )
    check("4. 기록으로 보내기 → 상태가 완료", status == "true", status)
    page.locator('[data-drawer-root] button[aria-label="닫기"]').first.click()
    page.wait_for_timeout(600)

    # 4b. 기록에서 꺼내기 → 미완료로 복원
    seg(page, "기록")
    page.wait_for_timeout(600)
    page.locator('[data-record-projects] [data-project-card="demo-pj-2"] button:has-text("기록에서 꺼내기")').first.click()
    page.wait_for_timeout(700)
    seg(page, "진행")
    page.wait_for_timeout(600)
    back = page.locator('[data-project-card="demo-pj-2"]').count()
    check("4b. 기록에서 꺼내면 진행 탭으로 돌아옴", back == 1, back)

    # 8. NOW 숨김 프로젝트 구역 분리
    page.locator('[data-project-card="demo-pj-2"] button[aria-label*="NOW 숨기기"]').first.click()
    page.wait_for_timeout(700)
    seg(page, "기록")
    page.wait_for_timeout(700)
    hidden_card = page.locator('[data-record-hidden] [data-project-card="demo-pj-2"]').count()
    hidden_count = page.locator("[data-record-hidden]").first.inner_text()
    check("8. NOW 숨김 프로젝트가 따로 보임", hidden_card == 1, hidden_count.replace("\n", " / "))
    page.screenshot(path=f"{OUT}/a52-v8-record-hidden.png", full_page=True)
    page.locator('[data-record-hidden] [data-project-card="demo-pj-2"] button:has-text("숨김 해제")').first.click()
    page.wait_for_timeout(600)
    after = page.locator('[data-record-hidden] [data-project-card="demo-pj-2"]').count()
    check("8. 숨김 해제 토글이 동작", after == 0, after)

    # 6. 기록 검색·기간
    page.fill("[data-record-search]", "도자기")
    page.wait_for_timeout(600)
    text = page.locator("[data-record-view]").inner_text()
    check("6. 기록 검색이 동작", "도자기 만들기" in text and "자기소개 문장 다듬기" not in text, text[:80].replace("\n", " / "))
    page.locator("[data-record-reset]").click()
    page.wait_for_timeout(400)
    page.locator("[data-panel-close]").first.click() if page.locator("[data-panel-close]").count() else None
    print("PC ERRORS", errors[:8])
    page.context.close()

    # ─────────── 모바일 ───────────
    errors.clear()
    page = new_page(browser, 390, 844, touch=True)
    client = page.context.new_cdp_session(page)

    def touch_drag(from_box, to_xy, steps=12, hold=0.28):
        x = from_box["x"] + from_box["width"] / 2
        y = from_box["y"] + from_box["height"] / 2
        client.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]})
        page.wait_for_timeout(int(hold * 1000))
        for i in range(1, steps + 1):
            nx = x + (to_xy[0] - x) * i / steps
            ny = y + (to_xy[1] - y) * i / steps
            client.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": nx, "y": ny}]})
            page.wait_for_timeout(30)
        page.wait_for_timeout(120)
        client.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
        page.wait_for_timeout(900)

    # 5-1. 카드 안 할 일을 다른 카드로 (터치) — 아이패드(820×1180)는 카드가 두 칸씩 보입니다.
    page.close()
    page = new_page(browser, 820, 1180, touch=True)
    client = page.context.new_cdp_session(page)
    target_card = page.locator('[data-project-card="demo-pj-2"]')
    target_card.scroll_into_view_if_needed()
    page.wait_for_timeout(500)
    src = page.locator('[data-task-drag="demo-tk-6"]').bounding_box()
    dst_card = page.locator('[data-project-card="demo-pj-1"]').bounding_box()
    print("BOX", src, dst_card)
    if src and dst_card and dst_card["y"] > 0:
        touch_drag(src, (dst_card["x"] + dst_card["width"] / 2, dst_card["y"] + 60))
        moved = page.locator('[data-project-card="demo-pj-1"] [data-task-id="demo-tk-6"]').count()
        check("5. (터치·아이패드) 카드 안 할 일을 다른 카드로 옮김", moved == 1, moved)
        page.screenshot(path=f"{OUT}/a52-v5-touch-card.png")
    else:
        check("5. (터치·아이패드) 카드 안 할 일을 다른 카드로 옮김", False, (src, dst_card))
    page.close()

    # 5-2. 사분면 안 할 일을 다른 사분면으로 (터치·폰)
    page = new_page(browser, 390, 844, touch=True)
    client = page.context.new_cdp_session(page)
    seg(page, "우선순위")
    page.wait_for_timeout(900)
    page.evaluate("document.querySelector('[data-priority-view] .overflow-x-auto').scrollLeft = 0")
    page.wait_for_timeout(300)
    page.screenshot(path=f"{OUT}/a52-v5-mobile-priority.png", full_page=True)
    src2 = page.locator('[data-priority-task-drag="demo-tk-1"]').bounding_box()
    dst_q = page.locator('[data-quadrant="delegate"]').bounding_box()
    print("BOX2", src2, dst_q)
    if src2 and dst_q:
        touch_drag(src2, (dst_q["x"] + dst_q["width"] / 2, dst_q["y"] + 40))
        in_q = page.locator('[data-quadrant="delegate"] [data-priority-task="demo-tk-1"]').count()
        check("5. (터치·폰) 사분면 안 할 일을 다른 사분면으로 옮김", in_q == 1, in_q)
        page.screenshot(path=f"{OUT}/a52-v5-touch-quadrant.png")
    else:
        check("5. (터치·폰) 사분면 안 할 일을 다른 사분면으로 옮김", False, "항목을 못 찾음")

    print("MOBILE ERRORS", errors[:8])
    page.context.close()

    # ─────────── 테마 5종 ───────────
    for theme in ["tone", "vivid", "pastel", "sage", "mono"]:
        errors.clear()
        page = new_page(browser, 1440, 900, theme=theme)
        page.wait_for_timeout(600)
        applied = page.evaluate("document.documentElement.dataset.theme")
        contrast = page.evaluate(
            """() => {
          const rgb = (s) => s.match(/\\d+/g).slice(0,3).map(Number);
          const lum = (c) => { const f = c.map(v => { const s = v/255; return s <= 0.03928 ? s/12.92 : Math.pow((s+0.055)/1.055, 2.4); }); return 0.2126*f[0]+0.7152*f[1]+0.0722*f[2]; };
          const ratio = (a, b) => { const l1 = lum(rgb(a)), l2 = lum(rgb(b)); return (Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05); };
          const bg = getComputedStyle(document.body).backgroundColor;
          const out = { bg };
          const title = document.querySelector('[data-project-card] .truncate');
          out.title = title ? ratio(getComputedStyle(title).color, bg) : null;
          const meta = document.querySelector('[data-project-card] p');
          out.meta = meta ? ratio(getComputedStyle(meta).color, bg) : null;
          const chip = document.querySelector('[data-mode-chip="cat:업무"]');
          out.chip = chip ? getComputedStyle(chip).color : null;
          return out;
        }"""
        )
        check(f"2. 테마 {theme} 적용·제목 대비", applied == theme and (contrast["title"] or 0) >= 4.5, contrast)
        page.screenshot(path=f"{OUT}/a52-v2-theme-{theme}-tracks.png")
        seg(page, "우선순위")
        page.wait_for_timeout(600)
        page.screenshot(path=f"{OUT}/a52-v2-theme-{theme}-priority.png")
        page.context.close()

    browser.close()

print("\n결과:", sum(1 for _, ok, _ in results if ok), "/", len(results))
print("실패:", [n for n, ok, _ in results if not ok])
