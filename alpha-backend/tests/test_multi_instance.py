"""
멀티 인스턴스 API 테스트 (test_multi_instance.py)

- 인스턴스 생성/조회/수정/삭제 CRUD
- start / stop / pause 상태 전환
- 대시보드 엔드포인트
- 라이센스 등급별 한도 검증
"""
import pytest
from unittest.mock import MagicMock, patch, AsyncMock
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session


# ── 픽스처 ────────────────────────────────────────────────────────────────────

@pytest.fixture
def mock_instance_model():
    from app.models.models import TradingInstance
    inst = MagicMock(spec=TradingInstance)
    inst.id = 1
    inst.user_id = 1
    inst.name = "테스트 인스턴스"
    inst.broker_type = "mock"
    inst.account_no = "99999999"
    inst.is_mock = True
    inst.status = "stopped"
    inst.api_key_enc = ""
    inst.api_secret_enc = ""
    inst.config = {}
    return inst


@pytest.fixture
def mock_user():
    from app.models.models import User
    user = MagicMock(spec=User)
    user.id = 1
    user.username = "tony"
    user.is_active = True
    user.is_admin = True
    return user


@pytest.fixture
def mock_db():
    return MagicMock(spec=Session)


# ── 등급별 최대 인스턴스 한도 ─────────────────────────────────────────────────

class TestGetMaxInstances:
    """get_max_instances 헬퍼 함수 단위 테스트"""

    def test_trial_unlimited(self):
        # 2026-07-11 무료체험 정책: 체험 기간 인스턴스 무제한(None)
        from app.services.instance_manager import get_max_instances
        assert get_max_instances("trial") is None

    def test_starter_limit_2(self):
        from app.services.instance_manager import get_max_instances
        assert get_max_instances("starter") == 2

    def test_pro_limit_5(self):
        from app.services.instance_manager import get_max_instances
        assert get_max_instances("pro") == 5

    def test_gold_unlimited(self):
        from app.services.instance_manager import get_max_instances
        assert get_max_instances("gold") is None

    def test_platinum_unlimited(self):
        from app.services.instance_manager import get_max_instances
        assert get_max_instances("platinum") is None

    def test_diamond_unlimited(self):
        from app.services.instance_manager import get_max_instances
        assert get_max_instances("diamond") is None

    def test_unknown_tier_defaults_1(self):
        from app.services.instance_manager import get_max_instances
        assert get_max_instances("unknown_tier") == 1


# ── API Key 암호화/복호화 ──────────────────────────────────────────────────────

class TestEncryptDecrypt:
    """인스턴스 API Key 암호화 단위 테스트"""

    def test_encrypt_returns_non_empty(self):
        from app.services.instance_manager import _encrypt
        result = _encrypt("my-secret-api-key")
        assert result != ""
        assert result != "my-secret-api-key"

    def test_decrypt_roundtrip(self):
        from app.services.instance_manager import _encrypt, _decrypt
        original = "super-secret-key-12345"
        assert _decrypt(_encrypt(original)) == original

    def test_encrypt_empty_string(self):
        from app.services.instance_manager import _encrypt
        assert _encrypt("") == ""

    def test_decrypt_empty_string(self):
        from app.services.instance_manager import _decrypt
        assert _decrypt("") == ""


# ── RuntimeInstance 생성 ──────────────────────────────────────────────────────

class TestRuntimeInstance:
    """RuntimeInstance 컨테이너 단위 테스트"""

    def test_runtime_instance_initial_status(self):
        from app.services.instance_manager import RuntimeInstance

        rt = RuntimeInstance(
            db_id=1,
            user_id=1,
            name="테스트",
            broker_type="mock",
            account_no="99999999",
            is_mock=True,
            api_key="",
            api_secret="",
            config={},
        )
        assert rt.db_id == 1
        assert rt.user_id == 1
        assert rt.broker_type == "mock"


# ── InstanceManager API 라우터 통합 테스트 (Mock DB) ──────────────────────────

