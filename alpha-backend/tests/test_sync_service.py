"""PC ↔ 모바일 동기화 서비스 단위 테스트 — 30개 Mock 완전 격리"""
import pytest
from unittest.mock import MagicMock, patch
from datetime import datetime
from fastapi import HTTPException


# ════════════════════════════════════════════
# 헬퍼: 가짜 Strategy / Watchlist 객체
# ════════════════════════════════════════════

def make_strategy(id=1, name="전략A", strategy_type="MA", is_active=True, settings=None):
    s = MagicMock()
    s.id = id
    s.name = name
    s.strategy_type = strategy_type
    s.is_active = is_active
    s.settings = settings or {}
    s.updated_at = datetime(2026, 3, 28, 0, 0, 0)
    return s


def make_watchlist(id=1, stock_code="005930", stock_name="삼성전자", added_at=None):
    w = MagicMock()
    w.id = id
    w.stock_code = stock_code
    w.stock_name = stock_name
    w.added_at = added_at or datetime(2026, 3, 28, 9, 0, 0)
    return w


def make_user(id=42):
    u = MagicMock()
    u.id = id
    return u


# ════════════════════════════════════════════
# 1. sync_strategies
# ════════════════════════════════════════════

class TestSyncStrategies:
    def _call(self, strategies, user_id=42):
        from app.services.sync_service import sync_strategies
        db = MagicMock()
        query_mock = MagicMock()
        query_mock.filter.return_value.all.return_value = strategies
        db.query.return_value = query_mock
        user = make_user(user_id)
        return sync_strategies(current_user=user, db=db)

    def test_empty_strategies(self):
        result = self._call([])
        assert result.strategies == []

    def test_returns_correct_user_id(self):
        result = self._call([], user_id=99)
        assert result.user_id == 99

    def test_single_strategy(self):
        s = make_strategy(id=1, name="MA5")
        result = self._call([s])
        assert len(result.strategies) == 1
        assert result.strategies[0].name == "MA5"

    def test_multiple_strategies(self):
        strategies = [make_strategy(id=i, name=f"전략{i}") for i in range(1, 6)]
        result = self._call(strategies)
        assert len(result.strategies) == 5

    def test_strategy_fields_mapped(self):
        s = make_strategy(id=7, name="RSI_전략", strategy_type="RSI", is_active=False, settings={"period": 14})
        result = self._call([s])
        item = result.strategies[0]
        assert item.id == 7
        assert item.strategy_type == "RSI"
        assert item.is_active is False
        assert item.settings == {"period": 14}

    def test_synced_at_is_datetime(self):
        result = self._call([])
        assert isinstance(result.synced_at, datetime)


# ════════════════════════════════════════════
# 2. sync_watchlist
# ════════════════════════════════════════════

class TestSyncWatchlist:
    def _call(self, watchlist_items, user_id=42):
        from app.services.sync_service import sync_watchlist
        db = MagicMock()
        query_mock = MagicMock()
        query_mock.filter.return_value.order_by.return_value.all.return_value = watchlist_items
        db.query.return_value = query_mock
        user = make_user(user_id)
        return sync_watchlist(current_user=user, db=db)

    def test_empty_watchlist(self):
        result = self._call([])
        assert result.watchlist == []

    def test_correct_user_id(self):
        result = self._call([], user_id=77)
        assert result.user_id == 77

    def test_single_item(self):
        w = make_watchlist(stock_code="005930", stock_name="삼성전자")
        result = self._call([w])
        assert len(result.watchlist) == 1
        assert result.watchlist[0].stock_code == "005930"

    def test_multiple_items(self):
        items = [make_watchlist(id=i, stock_code=f"00593{i}") for i in range(5)]
        result = self._call(items)
        assert len(result.watchlist) == 5

    def test_watchlist_fields_mapped(self):
        ts = datetime(2026, 3, 1, 12, 0, 0)
        w = make_watchlist(id=3, stock_code="035420", stock_name="NAVER", added_at=ts)
        result = self._call([w])
        item = result.watchlist[0]
        assert item.id == 3
        assert item.stock_name == "NAVER"
        assert item.added_at == ts

    def test_synced_at_is_datetime(self):
        result = self._call([])
        assert isinstance(result.synced_at, datetime)


# ════════════════════════════════════════════
# 3. sync_push — strategy 수정
# ════════════════════════════════════════════

