"""
알파시스템 메인/서브 전략 API 단위 테스트
=============================================
strategy_main_sub.py 12개 엔드포인트를 Mock DB로 완전 격리 검증.
외부 네트워크 / 실제 DB 불필요 — 100% 로컬 실행.

작성일: 2026-03-28
엔드포인트:
  ── 메인 전략 ──────────────────────────────
  TestCreateMainStrategy      (6개)
  TestListMainStrategies      (4개)
  TestGetMainStrategy         (4개)
  TestUpdateMainStrategy      (4개)
  TestStartMainStrategy       (5개)
  TestStopMainStrategy        (3개)
  TestMainStrategyStatus      (4개)
  ── 서브 전략 ──────────────────────────────
  TestCreateSubStrategy       (5개)
  TestListSubStrategies       (4개)
  TestUpdateSubStrategy       (4개)
  TestBacktestSubStrategy     (6개)
  TestStartSubStrategy        (3개)
총 52개 테스트
"""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from unittest.mock import MagicMock, patch, call

import pytest

from app.api.routes.strategy_main_sub import (
    create_main_strategy,
    list_main_strategies,
    get_main_strategy,
    update_main_strategy,
    start_main_strategy,
    stop_main_strategy,
    main_strategy_status,
    create_sub_strategy,
    list_sub_strategies,
    update_sub_strategy,
    backtest_sub_strategy,
    start_sub_strategy,
    stop_sub_strategy,
    RUN_FLAG_ENGINE_CONNECTED,
    RUN_FLAG_MISSING_REASON,
    MainStrategyCreate,
    MainStrategyUpdate,
    SubStrategyCreate,
    SubStrategyUpdate,
    BacktestRequest,
    StepStgItem,
)


# ─── 헬퍼 ─────────────────────────────────────────────────────────────────────

def _make_user(uid: int = 1) -> MagicMock:
    u = MagicMock()
    u.id = uid
    u.username = f"user{uid}"
    u.email = f"user{uid}@test.com"
    return u


def _make_strategy(
    sid: int = 1,
    user_id: int = 1,
    name: str = "삼성전자(005930)",
    strategy_type: str = "MAIN_STRATEGY",
    settings: Optional[Dict[str, Any]] = None,
    is_active: bool = False,
) -> MagicMock:
    s = MagicMock()
    s.id = sid
    s.user_id = user_id
    s.name = name
    s.strategy_type = strategy_type
    s.settings = settings or {
        "shcode": "005930",
        "hname": "삼성전자",
        "pd_amt": 500000,
        "dgap": 5.0,
        "multi": 1,
        "limit_step": 3,
        "bsec": 10,
        "bcnt": 10,
        "step": 0,
        "step_data": [],
        "step_stg": [],
        "ai_mode": False,
        "no_consecutive_buy": False,
        "status": "ready",
    }
    s.is_active = is_active
    s.created_at = datetime(2026, 3, 28, 12, 0, 0, tzinfo=timezone.utc)
    s.performance = {"win_rate": 0, "total_return": 0, "max_drawdown": 0, "trade_count": 0}
    return s


def _make_db(query_result=None, first_result=None, all_result=None) -> MagicMock:
    db = MagicMock()
    q = MagicMock()
    db.query.return_value = q
    q.filter.return_value = q
    q.order_by.return_value = q
    q.all.return_value = all_result or []
    q.first.return_value = first_result
    return db


# ═══════════════════════════════════════════════════════════════
# 메인 전략
# ═══════════════════════════════════════════════════════════════

