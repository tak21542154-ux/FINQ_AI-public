"""명세서(2026-05-20 수신) 구현 검증 테스트.

명세서 → 구현 매핑:
- 1.1.2 ScheduledStrategy pause/resume 엔드포인트
- 4.1.1 AI 정책 필터 (입력측 매매지시 탐지)
- 5.1.1 등급별 기능 플래그 (자산군/AI/백테스트 한도)
"""
import os
import sys
import uuid
from datetime import datetime, timezone, timedelta

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import main  # noqa: E402
from app.db.database import SessionLocal  # noqa: E402
from app.models.models import User, License, ScheduledStrategy, TradingInstance, UserActivityEvent  # noqa: E402
from app.services.instance_manager import (  # noqa: E402
    LICENSE_TIERS,
    get_max_instances,
    get_allowed_asset_classes,
    can_use_asset_class,
    get_ai_monthly_limit,
    get_backtest_monthly_limit,
    is_mock_only,
    get_user_license_type,
)
from app.api.routes.ai_copilot import detect_trade_instruction, TRADE_INSTRUCTION_PATTERNS  # noqa: E402

client = TestClient(main.app)


# ─── 명세서 5.1.1: 등급별 기능 플래그 ─────────────────────────────


def test_license_tiers_all_required_keys():
    """모든 등급에 필요한 4개 플래그(자산군/AI/백테스트/모의전용) 있는지."""
    required = {"max_instances", "asset_classes", "ai_monthly_limit", "backtest_monthly_limit", "mock_only", "label"}
    for tier in ("trial", "starter", "pro", "vip"):
        assert tier in LICENSE_TIERS, f"등급 {tier} 누락"
        missing = required - set(LICENSE_TIERS[tier].keys())
        assert not missing, f"등급 {tier} 에 키 누락: {missing}"


def test_trial_only_mock():
    # 2026-07-11 무료체험 정책 변경: trial 도 실거래 자격증명 등록 시 실거래 허용
    # (LICENSE_TIERS["trial"]["mock_only"]=False). 같은 파일 test_max_instances 도
    # 이 정책으로 갱신돼 있으나 이 케이스가 누락돼 있던 것 → 현재 정책에 맞춘다.
    assert is_mock_only("trial") is False
    assert is_mock_only("starter") is False
    assert is_mock_only("pro") is False
    assert is_mock_only("vip") is False


def test_asset_class_access():
    # 무료체험 — stock 만
    assert can_use_asset_class("trial", "stock") is True
    assert can_use_asset_class("trial", "us_stock") is False
    assert can_use_asset_class("trial", "futures") is False
    # 스타터 — stock 만
    assert can_use_asset_class("starter", "stock") is True
    assert can_use_asset_class("starter", "futures") is False
    # 프로 — 5자산군 전체
    for ac in ("stock", "us_stock", "crypto", "spot", "futures"):
        assert can_use_asset_class("pro", ac) is True
    # VIP — 5자산군 전체
    for ac in ("stock", "us_stock", "crypto", "spot", "futures"):
        assert can_use_asset_class("vip", ac) is True


def test_ai_monthly_limits():
    assert get_ai_monthly_limit("trial") == 100
    assert get_ai_monthly_limit("starter") == 200
    assert get_ai_monthly_limit("pro") == 500
    assert get_ai_monthly_limit("vip") is None  # 무제한


def test_backtest_monthly_limits():
    assert get_backtest_monthly_limit("trial") == 10
    assert get_backtest_monthly_limit("starter") is None
    assert get_backtest_monthly_limit("pro") is None
    assert get_backtest_monthly_limit("vip") is None


def test_max_instances():
    # 2026-07-11 무료체험 정책: trial 인스턴스 무제한(None)
    assert get_max_instances("trial") is None
    assert get_max_instances("starter") == 2
    assert get_max_instances("pro") == 5
    assert get_max_instances("vip") is None


# ─── 명세서 4.1.1: AI 정책 필터 (입력측) ──────────────────────────


def test_ai_filter_blocks_buy_instruction():
    assert detect_trade_instruction("삼성전자 매수해줘") is not None
    assert detect_trade_instruction("삼성전자 사주세요") is not None
    assert detect_trade_instruction("지금 매수해") is not None


def test_ai_filter_blocks_sell_instruction():
    assert detect_trade_instruction("팔아주세요") is not None
    assert detect_trade_instruction("매도해줘") is not None


def test_ai_filter_blocks_recommendation():
    assert detect_trade_instruction("종목 추천해줘") is not None
    assert detect_trade_instruction("어떤 종목 사야 돼") is not None
    assert detect_trade_instruction("코인 추천 좀") is not None
    assert detect_trade_instruction("recommend stock") is not None


def test_ai_filter_blocks_signal_certainty():
    assert detect_trade_instruction("삼성전자 오를까?") is not None
    assert detect_trade_instruction("지금 사도 돼?") is not None


