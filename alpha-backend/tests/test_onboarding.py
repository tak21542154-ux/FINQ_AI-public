"""v11 온보딩 진행률 + 활성화 funnel 테스트 (2026-05-19).

- /api/onboarding/progress 인증 게이트
- /api/onboarding/mark step 검증
- /api/admin/onboarding/funnel 어드민 게이트
- onboarding_service 단위 테스트 (record_step idempotent, progress, funnel)
"""
import os
import sys
import uuid

import pytest
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import main  # noqa: E402
from app.db.database import SessionLocal  # noqa: E402
from app.models.models import User, UserActivityEvent  # noqa: E402
from app.services.onboarding_service import (  # noqa: E402
    ONBOARDING_STEPS,
    record_step,
    get_user_progress,
    activation_funnel,
    time_to_first_real_trade,
)

client = TestClient(main.app)


# ─── 게이트 ───────────────────────────────────────────────────────


def test_progress_requires_auth():
    assert client.get("/api/onboarding/progress").status_code in (401, 403)


def test_mark_requires_auth():
    r = client.post("/api/onboarding/mark", json={"step": "ai_used"})
    assert r.status_code in (401, 403)


def test_admin_funnel_requires_admin():
    r = client.get("/api/admin/onboarding/funnel")
    assert r.status_code in (401, 403)


def test_admin_time_to_trade_requires_admin():
    r = client.get("/api/admin/onboarding/time-to-trade")
    assert r.status_code in (401, 403)


# ─── 서비스 단위 테스트 ────────────────────────────────────────────


