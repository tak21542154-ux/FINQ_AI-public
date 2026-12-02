"""시작이 실패했는데 '가동중' 이라고 말하지 않는다 (2026-09-06).

★고친 것★ `_init_broker` 는 어댑터 연결 실패를 **스스로 삼키고** `status="error"` 만
남긴 뒤 돌아온다(예외가 아니다). 그런데 `start_instance` 는 그 뒤에 무조건
`rt.status="running"` · `inst_db.status="running"` 을 쓰고 `{"status":"started"}` 를
돌려줬다. 실계좌 인스턴스는 어댑터가 없으면 `_run_loop` 이 엔진을 아예 시작하지
않으므로 **매매가 한 건도 없는데 화면은 '가동중'** 이었다(§178 가짜 성공).
"""
from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from app.services.instance_manager import (
    InstanceManager,
    START_FAIL_AT_KEY,
    START_FAIL_AUTO_KEY,
    START_FAIL_REASON_KEY,
    _mark_start_failure,
    _mark_system_stop,
    clear_start_failure,
    instance_stop_notice,
    start_failure_notice,
    system_stop_notice,
)


class _FakeDB:
    def __init__(self) -> None:
        self.commits = 0

    def commit(self) -> None:
        self.commits += 1


class _Inst:
    def __init__(self, status="stopped", config=None):
        self.status = status
        self.config = config


@pytest.fixture
def mgr():
    m = InstanceManager()
    m._runtime.clear()
    return m


def _inst_db(iid=1, status="stopped"):
    inst = MagicMock()
    inst.id = iid
    inst.user_id = 1
    inst.status = status
    inst.api_key_enc = None
    inst.api_secret_enc = None
    inst.config = {}
    return inst


def _rt(*, broker, is_mock, last_error="", raises=None,
        broker_type="kiwoom", asset_class="stock"):
    rt = MagicMock()
    rt._task = None
    rt.broker = broker
    rt.is_mock = is_mock
    rt.last_error = last_error
    # ★MagicMock 을 그대로 두면 «어댑터 유무» 판정이 그것을 알 수 없는 증권사로
    #   읽는다★ 실제 런타임의 `broker_type` 은 언제나 문자열이므로 기본값을 준다.
    rt.broker_type = broker_type
    rt.asset_class = asset_class
    rt._init_broker = AsyncMock(side_effect=raises)
    return rt


# ── 표시/문구 규칙 ──────────────────────────────────────────────────────────

class TestNoticeRules:
    def test_no_mark_means_silence(self):
        assert start_failure_notice(_Inst(config={})) == ""
        assert start_failure_notice(_Inst(config=None)) == ""

    def test_running_instance_says_nothing(self):
        inst = _Inst(status="running")
        _mark_start_failure(inst, "키 오류")
        assert start_failure_notice(inst) == ""

    def test_reason_is_copied_not_invented(self):
        inst = _Inst()
        _mark_start_failure(inst, "증권사/거래소 연결 실패: 401 Unauthorized")
        text = start_failure_notice(inst)
        assert "401 Unauthorized" in text
        assert "주문도 나가지 않았습니다" in text

    def test_missing_reason_does_not_fabricate_one(self):
        inst = _Inst()
        _mark_start_failure(inst, "")
        text = start_failure_notice(inst)
        assert text
        assert "사유:" not in text

    def test_auto_start_says_the_server_tried(self):
        inst = _Inst()
        _mark_start_failure(inst, "키 없음", auto=True)
        assert "서버가 자동 시작을 시도했지만" in start_failure_notice(inst)
        manual = _Inst()
        _mark_start_failure(manual, "키 없음", auto=False)
        assert "서버가 자동 시작을 시도했지만" not in start_failure_notice(manual)

    def test_broken_timestamp_drops_the_time_not_the_notice(self):
        inst = _Inst(config={START_FAIL_AT_KEY: "not-a-time",
                             START_FAIL_REASON_KEY: "x"})
        assert start_failure_notice(inst)

    def test_clear_removes_every_key(self):
        inst = _Inst()
        _mark_start_failure(inst, "x", auto=True)
        assert clear_start_failure(inst) is True
        for k in (START_FAIL_AT_KEY, START_FAIL_REASON_KEY, START_FAIL_AUTO_KEY):
            assert k not in inst.config
        assert clear_start_failure(inst) is False

    def test_mark_reassigns_the_json_column(self):
        """★JSON 컬럼은 통째로 재대입해야 저장된다★ 제자리 수정은 저장되지 않는다."""
        original = {}
        inst = _Inst(config=original)
        _mark_start_failure(inst, "x")
        assert inst.config is not original

    def test_combined_notice_prefers_the_start_failure(self):
        inst = _Inst()
        _mark_system_stop(inst, "running")
        _mark_start_failure(inst, "키 오류")
        assert instance_stop_notice(inst) == start_failure_notice(inst)

    def test_combined_notice_falls_back_to_system_stop(self):
        inst = _Inst()
        _mark_system_stop(inst, "running")
        assert instance_stop_notice(inst) == system_stop_notice(inst) != ""


