"""D2 오픈 트리거 웹훅 테스트 — 등록/소유검증/발화/토큰 마스킹/passphrase/레이트리밋/상한/비활성/삭제.

★ 적법성 핵심 검증:
 - 웹훅 본문의 주문 파라미터는 전부 무시된다 — 종목/수량/가격은 사전 등록 설정에서만.
 - 발화는 기존 ScheduledStrategy(사전동의) 경로 재사용 — status='pending_entry' 로 생성,
   consent_text 에 웹훅 사전 등록 동의 스냅샷 영속.
 - url_token 은 생성 응답 1회만 전체 노출, 이후 앞 6자+*** 마스킹. passphrase 는 어떤
   응답에도 미포함.
 - fire 응답에 계좌·자산 정보 노출 ✗ — {fired, strategy_id} 만.
전부 결정적(in-memory SQLite, 네트워크 ✗ — 레이트리밋은 last_fired_at 직접 조작).
"""
import json
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.db.database import Base, get_db
from app.api.deps import get_current_user
from app.models.models import ScheduledStrategy, TradingInstance, User
from app.models.webhook_trigger import WebhookTrigger
from app.api.routes.webhooks import (
    MAX_ACTIVE_STRATEGIES_PER_WEBHOOK,
    MIN_FIRE_INTERVAL_SEC,
    router as webhooks_router,
    fire_router as webhook_fire_router,
)

VALID_CONFIG = {
    "asset_class": "stock",
    "symbol": "005930",
    "symbol_name": "삼성전자",
    "entry_condition_type": "price_below",
    "entry_value": 70000.0,
    "entry_size_type": "krw",
    "entry_size_value": 1_000_000.0,
    "take_profit_pct": 3.0,
    "stop_loss_pct": 2.0,
    "dca_max_tiers": 2,
    "dca_drop_pct": 2.5,
    "dca_multiplier": 1.5,
}


@pytest.fixture()
def api_ctx():
    """격리 FastAPI 앱 + in-memory SQLite + 사용자 2명 + u1 소유 stock 인스턴스."""
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    TestSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    session = TestSession()
    u1 = User(username="wh_user1", email="w1@test.local", hashed_password="x", is_active=True)
    u2 = User(username="wh_user2", email="w2@test.local", hashed_password="x", is_active=True)
    session.add_all([u1, u2])
    session.commit()
    session.refresh(u1)
    session.refresh(u2)

    inst1 = TradingInstance(
        user_id=u1.id, name="u1 주식 인스턴스", broker_type="mock",
        asset_class="stock", account_no="000-0001", is_mock=True,
    )
    inst2 = TradingInstance(
        user_id=u2.id, name="u2 주식 인스턴스", broker_type="mock",
        asset_class="stock", account_no="000-0002", is_mock=True,
    )
    session.add_all([inst1, inst2])
    session.commit()
    session.refresh(inst1)
    session.refresh(inst2)

    app = FastAPI()
    app.include_router(webhooks_router)
    app.include_router(webhook_fire_router)

    def _get_db():
        db = TestSession()
        try:
            yield db
        finally:
            db.close()

    current = {"user": u1}
    app.dependency_overrides[get_db] = _get_db
    app.dependency_overrides[get_current_user] = lambda: current["user"]

    client = TestClient(app)
    yield {
        "client": client, "u1": u1, "u2": u2, "current": current,
        "inst1": inst1, "inst2": inst2, "Session": TestSession,
    }
    session.close()


def _register(ctx, name="TV 돌파 시그널", instance_id=None, config=None, passphrase=None):
    body = {
        "name": name,
        "instance_id": instance_id if instance_id is not None else ctx["inst1"].id,
        "strategy_config": config if config is not None else dict(VALID_CONFIG),
    }
    if passphrase is not None:
        body["passphrase"] = passphrase
    return ctx["client"].post("/api/webhooks", json=body)


