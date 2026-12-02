"""★§178★ WILD_SNIPER 봇의 「누적 PnL」이 «잰 값» 인가, «메모리에 남아 있던 것» 인가.

왜 필요한가(2026-09-16 실측, BACKLOG ᵃ⁴-②′ᶜ 를 재다가 나왔다):
  봇의 집계 `SniperStats` 는 **프로세스 메모리에만** 산다.
    · `wild_sniper.py:152` 주석은 「누적은 파일에 영속」이라 적어 두었지만, 그 파일에
      적는 코드가 **0곳**이다(`json.dump`·`pickle`·저장 경로 grep 0건 — 있는 파일
      쓰기는 거래 CSV 한 벌뿐이다). `pnl_total` 이 오르는 자리는 자정 리셋
      (`:551` `self.stats.pnl_total += self.stats.pnl_today`) 하나이고, 그 값은
      **재시작마다 0 으로 돌아간다.**
    · 그런데 화면은 그 0 을 「누적 PnL +0.00」이라고 **사실로** 적는다
      (`WildSniperPanel.tsx:400`). 고객은 실자금으로 낸 손익을 본전으로 읽는다.
  ★진실원본은 이미 DB 에 있다★ 청산된 거래는 한 건도 빠짐없이 `sniper_bot_trades`
  에 `pnl_usdt` 와 함께 적힌다(`wild_sniper.py:_persist_trade`). 재시작을 넘어
  남는 것은 이쪽뿐이다.

★합계를 새로 «만들지» 않는다★ 여기서 하는 것은 이미 적혀 있는 청산 거래의 손익을
  더하는 것뿐이다. 미실현(보유 중) 손익은 이 표에 없으므로 **더하지 않는다** —
  봇의 `pnl_total` 도 청산분만 쌓는 같은 뜻이다.
"""

from __future__ import annotations

import math
from typing import Any, Optional, Sequence


def recorded_pnl_total(values: Sequence[Any]) -> tuple[Optional[float], bool]:
    """청산 거래의 `pnl_usdt` 들을 더한 «누적 실현손익» 과, 그것이 잰 값인지.

    · 거래가 0건이면 `(0.0, True)` — ★잰 0 은 0 이다★ 청산된 거래가 없으면 실현
      손익은 실제로 0 이다(§178: 「모름」으로 밀어도 거짓이다).
    · 한 건이라도 손익 칸이 숫자가 아니면 `(None, False)` — ★일부만 더한 합계를
      「누적」이라 부르지 않는다★ 모자란 합계는 틀린 합계다.
    · DB JSON 왕복으로 문자열이 되어 돌아온 숫자까지만 받는다
      (`coin_pnl_measured()` 와 같은 규칙).
    """
    total = 0.0
    for v in values:
        num = _as_finite_number(v)
        if num is None:
            return None, False
        total += num
    return total, True


def _as_finite_number(v: Any) -> Optional[float]:
    if isinstance(v, bool):
        # 파이썬에서 bool 은 int 다 — 손익으로 받아 주면 True 가 1 USDT 가 된다.
        return None
    if isinstance(v, (int, float)):
        f = float(v)
        return f if math.isfinite(f) else None
    if isinstance(v, str) and v.strip():
        try:
            f = float(v)
        except ValueError:
            return None
        return f if math.isfinite(f) else None
    return None


# ── 빈 장부는 «잰 0» 이 아니다 ────────────────────────────────────────────────
#
# ★2026-09-19 · 소스로 셌다 · 추측 0건★ 위 `recorded_pnl_total` 의 「거래가 0건이면
#   잰 0 이다」 는 **장부에 적히는 길이 있을 때** 옳은 말이다. 그런데 이 장부
#   (`sniper_bot_trades`)에 행을 적는 곳은 `wild_sniper._persist_trade` **한 곳**
#   뿐이고(`SniperBotTrade(` 전수 1건 — 모델 정의 제외), 그 함수까지 닿는 길이 없다:
#     · `_persist_trade` 를 부르는 곳은 `_close_position` 하나.
#     · `_close_position` 을 부르는 곳은 `_liquidate_all` 하나이고, 그것은
#       `self.positions` 를 돈다.
#     · `self.positions[...] = ...` 이 실행되는 곳은 **`_close_position` 자신의
#       실패 되돌리기 한 줄**(`wild_sniper.py:772`)뿐이다 — 새 포지션을 담는 곳이
#       0곳이다. v9 LEGAL 에서 봇은 주문을 내지 않고 신호만 알린다(`_try_entry`).
#   즉 이 표는 **구조적으로 영영 비어 있다.** 그 0 을 「전체 청산분 +0.00」이라고
#   적으면, 고객은 «내 봇은 지금까지 본전» 으로 읽는다 — 실제로는 이 제품이 봇의
#   청산을 한 건도 적지 않는다는 뜻이다(§178: 안 잰 것에 이름을 붙이지 않는다).
#
# ★행이 한 건이라도 있으면 종전 그대로다★ 그때는 정말로 잰 합계다.


def ledger_pnl_total(
    values: Sequence[Any], row_count: int
) -> tuple[Optional[float], bool]:
    """장부에 적힌 청산 손익의 합과, 그것이 «잰 값» 인지.

    · `row_count == 0` 이면 `(None, False)` — 빈 장부는 잰 0 이 아니다(위 주석).
    · 그 밖에는 `recorded_pnl_total` 그대로.
    """
    if row_count <= 0:
        return None, False
    return recorded_pnl_total(values)
