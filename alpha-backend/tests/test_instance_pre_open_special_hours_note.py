# -*- coding: utf-8 -*-
"""★수능일 09:05~10:00 — 엔진은 도는데 국내 증시가 «아직» 안 열린 자리★

고객이 겪던 일: 수능일 아침에 [▶ 시작] 을 눌러 '가동중' 을 보고도 국내주식이 한
건도 체결되지 않는다. 서버는 그 이유를 **알면서**(`market_holidays._KR_SPECIAL`)
아무 말도 하지 않았다(BACKLOG P00 ①-1ᵍ¹). 알면서 말하지 않는 것도 거짓이다(§178).

★날짜를 시험에 베껴 적지 않는다★ 수능일은 표에서 뽑는다 — 표에 새 해가 붙으면
시험이 같이 자란다. 「엔진 창이 그 날 개장보다 이르다」는 **전제 자체**도 아래
`test_전제` 가 확인한다. 표가 바뀌면 그것이 먼저 깨진다.

★소스 글자를 읽지 않는다★ `inspect.getsource` 는 전수(20분+)가 도는 동안 옆 레인이
파일을 고치면 엉뚱한 글자를 읽어 깨진다(`00e04bb7a`). 여기서는 실제로 태워서 잰다.
"""
from datetime import datetime, date, timedelta

import pytest

from app.engine import scheduler as sc
from app.engine.scheduler import TradingScheduler
from app.services import market_holidays as mh


def _special_days():
    """표에 적힌 국내 증시 «개장이 늦춰지는 날» 전부 — 주말은 뺀다."""
    out = []
    for year, days in mh._KR_SPECIAL.items():
        for iso, (name, open_min, close_min) in days.items():
            d = date.fromisoformat(iso)
            if d.weekday() < 5:
                out.append((d, name, open_min, close_min))
    return sorted(out)


SPECIAL = _special_days()
ENGINE_OPEN = TradingScheduler.MARKET_OPEN.hour * 60 + TradingScheduler.MARKET_OPEN.minute
ENGINE_CLOSE = TradingScheduler.MARKET_CLOSE.hour * 60 + TradingScheduler.MARKET_CLOSE.minute


