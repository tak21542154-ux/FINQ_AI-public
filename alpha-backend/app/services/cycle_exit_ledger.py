"""반복매매의 «끝난 사이클» 장부(`TradeLog.event == "cycle_exit"`)를 읽는 한 벌.

★왜 장부를 따로 읽는가 (2026-09-19)★
반복매매는 청산 뒤 곧바로 재무장된다(`scheduled_strategy_engine._maybe_recurse`) —
그 순간 `ScheduledStrategy` 행은 `pending_entry` 로 되돌아가고 `realized_pnl`·
`realized_pnl_pct`·`exit_reason`·`exit_filled_at` 이 지워진다. 그런데 집계하는
자리는 전부 `status == "exited"` 를 걸러 세므로 **끝난 사이클은 재무장되는 그
순간 모든 집계에서 사라진다.** 그래서 지우기 직전의 값을 감사 원장에 한 행으로
남기고(`CYCLE_EXIT_EVENT`), 집계가 그 행을 함께 센다.

★한 사이클은 정확히 한 번 세어진다★ 이 행은 **재무장에 성공한 사이클에만**
쓰인다. 재무장하지 않고 끝난 사이클(마지막 사이클·만료·반복매매 아님)은
`ScheduledStrategy` 가 `exited` 로 남아 종전대로 세어진다 — 두 장부가 겹치지 않는다.

★읽는 곳이 둘이 되어 여기로 모았다★ 장 마감 알림(`closing_pnl`)이 먼저 읽었고
이제 폰 「예약매매 성과」 카드(`scheduled_strategy.my_scheduled_performance`)도
읽는다. meta 를 파싱하는 규칙이 두 벌이 되면 한쪽만 고쳐져 두 화면이 서로 다른
수를 말하게 된다.
"""
from __future__ import annotations

import json
import logging
from typing import Any, Dict, Optional

logger = logging.getLogger(__name__)

#: `_maybe_recurse` 가 meta 에 담는 칸 이름 — 여기서만 적는다.
PNL_KEY = "realized_pnl"
PCT_KEY = "realized_pnl_pct"
REASON_KEY = "exit_reason"
CYCLE_KEY = "cycle"


def read_cycle_meta(meta_json: Optional[str]) -> Dict[str, Any]:
    """`cycle_exit` 행의 meta 를 딕셔너리로. 못 읽으면 빈 딕셔너리.

    ★건수를 지우지 않는다★ meta 가 깨졌거나 비어 있어도 **행은 그대로 센다** —
    청산은 실제로 있었다. 금액만 «안 채워진 칸» 으로 0 이 된다. 못 읽은 것은
    로그에 남긴다(조용히 사라지지 않게).
    """
    if not meta_json:
        return {}
    try:
        parsed = json.loads(meta_json)
    except Exception as e:  # noqa: BLE001 — 한 행 때문에 그 고객 집계를 버리지 않는다
        logger.warning("[CycleExit] meta 를 못 읽었다 — 0원으로 세고 건수는 남긴다: %s", e)
        return {}
    return parsed if isinstance(parsed, dict) else {}


def as_amount(raw: Any, *, field: str = PNL_KEY) -> float:
    """meta 의 수 칸 하나를 float 로. 수가 아니면 0.0(건수는 남긴다)."""
    try:
        return float(raw or 0.0)
    except (TypeError, ValueError):
        logger.warning("[CycleExit] %s 가 수가 아니다(%r) — 0 으로 센다", field, raw)
        return 0.0


def cycle_pnl(meta_json: Optional[str]) -> float:
    """그 사이클의 실현손익(정산 통화 그대로). 못 읽으면 0.0."""
    return as_amount(read_cycle_meta(meta_json).get(PNL_KEY))


def cycle_pnl_pct(meta_json: Optional[str]) -> float:
    """그 사이클의 수익률(%). 통화와 무관한 값이다. 못 읽으면 0.0."""
    return as_amount(read_cycle_meta(meta_json).get(PCT_KEY), field=PCT_KEY)
