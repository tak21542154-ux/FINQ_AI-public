"""C1 전략 마켓플레이스 테스트 — 설정 템플릿 공유/목록/상세/복제/금지어/소유권/soft delete.

컴플라이언스: 마켓플레이스는 투자자문·추천이 아니라 회원 간 '설정 공유'다.
 - 복제는 주문/전략 실행을 생성하지 않는다(condition→내 조건식 복사, strategy→폼 프리필 payload).
 - title/description 금지 표현은 서버측 422 거부.
§178: 존재하지 않는 소스 404 / 남의 소스 403 정확히, clone_count 는 타인 복제만 카운트.
전부 결정적(in-memory SQLite, 네트워크 ✗, 시간 의존 ✗).
"""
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
from app.models.condition_models import UserCondition
from app.models.marketplace import StrategyTemplate
from app.api.routes.marketplace import (
    BANNED_WORDS,
    STRATEGY_SETTING_FIELDS,
    router as marketplace_router,
)

VALID_RULES = [{"indicator": "rsi", "op": "<", "value": 30, "params": {"period": 14}}]


@pytest.fixture()
def api_ctx():
    """격리 FastAPI 앱 + in-memory SQLite + 사용자 2명 + u1 소유 조건식/전략."""
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    TestSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    session = TestSession()
    u1 = User(username="mkt_user1", email="m1@test.local", hashed_password="x", is_active=True)
    u2 = User(username="mkt_user2", email="m2@test.local", hashed_password="x", is_active=True)
    session.add_all([u1, u2])
    session.commit()
    session.refresh(u1)
    session.refresh(u2)

    inst = TradingInstance(
        user_id=u1.id, name="테스트 인스턴스", broker_type="mock",
        asset_class="stock", account_no="000-0000", is_mock=True,
    )
    session.add(inst)
    session.commit()
    session.refresh(inst)

    cond = UserCondition(
        user_id=u1.id, name="u1 RSI 과매도", rules=VALID_RULES, universe="stock",
    )
    now = datetime.now(timezone.utc)
    strat = ScheduledStrategy(
        user_id=u1.id, instance_id=inst.id,
        asset_class="stock", symbol="005930", symbol_name="삼성전자",
        entry_condition_type="price_below", entry_value=70000.0,
        entry_size_type="krw", entry_size_value=1_000_000.0,
        take_profit_pct=3.0, stop_loss_pct=2.0,
        trailing_arm_pct=1.0, trailing_distance_pct=0.5,
        use_market_exit=True,
        dca_max_tiers=3, dca_drop_pct=2.5, dca_multiplier=1.5,
        half_sell_pct=4.0, recursive=True, recursive_max_cycles=5,
        hold_line_pct=8.0,
        # 분할매수/매도(TWAP) · 종가매도 — 설정 필드다(화이트리스트에 있어야 한다)
        split_buy_count=3, split_buy_interval_sec=20,
        split_sell_count=2, split_sell_interval_sec=45,
        sell_at_close=True, buy_at_close=False, close_time_kst="15:20",
        # ↓ 런타임 필드 — 템플릿 payload 에 절대 포함되면 안 되는 값들
        dca_current_tier=2, dca_last_fill_price=68000.0,
        cycle_count=1, status="entered",
        split_buy_done=1, split_sell_done=2,
        expires_at=now + timedelta(days=3),
        user_consent_at=now, user_consent_text="사전동의 스냅샷",
    )
    session.add_all([cond, strat])
    session.commit()
    session.refresh(cond)
    session.refresh(strat)

    app = FastAPI()
    app.include_router(marketplace_router)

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
        "cond": cond, "strat": strat, "Session": TestSession,
    }
    session.close()


def _share_condition(ctx, title="RSI 과매도 조건 공유", description="시스템 트레이딩 참고용 설정"):
    return ctx["client"].post("/api/marketplace/templates", json={
        "title": title, "description": description,
        "source": {"kind": "condition", "id": ctx["cond"].id},
    })


def _share_strategy(ctx, title="분할매수 전략 설정 공유"):
    return ctx["client"].post("/api/marketplace/templates", json={
        "title": title,
        "source": {"kind": "strategy", "id": ctx["strat"].id},
    })


