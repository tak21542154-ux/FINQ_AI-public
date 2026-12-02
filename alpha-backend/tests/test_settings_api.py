"""
test_settings_api.py — 환경설정 API 단위 테스트 (Mock DB 완전 격리)

테스트 항목:
1. TestGetSettings (5개)
   - 설정 있음 (JSON 문자열) → dict 반환
   - 설정 있음 (dict 객체) → dict 반환
   - 설정 없음 → 빈 dict 반환
   - UserSettings 행 없음 → 빈 dict 반환
   - 깨진 JSON → 빈 dict 반환 (에러 무시)
2. TestPutSettings (5개)
   - 정상 저장 → status ok
   - 신규 생성 (UserSettings 없음) → db.add 호출
   - stopLoss 양수 → 저장
   - stopLoss 음수 → 422 에러
   - extra 필드 포함 → 저장 허용
3. TestPatchSettings (6개)
   - 기존 설정에 부분 병합 → 기존 필드 유지
   - 신규 필드만 있을 때 → 설정 생성
   - stopLoss 음수 → 422 에러
   - stopLoss None → 저장 허용
   - 빈 payload → 기존 설정 유지
   - DB에 깨진 JSON → existing {} 로 폴백 후 업데이트
4. TestSettingsPayloadValidator (2개)
   - stopLoss = 0 → 유효
   - stopLoss < 0 → ValidationError
"""

import json
import pytest
from unittest.mock import MagicMock, patch
from fastapi.testclient import TestClient


# ──────────────────────────────────────────────────────────────────────────────
# 헬퍼
# ──────────────────────────────────────────────────────────────────────────────

def _make_user(user_id: int = 1):
    u = MagicMock()
    u.id = user_id
    return u


def _make_user_settings(data):
    s = MagicMock()
    s.data = data
    return s


def _make_client(mock_user, db):
    from main import app
    from app.api.deps import get_current_user
    from app.db.database import get_db

    app.dependency_overrides[get_current_user] = lambda: mock_user
    app.dependency_overrides[get_db] = lambda: db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


# ──────────────────────────────────────────────────────────────────────────────
# 1. GET /api/settings
# ──────────────────────────────────────────────────────────────────────────────

class TestGetSettings:
    """GET /api/settings — 환경설정 조회"""

    def test_get_settings_json_string(self):
        """저장된 JSON 문자열 → dict 반환"""
        mock_user = _make_user()
        db = MagicMock()
        saved = _make_user_settings(json.dumps({"theme": "다크", "lang": "한국어"}))
        db.query.return_value.filter.return_value.first.return_value = saved

        for client in _make_client(mock_user, db):
            resp = client.get("/api/settings")
            assert resp.status_code == 200
            assert resp.json()["theme"] == "다크"
            assert resp.json()["lang"] == "한국어"

    def test_get_settings_dict_object(self):
        """data가 이미 dict인 경우 → 그대로 반환"""
        mock_user = _make_user()
        db = MagicMock()
        saved = _make_user_settings({"aiMode": "자동", "autoStart": True})
        db.query.return_value.filter.return_value.first.return_value = saved

        for client in _make_client(mock_user, db):
            resp = client.get("/api/settings")
            assert resp.status_code == 200
            assert resp.json()["aiMode"] == "자동"

    def test_get_settings_empty_data(self):
        """data가 None/빈 문자열 → 빈 dict 반환 (DisclaimerMiddleware disclaimer 필드는 허용)"""
        mock_user = _make_user()
        db = MagicMock()
        saved = _make_user_settings(None)
        db.query.return_value.filter.return_value.first.return_value = saved

        for client in _make_client(mock_user, db):
            resp = client.get("/api/settings")
            assert resp.status_code == 200
            # DisclaimerMiddleware가 disclaimer 필드를 자동 삽입할 수 있으므로
            # 사용자 설정 키가 없음을 확인 (disclaimer 외 키 없음)
            data = resp.json()
            user_keys = {k for k in data.keys() if k != "disclaimer"}
            assert user_keys == set()

    def test_get_settings_no_row(self):
        """UserSettings 행 없음 → 빈 dict 반환 (DisclaimerMiddleware disclaimer 필드는 허용)"""
        mock_user = _make_user()
        db = MagicMock()
        db.query.return_value.filter.return_value.first.return_value = None

        for client in _make_client(mock_user, db):
            resp = client.get("/api/settings")
            assert resp.status_code == 200
            data = resp.json()
            user_keys = {k for k in data.keys() if k != "disclaimer"}
            assert user_keys == set()

    def test_get_settings_broken_json(self):
        """깨진 JSON 문자열 → 빈 dict 반환 (에러 삼킴, DisclaimerMiddleware disclaimer 허용)"""
        mock_user = _make_user()
        db = MagicMock()
        saved = _make_user_settings("{broken_json")
        db.query.return_value.filter.return_value.first.return_value = saved

        for client in _make_client(mock_user, db):
            resp = client.get("/api/settings")
            assert resp.status_code == 200
            data = resp.json()
            user_keys = {k for k in data.keys() if k != "disclaimer"}
            assert user_keys == set()


