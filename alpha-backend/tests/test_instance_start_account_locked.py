"""잠긴 계정의 인스턴스를 서버가 대신 되살리지 않는지 (2026-09-10).

근거(실측, 소스로 셌다 — 추측 0건):
  · 라이선스가 만료되면 `license_service.lock_expired_accounts` 가
    `User.is_active = False` 로 계정을 잠그고, `stop_user_trading` 이 그 계정의
    `TradingInstance` 를 'stopped' 로 내린다.
  · 그런데 `stop_user_trading` 은 **`auto_start` 를 건드리지 않는다**
    (`license_service.py` 안에 `auto_start` 0곳).
  · `auto_start_runner.run_auto_start_once` 가 고르는 조건은
    `auto_start == True and status != 'running'` 뿐이다 — 주인이 잠겼는지 보지 않았다.
  → 백엔드가 재시작될 때마다 **만료 계정의 인스턴스가 되살아나 실계좌 주문이 다시
    나갔다.** 고객은 그것을 끌 수 없다 — `deps.get_current_user` 가
    `User.is_active == True` 로 거르므로 잠긴 계정은 **로그인조차 안 된다.**

여기서 고정하는 것:
  ⑴ 잠긴 것을 «확인했을» 때만 막는다.
  ⑵ 막을 때 DB 를 건드리지 않는다 — 「계정 잠금」 안내가 지워지면 고객이 갱신하고
     돌아왔을 때 왜 멈췄는지 알 길이 없다(§178).
  ⑶ 판정하지 못한 회를 「잠겼다」고 말하지 않는다(돈 낸 고객을 못 켜게 하지 않는다).
  ⑷ 자동 시작 통계에서 이것은 **실패가 아니다** — 실패 알림도 보내지 않는다.
"""

import pytest
from unittest.mock import MagicMock, AsyncMock, patch

from app.services.instance_manager import (
    INSTANCE_START_ACCOUNT_LOCKED,
    is_account_locked,
)


class _DB:
    """`db.query(User).filter(...).first()` 만 흉내낸다."""

    def __init__(self, row=None, raises=False):
        self._row = row
        self._raises = raises
        self.commits = 0

    def query(self, *_a, **_kw):
        if self._raises:
            raise RuntimeError("db down")
        return self

    def filter(self, *_a, **_kw):
        return self

    def first(self):
        return self._row

    def commit(self):
        self.commits += 1


def _user(is_active):
    u = MagicMock()
    u.id = 1
    u.is_active = is_active
    return u


# ── ⑴⑶ 판정 자체 ────────────────────────────────────────────────────────────

class TestIsAccountLocked:
    def test_active_account_is_not_locked(self):
        assert is_account_locked(_DB(_user(True)), 1) is False

    def test_inactive_account_is_locked(self):
        assert is_account_locked(_DB(_user(False)), 1) is True

    def test_missing_user_row_is_locked(self):
        """주인이 없는 계좌를 서버가 대신 켜지 않는다."""
        assert is_account_locked(_DB(None), 1) is True

    def test_db_failure_does_not_claim_locked(self):
        """★모르면 막지 않는다(§178)★ DB 가 흔들렸다고 돈 낸 고객을 잠그지 않는다."""
        assert is_account_locked(_DB(raises=True), 1) is False

    def test_missing_flag_is_not_locked(self):
        """`is_active` 를 모르는 행이면 잠겼다고 «단정» 하지 않는다."""
        row = object()
        assert is_account_locked(_DB(row), 1) is False


# ── ⑵ start_instance 가 실제로 거절하는가 ─────────────────────────────────────

def _inst(iid=301, user_id=1, status="stopped", config=None):
    inst = MagicMock()
    inst.id = iid
    inst.user_id = user_id
    inst.status = status
    inst.config = {"system_stop_reason": "account_locked"} if config is None else config
    return inst


@pytest.fixture
def mgr():
    from app.services.instance_manager import instance_manager
    saved = dict(instance_manager._runtime)
    instance_manager._runtime.clear()
    getattr(instance_manager, "_op_locks", {}).clear()
    yield instance_manager
    instance_manager._runtime.clear()
    instance_manager._runtime.update(saved)
    getattr(instance_manager, "_op_locks", {}).clear()


