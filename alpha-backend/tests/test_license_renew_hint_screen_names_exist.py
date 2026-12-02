"""라이선스 만료 안내가 짚는 「연장하러 갈 자리」가 **그 기기에 실재하는가**.

★왜 있나(2026-09-20 · 조각 ʷʳᵈ-a⁵ᵇ)★ 이 안내는 앱 알림함에 한 줄로 적히고
(`license_reminder._save_license_inbox`), 그 장부는 **PC·폰 둘 다** 읽는다
(`GET /api/notifications` — PC `NotificationsPanel` · 폰 `app/notifications.tsx`).
텔레그램·디스코드·슬랙·푸시도 같은 본문을 받는다. 즉 봇 말풍선과 같은 성질이다 —
**보내는 쪽은 상대가 어느 기기인지 모른다.**

그런데 짚던 길은 「모바일 앱 → 설정 → 라이선스 구독 등급 안내」 하나였다:
  ⑴ PC 고객에게는 **폰을 집으라는 말**이다 — PC 에도 같은 화면이 있다
     (`components/modals/MyLicenseModal.tsx` 「🔑 내 라이선스」).
  ⑵ 폰에도 「라이선스 구독 등급 안내」라는 이름은 **0건**이다.
  ⑶ 뒤에 붙던 「talk.naver.com 채널」은 **채널 주소가 아니다** — 맨 도메인이라
     눌러도(쳐도) 우리 채널이 아니라 네이버 톡톡 일반 페이지로 간다.

`ᵈʳᵛ-n²`·`ᵈʳᵛ-p`·`ᵈʳᵛ-p²` 가 못 박은 규약 — **화면에 없는 이름을 대지 않는다,
한 기기에만 있으면 어느 기기인지 밝힌다** — 을 이 안내에도 건다.
"""

from __future__ import annotations

import io
import pathlib

from app.services.customer_links import RENEW_URL
from app.services.license_reminder import (
    MY_LICENSE_SCREEN,
    PC_MY_LICENSE_PATH,
    PHONE_MY_LICENSE_PATH,
    RENEW_HINT,
    _inbox_content,
)

_ROOT = pathlib.Path(__file__).resolve().parents[2]
_PC = _ROOT / "alpha-desktop/src"
_PHONE = _ROOT / "alpha-mobile"


def _read(path: pathlib.Path) -> str:
    return io.open(path, encoding="utf-8").read()


def _pc_sources() -> list[pathlib.Path]:
    return [p for p in _PC.rglob("*.ts*") if ".test." not in p.name]


def _phone_sources() -> list[pathlib.Path]:
    return [
        p
        for p in list((_PHONE / "app").rglob("*.ts*"))
        + list((_PHONE / "src").rglob("*.ts*"))
        if ".test." not in p.name
    ]


# ── ⑴ 안내가 두 기기의 길을 모두 적는다 ──────────────────────────────────


def test_연장_안내가_두_기기의_길을_모두_적는다():
    assert MY_LICENSE_SCREEN in RENEW_HINT
    assert PHONE_MY_LICENSE_PATH in RENEW_HINT
    assert PC_MY_LICENSE_PATH in RENEW_HINT
    # 폰만 적고 끝내던 옛 꼴은 0건이다.
    assert "모바일 앱 → 설정" not in RENEW_HINT
    assert "라이선스 구독 등급 안내" not in RENEW_HINT


def test_고객이_읽는_알림함_본문에_그_안내가_실린다():
    """상수만 고치고 배선이 빠지는 일을 막는다 — 고객이 닿는 글로 되짚는다."""
    body = _inbox_content("안녕하세요\n\n" + RENEW_HINT, "🏆 프로", "2026-10-01", -1)
    assert MY_LICENSE_SCREEN in body
    assert PHONE_MY_LICENSE_PATH in body
    assert PC_MY_LICENSE_PATH in body


# ── ⑵ 그 이름·자리가 실제로 있다 ─────────────────────────────────────────


def test_내_라이선스_화면이_두_기기_모두에_있다():
    assert f"title: '{MY_LICENSE_SCREEN}'" in _read(_PHONE / "app/my-license.tsx")
    assert MY_LICENSE_SCREEN in _read(_PC / "components/modals/MyLicenseModal.tsx")


def test_폰_길의_두_토막이_폰에_실재한다():
    assert 'label="설정"' in _read(_PHONE / "app/(tabs)/index.tsx")
    assert '내 라이선스 현황' in _read(_PHONE / "app/settings.tsx")
    assert "router.push('/my-license'" in _read(_PHONE / "app/settings.tsx")


def test_PC_길이_PC_에_실재한다():
    """타이틀바의 만료일 배지를 누르면 「내 라이선스」가 열린다."""
    titlebar = _read(_PC / "components/TitleBar.tsx")
    assert "MyLicenseModal" in titlebar
    assert "setShowLicense(true)" in titlebar
    # 배지 글자는 남은 날짜마다 바뀌지만 「만료」 는 어느 갈래에나 들어 있다.
    badge = _read(_PC / "lib/licenseBadge.ts")
    assert "만료" in badge


# ── ⑶ 이 조각의 근거 자체를 못 박는다 ────────────────────────────────────


def test_라이선스_구독_등급_안내라는_이름은_두_기기_어디에도_없다():
    """생기면 여기서 먼저 깨진다 — 그때는 안내를 그쪽으로 줄여도 된다."""
    name = "라이선스 구독 등급 안내"
    assert [p.name for p in _pc_sources() if name in _read(p)] == []
    assert [p.name for p in _phone_sources() if name in _read(p)] == []


def test_맨_도메인_톡톡_안내는_사라졌고_눌러_본_주소만_남는다():
    """`customer_links` 는 2026-09-20 에 실제로 200 을 확인한 주소만 갖는다."""
    assert "talk.naver.com 채널" not in RENEW_HINT
    assert RENEW_URL in RENEW_HINT
    # ★대표번호를 적지 않는다(2026-10-18 · 토니 지시)★ 제품 전역의 옛 대표번호를
    # 치웠다 — 이 자리는 법적으로 번호가 필요한 자리가 아니라 URL 로 충분하다.
    assert "1833-2018" not in RENEW_HINT


def test_상수에_기기별_장식을_섞어_짓지_않는다():
    """화면 이름에 아이콘(🔑)을 섞으면 폰에서 못 찾는 이름이 된다."""
    assert "🔑" not in MY_LICENSE_SCREEN