class TestSyncPushStrategyUpdate:
    def _make_db_with_strategy(self, strategy_obj):
        db = MagicMock()
        query_mock = MagicMock()
        query_mock.filter.return_value.first.return_value = strategy_obj
        db.query.return_value = query_mock
        return db

    def test_update_existing_strategy(self):
        from app.services.sync_service import sync_push, SyncPushRequest
        s = make_strategy(id=1)
        db = self._make_db_with_strategy(s)
        user = make_user(1)
        req = SyncPushRequest(type="strategy", payload={"id": 1, "is_active": False})
        result = sync_push(body=req, current_user=user, db=db)
        assert result.applied is True
        assert result.type == "strategy"
        assert "완료" in result.message

    def test_update_missing_strategy_raises_404(self):
        from app.services.sync_service import sync_push, SyncPushRequest
        db = self._make_db_with_strategy(None)
        user = make_user(1)
        req = SyncPushRequest(type="strategy", payload={"id": 999})
        with pytest.raises(HTTPException) as exc:
            sync_push(body=req, current_user=user, db=db)
        assert exc.value.status_code == 404

    def test_create_new_strategy_without_id(self):
        from app.services.sync_service import sync_push, SyncPushRequest
        db = MagicMock()
        query_mock = MagicMock()
        db.query.return_value = query_mock
        user = make_user(1)
        req = SyncPushRequest(type="strategy", payload={"name": "신규전략", "strategy_type": "MA"})
        result = sync_push(body=req, current_user=user, db=db)
        assert result.applied is True
        assert db.add.called
        assert db.commit.called

    def test_update_synced_at_is_datetime(self):
        from app.services.sync_service import sync_push, SyncPushRequest
        s = make_strategy(id=5)
        db = self._make_db_with_strategy(s)
        user = make_user(1)
        req = SyncPushRequest(type="strategy", payload={"id": 5, "name": "업데이트됨"})
        result = sync_push(body=req, current_user=user, db=db)
        assert isinstance(result.synced_at, datetime)


# ════════════════════════════════════════════
# 4. sync_push — watchlist 추가/삭제
# ════════════════════════════════════════════

class TestSyncPushWatchlist:
    def _make_db(self, existing=None):
        db = MagicMock()
        query_mock = MagicMock()
        query_mock.filter.return_value.first.return_value = existing
        query_mock.filter.return_value.delete.return_value = 1
        db.query.return_value = query_mock
        return db

    def test_add_new_item(self):
        from app.services.sync_service import sync_push, SyncPushRequest
        db = self._make_db(existing=None)
        user = make_user(1)
        req = SyncPushRequest(type="watchlist", payload={"action": "add", "stock_code": "005930", "stock_name": "삼성전자"})
        result = sync_push(body=req, current_user=user, db=db)
        assert result.applied is True
        assert db.add.called

    def test_add_duplicate_skips(self):
        from app.services.sync_service import sync_push, SyncPushRequest
        db = self._make_db(existing=make_watchlist())
        user = make_user(1)
        req = SyncPushRequest(type="watchlist", payload={"action": "add", "stock_code": "005930"})
        result = sync_push(body=req, current_user=user, db=db)
        assert result.applied is True
        # 중복이면 add 안 호출
        assert not db.add.called

    def test_remove_item(self):
        from app.services.sync_service import sync_push, SyncPushRequest
        db = self._make_db()
        user = make_user(1)
        req = SyncPushRequest(type="watchlist", payload={"action": "remove", "stock_code": "005930"})
        result = sync_push(body=req, current_user=user, db=db)
        assert result.applied is True
        assert db.commit.called

    def test_missing_stock_code_raises_400(self):
        from app.services.sync_service import sync_push, SyncPushRequest
        db = self._make_db()
        user = make_user(1)
        req = SyncPushRequest(type="watchlist", payload={"action": "add"})
        with pytest.raises(HTTPException) as exc:
            sync_push(body=req, current_user=user, db=db)
        assert exc.value.status_code == 400

    def test_watchlist_synced_at_is_datetime(self):
        from app.services.sync_service import sync_push, SyncPushRequest
        db = self._make_db(existing=None)
        user = make_user(1)
        req = SyncPushRequest(type="watchlist", payload={"action": "add", "stock_code": "035420"})
        result = sync_push(body=req, current_user=user, db=db)
        assert isinstance(result.synced_at, datetime)


# ════════════════════════════════════════════
# 5. sync_push — 잘못된 type
# ════════════════════════════════════════════