class TestCreateMainStrategy:
    def test_기본_생성_성공(self):
        db = MagicMock()
        db.add = MagicMock()
        db.commit = MagicMock()

        created_stg = _make_strategy()
        db.refresh = lambda s: None

        def _refresh(obj):
            obj.id = 1
            obj.created_at = datetime(2026, 3, 28, tzinfo=timezone.utc)
            # settings는 이미 obj에 있음

        db.refresh.side_effect = _refresh

        data = MainStrategyCreate(
            shcode="005930",
            hname="삼성전자",
            pd_amt=500000,
            dgap=5.0,
        )
        user = _make_user()

        result = create_main_strategy(data=data, current_user=user, db=db)
        assert result["ok"] is True
        assert "id" in result
        assert "strategy" in result
        db.add.assert_called_once()
        db.commit.assert_called_once()

    def test_step_stg_기본값_10개_생성(self):
        db = MagicMock()

        def _refresh(obj):
            obj.id = 1
            obj.created_at = datetime(2026, 3, 28, tzinfo=timezone.utc)

        db.refresh.side_effect = _refresh

        data = MainStrategyCreate(shcode="005930", hname="삼성전자")
        # step_stg 없으면 기본 10개 생성
        result = create_main_strategy(data=data, current_user=_make_user(), db=db)
        # db.add에 전달된 Strategy 객체의 settings 확인
        added_obj = db.add.call_args[0][0]
        assert len(added_obj.settings["step_stg"]) == 10

    def test_커스텀_step_stg_전달(self):
        db = MagicMock()

        def _refresh(obj):
            obj.id = 2
            obj.created_at = datetime(2026, 3, 28, tzinfo=timezone.utc)

        db.refresh.side_effect = _refresh

        step_stg = [
            StepStgItem(step=1, target=7.0, target_gravity=60, holdv=-2.0, cut=-5.0, ssec=10, scnt=5),
            StepStgItem(step=2, target=5.0, target_gravity=50, holdv=-3.0, cut=-7.0, ssec=10, scnt=5),
        ]
        data = MainStrategyCreate(shcode="035720", hname="카카오", step_stg=step_stg)
        result = create_main_strategy(data=data, current_user=_make_user(), db=db)
        added_obj = db.add.call_args[0][0]
        assert len(added_obj.settings["step_stg"]) == 2
        assert added_obj.settings["step_stg"][0]["target"] == 7.0

    def test_ai_mode_저장(self):
        db = MagicMock()
        db.refresh.side_effect = lambda obj: setattr(obj, "id", 1) or setattr(obj, "created_at", datetime.now(timezone.utc))

        data = MainStrategyCreate(shcode="005930", hname="삼성전자", ai_mode=True)
        result = create_main_strategy(data=data, current_user=_make_user(), db=db)
        added_obj = db.add.call_args[0][0]
        assert added_obj.settings["ai_mode"] is True

    def test_db_롤백_예외처리(self):
        db = MagicMock()
        db.add.side_effect = Exception("DB 연결 실패")

        data = MainStrategyCreate(shcode="005930", hname="삼성전자")
        with pytest.raises(Exception) as exc_info:
            create_main_strategy(data=data, current_user=_make_user(), db=db)
        assert exc_info.value.status_code == 500
        db.rollback.assert_called_once()

    def test_전략명_자동생성(self):
        db = MagicMock()
        db.refresh.side_effect = lambda obj: setattr(obj, "id", 1) or setattr(obj, "created_at", datetime.now(timezone.utc))

        data = MainStrategyCreate(shcode="035720", hname="카카오")
        create_main_strategy(data=data, current_user=_make_user(), db=db)
        added_obj = db.add.call_args[0][0]
        assert "카카오" in added_obj.name
        assert "035720" in added_obj.name


class TestListMainStrategies:
    def test_전략_목록_반환(self):
        stg1 = _make_strategy(sid=1, name="삼성전자(005930)")
        stg2 = _make_strategy(sid=2, name="카카오(035720)", settings={
            "shcode": "035720", "hname": "카카오", "pd_amt": 300000,
            "dgap": 3.0, "multi": 1, "limit_step": 5, "bsec": 5,
            "bcnt": 5, "step": 0, "step_data": [], "step_stg": [],
            "status": "ready",
        })
        db = _make_db(all_result=[stg1, stg2])

        result = list_main_strategies(current_user=_make_user(), db=db)
        assert result["ok"] is True
        assert result["total"] == 2
        assert len(result["strategies"]) == 2

    def test_빈목록(self):
        db = _make_db(all_result=[])
        result = list_main_strategies(current_user=_make_user(), db=db)
        assert result["ok"] is True
        assert result["total"] == 0

    def test_필터_MAIN_STRATEGY_type(self):
        db = _make_db(all_result=[])
        list_main_strategies(current_user=_make_user(uid=5), db=db)
        # user_id와 strategy_type 필터로 query 실행되는지 확인
        db.query.return_value.filter.assert_called_once()

    def test_예외처리(self):
        db = MagicMock()
        db.query.side_effect = Exception("DB 오류")
        with pytest.raises(Exception) as exc_info:
            list_main_strategies(current_user=_make_user(), db=db)
        assert exc_info.value.status_code == 500