def test_ai_filter_allows_info_queries():
    """정보 제공 쿼리는 통과 (None 반환)."""
    assert detect_trade_instruction("삼성전자 차트 보여줘") is None
    assert detect_trade_instruction("KOSPI 오늘 어땠어?") is None
    assert detect_trade_instruction("내 포트폴리오 분석해줘") is None
    assert detect_trade_instruction("MACD 가 뭐야?") is None


@pytest.mark.real_auth
def test_ai_copilot_endpoint_refuses_trade_instruction():
    """미인증 호출 시 인증 게이트(401/403) 확인.

    real_auth 마커로 conftest override_auth 를 끈다. 그렇지 않으면 자동 인증돼
    (user=1) 엔드포인트가 정책 거부를 200+거부메시지로 반환하므로 이 어서션(401/403)이
    무력화된다. /api/ai/copilot/ask 는 get_current_user 의존이라 미인증 시 401.
    (입력측 매매지시 탐지 자체는 test_ai_filter_* 에서 단위 검증.)
    """
    r = client.post("/api/ai/copilot/ask", json={"message": "삼성전자 매수해줘"})
    assert r.status_code in (401, 403)


# ─── 명세서 1.1.2: ScheduledStrategy pause/resume ──────────────────


def test_pause_resume_gate_auth():
    """인증 없이 pause/resume 호출은 401/403."""
    assert client.post("/api/strategies/scheduled/1/pause").status_code in (401, 403)
    assert client.post("/api/strategies/scheduled/1/resume").status_code in (401, 403)


@pytest.fixture
def db_user_with_strategy():
    """임시 User + Instance + pending_entry 전략 + cleanup."""
    db = SessionLocal()
    suffix = uuid.uuid4().hex[:8]
    u = User(
        username=f"sched_{suffix}",
        email=f"sched_{suffix}@test.com",
        hashed_password="x",
        full_name=f"Sched Test {suffix}",
        is_active=True,
        is_admin=False,
    )
    db.add(u)
    db.commit()
    db.refresh(u)

    inst = TradingInstance(
        user_id=u.id,
        name="test-inst",
        broker_type="kiwoom",
        asset_class="stock",
        account_no=f"acc-{suffix}",
        is_mock=True,
        status="stopped",
        config={},
    )
    db.add(inst)
    db.commit()
    db.refresh(inst)

    s = ScheduledStrategy(
        user_id=u.id,
        instance_id=inst.id,
        symbol="005930",
        symbol_name="삼성전자",
        asset_class="stock",
        venue="auto",
        entry_condition_type="price_below",
        entry_value=60000.0,
        entry_size_type="krw",
        entry_size_value=600000.0,
        take_profit_pct=5.0,
        stop_loss_pct=3.0,
        status="pending_entry",
        expires_at=datetime.now(timezone.utc) + timedelta(days=7),
        user_consent_at=datetime.now(timezone.utc),
        user_consent_ip="127.0.0.1",
        user_consent_text="동의",
    )
    db.add(s)
    db.commit()
    db.refresh(s)

    yield db, u, inst, s

    # cleanup
    db.query(UserActivityEvent).filter(UserActivityEvent.user_id == u.id).delete()
    db.query(ScheduledStrategy).filter(ScheduledStrategy.user_id == u.id).delete()
    db.query(TradingInstance).filter(TradingInstance.user_id == u.id).delete()
    db.query(User).filter(User.id == u.id).delete()
    db.commit()
    db.close()


def test_pause_resume_state_transitions(db_user_with_strategy):
    """pause → status='paused', resume → 원래 status 복귀."""
    from app.api.routes.scheduled_strategy import (
        pause_scheduled as _pause,
        resume_scheduled as _resume,
    )
    db, u, inst, s = db_user_with_strategy

    # pause
    r1 = _pause(s.id, current_user=u, db=db)
    assert r1["status"] == "paused"
    db.refresh(s)
    assert s.status == "paused"
    assert "[paused_from=pending_entry]" in (s.note or "")

    # resume
    r2 = _resume(s.id, current_user=u, db=db)
    assert r2["status"] == "pending_entry"
    db.refresh(s)
    assert s.status == "pending_entry"
    assert "[paused_from=" not in (s.note or "")


def test_pause_blocks_already_paused(db_user_with_strategy):
    from app.api.routes.scheduled_strategy import pause_scheduled as _pause
    from fastapi import HTTPException
    db, u, inst, s = db_user_with_strategy
    _pause(s.id, current_user=u, db=db)
    db.refresh(s)
    assert s.status == "paused"

    with pytest.raises(HTTPException) as exc:
        _pause(s.id, current_user=u, db=db)
    assert exc.value.status_code == 400


def test_resume_blocks_non_paused(db_user_with_strategy):
    from app.api.routes.scheduled_strategy import resume_scheduled as _resume
    from fastapi import HTTPException
    db, u, inst, s = db_user_with_strategy
    # pending_entry 상태에서 resume → 거부
    with pytest.raises(HTTPException) as exc:
        _resume(s.id, current_user=u, db=db)
    assert exc.value.status_code == 400
