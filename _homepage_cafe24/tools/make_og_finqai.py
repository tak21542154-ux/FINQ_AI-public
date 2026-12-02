#!/usr/bin/env python3
"""make_og_finqai.py — 핀큐AI 랜딩 전용 공유 미리보기 이미지(OG) 생성.

왜: 종전에는 사이트 공용 `images/og-default.jpg` 를 썼다. 카카오톡·페이스북에
    finqai.php 를 공유하면 핀큐AI 가 아니라 알파시스템 공용 이미지가 떴다.

디자인은 랜딩 히어로와 같은 언어를 쓴다(흰 배경 + 크림슨 포인트 + 이탤릭 α).
문구는 컴플라이언스를 지킨다('자동매매'·수익보장 표현 금지).

사용:  python _homepage_cafe24/tools/make_og_finqai.py
결과:  _homepage_cafe24/images/og-finqai.jpg (1200x630)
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
OUT = os.path.join(OUT_DIR, "og-finqai.jpg")

W, H = 1200, 630
CRIMSON = (233, 69, 96)
INK = (25, 31, 40)
INK2 = (78, 89, 104)
GRAY = (102, 111, 125)

# 한글 글꼴 — 윈도우 기본 맑은고딕(있으면), 없으면 Pillow 기본
FONT_CANDIDATES = [
    r"C:\Windows\Fonts\malgunbd.ttf",
    r"C:\Windows\Fonts\malgun.ttf",
]


def _font(size: int, bold: bool = False):
    for p in ([FONT_CANDIDATES[0]] if bold else []) + FONT_CANDIDATES:
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                pass
    return ImageFont.load_default()


def main() -> int:
    img = Image.new("RGB", (W, H), (255, 255, 255))
    d = ImageDraw.Draw(img)

    # 히어로와 같은 느낌의 은은한 크림슨 그라데이션(우상단)
    grad = Image.new("L", (W, H), 0)
    gd = ImageDraw.Draw(grad)
    cx, cy, rmax = int(W * 0.86), int(H * -0.06), int(W * 0.62)
    for r in range(rmax, 0, -6):
        v = int(70 * (1 - r / rmax) ** 1.6)
        gd.ellipse([cx - r, cy - r, cx + r, cy + r], fill=v)
    img.paste(Image.new("RGB", (W, H), (255, 240, 243)), (0, 0), grad)

    # 좌측 크림슨 액센트 바
    d.rectangle([0, 0, 10, H], fill=CRIMSON)

    x = 84
    # 브랜드
    d.text((x, 92), "α", font=_font(76, True), fill=CRIMSON)
    d.text((x + 62, 116), "핀큐AI", font=_font(42, True), fill=INK)

    # 헤드라인
    d.text((x, 214), "규칙을 정하면,", font=_font(66, True), fill=INK)
    d.text((x, 300), "나머지는 핀큐AI가", font=_font(66, True), fill=CRIMSON)

    # 서브
    d.text((x, 404), "조건을 정해두면 24시간 감시하다,", font=_font(30), fill=INK2)
    d.text((x, 448), "본인 계좌에서 규칙대로 실행합니다.", font=_font(30), fill=INK2)

    # 하단 태그 + 도메인
    tag = "AI 시스템 트레이딩 플랫폼"
    tf = _font(26, True)
    tw = d.textlength(tag, font=tf)
    d.rounded_rectangle([x - 2, 528, x + tw + 34, 578], radius=25, fill=(255, 240, 243))
    d.text((x + 16, 540), tag, font=tf, fill=CRIMSON)
    dom = "한국ai투자센터.com/finqai.php"
    df = _font(22)
    d.text((W - 84 - d.textlength(dom, font=df), 546), dom, font=df, fill=GRAY)

    os.makedirs(OUT_DIR, exist_ok=True)
    img.save(OUT, "JPEG", quality=88, optimize=True)
    print(f"생성: {OUT} ({os.path.getsize(OUT):,} bytes, {W}x{H})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
