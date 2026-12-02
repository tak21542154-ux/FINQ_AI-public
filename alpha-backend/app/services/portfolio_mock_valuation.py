"""모의계좌 금액을 ⟪실제로 있는 자리⟫ 에서 읽는 한 벌 (2026-10-08).

★왜 이 한 벌이 생겼나★ `portfolio_aggregator.build_user_portfolio` 는 인스턴스의
평가금액·가용현금을 `getattr(inst, "total_asset", 0)` · `getattr(inst,
"available_cash", 0)` 로 물었다. 그런데 **그 두 칸은 `TradingInstance` 에 없다** —
모델(`models.py`)의 칸은 `id`·`user_id`·`name`·`broker_type`·`asset_class`·
`account_no`·`is_mock`·`status`·`connection_type`·`auto_start`·`api_key_enc`·
`api_secret_enc`·`config`·`created_at`·`updated_at` 뿐이고, 런타임 마이그레이션
(`db/runtime_migrations.py`)이 뒤늦게 더한 넷(`asset_class`·`venue`·
`connection_type`·`auto_start`)에도 없다. 그래서 `getattr` 의 기본값 0 이 늘
돌아왔고 **모든 고객의 통합 포트폴리오 총자산이 언제나 0원**이었다.
(같은 함수의 `is_running` 이 같은 사유로 늘 False 였다 — `9442d5ee9` 가 닫았다.)

★모의계좌의 금액은 어디에 사는가★ `PaperAccountState` 다 — **회원 1인당 자산군별
1행**이고 `state` 는 `PaperAccount.to_dict()`(`cash`·`seed_cash`·`holdings`…)다.
인스턴스별이 **아니다** — 그래서 같은 자산군에 모의 인스턴스가 둘이면 금액을
인스턴스별로 쪼갤 수 없고, 이 한 벌은 그때 ⟪모른다⟫ 고 말한다(§178).

★현재가 없이 단정할 수 있는 것만 단정한다★ `cash` 는 시세가 필요 없는 **정확한
값**이다. 보유종목 평가금액은 현재가가 필요하다 — 보유가 **0종목인 회에만**
`stock_value = 0.0` 이 확정이고(그때 총자산 == 현금), 보유가 있으면 `None`
(=모른다)을 돌려준다. ★0 으로 대신 적지 않는다★ — 그것이 바로 이 결함이었다.
"""
from __future__ import annotations

from typing import Any

#: 자산군(`TradingInstance.asset_class`) → 모의계좌 자산군(`PaperAccountState.market`).
#: `stock` 만 이름이 다르다 — 이 저장소가 이미 쓰는 식과 글자까지 같다
#: (`routes/market_dashboard.py:491` `"kr_stock" if asset == "stock" else asset`).
PAPER_MARKET_BY_ASSET_CLASS: dict[str, str] = {
    "stock": "kr_stock",
    "us_stock": "us_stock",
    "crypto": "crypto",
    "spot": "spot",
    "futures": "futures",
}

#: 금액을 못 읽은 까닭 — 고객 화면이 그대로 적는다(새 어휘 0단어를 지키려
#: 「평가」·「현금」·「모의」 같이 이 앱이 이미 쓰는 말만 쓴다).
REASON_LIVE = "실계좌 금액은 증권사 조회가 필요합니다 — 계좌 화면에서 확인하세요."
REASON_NOT_OPENED = "아직 모의계좌를 열지 않았습니다."
REASON_SHARED = "같은 자산군의 모의계좌는 1개라 계좌별 금액으로 나눌 수 없습니다."
REASON_UNPRICED = "보유 종목의 현재가를 가져오지 못해 평가금액을 비웠습니다."


def paper_market_for(asset_class: str | None) -> str | None:
    """자산군 → 모의계좌 자산군. 모르는 값은 `None` — 조용히 국내주식으로
    떨어뜨리지 않는다(그러면 달러 계좌가 원화로 섞인다)."""
    return PAPER_MARKET_BY_ASSET_CLASS.get((asset_class or "").lower())


def amounts_from_paper_state(state: Any) -> dict[str, Any] | None:
    """`PaperAccountState.state` → {cash, stock_value, holdings_count, valued}.

    Returns:
        `None` — 상태가 비었거나 꼴이 dict 가 아니다(=계좌가 아직 없다).
        `stock_value` 는 보유 0종목인 회에만 `0.0` 이고, 보유가 있으면 `None`
        (=현재가가 필요해 모른다)다.
    """
    if not isinstance(state, dict) or not state:
        return None
    try:
        cash = float(state.get("cash") or 0.0)
    except (TypeError, ValueError):
        # 꼴을 모르는 값을 0 으로 읽지 않는다 — 그것이 이 결함의 꼴이었다.
        return None
    holdings = state.get("holdings")
    count = len(holdings) if isinstance(holdings, (dict, list)) else 0
    return {
        "cash": cash,
        "stock_value": 0.0 if count == 0 else None,
        "holdings_count": count,
        "valued": count == 0,
    }