def _rewind_last_fired(ctx, webhook_id, seconds=None):
    """레이트리밋 우회용 — last_fired_at 을 과거로 되돌린다 (결정적 테스트, sleep ✗)."""
    seconds = seconds if seconds is not None else MIN_FIRE_INTERVAL_SEC + 10
    db = ctx["Session"]()
    w = db.get(WebhookTrigger, webhook_id)
    w.last_fired_at = datetime.now(timezone.utc) - timedelta(seconds=seconds)
    db.commit()
    db.close()


# ═════════════════════════════════════════════════════════════════════════════
# 1) 등록 (POST /api/webhooks)
# ═════════════════════════════════════════════════════════════════════════════
class TestRegister:
    def test_register_returns_full_token_once_then_masked(self, api_ctx):
        """생성 응답에서만 전체 토큰 노출 — 목록은 앞 6자+*** 마스킹."""
        r = _register(api_ctx, passphrase="secret1234")
        assert r.status_code == 200, r.text
        body = r.json()
        full = body["url_token"]
        assert len(full) >= 40                     # secrets.token_urlsafe(32) ≈ 43자
        assert body["fire_count"] == 0
        assert body["is_active"] is True
        assert body["name"] == "TV 돌파 시그널"
        assert "passphrase" not in body            # passphrase 는 어떤 응답에도 미포함
        assert body["has_passphrase"] is True

        lr = api_ctx["client"].get("/api/webhooks")
        assert lr.status_code == 200
        items = lr.json()
        assert len(items) == 1
        assert items[0]["url_token"] == f"{full[:6]}***"   # 마스킹
        assert full not in lr.text                          # 전체 토큰 재노출 ✗
        assert "passphrase" not in items[0]
        assert items[0]["has_passphrase"] is True

    def test_register_requires_own_instance_404(self, api_ctx):
        """남의 인스턴스/없는 인스턴스로는 등록 불가 — 404."""
        r1 = _register(api_ctx, instance_id=api_ctx["inst2"].id)   # u2 소유
        assert r1.status_code == 404
        r2 = _register(api_ctx, instance_id=999999)
        assert r2.status_code == 404
        assert api_ctx["client"].get("/api/webhooks").json() == []

    def test_register_rejects_non_whitelist_fields_422(self, api_ctx):
        """화이트리스트 밖 키(런타임/식별/동의 필드 주입) 는 422 정직 거절."""
        for bad_key in ("status", "user_id", "dca_current_tier", "user_consent_text", "side"):
            cfg = dict(VALID_CONFIG)
            cfg[bad_key] = "x"
            r = _register(api_ctx, config=cfg)
            assert r.status_code == 422, (bad_key, r.text)
            assert bad_key in r.json()["detail"]

    def test_register_invalid_config_422(self, api_ctx):
        """스키마 위반(자산군 패턴/사이즈 0) 은 등록 시점에 422."""
        bad_asset = dict(VALID_CONFIG, asset_class="derivative")
        assert _register(api_ctx, config=bad_asset).status_code == 422
        zero_size = dict(VALID_CONFIG, entry_size_value=0)
        assert _register(api_ctx, config=zero_size).status_code == 422
        no_entry_price = dict(VALID_CONFIG, entry_value=0)
        assert _register(api_ctx, config=no_entry_price).status_code == 422

    def test_register_asset_class_mismatch_400(self, api_ctx):
        """전략 자산군 ≠ 인스턴스 자산군 → 400 (발화 시점이 아니라 등록 시점에 알림)."""
        cfg = dict(VALID_CONFIG, asset_class="crypto", symbol="KRW-BTC")
        r = _register(api_ctx, config=cfg)
        assert r.status_code == 400
        assert "자산군" in r.json()["detail"]


