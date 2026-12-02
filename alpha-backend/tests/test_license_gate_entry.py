"""Day24 defense-in-depth: 진입(_execute_entry) 라이센스 게이트.

만료/무효 라이센스 사용자는 실브로커 '진입' 주문이 차단된다(청산/매도는 별개=허용).
모의(is_mock) 브로커는 게이트 미적용 → 기존 테스트/E2E 회귀 없음.
"""
import asyncio
from unittest.mock import patch, MagicMock, AsyncMock

import app.engine.scheduled_strategy_engine as eng


class FakeRealBroker:
    is_mock = False


class FakeMockBroker:
    is_mock = True


def _strategy():
    s = MagicMock()
    s.id = 123
    s.user_id = 7
    s.asset_class = "stock"
    s.symbol = "005930"
    s.entry_size_value = 100000
    s.use_credit = False
    return s


def test_entry_blocked_when_license_invalid():
    s = _strategy()
    with patch.object(eng, "SessionLocal", return_value=MagicMock()), \
         patch("app.services.license_service.is_license_valid", return_value=False), \
         patch.object(eng, "_place_buy", new=AsyncMock()) as pb, \
         patch.object(eng, "_audit_real_order") as audit:
        res = asyncio.run(eng._execute_entry(s, FakeRealBroker(), 70000.0))
    assert res is False               # 주문 미실행
    pb.assert_not_called()            # _place_buy 호출조차 안 됨
    audit.assert_called_once()        # BLOCKED_LICENSE 감사 기록
    assert audit.call_args.kwargs.get("result") == "BLOCKED_LICENSE"


def test_entry_allowed_when_license_valid():
    s = _strategy()
    with patch.object(eng, "SessionLocal", return_value=MagicMock()), \
         patch("app.services.license_service.is_license_valid", return_value=True), \
         patch.object(eng, "_calc_qty", new=AsyncMock(return_value=0)):
        # 유효 라이센스 → 게이트 통과 후 정상 경로(_calc_qty). qty=0 이라 이후 False 지만 게이트엔 안 걸림.
        res = asyncio.run(eng._execute_entry(s, FakeRealBroker(), 70000.0))
    assert res is False  # qty<=0 로 인한 False (게이트 차단 아님)


def test_mock_broker_skips_license_gate():
    s = _strategy()
    with patch("app.services.license_service.is_license_valid") as ilv, \
         patch.object(eng, "_calc_qty", new=AsyncMock(return_value=0)):
        res = asyncio.run(eng._execute_entry(s, FakeMockBroker(), 70000.0))
    assert res is False
    ilv.assert_not_called()  # 모의 브로커는 라이센스 체크 자체를 안 함
