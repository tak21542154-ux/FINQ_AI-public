# -*- coding: utf-8 -*-
"""평일 **밤·장외 시간**에 국내주식 예약매매가 주문을 내지 않는가 — venue 별로.

★고정하는 것은 '시각' 이 아니라 '고객이 거절 폭탄을 겪지 않는가' 다★
휴장일 가드(`_kr_stock_closed`)는 주말과 달력상 휴장일만 봤다. 평일 밤에는 여전히
열려 있다고 봤으므로, `price_below` 가 직전 종가로 이미 성립한 전략은 15:30~09:00
사이 17시간 30분 동안 30초마다 주문을 내고 거절당했다 — 하루 약 2,000번, **연
250일**. 휴장일(연 17일)보다 훨씬 잦다. 피해는 같다:
  ㉠ 화면에는 "진입 조건은 충족했으나 주문이 체결되지 않았습니다" 만 남는다 —
     고객은 계좌·잔고·연결이 고장난 줄 안다(§178).
  ㉡ 서킷브레이커가 `_MARKET_CLOSED_HINTS`(한국어 문구 목록)로 못 거르는 증권사
     에서는 3연속 실패로 **전략이 영구 정지**된다(자동 재개 없음).

★★이 테스트의 절반은 '막지 않는다' 를 고정한다 — 그쪽이 더 위험하다★★
`venue` 에는 NXT(넥스트레이드, 08:00~20:00)가 있다. KRX 시간표(09:00~15:30)로
일괄로 막으면 NXT 고객의 장전·장후 매매를 **통째로 없앤다** — 지금보다 나쁘다.
그래서 아래는 KRX 가 막히는 시각(16:30·19:00)에 NXT·SOR 이 반드시 통과해야
한다는 것을 함께 고정한다. 코인·미국주식·장중도 마찬가지다.
"""
from datetime import date, datetime, timezone, timedelta

import pytest

import app.engine.scheduled_strategy_engine as E

_KST = timezone(timedelta(hours=9))


class _S:
    """엔진이 가드에서 읽는 필드만 가진 최소 전략."""
    def __init__(self, venue="auto", asset_class="stock"):
        self.id = 1
        self.venue = venue
        self.asset_class = asset_class


# ── ㉠ 막아야 하는 자리 — (설명, venue, KST 시각) ────────────────────────────
BLOCKED = [
    ("KRX 평일 밤 22:00", "krx", datetime(2026, 8, 27, 22, 0, tzinfo=_KST)),
    ("KRX 새벽 03:00", "krx", datetime(2026, 8, 28, 3, 0, tzinfo=_KST)),
    ("KRX 장후 16:30", "krx", datetime(2026, 8, 27, 16, 30, tzinfo=_KST)),
    ("KRX 장전 07:00", "krx", datetime(2026, 8, 27, 7, 0, tzinfo=_KST)),
    ("KRX 마감 1분 뒤 15:31", "krx", datetime(2026, 8, 27, 15, 31, tzinfo=_KST)),
    ("NXT 마감 뒤 20:01", "nxt", datetime(2026, 8, 27, 20, 1, tzinfo=_KST)),
    ("NXT 개장 전 07:59", "nxt", datetime(2026, 8, 27, 7, 59, tzinfo=_KST)),
    ("SOR 새벽 03:00", "auto", datetime(2026, 8, 28, 3, 0, tzinfo=_KST)),
    ("SOR 밤 22:00", "auto", datetime(2026, 8, 27, 22, 0, tzinfo=_KST)),
]


@pytest.mark.parametrize("desc,venue,when", BLOCKED, ids=[b[0] for b in BLOCKED])
def test_장외_시간에는_주문을_내지_않고_사유를_남긴다(desc, venue, when):
    note = E._kr_offhours_note(_S(venue), when)
    assert note is not None, f"{desc}: 막히지 않았다 — 거절이 30초마다 반복된다"
    # 사유가 있어도 '왜' 와 '언제 다시' 가 없으면 고객은 여전히 고장인 줄 안다.
    assert "장 시간 아님" in note
    assert "다시 평가합니다" in note