# ═════════════════════════════════════════════════════════════════════════════
# 2) 발화 (POST /api/webhook/fire/{url_token}) — 무인증
# ═════════════════════════════════════════════════════════════════════════════
class TestFire:
    def test_fire_creates_strategy_from_stored_config(self, api_ctx):
        """★핵심 — 발화는 저장된 설정으로 기존 ScheduledStrategy(사전동의) 경로 재사용."""
        token = _register(api_ctx).json()["url_token"]
        r = api_ctx["client"].post(f"/api/webhook/fire/{token}")
        assert r.status_code == 200, r.text
        body = r.json()
        # ★fire 응답에 계좌·자산 정보 노출 금지 — fired + strategy_id 만
        assert set(body.keys()) == {"fired", "strategy_id"}
        assert body["fired"] is True

        db = api_ctx["Session"]()
        s = db.get(ScheduledStrategy, body["strategy_id"])
        assert s is not None
        assert s.user_id == api_ctx["u1"].id
        assert s.instance_id == api_ctx["inst1"].id
        assert s.symbol == "005930"
        assert s.entry_size_value == 1_000_000.0
        assert s.take_profit_pct == 3.0
        assert s.status == "pending_entry"                 # 기존 경로와 동일 수명주기
        assert s.user_consent_at is not None               # 사전 동의 영속 (법적 요건)
        assert "웹훅 사전 등록 동의" in (s.user_consent_text or "")
        assert "[webhook#" in (s.note or "")               # 웹훅 발화 마커 (상한 집계 기준)
        db.close()

        # fire_count / last_fired_at 갱신
        items = api_ctx["client"].get("/api/webhooks").json()
        assert items[0]["fire_count"] == 1
        assert items[0]["last_fired_at"] is not None

    def test_fire_ignores_order_params_in_body(self, api_ctx):
        """★적법성 핵심 — 본문의 주문 파라미터(종목/수량/가격/방향)는 전부 무시된다."""
        token = _register(api_ctx).json()["url_token"]
        r = api_ctx["client"].post(f"/api/webhook/fire/{token}", json={
            "symbol": "999999",              # 종목 바꿔치기 시도
            "entry_size_value": 99_999_999,  # 수량 폭증 시도
            "entry_value": 1.0,              # 가격 조작 시도
            "side": "sell",                  # 방향 주입 시도
            "instance_id": api_ctx["inst2"].id,  # 남의 인스턴스 주입 시도
            "strategy_config": {"symbol": "888888"},
        })
        assert r.status_code == 200, r.text
        db = api_ctx["Session"]()
        s = db.get(ScheduledStrategy, r.json()["strategy_id"])
        # 저장된 사전 등록 설정 그대로 — 본문 값 반영 ✗
        assert s.symbol == "005930"
        assert s.entry_size_value == 1_000_000.0
        assert s.entry_value == 70000.0
        assert s.instance_id == api_ctx["inst1"].id
        db.close()

    def test_fire_invalid_token_404(self, api_ctx):
        r = api_ctx["client"].post("/api/webhook/fire/invalid-token-xyz")
        assert r.status_code == 404

    def test_fire_passphrase_mismatch_403(self, api_ctx):
        """passphrase 설정 시 — 미제공/불일치 403, 일치 시 발화."""
        token = _register(api_ctx, passphrase="secret1234").json()["url_token"]
        c = api_ctx["client"]
        assert c.post(f"/api/webhook/fire/{token}").status_code == 403                       # 미제공
        assert c.post(f"/api/webhook/fire/{token}", json={"passphrase": "wrong"}).status_code == 403
        r = c.post(f"/api/webhook/fire/{token}", json={"passphrase": "secret1234"})
        assert r.status_code == 200, r.text

    def test_fire_inactive_webhook_410(self, api_ctx):
        created = _register(api_ctx).json()
        api_ctx["client"].patch(f"/api/webhooks/{created['id']}", json={"is_active": False})
        r = api_ctx["client"].post(f"/api/webhook/fire/{created['url_token']}")
        assert r.status_code == 410
        # 재활성화하면 발화 가능
        api_ctx["client"].patch(f"/api/webhooks/{created['id']}", json={"is_active": True})
        assert api_ctx["client"].post(f"/api/webhook/fire/{created['url_token']}").status_code == 200

    def test_fire_rate_limit_429(self, api_ctx):
        """최소 발화 간격(60초) 내 재발화 → 429 + Retry-After."""
        created = _register(api_ctx).json()
        token = created["url_token"]
        c = api_ctx["client"]
        assert c.post(f"/api/webhook/fire/{token}").status_code == 200
        r = c.post(f"/api/webhook/fire/{token}")     # 즉시 재발화
        assert r.status_code == 429
        assert "Retry-After" in r.headers
        # 간격이 지나면 다시 발화 가능 (last_fired_at 되감기 — 결정적)
        _rewind_last_fired(api_ctx, created["id"])
        assert c.post(f"/api/webhook/fire/{token}").status_code == 200

    def test_fire_active_strategy_cap_409(self, api_ctx):
        """동시 활성 전략 상한(3개) 도달 → 409. 전략 종료 시 다시 발화 가능."""
        created = _register(api_ctx).json()
        token = created["url_token"]
        c = api_ctx["client"]
        sids = []
        for _ in range(MAX_ACTIVE_STRATEGIES_PER_WEBHOOK):
            r = c.post(f"/api/webhook/fire/{token}")
            assert r.status_code == 200, r.text
            sids.append(r.json()["strategy_id"])
            _rewind_last_fired(api_ctx, created["id"])

        r = c.post(f"/api/webhook/fire/{token}")
        assert r.status_code == 409
        assert "상한" in r.json()["detail"]

        # 1개 청산(exited) → 활성 2개 → 발화 재개
        db = api_ctx["Session"]()
        s = db.get(ScheduledStrategy, sids[0])
        s.status = "exited"
        db.commit()
        db.close()
        assert c.post(f"/api/webhook/fire/{token}").status_code == 200

    def test_fire_broken_stored_config_409_no_leak(self, api_ctx):
        """인스턴스가 사라진 웹훅 발화 → 409 (계좌/인스턴스 상세 노출 ✗)."""
        created = _register(api_ctx).json()
        db = api_ctx["Session"]()
        db.query(TradingInstance).filter(
            TradingInstance.id == api_ctx["inst1"].id
        ).delete()
        db.commit()
        db.close()
        r = api_ctx["client"].post(f"/api/webhook/fire/{created['url_token']}")
        assert r.status_code == 409
        assert "인스턴스" not in r.json()["detail"]   # 내부 검증 상세 비노출
        assert "계좌" not in r.json()["detail"]


