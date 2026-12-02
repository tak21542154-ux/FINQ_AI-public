# -*- coding: utf-8 -*-
"""핀큐AI 스토어 앱 아이콘 생성 — 기존 알파 브랜드 마크(크림슨 이탤릭 α) 기준.
색: 배경 navy #1a1a2e, 심볼 crimson #e94560. Arial Bold Italic 로 α 렌더."""
from PIL import Image, ImageDraw, ImageFont

NAVY = (26, 26, 46)      # #1a1a2e
NAVY_D = (18, 18, 26)    # #12121a
CRIMSON = (233, 69, 96)  # #e94560
WHITE = (255, 255, 255)
FONT = "C:/Windows/Fonts/arialbi.ttf"       # Bold Italic (α 포함)
FONT_KR = "C:/Windows/Fonts/malgunbd.ttf"   # 한글 볼드
OUT = "E:/FINQ_AI/alpha-mobile/assets"

def vgrad(w, h, top, bot):
    img = Image.new("RGB", (w, h), top)
    d = ImageDraw.Draw(img)
    for y in range(h):
        t = y / max(1, h - 1)
        d.line([(0, y), (w, y)], fill=tuple(int(top[i] + (bot[i] - top[i]) * t) for i in range(3)))
    return img

def draw_alpha(img, cx, cy, px, color=CRIMSON):
    d = ImageDraw.Draw(img)
    f = ImageFont.truetype(FONT, px)
    # α 중심 정렬
    box = d.textbbox((0, 0), "α", font=f)
    w, h = box[2] - box[0], box[3] - box[1]
    d.text((cx - w / 2 - box[0], cy - h / 2 - box[1]), "α", font=f, fill=color)

# 1) icon.png — 1024, 풀블리드 네이비 그라데이션 + 크림슨 α
icon = vgrad(1024, 1024, (36, 20, 34), NAVY_D)
draw_alpha(icon, 512, 496, 620)
icon.save(f"{OUT}/icon.png")

# 2) adaptive-icon.png — 1024, 투명 배경 + 중앙 안전영역(66%) 안에 α
#    (배경색은 app.config.ts backgroundColor #1a1a2e 로 합성됨)
adr = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
draw_alpha(adr, 512, 512, 470)  # 안전영역 고려해 약간 작게
adr.save(f"{OUT}/adaptive-icon.png")

# 3) splash.png — 1284x2778, 네이비 + α + 핀큐AI + FINQ AI
sp = Image.new("RGB", (1284, 2778), NAVY)
d = ImageDraw.Draw(sp)
draw_alpha(sp, 642, 1230, 460)
fk = ImageFont.truetype(FONT_KR, 150)
t = "핀큐AI"
bb = d.textbbox((0, 0), t, font=fk); tw = bb[2] - bb[0]
d.text((642 - tw / 2 - bb[0], 1520), t, font=fk, fill=WHITE)
fe = ImageFont.truetype(FONT, 64)
t2 = "F I N Q   A I"
bb2 = d.textbbox((0, 0), t2, font=fe); tw2 = bb2[2] - bb2[0]
d.text((642 - tw2 / 2 - bb2[0], 1730), t2, font=fe, fill=(140, 140, 170))
sp.save(f"{OUT}/splash.png")

# 4) favicon.png — 48
fav = vgrad(48, 48, (36, 20, 34), NAVY_D)
draw_alpha(fav, 24, 23, 34)
fav.save(f"{OUT}/favicon.png")

# 검증 출력
from struct import unpack
for n in ["icon.png", "adaptive-icon.png", "splash.png", "favicon.png"]:
    d = open(f"{OUT}/{n}", "rb").read()
    w, h = unpack(">II", d[16:24])
    print(f"  {n}: {w}x{h}, {len(d)}bytes")
