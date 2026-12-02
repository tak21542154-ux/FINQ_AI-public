# -*- coding: utf-8 -*-
"""매수 체결 푸시의 「매도 조건 모니터링 시작 — …」 한 줄이 ★엔진이 보는 것만 적는가★.

근거·경위는 `app/services/exit_rules_notice.py` 머리말에 있다. 이 시험은 그 판정이
★엔진의 문과 같은지★ 를 못 박고(`scheduled_strategy_engine._check_exit_condition` 의
`or 999`·`elif`·자동보유선 `return`), 종전 글자가 ⟪둘 다 도는 회⟫ 에 한 글자도
안 바뀌었음을 센다.
"""
import re
from pathlib import Path

from app.services.exit_rules_notice import (
    EXIT_RULES_NONE_TEXT,
    entry_fill_exit_rules_text,
)

HEAD = "매도 조건 모니터링 시작 — "


# ── ⑴ 종전과 한 글자도 다르지 않은 회 ────────────────────────────────────────

def test_둘_다_도는_회는_종전_글자_그대로다():
    assert entry_fill_exit_rules_text(
        take_profit_pct=2.0, stop_loss_pct=1.5
    ) == "매도 조건 모니터링 시작 — TP +2.0% / SL -1.5%"


def test_정수로_넘어와도_컬럼_꼴로_적는다():
    # 컬럼이 `Float` 라 운영에서 오는 값은 언제나 실수다(`models.py:568`) —
    # 정수로 넘어온 회도 그 꼴에 맞춘다(새 표기를 만들지 않는다).
    assert entry_fill_exit_rules_text(
        take_profit_pct=3, stop_loss_pct=1
    ) == "매도 조건 모니터링 시작 — TP +3.0% / SL -1.0%"


# ── ⑵ 보유선을 켠 회 — 손절선은 `elif` 라 한 번도 안 읽힌다 ──────────────────

def test_보유선을_켜면_손절선을_적지_않는다():
    out = entry_fill_exit_rules_text(
        take_profit_pct=2.0, stop_loss_pct=1.5, hold_line_pct=8.0
    )
    assert out == "매도 조건 모니터링 시작 — TP +2.0% / 보유선 -8.0%"
    assert "SL" not in out


def test_보유선이_0이면_손절선이_그대로_선다():
    # 엔진도 `hold_line and hold_line > 0` 이라 0 은 ⟪꺼짐⟫ 이다.
    assert entry_fill_exit_rules_text(
        take_profit_pct=2.0, stop_loss_pct=1.5, hold_line_pct=0
    ) == "매도 조건 모니터링 시작 — TP +2.0% / SL -1.5%"


# ── ⑶ 자동보유선 — 목표선·보유선·트레일링을 통째로 안 본다 ───────────────────

def test_자동보유선은_목표선을_적지_않는다():
    out = entry_fill_exit_rules_text(
        take_profit_pct=2.0,
        stop_loss_pct=1.5,
        hold_line_pct=8.0,
        auto_hold_enabled=True,
        trailing_arm_pct=3.0,
        trailing_distance_pct=0.5,
    )
    assert out == "매도 조건 모니터링 시작 — 자동보유선 단계 청산 / SL -1.5%"
    assert "TP" not in out and "보유선 -" not in out and "트레일링" not in out


def test_자동보유선에_하드스탑이_없으면_그_토막도_없다():
    assert entry_fill_exit_rules_text(
        take_profit_pct=2.0, stop_loss_pct=0, auto_hold_enabled=True
    ) == "매도 조건 모니터링 시작 — 자동보유선 단계 청산"


# ── ⑷ 0 은 ⟪꺼짐⟫ 이다 — `or 999` 와 같은 잣대 ──────────────────────────────

def test_목표선_0은_적지_않는다():
    out = entry_fill_exit_rules_text(take_profit_pct=0, stop_loss_pct=1.5)
    assert out == "매도 조건 모니터링 시작 — SL -1.5%"
    assert "+0" not in out


def test_손절선_0은_적지_않는다():
    out = entry_fill_exit_rules_text(take_profit_pct=2.0, stop_loss_pct=0)
    assert out == "매도 조건 모니터링 시작 — TP +2.0%"
    assert "-0" not in out


def test_둘_다_꺼지고_트레일링도_없으면_없다고_적는다():
    assert entry_fill_exit_rules_text(
        take_profit_pct=0, stop_loss_pct=0
    ) == EXIT_RULES_NONE_TEXT


def test_없다고_적는_문장은_지어낸_약속을_하지_않는다():
    # 「만료까지 보유합니다」 처럼 이 자리가 모르는 것을 단정하지 않는다(§178).
    assert "만료" not in EXIT_RULES_NONE_TEXT
    assert "보장" not in EXIT_RULES_NONE_TEXT


# ── ⑸ 트레일링 — 둘 다 서야 엔진이 본다 ──────────────────────────────────────

