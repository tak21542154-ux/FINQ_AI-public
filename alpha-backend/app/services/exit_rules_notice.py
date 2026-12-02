"""매수 체결 알림의 「매도 조건 모니터링 시작 — …」 한 줄 — ★엔진이 실제로 평가하는 것만 적는다★.

★지어낸 문제가 아니다 — 엔진 소스로 셌다(2026-10-17 · 추측 0건)★

이 한 줄은 `scheduled_strategy_engine.py:4628` 이 ⟪진입이 체결된 그 순간⟫ 고객 폰으로
보내는 푸시의 둘째 줄이다. 종전 글자는 조건 없이 이랬다 ::

    f"매도 조건 모니터링 시작 — TP +{strategy.take_profit_pct}% / SL -{strategy.stop_loss_pct}%"

★그런데 엔진은 그 둘을 ⟪안 보는 회⟫ 가 넷이다★ 전부 고객이 화면에서 켤 수 있는 설정이다 ::

⑴ ★보유선(`hold_line_pct`)을 켠 회 — 손절선은 ⟪한 번도 안 읽힌다⟫★
   `_check_exit_condition:803~808` 이
   `if hold_line and hold_line > 0: … elif change_pct <= -abs(strategy.stop_loss_pct or 999)`
   라 ★`elif`★ 다. 보유선 -8% 로 등록한 고객의 폰에 「SL -1.5%」 가 떴고, 그 고객은
   ⟪-1.5% 에서 끊긴다⟫ 고 읽는다 — 실제로는 -8% 까지 내려간다.

⑵ ★자동보유선(`auto_hold_enabled`)을 켠 회 — 목표선(익절)이 ⟪한 번도 안 읽힌다⟫★
   `scheduled_strategy_engine.py:4820` 이 그 가지 끝에서
   `return  # 자동보유선 관리 중 — 정규 매도 로직 스킵` 한다. 그 가지가 쓰는 것은
   계단 청산과 ★하드 스탑(`stop_loss_pct`)★ 둘뿐이다(`:4814`) — 보유선도 안 본다.

⑶ ★목표선이 0 인 회 — 익절이 ⟪영원히 평가되지 않는다⟫★
   `_check_exit_condition:799` 가 `if change_pct >= (strategy.take_profit_pct or 999)` 라
   0 은 `999` 로 떨어진다. 그런데 폰에는 「TP +0%」 가 떴다 — ⟪본전에 판다⟫ 로 읽힌다.
   ★이 값은 실제로 들어온다★ 등록 스키마가 `take_profit_pct: float = 2.0` 으로
   ★`ge=` 가 없고★(`routes/scheduled_strategy.py:115`), 같은 파일의
   `scheduled_immediate_tp_exit_reason` 이 0 을 ⟪일부러 막지 않는다⟫ —
   「보유선만으로 끊겠다는 고객이 실제로 있다」 고 그 docstring 이 적어 두었다.

⑷ ★손절선이 0 인 회 — 손절이 ⟪영원히 평가되지 않는다⟫★ 같은 `or 999` 다
   (`:808` · 보유선 가지 안의 하드 스탑도 `if strategy.stop_loss_pct and …` 로 0 은 꺼진다).
   그런데 폰에는 「SL -0%」 가 떴다 — ⟪조금만 빠져도 판다⟫ 로 읽힌다.

★그리고 트레일링은 ⟪적은 적이 0번⟫ 이었다★ `:812` 가
`if strategy.trailing_arm_pct and strategy.trailing_distance_pct and high_price > 0:`
로 실제 청산을 내는데 이 줄에는 0글자였다 — 위 ⑶⑷ 로 익절·손절이 둘 다 꺼진 전략은
「조건이 하나도 없다」 가 ★거짓★ 이 되므로, 세지 않고는 ⟪없다⟫ 고 말할 수 없다(§178).

★이 한 벌이 하는 일★ 위 네 가지와 트레일링을 ⟪엔진과 같은 문⟫ 으로 세어, **평가되는
조건만** 적는다. 평가되지 않는 수는 ★적지 않는다★ — 가리는 것이 아니라, 안 보는 값을
「모니터링 시작」 이라고 말하지 않는 것이다.

★어휘를 새로 짓지 않았다★ `TP`·`SL` 두 토막은 종전 글자 그대로고(둘 다 도는 회는
★한 글자도 안 바뀐다★), 새로 쓰는 낱말은 제품이 이미 쓰는 「보유선」·「자동보유선」·
「트레일링」 셋뿐이다(`models.py:594` · `routes/scheduled_strategy.py:1109~`).

★이 파일은 주문을 내지 않는다★ 글자만 만든다 — `_LIVE_ORDER_ENABLED` · 주문 전송 ·
청산 판정 ★0줄★. 엔진의 문을 ⟪읽어서 옮겨 적을⟫ 뿐이라 매도 동작은 한 글자도 안 바뀐다.
"""
from __future__ import annotations

