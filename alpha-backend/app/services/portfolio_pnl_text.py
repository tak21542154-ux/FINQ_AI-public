"""오늘 손익 금액 뒤 ⟪괄호 한 토막⟫ 을 짓는 한 벌 (2026-10-08).

★왜 한 벌인가★ `build_user_portfolio` 의 `summary.today_pnl_pct` 를 그리는 자리는
텔레그램 `/잔고`·`/수익` 과 AI 컨텍스트 셋이다. 세 자리가 각자 `:+.2f%` 를 적고
있었으므로, ⟪비율을 못 냈다⟫ 는 판정을 세 번 베껴 쓰면 한 곳만 고쳐지는 날이 온다.

★무엇이 잘못이었나★ 그 비율의 분모(`total_asset`)는 **어느 고객에게도 0 보다
커지지 않는다**(`portfolio_aggregator` 의 주석이 그 사슬을 적어 두었다) → 비율은
**언제나 `0.00%`** 였고, 오늘 50만원을 번 고객이 「▲ 500,000 (+0.00%)」 를 읽었다.
그 0 은 「안 벌었다」가 아니라 「비율을 낼 분모가 없다」다(§178).

★새 어휘 0단어★ 「수익률」·「미확인」 은 이 저장소가 이미 쓰는 말이다.
"""
from __future__ import annotations

#: 비율을 못 낸 회의 괄호 — 수를 적지 않는다.
PNL_PCT_UNKNOWN_TEXT = "(수익률 미확인)"


def today_pnl_pct_text(pct: float | None, known: bool | None) -> str:
    """오늘 손익 금액 뒤에 붙는 괄호.

    Args:
        pct: `summary.today_pnl_pct`.
        known: `summary.today_pnl_pct_known`. **`False` 인 회에만** 글자가 바뀐다 —
            `None`(낡은 호출부·칸 없음)은 종전과 한 글자도 같다.
    """
    if known is False:
        return PNL_PCT_UNKNOWN_TEXT
    try:
        return f"({float(pct or 0.0):+.2f}%)"
    except (TypeError, ValueError):
        # 꼴을 모르는 값을 0 으로 읽지 않는다 — 그것이 이 결함의 꼴이었다.
        return PNL_PCT_UNKNOWN_TEXT


# ── 「오늘 PnL」 이 ⟪확정된 수인가⟫ 를 말하는 한 벌 (2026-10-08) ──────────────
# ★무엇이 잘못이었나 — 소스로 따라갔다(추측 0건)★ 실전 엔진은 매도 주문이
#   **접수(ack)만 된** 회에도 행을 청산으로 닫고, `realized_pnl` 을 ⟪그 시점
#   현재가⟫ 로 계산해 넣는다(`scheduled_strategy_engine:2701~2727` ·
#   `exit_fill_confirmed = False` · `exit_fill_source = 'assumed_ack'`).
#   나중에 재폴링·대사가 **진짜 체결가로 되쓰면**(`_sync_strategy_fill:958~963`)
#   그 수가 말없이 바뀐다.
# ★그래서 전략 한 줄은 2026-09-26 부터 그것을 적고 있었다★ PC·폰 둘 다
#   `lib/scheduledExitPending.EXIT_PNL_UNCONFIRMED_NOTE` 로 「청산 체결 확인 중 —
#   확정되면 이 실현손익이 바뀔 수 있습니다.」 를 적는다.
# ★그런데 그 줄들을 ⟪더한 수⟫ 는 0글자였다★ `build_user_portfolio` 는
#   오늘 청산된 행의 `realized_pnl` 을 전부 더하면서 `exit_fill_confirmed` 를
#   **한 번도 보지 않았다** → 폰 「통합 포트폴리오」·텔레그램 `/잔고`·`/수익`·
#   AI 코파일럿 컨텍스트가 그 합을 **확정된 실현손익처럼** 내보냈다(§178).
# ★새 어휘 0단어★ 아래 두 토막은 위 PC·폰 한 벌의 문장을 **글자 그대로** 쓴다.
# ★판정은 전략 한 줄과 같은 잣대다★ 라우트 `_to_dict` 가
#   `bool(getattr(s, "exit_fill_confirmed", False))` 로 싣는 그 값이고, 화면은
#   그것이 `False` 인 회에 말한다 — 집계가 다른 잣대를 쓰면 같은 매매를 두고
#   목록과 합계가 서로 다른 말을 한다.

#: 확정 전 청산이 섞인 합계 뒤에 붙는 고지의 ⟪뒷토막⟫ — PC·폰과 글자까지 같다.
PNL_UNCONFIRMED_TAIL = "확정되면 이 실현손익이 바뀔 수 있습니다."


def today_pnl_unconfirmed_note(unconfirmed_exits: int | None) -> str:
    """오늘 PnL 합계 아래에 붙일 고지. 0건·`None` 이면 **0글자**(침묵한다).

    Args:
        unconfirmed_exits: `summary.unconfirmed_exits` — 오늘 청산된 행 중
            `exit_fill_confirmed` 가 False 인 건수.
    """
    try:
        n = int(unconfirmed_exits or 0)
    except (TypeError, ValueError):
        # 꼴을 모르는 값으로 「확인 중이다」 를 단정하지 않는다(§178).
        return ""
    if n <= 0:
        return ""
    return f"청산 체결 확인 중인 {n}건이 포함된 수 — {PNL_UNCONFIRMED_TAIL}"