class TestStartInstanceRefusesLockedAccount:
    @pytest.mark.asyncio
    async def test_locked_account_start_is_refused(self, mgr):
        inst = _inst()
        with patch.object(mgr, "_get_owned", return_value=inst), \
             patch("app.services.instance_manager.is_account_locked", return_value=True), \
             patch("app.services.instance_manager.RuntimeInstance") as RT:
            res = await mgr.start_instance(_DB(), 301, 1)

        assert res["status"] == "account_locked"
        assert res["reason"] == INSTANCE_START_ACCOUNT_LOCKED
        # ★엔진을 만들지도 않는다★ 주문이 나갈 수 있는 것을 띄우지 않는다.
        RT.assert_not_called()
        assert 301 not in mgr._runtime

    @pytest.mark.asyncio
    async def test_refusal_does_not_erase_why_it_stopped(self, mgr):
        """★§178★ 「계정 잠금」 안내를 지우면 고객은 갱신 뒤에도 이유를 모른다."""
        inst = _inst()
        db = _DB()
        before = dict(inst.config)
        with patch.object(mgr, "_get_owned", return_value=inst), \
             patch("app.services.instance_manager.is_account_locked", return_value=True):
            await mgr.start_instance(db, 301, 1)

        assert inst.config == before
        assert inst.status == "stopped"     # 상태도 덮어쓰지 않는다
        assert db.commits == 0              # 거절은 DB 에 아무것도 쓰지 않는다

    @pytest.mark.asyncio
    async def test_unlocked_account_still_starts(self, mgr):
        """막는 방향만 더한다 — 정상 고객의 시작 경로는 그대로다."""
        inst = _inst(iid=302)
        rt = MagicMock()
        rt._init_broker = AsyncMock()
        rt.broker = object()
        rt.is_mock = False

        def _make_task(coro, name=None):
            coro.close()
            t = MagicMock()
            t.done.return_value = False
            return t

        with patch.object(mgr, "_get_owned", return_value=inst), \
             patch("app.services.instance_manager.is_account_locked", return_value=False), \
             patch("app.services.instance_manager.RuntimeInstance", return_value=rt), \
             patch("asyncio.create_task", side_effect=_make_task), \
             patch("app.services.instance_manager.clear_system_stop"), \
             patch("app.services.instance_manager.clear_start_failure"), \
             patch("app.services.instance_manager.clear_stop_failure"):
            res = await mgr.start_instance(_DB(), 302, 1)

        assert res["status"] == "started"
        assert 302 in mgr._runtime


# ── ⑷ 자동 시작이 이것을 «실패» 로 세지 않는가 ────────────────────────────────

class TestAutoStartCountsLockedSeparately:
    @pytest.mark.asyncio
    async def test_locked_is_not_an_error_and_sends_no_push(self):
        from app.services import auto_start_runner

        target = MagicMock()
        target.id = 401
        target.user_id = 9
        target.name = "만료계정 인스턴스"

        db = MagicMock()
        db.query.return_value.filter.return_value.all.return_value = [target]

        notified: list = []

        async def _spy_notify(_db, failures):
            notified.append(list(failures))
            return {}

        async def _refuse(*_a, **_kw):
            return {"status": "account_locked", "instance_id": 401,
                    "reason": INSTANCE_START_ACCOUNT_LOCKED}

        mgr = MagicMock()
        mgr.start_instance = _refuse

        with patch("app.db.database.SessionLocal", return_value=db), \
             patch("app.services.instance_manager.instance_manager", mgr), \
             patch.object(auto_start_runner, "_notify_failures", _spy_notify):
            stats = await auto_start_runner.run_auto_start_once(delay_sec=0)

        assert stats["locked"] == 1
        assert stats["errors"] == 0
        assert stats["started"] == 0
        # ★알림을 보내지 않는다★ 잠긴 계정은 앱에 들어올 수조차 없다.
        assert notified == [[]]