# ── ㉡ 절대 막으면 안 되는 자리 ──────────────────────────────────────────────
ALLOWED = [
    # NXT/SOR 은 KRX 가 닫힌 시간에 실제로 접수된다 — 여기서 막으면 매매가 사라진다.
    ("NXT 애프터마켓 16:30", "nxt", "stock", datetime(2026, 8, 27, 16, 30, tzinfo=_KST)),
    ("NXT 애프터마켓 19:00", "nxt", "stock", datetime(2026, 8, 27, 19, 0, tzinfo=_KST)),
    ("NXT 프리마켓 08:10", "nxt", "stock", datetime(2026, 8, 27, 8, 10, tzinfo=_KST)),
    ("SOR 애프터마켓 19:00", "auto", "stock", datetime(2026, 8, 27, 19, 0, tzinfo=_KST)),
    ("SOR 프리마켓 08:10", "auto", "stock", datetime(2026, 8, 27, 8, 10, tzinfo=_KST)),
    # NXT 의 10분 공백은 확인되지 않았다 — 안쪽을 잘라 들어가지 않는다.
    ("NXT 08:55 공백", "nxt", "stock", datetime(2026, 8, 27, 8, 55, tzinfo=_KST)),
    ("NXT 15:25 공백", "nxt", "stock", datetime(2026, 8, 27, 15, 25, tzinfo=_KST)),
    # 정규장 한복판
    ("KRX 장중 11:00", "krx", "stock", datetime(2026, 8, 27, 11, 0, tzinfo=_KST)),
    ("KRX 개장 09:00", "krx", "stock", datetime(2026, 8, 27, 9, 0, tzinfo=_KST)),
    ("KRX 마감 15:30", "krx", "stock", datetime(2026, 8, 27, 15, 30, tzinfo=_KST)),
    # 종가매도 기본 시각(15:20) 은 KRX 에서도 반드시 살아 있어야 한다.
    ("KRX 종가매도 15:20", "krx", "stock", datetime(2026, 8, 27, 15, 20, tzinfo=_KST)),
    # 코인은 24시간, 미국주식은 한국 시간표와 무관하다.
    ("코인 새벽 03:00", "auto", "crypto", datetime(2026, 8, 28, 3, 0, tzinfo=_KST)),
    ("현물 새벽 03:00", "auto", "spot", datetime(2026, 8, 28, 3, 0, tzinfo=_KST)),
    ("선물 새벽 03:00", "auto", "futures", datetime(2026, 8, 28, 3, 0, tzinfo=_KST)),
    ("미국주식 밤 23:30", "auto", "us_stock", datetime(2026, 8, 27, 23, 30, tzinfo=_KST)),
]


@pytest.mark.parametrize("desc,venue,ac,when", ALLOWED, ids=[a[0] for a in ALLOWED])
def test_접수되는_시간대는_절대_막지_않는다(desc, venue, ac, when):
    assert E._kr_offhours_note(_S(venue, ac), when) is None, \
        f"{desc}: 막혔다 — 고객이 실제로 낼 수 있던 주문을 잃는다"


def test_venue_필드가_없는_예전_전략은_가장_넓은_창으로_본다():
    """마이그레이션 전 전략에는 `venue` 가 없을 수 있다. 그때 KRX 로 좁히면
    18:00 에 NXT 로 매매하던 고객이 조용히 막힌다 — 모르면 넓은 쪽이다."""
    class _Old:
        id = 1
        asset_class = "stock"
    assert E._kr_offhours_note(_Old(), datetime(2026, 8, 27, 18, 0, tzinfo=_KST)) is None
    # 그래도 08:00~20:00 밖은 막힌다.
    assert E._kr_offhours_note(_Old(), datetime(2026, 8, 27, 22, 0, tzinfo=_KST)) is not None


def test_venue_가_None_이어도_터지지_않는다():
    s = _S(venue=None)
    assert E._kr_offhours_note(s, datetime(2026, 8, 27, 11, 0, tzinfo=_KST)) is None
    assert E._kr_offhours_note(s, datetime(2026, 8, 27, 22, 0, tzinfo=_KST)) is not None


# ── ㉢ '언제 다시 평가하는지' 가 사실이어야 한다 ─────────────────────────────

def test_재개_시각은_휴장일을_건너뛴다():
    """추석 연휴 직전 목요일 밤에 "내일 09:00" 이라고 적으면 거짓이다.
    다음에 실제로 열리는 날(09/28 월)을 적어야 한다."""
    note = E._kr_offhours_note(_S("krx"), datetime(2026, 9, 23, 22, 0, tzinfo=_KST))
    assert "09/28 09:00" in note, note


def test_금요일_밤은_월요일을_가리킨다():
    note = E._kr_offhours_note(_S("krx"), datetime(2026, 8, 28, 21, 0, tzinfo=_KST))
    assert "08/31 09:00" in note, note


def test_개장_전_새벽은_오늘을_가리킨다():
    note = E._kr_offhours_note(_S("krx"), datetime(2026, 8, 27, 3, 0, tzinfo=_KST))
    assert "오늘 09:00" in note, note


def test_달력이_없는_해는_날짜를_지어내지_않는다():
    """§178 — 2029 달력이 없으면 `is_holiday` 가 전부 False 다. 그 해에
    "02/08 09:00 부터" 라고 단정하면 설날을 개장일로 세어 화면이 거짓을 말한다.
    덜 친절해도 틀리지 않는 쪽을 고른다."""
    from app.services import market_holidays
    assert not market_holidays.covers("kr_stock", 2029), "달력이 생겼으면 이 테스트를 갱신하라"
    note = E._kr_offhours_note(_S("krx"), datetime(2029, 3, 15, 22, 0, tzinfo=_KST))
    assert "다음 개장일 09:00" in note, note
    assert "/" not in note.split("입니다.")[-1], f"날짜를 단정했다: {note}"


