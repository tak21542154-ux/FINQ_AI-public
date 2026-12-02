"""입금이 «라이센스로 이어지지 못했을 때» 사람을 부르는가 (2026-09-15)

────────────────────────────────────────────────────────────────────────────
왜 필요한가
────────────────────────────────────────────────────────────────────────────
`_handle_settlebank_webhook` 의 검증 실패 갈래는 종전에 이랬다:

    if not result["ok"]:
        # 해시 불일치 / 결제 실패 — 세틀뱅크 규약상 항상 0000 반환해야 함
        return {"resCd": "0000", "resMsg": "처리 완료 (오류 내부 기록)"}

응답 문구는 "오류 내부 기록" 이라고 말하는데 **여기서 기록하는 코드가 한 줄도
없었다.** 같은 파일의 예외 갈래는 이미 사람을 부르고 있었고
(`test_settlebank_webhook_resilience.py::test_exception_is_reported_to_operator`
— "§178: 조용히 삼키지 않는다") 이 갈래만 그 원칙에서 빠져 있었다.

그래서 무슨 일이 벌어질 수 있었나 — **고객이 돈을 냈는데 라이센스를 못 받고,
그 사실을 아무도 모른다.** 요금표를 고치고 `LICENSE_PRICES` 를 안 고쳤거나,
은행 수수료가 빠졌거나, 상점키가 바뀌었으면 **들어오는 결제가 전부 조용히
버려진다.** 고객이 항의해야 비로소 알게 된다.

────────────────────────────────────────────────────────────────────────────
★모든 실패를 부르지는 않는다★
────────────────────────────────────────────────────────────────────────────
「결제 자체가 안 된 것」(취소·잔액부족)은 평범한 트래픽이고 **우리 쪽에 들어온
돈이 없다.** 그것까지 알리면 알림이 소음이 되어 진짜 사고가 묻힌다. 이 테스트는
「부르는 것」뿐 아니라 **「안 부르는 것」도 함께** 못박는다 — 한쪽만 재면 다음
회차가 소음을 줄이려다 진짜 사고까지 입을 막을 수 있다.
"""
from unittest.mock import MagicMock, patch

import pytest

from app.api.routes.payment import _handle_settlebank_webhook


def _payload(**over):
    p = {
        "mercId": "M1",
        "mercOrdNo": "ORDER_X",
        "amt": "149000",
        "resCd": "0000",
        "rcvrNm": "홍길동",
    }
    p.update(over)
    return p


def _run(result: dict, payload: dict | None = None):
    """process_webhook 이 그 결과를 돌려줬을 때 무엇이 나가는지 본다.

    ★`asyncio.run` 을 쓴다 — `get_event_loop()` 이 아니다★
    처음엔 `get_event_loop().run_until_complete(...)` 로 썼는데, 이 파일만 돌리면
    통과하고 **전수로 돌리면 깨졌다.** 앞서 돈 다른 테스트가 기본 이벤트 루프를
    닫으면 그 뒤로는 못 쓰기 때문이다(3.12 에서 deprecated). `asyncio.run` 은
    매번 새 루프를 만들어 쓰고 닫으므로 순서에 좌우되지 않는다.
    ★혼자 돌려 통과한 것만으로는 고쳤는지 알 수 없다 — 전수로도 돌려야 한다★
    """
    import asyncio
    with patch("app.api.routes.payment.process_webhook", return_value=result), \
         patch("app.api.routes.payment.send_telegram_alert") as alert:
        out = asyncio.run(_handle_settlebank_webhook(payload or _payload(), MagicMock()))
    return out, alert


# ═══════════════════════════════════════════════════════════════════════════
# 돈은 들어왔는데 라이센스가 안 나간 경우 — 반드시 부른다
# ═══════════════════════════════════════════════════════════════════════════

class TestUnclaimedPaymentIsReported:
    @pytest.mark.parametrize(
        "reason,반드시_담길_말",
        [
            ("amount_mismatch", "돈은 들어왔고"),
            ("order_no_format", "돈은 들어왔고"),
            ("hash_mismatch", "상점키"),
        ],
    )
    def test_alerts_operator(self, reason, 반드시_담길_말):
        out, alert = _run({"ok": False, "error": "x", "reason": reason})
        assert out["resCd"] == "0000", "세틀뱅크 규약은 어떤 경우에도 0000 이다"
        alert.assert_called_once()
        msg = alert.call_args[0][0]
        assert 반드시_담길_말 in msg
        assert "ORDER_X" in msg, "어느 주문인지 없으면 받은 사람이 찾을 수가 없다"

    def test_alert_says_what_to_do(self):
        """사고만 알리고 다음 행동을 안 적으면 받은 사람이 로그를 뒤져야 한다."""
        _, alert = _run({"ok": False, "error": "x", "reason": "order_no_format"})
        msg = alert.call_args[0][0]
        assert "manual-extend" in msg, "수기 연장 경로를 알려 줘야 바로 처리한다"

    def test_alert_includes_money_and_payer(self):
        """금액·입금자명이 없으면 어느 고객인지 찾을 실마리가 없다."""
        _, alert = _run({"ok": False, "error": "x", "reason": "amount_mismatch"})
        msg = alert.call_args[0][0]
        assert "149000" in msg
        assert "홍길동" in msg

    def test_unknown_reason_still_alerts(self):
        """새 실패 종류가 생겨도 조용히 지나가지 않는다 — 모르면 부르는 쪽이 안전하다."""
        out, alert = _run({"ok": False, "error": "x", "reason": "새로생긴실패"})
        assert out["resCd"] == "0000"
        alert.assert_called_once()

    def test_missing_reason_still_alerts(self):
        """`reason` 이 아예 없는 낡은 반환값도 부른다(조용한 실패가 최악이다)."""
        out, alert = _run({"ok": False, "error": "x"})
        assert out["resCd"] == "0000"
        alert.assert_called_once()


