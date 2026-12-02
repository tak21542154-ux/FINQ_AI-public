# -*- coding: utf-8 -*-
"""서버가 쪽지에 적는 버튼 이름이 «두 기기 모두에 실재하는» 글자인가.

★고객이 겪던 일(2026-09-20 · BACKLOG ᵈʳᵛ-n¹)★ 폰으로만 쓰는 고객이 저녁·주말·휴장일에
계좌 목록을 열면 목록 위에 「… 지금 [▶ 시작] 을 눌러도 그 실행은 곧 스스로 끝나고 …」
라는 경고가 선다. 그런데 폰 계좌 카드의 버튼에 실제로 적힌 글자는 `시작` 이다
(`alpha-mobile/app/(tabs)/instances.tsx` — `isRunning ? '중지' : '시작'`).
`▶` 가 붙은 이름은 **PC 버튼**(`UnifiedDashboard.tsx` — `isRunning ? '⏹ 중지' : '▶ 시작'`)
의 것이라, 폰 고객은 경고가 가리키는 이름의 버튼을 화면에서 찾지 못했다.

이 쪽지는 서버가 한 벌로 지어 PC·폰 **양쪽**에 글자 그대로 내려간다
(`engineWindowNotice.ts` 가 PC·폰 모두 `note` 를 손대지 않고 그대로 건다).
서버는 어느 기기가 읽을지 모르므로 **두 기기에 다 있는 글자**만 적어야 한다.
"""
import re

from app.engine import scheduler as sch

#: 폰 버튼에 없는 글자. PC 전용 라벨(`▶ 시작`)을 서버가 적으면 폰이 막다른 길이 된다.
PC_ONLY_START_LABEL = "[▶ 시작]"


def _customer_tails() -> dict:
    """고객에게 그대로 보이는 «누르기 전» 꼬리 세 벌."""
    return {
        "closed": sch._CLOSED_TAIL_BEFORE,
        "holiday": sch._HOLIDAY_TAIL_BEFORE,
        "pre_open": sch._SPECIAL_PRE_OPEN_TAIL_BEFORE,
    }


def test_누르기_전_쪽지는_PC_전용_버튼_이름을_쓰지_않는다():
    for name, tail in _customer_tails().items():
        assert PC_ONLY_START_LABEL not in tail, (
            f"{name}: 서버 쪽지가 PC 에만 있는 이름 {PC_ONLY_START_LABEL} 을 적는다 — "
            "폰 버튼은 `시작` 이라 고객이 그 이름을 못 찾는다"
        )


def test_누르기_전_쪽지는_두_기기에_다_있는_이름을_적는다():
    for name, tail in _customer_tails().items():
        assert sch.START_BUTTON in tail, f"{name}: 누를 버튼 이름이 빠졌다"


def test_버튼_이름_상수는_기기별_장식을_담지_않는다():
    # `▶`·`⏹` 같은 기호는 PC 버튼에만 있다. 서버 상수에 들어가면 다시 새 나간다.
    assert not re.search(r"[▶⏹■●]", sch.START_BUTTON)
    assert "시작" in sch.START_BUTTON


def test_실제_응답에도_PC_전용_이름이_없다():
    """문자열 상수가 아니라 «고객이 받는 그 값» 을 센다."""
    import datetime as dt

    # 토요일 밤 — 「주말에는 매매 엔진이 돌지 않습니다」 갈래.
    at = dt.datetime(2026, 9, 19, 21, 0)
    note = sch.market_closed_pre_start_note(at)
    assert note is not None, "주말 밤에는 할 말이 있어야 한다"
    assert PC_ONLY_START_LABEL not in note["note"]
    assert sch.START_BUTTON in note["note"]