# ── ㉣ 가드가 엔진에 **실제로 배선됐는가** ──────────────────────────────────

def test_엔진_네_갈래에_모두_배선돼_있다():
    """함수만 맞고 호출부가 빠지면 고객에게는 아무것도 달라지지 않는다.
    진입 대기 · 분할매수 · 분할매도 · 보유중(매도평가) 네 갈래 전부."""
    import inspect
    src = inspect.getsource(E)
    assert src.count("_kr_offhours_note(strategy)") == 4, \
        f"배선 {src.count('_kr_offhours_note(strategy)')}곳 — 4곳이어야 한다"


# ── ㉤ **휴장일** 갈래도 그 계좌 venue 의 시각을 말하는가 ────────────────────
#   장외 갈래(㉠)는 오래도록 venue 시간표를 읽고 있었는데, 바로 옆 휴장일 갈래만
#   `"다음 개장일 09:00 부터"` 를 맨값으로 박아 두고 있었다. 09:00 은 `krx`
#   한 곳만의 시각이라, **기본값(auto=SOR)과 nxt 는 매번 한 시간을 틀렸다.**

@pytest.mark.parametrize("venue,expect", [("auto", "08:00"), ("nxt", "08:00"), ("krx", "09:00")])
def test_휴장일_재개_시각은_venue_시간표를_따른다(venue, expect):
    """추석 연휴 한가운데(2026-09-26 토)에서 다음 개장을 묻는다."""
    label = E._kr_resume_label(_S(venue), datetime(2026, 9, 26, 10, 0, tzinfo=_KST))
    assert label == f"09/28 {expect}", label


def test_휴장일_재개_시각은_수능_순연을_따른다():
    """수능일(2026-11-19)은 KRX 10:00 순연 · NXT 프리마켓 미운영 → 셋 다 10:00.
    맨값 09:00 이었다면 한 시간 이른 시각을 말했다."""
    from app.services import market_holidays
    assert market_holidays.special_hours("kr_stock", date(2026, 11, 19)),         "특례 시간표가 사라졌으면 이 테스트를 갱신하라"
    for venue in ("krx", "nxt", "auto"):
        label = E._kr_resume_label(_S(venue), datetime(2026, 11, 18, 22, 0, tzinfo=_KST))
        assert label == "11/19 10:00", (venue, label)


def test_휴장일_재개_시각도_달력_없는_해는_날짜를_지어내지_않는다():
    """§178 — ㉠ 과 같은 판단을 그대로 물려받아야 한다."""
    from app.services import market_holidays
    assert not market_holidays.covers("kr_stock", 2029), "달력이 생겼으면 이 테스트를 갱신하라"
    label = E._kr_resume_label(_S("auto"), datetime(2029, 3, 17, 10, 0, tzinfo=_KST))
    assert label == "다음 개장일 08:00", label
    assert "/" not in label, f"날짜를 단정했다: {label}"


def test_휴장일_네_갈래에_실제로_배선돼_있다():
    """함수만 맞고 호출부가 빠지면 고객 카드는 그대로다.
    진입 대기 · 보유중(매도 조건 평가) · 분할매수 · 분할매도 네 갈래.
    장외 갈래(`_kr_offhours_note`)가 이미 네 곳인 것과 같은 수다 — 휴장일 갈래만
    둘이었고, 분할 조각을 든 고객은 연휴 내내 «언제 이어지는지» 를 못 들었다."""
    import inspect
    src = inspect.getsource(E)
    assert src.count("_kr_resume_label(strategy)") == 4,         f"배선 {src.count('_kr_resume_label(strategy)')}곳 — 4곳이어야 한다"
    assert "다음 개장일 09:00 부터 진입" not in src, "맨값이 남아 있다"
    assert "다음 개장일 09:00 부터 매도" not in src, "맨값이 남아 있다"
    assert "조각은 다음 개장일에 이어집니다" not in src,         "분할 갈래가 시각 없는 옛 문장으로 되돌아갔다"


def test_종가매도_휴장일_문장은_None_을_찍지_않는다():
    """`_past_close_time_only` 는 빈 값을 '15:20' 으로 보고 True 를 돌려준다.
    그래서 `close_time_kst` 가 비어 있어도 이 갈래에 들어온다 — 맨값을 함께
    적지 않으면 카드에 「다음 개장일 None 에 실행됩니다」가 나간다."""
    import inspect
    src = inspect.getsource(E)
    assert "{strategy.close_time_kst or '15:20'} 에 실행됩니다" in src,         "종가매도 휴장일 문장에 맨값 폴백이 없다"
