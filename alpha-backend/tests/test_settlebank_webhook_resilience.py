"""세틀뱅크 웹훅 정합성·내구성 회귀 고정 (실결제 경로).

발견한 결함 두 가지 — 둘 다 **고객 돈이 들어왔는데 라이센스가 꼬이는** 경로다.

① 예외 처리가 전무했다.
   핸들러 본문에 "세틀뱅크 규약상 항상 0000 반환해야 함" 이라는 주석이 있으면서
   정작 try/except 가 없었다. DB 일시 장애·텔레그램 발송 예외·동시 수신
   (unique order_no 충돌)·이상 payload 무엇이든 예외가 나면 FastAPI 가 **500**
   을 돌려주고, 세틀뱅크는 그것을 실패로 보고 **재전송을 반복**한다.
   → 어떤 경우에도 `resCd=0000` 을 돌려주고 오류는 로그·텔레그램으로 올린다.

② 신규 라이센스 발급이 2단 커밋이었다.
   `create_license()` 가 내부에서 commit 하므로 라이센스가 먼저 커밋되고,
   결제 이력(status='pending')은 그 다음 커밋을 기다렸다. 그 사이에 프로세스가
   죽으면 **라이센스는 발급됐는데 결제 이력은 pending** 으로 남는다. 재전송은
   unique(order_no) 에 걸려 duplicate 로 무시되므로 불일치가 영구화된다.
   → 한 트랜잭션으로 합쳤다(고정은 test_settlebank_db.py 쪽에 함께 둔다).

③ 동시 수신 경합.
   ①의 중복 SELECT 를 통과한 뒤 다른 워커가 먼저 INSERT 하면 flush 에서
   IntegrityError 가 난다. 이 예외는 **라이센스 연장보다 앞서** 터지므로
   이중 연장은 원래 없었지만, 처리되지 않아 500 으로 새어나갔다.
"""

from unittest.mock import MagicMock, patch

import pytest
from sqlalchemy.exc import IntegrityError


# ★WO-B4(2026-10-28)★ 웹훅 라우트는 Hash 키가 없으면 503 으로 거절한다(수기 모드 방어).
#   이 파일은 «키가 있을 때»의 동작을 재는 곳이라 시험용 키를 꽂는다.
@pytest.fixture(autouse=True)
def _settlebank_key_present(monkeypatch):
    monkeypatch.setattr("app.services.virtual_account.SETTLEBANK_KEY", "testkey")
    yield



PAYLOAD = {"mercOrdNo": "ORDER_X", "bankCd": "004", "bankNm": "국민", "rcvrNm": "홍길동"}


def _run(payload=None, db=None):
    """웹훅 코루틴을 동기적으로 실행."""
    import asyncio

    from app.api.routes.payment import settlebank_webhook

    return asyncio.run(settlebank_webhook(payload or dict(PAYLOAD), db or MagicMock()))