class TestGetMainStrategy:
    def test_상세조회_성공(self):
        stg = _make_strategy(settings={
            "shcode": "005930", "hname": "삼성전자", "pd_amt": 500000,
            "dgap": 5.0, "multi": 1, "limit_step": 3, "bsec": 10, "bcnt": 10,
            "step": 1, "step_data": [{"qty": 5, "amount": 375000}],
            "step_stg": [], "status": "running",
        })
        db = _make_db(first_result=stg)

        result = get_main_strategy(strategy_id=1, current_user=_make_user(), db=db)
        assert result["ok"] is True
        assert result["strategy"]["shcode"] == "005930"
        assert "holding" in result

    def test_보유현황_계산(self):
        stg = _make_strategy(settings={
            "shcode": "005930", "hname": "삼성전자", "pd_amt": 500000,
            "dgap": 5.0, "multi": 1, "limit_step": 3, "bsec": 10, "bcnt": 10,
            "step": 2,
            "step_data": [
                {"qty": 10, "amount": 750000},
                {"qty": 5, "amount": 375000},
            ],
            "step_stg": [], "status": "running",
        })
        db = _make_db(first_result=stg)

        result = get_main_strategy(strategy_id=1, current_user=_make_user(), db=db)
        h = result["holding"]
        assert h["qty"] == 15
        assert h["avgPrice"] == 75000  # (750000+375000)/15

    def test_없는_전략_404(self):
        db = _make_db(first_result=None)
        with pytest.raises(Exception) as exc_info:
            get_main_strategy(strategy_id=999, current_user=_make_user(), db=db)
        assert exc_info.value.status_code == 404

    def test_보유없을때_avgPrice_0(self):
        stg = _make_strategy()  # step_data=[]
        db = _make_db(first_result=stg)

        result = get_main_strategy(strategy_id=1, current_user=_make_user(), db=db)
        assert result["holding"]["qty"] == 0
        assert result["holding"]["avgPrice"] == 0


class TestUpdateMainStrategy:
    def test_hname_수정(self):
        stg = _make_strategy()
        db = _make_db(first_result=stg)

        data = MainStrategyUpdate(hname="삼성SDI")
        result = update_main_strategy(strategy_id=1, data=data, current_user=_make_user(), db=db)
        assert result["ok"] is True
        db.commit.assert_called_once()

    def test_pd_amt_수정(self):
        stg = _make_strategy()
        db = _make_db(first_result=stg)

        data = MainStrategyUpdate(pd_amt=1000000)
        result = update_main_strategy(strategy_id=1, data=data, current_user=_make_user(), db=db)
        assert result["ok"] is True
        # settings에 pd_amt=1000000 반영
        assert stg.settings["pd_amt"] == 1000000

    def test_없는_전략_404(self):
        db = _make_db(first_result=None)
        data = MainStrategyUpdate(hname="없음")
        with pytest.raises(Exception) as exc_info:
            update_main_strategy(strategy_id=999, data=data, current_user=_make_user(), db=db)
        assert exc_info.value.status_code == 404

    def test_step_stg_업데이트(self):
        stg = _make_strategy()
        db = _make_db(first_result=stg)

        step_stg = [StepStgItem(step=1, target=8.0)]
        data = MainStrategyUpdate(step_stg=step_stg)
        result = update_main_strategy(strategy_id=1, data=data, current_user=_make_user(), db=db)
        assert result["ok"] is True
        assert stg.settings["step_stg"][0]["target"] == 8.0


class TestStartMainStrategy:
    def test_전략_실행_성공(self):
        stg = _make_strategy()
        db = _make_db(first_result=stg)

        result = start_main_strategy(strategy_id=1, data=None, current_user=_make_user(), db=db)
        assert result["ok"] is True
        assert result["status"] == "running"
        assert stg.settings["status"] == "running"
        assert stg.is_active is True

    def test_started_at_기록(self):
        stg = _make_strategy()
        db = _make_db(first_result=stg)

        start_main_strategy(strategy_id=1, data=None, current_user=_make_user(), db=db)
        assert "started_at" in stg.settings

    def test_없는_전략_404(self):
        db = _make_db(first_result=None)
        with pytest.raises(Exception) as exc_info:
            start_main_strategy(strategy_id=999, data=None, current_user=_make_user(), db=db)
        assert exc_info.value.status_code == 404

    def test_data_전달시_settings_업데이트(self):
        stg = _make_strategy()
        db = _make_db(first_result=stg)

        data = MainStrategyCreate(shcode="005930", hname="삼성전자", pd_amt=1000000)
        start_main_strategy(strategy_id=1, data=data, current_user=_make_user(), db=db)
        assert stg.settings["pd_amt"] == 1000000

    def test_db_commit_호출(self):
        stg = _make_strategy()
        db = _make_db(first_result=stg)

        start_main_strategy(strategy_id=1, data=None, current_user=_make_user(), db=db)
        db.commit.assert_called_once()


class TestStopMainStrategy:
    def test_전략_정지_성공(self):
        stg = _make_strategy(is_active=True, settings={
            "shcode": "005930", "hname": "삼성전자", "pd_amt": 500000,
            "dgap": 5.0, "multi": 1, "limit_step": 3, "bsec": 10, "bcnt": 10,
            "step": 0, "step_data": [], "step_stg": [], "status": "running",
        })
        db = _make_db(first_result=stg)

        result = stop_main_strategy(strategy_id=1, current_user=_make_user(), db=db)
        assert result["ok"] is True
        assert result["status"] == "stopped"
        assert stg.settings["status"] == "stopped"
        assert stg.is_active is False

    def test_stopped_at_기록(self):
        stg = _make_strategy()
        db = _make_db(first_result=stg)

        stop_main_strategy(strategy_id=1, current_user=_make_user(), db=db)
        assert "stopped_at" in stg.settings

    def test_없는_전략_404(self):
        db = _make_db(first_result=None)
        with pytest.raises(Exception) as exc_info:
            stop_main_strategy(strategy_id=999, current_user=_make_user(), db=db)
        assert exc_info.value.status_code == 404


