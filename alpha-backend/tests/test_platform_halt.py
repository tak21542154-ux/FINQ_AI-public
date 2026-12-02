"""플랫폼 전역 킬스위치(`PlatformSettings`) 테스트.

(2026-10-18 · 토니 승인 "진행해") 작업 1 — 세 주문 진입점(예약매매 평가 루프 /
실시간 코인 전략 폴링 / 수동 주문 라우트)이 전부 `app/services/platform_halt.py`
한 벌을 본다. 여기서는 그 판정 로직 + 어드민 토글 라우트 + 두 수동 주문 라우트의
"막혀 있으면 주문을 만들지 않는다" 를 검증한다.

인메모리 SQLite — 실제 DB/외부 네트워크 불필요.
"""
from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base
from app.services.platform_halt import (
    get_platform_settings,
    is_halted_for,
    set_platform_halt,
)


@pytest.fixture
def db_session():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine)
    session = Session()
    yield session
    session.close()
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


# ─── 서비스 로직 ─────────────────────────────────────────────────────────────

class TestIsHaltedFor:
    def test_기본값은_정지_아님(self, db_session):
        halted, note = is_halted_for(db_session, "crypto")
        assert halted is False
        assert note == ""

    def test_전체정지_자산군_무관하게_막힌다(self, db_session):
        set_platform_halt(db_session, halted=True, asset_classes=None, reason="사고 대응")
        for ac in ("crypto", "stock", "kr_futures", None):
            halted, note = is_halted_for(db_session, ac)
            assert halted is True
            assert "플랫폼 긴급 정지 중" in note
            assert "사고 대응" in note

    def test_부분정지는_해당_자산군만_막는다(self, db_session):
        set_platform_halt(
            db_session, halted=True, asset_classes=["crypto"], reason="업비트 장애",
        )
        halted_crypto, note = is_halted_for(db_session, "crypto")
        assert halted_crypto is True
        assert "업비트 장애" in note

        halted_stock, _ = is_halted_for(db_session, "stock")
        assert halted_stock is False

    def test_부분정지_대소문자_무관(self, db_session):
        set_platform_halt(db_session, halted=True, asset_classes=["CRYPTO"])
        halted, _ = is_halted_for(db_session, "Crypto")
        assert halted is True

    def test_토글_off로_되돌리면_다시_주문_가능(self, db_session):
        set_platform_halt(db_session, halted=True, asset_classes=None, reason="점검")
        assert is_halted_for(db_session, "crypto")[0] is True

        set_platform_halt(db_session, halted=False)
        halted, note = is_halted_for(db_session, "crypto")
        assert halted is False
        assert note == ""

    def test_단일행만_쓴다(self, db_session):
        row1 = get_platform_settings(db_session)
        row2 = get_platform_settings(db_session)
        assert row1.id == row2.id == 1


# ─── 어드민 토글 라우트 ──────────────────────────────────────────────────────

class TestAdminPlatformRoutes:
    def test_status_기본값(self, db_session):
        from app.api.routes.admin import get_platform_status

        admin = MagicMock(id=1, email="admin@test.com")
        out = get_platform_status(current_admin=admin, db=db_session)
        assert out.trading_halted is False
        assert out.halted_asset_classes == []

    def test_halt_on_then_status_reflects(self, db_session):
        from app.api.routes.admin import (
            PlatformHaltRequest,
            get_platform_status,
            set_platform_halt_route,
        )

        admin = MagicMock(id=1, email="tony@test.com")
        req = PlatformHaltRequest(halted=True, asset_classes=["crypto"], reason="테스트 정지")
        out = set_platform_halt_route(req, current_admin=admin, db=db_session)
        assert out.trading_halted is True
        assert out.halted_asset_classes == ["crypto"]
        assert out.halted_by == "tony@test.com"

        status_out = get_platform_status(current_admin=admin, db=db_session)
        assert status_out.trading_halted is True
        assert status_out.halted_reason == "테스트 정지"

    def test_halt_off_clears_fields(self, db_session):
        from app.api.routes.admin import PlatformHaltRequest, set_platform_halt_route

        admin = MagicMock(id=1, email="tony@test.com")
        set_platform_halt_route(
            PlatformHaltRequest(halted=True, asset_classes=["stock"], reason="정지"),
            current_admin=admin, db=db_session,
        )
        out = set_platform_halt_route(
            PlatformHaltRequest(halted=False), current_admin=admin, db=db_session,
        )
        assert out.trading_halted is False
        assert out.halted_asset_classes == []
        assert out.halted_reason is None


# ─── 수동 주문 라우트 — 막혀 있으면 주문을 만들지 않는다 ───────────────────────

class TestCryptoOrderRouteBlockedByHalt:
    @pytest.mark.asyncio
    async def test_정지_중이면_503이고_어댑터를_부르지_않는다(self):
        from app.api.routes.crypto import OrderRequest, place_order

        req = OrderRequest(symbol="BTC", side="buy", quantity=0.001, order_type="market")
        user = MagicMock(id=1)
        db = MagicMock()

        with patch(
            "app.services.platform_halt.is_halted_for",
            return_value=(True, "플랫폼 긴급 정지 중(전체 자산군) — 테스트"),
        ), patch(
            "app.api.routes.crypto._get_user_exchange_cred"
        ) as mock_cred:
            with pytest.raises(HTTPException) as exc_info:
                await place_order(req, current_user=user, db=db)
            assert exc_info.value.status_code == 503
            # ★주문을 만들지 않는다★ 킬스위치가 먼저 걸려 자격증명 조회까지도 안 간다.
            mock_cred.assert_not_called()


class TestInstanceOrderRouteBlockedByHalt:
    @pytest.mark.asyncio
    async def test_정지_중이면_503이고_런타임을_조회하지_않는다(self):
        from app.api.routes import instances as instances_module
        from app.api.routes.instances import place_order_on_instance

        inst = MagicMock(asset_class="crypto")
        db = MagicMock()
        db.query.return_value.filter.return_value.first.return_value = inst
        user = MagicMock(id=1)
        body = {"side": "buy", "symbol": "BTC", "quantity": 0.001, "order_type": "market"}

        with patch(
            "app.services.platform_halt.is_halted_for",
            return_value=(True, "플랫폼 긴급 정지 중(crypto) — 테스트"),
        ), patch.object(
            instances_module, "instance_manager"
        ) as mock_mgr:
            with pytest.raises(HTTPException) as exc_info:
                await place_order_on_instance(
                    instance_id=1, body=body, current_user=user, db=db,
                )
            assert exc_info.value.status_code == 503
            # ★주문을 만들지 않는다★ 런타임 인스턴스/브로커 조회에 닿지 않는다.
            mock_mgr._runtime.get.assert_not_called()