# ═════════════════════════════════════════════════════════════════════════════
# 1) 공유 (POST /templates)
# ═════════════════════════════════════════════════════════════════════════════
class TestShare:
    def test_share_condition_snapshot(self, api_ctx):
        """조건식 공유 — payload 는 UserCondition 과 동일 shape 의 '스냅샷'."""
        r = _share_condition(api_ctx)
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["template_type"] == "condition"
        assert body["asset_class"] == "stock"          # universe 에서 유도
        assert body["payload"] == {"rules": VALID_RULES, "universe": "stock"}
        assert body["is_mine"] is True
        assert body["clone_count"] == 0
        assert "투자자문·추천이 아닙니다" in body["notice"]

        # 스냅샷 검증 — 원본 조건식을 이후에 수정해도 템플릿 payload 는 불변
        db = api_ctx["Session"]()
        orig = db.get(UserCondition, api_ctx["cond"].id)
        orig.rules = [{"indicator": "price", "op": ">", "value": 1, "params": {}}]
        db.commit()
        db.close()
        r2 = api_ctx["client"].get(f"/api/marketplace/templates/{body['id']}")
        assert r2.json()["payload"]["rules"] == VALID_RULES

    def test_share_strategy_settings_fields_only(self, api_ctx):
        """전략 공유 — 설정 필드 화이트리스트만. 런타임/식별/동의 필드 절대 불포함."""
        r = _share_strategy(api_ctx)
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["template_type"] == "strategy"
        payload = body["payload"]
        assert set(payload.keys()) == set(STRATEGY_SETTING_FIELDS)
        # 설정값이 원본 그대로
        assert payload["entry_condition_type"] == "price_below"
        assert payload["take_profit_pct"] == 3.0
        assert payload["dca_max_tiers"] == 3
        assert payload["recursive"] is True
        assert payload["symbol"] == "005930"
        # 런타임/식별 필드 불포함 (§178 — 남의 체결상태·계정정보 유출 금지)
        for forbidden in (
            "dca_current_tier", "dca_last_fill_price", "status", "cycle_count",
            "half_sold", "user_id", "instance_id", "id", "expires_at",
            "user_consent_at", "user_consent_text", "entry_fill_price",
            "realized_pnl", "consecutive_failures",
            # 분할 진행상태 — '지금까지 체결한 조각 수·다음 조각 시각' 은 남의 체결상태다
            "split_buy_done", "split_sell_done", "split_next_at",
            "auto_hold_level",
        ):
            assert forbidden not in payload, forbidden

    def test_share_strategy_carries_split_and_close_settings(self, api_ctx):
        """분할매수/매도·종가매도는 **설정**이라 게시본에 담긴다.

        ★왜 못박는가★ 이 일곱 칸이 화이트리스트에 없던 동안, 3회 분할로 사고 2회
        분할로 파는 전략을 공유하면 게시본은 단발(1회)이었고, 「마감에 전량 청산」이
        규칙의 전부인 데이트레이딩 전략은 청산 규칙 없이 공유됐다 — 복제한 회원은
        원본과 **다른 규칙으로 도는** 전략을 받았다. 데스크톱 상세는 이 칸들을
        읽어 행(`분할매수`·`분할매도`·`종가매도`)을 그리도록 이미 적혀 있었는데,
        값이 오지 않아 한 번도 그려지지 않았다.
        ★값까지 본다★ 플래그만 옮기면 KRX(15:20)와 NXT(20:00)가 섞인다.
        """
        r = _share_strategy(api_ctx)
        assert r.status_code == 200, r.text
        payload = r.json()["payload"]
        assert payload["split_buy_count"] == 3
        assert payload["split_buy_interval_sec"] == 20
        assert payload["split_sell_count"] == 2
        assert payload["split_sell_interval_sec"] == 45
        assert payload["sell_at_close"] is True
        assert payload["buy_at_close"] is False
        assert payload["close_time_kst"] == "15:20"

    def test_share_crypto_strategy_maps_asset_class_to_coin(self, api_ctx):
        """내부 asset_class 'crypto' → 마켓 표시 'coin' 정규화."""
        db = api_ctx["Session"]()
        now = datetime.now(timezone.utc)
        s2 = ScheduledStrategy(
            user_id=api_ctx["u1"].id, instance_id=1,
            asset_class="crypto", symbol="BTC/KRW",
            expires_at=now + timedelta(days=1), user_consent_at=now,
        )
        db.add(s2)
        db.commit()
        db.refresh(s2)
        db.close()
        r = api_ctx["client"].post("/api/marketplace/templates", json={
            "title": "코인 설정 공유", "source": {"kind": "strategy", "id": s2.id},
        })
        assert r.status_code == 200, r.text
        assert r.json()["asset_class"] == "coin"
        assert r.json()["payload"]["asset_class"] == "crypto"  # 폼 프리필용 원본값 유지

    def test_share_nonexistent_source_404(self, api_ctx):
        """§178 — 존재하지 않는 소스 id 는 404 (두 kind 모두)."""
        c = api_ctx["client"]
        for kind in ("condition", "strategy"):
            r = c.post("/api/marketplace/templates", json={
                "title": "없는 소스", "source": {"kind": kind, "id": 999999},
            })
            assert r.status_code == 404, (kind, r.text)

    def test_share_others_source_403(self, api_ctx):
        """§178 — 남의 소스 공유 시도는 403 (404 와 정확히 구분)."""
        api_ctx["current"]["user"] = api_ctx["u2"]  # u2 로 전환
        c = api_ctx["client"]
        r1 = c.post("/api/marketplace/templates", json={
            "title": "탈취 시도", "source": {"kind": "condition", "id": api_ctx["cond"].id},
        })
        assert r1.status_code == 403
        r2 = c.post("/api/marketplace/templates", json={
            "title": "탈취 시도", "source": {"kind": "strategy", "id": api_ctx["strat"].id},
        })
        assert r2.status_code == 403

    def test_direct_payload_injection_not_accepted(self, api_ctx):
        """payload 직접 주입은 스키마에서 받지 않는다 — 서버 스냅샷만 (신뢰성)."""
        r = _share_condition(api_ctx)
        tid = r.json()["id"]
        # body 에 payload 를 끼워 넣어도 무시되고 서버 스냅샷이 저장된다
        r2 = api_ctx["client"].post("/api/marketplace/templates", json={
            "title": "주입 시도", "source": {"kind": "condition", "id": api_ctx["cond"].id},
            "payload": {"rules": [{"indicator": "fake", "op": ">", "value": 999, "params": {}}]},
        })
        assert r2.status_code == 200
        assert r2.json()["payload"]["rules"] == VALID_RULES
        assert r2.json()["id"] != tid