class TestMainStrategyStatus:
    def test_상태_조회_성공(self):
        stg = _make_strategy(settings={
            "shcode": "005930", "hname": "삼성전자", "pd_amt": 500000,
            "dgap": 5.0, "multi": 1, "limit_step": 3, "bsec": 10, "bcnt": 10,
            "step": 1,
            "step_data": [{"qty": 10, "amount": 750000}],
            "step_stg": [], "status": "running",
        })
        db = _make_db(first_result=stg)

        result = main_strategy_status(strategy_id=1, current_user=_make_user(), db=db)
        assert result["ok"] is True
        assert result["status"] == "running"
        assert result["current_step"] == 1

    def test_차수별_현황_계산(self):
        stg = _make_strategy(settings={
            "shcode": "005930", "hname": "삼성전자", "pd_amt": 500000,
            "dgap": 5.0, "multi": 1, "limit_step": 5, "bsec": 10, "bcnt": 10,
            "step": 2,
            "step_data": [
                {"qty": 10, "amount": 750000},
                {"qty": 5, "amount": 375000},
            ],
            "step_stg": [], "status": "running",
        })
        db = _make_db(first_result=stg)

        result = main_strategy_status(strategy_id=1, current_user=_make_user(), db=db)
        assert result["holding"]["qty"] == 15
        assert result["holding"]["totalAmount"] == 1125000
        assert result["holding"]["avgPrice"] == 75000

    def test_빈_step_data(self):
        stg = _make_strategy()  # step_data=[]
        db = _make_db(first_result=stg)

        result = main_strategy_status(strategy_id=1, current_user=_make_user(), db=db)
        assert result["holding"]["qty"] == 0
        assert result["holding"]["avgPrice"] == 0

    def test_없는_전략_404(self):
        db = _make_db(first_result=None)
        with pytest.raises(Exception) as exc_info:
            main_strategy_status(strategy_id=999, current_user=_make_user(), db=db)
        assert exc_info.value.status_code == 404


# ═══════════════════════════════════════════════════════════════
# 서브 전략
# ═══════════════════════════════════════════════════════════════

def _make_sub_strategy(sid: int = 10, sub_type: str = "momentum") -> MagicMock:
    return _make_strategy(
        sid=sid,
        name=f"서브_{sub_type}",
        strategy_type="SUB_STRATEGY",
        settings={
            "sub_type": sub_type,
            "shcode": "005930",
            "hname": "삼성전자",
            "config": {"period": 10},
            "invest_amount": 1000000,
            "status": "ready",
        },
    )


