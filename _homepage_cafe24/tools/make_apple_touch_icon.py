#!/usr/bin/env python3
"""make_apple_touch_icon.py — 핀큐AI 홈 화면 아이콘(apple-touch-icon) 생성.

왜: images/apple-touch-icon.png 가 이미 레포에 있었는데, 홈페이지의 어떤
    .php 페이지도 <link rel="apple-touch-icon"> 로 불러오지 않고 있었다
    (전수 grep 확인). 그 파일 자체도 finqai.php의 브랜드 크림슨(#e94560)이
    아니라 파란 배경이었다(finqai.php의 모든 favicon·CSS --brand 변수는
    #e94560 하나뿐, 이 페이지 안에 파란 계열 참조 0건 — 사이트 전체에는
    구글 로그인 아이콘(trial.php)·관리자 내부 도구(adm/)의 브랜드와 무관한
    파란색이 따로 있으나 둘 다 이 아이콘과 무관). 이 스크립트는 finqai.php
    인라인 SVG 파비콘과 같은 모양(둥근 사각형 + 흰 이탤릭 볼드 α, Georgia)을
    그대로 180x180 PNG로 다시 만든다.

사용:  python _homepage_cafe24/tools/make_apple_touch_icon.py
결과:  _homepage_cafe24/images/apple-touch-icon.png (180x180, 덮어씀)
"""
from __future__ import annotations
import os, sys
from PIL import Image, ImageDraw, ImageFont

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:
    pass

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT_DIR = os.path.join(ROOT, "_homepage_cafe24", "images")
OUT = os.path.join(OUT_DIR, "apple-touch-icon.png")

SIZE = 180
SCALE = 4  # 슈퍼샘플링 후 LANCZOS 축소 — 둥근 모서리·글자 안티앨리어싱용
CRIMSON = (233, 69, 96, 255)  # #e94560, finqai.php 인라인 SVG 파비콘과 동일
WHITE = (255, 255, 255, 255)

# SVG 파비콘(viewBox 0 0 32 32, rx=7)과 같은 비율
RADIUS_RATIO = 7 / 32

FONT_CANDIDATES = [
    r"C:\Windows\Fonts\georgiaz.ttf",  # Georgia Bold Italic — SVG와 동일 스타일
    r"C:\Windows\Fonts\georgiab.ttf",
    r"C:\Windows\Fonts\georgia.ttf",
]


def _font(size: int):
    for p in FONT_CANDIDATES:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


def main() -> int:
    big = SIZE * SCALE
    img = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    radius = int(big * RADIUS_RATIO)
    d.rounded_rectangle([0, 0, big - 1, big - 1], radius=radius, fill=CRIMSON)

    font = _font(int(big * 21 / 32))
    cx, cy = big * 0.5, big * 0.54  # SVG의 x=16,y=23(anchor=middle)과 같은 광학 중심
    d.text((cx, cy), "α", font=font, fill=WHITE, anchor="mm")

    img = img.resize((SIZE, SIZE), Image.LANCZOS)

    os.makedirs(OUT_DIR, exist_ok=True)
    img.save(OUT, "PNG")
    print(f"생성: {OUT} ({os.path.getsize(OUT):,} bytes, {SIZE}x{SIZE})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