from typing import Any, Optional

__all__ = ["EXIT_RULES_NONE_TEXT", "entry_fill_exit_rules_text"]


# 평가되는 조건이 0개인 회에 적는 말. ★「만료까지 보유한다」 고 단정하지 않는다★ —
# 이 자리에서 아는 것은 ⟪이 다섯 문을 엔진이 안 본다⟫ 하나다(§178).
EXIT_RULES_NONE_TEXT = (
    "매도 조건 모니터링 — 엔진이 평가할 청산 조건이 없습니다"
    "(목표선·손절선·보유선·트레일링이 모두 꺼져 있습니다)"
)


def _pos(v: Any) -> Optional[float]:
    """0보다 큰 실수면 그 값, 아니면 `None`.

    엔진의 `or`/`and` 문이 0·`None`·빈값을 똑같이 ⟪꺼짐⟫ 으로 보는 그 자리와 같은 잣대다.
    `NaN`·`inf` 는 ⟪잰 값이 아니다⟫ 로 보고 `None` 이다 — 지어내 적지 않는다.
    """
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    if f != f or f in (float("inf"), float("-inf")):
        return None
    return f if f > 0 else None


def _magnitude(v: Any) -> Optional[float]:
    """손절선의 ⟪크기⟫. 0·`None`·`NaN`·`inf` 면 `None`.

    엔진은 손절을 `-abs(strategy.stop_loss_pct or 999)` 로 쓴다
    (`_check_exit_condition:808`) — 부호가 어느 쪽이든 ★같은 크기★ 로 돈다.
    종전 글자는 `-{strategy.stop_loss_pct}` 라 `-1.5` 로 저장된 회에
    「SL --1.5%」 를 적었다.
    """
    try:
        f = float(v)
    except (TypeError, ValueError):
        return None
    if f != f or f in (float("inf"), float("-inf")):
        return None
    return abs(f) if f != 0 else None


def _num(v: float) -> str:
    """종전 f-string(`{strategy.take_profit_pct}`)과 ★같은 글자★.

    파이썬 `float` 의 기본 표기 그대로라 `2.0` 은 「2.0」 이다 — 둘 다 도는 회에
    한 글자도 안 바뀌게 하려고 꼴을 바꾸지 않는다.
    """
    return f"{v}"


def entry_fill_exit_rules_text(
    *,
    take_profit_pct: Any,
    stop_loss_pct: Any,
    hold_line_pct: Any = None,
    auto_hold_enabled: Any = False,
    trailing_arm_pct: Any = None,
    trailing_distance_pct: Any = None,
) -> str:
    """매수 체결 푸시의 「매도 조건 모니터링 시작 — …」 한 줄.

    ★인자는 전부 `ScheduledStrategy` 의 칸 그대로다★ 엔진이 그 칸을 보는 순서·문을
    그대로 옮겼다(위 머리말 ⑴~⑷). 값을 고치거나 보간하지 않는다.
    """
    parts: list[str] = []

    sl = _magnitude(stop_loss_pct)
    if auto_hold_enabled:
        # ⑵ 이 가지는 계단 청산 + 하드 스탑뿐이다 — 목표선·보유선·트레일링을 안 본다.
        parts.append("자동보유선 단계 청산")
        if sl is not None:
            parts.append(f"SL -{_num(sl)}%")
        return "매도 조건 모니터링 시작 — " + " / ".join(parts)

    tp = _pos(take_profit_pct)
    if tp is not None:
        parts.append(f"TP +{_num(tp)}%")

    hold = _pos(hold_line_pct)
    if hold is not None:
        # ⑴ 보유선이 서면 손절선은 `elif` 라 한 번도 안 읽힌다.
        parts.append(f"보유선 -{_num(hold)}%")
    elif sl is not None:
        parts.append(f"SL -{_num(sl)}%")

    arm = _pos(trailing_arm_pct)
    dist = _pos(trailing_distance_pct)
    if arm is not None and dist is not None:
        parts.append(f"트레일링 +{_num(arm)}% 후 -{_num(dist)}%")

    if not parts:
        return EXIT_RULES_NONE_TEXT
    return "매도 조건 모니터링 시작 — " + " / ".join(parts)