# ── start_instance 갈래 ─────────────────────────────────────────────────────

class TestStartDoesNotLie:
    @pytest.mark.asyncio
    async def test_live_instance_without_adapter_is_not_started(self, mgr):
        """★이 회차의 핵심★ 어댑터가 안 붙으면 '시작됐다' 고 말하지 않는다."""
        inst = _inst_db(301)
        db = _FakeDB()
        rt = _rt(broker=None, is_mock=False, last_error="증권사/거래소 연결 실패: 401")
        with patch.object(mgr, "_get_owned", return_value=inst), \
             patch("app.services.instance_manager.RuntimeInstance", return_value=rt), \
             patch("asyncio.create_task") as ct:
            res = await mgr.start_instance(db, 301, 1)
        ct.assert_not_called()                       # 엔진 task 를 만들지 않았다
        assert res["status"] == "error"
        assert "401" in res["reason"]
        assert inst.status == "stopped"              # DB 가 'running' 으로 커밋되지 않는다
        assert 301 not in mgr._runtime               # 유령 런타임을 남기지 않는다
        assert inst.config[START_FAIL_REASON_KEY]
        assert inst.config[START_FAIL_AUTO_KEY] is False
        assert start_failure_notice(inst)            # 고객 화면에 사유가 닿는다

    @pytest.mark.asyncio
    async def test_auto_start_marks_that_the_customer_did_not_press(self, mgr):
        inst = _inst_db(302)
        rt = _rt(broker=None, is_mock=False, last_error="키 없음")
        with patch.object(mgr, "_get_owned", return_value=inst), \
             patch("app.services.instance_manager.RuntimeInstance", return_value=rt), \
             patch("asyncio.create_task"):
            await mgr.start_instance(_FakeDB(), 302, 1, auto=True)
        assert inst.config[START_FAIL_AUTO_KEY] is True

    @pytest.mark.asyncio
    async def test_raised_init_error_becomes_the_reason(self, mgr):
        """`_init_broker` 가 예외를 던지는 갈래도 사유가 화면까지 간다."""
        inst = _inst_db(303)
        rt = _rt(broker=None, is_mock=False, raises=RuntimeError("boom"))
        with patch.object(mgr, "_get_owned", return_value=inst), \
             patch("app.services.instance_manager.RuntimeInstance", return_value=rt), \
             patch("asyncio.create_task"):
            res = await mgr.start_instance(_FakeDB(), 303, 1)
        assert res["status"] == "error"
        assert "boom" in res["reason"]

    @pytest.mark.asyncio
    async def test_reason_never_empty_even_without_last_error(self, mgr):
        inst = _inst_db(304)
        rt = _rt(broker=None, is_mock=False, last_error="")
        with patch.object(mgr, "_get_owned", return_value=inst), \
             patch("app.services.instance_manager.RuntimeInstance", return_value=rt), \
             patch("asyncio.create_task"):
            res = await mgr.start_instance(_FakeDB(), 304, 1)
        assert res["reason"]

    # ── 어댑터가 «아예 없는» 계좌 (2026-09-10 · BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ¹²) ────────
    #
    # ★고객이 겪던 일★ IBKR·Schwab·TD·유안타·KB·NXT 는 어댑터가 백엔드에 0건이라
    # 어떤 키를 넣어도 영영 안 뜬다. 그런데 [시작] 실패 사유는 「연결 실패」·
    # 「키 확인 필요」였다 — 다시 해 보면 될 것처럼 읽혀서 키를 반복해 넣게 된다.

    @pytest.mark.asyncio
    @pytest.mark.parametrize("bt,ac", [("ibkr", "us_stock"), ("schwab", "us_stock"),
                                       ("tdameritrade", "us_stock"),
                                       ("yuanta", "stock"), ("kb", "stock"),
                                       ("nxt", "stock")])
    async def test_no_adapter_broker_is_not_told_to_check_keys(self, mgr, bt, ac):
        inst = _inst_db(307)
        rt = _rt(broker=None, is_mock=False, broker_type=bt, asset_class=ac,
                 last_error=f"증권사/거래소 연결 실패: 어댑터 연결 실패 ({bt})")
        with patch.object(mgr, "_get_owned", return_value=inst),              patch("app.services.instance_manager.RuntimeInstance", return_value=rt),              patch("asyncio.create_task"):
            res = await mgr.start_instance(_FakeDB(), 307, 1)
        assert res["status"] == "error"
        assert "키 확인" not in res["reason"]          # 키를 다시 넣게 만들지 않는다
        assert "연동되지 않았습니다" in res["reason"]   # 기다려도 안 온다고 말한다
        assert res["reason"] in start_failure_notice(inst)   # 고객 화면까지 닿는다

    @pytest.mark.asyncio
    async def test_connected_broker_keeps_its_own_reason(self, mgr):
        """★어댑터가 있는 계좌는 종전 그대로★ 진짜 사유를 «미연동» 으로 덮지 않는다."""
        inst = _inst_db(308)
        rt = _rt(broker=None, is_mock=False, broker_type="kiwoom", asset_class="stock",
                 last_error="증권사/거래소 인증 검증 실패 (키 확인 필요)")
        with patch.object(mgr, "_get_owned", return_value=inst),              patch("app.services.instance_manager.RuntimeInstance", return_value=rt),              patch("asyncio.create_task"):
            res = await mgr.start_instance(_FakeDB(), 308, 1)
        assert res["reason"] == "증권사/거래소 인증 검증 실패 (키 확인 필요)"
        assert "연동되지 않았습니다" not in res["reason"]

    @pytest.mark.asyncio
    async def test_unknown_broker_value_does_not_claim_no_adapter(self, mgr):
        """★모르면 갈라 말하지 않는다(§178)★ 증권사 값이 비면 종전 문장 그대로."""
        inst = _inst_db(309)
        rt = _rt(broker=None, is_mock=False, broker_type="", asset_class="stock",
                 last_error="증권사/거래소 연결 실패: 401")
        with patch.object(mgr, "_get_owned", return_value=inst),              patch("app.services.instance_manager.RuntimeInstance", return_value=rt),              patch("asyncio.create_task"):
            res = await mgr.start_instance(_FakeDB(), 309, 1)
        assert res["reason"] == "증권사/거래소 연결 실패: 401"

    @pytest.mark.asyncio
    async def test_mock_instance_still_starts_without_adapter(self, mgr):
        """★모의는 종전 그대로★ 어댑터 없이 dry-run 으로 도는 것이 설계다."""
        inst = _inst_db(305)
        rt = _rt(broker=None, is_mock=True)
        with patch.object(mgr, "_get_owned", return_value=inst), \
             patch("app.services.instance_manager.RuntimeInstance", return_value=rt), \
             patch("asyncio.create_task"):
            res = await mgr.start_instance(_FakeDB(), 305, 1)
        assert res["status"] == "started"
        assert inst.status == "running"

    @pytest.mark.asyncio
    async def test_successful_start_clears_an_old_failure_mark(self, mgr):
        inst = _inst_db(306)
        _mark_start_failure(inst, "지난번 실패")
        rt = _rt(broker=MagicMock(), is_mock=False)
        with patch.object(mgr, "_get_owned", return_value=inst), \
             patch("app.services.instance_manager.RuntimeInstance", return_value=rt), \
             patch("asyncio.create_task"):
            res = await mgr.start_instance(_FakeDB(), 306, 1)
        assert res["status"] == "started"
        assert START_FAIL_AT_KEY not in inst.config
        assert start_failure_notice(inst) == ""

    @pytest.mark.asyncio
    async def test_stop_clears_the_failure_mark(self, mgr):
        inst = _inst_db(307, status="stopped")
        _mark_start_failure(inst, "지난번 실패")
        with patch.object(mgr, "_get_owned", return_value=inst), \
             patch("app.services.instance_sync_engine.forget_instance"), \
             patch("app.engine.scheduled_strategy_engine.pause_strategies_for_instance",
                   return_value=[]):
            await mgr.stop_instance(_FakeDB(), 307, 1)
        assert START_FAIL_AT_KEY not in inst.config