# ═══════════════════════════════════════════════════════════════════════════
# 평범한 결제 실패 — 부르지 «않는다»
# ═══════════════════════════════════════════════════════════════════════════

class TestOrdinaryFailureIsQuiet:
    def test_payment_failed_does_not_alert(self):
        """고객이 취소했거나 잔액이 모자란 것 — 우리 쪽에 들어온 돈이 없다.

        ★이것까지 알리면 알림이 소음이 되어 진짜 사고가 묻힌다★
        미완 알림 63건으로 이미 겪은 실패다(BACKLOG).
        """
        out, alert = _run(
            {"ok": False, "error": "결제 실패: 잔액부족", "reason": "payment_failed"},
            _payload(resCd="9999"),
        )
        assert out["resCd"] == "0000"
        alert.assert_not_called()


# ═══════════════════════════════════════════════════════════════════════════
# 알림이 죽어도 웹훅 응답은 살아야 한다
# ═══════════════════════════════════════════════════════════════════════════

class TestAlertFailureDoesNotBreakWebhook:
    def test_telegram_down_still_returns_0000(self):
        """0000 을 못 주면 세틀뱅크가 재전송을 반복한다(재전송 폭풍)."""
        import asyncio
        with patch("app.api.routes.payment.process_webhook",
                   return_value={"ok": False, "error": "x", "reason": "amount_mismatch"}), \
             patch("app.api.routes.payment.send_telegram_alert",
                   side_effect=RuntimeError("텔레그램 다운")):
            out = asyncio.run(_handle_settlebank_webhook(_payload(), MagicMock()))
        assert out["resCd"] == "0000"


# ═══════════════════════════════════════════════════════════════════════════
# process_webhook 이 실패마다 `reason` 을 실제로 붙이는가
# ═══════════════════════════════════════════════════════════════════════════
#
# 위 테스트들은 `reason` 을 직접 넣어 준다. 그런데 정작 `process_webhook` 이
# 그 값을 안 붙이면 실제 운영에서는 전부 `unknown` 으로 떨어진다 — 알림은 가지만
# 「무엇을 해야 하는지」가 사라진다. 그래서 진짜 함수를 불러 확인한다.

class TestProcessWebhookTagsReason:
    def test_hash_mismatch_tagged(self):
        from app.services.virtual_account import process_webhook
        out = process_webhook(_payload(hashCd="틀린해시"))
        assert out["ok"] is False
        assert out["reason"] == "hash_mismatch"

    def test_amount_mismatch_tagged(self):
        from app.services.virtual_account import generate_hash, process_webhook
        # 해시는 맞히고 금액만 요금표 밖으로 — 실제 운영에서 가장 흔할 사고다.
        p = _payload(amt="12345", mercOrdNo="CUST_1_x")
        p["hashCd"] = generate_hash(p["mercId"] + p["mercOrdNo"] + p["amt"] + p["resCd"])
        out = process_webhook(p)
        assert out["ok"] is False
        # 주문번호 형식이 먼저 걸릴 수도 있다 — 둘 중 하나면 된다(둘 다 «돈은 들어온» 사고).
        assert out["reason"] in ("amount_mismatch", "order_no_format")

    def test_payment_failed_tagged(self):
        from app.services.virtual_account import generate_hash, process_webhook
        p = _payload(resCd="9999")
        p["hashCd"] = generate_hash(p["mercId"] + p["mercOrdNo"] + p["amt"] + p["resCd"])
        out = process_webhook(p)
        assert out["ok"] is False
        assert out["reason"] == "payment_failed", "이 갈래만 조용해야 한다"


# ═══════════════════════════════════════════════════════════════════════════
# ★알림을 붙이면서 «새로 연» 구멍을 막았는지★
# ═══════════════════════════════════════════════════════════════════════════
#
# 미처리 입금 알림을 붙이자 곧바로 통로가 하나 생겼다: `hmac.compare_digest` 는
# 비ASCII 문자열에 TypeError 를 던지므로, 한글 `hashCd` 를 보내면 예외 갈래로
# 떨어져 **알림이 나간다.** 그걸 반복하면 텔레그램이 도배되고 진짜 사고가 묻힌다.
# (이 파일을 처음 돌렸을 때 실제로 이 꼴로 실패해서 알았다.)
#
# 해시가 될 수 없는 값은 예외가 아니라 «불일치» 다 — 그 판정을 여기서 못박는다.

class TestMalformedHashIsNotAnException:
    @pytest.mark.parametrize(
        "hash_cd",
        ["틀린해시", "해시🚀이모지", "ＡＢＣ전각"],
        ids=["korean", "emoji", "fullwidth"],
    )
    def test_non_ascii_hash_is_plain_mismatch(self, hash_cd):
        from app.services.virtual_account import process_webhook
        out = process_webhook(_payload(hashCd=hash_cd))
        assert out["ok"] is False
        assert out["reason"] == "hash_mismatch", (
            "비ASCII 해시가 'exception' 으로 떨어지면 «처리 오류» 로 둔갑하고, "
            "그걸 반복 전송하면 알림을 도배할 수 있다"
        )

    def test_empty_hash_is_mismatch(self):
        from app.services.virtual_account import process_webhook
        out = process_webhook(_payload(hashCd=""))
        assert out["reason"] == "hash_mismatch"

    def test_missing_hash_is_mismatch(self):
        from app.services.virtual_account import process_webhook
        p = _payload()
        p.pop("hashCd", None)
        assert process_webhook(p)["reason"] == "hash_mismatch"