# ──────────────────────────────────────────────────────────────────────────────
# 2. PUT /api/settings
# ──────────────────────────────────────────────────────────────────────────────

class TestPutSettings:
    """PUT /api/settings — 환경설정 전체 저장"""

    def test_put_settings_update_existing(self):
        """기존 설정 업데이트 → status ok"""
        mock_user = _make_user()
        db = MagicMock()
        existing = _make_user_settings("{}")
        db.query.return_value.filter.return_value.first.return_value = existing

        for client in _make_client(mock_user, db):
            resp = client.put("/api/settings", json={"theme": "라이트", "lang": "한국어"})
            assert resp.status_code == 200
            assert resp.json()["status"] == "ok"
        db.commit.assert_called_once()

    def test_put_settings_create_new(self):
        """UserSettings 없음 → db.add 호출"""
        mock_user = _make_user()
        db = MagicMock()
        db.query.return_value.filter.return_value.first.return_value = None

        for client in _make_client(mock_user, db):
            resp = client.put("/api/settings", json={"theme": "다크"})
            assert resp.status_code == 200
        db.add.assert_called_once()
        db.commit.assert_called_once()

    def test_put_settings_stop_loss_positive(self):
        """stopLoss 양수 → 저장 허용"""
        mock_user = _make_user()
        db = MagicMock()
        db.query.return_value.filter.return_value.first.return_value = None

        for client in _make_client(mock_user, db):
            resp = client.put("/api/settings", json={"stopLoss": 5.0})
            assert resp.status_code == 200

    def test_put_settings_stop_loss_negative_422(self):
        """stopLoss 음수 → 422 에러"""
        mock_user = _make_user()
        db = MagicMock()

        for client in _make_client(mock_user, db):
            resp = client.put("/api/settings", json={"stopLoss": -3.0})
            assert resp.status_code == 422

    def test_put_settings_extra_fields_allowed(self):
        """선언되지 않은 extra 필드 포함 → 저장 허용"""
        mock_user = _make_user()
        db = MagicMock()
        db.query.return_value.filter.return_value.first.return_value = None

        for client in _make_client(mock_user, db):
            resp = client.put("/api/settings", json={"customField": "value123"})
            assert resp.status_code == 200


# ──────────────────────────────────────────────────────────────────────────────
# 3. PATCH /api/settings
# ──────────────────────────────────────────────────────────────────────────────