class TestCreateSubStrategy:
    def test_기본_생성_성공(self):
        db = MagicMock()
        db.refresh.side_effect = lambda obj: setattr(obj, "id", 10) or setattr(obj, "created_at", datetime.now(timezone.utc))

        data = SubStrategyCreate(name="모멘텀 전략", type="momentum", shcode="005930", hname="삼성전자")
        result = create_sub_strategy(data=data, current_user=_make_user(), db=db)
        assert result["ok"] is True
        assert "id" in result

    def test_strategy_type_SUB_STRATEGY(self):
        db = MagicMock()
        db.refresh.side_effect = lambda obj: setattr(obj, "id", 11) or setattr(obj, "created_at", datetime.now(timezone.utc))

        data = SubStrategyCreate(name="그리드", type="grid")
        create_sub_strategy(data=data, current_user=_make_user(), db=db)
        added_obj = db.add.call_args[0][0]
        assert added_obj.strategy_type == "SUB_STRATEGY"

    def test_sub_type_저장(self):
        db = MagicMock()
        db.refresh.side_effect = lambda obj: setattr(obj, "id", 12) or setattr(obj, "created_at", datetime.now(timezone.utc))

        data = SubStrategyCreate(name="DCA 전략", type="dca")
        create_sub_strategy(data=data, current_user=_make_user(), db=db)
        added_obj = db.add.call_args[0][0]
        assert added_obj.settings["sub_type"] == "dca"

    def test_커스텀_config_저장(self):
        db = MagicMock()
        db.refresh.side_effect = lambda obj: setattr(obj, "id", 13) or setattr(obj, "created_at", datetime.now(timezone.utc))

        data = SubStrategyCreate(
            name="트레일링", type="trailing",
            config={"trailing_rate": 3.0, "stop_loss": -7.0},
            invest_amount=2000000,
        )
        create_sub_strategy(data=data, current_user=_make_user(), db=db)
        added_obj = db.add.call_args[0][0]
        assert added_obj.settings["config"]["trailing_rate"] == 3.0
        assert added_obj.settings["invest_amount"] == 2000000

    def test_db_오류_롤백(self):
        db = MagicMock()
        db.add.side_effect = Exception("DB 실패")

        data = SubStrategyCreate(name="오류전략", type="momentum")
        with pytest.raises(Exception) as exc_info:
            create_sub_strategy(data=data, current_user=_make_user(), db=db)
        assert exc_info.value.status_code == 500
        db.rollback.assert_called_once()

    def test_이름_없이_코드만_보내면_서버가_상장목록에서_되찾아_채운다(self):
        """★종전 결함★ 클라이언트가 이름 조회를 거치지 않고(직접 호출 등) 코드만
        보내면 이름 없는 전략 카드가 섰다 — 서버가 상장목록에서 되찾아 채운다."""
        db = MagicMock()
        db.refresh.side_effect = lambda obj: setattr(obj, "id", 14) or setattr(obj, "created_at", datetime.now(timezone.utc))

        data = SubStrategyCreate(name="코드만", type="momentum", shcode="005930")
        with patch("app.services.kr_stock_search.resolve_name", return_value="삼성전자") as m:
            create_sub_strategy(data=data, current_user=_make_user(), db=db)
        m.assert_called_once_with("005930")
        added_obj = db.add.call_args[0][0]
        assert added_obj.settings["hname"] == "삼성전자"

    def test_고객이_적어_둔_이름은_덮지_않는다(self):
        """상장 이름과 달라도(예: 애칭) 고객이 직접 적은 이름을 서버가 바꿔치지 않는다."""
        db = MagicMock()
        db.refresh.side_effect = lambda obj: setattr(obj, "id", 15) or setattr(obj, "created_at", datetime.now(timezone.utc))

        data = SubStrategyCreate(name="애칭", type="momentum", shcode="005930", hname="내 삼전")
        with patch("app.services.kr_stock_search.resolve_name", return_value="삼성전자") as m:
            create_sub_strategy(data=data, current_user=_make_user(), db=db)
        m.assert_not_called()
        added_obj = db.add.call_args[0][0]
        assert added_obj.settings["hname"] == "내 삼전"

    def test_모르는_코드는_이름을_지어내지_않는다(self):
        """§178 — 상장목록에 없으면(해외·오타·상장폐지) 빈 문자열 그대로, 지어내지 않는다."""
        db = MagicMock()
        db.refresh.side_effect = lambda obj: setattr(obj, "id", 16) or setattr(obj, "created_at", datetime.now(timezone.utc))

        data = SubStrategyCreate(name="모르는코드", type="momentum", shcode="999999")
        with patch("app.services.kr_stock_search.resolve_name", return_value=None):
            create_sub_strategy(data=data, current_user=_make_user(), db=db)
        added_obj = db.add.call_args[0][0]
        assert added_obj.settings["hname"] == ""

    def test_상장목록_조회_실패가_전략_생성을_막지_않는다(self):
        """KRX 상장목록 조회가 예외를 던져도(네트워크 실패 등) 전략 저장은 끝까지 간다."""
        db = MagicMock()
        db.refresh.side_effect = lambda obj: setattr(obj, "id", 17) or setattr(obj, "created_at", datetime.now(timezone.utc))

        data = SubStrategyCreate(name="조회실패", type="momentum", shcode="005930")
        with patch("app.services.kr_stock_search.resolve_name", side_effect=RuntimeError("네트워크 실패")):
            result = create_sub_strategy(data=data, current_user=_make_user(), db=db)
        assert result["ok"] is True
        added_obj = db.add.call_args[0][0]
        assert added_obj.settings["hname"] == ""


class TestListSubStrategies:
    def test_목록_반환(self):
        stg1 = _make_sub_strategy(sid=10, sub_type="momentum")
        stg2 = _make_sub_strategy(sid=11, sub_type="grid")
        db = _make_db(all_result=[stg1, stg2])

        result = list_sub_strategies(type=None, current_user=_make_user(), db=db)
        assert result["ok"] is True
        assert result["total"] == 2

    def test_type_필터(self):
        stg_mom = _make_sub_strategy(sid=10, sub_type="momentum")
        stg_grid = _make_sub_strategy(sid=11, sub_type="grid")
        db = _make_db(all_result=[stg_mom, stg_grid])

        result = list_sub_strategies(type="momentum", current_user=_make_user(), db=db)
        # 파이썬 레벨 필터 — momentum만 반환
        assert result["total"] == 1
        assert result["strategies"][0]["type"] == "momentum"

    def test_빈목록(self):
        db = _make_db(all_result=[])
        result = list_sub_strategies(type=None, current_user=_make_user(), db=db)
        assert result["total"] == 0

    def test_예외처리(self):
        db = MagicMock()
        db.query.side_effect = Exception("쿼리 오류")
        with pytest.raises(Exception) as exc_info:
            list_sub_strategies(type=None, current_user=_make_user(), db=db)
        assert exc_info.value.status_code == 500