# ── auto_start_runner 가 세는 값 ────────────────────────────────────────────

class TestAutoStartCountsTruthfully:
    @pytest.mark.asyncio
    async def test_failed_start_is_not_counted_as_started(self):
        """예전에는 예외만 errors 로 세어, 한 대도 안 떴는데 started=N 이라 적었다."""
        from app.services import auto_start_runner as mod

        results = {
            1: {"status": "error", "reason": "키 없음"},
            2: {"status": "started"},
            3: {"status": "already_running"},
        }

        async def _start(db, iid, uid, *, auto=False):
            assert auto is True
            return results[iid]

        insts = [MagicMock(id=i, user_id=1, name=f"i{i}") for i in (1, 2, 3)]
        db = MagicMock()
        db.query.return_value.filter.return_value.all.return_value = insts
        with patch("app.db.database.SessionLocal", return_value=db), \
             patch("app.services.instance_manager.instance_manager.start_instance",
                   side_effect=_start):
            stats = await mod.run_auto_start_once(delay_sec=0)
        assert stats == {"started": 1, "skipped": 1, "errors": 1, "locked": 0}

    @pytest.mark.asyncio
    async def test_one_failure_does_not_block_the_rest(self):
        """★② 한 인스턴스의 오류가 다른 인스턴스를 멈추지 않는다★"""
        from app.services import auto_start_runner as mod

        seen: list[int] = []

        async def _start(db, iid, uid, *, auto=False):
            seen.append(iid)
            if iid == 1:
                raise RuntimeError("broker down")
            return {"status": "started"}

        insts = [MagicMock(id=i, user_id=1, name=f"i{i}") for i in (1, 2, 3)]
        db = MagicMock()
        db.query.return_value.filter.return_value.all.return_value = insts
        with patch("app.db.database.SessionLocal", return_value=db), \
             patch("app.services.instance_manager.instance_manager.start_instance",
                   side_effect=_start):
            stats = await mod.run_auto_start_once(delay_sec=0)
        assert seen == [1, 2, 3]
        assert stats == {"started": 2, "skipped": 0, "errors": 1, "locked": 0}