# ═════════════════════════════════════════════════════════════════════════════
# 3) 토글/삭제 (PATCH/DELETE /api/webhooks/{id}) — 소유권
# ═════════════════════════════════════════════════════════════════════════════
class TestManage:
    def test_patch_toggle_is_active(self, api_ctx):
        created = _register(api_ctx).json()
        r = api_ctx["client"].patch(f"/api/webhooks/{created['id']}", json={"is_active": False})
        assert r.status_code == 200
        assert r.json()["is_active"] is False
        assert r.json()["url_token"].endswith("***")   # PATCH 응답도 마스킹

    # ── passphrase 재설정 (PATCH) ─────────────────────────────────────────
    # ★왜 필요했나★ 생성 때 받은 passphrase 는 어떤 응답에도 담기지 않는다
    # (`_to_dict` 는 `has_passphrase` 불리언만). 잃어버리면 발화가 403 으로 전부
    # 거절되는데 되찾을 길이 0개였고, 삭제·재등록하면 `url_token` 이 새로 발급돼
    # 트레이딩뷰 얼럿을 전부 고쳐야 했다. 아래 테스트는 ★URL 이 그대로★ 인 채
    # 비밀만 바뀌는 것을 발화로 확인한다.
    def test_patch_passphrase_reset_keeps_token(self, api_ctx):
        created = _register(api_ctx, passphrase="old-secret").json()
        token = created["url_token"]
        c = api_ctx["client"]
        r = c.patch(f"/api/webhooks/{created['id']}", json={"passphrase": "new-secret"})
        assert r.status_code == 200
        assert r.json()["has_passphrase"] is True
        assert "passphrase" not in r.json()        # 평문은 어떤 응답에도 ✗
        # 토큰은 그대로 — 트레이딩뷰 얼럿을 고치지 않아도 된다
        assert c.get("/api/webhooks").json()[0]["url_token"] == token[:6] + "***"
        # 옛 비밀은 거절, 새 비밀로 발화 성공
        assert c.post(f"/api/webhook/fire/{token}", json={"passphrase": "old-secret"}).status_code == 403
        assert c.post(f"/api/webhook/fire/{token}", json={"passphrase": "new-secret"}).status_code == 200

    def test_patch_passphrase_set_on_webhook_without_one(self, api_ctx):
        """생성 때 안 걸었던 웹훅에도 뒤늦게 걸 수 있다 — 종전엔 길이 0개였다."""
        created = _register(api_ctx).json()
        token = created["url_token"]
        c = api_ctx["client"]
        assert created["has_passphrase"] is False
        r = c.patch(f"/api/webhooks/{created['id']}", json={"passphrase": "later-secret"})
        assert r.status_code == 200 and r.json()["has_passphrase"] is True
        assert c.post(f"/api/webhook/fire/{token}").status_code == 403
        assert c.post(f"/api/webhook/fire/{token}", json={"passphrase": "later-secret"}).status_code == 200

    def test_patch_clear_passphrase(self, api_ctx):
        created = _register(api_ctx, passphrase="old-secret").json()
        token = created["url_token"]
        c = api_ctx["client"]
        r = c.patch(f"/api/webhooks/{created['id']}", json={"clear_passphrase": True})
        assert r.status_code == 200 and r.json()["has_passphrase"] is False
        # 토큰만으로 발화 — 생성 시 미설정과 같은 상태
        assert c.post(f"/api/webhook/fire/{token}").status_code == 200

    def test_patch_passphrase_rules(self, api_ctx):
        created = _register(api_ctx, passphrase="old-secret").json()
        c = api_ctx["client"]
        wid = created["id"]
        # 4자 미만은 생성과 같은 기준으로 거절
        assert c.patch(f"/api/webhooks/{wid}", json={"passphrase": "abc"}).status_code == 422
        assert c.patch(f"/api/webhooks/{wid}", json={"passphrase": "a" * 201}).status_code == 422
        # 바꾸면서 동시에 없애기 ✗
        r = c.patch(f"/api/webhooks/{wid}", json={"passphrase": "abcd", "clear_passphrase": True})
        assert r.status_code == 400
        # 빈 본문은 조용한 200 이 아니라 400
        assert c.patch(f"/api/webhooks/{wid}", json={}).status_code == 400
        # 거절된 회에 옛 비밀이 그대로 살아 있다
        assert c.post(
            f"/api/webhook/fire/{created['url_token']}", json={"passphrase": "old-secret"}
        ).status_code == 200

    def test_patch_passphrase_ownership_404(self, api_ctx):
        """남의 웹훅 passphrase 는 바꿀 수 없다 — 존재 여부도 숨긴 404."""
        created = _register(api_ctx, passphrase="old-secret").json()
        api_ctx["current"]["user"] = api_ctx["u2"]
        c = api_ctx["client"]
        assert c.patch(
            f"/api/webhooks/{created['id']}", json={"passphrase": "hijack"}
        ).status_code == 404
        api_ctx["current"]["user"] = api_ctx["u1"]
        assert c.post(
            f"/api/webhook/fire/{created['url_token']}", json={"passphrase": "old-secret"}
        ).status_code == 200

    def test_patch_is_active_only_leaves_passphrase(self, api_ctx):
        """종전 호출(`is_active` 하나)의 동작은 한 글자도 달라지지 않는다."""
        created = _register(api_ctx, passphrase="old-secret").json()
        c = api_ctx["client"]
        r = c.patch(f"/api/webhooks/{created['id']}", json={"is_active": False})
        assert r.status_code == 200
        assert r.json()["is_active"] is False and r.json()["has_passphrase"] is True
        r = c.patch(f"/api/webhooks/{created['id']}", json={"is_active": True})
        assert r.json()["is_active"] is True
        assert c.post(
            f"/api/webhook/fire/{created['url_token']}", json={"passphrase": "old-secret"}
        ).status_code == 200

    def test_patch_delete_ownership_404(self, api_ctx):
        """남의 웹훅은 토글/삭제 불가 — 존재 여부도 숨긴 404."""
        created = _register(api_ctx).json()
        api_ctx["current"]["user"] = api_ctx["u2"]
        c = api_ctx["client"]
        assert c.patch(f"/api/webhooks/{created['id']}", json={"is_active": False}).status_code == 404
        assert c.delete(f"/api/webhooks/{created['id']}").status_code == 404
        # u1 웹훅은 그대로 살아있고 발화도 가능
        api_ctx["current"]["user"] = api_ctx["u1"]
        assert c.get("/api/webhooks").json()[0]["is_active"] is True

    def test_delete_removes_webhook_then_fire_404(self, api_ctx):
        created = _register(api_ctx).json()
        c = api_ctx["client"]
        r = c.delete(f"/api/webhooks/{created['id']}")
        assert r.status_code == 200
        assert r.json() == {"ok": True, "id": created["id"]}
        assert c.get("/api/webhooks").json() == []
        # 삭제된 토큰 발화 → 404 (무효 토큰과 동일 — 정보 비노출)
        assert c.post(f"/api/webhook/fire/{created['url_token']}").status_code == 404


