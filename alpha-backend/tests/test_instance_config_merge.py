"""PUT /api/instances/{id} — ★`config` 는 통째로 덮지 않는다★ (2026-09-11 · 조각 ㋐-4′ᵇ²ᵇ²)

★고객이 겪던 일★ 이 라우트는 `if data.config is not None: inst.config = data.config`
한 줄이었다 — 부분 병합이 아니라 **치환**이다. 그런데 그 컬럼에는 고객이 적은 값만
있는 게 아니라 **서버가 사실로 남긴 경고** 가 같이 산다:

  · `sniper_stop_failed_*` — 계좌는 멈췄는데 코인 봇이 **실계좌에서 계속 돈다**
  · `stop_failed_*`        — [정지] 했는데 엔진이 안 끊겼다(주문이 나갔을 수 있다)
  · `start_failed_*`       — 켜다 실패(자동 시작이면 고객은 누른 적조차 없다)
  · `system_stopped_*`     — 서버가 대신 멈췄다는 정정 기록
  · `mock_state`           — 모의투자 잔고·보유·스냅샷(연습 기록 그 자체)

그래서 이름 하나 바꾸면서 `config` 를 같이 보내면 실계좌에서 봇이 도는 중이라는
경고가 **소리 없이 사라지고**, 모의투자 기록이 통째로 날아갔다. `account_no` 가
빈 문자열로 덮이던 조각 ㋿¹²⁵ 와 같은 꼴이다(§178 가짜 성공).

반대 방향도 못박는다 — 고객이 `sniper_stop_failed_at` 을 **적어 보내** 있지도 않은
경고를 만들거나 `mock_state` 로 모의 잔고를 지어낼 수 없어야 한다.
"""
import pytest
from unittest.mock import MagicMock
from fastapi.testclient import TestClient
from datetime import datetime, timezone


def _make_instance(config=None):
    inst = MagicMock()
    inst.id = 7
    inst.user_id = 1
    inst.name = "테스트 인스턴스"
    inst.broker_type = "binance"
    inst.account_no = "123456789012"
    inst.is_mock = False
    inst.status = "stopped"
    inst.asset_class = "crypto"
    inst.connection_type = "openapi"
    inst.auto_start = False
    inst.config = dict(config or {})
    inst.created_at = datetime(2026, 9, 11, 0, 0, 0, tzinfo=timezone.utc)
    inst.instance_strategies = []
    return inst


def _put(mock_user, inst, body):
    from main import app
    from app.api.deps import get_current_user, get_db

    db = MagicMock()
    db.query.return_value.filter.return_value.first.return_value = inst

    app.dependency_overrides[get_current_user] = lambda: mock_user
    app.dependency_overrides[get_db] = lambda: db
    try:
        with TestClient(app) as client:
            resp = client.put(f"/api/instances/{inst.id}", json=body)
    finally:
        app.dependency_overrides.clear()
    return resp, db


# ── 서버가 남긴 경고가 지워지지 않는다 ──────────────────────────────────────
class TestServerWarningsSurvive:

    def test_sniper_warning_is_not_wiped_by_unrelated_config_put(self, mock_user):
        """★이 조각의 핵심★ 봇이 실계좌에서 도는 중이라는 경고가 살아남아야 한다."""
        from app.services.instance_manager import (
            SNIPER_FAIL_AT_KEY, SNIPER_FAIL_REASON_KEY, sniper_stop_failure_notice,
        )

        inst = _make_instance({
            SNIPER_FAIL_AT_KEY: "2026-09-11T10:00:00+09:00",
            SNIPER_FAIL_REASON_KEY: "봇 프로세스가 응답하지 않습니다",
            "memo": "내 메모",
        })

        resp, _ = _put(mock_user, inst, {"config": {"memo": "바뀐 메모"}})

        assert resp.status_code == 200
        assert inst.config[SNIPER_FAIL_AT_KEY] == "2026-09-11T10:00:00+09:00"
        assert inst.config[SNIPER_FAIL_REASON_KEY] == "봇 프로세스가 응답하지 않습니다"
        assert inst.config["memo"] == "바뀐 메모"
        # 경고 문구를 만드는 쪽에서도 여전히 나와야 한다 — 화면이 계속 말한다.
        assert sniper_stop_failure_notice(inst) != ""

    @pytest.mark.parametrize("keys", [
        ("system_stopped_at", "system_stopped_from"),
        ("start_failed_at", "start_failed_reason"),
        ("stop_failed_at", "stop_failed_reason"),
    ])
    def test_every_server_written_marker_survives(self, mock_user, keys):
        inst = _make_instance({k: "있음" for k in keys})

        resp, _ = _put(mock_user, inst, {"config": {"내칸": 1}})

        assert resp.status_code == 200
        for k in keys:
            assert inst.config[k] == "있음"

    def test_mock_state_survives(self, mock_user):
        """모의투자 잔고·스냅샷은 고객의 연습 기록이다 — 수정 한 번에 날아가지 않는다."""
        state = {"cash": 10_000_000, "snapshots": [{"t": 1, "asset": 10_000_000}]}
        inst = _make_instance({"mock_state": state})

        resp, _ = _put(mock_user, inst, {"config": {"theme": "dark"}})

        assert resp.status_code == 200
        assert inst.config["mock_state"] == state


