"""A52b 검증 — 다섯 테마에서 바탕이 누렇지 않은지, `긴급` 사분면이 노랗게 또렷한지 봅니다.

  BASE=http://127.0.0.1:3246 OUT=/workspace/downloads/diary-a52-fix \
    /workspace/.tools/node20/bin/node ... (서버는 .next 빌드)

찍는 것
  · 테마별 우선순위 사분면 화면(요소 캡처 + 전체 화면)
  · 테마 손잡이 화면(설정 > 색감) 미리보기
  · 수치: 바탕색, 사분면 배경/테두리, 색차(ΔE), 노랑 색상각·채도, 글자 대비
"""
import json
import os
from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE", "http://127.0.0.1:3246")
OUT = os.environ.get("OUT", "/workspace/downloads/diary-a52-fix")
TAG = os.environ.get("TAG", "after")
CHROME = "/workspace/.tools/chrome/chrome-headless-shell-linux64/chrome-headless-shell"
LIBS = "/workspace/.tools/chrome-libs"
os.makedirs(OUT, exist_ok=True)

THEMES = ["tone", "vivid", "pastel", "sage", "mono"]

MEASURE = r"""
() => {
  const rgb = (s) => { const m = s.match(/[\d.]+/g) || []; return m.slice(0,3).map(Number); };
  const lab = (c) => {
    const f = c.map(v => { const s = v/255; return s <= 0.04045 ? s/12.92 : Math.pow((s+0.055)/1.055, 2.4); });
    let x = (f[0]*0.4124 + f[1]*0.3576 + f[2]*0.1805) / 0.95047;
    let y = (f[0]*0.2126 + f[1]*0.7152 + f[2]*0.0722);
    let z = (f[0]*0.0193 + f[1]*0.1192 + f[2]*0.9505) / 1.08883;
    const g = (t) => t > 0.008856 ? Math.cbrt(t) : 7.787*t + 16/116;
    return [116*g(y) - 16, 500*(g(x)-g(y)), 200*(g(y)-g(z))];
  };
  const dE = (a, b) => { const A = lab(a), B = lab(b); return Math.sqrt((A[0]-B[0])**2 + (A[1]-B[1])**2 + (A[2]-B[2])**2); };
  const lum = (c) => { const f = c.map(v => { const s = v/255; return s <= 0.03928 ? s/12.92 : Math.pow((s+0.055)/1.055, 2.4); }); return 0.2126*f[0]+0.7152*f[1]+0.0722*f[2]; };
  const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); return (Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05); };
  const hsl = (c) => {
    const [r0,g0,b0] = c.map(v => v/255);
    const mx = Math.max(r0,g0,b0), mn = Math.min(r0,g0,b0), d = mx-mn;
    let h = 0;
    if (d) {
      if (mx === r0) h = ((g0-b0)/d) % 6; else if (mx === g0) h = (b0-r0)/d + 2; else h = (r0-g0)/d + 4;
      h *= 60; if (h < 0) h += 360;
    }
    const l = (mx+mn)/2;
    const s = d ? d / (1 - Math.abs(2*l - 1)) : 0;
    return { h: Math.round(h), s: Math.round(s*100), l: Math.round(l*100) };
  };
  const out = { theme: document.documentElement.dataset.theme };
  out.body = getComputedStyle(document.body).backgroundColor;
  out.bodyRGB = rgb(out.body);
  out.quads = {};
  for (const key of ['do','plan','delegate','later']) {
    const el = document.querySelector(`[data-quadrant="${key}"]`);
    const cs = getComputedStyle(el);
    const h = el.querySelector('h3');
    const item = el.querySelector('[data-priority-task] span.truncate');
    out.quads[key] = {
      bg: cs.backgroundColor, bgRGB: rgb(cs.backgroundColor),
      border: cs.borderTopColor, borderRGB: rgb(cs.borderTopColor),
      titleColor: getComputedStyle(h).color, titleRGB: rgb(getComputedStyle(h).color),
      itemColor: item ? getComputedStyle(item).color : null,
    };
  }
  const q = out.quads;
  const bodyC = out.bodyRGB;
  out.de = {
    urgent_vs_body: +dE(q.delegate.bgRGB, bodyC).toFixed(1),
    urgent_vs_later: +dE(q.delegate.bgRGB, q.later.bgRGB).toFixed(1),
    urgent_vs_plan: +dE(q.delegate.bgRGB, q.plan.bgRGB).toFixed(1),
    urgent_vs_do: +dE(q.delegate.bgRGB, q.do.bgRGB).toFixed(1),
    later_vs_body: +dE(q.later.bgRGB, bodyC).toFixed(1),
  };
  out.hsl = {
    body: hsl(bodyC),
    urgent: hsl(q.delegate.bgRGB),
    later: hsl(q.later.bgRGB),
    urgentBorder: hsl(q.delegate.borderRGB),
  };
  out.contrast = {
    urgentTitle: +ratio(q.delegate.titleRGB, q.delegate.bgRGB).toFixed(2),
    urgentBorder_vs_body: +ratio(q.delegate.borderRGB, bodyC).toFixed(2),
  };
  // 페이지 바탕이 따뜻한지: R-B 차이 (양수면 노란/붉은 쪽)
  out.warmth = { body: bodyC[0]-bodyC[2], paper200: (() => {
    const el = document.querySelector('[data-quadrant="later"]');
    return null;
  })() };
  return out;
}
"""


def settings_theme(page):
    page.click('button[aria-label="설정"]')
    page.wait_for_timeout(700)


with sync_playwright() as p:
    browser = p.chromium.launch(
        executable_path=CHROME,
        args=["--no-sandbox", "--disable-dev-shm-usage"],
        env={**os.environ, "LD_LIBRARY_PATH": LIBS},
    )
    report = []
    for theme in THEMES:
        ctx = browser.new_context(
            viewport={"width": 1440, "height": 900},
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
        page.wait_for_timeout(600)
        page.locator(".seg-item", has_text="우선순위").first.click()
        page.wait_for_timeout(900)

        data = page.evaluate(MEASURE)
        print(theme, json.dumps(data, ensure_ascii=False))
        report.append(data)

        # 사분면 그리드만 (상단 도구줄 제외)
        grid = page.locator('[data-priority-view] [data-quadrant="do"]').locator("xpath=..")
        grid.screenshot(path=f"{OUT}/{TAG}-{theme}-quadrants.png")
        page.screenshot(path=f"{OUT}/{TAG}-{theme}-priority.png")

        # 설정 > 색감 미리보기 (실패해도 나머지 테마는 계속)
        try:
            page.click('button[aria-label="설정"]', force=True, timeout=5000)
            page.wait_for_timeout(800)
            page.get_by_text("색감", exact=True).first.scroll_into_view_if_needed(timeout=5000)
            page.wait_for_timeout(400)
            page.screenshot(path=f"{OUT}/{TAG}-{theme}-settings.png", full_page=True)
        except Exception as exc:  # noqa: BLE001
            print("settings shot skipped:", theme, exc)

        ctx.close()

    browser.close()

with open(f"{OUT}/{TAG}-measure.json", "w") as f:
    json.dump(report, f, ensure_ascii=False, indent=2)
print("saved", OUT)