class TestUpdateSubStrategy:
    def test_name_수정(self):
        stg = _make_sub_strategy()
        db = _make_db(first_result=stg)

        data = SubStrategyUpdate(name="새 모멘텀 전략")
        result = update_sub_strategy(strategy_id=10, data=data, current_user=_make_user(), db=db)
        assert result["ok"] is True
        assert stg.name == "새 모멘텀 전략"

    def test_config_수정(self):
        stg = _make_sub_strategy()
        db = _make_db(first_result=stg)

        data = SubStrategyUpdate(config={"period": 20, "threshold": 0.05})
        result = update_sub_strategy(strategy_id=10, data=data, current_user=_make_user(), db=db)
        assert stg.settings["config"]["period"] == 20

    def test_invest_amount_수정(self):
        stg = _make_sub_strategy()
        db = _make_db(first_result=stg)

        data = SubStrategyUpdate(invest_amount=3000000)
        result = update_sub_strategy(strategy_id=10, data=data, current_user=_make_user(), db=db)
        assert stg.settings["invest_amount"] == 3000000

    def test_종목코드_수정이_실제로_저장된다(self):
        """★종전 결함★ 수정 본문에 `shcode` 칸이 0개여서 고객이 종목을 고쳐
        [저장] 해도 종목이 그대로였다(화면은 「저장 완료」 를 띄웠다)."""
        stg = _make_sub_strategy()
        db = _make_db(first_result=stg)

        data = SubStrategyUpdate(shcode="128940", hname="한미약품")
        result = update_sub_strategy(strategy_id=10, data=data, current_user=_make_user(), db=db)
        assert result["ok"] is True
        assert stg.settings["shcode"] == "128940"
        assert stg.settings["hname"] == "한미약품"
        # 응답도 바뀐 종목을 돌려준다(화면이 되읽는 값이다).
        assert result["strategy"]["shcode"] == "128940"
        assert result["strategy"]["hname"] == "한미약품"

    def test_이름없이_저장된_전략의_종목명을_되찾아_적을_수_있다(self):
        stg = _make_sub_strategy()
        stg.settings = {**stg.settings, "hname": ""}
        db = _make_db(first_result=stg)

        data = SubStrategyUpdate(shcode="005930", hname="삼성전자")
        update_sub_strategy(strategy_id=10, data=data, current_user=_make_user(), db=db)
        assert stg.settings["hname"] == "삼성전자"

    def test_코드를_바꾸며_이름칸을_비우면_서버가_새_코드로_되찾는다(self):
        """★이 조각이 여는 자리★ 종전에는 고객이 코드 칸을 다시 쳐서(클라이언트가
        이름을 되찾은 뒤) 저장해야 했다 — 이제 서버도 같은 일을 한다."""
        stg = _make_sub_strategy()
        db = _make_db(first_result=stg)

        data = SubStrategyUpdate(shcode="128940", hname="")
        with patch("app.services.kr_stock_search.resolve_name", return_value="한미약품") as m:
            update_sub_strategy(strategy_id=10, data=data, current_user=_make_user(), db=db)
        m.assert_called_once_with("128940")
        assert stg.settings["hname"] == "한미약품"

    def test_이름을_안_보내면_되찾지_않는다(self):
        """`hname` 칸 자체를 안 보낸 수정(이름 그대로 두려는 의도)은 되찾기를 안 돈다."""
        stg = _make_sub_strategy()
        db = _make_db(first_result=stg)

        data = SubStrategyUpdate(shcode="128940")
        with patch("app.services.kr_stock_search.resolve_name") as m:
            update_sub_strategy(strategy_id=10, data=data, current_user=_make_user(), db=db)
        m.assert_not_called()
        assert stg.settings["hname"] == "삼성전자"

    def test_안_보낸_칸은_그대로_둔다(self):
        stg = _make_sub_strategy()
        db = _make_db(first_result=stg)

        data = SubStrategyUpdate(name="이름만 바꾼다")
        update_sub_strategy(strategy_id=10, data=data, current_user=_make_user(), db=db)
        assert stg.settings["shcode"] == "005930"
        assert stg.settings["hname"] == "삼성전자"

    def test_종목코드_지우기는_사유와_함께_거절한다(self):
        """종목 없는 전략은 돌 수 없다 — 말없이 비우지 않고 400 으로 사유를 낸다."""
        stg = _make_sub_strategy()
        db = _make_db(first_result=stg)

        data = SubStrategyUpdate(shcode="   ")
        with pytest.raises(Exception) as exc_info:
            update_sub_strategy(strategy_id=10, data=data, current_user=_make_user(), db=db)
        assert exc_info.value.status_code == 400
        assert "종목코드" in exc_info.value.detail
        assert stg.settings["shcode"] == "005930"

    def test_애초에_코드가_없던_전략은_빈_코드도_받는다(self):
        stg = _make_sub_strategy()
        stg.settings = {**stg.settings, "shcode": ""}
        db = _make_db(first_result=stg)

        data = SubStrategyUpdate(shcode="", hname="")
        result = update_sub_strategy(strategy_id=10, data=data, current_user=_make_user(), db=db)
        assert result["ok"] is True
        assert stg.settings["shcode"] == ""

    def test_앞뒤_공백은_저장하지_않는다(self):
        stg = _make_sub_strategy()
        db = _make_db(first_result=stg)

        data = SubStrategyUpdate(shcode="  128940  ", hname="  한미약품  ")
        update_sub_strategy(strategy_id=10, data=data, current_user=_make_user(), db=db)
        assert stg.settings["shcode"] == "128940"
        assert stg.settings["hname"] == "한미약품"

    def test_없는_전략_404(self):
        db = _make_db(first_result=None)
        data = SubStrategyUpdate(name="없음")
        with pytest.raises(Exception) as exc_info:
            update_sub_strategy(strategy_id=999, data=data, current_user=_make_user(), db=db)
        assert exc_info.value.status_code == 404


