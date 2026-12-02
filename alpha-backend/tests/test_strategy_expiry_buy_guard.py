"""만료된 전략 — 보유분은 관리하되 신규 매수는 하지 않는다 (사전 동의 범위).

★고친 문제★
    만료 검사는 `status == "pending_entry"` 일 때만 동작했다. 이미 진입해
    포지션을 들고 있으면(`entered`) 만료가 **무시되고** 전략이 계속 평가됐다.

    포지션의 손절·익절을 계속 관리하는 것 자체는 옳다 — 만료됐다고 보유분을
    방치하거나 강제 청산하는 쪽이 더 위험하다.

    문제는 **추가 매수까지 계속됐다**는 점이다. 물타기(DCA)·분할매수는 새 자금을
    넣는 행위이고, 고객은 "이 날짜까지" 라는 조건으로 사전 동의했다.
    그 날짜가 지난 뒤의 신규 매수는 동의 범위를 벗어난다.
"""

from datetime import datetime, timedelta, timezone

import pytest

from app.engine.scheduled_strategy_engine import _expired_blocks_buy


class _S:
    id = 12345
    user_id = 1
    symbol = "005930"

    def __init__(self, expires_at):
        self.expires_at = expires_at


class TestExpiryBuyGuard:
    def test_no_expiry_never_blocks(self):
        """만료일을 안 정한 전략은 계속 매수할 수 있다."""
        assert _expired_blocks_buy(_S(None), "진입") is False

    def test_future_expiry_does_not_block(self):
        future = datetime.now(timezone.utc) + timedelta(days=1)
        assert _expired_blocks_buy(_S(future), "진입") is False

    def test_past_expiry_blocks(self):
        past = datetime.now(timezone.utc) - timedelta(minutes=1)
        assert _expired_blocks_buy(_S(past), "진입") is True

    def test_naive_datetime_is_treated_as_utc(self):
        """★SQLite 는 tz-naive 로 저장한다★

        보정하지 않으면 naive/aware 비교에서 TypeError 가 나고, 그 예외가
        평가 전체를 죽여 **매매가 조용히 멈춘다**(엔진 다른 곳에도 같은 보정이 있다).
        """
        naive_past = datetime.utcnow() - timedelta(hours=1)
        assert _expired_blocks_buy(_S(naive_past), "진입") is True

        naive_future = datetime.utcnow() + timedelta(hours=1)
        assert _expired_blocks_buy(_S(naive_future), "진입") is False

    def test_records_reason_for_the_screen(self):
        """왜 안 샀는지가 화면에 보여야 한다(§178)."""
        import inspect

        src = inspect.getsource(_expired_blocks_buy)
        assert "_record_check" in src
        assert "보유분" in src, "매도는 계속된다는 사실을 고객에게 알려야 한다"


class TestWiring:
    @pytest.mark.parametrize(
        "func_name", ["_execute_entry", "_execute_dca_add", "_split_buy_tranche"]
    )
    def test_every_buy_path_checks_expiry(self, func_name):
        import inspect

        from app.engine import scheduled_strategy_engine as eng

        src = inspect.getsource(getattr(eng, func_name))
        assert "_expired_blocks_buy" in src, (
            f"{func_name} 이 만료 후에도 매수한다 — 동의 범위를 벗어난다"
        )

    def test_sell_paths_are_not_blocked(self):
        """★매도는 절대 막지 않는다★

        만료됐다고 보유 포지션을 정리하지 못하게 하는 것이 훨씬 위험하다.
        라이센스 게이트와 같은 원칙이다.
        """
        import inspect

        from app.engine import scheduled_strategy_engine as eng

        for name in ("_execute_exit", "_execute_half_sell", "_split_sell_tranche"):
            src = inspect.getsource(getattr(eng, name))
            assert "_expired_blocks_buy" not in src, (
                f"{name} 에 만료 차단이 걸렸다 — 고객이 보유분을 못 판다"
            )

    def test_pending_entry_expiry_path_still_exists(self):
        """★기존 동작을 지우지 않았는지★ — 미진입 전략은 여전히 'expired' 로 종료된다."""
        import inspect

        from app.engine import scheduled_strategy_engine as eng

        src = inspect.getsource(eng._evaluate_one)
        assert 'status == "pending_entry"' in src
        assert '"expired"' in src


class TestExpiryGuardIsDefensive:
    """★해석 불가능한 만료일이 매매를 죽이면 안 된다★

    기존 라이센스 게이트 테스트(MagicMock 전략)가 이 결함을 잡아냈다.
    `expires_at` 이 datetime 이 아니면 비교에서 TypeError 가 나고, 그 예외가
    전략 평가 전체를 죽여 **매매가 조용히 멈춘다.**
    (같은 이유로 엔진 다른 곳에도 tz 보정이 들어가 있다.)

    손상된 값 하나로 고객 전략을 세우는 것보다, 통과시키고 크게 로그를 남기는
    편이 낫다 — 한도 판정(`_limit_blocks_buy`)과 같은 원칙이다.
    """

    @pytest.mark.parametrize(
        "bad", ["2026-01-01", 12345, object(), [], {"a": 1}]
    )
    def test_unparseable_expiry_does_not_raise(self, bad):
        assert _expired_blocks_buy(_S(bad), "진입") is False

    def test_mock_object_does_not_raise(self):
        """테스트 스텁(MagicMock)에도 견뎌야 한다 — 실제로 여기서 터졌다."""
        from unittest.mock import MagicMock

        assert _expired_blocks_buy(_S(MagicMock()), "진입") is False

    def test_valid_expiry_still_blocks(self):
        """★방어 코드가 기능을 무력화하지 않았는지★"""
        past = datetime.now(timezone.utc) - timedelta(minutes=1)
        assert _expired_blocks_buy(_S(past), "진입") is True