class TestAlwaysReturns0000:
    """★핵심★ 어떤 예외가 나도 0000 — 재전송 폭풍을 막는다."""

    @pytest.mark.parametrize(
        "exc",
        [
            RuntimeError("DB 커넥션 끊김"),
            IntegrityError("stmt", {}, Exception("unique")),
            KeyError("customer_id"),
            ValueError("payload 파싱 불가"),
        ],
        ids=["db", "integrity", "key", "value"],
    )
    def test_any_exception_still_returns_0000(self, exc):
        with patch("app.api.routes.payment.process_webhook", side_effect=exc), \
             patch("app.api.routes.payment.send_telegram_alert"):
            out = _run()
        assert out["resCd"] == "0000"

    def test_exception_triggers_rollback(self):
        """열린 트랜잭션을 남기면 다음 요청까지 오염된다."""
        db = MagicMock()
        with patch("app.api.routes.payment.process_webhook", side_effect=RuntimeError("x")), \
             patch("app.api.routes.payment.send_telegram_alert"):
            _run(db=db)
        db.rollback.assert_called_once()

    def test_exception_is_reported_to_operator(self):
        """§178: 조용히 삼키지 않는다 — 사람이 수기 확인할 수 있게 알린다."""
        with patch("app.api.routes.payment.process_webhook", side_effect=RuntimeError("펑")), \
             patch("app.api.routes.payment.send_telegram_alert") as alert:
            _run()
        alert.assert_called_once()
        msg = alert.call_args[0][0]
        assert "ORDER_X" in msg
        assert "수기 확인" in msg

    def test_telegram_failure_does_not_break_response(self):
        """알림 채널이 죽어도 웹훅 응답은 살아 있어야 한다."""
        with patch("app.api.routes.payment.process_webhook", side_effect=RuntimeError("x")), \
             patch("app.api.routes.payment.send_telegram_alert", side_effect=RuntimeError("텔레그램 다운")):
            out = _run()
        assert out["resCd"] == "0000"

    def test_rollback_failure_does_not_break_response(self):
        db = MagicMock()
        db.rollback.side_effect = RuntimeError("세션 이미 죽음")
        with patch("app.api.routes.payment.process_webhook", side_effect=RuntimeError("x")), \
             patch("app.api.routes.payment.send_telegram_alert"):
            out = _run(db=db)
        assert out["resCd"] == "0000"

    def test_success_path_unchanged(self):
        """래퍼가 정상 경로를 가리지 않는지."""
        ok = {"ok": True, "customer_id": "u1", "grade": "gold", "amount": 5_000_000, "extend_days": 30}
        with patch("app.api.routes.payment.process_webhook", return_value=ok), \
             patch("app.api.routes.payment.apply_settlebank_payment_to_db",
                   return_value={"ok": True, "username": "u1", "license_end_date": "2026-09-08"}), \
             patch("app.api.routes.payment.send_telegram_alert"):
            out = _run()
        assert out == {"resCd": "0000", "resMsg": "정상"}


class TestDuplicateRace:
    """동시 도착한 중복 웹훅 — 이중 연장 금지 + 예외 없이 처리."""

    def _db_with_flush_conflict(self):
        db = MagicMock()
        db.query.return_value.filter.return_value.first.return_value = None
        db.flush.side_effect = IntegrityError("INSERT", {}, Exception("UNIQUE order_no"))
        return db

    def test_flush_conflict_returns_duplicate(self):
        from app.services.virtual_account import apply_settlebank_payment_to_db

        db = self._db_with_flush_conflict()
        out = apply_settlebank_payment_to_db(
            db, "ORDER_RACE", "u1", "gold", 5_000_000, 30
        )
        assert out["ok"] is False
        assert out["status"] == "duplicate"
        assert out["order_no"] == "ORDER_RACE"

    def test_flush_conflict_does_not_extend_license(self):
        """★핵심★ 경합 시 라이센스가 두 번 연장되면 안 된다."""
        from app.services.virtual_account import apply_settlebank_payment_to_db

        db = self._db_with_flush_conflict()
        apply_settlebank_payment_to_db(db, "ORDER_RACE", "u1", "gold", 5_000_000, 30)
        db.commit.assert_not_called()
        db.rollback.assert_called_once()

    def test_duplicate_reaches_webhook_as_0000(self):
        ok = {"ok": True, "customer_id": "u1", "grade": "gold", "amount": 5_000_000, "extend_days": 30}
        with patch("app.api.routes.payment.process_webhook", return_value=ok), \
             patch("app.api.routes.payment.apply_settlebank_payment_to_db",
                   return_value={"ok": False, "status": "duplicate", "order_no": "ORDER_X"}), \
             patch("app.api.routes.payment.send_telegram_alert") as alert:
            out = _run()
        assert out["resCd"] == "0000"
        alert.assert_not_called()  # 중복은 정상 상황 — 운영자 호출 금지