class TestBacktestSubStrategy:
    def test_momentum_백테스트_성공(self):
        stg = _make_sub_strategy(sub_type="momentum")
        db = _make_db(first_result=stg)

        data = BacktestRequest(type="momentum", shcode="005930", invest_amount=1000000)
        result = backtest_sub_strategy(strategy_id=10, data=data, current_user=_make_user(), db=db)
        assert result["ok"] is True
        assert "win_rate" in result
        assert "total_return" in result
        assert "max_drawdown" in result
        assert "sharpe_ratio" in result
        assert "trade_count" in result

    def test_grid_백테스트_미연동_보고(self):
        """★§178★ 과거엔 항상 30건의 **난수 매매**를 만들어 성적을 냈다.

        `trade_count == 30` 은 백테스트가 실제로 30번 거래했다는 뜻이 아니라,
        `for _ in range(30): random.gauss(...)` 루프 길이였다.
        """
        stg = _make_sub_strategy(sub_type="grid")
        db = _make_db(first_result=stg)

        data = BacktestRequest(type="grid", shcode="005930")
        result = backtest_sub_strategy(strategy_id=10, data=data, current_user=_make_user(), db=db)
        assert result["ok"] is True
        assert result["available"] is False
        assert result["trade_count"] == 0

    def test_dca_백테스트_성공(self):
        stg = _make_sub_strategy(sub_type="dca")
        db = _make_db(first_result=stg)

        data = BacktestRequest(type="dca")
        result = backtest_sub_strategy(strategy_id=10, data=data, current_user=_make_user(), db=db)
        assert result["ok"] is True
        assert result["available"] is False   # 백테스트 엔진 미연동(§178)

    def test_trailing_백테스트_성공(self):
        stg = _make_sub_strategy(sub_type="trailing")
        db = _make_db(first_result=stg)

        data = BacktestRequest(type="trailing")
        result = backtest_sub_strategy(strategy_id=10, data=data, current_user=_make_user(), db=db)
        assert result["ok"] is True
        assert result["available"] is False   # 백테스트 엔진 미연동(§178)

    def test_성과수치는_null(self):
        """산출하지 않은 성과는 0 이 아니라 null — 0% 는 '성과 없음'으로 오해된다.

        과거엔 전략 유형별 승률을 하드코딩(momentum 55 / grid 60 / dca 65)해두고
        난수를 얹어 "승률 62.3%" 같은 값을 반환했다.
        """
        stg = _make_sub_strategy()
        db = _make_db(first_result=stg)

        data = BacktestRequest(type="momentum", shcode="005930")
        result = backtest_sub_strategy(strategy_id=10, data=data, current_user=_make_user(), db=db)
        assert result["win_rate"] is None
        assert result["total_return"] is None
        assert result["max_drawdown"] is None
        assert result["sharpe_ratio"] is None

    def test_미연동_사유_명시(self):
        stg = _make_sub_strategy()
        db = _make_db(first_result=stg)

        data = BacktestRequest(type="momentum")
        result = backtest_sub_strategy(strategy_id=10, data=data, current_user=_make_user(), db=db)
        assert "note" in result
        assert result["reason"]
        assert "momentum" in result["reason"]


