# -*- coding: utf-8 -*-
"""한도를 **못 잰 채** 통과한 주문은 고객에게도 그렇게 말해야 한다.

★고친 문제★
    `_limit_blocks_buy` 는 세 갈래다.

        ① 한도 안  → False (막지 않음)   · 카드 0건  ← 옳다, 할 말이 없다
        ② 한도 초과 → True  (막음)       · 카드에 「차단 — 사유」
        ③ ★조회 실패 → False (막지 않음)★ · 카드 **0건**  ← 여기가 침묵이었다

    ③ 은 조회가 터져서 «재지 못한» 것인데, 화면에서는 ① 과 **구분되지 않았다.**
    고객은 오늘 누적 매수가 등급 한도 안이라 통과한 것인지, 아무도 세지 못한 채
    나간 것인지 알 수 없었다 — 사실은 `logger.warning` 한 줄에만 있었고 고객은
    서버 로그를 못 본다.

    → 막는 판정은 **한 줄도 안 바꾼다**(정상 주문을 죽이지 않는다는 판단은 옳다).
      못 쟀다는 사실만 카드(`last_check_note`)에 적는다(§178).

★예외 «본문» 은 적지 않는다★
    DB 조회 실패 문구에는 접속 문자열이 섞여 나올 수 있다. 종류(클래스명)만
    적어도 고객은 「재졌는가 아닌가」를 가릴 수 있다.
"""

from unittest.mock import MagicMock

import pytest

import app.engine.scheduled_strategy_engine as eng


class _LimitLookupBoom(RuntimeError):
    """한도 조회가 터지는 꼴 — 본문에 새면 안 되는 것을 일부러 담았다."""


_SECRET = "postgresql://finq:s3cr3t@db.internal:5432/alpha"


class _Live:
    is_mock = False


class _Mock:
    is_mock = True


class _S:
    id = 4242
    user_id = 4242
    symbol = "005930"


@pytest.fixture
def boom(monkeypatch):
    """한도 조회만 터뜨린다 — 카드 기록은 따로 잡아 본다."""
    note = MagicMock()
    monkeypatch.setattr(eng, "_record_check", note)
    monkeypatch.setattr(eng, "_audit_real_order", MagicMock())

    class _Session:
        def query(self, *a, **k):
            raise _LimitLookupBoom(f"could not connect: {_SECRET}")

        def close(self):
            pass

    monkeypatch.setattr(eng, "SessionLocal", lambda: _Session())
    return note


def _call(label="진입", qty=1, price=10_000, broker=None):
    return eng._limit_blocks_buy(_S(), broker or _Live(), qty, price, label)


class TestUnmeasuredLimitReachesTheCard:
    """못 잰 것은 «잰 뒤 통과» 와 달라야 한다."""

    def test_lookup_failure_still_does_not_block(self, boom):
        """★막는 판정은 그대로다★ 조회가 터져도 주문을 죽이지 않는다."""
        assert _call() is False

    def test_lookup_failure_writes_the_reason(self, boom):
        """카드에 «못 쟀다» 가 적혀야 한다 — 로그는 고객이 못 본다."""
        _call()
        assert boom.call_count == 1, "한도를 못 잰 채 통과했는데 카드는 그대로였다"
        sid, text = boom.call_args[0][0], boom.call_args[0][1]
        assert sid == _S.id
        assert "한도" in text, f"무엇을 못 쟀는지가 없다: {text}"
        assert "확인하지 못했습니다" in text, f"«못 쟀다» 가 없다: {text}"

    def test_note_says_the_order_was_not_blocked(self, boom):
        """★«막혔다» 로 읽히면 고객이 손으로 사러 간다★ 막지 않았음을 적는다."""
        _call()
        text = boom.call_args[0][1]
        assert "막지 않았습니다" in text, f"주문이 막힌 줄로 읽힌다: {text}"
        assert "차단" not in text, f"막지 않았는데 «차단» 이라고 적었다: {text}"

    def test_note_says_what_the_customer_should_watch(self, boom):
        """못 쟀으면 **무엇이 위험한지**까지 적는다 — 누적이 한도를 넘었을 수 있다."""
        _call()
        text = boom.call_args[0][1]
        assert "한도를 넘었을 수 있습니다" in text, f"위험이 안 적혔다: {text}"

    def test_note_carries_the_label(self, boom):
        """진입·추가매수·분할매수 중 **어느 주문**인지가 있어야 한다."""
        for label in ("진입", "2차 추가매수", "분할매수"):
            boom.reset_mock()
            _call(label=label)
            assert label in boom.call_args[0][1]

    def test_note_shows_the_kind_but_never_the_body(self, boom):
        """★시크릿 위생★ 종류만 적고 예외 본문은 안 적는다."""
        _call()
        text = boom.call_args[0][1]
        assert "_LimitLookupBoom" in text, f"무슨 실패인지 종류가 없다: {text}"
        assert _SECRET not in text, "예외 본문이 그대로 새어 카드에 접속 문자열이 찍혔다"
        assert "postgresql" not in text and "s3cr3t" not in text

    def test_note_fits_the_column(self, boom):
        """`last_check_note` 는 200자에서 잘린다 — 가장 긴 꼴도 들어가야 한다."""
        _call(label="9차 추가매수")
        assert len(boom.call_args[0][1]) <= 200


class TestQuietPathsStayQuiet:
    """★회귀★ 못 잰 것이 아니면 이 문장을 적으면 안 된다."""

    def test_mock_broker_writes_nothing(self, boom):
        """모의투자는 한도를 재지 않는다 — 잴 일이 없으니 할 말도 없다."""
        assert _call(broker=_Mock()) is False
        boom.assert_not_called()

    @pytest.mark.parametrize("qty,price", [(0, 1000), (10, 0), (-5, 1000)])
    def test_zero_amount_writes_nothing(self, boom, qty, price):
        """금액이 0 이하면 판정 대상이 아니다 — 수량 0 은 다른 곳이 적는다."""
        assert _call(qty=qty, price=price) is False
        boom.assert_not_called()

    def test_normal_pass_writes_nothing(self, monkeypatch):
        """★한도 «안» 이라 통과한 것은 그대로 조용해야 한다★

        여기까지 문장을 적으면 30초마다 카드가 덮어써져, 정작 고객이 봐야 할
        직전 점검 사유가 밀려난다.
        """
        note = MagicMock()
        monkeypatch.setattr(eng, "_record_check", note)
        monkeypatch.setattr(eng, "_audit_real_order", MagicMock())
        assert eng._limit_blocks_buy(_S(), _Live(), 1, 10_000, "진입") is False
        note.assert_not_called()
