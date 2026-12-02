"""텔레그램 [예] 등록이 싣는 「목표선 › 보유수량」(= 절반익절).

★★왜 생겼나 — 같은 창의 ⟪두 [예]⟫ 가 다른 전략을 만들었다(조각 `ᵈʳᵛ-ʰˢᵗᵉˡᵉᵍ`)★★
「AI 이미지 전략등록(배치)」 의 ⟪인앱 [예]⟫ 는 2026-10-09(`e5fea321b`)부터
`half_sell_pct` 를 싣는데(`alpha-desktop/src/lib/envHalfSellEntry.ts`
`envSentHalfSellPct`), ⟪[텔레그램 발송] 의 [예]⟫ 는 백엔드가 등록하고 그 사슬에
그 칸이 ★0건★ 이었다 ⟹ `half_sell_pct` 가 `None` 으로 남고 엔진은
`if strategy.half_sell_pct and …`(`app/engine/scheduled_strategy_engine.py:4823`)
라 절반매도 판정을 ★아예 하지 않는다★ ⟹ 환경설정 「보유수량 50%」 를 둔 고객이
텔레그램으로 받아 등록한 전략은 목표선에서 ★전량이 팔렸다★.

★★누구의 값을 싣는가 — ⟪발송자⟫ 가 아니라 ⟪누르는 사람⟫ 이다★★
이 배치는 운영자가 전체·세그먼트로 쏜다(`image_propose` 의 `target`). 제안에
발송자 PC 의 보유수량을 담아 두면 ⟪받은 고객 전원⟫ 이 자기가 고른 적 없는 방식으로
팔게 된다 — `venue`(그 종목이 몇 시까지 접수되는가 · 제안의 성질)와 달리 보유수량은
★회원 each 의 취향★ 이다. 그래서 등록 시점에 ⟪등록하는 그 회원⟫ 의 서버 설정
(`UserSettings.data['holdQtyPct']` · `PATCH /api/settings` 가 적는다)에서 읽는다.

★★어제와 같은 값이 실리는 회가 있다(§178)★★
그 회원이 PC 환경설정을 한 번도 저장하지 않았으면 서버에 그 칸이 ★없다★ ⟹
`None` ⟹ ★종전과 똑같은 전량 청산★ 이다. 기본값 `'100'` 을 저장한 회원도 같다.
없는 값을 지어내 절반을 남기지 않는다.
"""
from __future__ import annotations

import json
import logging
from typing import Any, Dict, Optional

from sqlalchemy.orm import Session

logger = logging.getLogger(__name__)

#: `PATCH /api/settings` 가 적는 칸 이름 — PC `settingsSync.ts` 의 `holdQtyPct` 와 같은 말.
HOLD_QTY_SETTING_KEY = "holdQtyPct"

#: 백엔드가 받는 범위의 사본 — `api/routes/scheduled_strategy.py:126` `ge=0.1, le=100`.
HALF_SELL_MIN_PCT = 0.1
HALF_SELL_MAX_PCT = 100.0


def settings_hold_qty_pct(data: Optional[Dict[str, Any]]) -> float:
    """저장된 보유수량(%). 없음·빈칸·숫자아님은 ★100(전량)★ 으로 읽는다.

    PC 전략 폼의 `Number(holdQty) || 100`(`StrategyForm.tsx`)·
    `envHoldQtyPct`(`envHalfSellEntry.ts`)와 ★같은 식★ 이다.
    """
    if not data:
        return 100.0
    raw = data.get(HOLD_QTY_SETTING_KEY)
    try:
        pct = float(raw)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return 100.0
    # JS `||` 는 0·NaN 을 떨어뜨린다 — 같은 꼴로 맞춘다.
    if not pct:
        return 100.0
    return pct


def settings_half_sell_applies(data: Optional[Dict[str, Any]]) -> bool:
    """절반익절을 쓰는 설정인가 — PC `envHalfSellApplies` 와 같은 판정이다.

    `holdLineMode == '자동보유선'` 이면 백엔드 자동보유선이 절반매도를 대신하므로
    싣지 않는다. 그 칸은 아직 서버로 오지 않지만(`settingsSync.ts` 「안 맞춘 것」)
    ★나중에 오는 날 두 경로가 갈라지지 않게★ 폼과 같은 규약으로 둔다.
    """
    if not data:
        return False
    if data.get("holdLineMode") == "자동보유선":
        return False
    pct = settings_hold_qty_pct(data)
    return 0 < pct < 100


def proposal_half_sell_pct(
    data: Optional[Dict[str, Any]],
    take_profit_pct_sent: Optional[float],
) -> Optional[float]:
    """이 등록이 실을 `half_sell_pct`. 안 실으면 `None`(= 종전 전량 청산).

    ★트리거는 ⟪그 등록이 실제로 싣는 목표선⟫ 이다★ 설정의 원값이 아니라 같은
    등록에 들어가는 `take_profit_pct` 를 받는다 — 화면이 적은 목표선과 다른 선에서
    절반이 나가면 거짓이 된다(PC `envSentHalfSellPct` 와 같은 규약).

    ★서버가 거절할 값을 만들지 않는다★ 범위 밖이면 ⟪조용히 뺀다⟫ — 깎아서
    싣지 않는다(화면과 다른 전략이 등록된다 · §178).
    """
    if not settings_half_sell_applies(data):
        return None
    try:
        tp = float(take_profit_pct_sent)  # type: ignore[arg-type]
    except (TypeError, ValueError):
        return None
    if tp != tp or tp in (float("inf"), float("-inf")):  # NaN·inf
        return None
    if tp < HALF_SELL_MIN_PCT or tp > HALF_SELL_MAX_PCT:
        return None
    return tp


def load_user_settings(db: Session, user_id: Optional[int]) -> Dict[str, Any]:
    """그 회원의 환경설정 블롭. 없으면 ★빈 dict★ (지어내지 않는다).

    베스트에포트 — 읽다 깨져도 등록 자체를 막지 않는다(그 회는 종전 동작인
    전량 청산으로 등록된다).
    """
    if user_id is None:
        return {}
    try:
        from app.models.models import UserSettings

        row = (
            db.query(UserSettings)
            .filter(UserSettings.user_id == user_id)
            .first()
        )
        if row is None or not row.data:
            return {}
        data = json.loads(row.data) if isinstance(row.data, str) else row.data
        return data if isinstance(data, dict) else {}
    except Exception as e:  # noqa: BLE001 — 등록을 막지 않는다
        logger.warning("[proposal-half-sell] 설정 조회 건너뜀 uid=%s: %s", user_id, e)
        return {}


def user_proposal_half_sell_pct(
    db: Session,
    user_id: Optional[int],
    take_profit_pct_sent: Optional[float],
) -> Optional[float]:
    """등록하는 그 회원의 서버 설정으로 `half_sell_pct` 를 정한다."""
    return proposal_half_sell_pct(load_user_settings(db, user_id), take_profit_pct_sent)
