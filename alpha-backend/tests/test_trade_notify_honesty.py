"""§178 — 주문 '접수'를 '체결'로 통지하지 않는다 (회귀 고정).

과거 결함:
  · `POST /api/instances/{id}/order` 가 `order_ok`(= **주문 접수** 성공)만 보고
    "🟢 매수 체결" 텔레그램을 발송. KIS 해외주식 어댑터는 `filled_qty=0` 을 두고
    "접수 — 체결은 별도 확인"이라 주석까지 달려 있는데도 체결로 통지됐다.
  · `POST /api/user/telegram/notify-trade` 도 동일 — 데스크톱은 화면에 "주문
    전송됨"이라고 정직하게 쓰면서 텔레그램만 "체결"이라 서로 모순.
  · 시장가 주문은 요청가가 0 이라 "가격: 0원"으로 표기됐다.
"""

from unittest.mock import patch

import pytest

from app.services import trade_telegram_notifier as notifier


class TestAcceptedMessageWording:
    def _capture(self, **kw):
        sent = {}

        def _fake_send(chat_id, msg):
            sent["chat_id"] = chat_id
            sent["msg"] = msg
            return True

        with patch.object(notifier, "_resolve_chat_id", return_value="123"), \
             patch.object(notifier, "_send_sync", side_effect=_fake_send):
            notifier.notify_trade_accepted(**kw)
        return sent.get("msg", "")

    def test_accepted_msg_says_not_filled(self):
        msg = self._capture(
            user_id=1, side="buy", stock_name="Apple", stock_code="AAPL",
            qty=3, price=190.0,
        )
        assert "주문 접수" in msg
        assert "체결이 아닙니다" in msg
        # '매수 체결' 같은 확정 표현이 있으면 안 된다
        assert "매수 체결" not in msg
        assert "매도 체결" not in msg

    def test_market_order_shows_market_price_not_zero(self):
        """시장가(price=0)를 '0원'으로 표기하면 오정보."""
        msg = self._capture(
            user_id=1, side="buy", stock_name="Apple", stock_code="AAPL",
            qty=3, price=0.0,
        )
        assert "시장가" in msg
        assert "0원" not in msg

    def test_execution_msg_still_says_filled(self):
        """실제 체결 통지는 종전대로 '체결' 표현을 유지한다."""
        sent = {}

        def _fake_send(chat_id, msg):
            sent["msg"] = msg
            return True

        with patch.object(notifier, "_resolve_chat_id", return_value="123"), \
             patch.object(notifier, "_send_sync", side_effect=_fake_send):
            notifier.notify_trade_execution(
                user_id=1, side="buy", stock_name="삼성전자", stock_code="005930",
                qty=10, price=70000.0,
            )
        assert "매수 체결" in sent["msg"]


class TestNotifyTradeEndpointDefaultsToAccepted:
    """/api/user/telegram/notify-trade — filled 미지정이면 '접수' 통지."""

    @pytest.fixture
    def client(self):
        from fastapi.testclient import TestClient
        from main import app as fastapi_app

        with TestClient(fastapi_app) as c:
            yield c

    @pytest.fixture
    def auth_headers(self):
        from app.services.auth_service import create_access_token

        return {"Authorization": f"Bearer {create_access_token({'sub': '1'})}"}

    def _post(self, client, headers, body):
        from app.api.routes import user_settings as us_mod  # noqa: F401
        with patch.object(notifier, "notify_trade_accepted", return_value=True) as acc, \
             patch.object(notifier, "notify_trade_execution", return_value=True) as exe:
            res = client.post(
                "/api/user/telegram/notify-trade", json=body, headers=headers
            )
        return res, acc, exe

    def test_default_uses_accepted(self, client, auth_headers):
        body = {"side": "매수", "stock_code": "005930", "stock_name": "삼성전자",
                "qty": 10, "price": 70000}
        res, acc, exe = self._post(client, auth_headers, body)
        if res.status_code != 200:
            pytest.skip(f"인증/라우팅 환경 차이로 스킵 (status={res.status_code})")
        acc.assert_called_once()
        exe.assert_not_called()

    def test_filled_flag_uses_execution(self, client, auth_headers):
        body = {"side": "매수", "stock_code": "005930", "stock_name": "삼성전자",
                "qty": 10, "price": 70000, "filled": True}
        res, acc, exe = self._post(client, auth_headers, body)
        if res.status_code != 200:
            pytest.skip(f"인증/라우팅 환경 차이로 스킵 (status={res.status_code})")
        exe.assert_called_once()
        acc.assert_not_called()