# ═════════════════════════════════════════════════════════════════════════════
# 2) 금지어 거부 (서버측 컴플라이언스 검증)
# ═════════════════════════════════════════════════════════════════════════════
class TestBannedWords:
    @pytest.mark.parametrize("word", BANNED_WORDS)
    def test_banned_word_in_title_422(self, api_ctx, word):
        r = _share_condition(api_ctx, title=f"최강 {word} 설정")
        assert r.status_code == 422, word
        assert word in r.json()["detail"]

    def test_banned_word_in_description_422(self, api_ctx):
        r = _share_condition(api_ctx, description="이 설정은 수익보장 됩니다")
        assert r.status_code == 422
        assert "수익보장" in r.json()["detail"]

    def test_banned_word_space_bypass_rejected(self, api_ctx):
        """공백 삽입 우회('수익 보장')도 거부."""
        r = _share_condition(api_ctx, title="수익 보장 설정")
        assert r.status_code == 422

    def test_clean_title_accepted(self, api_ctx):
        r = _share_condition(api_ctx, title="RSI 과매도 반등 설정", description="시스템 트레이딩 설정 공유")
        assert r.status_code == 200, r.text


# ═════════════════════════════════════════════════════════════════════════════
# 3) 목록 (GET /templates) — 정렬/필터/검색/마스킹/페이징
# ═════════════════════════════════════════════════════════════════════════════
class TestList:
    def test_list_sorting_recent_and_popular(self, api_ctx):
        c = api_ctx["client"]
        t1 = _share_condition(api_ctx, title="첫번째 조건").json()["id"]
        t2 = _share_strategy(api_ctx, title="두번째 전략").json()["id"]
        t3 = _share_condition(api_ctx, title="세번째 조건").json()["id"]

        # u2 가 t1 을 2회, t2 를 1회 복제 → clone_count: t1=2, t2=1, t3=0
        api_ctx["current"]["user"] = api_ctx["u2"]
        assert c.post(f"/api/marketplace/templates/{t1}/clone").status_code == 200
        assert c.post(f"/api/marketplace/templates/{t1}/clone").status_code == 200
        assert c.post(f"/api/marketplace/templates/{t2}/clone").status_code == 200

        recent = c.get("/api/marketplace/templates", params={"sort": "recent"}).json()
        assert [i["id"] for i in recent["items"]] == [t3, t2, t1]
        assert recent["total"] == 3
        assert "투자자문·추천이 아닙니다" in recent["notice"]

        popular = c.get("/api/marketplace/templates", params={"sort": "popular"}).json()
        assert [i["id"] for i in popular["items"]] == [t1, t2, t3]
        assert [i["clone_count"] for i in popular["items"]] == [2, 1, 0]

    def test_list_owner_masked_and_is_mine(self, api_ctx):
        _share_condition(api_ctx)
        api_ctx["current"]["user"] = api_ctx["u2"]
        items = api_ctx["client"].get("/api/marketplace/templates").json()["items"]
        assert items[0]["owner_name"] == "mk***"      # 앞 2자 + *** 마스킹
        assert items[0]["is_mine"] is False
        api_ctx["current"]["user"] = api_ctx["u1"]
        items = api_ctx["client"].get("/api/marketplace/templates").json()["items"]
        assert items[0]["is_mine"] is True

    def test_list_filters_type_asset_class_and_search(self, api_ctx):
        c = api_ctx["client"]
        _share_condition(api_ctx, title="주식 RSI 조건")          # condition / stock
        _share_strategy(api_ctx, title="삼성전자 분할 설정")        # strategy / stock

        by_type = c.get("/api/marketplace/templates", params={"type": "condition"}).json()
        assert by_type["total"] == 1
        assert by_type["items"][0]["template_type"] == "condition"

        by_asset = c.get("/api/marketplace/templates", params={"asset_class": "stock"}).json()
        assert by_asset["total"] == 2
        assert c.get("/api/marketplace/templates", params={"asset_class": "coin"}).json()["total"] == 0

        by_q = c.get("/api/marketplace/templates", params={"q": "삼성전자"}).json()
        assert by_q["total"] == 1
        assert by_q["items"][0]["title"] == "삼성전자 분할 설정"

    def test_list_pagination_and_size_cap(self, api_ctx):
        c = api_ctx["client"]
        for i in range(3):
            _share_condition(api_ctx, title=f"조건 {i}")
        p = c.get("/api/marketplace/templates", params={"page": 2, "page_size": 2}).json()
        assert p["total"] == 3 and p["page"] == 2 and len(p["items"]) == 1
        # page_size 상한 50 초과는 422
        assert c.get("/api/marketplace/templates", params={"page_size": 51}).status_code == 422

    def test_list_summary_has_no_payload(self, api_ctx):
        """목록은 요약만 — payload 는 상세에서."""
        _share_condition(api_ctx)
        items = api_ctx["client"].get("/api/marketplace/templates").json()["items"]
        assert "payload" not in items[0]