def test_트레일링은_둘_다_서야_적는다():
    assert entry_fill_exit_rules_text(
        take_profit_pct=0, stop_loss_pct=0,
        trailing_arm_pct=3.0, trailing_distance_pct=0.5,
    ) == "매도 조건 모니터링 시작 — 트레일링 +3.0% 후 -0.5%"


def test_트레일링_한쪽만_서면_엔진이_안_보므로_적지_않는다():
    assert entry_fill_exit_rules_text(
        take_profit_pct=0, stop_loss_pct=0,
        trailing_arm_pct=3.0, trailing_distance_pct=0,
    ) == EXIT_RULES_NONE_TEXT


# ── ⑹ 지어내지 않는다 — 잰 값이 아니면 침묵 ─────────────────────────────────

def test_숫자가_아닌_값은_적지_않는다():
    assert entry_fill_exit_rules_text(
        take_profit_pct=None, stop_loss_pct="알수없음"
    ) == EXIT_RULES_NONE_TEXT


def test_NaN과_무한대는_적지_않는다():
    assert entry_fill_exit_rules_text(
        take_profit_pct=float("nan"), stop_loss_pct=float("inf")
    ) == EXIT_RULES_NONE_TEXT


def test_음수_손절선은_크기로_적는다():
    # 엔진은 `-abs(stop_loss_pct)` 라 같은 크기로 돈다 — 종전 글자는 「SL --1.5%」 였다.
    out = entry_fill_exit_rules_text(take_profit_pct=2.0, stop_loss_pct=-1.5)
    assert out == "매도 조건 모니터링 시작 — TP +2.0% / SL -1.5%"
    assert "--" not in out


# ── ⑺ 엔진 배선 — 그 한 줄이 정말 이 한 벌을 쓰는가 ─────────────────────────

_ENGINE = Path(__file__).resolve().parents[1] / "app" / "engine" / "scheduled_strategy_engine.py"


def _engine_src() -> str:
    return _ENGINE.read_text(encoding="utf-8")


def test_엔진이_이_한_벌을_부른다():
    src = _engine_src()
    assert "from app.services.exit_rules_notice import entry_fill_exit_rules_text" in src
    assert "_exit_rules_line = entry_fill_exit_rules_text(" in src
    assert "{_exit_rules_line}" in src


def test_엔진에_옛_TP_SL_손박음_줄이_0건이다():
    # 되살아나면 같은 거짓말이 그대로 돌아온다.
    assert "TP +{strategy.take_profit_pct}%" not in _engine_src()


def test_엔진이_여섯_칸을_다_넘긴다():
    src = _engine_src()
    block = src.split("_exit_rules_line = entry_fill_exit_rules_text(", 1)[1]
    block = block.split(chr(10) + "                )", 1)[0]
    for field in (
        "take_profit_pct=",
        "stop_loss_pct=",
        "hold_line_pct=",
        "auto_hold_enabled=",
        "trailing_arm_pct=",
        "trailing_distance_pct=",
    ):
        assert field in block, field


def test_이_한_벌은_주문을_내지_않는다():
    src = (
        Path(__file__).resolve().parents[1]
        / "app" / "services" / "exit_rules_notice.py"
    ).read_text(encoding="utf-8")
    # 머리말은 ⟪무엇을 안 건드렸는가⟫ 를 적느라 그 낱말을 쓴다 — 코드만 센다.
    body = src.split('"""', 2)[2]
    for bad in ("_LIVE_ORDER_ENABLED", "buy_market", "sell_market", "place_order",
                "broker", "db.commit"):
        assert bad not in body, bad


# ── ⑻ 컴플라이언스 — 이 줄에 금지표현 0건 ───────────────────────────────────

BANNED = ("자동매매", "수익보장", "원금보장", "무손실", "손실없이", "확정수익",
          "일임", "대신매매", "투자자문", "안전한 투자")


def test_금지표현이_0건이다():
    outs = [
        EXIT_RULES_NONE_TEXT,
        entry_fill_exit_rules_text(take_profit_pct=2.0, stop_loss_pct=1.5),
        entry_fill_exit_rules_text(take_profit_pct=2.0, stop_loss_pct=1.5, hold_line_pct=8.0),
        entry_fill_exit_rules_text(take_profit_pct=2.0, stop_loss_pct=1.5, auto_hold_enabled=True),
        entry_fill_exit_rules_text(
            take_profit_pct=0, stop_loss_pct=0,
            trailing_arm_pct=3.0, trailing_distance_pct=0.5,
        ),
    ]
    for text in outs:
        for word in BANNED:
            assert word not in text, (word, text)
        # 「자동보유선」 은 제품 기능명이라 허용하되, '자동' + '매매' 가 붙는 꼴은 막는다.
        assert not re.search(r"자동[^\s]*매매", text), text