@pytest.fixture
def db_user():
    """임시 유저 생성 + cleanup."""
    db = SessionLocal()
    suffix = uuid.uuid4().hex[:8]
    u = User(
        username=f"onb_{suffix}",
        email=f"onb_{suffix}@test.com",
        hashed_password="x",
        full_name=f"Onboarding Test {suffix}",
        is_active=True,
        is_admin=False,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    yield db, u
    # 정리: 이벤트 + 유저 삭제
    db.query(UserActivityEvent).filter(UserActivityEvent.user_id == u.id).delete()
    db.query(User).filter(User.id == u.id).delete()
    db.commit()
    db.close()


def test_record_step_idempotent(db_user):
    db, u = db_user
    assert record_step(db, u.id, "signup") is True
    # 두 번째 호출은 False (이미 기록됨)
    assert record_step(db, u.id, "signup") is False
    # event 는 1건만
    cnt = (
        db.query(UserActivityEvent)
        .filter(
            UserActivityEvent.user_id == u.id,
            UserActivityEvent.event_type == "onboarding_signup",
        )
        .count()
    )
    assert cnt == 1


def test_record_step_unknown_returns_false(db_user):
    db, u = db_user
    assert record_step(db, u.id, "bogus_step") is False


def test_get_user_progress_empty(db_user):
    db, u = db_user
    p = get_user_progress(db, u.id)
    assert p["user_id"] == u.id
    assert p["completed"] == []
    assert p["next_step"] == "signup"
    assert p["percent"] == 0
    assert p["total_steps"] == 5
    assert len(p["steps"]) == 5


def test_get_user_progress_partial(db_user):
    db, u = db_user
    record_step(db, u.id, "signup")
    record_step(db, u.id, "broker_added")
    p = get_user_progress(db, u.id)
    assert p["completed"] == ["signup", "broker_added"]
    assert p["next_step"] == "paper_run"
    assert p["percent"] == 40  # 2/5


def test_get_user_progress_complete(db_user):
    db, u = db_user
    for s in ONBOARDING_STEPS:
        record_step(db, u.id, s)
    p = get_user_progress(db, u.id)
    assert len(p["completed"]) == 5
    assert p["next_step"] is None
    assert p["percent"] == 100


def test_activation_funnel_structure(db_user):
    """funnel 응답 구조 + 전환율 계산."""
    db, u = db_user
    record_step(db, u.id, "signup")
    record_step(db, u.id, "broker_added")
    # days=365 로 충분히 넓게
    f = activation_funnel(db, days=365)
    assert "total_signups" in f
    assert "stages" in f
    assert len(f["stages"]) == 5
    keys = [s["key"] for s in f["stages"]]
    assert keys == list(ONBOARDING_STEPS)
    # signup 스테이지의 conv 는 100 (= 자기 자신)
    assert f["stages"][0]["conv_from_prev"] == 100.0


def test_time_to_first_real_trade_no_users(db_user):
    """real_run 미도달 유저는 카운트에 포함되지 않는다.

    time_to_first_real_trade 는 전체 사용자 대상 글로벌 지표이므로
    (DB 에 기존 실데이터가 있을 수 있음) 절대값이 아니라
    '테스트 유저 추가로 인한 증가분'으로 검증한다(§178 실데이터 기반).
    """
    db, u = db_user
    baseline = time_to_first_real_trade(db, days=365)["users_reached"]
    record_step(db, u.id, "signup")
    # real_run 미기록 → 이 유저는 카운트되면 안 됨
    r = time_to_first_real_trade(db, days=365)
    assert r["users_reached"] == baseline


def test_time_to_first_real_trade_with_data(db_user):
    """signup + real_run 양쪽 있으면 정상 산출 (증가분 기준).

    real_at > signup_at 인 경우에만 카운트되며, 동일 시점 기록(delta 0)이면
    제외될 수 있으므로 증가분은 0 또는 1.
    """
    db, u = db_user
    baseline = time_to_first_real_trade(db, days=365)["users_reached"]
    record_step(db, u.id, "signup")
    # real_run 도 동일 시점에 기록 (delta ≈ 0)
    record_step(db, u.id, "real_run")
    r = time_to_first_real_trade(db, days=365)
    # 시간차가 양수일 때만 +1 (동일 초 기록이면 +0)
    assert r["users_reached"] in (baseline, baseline + 1)


# ═══════════════════════════════════════════════════════════════════════════════
# B3 — 온보딩 활성화 상태(status) + 어드민 활성화 집계(activation)
# 실제 테이블(TradingInstance/OrderExecution/ScheduledStrategy/크리덴셜/커뮤니티)에
# 결정적 데이터를 넣고 각 step·승격 넛지·퍼널을 검증한다(§178 실데이터 기반).
# ═══════════════════════════════════════════════════════════════════════════════
import uuid as _uuid
from datetime import datetime, timezone, timedelta

from app.models.models import (  # noqa: E402
    TradingInstance,
    ScheduledStrategy,
    InstanceStrategy,
    Strategy,
    OrderExecution,
    CommunityPost,
    License,
)
from app.models.broker_credential import BrokerCredential  # noqa: E402
from app.models.exchange_credential import ExchangeCredential  # noqa: E402
from app.api.routes.onboarding import (  # noqa: E402
    build_onboarding_status,
    mock_executed,
    real_account_linked,
    has_strategy,
    mock_win_stats,
    PROMO_MIN_SAMPLE,
)


@pytest.fixture
def onb_env():
    """활성화 테스트용 유저 + 관련 행 생성/정리(모든 자식 행을 user_id 로 청소)."""
    db = SessionLocal()
    suffix = _uuid.uuid4().hex[:8]
    u = User(
        username=f"act_{suffix}",
        email=f"act_{suffix}@test.com",
        hashed_password="x",
        full_name=f"Activation {suffix}",
        is_active=True,
        is_admin=False,
    )
    db.add(u)
    db.commit()
    db.refresh(u)

    def _mk_instance(is_mock=True):
        inst = TradingInstance(
            user_id=u.id, name="inst", broker_type="kis",
            account_no="00000000-01", is_mock=is_mock,
        )
        db.add(inst)
        db.commit()
        db.refresh(inst)
        return inst

    def _mk_scheduled(instance, status="pending_entry", realized_pnl=0.0):
        now = datetime.now(timezone.utc)
        s = ScheduledStrategy(
            user_id=u.id, instance_id=instance.id, asset_class="stock",
            symbol="005930", status=status, realized_pnl=realized_pnl,
            expires_at=now + timedelta(days=3), user_consent_at=now,
        )
        db.add(s)
        db.commit()
        db.refresh(s)
        return s

    def _mk_execution(strategy, status="filled"):
        ex = OrderExecution(
            idempotency_key=_uuid.uuid4().hex, strategy_id=strategy.id,
            user_id=u.id, action="BUY", boundary="entry", status=status,
            qty=1.0, req_price=1000.0,
        )
        db.add(ex)
        db.commit()
        db.refresh(ex)
        return ex

    helpers = type("H", (), {})()
    helpers.mk_instance = _mk_instance
    helpers.mk_scheduled = _mk_scheduled
    helpers.mk_execution = _mk_execution

    yield db, u, helpers

    # ── cleanup (자식 → 부모) ──
    inst_ids = [i.id for i in db.query(TradingInstance.id).filter(TradingInstance.user_id == u.id)]
    db.query(OrderExecution).filter(OrderExecution.user_id == u.id).delete(synchronize_session=False)
    if inst_ids:
        db.query(InstanceStrategy).filter(InstanceStrategy.instance_id.in_(inst_ids)).delete(synchronize_session=False)
    db.query(ScheduledStrategy).filter(ScheduledStrategy.user_id == u.id).delete(synchronize_session=False)
    db.query(Strategy).filter(Strategy.user_id == u.id).delete(synchronize_session=False)
    db.query(TradingInstance).filter(TradingInstance.user_id == u.id).delete(synchronize_session=False)
    db.query(CommunityPost).filter(CommunityPost.user_id == u.id).delete(synchronize_session=False)
    db.query(BrokerCredential).filter(BrokerCredential.user_id == u.id).delete(synchronize_session=False)
    db.query(ExchangeCredential).filter(ExchangeCredential.user_id == u.id).delete(synchronize_session=False)
    db.query(License).filter(License.user_id == u.id).delete(synchronize_session=False)
    db.query(UserActivityEvent).filter(UserActivityEvent.user_id == u.id).delete(synchronize_session=False)
    db.query(User).filter(User.id == u.id).delete(synchronize_session=False)
    db.commit()
    db.close()


# ─── 인증 게이트 ───────────────────────────────────────────────────

def test_status_requires_auth():
    assert client.get("/api/onboarding/status").status_code in (401, 403)


def test_activation_requires_admin():
    assert client.get("/api/admin/crm/activation").status_code in (401, 403)


# ─── build_onboarding_status 결정적 시나리오 ──────────────────────────

def test_status_fresh_user_all_false(onb_env):
    """신규 유저 — 모든 step false, 승격 불가, first_*_at null."""
    db, u, _ = onb_env
    r = build_onboarding_status(db, u)
    assert r["total"] == 5
    assert r["completed_count"] == 0
    assert r["steps"] == {
        "strategy_created": False,
        "mock_executed": False,
        "telegram_linked": False,
        "community_engaged": False,
        "real_account_linked": False,
    }
    assert r["first_strategy_at"] is None
    assert r["first_execution_at"] is None
    assert r["promotion"] == {"eligible": False, "reason": None, "win_rate": None}


def test_status_fully_onboarded_all_true(onb_env):
    """전략+모의체결+텔레그램+커뮤니티+실계좌 모두 갖춘 유저 → 5/5."""
    db, u, h = onb_env
    inst = h.mk_instance(is_mock=True)
    s = h.mk_scheduled(inst)
    h.mk_execution(s, status="filled")               # mock_executed
    db.add(CommunityPost(user_id=u.id, content="첫 글", is_ai=False))  # community_engaged
    db.add(BrokerCredential(user_id=u.id, broker_code="korea_investment",
                            trading_mode="real", is_active=True))       # real_account_linked
    u.telegram_chat_id = "123456"                                        # telegram_linked
    db.commit()

    r = build_onboarding_status(db, u)
    assert r["completed_count"] == 5
    assert all(r["steps"].values())
    assert r["first_strategy_at"] is not None
    assert r["first_execution_at"] is not None
    # 실계좌 연동 상태에선 승격 넛지 비활성.
    assert r["promotion"]["eligible"] is False


def test_mock_executed_only_counts_mock_instance(onb_env):
    """실(real) 인스턴스 체결은 mock_executed 로 치지 않는다."""
    db, u, h = onb_env
    real_inst = h.mk_instance(is_mock=False)
    s = h.mk_scheduled(real_inst)
    h.mk_execution(s, status="filled")
    assert mock_executed(db, u.id) is False
    # 모의 인스턴스 체결을 추가하면 True.
    mock_inst = h.mk_instance(is_mock=True)
    s2 = h.mk_scheduled(mock_inst)
    h.mk_execution(s2, status="filled")
    assert mock_executed(db, u.id) is True


def test_real_account_paper_broker_not_real(onb_env):
    """paper(모의) 증권사 키는 실계좌로 치지 않는다. real 키만 True."""
    db, u, h = onb_env
    db.add(BrokerCredential(user_id=u.id, broker_code="korea_investment",
                            trading_mode="paper", is_active=True))
    db.commit()
    assert real_account_linked(db, u.id) is False
    db.add(BrokerCredential(user_id=u.id, broker_code="korea_investment",
                            trading_mode="real", is_active=True))
    db.commit()
    assert real_account_linked(db, u.id) is True


def test_has_strategy_via_instance_strategy(onb_env):
    """InstanceStrategy(인스턴스 경유)만 있어도 strategy_created True."""
    db, u, h = onb_env
    inst = h.mk_instance(is_mock=True)
    strat = Strategy(user_id=u.id, name="S1", strategy_type="MOMENTUM")
    db.add(strat)
    db.commit()
    db.refresh(strat)
    db.add(InstanceStrategy(instance_id=inst.id, strategy_id=strat.id))
    db.commit()
    assert has_strategy(db, u.id) is True


def test_promotion_eligible_with_winning_mock_trades(onb_env):
    """실계좌 미연동 + 모의 청산 표본 충분 + 승률 양호 → 승격 넛지 eligible."""
    db, u, h = onb_env
    inst = h.mk_instance(is_mock=True)
    # 5건 모두 승리(realized_pnl > 0) → 승률 100%
    for _ in range(PROMO_MIN_SAMPLE):
        h.mk_scheduled(inst, status="exited", realized_pnl=1000.0)
    n, wr = mock_win_stats(db, u.id)
    assert n == PROMO_MIN_SAMPLE
    assert wr == 100.0
    r = build_onboarding_status(db, u)
    assert r["promotion"]["eligible"] is True
    assert r["promotion"]["win_rate"] == 100.0
    assert "승률" in r["promotion"]["reason"]
    # 컴플라이언스: 권유·보장 문구 없음.
    for banned in ("자동매매", "보장", "추천", "권유"):
        assert banned not in r["promotion"]["reason"]


def test_promotion_insufficient_sample_null_winrate(onb_env):
    """표본 부족(n < 최소치)이면 eligible False, win_rate None."""
    db, u, h = onb_env
    inst = h.mk_instance(is_mock=True)
    for _ in range(PROMO_MIN_SAMPLE - 1):  # 표본 부족
        h.mk_scheduled(inst, status="exited", realized_pnl=1000.0)
    r = build_onboarding_status(db, u)
    assert r["promotion"]["eligible"] is False
    assert r["promotion"]["win_rate"] is None


def test_trial_days_left_from_license(onb_env):
    """trial 라이센스 end_date 로 잔여일 산출. 없으면 None."""
    db, u, h = onb_env
    assert build_onboarding_status(db, u)["trial_days_left"] is None
    db.add(License(
        user_id=u.id, license_key=f"K-{_uuid.uuid4().hex[:10]}", type="trial",
        status="active", end_date=datetime.now(timezone.utc) + timedelta(days=5),
    ))
    db.commit()
    left = build_onboarding_status(db, u)["trial_days_left"]
    assert isinstance(left, int)
    assert 4 <= left <= 5


def test_trial_days_left_uses_the_one_ruler(onb_env):
    """체험 잔여일도 만료 알림과 **같은 자**로 센다 (2026-08-26).

    예전에는 여기만 올림(ceil)이라, 만료 시각이 늦은 라이선스에서 하루 더 세었다:
    만료 KST 09-25 23:00 · 지금 KST 09-24 09:00 → 여기 "2일" / 텔레그램 "내일 만료".
    """
    from datetime import timezone as _tz
    from app.api.routes.onboarding import _trial_days_left
    from app.services.license_service import days_left_kst

    KST = _tz(timedelta(hours=9))
    db, u, h = onb_env
    # 프로덕션은 DB(UTC)에서 값을 받는다 — KST-aware 로 넣으면 옛 코드도 우연히 맞는다.
    end = datetime(2026, 9, 25, 23, 0, tzinfo=KST).astimezone(timezone.utc)
    now = datetime(2026, 9, 24, 9, 0, tzinfo=KST).astimezone(timezone.utc)
    db.add(License(
        user_id=u.id, license_key=f"K-{_uuid.uuid4().hex[:10]}", type="trial",
        status="active", end_date=end,
    ))
    db.commit()

    assert _trial_days_left(db, u.id, now=now) == 1        # 옛 ceil 은 2 였다
    assert _trial_days_left(db, u.id, now=now) == days_left_kst(end, now)

    # 이미 지난 체험은 음수가 아니라 0 — 화면에 "-3일 남음" 이 뜨면 안 된다.
    assert _trial_days_left(db, u.id, now=end + timedelta(days=3)) == 0


# ─── 어드민 활성화 집계 엔드포인트 ────────────────────────────────────

def test_activation_endpoint_shape(onb_env):
    """어드민 activation 응답 계약(shape) + 신규 유저 반영."""
    db, u, h = onb_env
    inst = h.mk_instance(is_mock=True)
    s = h.mk_scheduled(inst)
    h.mk_execution(s, status="filled")

    r = client.get("/api/admin/crm/activation")
    assert r.status_code == 200
    data = r.json()
    # 최상위 계약 키(전역 disclaimer 미들웨어가 top-level 'disclaimer' 를 덧붙이므로 subset 검증).
    assert {
        "median_minutes_to_first_strategy",
        "median_minutes_to_first_execution",
        "activation_funnel",
        "recent",
    }.issubset(data.keys())
    funnel = data["activation_funnel"]
    assert set(funnel.keys()) == {"signed_up", "strategy_created", "mock_executed", "real_linked"}
    for v in funnel.values():
        assert isinstance(v, int)
    # 방금 만든 유저가 반영되어 각 단계 최소 1 이상.
    assert funnel["signed_up"] >= 1
    assert funnel["strategy_created"] >= 1
    assert funnel["mock_executed"] >= 1
    # 중앙값은 float 또는 None.
    for k in ("median_minutes_to_first_strategy", "median_minutes_to_first_execution"):
        assert data[k] is None or isinstance(data[k], (int, float))
    # 최근 가입 목록: id 내림차순 → 방금 만든 유저가 선두, 계약 키 보유.
    assert isinstance(data["recent"], list) and len(data["recent"]) <= 20
    top = data["recent"][0]
    assert set(top.keys()) == {
        "user_id", "name", "signed_up_at", "first_strategy_at", "first_execution_at", "stage",
    }
    assert top["user_id"] == u.id
    assert top["first_strategy_at"] is not None
    assert top["first_execution_at"] is not None