class TestPatchSettings:
    """PATCH /api/settings — 환경설정 부분 업데이트"""

    def test_patch_merges_with_existing(self):
        """기존 설정에 부분 병합 → 기존 필드 유지"""
        mock_user = _make_user()
        db = MagicMock()
        existing = _make_user_settings(json.dumps({"theme": "다크", "lang": "한국어"}))
        db.query.return_value.filter.return_value.first.return_value = existing

        for client in _make_client(mock_user, db):
            resp = client.patch("/api/settings", json={"aiMode": "자동"})
            assert resp.status_code == 200
            assert resp.json()["status"] == "ok"
        # data에 기존 필드 + 신규 필드 포함 확인
        saved_data = json.loads(existing.data)
        assert saved_data["theme"] == "다크"
        assert saved_data["aiMode"] == "자동"

    def test_patch_creates_new_when_no_row(self):
        """UserSettings 없음 → 신규 생성"""
        mock_user = _make_user()
        db = MagicMock()
        db.query.return_value.filter.return_value.first.return_value = None

        for client in _make_client(mock_user, db):
            resp = client.patch("/api/settings", json={"fontMode": "선명"})
            assert resp.status_code == 200
        db.add.assert_called_once()

    def test_patch_stop_loss_negative_422(self):
        """stopLoss 음수 → 422"""
        mock_user = _make_user()
        db = MagicMock()
        existing = _make_user_settings("{}")
        db.query.return_value.filter.return_value.first.return_value = existing

        for client in _make_client(mock_user, db):
            resp = client.patch("/api/settings", json={"stopLoss": -1.5})
            assert resp.status_code == 422

    def test_patch_stop_loss_none_allowed(self):
        """stopLoss = null → 저장 허용"""
        mock_user = _make_user()
        db = MagicMock()
        existing = _make_user_settings("{}")
        db.query.return_value.filter.return_value.first.return_value = existing

        for client in _make_client(mock_user, db):
            resp = client.patch("/api/settings", json={"stopLoss": None})
            assert resp.status_code == 200

    def test_patch_empty_payload_preserves_existing(self):
        """빈 payload → 기존 설정 그대로 유지"""
        mock_user = _make_user()
        db = MagicMock()
        original = {"theme": "다크", "autoStart": True}
        existing = _make_user_settings(json.dumps(original))
        db.query.return_value.filter.return_value.first.return_value = existing

        for client in _make_client(mock_user, db):
            resp = client.patch("/api/settings", json={})
            assert resp.status_code == 200
        saved = json.loads(existing.data)
        assert saved["theme"] == "다크"

    def test_patch_broken_json_fallback(self):
        """DB에 깨진 JSON → {} 로 폴백 후 신규 필드 저장"""
        mock_user = _make_user()
        db = MagicMock()
        existing = _make_user_settings("{invalid_json")
        db.query.return_value.filter.return_value.first.return_value = existing

        for client in _make_client(mock_user, db):
            resp = client.patch("/api/settings", json={"lang": "영어"})
            assert resp.status_code == 200
        saved = json.loads(existing.data)
        assert saved["lang"] == "영어"


# ──────────────────────────────────────────────────────────────────────────────
# 3-1. PATCH /api/settings — `roundSettings` 두 깊이 병합
#
# 폰·PC 는 `roundSettings` 의 ★1차 한 칸만★ 보내고(`settingsSync.toServerCommon`),
# 웹은 1차~10차 열 칸을 ⟪웹 전용 네 칸까지 담아⟫ 보낸다
# (`alpha-web-trading/src/lib/settingsBridge.ts` `roundsToServer`).
# 맨 위 한 깊이만 병합하면 폰이 한 번 저장할 때 2차~10차가 통째로 사라졌다.
# ──────────────────────────────────────────────────────────────────────────────

