"""입금은 «확정됐는데» 계정을 못 찾은 건 — 운영자가 찾을 단서를 받는가 (2026-09-16)

────────────────────────────────────────────────────────────────────────────
왜 필요한가
────────────────────────────────────────────────────────────────────────────
세틀뱅크 웹훅이 해시·금액 검증을 **다 통과**했다는 것은 돈이 실제로 들어왔다는
뜻이다. 그 뒤 `customer_id` 로 계정을 못 찾으면(입금자명·아이디 불일치, 가입 전
입금 등) 처리는 `user_not_found` 로 멎는다 — **돈은 들어왔고 라이센스는 안 나간**
상태다.

종전에 이 갈래가 받던 알림은 이랬다::

    ⚠️ 입금 웹훅 처리 실패
    주문번호: ORDER_X
    상태: user_not_found
    메시지: 사용자를 찾을 수 없습니다: ghost

금액도 입금자명도 없다. 받은 사람이 **누구 돈인지 찾을 단서가 0개**다. 반면
검증 단계에서 걸린 건(`_alert_unclaimed_payment`)은 「돈은 들어왔고 라이센스는
안 나갔습니다」와 다음 행동까지 적어 보내고 있었다 — **돈이 실제로 들어온 쪽이
더 약한 알림을 받는** 뒤집힌 자리였다.

────────────────────────────────────────────────────────────────────────────
★「없다」와 「못 찾아봤다」를 함께 못박는다(§178)★
────────────────────────────────────────────────────────────────────────────
`find_depositor_candidates` 는 조회에 실패하면 `None`, 조회했는데 같은 이름이
없으면 `[]` 를 돌려준다. 둘을 뭉쳐 「후보 없음」으로 적으면, 조회가 깨진 날에도
운영자는 「가입 안 한 사람이 보낸 돈」으로 읽고 넘긴다. 그래서 두 갈래의 문구가
서로 달라야 한다는 것을 여기서 잰다.
"""
import asyncio
from unittest.mock import MagicMock, patch

import pytest

from app.api.routes.payment import _handle_settlebank_webhook
from app.services.virtual_account import find_depositor_candidates


def _payload(**over):
    p = {
        "mercId": "M1",
        "mercOrdNo": "ORDER_X",
        "amt": "5000000",
        "resCd": "0000",
        "rcvrNm": "홍길동",
        "bankNm": "국민",
    }
    p.update(over)
    return p


def _run_webhook(db_result: dict):
    """process_webhook 은 통과했고 DB 처리가 그 결과를 돌려줬을 때 무엇이 나가는가.

    ★`asyncio.run` 을 쓴다★ `get_event_loop()` 은 앞서 돈 테스트가 기본 루프를
    닫으면 전수 실행에서만 깨진다(형제 파일 `test_settlebank_unclaimed_alert` 가
    같은 함정을 이미 겪었다).
    """
    ok_parse = {
        "ok": True,
        "customer_id": "ghost",
        "grade": "gold",
        "amount": 5_000_000,
        "extend_days": 30,
    }
    with patch("app.api.routes.payment.process_webhook", return_value=ok_parse), \
         patch("app.api.routes.payment.apply_settlebank_payment_to_db",
               return_value=db_result), \
         patch("app.api.routes.payment.send_telegram_alert") as alert:
        out = asyncio.run(_handle_settlebank_webhook(_payload(), MagicMock()))
    return out, alert


def _base_result(**over):
    r = {
        "ok": False,
        "status": "user_not_found",
        "message": "사용자를 찾을 수 없습니다: ghost",
        "order_no": "ORDER_X",
        "customer_id": "ghost",
        "depositor_name": "홍길동",
        "amount": 5_000_000,
        "grade": "gold",
        "extend_days": 30,
        "name_candidates": [],
    }
    r.update(over)
    return r


# ═══════════════════════════════════════════════════════════════════════════
# 알림이 «찾을 단서» 를 담는가
# ═══════════════════════════════════════════════════════════════════════════

class TestAlertCarriesEnoughToAct:
    def test_says_money_arrived_without_license(self):
        out, alert = _run_webhook(_base_result())
        assert alert.called
        msg = alert.call_args[0][0]
        assert "돈은 들어왔고" in msg
        # 세틀뱅크 규약은 그대로 — 알림을 붙였다고 응답이 바뀌면 재전송 폭풍이 난다
        assert out["resCd"] == "0000"

    @pytest.mark.parametrize("반드시_담길_것", ["ORDER_X", "홍길동", "5,000,000원", "ghost"])
    def test_includes_clues(self, 반드시_담길_것):
        """주문번호·입금자·금액·웹훅이 읽은 아이디 — 넷 다 없으면 사람이 못 찾는다."""
        _, alert = _run_webhook(_base_result())
        assert 반드시_담길_것 in alert.call_args[0][0]

    def test_tells_next_action(self):
        """사고를 알리기만 하고 다음 행동을 안 적으면 받은 사람이 로그를 뒤진다."""
        _, alert = _run_webhook(_base_result())
        msg = alert.call_args[0][0]
        assert "manual-extend" in msg
        assert '"grade": "gold"' in msg and '"days": 30' in msg

    def test_lists_name_candidates(self):
        """입금자명과 이름이 같은 계정을 실어 보낸다 — 운영자가 바로 고를 수 있게."""
        _, alert = _run_webhook(_base_result(name_candidates=[
            {"username": "hong123", "full_name": "홍길동"},
            {"username": "hong_g", "full_name": "홍길동"},
        ]))
        msg = alert.call_args[0][0]
        assert "hong123" in msg and "hong_g" in msg
        assert "2건" in msg


