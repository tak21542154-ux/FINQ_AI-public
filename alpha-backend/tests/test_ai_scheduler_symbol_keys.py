"""22:00 최적화가 ⟪종목코드를 못 읽어⟫ 전략을 건너뛰지 못하게 고정한다(§178).

배경(2026-10-15 실측) — `/api/ai/optimization/history` 가 2026-03 기록 두 건에서
멈춰 있었다. 「⚙ AI 전략 최적화 결과」 상자가 ⟪오늘의 결과⟫ 를 담지 못한 이유 하나를
소스로 쟀다 ::

  · `_strategy_symbol` 이 훑는 키가 `symbol`·`code`·`stock_code`·`ticker` 넷 +
    `market_code` 였다.
  · 그런데 ★메인 전략★(`strategy_main_sub.create_main_strategy`)과
    ★서브 전략★(`create_sub_strategy`)은 종목코드를 ⟪`shcode`⟫ 한 낱말로만 싣고
    `market_code` 를 ★비워 둔다★.
  ⟹ 그 두 갈래는 `_strategy_price_data` 가 늘 `None` → `optimize()` 가
    `available=False` → ★로그를 남기지 않는다★ ⇒ 고객 화면은 7개월 묵은 기록만 본다.

이 파일은 ⑴ 네 갈래가 실제로 싣는 키를 `_strategy_symbol` 이 전부 읽는지와
⑵ 그 키 이름이 ⟪창작⟫ 이 아니라 ★라우트 소스에 실재하는 낱말★ 인지를 함께 못박는다.
키가 갈라지면 ⑵ 가 빨강으로 알려 준다.
"""

from pathlib import Path

import pytest

from app.ai.ai_scheduler import _strategy_symbol

_ROUTES = Path(__file__).resolve().parents[1] / "app" / "api" / "routes"


class _Fake:
    """`Strategy` ORM 행의 ⟪읽는 데 필요한 모양⟫ 만 흉내낸다(DB 0회)."""

    def __init__(self, settings, market_code=None):
        self.settings = settings
        self.market_code = market_code


# ── ⑴ 네 갈래가 싣는 모양을 그대로 넣어 본다 ──────────────────────────────────
@pytest.mark.parametrize(
    "label, row, expected",
    [
        # 메인 전략 — `strategy_main_sub.py` create_main_strategy
        ("MAIN_STRATEGY", _Fake({"shcode": "005930", "hname": "삼성전자",
                                 "pd_amt": 500000, "step": 0}), "005930"),
        # 서브 전략 — 같은 파일 create_sub_strategy
        ("SUB_STRATEGY", _Fake({"sub_type": "grid", "shcode": "000660",
                                "hname": "SK하이닉스", "status": "ready"}), "000660"),
        # 전략매매 — `strategy.py` 는 종전부터 `stock_code` 를 싣는다(회귀 고정)
        ("MULTI_STRATEGY", _Fake({"stock_code": "035420",
                                  "stock_name": "NAVER"}), "035420"),
    ],
)
def test_optimizer_reads_the_code_each_route_actually_writes(label, row, expected):
    assert _strategy_symbol(row) == expected, f"{label} 의 종목코드를 못 읽는다"


# ── 코인·해외는 ⟪일부러⟫ None 이다 — 0 이나 추정치로 메우지 않는다(§178) ──────
def test_coin_strategy_still_yields_none():
    row = _Fake({"coinMarket": "KRW-BTC", "coinExchange": "upbit"}, "KRW-BTC")
    assert _strategy_symbol(row) is None


def test_six_digit_rule_is_unchanged():
    assert _strategy_symbol(_Fake({"shcode": "00593"})) is None       # 다섯 자리
    assert _strategy_symbol(_Fake({"shcode": "A005930"})) is None     # 숫자 아님
    assert _strategy_symbol(_Fake({"shcode": " 005930 "})) == "005930"  # 공백은 깎는다
    assert _strategy_symbol(_Fake({"shcode": ""})) is None
    assert _strategy_symbol(None) is None
    assert _strategy_symbol(_Fake("not-a-dict")) is None


# ── ⑵ 키 이름이 ⟪라우트 소스에 실재하는 낱말⟫ 인지 견준다 ───────────────────
def test_shcode_is_the_word_the_main_sub_routes_write():
    """`shcode` 를 내가 지어낸 것이 아님을 소스로 못박는다.

    라우트가 키를 바꾸면(예: `symbol` 로) 이 시험이 빨강이 되어
    `_strategy_symbol` 도 같이 고치게 한다.
    """
    text = (_ROUTES / "strategy_main_sub.py").read_text(encoding="utf-8")
    assert '"shcode": data.shcode' in text
    # 2026-10-27 이후 생성 경로는 `shcode = (data.shcode or "").strip()` 로 먼저 다듬고
    # `"shcode": shcode` 로 적는다 — 키 이름(`shcode`)은 그대로다.
    assert '"shcode": shcode,' in text
    assert 'shcode = (data.shcode or "")' in text


def test_main_sub_routes_do_not_set_market_code():
    """`market_code` 를 안 채우므로 `settings` 말고는 읽을 자리가 없다."""
    text = (_ROUTES / "strategy_main_sub.py").read_text(encoding="utf-8")
    assert "market_code" not in text


def test_multi_strategy_route_still_writes_stock_code():
    text = (_ROUTES / "strategy.py").read_text(encoding="utf-8")
    assert '"stock_code": stock_code' in text
