# -*- coding: utf-8 -*-
"""미국주식 예약매매가 **미국장이 닫힌 동안** 주문을 내지 않는가.

★고정하는 것은 '시각' 이 아니라 '고객이 거절 폭탄을 겪지 않는가' 다★
국내주식에는 휴장일 가드(`_kr_stock_closed`)와 장외 가드(`_kr_offhours_note`)가
차례로 붙었는데, 둘 다 첫 줄이 `asset_class != 'stock'` → None 이다. 그래서
`asset_class == 'us_stock'` 전략은 **어떤 거래시간 게이트도 통과하지 않았다.**

실측(2026-08-27): 한국시간 하루 1,440분 중 미국 정규장은 **390분**이다. 나머지
1,050분 동안, 조건이 직전 종가로 이미 성립한 전략 하나가 30초 폴링마다 주문을
내고 거절당한다 — **하루 2,100번.** 미국 휴장일(Labor Day·Thanksgiving 등)은
그날이 통째로 그렇다. 피해는 국내와 같다:
  ㉠ 화면에 남는 건 "진입 조건은 충족했으나 주문이 체결되지 않았습니다" 뿐이라
     고객은 계좌·잔고·연결이 고장난 줄 안다(§178).
  ㉡ 서킷브레이커가 `_MARKET_CLOSED_HINTS`(한국어 문구)로 못 거르는 응답에서는
     3연속 실패로 **전략이 영구 정지**된다 — 자동 재개가 없다.

★★아래 절반은 '막지 않는다' 를 고정한다 — 그쪽이 더 위험하다★★
정규장 한복판·서머타임 양쪽·국내주식·코인을 잘못 막으면 고객이 매매를 통째로
잃는다. 막는 것보다 나쁘다.
"""
from datetime import datetime, timezone, timedelta

import pytest

import app.engine.scheduled_strategy_engine as E

_KST = timezone(timedelta(hours=9))

# ★conftest 의 `_assume_market_open` 을 빠져나간다★ 그 픽스처는 모든 테스트에서
#   `market_hours.session` 을 '항상 장중' 으로 덮어쓴다(모의투자 체결 테스트용).
#   거래시간 판정 자체를 보는 여기서는 그게 검증 대상을 지워 **항상 통과**하게
#   만든다 — 실제 규칙 그대로 본다.
pytestmark = pytest.mark.real_market_hours


class _S:
    """엔진이 가드에서 읽는 필드만 가진 최소 전략."""
    def __init__(self, asset_class="us_stock", venue="auto"):
        self.id = 1
        self.venue = venue
        self.asset_class = asset_class


def _at(kst_str: str) -> datetime:
    return datetime.strptime(kst_str, "%Y-%m-%d %H:%M").replace(tzinfo=_KST)


# ── ㉠ 막아야 하는 자리 (설명, KST 시각) ─────────────────────────────────────
BLOCKED = [
    ("한국 낮 14:00 — 미국 새벽 01:00", "2026-08-27 14:00"),
    ("한국 아침 09:05 — 미국 전날 20:05", "2026-08-27 09:05"),
    ("한국 밤 21:00 — 미국 프리마켓 08:00", "2026-08-27 21:00"),
    ("한국 새벽 06:00 — 미국 애프터 17:00", "2026-08-28 06:00"),
    ("개장 1분 전 22:29", "2026-08-27 22:29"),
    ("마감 1분 뒤 05:01", "2026-08-28 05:01"),
    ("토요일 23:40", "2026-08-29 23:40"),
    ("일요일 23:40", "2026-08-30 23:40"),
    ("Labor Day (미 09/07 월)", "2026-09-08 03:00"),
    ("Thanksgiving (미 11/26 목)", "2026-11-27 04:00"),
    ("Christmas Day (미 12/25 금)", "2026-12-26 03:00"),
]


@pytest.mark.parametrize("desc,when", BLOCKED, ids=[b[0] for b in BLOCKED])
def test_미국장_밖에서는_주문을_내지_않고_사유를_남긴다(desc, when):
    note = E._us_stock_closed(_S(), _at(when))
    assert note is not None, f"{desc}: 막히지 않았다 — 거절이 30초마다 반복된다"
    # 사유가 있어도 '왜' 와 '언제 다시' 가 없으면 고객은 여전히 고장인 줄 안다.
    assert "다시 평가합니다" in note, f"{desc}: 언제 다시 보는지가 없다 — {note}"
    assert ("미국" in note), f"{desc}: 어느 시장인지가 없다 — {note}"


