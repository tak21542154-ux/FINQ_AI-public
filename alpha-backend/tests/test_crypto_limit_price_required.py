"""코인 지정가 주문 — 가격 0/None 이면 거래소로 나가기 전에 막는다 (2026-10-18 · 토니 승인 "연다").

★고쳐진 문제★ `POST /api/crypto/order` 는 지정가(`order_type != "market"`)인데
`price` 가 비어 있거나 0 이하이면 `req.price or 0` 으로 **가격 0** 주문을
그대로 거래소에 보냈다. PC(`alpha-desktop` `OrderPanel.tsx:275`)는 이미 같은
검증을 갖고 있었는데 백엔드만 없었다 — 프론트가 막아도 백엔드가 최후
방어선이어야 한다(§178: 가짜 주문 금지).

여기서는 라우트 함수를 직접 호출해 **자격증명 조회에 닿기 전에** 400 으로
거절하는지, 시장가는 그대로 통과하는지를 검증한다 — 거래소 어댑터/DB 는
전부 Mock 이다(외부 네트워크 불필요).
"""
from __future__ import annotations

from unittest.mock import MagicMock, patch

import pytest
from fastapi import HTTPException

from app.api.routes.crypto import OrderRequest, place_order


def _user():
    return MagicMock(id=1)


def _db_no_halt():
    """플랫폼 킬스위치는 꺼져 있다고 가정 — 이 테스트의 관심사가 아니다."""
    return MagicMock()


@pytest.mark.asyncio
class TestLimitOrderRequiresPrice:
    async def test_가격_없는_지정가는_400(self):
        req = OrderRequest(symbol="BTC", side="buy", quantity=0.001, order_type="limit")
        with patch("app.services.platform_halt.is_halted_for", return_value=(False, "")), \
             patch("app.api.routes.crypto._get_user_exchange_cred") as mock_cred:
            with pytest.raises(HTTPException) as exc_info:
                await place_order(req, current_user=_user(), db=_db_no_halt())
            assert exc_info.value.status_code == 400
            assert "가격" in exc_info.value.detail
            # ★주문을 만들지 않는다★ 가격 검증에서 막혀 자격증명 조회까지 안 간다.
            mock_cred.assert_not_called()

    async def test_가격_0인_지정가도_400(self):
        req = OrderRequest(
            symbol="BTC", side="buy", quantity=0.001, order_type="limit", price=0,
        )
        with patch("app.services.platform_halt.is_halted_for", return_value=(False, "")), \
             patch("app.api.routes.crypto._get_user_exchange_cred") as mock_cred:
            with pytest.raises(HTTPException) as exc_info:
                await place_order(req, current_user=_user(), db=_db_no_halt())
            assert exc_info.value.status_code == 400
            mock_cred.assert_not_called()

    async def test_가격_음수인_지정가도_400(self):
        req = OrderRequest(
            symbol="BTC", side="sell", quantity=0.001, order_type="limit", price=-100,
        )
        with patch("app.services.platform_halt.is_halted_for", return_value=(False, "")), \
             patch("app.api.routes.crypto._get_user_exchange_cred") as mock_cred:
            with pytest.raises(HTTPException) as exc_info:
                await place_order(req, current_user=_user(), db=_db_no_halt())
            assert exc_info.value.status_code == 400
            mock_cred.assert_not_called()

    async def test_가격_있는_지정가는_통과한다(self):
        """가격 검증은 통과하고, 그다음 자격증명 조회로 넘어간다(실제 결과는 무관)."""
        req = OrderRequest(
            symbol="BTC", side="buy", quantity=0.001, order_type="limit", price=50_000_000,
        )
        with patch("app.services.platform_halt.is_halted_for", return_value=(False, "")), \
             patch("app.api.routes.crypto._get_user_exchange_cred", return_value=None) as mock_cred, \
             patch("app.api.routes.crypto._no_exchange_key_detail", return_value="키 없음"):
            with pytest.raises(HTTPException) as exc_info:
                await place_order(req, current_user=_user(), db=_db_no_halt())
            # 가격 검증이 아니라 "API 키 없음" 에서 막혔다 — 가격 검증은 통과했다는 증거.
            assert exc_info.value.detail == "키 없음"
            mock_cred.assert_called_once()

    async def test_시장가는_가격_없어도_통과한다(self):
        """시장가(market) 주문에는 영향이 없어야 한다 — price 가 없어도 그대로 진행."""
        req = OrderRequest(symbol="BTC", side="buy", quantity=0.001, order_type="market")
        with patch("app.services.platform_halt.is_halted_for", return_value=(False, "")), \
             patch("app.api.routes.crypto._get_user_exchange_cred", return_value=None) as mock_cred, \
             patch("app.api.routes.crypto._no_exchange_key_detail", return_value="키 없음"):
            with pytest.raises(HTTPException) as exc_info:
                await place_order(req, current_user=_user(), db=_db_no_halt())
            assert exc_info.value.detail == "키 없음"
            mock_cred.assert_called_once()