# ═════════════════════════════════════════════════════════════════════════════
# 4) 상세 (GET /templates/{id})
# ═════════════════════════════════════════════════════════════════════════════
class TestDetail:
    def test_detail_includes_payload_preview(self, api_ctx):
        tid = _share_condition(api_ctx).json()["id"]
        api_ctx["current"]["user"] = api_ctx["u2"]  # 타인도 공개 템플릿 미리보기 가능
        r = api_ctx["client"].get(f"/api/marketplace/templates/{tid}")
        assert r.status_code == 200
        body = r.json()
        assert body["payload"] == {"rules": VALID_RULES, "universe": "stock"}
        assert body["owner_name"] == "mk***"
        assert "투자자문·추천이 아닙니다" in body["notice"]

    def test_detail_private_only_owner(self, api_ctx):
        tid = _share_condition(api_ctx).json()["id"]
        c = api_ctx["client"]
        assert c.delete(f"/api/marketplace/templates/{tid}").status_code == 200  # soft → 비공개
        assert c.get(f"/api/marketplace/templates/{tid}").status_code == 200     # 소유자는 계속 조회
        api_ctx["current"]["user"] = api_ctx["u2"]
        assert c.get(f"/api/marketplace/templates/{tid}").status_code == 404     # 타인은 404

    def test_detail_nonexistent_404(self, api_ctx):
        assert api_ctx["client"].get("/api/marketplace/templates/999999").status_code == 404


