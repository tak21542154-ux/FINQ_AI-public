#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""홈페이지(finqai.php) 섹션 B-roll 캡처 — 공개 페이지 전용, 로그인·실계좌 없음.

사용: python -X utf8 capture_broll.py <클립ID> <섹션 id> [스크롤 초] [스크롤 중 클릭할 CSS 선택자]
예  : python -X utf8 capture_broll.py C1 security 8 "#security details.sec-how summary"

산출(assets/<클립ID>/, git 제외): <섹션>_scroll.webm(1080x1920 스크롤 녹화) + <섹션>_NN.png(정지컷)
"""
from __future__ import annotations

import json
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

URL = "https://한국ai투자센터.com/finqai.php"
W, H = 1080, 1920
HERE = Path(__file__).resolve().parent


def main(argv: list[str]) -> int:
    if len(argv) < 2:
        print(__doc__)
        return 2
    clip, section = argv[0], argv[1]
    secs = float(argv[2]) if len(argv) > 2 else 8.0
    click_sel = argv[3] if len(argv) > 3 else None  # 스크롤 중간에 눌러 펼칠 요소(공개 UI 토글)
    out = HERE / "assets" / clip
    out.mkdir(parents=True, exist_ok=True)
    tmp = out / "_rec"

    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx = browser.new_context(
            viewport={"width": W, "height": H},
            device_scale_factor=1,
            record_video_dir=str(tmp),
            record_video_size={"width": W, "height": H},
        )
        t0 = time.monotonic()  # webm 은 페이지 생성 시점부터 녹화된다 → 스크롤 시작 오프셋 기록용
        page = ctx.new_page()
        page.goto(URL, wait_until="networkidle")
        sel = f"#{section}"
        page.wait_for_selector(sel)
        # 페이지 CSS 가 smooth 스크롤이면 scrollTo 가 애니메이션이라 캡처 시점이 어긋난다 → instant 강제
        page.add_style_tag(content="html{scroll-behavior:auto !important}")
        info = page.evaluate(
            """(sel) => {
                const el = document.querySelector(sel);
                const top = el.getBoundingClientRect().top + window.scrollY;
                return {top, height: el.offsetHeight};
            }""",
            sel,
        )
        start = max(info["top"] - 90, 0)  # 고정 헤더(약 64px) 아래로 섹션 제목이 보이게
        travel = max(info["height"] - H + 90, 300)  # 섹션이 뷰포트보다 짧아도 완만한 이동량은 확보
        page.evaluate("(y) => window.scrollTo({top: y, behavior: 'instant'})", start)
        page.wait_for_timeout(800)
        page.screenshot(path=str(out / f"{section}_00.png"))
        # 스크린샷·왕복 호출이 녹화 프레임을 끊지 않도록 스크롤은 페이지 안에서 시간 기반으로 한 번에 돌린다
        t_scroll = time.monotonic() - t0
        page.evaluate(
            """([y0, dy, ms, sel]) => new Promise((res) => {
                const t = performance.now();
                let clicked = !sel;
                const tick = (now) => {
                    const k = Math.min((now - t) / ms, 1);
                    window.scrollTo({top: y0 + dy * k, behavior: 'instant'});
                    if (!clicked && k >= 0.4) { document.querySelector(sel).click(); clicked = true; }
                    k < 1 ? requestAnimationFrame(tick) : res();
                };
                requestAnimationFrame(tick);
            })""",
            [start, travel, secs * 1000, click_sel],
        )
        page.wait_for_timeout(500)
        page.screenshot(path=str(out / f"{section}_end.png"))
        video = page.video
        ctx.close()  # 컨텍스트를 닫아야 webm 이 디스크에 확정된다
        video.save_as(str(out / f"{section}_scroll.webm"))
        browser.close()
    (out / f"{section}_scroll.json").write_text(
        json.dumps({"start_sec": round(t_scroll, 2), "secs": secs}), encoding="utf-8"
    )

    for f in tmp.glob("*"):
        f.unlink()
    tmp.rmdir()
    print(f"saved -> {out}  (section height={info['height']}px, travel={travel}px)")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