def _at(d: date, minutes: int) -> datetime:
    return datetime(d.year, d.month, d.day, minutes // 60, minutes % 60)


def test_전제_엔진이_먼저_돌기_시작하고_먼저_끝난다():
    """★이 항목이 서 있는 땅★ 엔진 창(09:05~15:20)이 그 날 개장(10:00)보다 이르고
    마감(16:30)보다 이르다 — 그래서 «말 없는 55분»과 «매매 없는 70분»이 생긴다.
    표가 바뀌어 이 전제가 깨지면 아래 시험들보다 **이것이 먼저** 깨진다."""
    assert SPECIAL, "표에 특례일이 하나도 없다 — 시험이 아무것도 재지 않는다"
    for d, _name, open_min, close_min in SPECIAL:
        assert ENGINE_OPEN < open_min, f"{d}: 엔진이 개장보다 늦게 돈다"
        assert ENGINE_CLOSE < close_min, f"{d}: 엔진이 마감까지 돈다"


@pytest.mark.parametrize("d,name,open_min,close_min", SPECIAL)
def test_개장_전_55분에_이유를_말한다(d, name, open_min, close_min):
    """★여태 침묵하던 자리★ 엔진은 돌지만 국내주식은 체결되지 않는다 — 그 둘을
    함께 말해야 사실이 된다."""
    note = sc.market_closed_start_note(_at(d, ENGINE_OPEN + 25))
    assert note is not None, f"{d} 09:30 에 아직도 아무 말이 없다"
    assert note["state"] == "special_pre_open"
    body = note["note"]
    assert name in body                                  # 왜 늦는지
    assert f"{open_min // 60:02d}:{open_min % 60:02d}" in body   # 언제부터 되는지
    assert "아직 개장 전입니다" in body


@pytest.mark.parametrize("d,name,open_min,close_min", SPECIAL)
def test_오늘은_안_된다고_말하지_않는다(d, name, open_min, close_min):
    """★휴장일이 아니다(§178)★ 개장하면 체결된다. 휴장일 꼬리(「오늘 한 건도
    체결되지 않습니다」)를 그대로 쓰면 되는 것을 안 된다고 말하는 것이다."""
    body = sc.market_closed_start_note(_at(d, ENGINE_OPEN + 25))["note"]
    assert "휴장" not in body
    assert "오늘 한 건도 체결되지 않습니다" not in body
    assert "그때까지는 국내주식이 한 건도 체결되지 않습니다" in body


@pytest.mark.parametrize("d,name,open_min,close_min", SPECIAL)
def test_곧_끝난다고_말하지_않는다(d, name, open_min, close_min):
    """★그 실행은 안 끝난다★ 09:30 에 켠 실행은 15:20 까지 남는다. 「곧 스스로
    끝나고」는 장 마감 뒤·주말 꼬리이고 여기서는 거짓이다."""
    body = sc.market_closed_start_note(_at(d, ENGINE_OPEN + 25))["note"]
    assert "곧 스스로 끝나고" not in body
    assert "곧 끝나지 않고" in body
    assert TradingScheduler.MARKET_CLOSE.strftime("%H:%M") in body


@pytest.mark.parametrize("d,name,open_min,close_min", SPECIAL)
def test_엔진이_장보다_먼저_끝난다는_것도_말한다(d, name, open_min, close_min):
    """★그 날만 생기는 70분★ 장은 16:30 까지 열려 있는데 엔진은 15:20 에 끝난다.
    그 사실을 아침에 말해야 고객이 그 날을 어떻게 쓸지 정할 수 있다."""
    body = sc.market_closed_start_note(_at(d, ENGINE_OPEN + 25))["note"]
    assert f"{close_min // 60:02d}:{close_min % 60:02d}" in body
    assert sc._dur(close_min - ENGINE_CLOSE) in body
    assert "장이 열려 있어도 매매하지 않습니다" in body


@pytest.mark.parametrize("d,name,open_min,close_min", SPECIAL)
def test_개장_뒤에는_다시_침묵한다(d, name, open_min, close_min):
    """★할 말이 없으면 하지 않는다★ 10:30 은 장중이고 엔진도 돈다 — 정상이다."""
    assert sc.market_closed_start_note(_at(d, open_min + 30)) is None


@pytest.mark.parametrize("d,name,open_min,close_min", SPECIAL)
def test_엔진이_끝난_뒤에는_종전_갈래_그대로다(d, name, open_min, close_min):
    """★①-1ᵍ 가 고친 자리를 건드리지 않았다★ 15:30 은 「지금도 장중」 갈래다."""
    note = sc.market_closed_start_note(_at(d, ENGINE_CLOSE + 10))
    assert note["state"] == "after_close"
    assert "지금도 장중입니다" in note["note"]
    assert "아직 개장 전입니다" not in note["note"]


@pytest.mark.parametrize("d,name,open_min,close_min", SPECIAL)
def test_평범한_날에는_한_글자도_안_바뀐다(d, name, open_min, close_min):
    """★모르는 자리는 종전 그대로★ 특례일이 아닌 평일 09:30 은 침묵이다."""
    prev = d - timedelta(days=1)
    while prev.weekday() >= 5 or mh.special_hours("kr_stock", prev) or mh.holiday_name("kr_stock", prev):
        prev -= timedelta(days=1)
    assert sc.market_closed_start_note(_at(prev, ENGINE_OPEN + 25)) is None


def test_달력이_모르는_해에는_침묵한다():
    """★지어내지 않는다(§178)★ 표에 없는 해의 11월 아침은 종전대로 조용하다."""
    unknown = max(mh._KR_SPECIAL) + 2
    at = datetime(unknown, 11, 15, 9, 30)
    while at.weekday() >= 5:
        at += timedelta(days=1)
    assert sc.market_closed_start_note(at) is None


@pytest.mark.parametrize("d,name,open_min,close_min", SPECIAL)
def test_주말이면_주말_문구다(d, name, open_min, close_min):
    """특례일이 주말과 겹치는 표가 들어와도 주말 갈래를 가로채지 않는다."""
    sat = d + timedelta(days=(5 - d.weekday()) % 7 or 7)
    note = sc.market_closed_start_note(_at(sat, ENGINE_OPEN + 25))
    assert note["state"] == "closed"
    assert "주말에는" in note["note"]


@pytest.mark.parametrize("d,name,open_min,close_min", SPECIAL)
def test_누르기_전과_누른_뒤가_같은_사실을_말한다(d, name, open_min, close_min):
    """★한 벌에서 나온다★ 시제(꼬리)만 다르고 머리말·시간표는 글자까지 같다.
    두 벌로 적으면 한쪽만 낡는다 — 이 저장소에서 실제로 두 번 그랬다."""
    at = _at(d, ENGINE_OPEN + 25)
    pressed = sc.market_closed_start_note(at)
    before = sc.market_closed_pre_start_note(at)
    assert before["state"] == pressed["state"] == "special_pre_open"
    head = f"오늘은 {name}"
    assert pressed["note"].startswith(head) and before["note"].startswith(head)
    assert sc.ENGINE_WINDOW_LINE in pressed["note"]
    assert sc.ENGINE_WINDOW_LINE in before["note"]
    # 누르지 «않은» 고객에게 켰다고 말하지 않는다
    assert "방금 켠 실행" not in before["note"]
    assert "지금 [시작] 을 눌러도" in before["note"]


def test_시간_길이를_사람이_읽는_꼴로_적는다():
    """「70분」이 아니라 「1시간 10분」이다 — 고객이 읽는 글자다."""
    assert sc._dur(70) == "1시간 10분"
    assert sc._dur(60) == "1시간"
    assert sc._dur(45) == "45분"