class TestPatchRoundSettingsMerge:
    """PATCH /api/settings — `roundSettings` 는 회차·칸 두 깊이로 병합된다"""

    def _patch(self, existing_data, payload):
        mock_user = _make_user()
        db = MagicMock()
        existing = _make_user_settings(existing_data)
        db.query.return_value.filter.return_value.first.return_value = existing

        for client in _make_client(mock_user, db):
            resp = client.patch("/api/settings", json=payload)
            assert resp.status_code == 200
        return json.loads(existing.data)

    def test_phone_save_keeps_rounds_2_to_10(self):
        """폰이 1차만 보내도 웹이 맞춰 둔 2차~10차가 남는다"""
        server = {
            "roundSettings": {
                f"{n}차": {"targetPct": f"{n}%", "splitBuyN": "10"}
                for n in range(1, 11)
            }
        }
        saved = self._patch(
            json.dumps(server, ensure_ascii=False),
            {"roundSettings": {"1차": {"targetPct": "3%"}}},
        )
        rounds = saved["roundSettings"]
        assert len(rounds) == 10
        assert rounds["1차"]["targetPct"] == "3%"      # 보낸 칸은 이긴다
        assert rounds["2차"]["targetPct"] == "2%"      # 종전에는 사라졌다
        assert rounds["10차"]["targetPct"] == "10%"

    def test_phone_save_keeps_web_only_fields_in_round1(self):
        """1차 안의 웹 전용 칸(holdQtyPct 등)도 남는다"""
        server = {
            "roundSettings": {
                "1차": {
                    "targetPct": "5%",
                    "splitBuyN": "10",
                    "holdQtyPct": "50",
                    "holdLine": "목표가보유선",
                    "complete": False,
                    "repeatMode": "사용안함",
                }
            }
        }
        saved = self._patch(
            json.dumps(server, ensure_ascii=False),
            {"roundSettings": {"1차": {"targetPct": "7%", "stopLossPct": "-3%"}}},
        )
        r1 = saved["roundSettings"]["1차"]
        assert r1["targetPct"] == "7%"
        assert r1["stopLossPct"] == "-3%"
        assert r1["splitBuyN"] == "10"
        assert r1["holdQtyPct"] == "50"
        assert r1["holdLine"] == "목표가보유선"
        assert r1["repeatMode"] == "사용안함"

    def test_legacy_array_record_rounds_survive(self):
        """옛 웹이 배열로 적어 둔 레코드도 회차가 살아남는다(인덱스 i → `{i+1}차`)"""
        server = {
            "roundSettings": [
                {"targetPct": "1%", "splitBuyCount": "10"},
                {"targetPct": "2%", "splitBuyCount": "20"},
            ]
        }
        saved = self._patch(
            json.dumps(server, ensure_ascii=False),
            {"roundSettings": {"1차": {"targetPct": "9%"}}},
        )
        rounds = saved["roundSettings"]
        assert rounds["1차"]["targetPct"] == "9%"
        assert rounds["1차"]["splitBuyCount"] == "10"
        assert rounds["2차"]["targetPct"] == "2%"

    def test_non_dict_payload_replaces_as_sent(self):
        """보낸 값이 dict 가 아니면 꼴을 지어내지 않고 그대로 쓴다"""
        server = {"roundSettings": {"1차": {"targetPct": "5%"}}}
        saved = self._patch(
            json.dumps(server, ensure_ascii=False),
            {"roundSettings": [{"targetPct": "1%"}]},
        )
        assert saved["roundSettings"] == [{"targetPct": "1%"}]

    def test_no_round_settings_in_payload_leaves_record_untouched(self):
        """`roundSettings` 를 안 보내면 그 칸은 손대지 않는다"""
        server = {"roundSettings": {"2차": {"targetPct": "2%"}}, "theme": "다크"}
        saved = self._patch(
            json.dumps(server, ensure_ascii=False),
            {"aiMode": "정지"},
        )
        assert saved["roundSettings"] == {"2차": {"targetPct": "2%"}}
        assert saved["aiMode"] == "정지"

    def test_first_write_when_server_has_no_round_settings(self):
        """서버에 그 칸이 없던 첫 동기화는 보낸 값이 그대로 들어간다"""
        saved = self._patch(
            json.dumps({"theme": "다크"}, ensure_ascii=False),
            {"roundSettings": {"1차": {"targetPct": "5%"}}},
        )
        assert saved["roundSettings"] == {"1차": {"targetPct": "5%"}}


# ──────────────────────────────────────────────────────────────────────────────
# 4. SettingsPayload 스키마 검증
# ──────────────────────────────────────────────────────────────────────────────

class TestSettingsPayloadValidator:
    """SettingsPayload Pydantic 유효성 검사"""

    def test_stop_loss_zero_valid(self):
        """stopLoss = 0 → 유효"""
        from app.api.routes.settings import SettingsPayload
        payload = SettingsPayload(stopLoss=0.0)
        assert payload.stopLoss == 0.0

    def test_stop_loss_negative_raises(self):
        """stopLoss < 0 → ValidationError"""
        from pydantic import ValidationError
        from app.api.routes.settings import SettingsPayload
        with pytest.raises(ValidationError):
            SettingsPayload(stopLoss=-1.0)