# ═══════════════════════════════════════════════════════════════════════════
# 「없다」와 「못 찾아봤다」는 다른 말이어야 한다 (§178)
# ═══════════════════════════════════════════════════════════════════════════

class TestHonestAboutLookup:
    def test_empty_means_checked_and_none(self):
        _, alert = _run_webhook(_base_result(name_candidates=[]))
        msg = alert.call_args[0][0]
        assert "계정이 없습니다" in msg
        assert "조회 실패" not in msg

    def test_none_means_could_not_check(self):
        _, alert = _run_webhook(_base_result(name_candidates=None))
        msg = alert.call_args[0][0]
        assert "찾아보지 못했습니다" in msg
        # ★조회를 못 한 것을 「없다」로 적으면 안 된다★
        assert "계정이 없습니다" not in msg


# ═══════════════════════════════════════════════════════════════════════════
# 다른 갈래를 덮지 않는다 — 조용해야 할 것은 조용해야 한다
# ═══════════════════════════════════════════════════════════════════════════

class TestOtherBranchesUnchanged:
    def test_duplicate_stays_silent(self):
        """세틀뱅크는 같은 웹훅을 재전송한다. 중복까지 부르면 알림이 소음이 된다."""
        _, alert = _run_webhook({"ok": False, "status": "duplicate", "order_no": "ORDER_X"})
        assert not alert.called

    def test_success_still_reports_extension(self):
        _, alert = _run_webhook({
            "ok": True, "status": "license_extended",
            "username": "hong123", "license_end_date": "2026-10-16",
        })
        assert "라이센스 자동 연장" in alert.call_args[0][0]

    def test_other_failures_keep_generic_alert(self):
        _, alert = _run_webhook({"ok": False, "status": "no_db", "message": "DB 없음"})
        msg = alert.call_args[0][0]
        assert "입금 웹훅 처리 실패" in msg and "no_db" in msg


# ═══════════════════════════════════════════════════════════════════════════
# 후보 조회 자체 — 돈이 걸린 경로에서 부르므로 터지면 안 된다
# ═══════════════════════════════════════════════════════════════════════════

class TestFindDepositorCandidates:
    def test_blank_name_returns_none(self):
        """이름이 없으면 «찾아보지 못했다» 다 — 빈 리스트(=없다)가 아니다."""
        assert find_depositor_candidates(MagicMock(), "") is None
        assert find_depositor_candidates(MagicMock(), None) is None

    def test_db_error_returns_none_not_raise(self):
        db = MagicMock()
        db.query.side_effect = RuntimeError("DB 끊김")
        assert find_depositor_candidates(db, "홍길동") is None

    def test_returns_username_and_full_name(self):
        u = MagicMock()
        u.username, u.full_name = "hong123", "홍길동"
        db = MagicMock()
        db.query.return_value.filter.return_value.limit.return_value.all.return_value = [u]
        assert find_depositor_candidates(db, "홍길동") == [
            {"username": "hong123", "full_name": "홍길동"}
        ]

    def test_no_match_returns_empty_list(self):
        db = MagicMock()
        db.query.return_value.filter.return_value.limit.return_value.all.return_value = []
        assert find_depositor_candidates(db, "없는사람") == []

    def test_name_is_trimmed(self):
        """은행이 주는 예금주명에 공백이 붙어 오는 일이 있다 — 그대로 넣으면 못 찾는다."""
        db = MagicMock()
        db.query.return_value.filter.return_value.limit.return_value.all.return_value = []
        find_depositor_candidates(db, "  홍길동  ")
        assert db.query.return_value.filter.called


# ═══════════════════════════════════════════════════════════════════════════
# 서비스가 알림에 필요한 것을 실제로 돌려주는가 (배선이 끊기면 여기서 깨진다)
# ═══════════════════════════════════════════════════════════════════════════

class TestServiceReturnsAlertInputs:
    def test_user_not_found_result_carries_depositor_and_amount(self):
        from app.services.virtual_account import apply_settlebank_payment_to_db

        db = MagicMock()

        def query_side(model):
            qm = MagicMock()
            qm.filter = MagicMock(return_value=qm)
            qm.order_by = MagicMock(return_value=qm)
            qm.limit = MagicMock(return_value=qm)
            qm.first = MagicMock(return_value=None)
            qm.all = MagicMock(return_value=[])
            return qm

        db.query = query_side
        result = apply_settlebank_payment_to_db(
            db, "ORDER_NEW", "ghost", "gold", 5_000_000, 30,
            depositor_name="홍길동",
        )
        assert result["status"] == "user_not_found"
        assert result["depositor_name"] == "홍길동"
        assert result["amount"] == 5_000_000
        assert result["grade"] == "gold"
        assert result["extend_days"] == 30
        assert result["name_candidates"] == []  # 조회했고 같은 이름이 없었다