# ── 고객이 서버 칸을 만들어 넣거나 지울 수 없다 ─────────────────────────────
class TestServerOwnedKeysRejected:

    @pytest.mark.parametrize("key", [
        "sniper_stop_failed_at", "sniper_stop_failed_reason",
        "stop_failed_at", "stop_failed_reason",
        "start_failed_at", "start_failed_reason", "start_failed_auto",
        "system_stopped_at", "system_stopped_from", "system_stopped_reason",
        "system_stopped_paused_strategies", "system_stopped_cancelled_strategies",
        "mock_state",
    ])
    def test_writing_a_server_key_is_400(self, mock_user, key):
        inst = _make_instance({"memo": "그대로"})

        resp, db = _put(mock_user, inst, {"config": {key: "지어낸 값"}})

        assert resp.status_code == 400
        assert key in resp.json()["detail"]
        # ★말없이 무시하지 않는다★ 그리고 같이 온 것도 반영하지 않는다.
        assert key not in inst.config
        db.commit.assert_not_called()

    def test_null_cannot_delete_a_server_key_either(self, mock_user):
        """`null` 로 지우는 길(RFC 7386)도 서버 칸에는 열어 주지 않는다."""
        inst = _make_instance({"sniper_stop_failed_at": "2026-09-11T10:00:00+09:00"})

        resp, _ = _put(mock_user, inst, {"config": {"sniper_stop_failed_at": None}})

        assert resp.status_code == 400
        assert inst.config["sniper_stop_failed_at"] == "2026-09-11T10:00:00+09:00"

    def test_rejection_names_every_offending_key(self, mock_user):
        inst = _make_instance()

        resp, _ = _put(mock_user, inst, {
            "config": {"mock_state": {}, "stop_failed_at": "x", "memo": "ok"},
        })

        assert resp.status_code == 400
        detail = resp.json()["detail"]
        assert "mock_state" in detail and "stop_failed_at" in detail
        assert "memo" not in detail


# ── 고객 칸은 평소대로 쓰고 지울 수 있다 ────────────────────────────────────
class TestCustomerKeysStillWork:

    def test_merge_adds_without_removing(self, mock_user):
        inst = _make_instance({"a": 1, "b": 2})

        resp, _ = _put(mock_user, inst, {"config": {"b": 20, "c": 3}})

        assert resp.status_code == 200
        assert inst.config == {"a": 1, "b": 20, "c": 3}

    def test_null_removes_a_customer_key(self, mock_user):
        """병합만 하면 자기가 적은 키를 영영 못 지운다 — `null` 을 지우기로 읽는다."""
        inst = _make_instance({"a": 1, "b": 2})

        resp, _ = _put(mock_user, inst, {"config": {"a": None}})

        assert resp.status_code == 200
        assert inst.config == {"b": 2}

    def test_empty_config_object_changes_nothing(self, mock_user):
        """`{}` 는 «다 지워라» 가 아니다 — 예전에는 통째 치환이라 전부 날아갔다."""
        inst = _make_instance({"a": 1, "mock_state": {"cash": 1}})

        resp, _ = _put(mock_user, inst, {"config": {}})

        assert resp.status_code == 200
        assert inst.config == {"a": 1, "mock_state": {"cash": 1}}

    def test_config_absent_leaves_it_alone(self, mock_user):
        """데스크톱은 `config` 를 아예 안 보낸다(`backend.ts` 부분 갱신 계약)."""
        inst = _make_instance({"a": 1})

        resp, _ = _put(mock_user, inst, {"name": "새 이름"})

        assert resp.status_code == 200
        assert inst.config == {"a": 1}
        assert inst.name == "새 이름"


def test_server_owned_set_covers_every_marker_constant():
    """★새 경고를 더하고 여기 안 넣으면 다시 덮인다★ 상수 쪽을 진실원본으로 센다."""
    from app.api.routes.instances import SERVER_OWNED_CONFIG_KEYS, MOCK_STATE_KEY
    from app.services import instance_manager as im

    marker_constants = {
        getattr(im, n) for n in dir(im)
        if (n.endswith("_AT_KEY") or n.endswith("_REASON_KEY")
            or n.endswith("_FROM_KEY") or n.endswith("_AUTO_KEY")
            or n.endswith("_PAUSED_KEY") or n.endswith("_CANCELLED_KEY"))
    }
    assert marker_constants, "상수를 하나도 못 찾았다 — 이름 규칙이 바뀌었다"
    missing = marker_constants - set(SERVER_OWNED_CONFIG_KEYS)
    assert not missing, f"서버가 쓰는데 보호 목록에 없는 칸: {sorted(missing)}"
    assert MOCK_STATE_KEY in SERVER_OWNED_CONFIG_KEYS