# ═════════════════════════════════════════════════════════════════════════════
# 5) 복제 (POST /templates/{id}/clone)
# ═════════════════════════════════════════════════════════════════════════════
class TestClone:
    def test_clone_condition_creates_my_condition_row(self, api_ctx):
        tid = _share_condition(api_ctx, title="RSI 조건 원본").json()["id"]
        api_ctx["current"]["user"] = api_ctx["u2"]
        r = api_ctx["client"].post(f"/api/marketplace/templates/{tid}/clone")
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["cloned"] is True and body["kind"] == "condition"

        db = api_ctx["Session"]()
        row = db.get(UserCondition, body["condition_id"])
        assert row is not None
        assert row.user_id == api_ctx["u2"].id            # 복제본은 복제자 소유
        assert row.name == "RSI 조건 원본 (복제)"
        assert row.rules == VALID_RULES
        assert row.universe == "stock"
        assert row.source_preset is None
        # clone_count 반영 (타인 복제)
        assert db.get(StrategyTemplate, tid).clone_count == 1
        db.close()

    def test_clone_strategy_returns_payload_no_execution(self, api_ctx):
        """★핵심 컴플라이언스 — strategy 복제는 폼 프리필 payload 반환만.
        주문/전략 실행(ScheduledStrategy) 행이 절대 생성되지 않는다."""
        tid = _share_strategy(api_ctx).json()["id"]
        db = api_ctx["Session"]()
        strategies_before = db.query(ScheduledStrategy).count()
        conditions_before = db.query(UserCondition).count()
        db.close()

        api_ctx["current"]["user"] = api_ctx["u2"]
        r = api_ctx["client"].post(f"/api/marketplace/templates/{tid}/clone")
        assert r.status_code == 200, r.text
        body = r.json()
        assert body == {
            "cloned": True, "kind": "strategy",
            "payload": body["payload"], "notice": body["notice"],
        }
        assert set(body["payload"].keys()) == set(STRATEGY_SETTING_FIELDS)
        assert "투자자문·추천이 아닙니다" in body["notice"]

        db = api_ctx["Session"]()
        assert db.query(ScheduledStrategy).count() == strategies_before  # 실행 생성 ✗
        assert db.query(UserCondition).count() == conditions_before     # 조건식도 생성 ✗
        assert db.get(StrategyTemplate, tid).clone_count == 1
        db.close()

    def test_self_clone_not_counted(self, api_ctx):
        """본인 것 복제는 clone_count 미집계 (§178 — 통계 부풀리기 금지)."""
        tid = _share_condition(api_ctx).json()["id"]
        r = api_ctx["client"].post(f"/api/marketplace/templates/{tid}/clone")
        assert r.status_code == 200
        assert r.json()["kind"] == "condition"            # 복제본 행은 정상 생성
        db = api_ctx["Session"]()
        assert db.get(StrategyTemplate, tid).clone_count == 0
        db.close()

    def test_clone_nonexistent_404(self, api_ctx):
        assert api_ctx["client"].post("/api/marketplace/templates/999999/clone").status_code == 404


# ═════════════════════════════════════════════════════════════════════════════
# 6) soft delete (DELETE /templates/{id})
# ═════════════════════════════════════════════════════════════════════════════
class TestSoftDelete:
    def test_soft_delete_hides_but_keeps_row(self, api_ctx):
        c = api_ctx["client"]
        tid = _share_condition(api_ctx).json()["id"]
        r = c.delete(f"/api/marketplace/templates/{tid}")
        assert r.status_code == 200
        assert r.json() == {"ok": True, "id": tid, "is_public": False}
        # 목록에서 제외
        assert c.get("/api/marketplace/templates").json()["total"] == 0
        # 행은 보존 (soft — 삭제 아님)
        db = api_ctx["Session"]()
        row = db.get(StrategyTemplate, tid)
        assert row is not None and row.is_public is False
        db.close()
        # 타인은 복제도 불가
        api_ctx["current"]["user"] = api_ctx["u2"]
        assert c.post(f"/api/marketplace/templates/{tid}/clone").status_code == 404

    def test_delete_ownership_403(self, api_ctx):
        tid = _share_condition(api_ctx).json()["id"]
        api_ctx["current"]["user"] = api_ctx["u2"]
        assert api_ctx["client"].delete(f"/api/marketplace/templates/{tid}").status_code == 403

    def test_delete_nonexistent_404(self, api_ctx):
        assert api_ctx["client"].delete("/api/marketplace/templates/999999").status_code == 404


# ═════════════════════════════════════════════════════════════════════════════
# 7) 통합 — main.py 라우터/모델 등록 체인
# ═════════════════════════════════════════════════════════════════════════════
def test_main_registers_marketplace_router_and_table():
    """main import 시 /api/marketplace 라우트와 strategy_templates 테이블이 등록돼야 한다."""
    import main as main_module

    paths = {getattr(r, "path", None) for r in main_module.app.routes}
    assert "/api/marketplace/templates" in paths
    assert "/api/marketplace/templates/{template_id}" in paths
    assert "/api/marketplace/templates/{template_id}/clone" in paths
    assert "strategy_templates" in Base.metadata.tables  # create_all 대상 등록 확인