class TestSyncPushInvalidType:
    def test_unsupported_type_raises_400(self):
        from app.services.sync_service import sync_push, SyncPushRequest
        db = MagicMock()
        user = make_user(1)
        req = SyncPushRequest(type="unknown_type", payload={})
        with pytest.raises(HTTPException) as exc:
            sync_push(body=req, current_user=user, db=db)
        assert exc.value.status_code == 400
        assert "unknown_type" in exc.value.detail

    def test_error_message_contains_allowed_types(self):
        from app.services.sync_service import sync_push, SyncPushRequest
        db = MagicMock()
        user = make_user(1)
        req = SyncPushRequest(type="orders", payload={})
        with pytest.raises(HTTPException) as exc:
            sync_push(body=req, current_user=user, db=db)
        assert "strategy" in exc.value.detail or "watchlist" in exc.value.detail


# ════════════════════════════════════════════
# 6. sync_strategies_push — 모바일 → 서버 일괄 동기화
# ════════════════════════════════════════════

class TestSyncStrategiesPush:
    def _make_db_with_existing(self, strategies):
        db = MagicMock()
        query_mock = MagicMock()
        query_mock.filter.return_value.all.return_value = strategies
        db.query.return_value = query_mock
        return db

    def test_updates_existing_strategy(self):
        from app.services.sync_service import sync_strategies_push, SyncStrategiesPushRequest, MobileStrategyItem
        existing = make_strategy(id=1, name="Old")
        db = self._make_db_with_existing([existing])
        user = make_user(1)
        req = SyncStrategiesPushRequest(strategies=[
            MobileStrategyItem(id="1", name="New", enabled=False, maxBuyAmount=100000, stopLossRate=5, targetProfitRate=10)
        ])
        result = sync_strategies_push(body=req, current_user=user, db=db)
        assert result.applied is True
        assert result.type == "strategy"
        assert existing.name == "New"
        assert existing.is_active is False
        assert existing.settings["max_buy_amount"] == 100000
        db.commit.assert_called()

    def test_creates_missing_strategy(self):
        from app.services.sync_service import sync_strategies_push, SyncStrategiesPushRequest, MobileStrategyItem
        db = self._make_db_with_existing([])
        user = make_user(1)
        req = SyncStrategiesPushRequest(strategies=[
            MobileStrategyItem(id="99", name="New", enabled=True, maxBuyAmount=50000, stopLossRate=3, targetProfitRate=6)
        ])
        result = sync_strategies_push(body=req, current_user=user, db=db)
        assert result.applied is True
        assert db.add.called
        db.commit.assert_called()

    def test_skips_invalid_id(self):
        from app.services.sync_service import sync_strategies_push, SyncStrategiesPushRequest, MobileStrategyItem
        db = self._make_db_with_existing([])
        user = make_user(1)
        req = SyncStrategiesPushRequest(strategies=[
            MobileStrategyItem(id="not-a-number", name="Bad", enabled=True, maxBuyAmount=0, stopLossRate=0, targetProfitRate=0)
        ])
        result = sync_strategies_push(body=req, current_user=user, db=db)
        assert result.applied is True
        assert "0건" in result.message
        assert not db.add.called


# ════════════════════════════════════════════
# 7. sync_watchlist_push — 모바일 → 서버 일괄 동기화
# ════════════════════════════════════════════

class TestSyncWatchlistPush:
    def _make_db(self):
        db = MagicMock()
        query_mock = MagicMock()
        query_mock.filter.return_value.delete.return_value = 0
        db.query.return_value = query_mock
        return db

    def test_replaces_watchlist(self):
        from app.services.sync_service import sync_watchlist_push, SyncWatchlistPushRequest, MobileWatchlistItem
        db = self._make_db()
        user = make_user(1)
        req = SyncWatchlistPushRequest(watchlist=[
            MobileWatchlistItem(code="005930", name="삼성전자"),
            MobileWatchlistItem(code="035420", name="NAVER"),
        ])
        result = sync_watchlist_push(body=req, current_user=user, db=db)
        assert result.applied is True
        assert result.type == "watchlist"
        assert db.add.call_count == 2
        db.commit.assert_called()

    def test_skips_empty_code(self):
        from app.services.sync_service import sync_watchlist_push, SyncWatchlistPushRequest, MobileWatchlistItem
        db = self._make_db()
        user = make_user(1)
        req = SyncWatchlistPushRequest(watchlist=[
            MobileWatchlistItem(code="005930", name="삼성전자"),
            MobileWatchlistItem(code="", name="Empty"),
        ])
        result = sync_watchlist_push(body=req, current_user=user, db=db)
        assert result.applied is True
        assert db.add.call_count == 1