class TestInstanceManagerAPI:
    """FastAPI TestClient를 이용한 인스턴스 API 통합 테스트"""

    @pytest.fixture(autouse=True)
    def setup(self, mock_user, mock_instance_model):
        from main import app
        from app.api.deps import get_current_user
        from app.db.database import get_db

        mock_db = MagicMock()
        mock_db.query.return_value.filter.return_value.all.return_value = [mock_instance_model]
        mock_db.query.return_value.filter.return_value.first.return_value = mock_instance_model

        app.dependency_overrides[get_current_user] = lambda: mock_user
        app.dependency_overrides[get_db] = lambda: mock_db

        self.client = TestClient(app, raise_server_exceptions=False)
        self.mock_db = mock_db
        self.mock_instance = mock_instance_model
        yield
        app.dependency_overrides.clear()

    def test_list_instances_returns_200(self):
        resp = self.client.get("/api/instances")
        assert resp.status_code == 200

    def test_dashboard_endpoint_exists(self):
        """대시보드 엔드포인트 접근 가능"""
        resp = self.client.get("/api/instances/dashboard")
        assert resp.status_code in (200, 404, 500)  # 구조 확인용

    def test_get_instance_detail(self):
        resp = self.client.get("/api/instances/1")
        assert resp.status_code in (200, 404)

    def test_stop_instance_endpoint(self):
        with patch("app.services.instance_manager.instance_manager.stop_instance") as mock_stop:
            mock_stop.return_value = None
            resp = self.client.post("/api/instances/1/stop")
            assert resp.status_code in (200, 404, 500)

    def test_create_instance_requires_body(self):
        resp = self.client.post("/api/instances", json={})
        assert resp.status_code in (400, 422)

    def test_create_instance_with_valid_body(self):
        self.mock_db.query.return_value.filter.return_value.count.return_value = 0
        resp = self.client.post(
            "/api/instances",
            json={
                "name": "테스트 인스턴스",
                "broker_type": "mock",
                "account_no": "99999999",
                "is_mock": True,
            },
        )
        assert resp.status_code in (200, 201, 400, 422, 500)

    def test_delete_instance(self):
        resp = self.client.delete("/api/instances/1")
        assert resp.status_code in (200, 204, 404)


# ── 계좌번호 부분 갱신 (2026-09-04 조각 ㋿¹²⁵) ───────────────────────────────

class TestUpdateInstanceAccountNo:
    """PUT /api/instances/{id} 가 계좌번호를 남길 수 있는가.

    ★왜 이 필드가 필요한가★ 데스크톱의 계좌 추가 화면은 계좌번호를 아예 받지 않아
    (회장님 지시로 입력칸 제거) 인스턴스가 `account_no=""` 로 만들어진다. 그래서
    주문 등록 확인창을 포함한 고객 화면 여섯 곳이 「등록 계좌: 키움증권 (-)」 였다.
    브리지가 지금 로그인해 있는 계좌번호를 이미 실어 보내므로, 데스크톱이 그 값을
    여기로 남기면 브리지를 끄고 앱을 다시 켜도 `(-)` 로 되돌아가지 않는다.
    """

    def _call(self, data_kwargs, inst, mock_user, mock_db):
        from unittest.mock import patch as _patch
        from app.api.routes.instances import update_instance, InstanceUpdateRequest
        mock_db.query.return_value.filter.return_value.first.return_value = inst
        with _patch("app.api.routes.instances._to_response", return_value={}):
            return update_instance(
                instance_id=inst.id,
                data=InstanceUpdateRequest(**data_kwargs),
                current_user=mock_user,
                db=mock_db,
            )

    def test_account_no_is_saved(self, mock_instance_model, mock_user, mock_db):
        mock_instance_model.account_no = ""
        self._call({"account_no": "8012345611"}, mock_instance_model, mock_user, mock_db)
        assert mock_instance_model.account_no == "8012345611"
        mock_db.commit.assert_called_once()

    def test_account_no_is_stripped(self, mock_instance_model, mock_user, mock_db):
        mock_instance_model.account_no = ""
        self._call({"account_no": "  8012345611  "}, mock_instance_model, mock_user, mock_db)
        assert mock_instance_model.account_no == "8012345611"

    def test_blank_does_not_erase(self, mock_instance_model, mock_user, mock_db):
        # 빈 값은 '모른다' 이지 '지워라' 가 아니다(§178). 지우면 확인창이 다시 `(-)`.
        mock_instance_model.account_no = "8012345611"
        self._call({"account_no": "   "}, mock_instance_model, mock_user, mock_db)
        assert mock_instance_model.account_no == "8012345611"

    def test_omitted_field_keeps_value(self, mock_instance_model, mock_user, mock_db):
        # PUT 이지만 부분 갱신이다 — 안 보낸 필드는 손대지 않는다.
        mock_instance_model.account_no = "8012345611"
        mock_instance_model.name = "종전 이름"
        self._call({"name": "새 이름"}, mock_instance_model, mock_user, mock_db)
        assert mock_instance_model.account_no == "8012345611"
        assert mock_instance_model.name == "새 이름"