# ═════════════════════════════════════════════════════════════════════════════
# 4) 통합 — main.py 라우터/모델 등록 체인
# ═════════════════════════════════════════════════════════════════════════════
def test_main_registers_webhook_router_and_table():
    """main import 시 /api/webhooks 라우트와 webhook_triggers 테이블이 등록돼야 한다."""
    import main as main_module

    paths = {getattr(r, "path", None) for r in main_module.app.routes}
    assert "/api/webhooks" in paths
    assert "/api/webhooks/{webhook_id}" in paths
    assert "/api/webhook/fire/{url_token}" in paths
    assert "webhook_triggers" in Base.metadata.tables  # create_all 대상 등록 확인


# ═════════════════════════════════════════════════════════════════════════════
# 5) 상한 가시화 — 「신호는 갔는데 왜 안 샀나」
#    상한에 닿으면 발화가 409 로 거절되는데 `fire_count` 가 늘지 않아 목록만
#    보면 멀쩡해 보였다. 그래서 목록이 «지금 몇/몇인지» 를 함께 내려 준다.
# ═════════════════════════════════════════════════════════════════════════════
class TestFireIntervalVisible:
    """발화 최소 간격(429) — 패널 고지문이 숫자를 적을 수 있게 응답이 싣는다.

    429 는 트레이딩뷰 쪽에서 일어나므로 고객 화면엔 아무것도 뜨지 않는다. 숫자를
    화면에 박으면 `.env` 로 바꾼 운영값과 갈리므로 서버가 센 것만 내려 준다.
    """

    def test_create_and_list_carry_interval(self, api_ctx):
        created = _register(api_ctx).json()
        assert created["min_fire_interval_sec"] == MIN_FIRE_INTERVAL_SEC
        item = api_ctx["client"].get("/api/webhooks").json()[0]
        assert item["min_fire_interval_sec"] == MIN_FIRE_INTERVAL_SEC

    def test_toggle_carries_interval(self, api_ctx):
        created = _register(api_ctx).json()
        r = api_ctx["client"].patch(
            f"/api/webhooks/{created['id']}", json={"is_active": False}
        )
        assert r.status_code == 200
        assert r.json()["min_fire_interval_sec"] == MIN_FIRE_INTERVAL_SEC

    def test_interval_value_is_the_one_that_rejects(self, api_ctx):
        """내려 준 숫자가 ★실제 거절 기준★ 인가 — 그 안에 또 쏘면 429 다."""
        created = _register(api_ctx).json()
        token = created["url_token"]
        c = api_ctx["client"]
        assert c.post(f"/api/webhook/fire/{token}").status_code == 200
        r = c.post(f"/api/webhook/fire/{token}")
        assert r.status_code == 429
        assert str(created["min_fire_interval_sec"]) in r.json()["detail"]
        # 거절된 회에는 발화 횟수도 늘지 않는다(상한 거절과 같다)
        assert c.get("/api/webhooks").json()[0]["fire_count"] == 1

    def test_interval_absent_from_unauthenticated_fire_response(self, api_ctx):
        """무인증 발화 응답으로는 새지 않는다 — `_to_dict` 를 쓰지 않는 경로다."""
        created = _register(api_ctx).json()
        body = api_ctx["client"].post(f"/api/webhook/fire/{created['url_token']}").json()
        assert "min_fire_interval_sec" not in body
        assert "max_active_strategies" not in body