def test_미국_휴장일에는_공휴일_이름을_말한다():
    """'장 마감' 과 '오늘은 휴일' 은 고객에게 다른 말이다(§178)."""
    note = E._us_stock_closed(_S(), _at("2026-09-08 03:00"))
    assert "Labor Day" in note, note
    assert "휴장" in note, note


# ── ㉡ 절대 막으면 안 되는 자리 (설명, asset_class, KST 시각) ────────────────
ALLOWED = [
    # 서머타임(EDT, 3~10월) 정규장 = KST 22:30~05:00
    ("EDT 개장 22:30", "us_stock", "2026-08-27 22:30"),
    ("EDT 장중 23:00", "us_stock", "2026-08-27 23:00"),
    ("EDT 장중 04:00", "us_stock", "2026-08-28 04:00"),
    ("EDT 마감 1분 전 04:59", "us_stock", "2026-08-28 04:59"),
    # 표준시(EST, 11~3월) 정규장 = KST 23:30~06:00 — 한 시간 밀린다.
    ("EST 개장 23:30", "us_stock", "2026-12-15 23:30"),
    ("EST 장중 03:00", "us_stock", "2026-12-16 03:00"),
    ("EST 마감 1분 전 05:59", "us_stock", "2026-12-16 05:59"),
    # 다른 자산군은 이 가드가 절대 건드리면 안 된다.
    ("국내주식 장중 11:00", "stock", "2026-08-27 11:00"),
    ("국내주식 새벽 03:00", "stock", "2026-08-28 03:00"),
    ("코인 새벽 03:00", "crypto", "2026-08-28 03:00"),
    ("글로벌 현물 낮 14:00", "spot", "2026-08-27 14:00"),
    ("글로벌 선물 낮 14:00", "futures", "2026-08-27 14:00"),
]


@pytest.mark.parametrize("desc,ac,when", ALLOWED, ids=[a[0] for a in ALLOWED])
def test_여기를_막으면_고객이_매매를_잃는다(desc, ac, when):
    assert E._us_stock_closed(_S(ac), _at(when)) is None, \
        f"{desc}: 막혔다 — 고객이 실제로 접수되는 주문을 잃는다"


def test_국내_가드는_미국주식을_건드리지_않는다_그래서_이_가드가_필요했다():
    """이 테스트가 '왜 새 함수가 필요했는가' 의 근거다.

    국내 가드 둘은 미국주식에 대해 항상 None 이다 — 즉 수정 전에는 미국주식
    전략 앞에 **문이 하나도 없었다.**
    """
    s = _S("us_stock")
    assert E._kr_stock_closed(s) is None
    assert E._kr_offhours_note(s, _at("2026-08-27 14:00")) is None
    # 그 자리를 이 가드가 막는다.
    assert E._us_stock_closed(s, _at("2026-08-27 14:00")) is not None


def test_달력이_없는_해에도_영업일을_막지_않는다():
    """★모르는 해에 영업일을 막으면 고객이 그날 매매를 통째로 잃는다★

    2030 년 휴장일 표는 없다. 그래도 정규장 시각은 반드시 열려 있어야 한다.
    """
    from app.services import market_holidays
    assert not market_holidays.covers("us_stock", 2030), \
        "2030 달력이 생겼다 — 이 테스트의 전제를 다시 골라라"
    # 2030-08-27 은 화요일. KST 23:00 = 미국 동부 10:00(EDT) 정규장.
    assert E._us_stock_closed(_S(), _at("2030-08-28 23:00")) is None


def test_모든_호출부가_미국_가드를_지난다():
    """★가드를 만들고 호출부에 안 붙이면 아무것도 막지 못한다★

    국내 장외 가드(`_kr_offhours_note`)가 걸린 자리 = 주문이 나가는 자리다.
    그 자리마다 미국 가드도 함께 있어야 한다(진입·분할매수·분할매도·보유 중).
    """
    import inspect
    src = inspect.getsource(E)
    assert src.count("_off = _kr_offhours_note(strategy)") == 4
    assert src.count("_us_off = _us_stock_closed(strategy)") == 4
