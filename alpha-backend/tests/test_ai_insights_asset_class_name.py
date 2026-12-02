# -*- coding: utf-8 -*-
"""AI 조언이 자산군을 «영문 키»로 부르지 않는다 (2026-10-01 · BACKLOG ᵈʳᵛ-ᵃⁱᵃᶜˡᵃᵇᵉˡ).

★무엇이 문제였나 — 소스로 셌다(추측 0건)★
`ai_insights.py` 에는 자산군 이름표가 **따로** 있었다(`_AC_LABEL`) — 그리고 그 표는
**다섯 칸**이었다(stock·us_stock·crypto·spot·futures). 제품이 파는 자산군은
**일곱**이다(`instances.VALID_ASSET_CLASSES` — 국내 선물·국내 옵션이 더 있다).
없는 칸은 `_AC_LABEL.get(ac, ac)` 가 ★받은 영문 키를 그대로★ 돌려줬고, 그 글자는
AI 조언 문장 **여덟 자리**에 그대로 박혀 고객 화면에 떴다 ::

    「자산군 비중은 kr_futures 100.0% 이며, 최대 비중은 kr_futures(100.0%)입니다.」
    「- 삼성전자 | kr_futures | 1,000,000원 | +3.2%」

★그 요청이 어디서 오는가 — 재어 적는다★ `POST /api/ai/portfolio-advice` 의
`holdings[].asset_class` 는 **화면이 싣는다**.
`alpha-desktop/src/components/trading/UnifiedDashboard.tsx:1321` ::
    `asset_class: s.ac as string`   (자산군 도넛 조각을 그대로)
같은 payload 의 `name` 칸은 PC 의 일곱 칸 표(`ASSET_CLASS_NAMES[s.ac]`)를 써서
「국내 선물」 이라고 적는다 — ★같은 한 요청 안에서 한쪽은 한국어, 한쪽은 영문 키★
였고, 조언 문장은 영문 키 쪽을 읽었다.

★`crypto` 는 두 말이었다★ 이 표는 「코인(KR)」, 화면(PC·폰 `ASSET_CLASS_NAMES`)은
「코인 KR」. 같은 카드 안에서 도넛 범례와 조언 문장이 같은 계좌를 다르게 불렀다.

★고친 방식 — 새 표 0개 · 새 어휘 0글자★ 이미 있던 한 벌
(`app/services/asset_class_label.ASSET_CLASS_NAMES`)만 읽는다.

이 파일은 이 라우터가 다시 제 이름표를 갖거나, 일곱 칸 가운데 하나라도 영문 키로
나가면 깨진다.
"""
import os
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from app.api.routes import ai_insights  # noqa: E402
from app.api.routes.instances import VALID_ASSET_CLASSES  # noqa: E402
from app.schemas.schemas import PortfolioHolding  # noqa: E402
from app.services.asset_class_label import ASSET_CLASS_NAMES  # noqa: E402


def _h(ac: str, name: str, value: float, pnl_pct: float = 1.0) -> PortfolioHolding:
    return PortfolioHolding(name=name, asset_class=ac, value=value, pnl_pct=pnl_pct)


# ── 이름표가 한 벌인지 ─────────────────────────────────────────────────────

def test_router_has_no_private_asset_class_table():
    """★이름표를 두 벌로 두면 또 갈린다★ 이 라우터에는 제 표가 없어야 한다."""
    assert not hasattr(ai_insights, "_AC_LABEL"), "자산군 이름표가 또 생겼다"


@pytest.mark.parametrize("ac", sorted(VALID_ASSET_CLASSES))
def test_every_sold_asset_class_gets_a_korean_name(ac):
    """제품이 파는 일곱 자산군 전부 — 하나라도 비면 그 고객만 영문 키를 읽는다."""
    label = ai_insights._ac_label(ac)
    assert label == ASSET_CLASS_NAMES[ac]
    assert label != ac
    assert any("가" <= ch <= "힣" for ch in label), label


def test_kr_derivatives_were_the_missing_ones():
    """★이 조각이 실제로 고친 두 칸★ 종전 다섯 칸 표에 없던 값들이다."""
    assert ai_insights._ac_label("kr_futures") == "국내 선물"
    assert ai_insights._ac_label("kr_options") == "국내 옵션"


def test_crypto_now_matches_the_screen():
    """화면(PC·폰 `ASSET_CLASS_NAMES`)이 쓰는 글자와 같아야 한다 — 종전엔 「코인(KR)」."""
    assert ai_insights._ac_label("crypto") == "코인 KR"


def test_unknown_value_is_not_invented(ac="gold"):
    """★§178★ 표에 없는 값은 지어내지 않고 그대로 돌려준다."""
    assert ai_insights._ac_label(ac) == ac


def test_empty_value_does_not_blank_the_sentence():
    """빈 값에 빈 문자열을 돌리면 「 100.0%」 가 된다 — 무엇의 비중인지 사라진다."""
    assert ai_insights._ac_label("") == ""


# ── 실제로 나가는 문장 ─────────────────────────────────────────────────────

def test_advice_sentences_name_kr_futures_in_korean():
    """`_data_advice` 가 짓는 문장에 영문 키가 0건이어야 한다."""
    holdings = [_h("kr_futures", "코스피200 선물", 7_000_000.0, 2.5),
                _h("stock", "삼성전자", 3_000_000.0, -1.2)]
    res = ai_insights._data_advice(holdings, 10_000_000.0)
    blob = " ".join(
        [res.tendency or "", res.summary or "", res.risk_level or ""]
        + [str(x) for x in (res.suggestions or [])]
    )
    assert "국내 선물" in blob, blob
    assert "kr_futures" not in blob, blob


def test_llm_prompt_names_kr_options_in_korean():
    """LLM 에 넘기는 컨텍스트도 같은 이름이어야 한다 — 그 글자가 요약으로 돌아온다."""
    holdings = [_h("kr_options", "코스피200 콜", 5_000_000.0, 4.0)]
    prompt = ai_insights._build_advice_prompt(holdings, 5_000_000.0)
    assert "국내 옵션" in prompt, prompt
    assert "kr_options" not in prompt, prompt


def test_korean_stock_sentences_unchanged():
    """★되던 것은 한 글자도 안 바뀐다★ 다섯 칸은 종전과 같은 글자다."""
    for ac, label in (("stock", "국내주식"), ("us_stock", "해외주식"),
                      ("spot", "코인 현물"), ("futures", "코인 선물")):
        assert ai_insights._ac_label(ac) == label