class TestActiveStrategyCapVisible:
    def test_create_response_carries_cap_and_zero(self, api_ctx):
        """갓 만든 웹훅 — 상한은 서버 값, 활성 수는 0(마커를 든 전략이 있을 수 없다)."""
        created = _register(api_ctx).json()
        assert created["max_active_strategies"] == MAX_ACTIVE_STRATEGIES_PER_WEBHOOK
        assert created["active_strategy_count"] == 0

    def test_list_counts_track_fires_up_to_cap(self, api_ctx):
        """발화마다 활성 수가 1 늘고, 상한에 닿은 뒤 409 가 떠도 숫자가 상한에 서 있다."""
        created = _register(api_ctx).json()
        token = created["url_token"]
        c = api_ctx["client"]

        for n in range(1, MAX_ACTIVE_STRATEGIES_PER_WEBHOOK + 1):
            assert c.post(f"/api/webhook/fire/{token}").status_code == 200
            _rewind_last_fired(api_ctx, created["id"])
            item = c.get("/api/webhooks").json()[0]
            assert item["active_strategy_count"] == n
            assert item["max_active_strategies"] == MAX_ACTIVE_STRATEGIES_PER_WEBHOOK

        # 상한 도달 — 발화는 409 이고 ★fire_count 는 늘지 않는다★
        before = c.get("/api/webhooks").json()[0]
        assert c.post(f"/api/webhook/fire/{token}").status_code == 409
        after = c.get("/api/webhooks").json()[0]
        assert after["fire_count"] == before["fire_count"]
        assert after["last_fired_at"] == before["last_fired_at"]
        # ★그래도 이 칸은 상한을 말한다 — 화면이 읽을 유일한 단서다★
        assert after["active_strategy_count"] == MAX_ACTIVE_STRATEGIES_PER_WEBHOOK

    def test_count_drops_when_strategy_exits(self, api_ctx):
        """전략이 끝나면 활성 수가 줄고, 발화가 다시 된다 — 발화 판정과 같은 기준."""
        created = _register(api_ctx).json()
        token = created["url_token"]
        c = api_ctx["client"]
        sids = []
        for _ in range(MAX_ACTIVE_STRATEGIES_PER_WEBHOOK):
            sids.append(c.post(f"/api/webhook/fire/{token}").json()["strategy_id"])
            _rewind_last_fired(api_ctx, created["id"])

        db = api_ctx["Session"]()
        db.get(ScheduledStrategy, sids[0]).status = "exited"
        db.commit()
        db.close()

        item = c.get("/api/webhooks").json()[0]
        assert item["active_strategy_count"] == MAX_ACTIVE_STRATEGIES_PER_WEBHOOK - 1
        assert c.post(f"/api/webhook/fire/{token}").status_code == 200

    def test_counts_do_not_bleed_between_webhooks(self, api_ctx):
        """마커가 닫는 대괄호를 포함하므로 다른 웹훅의 전략이 섞이지 않는다."""
        a = _register(api_ctx, name="웹훅 A").json()
        b = _register(api_ctx, name="웹훅 B").json()
        c = api_ctx["client"]
        assert c.post(f"/api/webhook/fire/{a['url_token']}").status_code == 200

        items = {w["id"]: w for w in c.get("/api/webhooks").json()}
        assert items[a["id"]]["active_strategy_count"] == 1
        assert items[b["id"]]["active_strategy_count"] == 0

    def test_patch_response_carries_count(self, api_ctx):
        """토글 응답도 같은 숫자를 돌려준다 — 화면이 목록을 다시 안 받아도 맞는다."""
        created = _register(api_ctx).json()
        c = api_ctx["client"]
        assert c.post(f"/api/webhook/fire/{created['url_token']}").status_code == 200
        r = c.patch(f"/api/webhooks/{created['id']}", json={"is_active": False})
        assert r.status_code == 200
        assert r.json()["active_strategy_count"] == 1
        assert r.json()["max_active_strategies"] == MAX_ACTIVE_STRATEGIES_PER_WEBHOOK

    def test_passphrase_never_in_response(self, api_ctx):
        """새 칸을 더해도 passphrase 는 어떤 응답에도 없다."""
        created = _register(api_ctx, passphrase="s3cret-pass").json()
        assert "passphrase" not in created
        assert created["has_passphrase"] is True
        for item in api_ctx["client"].get("/api/webhooks").json():
            assert "passphrase" not in item

    def test_passphrase_with_quote_needs_escaped_json_body(self, api_ctx):
        r"""★따옴표·역슬래시가 든 passphrase★ — 발화 본문을 JSON 으로 **이스케이프**해야 닿는다.

        PC 생성 성공 화면이 보여 주는 「메시지(Message) 본문」은 고객이 트레이딩뷰
        얼럿에 **그대로 붙여넣는 문자열**이다. 그 문자열을 따옴표 하나 없이 그냥
        이어 붙이면(`{"passphrase":"<값>"}`) 값에 `"` 나 `\` 가 섞인 순간 **JSON 이
        깨져** 본문 파싱에서 거절되고(422) — ★그 회에는 `fire_count` 가 늘지 않는다★
        (403/422 둘 다 대입보다 앞이다). 카드는 「발화 0회 · 활성」 으로 멀쩡해 보인다.
        서버는 이 값을 ★정상으로 받는다★(글자 수 제한만) — 즉 고치는 자리는 화면이다.
        """
        raw = 'a"b' + chr(92) + 'c-pass'
        created = _register(api_ctx, passphrase=raw).json()
        token, wid = created["url_token"], created["id"]
        c = api_ctx["client"]

        # ⑴ 서버는 따옴표·역슬래시가 든 값을 그대로 받는다 (4~200자만 본다)
        assert created["has_passphrase"] is True

        # ⑵ ★이어 붙인 본문★ = 종전 화면이 복사시킨 문자열 → JSON 이 깨져 422
        naive = '{"passphrase":"' + raw + '"}'
        r = c.post(
            f"/api/webhook/fire/{token}",
            content=naive.encode(),
            headers={"Content-Type": "application/json"},
        )
        assert r.status_code == 422, r.text

        # ⑶ 거절된 회에는 발화 횟수가 늘지 않는다 — 화면이 침묵하는 까닭
        item = {w["id"]: w for w in c.get("/api/webhooks").json()}[wid]
        assert item["fire_count"] == 0
        assert item["last_fired_at"] is None
        assert item["is_active"] is True

        # ⑷ ★JSON.stringify 가 만드는 본문★ 과 같은 문자열이면 발화한다
        escaped = json.dumps({"passphrase": raw})
        r = c.post(
            f"/api/webhook/fire/{token}",
            content=escaped.encode(),
            headers={"Content-Type": "application/json"},
        )
        assert r.status_code == 200, r.text
        assert r.json()["fired"] is True