class TestStartSubStrategy:
    def test_실행_성공(self):
        stg = _make_sub_strategy()
        db = _make_db(first_result=stg)

        result = start_sub_strategy(strategy_id=10, current_user=_make_user(), db=db)
        assert result["ok"] is True
        assert result["status"] == "running"
        assert stg.settings["status"] == "running"
        assert stg.is_active is True

    def test_started_at_기록(self):
        stg = _make_sub_strategy()
        db = _make_db(first_result=stg)

        start_sub_strategy(strategy_id=10, current_user=_make_user(), db=db)
        assert "started_at" in stg.settings

    def test_없는_전략_404(self):
        db = _make_db(first_result=None)
        with pytest.raises(Exception) as exc_info:
            start_sub_strategy(strategy_id=999, current_user=_make_user(), db=db)
        assert exc_info.value.status_code == 404


class TestStopSubStrategy:
    """★서브 전략 [정지] — 2026-10-17 에 새로 생겼다★

    종전에는 `/api/strategy/sub/{id}/stop` 이 ★0개★ 여서, 고객이 한 번 켠
    ⟪실행 표시⟫ 를 내릴 길이 없었다(메인에는 `stop_main_strategy` 가 있었다).
    """

    def test_정지_성공(self):
        stg = _make_sub_strategy()
        stg.settings = {**stg.settings, "status": "running"}
        stg.is_active = True
        db = _make_db(first_result=stg)

        result = stop_sub_strategy(strategy_id=10, current_user=_make_user(), db=db)
        assert result["ok"] is True
        assert result["status"] == "stopped"
        assert stg.settings["status"] == "stopped"
        assert stg.is_active is False

    def test_stopped_at_기록(self):
        stg = _make_sub_strategy()
        db = _make_db(first_result=stg)

        stop_sub_strategy(strategy_id=10, current_user=_make_user(), db=db)
        assert "stopped_at" in stg.settings

    def test_없는_전략_404(self):
        db = _make_db(first_result=None)
        with pytest.raises(Exception) as exc_info:
            stop_sub_strategy(strategy_id=999, current_user=_make_user(), db=db)
        assert exc_info.value.status_code == 404

    def test_남의_전략은_못_내린다(self):
        """소유자 필터가 `stop_main_strategy` 와 같은 세 조건인지 — 404 로 끝난다."""
        db = _make_db(first_result=None)
        with pytest.raises(Exception) as exc_info:
            stop_sub_strategy(strategy_id=10, current_user=_make_user(uid=99), db=db)
        assert exc_info.value.status_code == 404


class TestRunFlagHonesty:
    """★[실행]·[정지] 응답이 ⟪실행 시작⟫ 이라 말하지 않는다(§178)★

    이 두 전략 종류를 받아 주문을 내는 엔진이 백엔드 전수에 0곳이다 — 그러므로
    「실행 시작」 은 거짓이었다. ★엔진이 붙는 날 이 묶음이 먼저 깨지고, 그때
    이 문장을 거두게 된다★(거짓이 되므로).
    """

    def test_엔진이_붙어있지_않다고_말한다(self):
        assert RUN_FLAG_ENGINE_CONNECTED is False

    def test_네_라우트가_모두_사유를_싣는다(self):
        for fn in (start_main_strategy, stop_main_strategy):
            stg = _make_strategy(sid=1, strategy_type="MAIN_STRATEGY", settings={
                "step": 0, "step_data": [], "step_stg": [], "status": "running",
            })
            db = _make_db(first_result=stg)
            result = fn(strategy_id=1, current_user=_make_user(), db=db)
            assert result["engine_connected"] is False
            assert result["reason"] == RUN_FLAG_MISSING_REASON

        for fn in (start_sub_strategy, stop_sub_strategy):
            stg = _make_sub_strategy()
            db = _make_db(first_result=stg)
            result = fn(strategy_id=10, current_user=_make_user(), db=db)
            assert result["engine_connected"] is False
            assert result["reason"] == RUN_FLAG_MISSING_REASON

    def test_실행_시작_이라고_적지_않는다(self):
        stg = _make_sub_strategy()
        db = _make_db(first_result=stg)
        result = start_sub_strategy(strategy_id=10, current_user=_make_user(), db=db)
        assert "실행 시작" not in result["message"]
        assert "실행 표시" in result["message"]

    def test_status_키는_그대로다(self):
        """★구버전 클라이언트를 깨지 않는다★ 데스크톱 타입이 `{ok,status,message}` 다."""
        stg = _make_sub_strategy()
        db = _make_db(first_result=stg)
        started = start_sub_strategy(strategy_id=10, current_user=_make_user(), db=db)
        assert started["ok"] is True and started["status"] == "running"
        assert isinstance(started["message"], str)

    def test_주문이_나가지_않는다는_말이_사유에_있다(self):
        assert "주문은 한 건도 나가지 않습니다" in RUN_FLAG_MISSING_REASON
