"""
InstanceManager 단위 테스트 (test_instance_manager.py)

커버 범위:
1. LICENSE_TIERS 상수 — 등급별 max_instances 검증
2. get_max_instances — 알려진/알 수 없는 등급 반환값
3. _encrypt / _decrypt — 암호화/복호화 왕복 정합성
4. RuntimeInstance.__init__ — 초기 상태값 검증
5. RuntimeInstance._get_is_crypto — 코인/주식 판별
6. InstanceManager 싱글톤 — 동일 인스턴스 보장
7. InstanceManager.get_runtime_status — 런타임 없음/있음
8. InstanceManager.create_instance — 중복계좌/라이센스한도/정상생성
9. InstanceManager.get_dashboard — 빈목록/런타임없음/정상집계
"""

import pytest
from unittest.mock import MagicMock, patch, AsyncMock
from datetime import datetime, timezone


# ════════════════════════════════════════════
# 1. LICENSE_TIERS 상수 검증
# ════════════════════════════════════════════

class TestLicenseTiers:
    def test_all_required_tiers_defined(self):
        from app.services.instance_manager import LICENSE_TIERS
        for tier in ("trial", "gold", "platinum", "diamond", "vip", "pro", "starter"):
            assert tier in LICENSE_TIERS, f"등급 '{tier}'이 정의되지 않음"

    def test_trial_unlimited(self):
        """2026-07-11 무료체험 정책: 체험 기간 인스턴스 무제한(None)"""
        from app.services.instance_manager import LICENSE_TIERS
        assert LICENSE_TIERS["trial"]["max_instances"] is None

    def test_starter_max_is_2(self):
        from app.services.instance_manager import LICENSE_TIERS
        assert LICENSE_TIERS["starter"]["max_instances"] == 2

    def test_pro_max_is_5(self):
        from app.services.instance_manager import LICENSE_TIERS
        assert LICENSE_TIERS["pro"]["max_instances"] == 5

    def test_premium_tiers_unlimited(self):
        """gold/platinum/diamond/vip 는 None(무제한)이어야 함"""
        from app.services.instance_manager import LICENSE_TIERS
        for tier in ("gold", "platinum", "diamond", "vip"):
            assert LICENSE_TIERS[tier]["max_instances"] is None, \
                f"등급 '{tier}'는 무제한(None)이어야 함"

    def test_each_tier_has_label(self):
        from app.services.instance_manager import LICENSE_TIERS
        for tier, info in LICENSE_TIERS.items():
            assert info.get("label"), f"등급 '{tier}'에 label이 없음"


# ════════════════════════════════════════════
# 2. get_max_instances 함수
# ════════════════════════════════════════════

class TestGetMaxInstances:
    def test_trial_returns_none(self):
        """2026-07-11 무료체험 정책: trial 무제한(None)"""
        from app.services.instance_manager import get_max_instances
        assert get_max_instances("trial") is None

    def test_starter_returns_2(self):
        from app.services.instance_manager import get_max_instances
        assert get_max_instances("starter") == 2

    def test_pro_returns_5(self):
        from app.services.instance_manager import get_max_instances
        assert get_max_instances("pro") == 5

    def test_gold_returns_none(self):
        from app.services.instance_manager import get_max_instances
        assert get_max_instances("gold") is None

    def test_platinum_returns_none(self):
        from app.services.instance_manager import get_max_instances
        assert get_max_instances("platinum") is None

    def test_diamond_returns_none(self):
        from app.services.instance_manager import get_max_instances
        assert get_max_instances("diamond") is None

    def test_unknown_tier_returns_1(self):
        """알 수 없는 등급은 기본값 1 반환 (최소 보호)"""
        from app.services.instance_manager import get_max_instances
        result = get_max_instances("nonexistent_tier_xyz")
        # dict.get 기본값이 1 이거나 None 반환 — 두 케이스 모두 허용
        # 코드: LICENSE_TIERS.get(license_type, {}).get("max_instances", 1)
        assert result == 1


# ════════════════════════════════════════════
# 3. _encrypt / _decrypt 왕복 검증
# ════════════════════════════════════════════

class TestEncryptDecrypt:
    def test_encrypt_returns_nonempty_string(self):
        from app.services.instance_manager import _encrypt
        result = _encrypt("test_api_key_12345")
        assert isinstance(result, str)
        assert len(result) > 0

    def test_decrypt_round_trip(self):
        from app.services.instance_manager import _encrypt, _decrypt
        original = "super_secret_api_key_xyz"
        encrypted = _encrypt(original)
        decrypted = _decrypt(encrypted)
        assert decrypted == original

    def test_empty_string_encrypt(self):
        from app.services.instance_manager import _encrypt
        result = _encrypt("")
        assert result == ""

    def test_empty_string_decrypt(self):
        from app.services.instance_manager import _decrypt
        result = _decrypt("")
        assert result == ""

    def test_encrypted_differs_from_original(self):
        from app.services.instance_manager import _encrypt
        original = "my_secret_key"
        encrypted = _encrypt(original)
        assert encrypted != original

    def test_invalid_cipher_decrypt_returns_empty(self):
        from app.services.instance_manager import _decrypt
        # 잘못된 cipher text → 빈 문자열 반환
        result = _decrypt("not_valid_fernet_token")
        assert result == ""


# ════════════════════════════════════════════
# 4. RuntimeInstance 초기화 & 속성
# ════════════════════════════════════════════

class TestRuntimeInstance:
    def _make(self, broker_type="hantu"):
        from app.services.instance_manager import RuntimeInstance
        return RuntimeInstance(
            db_id=42,
            user_id=7,
            name="테스트 인스턴스",
            broker_type=broker_type,
            account_no="12345678",
            is_mock=True,
            api_key="ak",
            api_secret="as",
            config={"param": "value"},
        )

    def test_initial_status_is_stopped(self):
        rt = self._make()
        assert rt.status == "stopped"

    def test_engine_is_none_on_init(self):
        rt = self._make()
        assert rt.engine is None

    def test_broker_is_none_on_init(self):
        rt = self._make()
        assert rt.broker is None

    def test_config_stored(self):
        rt = self._make()
        assert rt.config == {"param": "value"}

    def test_empty_config_defaults_to_dict(self):
        from app.services.instance_manager import RuntimeInstance
        rt = RuntimeInstance(
            db_id=1, user_id=1, name="x",
            broker_type="hantu", account_no="0",
            is_mock=False, api_key="", api_secret="",
            config=None,
        )
        assert rt.config == {}

    def test_is_mock_flag(self):
        rt = self._make()
        assert rt.is_mock is True

    def test_get_is_crypto_upbit(self):
        rt = self._make(broker_type="upbit")
        assert rt._get_is_crypto() is True

    def test_get_is_crypto_bithumb(self):
        rt = self._make(broker_type="bithumb")
        assert rt._get_is_crypto() is True

    def test_get_is_crypto_binance(self):
        rt = self._make(broker_type="binance")
        assert rt._get_is_crypto() is True

    def test_get_is_crypto_stock_broker(self):
        rt = self._make(broker_type="hantu")
        assert rt._get_is_crypto() is False

    def test_get_is_crypto_kiwoom(self):
        rt = self._make(broker_type="kiwoom")
        assert rt._get_is_crypto() is False

    def test_paused_event_set_on_init(self):
        """기본 상태: 실행 허용(_paused.set())"""
        rt = self._make()
        assert rt._paused.is_set() is True


# ════════════════════════════════════════════
# 5. InstanceManager 싱글톤
# ════════════════════════════════════════════

class TestInstanceManagerSingleton:
    def test_singleton_same_instance(self):
        from app.services.instance_manager import InstanceManager
        a = InstanceManager()
        b = InstanceManager()
        assert a is b

    def test_runtime_dict_initialized(self):
        from app.services.instance_manager import InstanceManager
        mgr = InstanceManager()
        assert hasattr(mgr, "_runtime")
        assert isinstance(mgr._runtime, dict)

    def test_get_runtime_status_missing(self):
        from app.services.instance_manager import InstanceManager
        mgr = InstanceManager()
        result = mgr.get_runtime_status(999999)  # 존재하지 않는 ID
        assert result is None

    def test_get_runtime_status_present(self):
        from app.services.instance_manager import InstanceManager, RuntimeInstance
        mgr = InstanceManager()

        rt = MagicMock()
        rt.status = "running"
        mgr._runtime[88888] = rt

        result = mgr.get_runtime_status(88888)
        assert result == "running"

        # 테스트 후 정리
        mgr._runtime.pop(88888, None)


# ════════════════════════════════════════════
# 6. InstanceManager.create_instance
# ════════════════════════════════════════════

class TestCreateInstance:
    def _mock_db(self, duplicate=False, current_count=0, license_type="gold"):
        """Mock DB 생성 헬퍼"""
        db = MagicMock()

        # 중복 체크 쿼리
        dup_mock = MagicMock()
        dup_mock.first.return_value = MagicMock() if duplicate else None

        # 라이센스 쿼리
        lic_mock = MagicMock()
        lic_obj = MagicMock()
        lic_obj.type = license_type
        lic_mock.first.return_value = lic_obj

        # 인스턴스 카운트 쿼리
        count_mock = MagicMock()
        count_mock.count.return_value = current_count

        # query chain 설정
        def query_side_effect(model):
            from app.models.models import TradingInstance, License
            if model is TradingInstance:
                inner = MagicMock()
                inner.filter.return_value = dup_mock
                inner.filter.return_value.filter.return_value = count_mock
                return inner
            elif model is License:
                inner = MagicMock()
                inner.filter.return_value.order_by.return_value = lic_mock
                return inner
            return MagicMock()

        db.query.side_effect = query_side_effect

        return db

    def test_duplicate_account_raises(self):
        from app.services.instance_manager import InstanceManager
        mgr = InstanceManager()
        db = MagicMock()

        # 중복 체크: 이미 존재하는 계좌
        dup = MagicMock()
        db.query.return_value.filter.return_value.first.return_value = dup

        with pytest.raises(ValueError, match="동일 계좌"):
            mgr.create_instance(
                db=db, user_id=1, name="test",
                broker_type="hantu", account_no="DUPE_ACCT",
                api_key="k", api_secret="s",
            )

    def test_license_limit_exceeded_raises(self):
        """starter(2개 한도) 초과 시 ValueError"""
        from app.services.instance_manager import InstanceManager
        mgr = InstanceManager()
        db = MagicMock()

        # 중복 없음
        db.query.return_value.filter.return_value.first.return_value = None

        # _check_license_limit 내부 — 라이센스 조회 & 카운트 패치
        with patch.object(mgr, "_check_license_limit",
                          side_effect=ValueError("현재 등급(starter)의 최대 인스턴스 수(2개)에 도달")):
            with pytest.raises(ValueError, match="최대 인스턴스"):
                mgr.create_instance(
                    db=db, user_id=5, name="over-limit",
                    broker_type="kiwoom", account_no="ACCT_999",
                    api_key="k", api_secret="s",
                )

    def test_create_instance_success(self):
        """정상 생성 — DB add/commit/refresh 호출 확인"""
        from app.services.instance_manager import InstanceManager
        mgr = InstanceManager()
        db = MagicMock()

        # 중복 없음
        db.query.return_value.filter.return_value.first.return_value = None

        # 라이센스 한도 무제한
        with patch.object(mgr, "_check_license_limit", return_value=None):
            fake_inst = MagicMock()
            fake_inst.id = 10
            db.refresh.side_effect = lambda obj: setattr(obj, "id", 10)

            result = mgr.create_instance(
                db=db, user_id=1, name="새 인스턴스",
                broker_type="nh", account_no="NH_ACCT_001",
                api_key="my_key", api_secret="my_secret",
                is_mock=True,
            )

        db.add.assert_called_once()
        db.commit.assert_called_once()
        db.refresh.assert_called_once()


# ════════════════════════════════════════════
# 7. InstanceManager._check_license_limit
# ════════════════════════════════════════════

class TestCheckLicenseLimit:
    def test_unlimited_tier_no_error(self):
        """gold 등급 — 인스턴스 100개여도 예외 없음"""
        from app.services.instance_manager import InstanceManager
        mgr = InstanceManager()
        db = MagicMock()

        lic_obj = MagicMock()
        lic_obj.type = "gold"
        db.query.return_value.filter.return_value.order_by.return_value.first.return_value = lic_obj
        db.query.return_value.filter.return_value.count.return_value = 100

        # 예외 없음
        mgr._check_license_limit(db, user_id=1)

    def test_starter_tier_limit_exceeded(self):
        """starter(2개 한도) — count=2 이면 예외 발생.

        (2026-07-11 무료체험 정책으로 trial 은 무제한이 되어 유료 등급으로 검증.
         User mock 에 is_admin=False 명시 — MagicMock truthy 로 admin 우회되던 문제 수정)
        """
        from app.services.instance_manager import InstanceManager
        mgr = InstanceManager()
        db = MagicMock()

        lic_obj = MagicMock()
        lic_obj.type = "starter"

        user_obj = MagicMock()
        user_obj.username = "normal_user"
        user_obj.is_admin = False

        def query_side(model):
            from app.models.models import License, TradingInstance, User
            if model is User:
                q = MagicMock()
                q.filter.return_value.first.return_value = user_obj
                return q
            if model is License:
                q = MagicMock()
                q.filter.return_value.order_by.return_value.first.return_value = lic_obj
                return q
            if model is TradingInstance:
                q = MagicMock()
                q.filter.return_value.count.return_value = 2  # 한도 초과
                return q
            return MagicMock()

        db.query.side_effect = query_side

        with pytest.raises(ValueError, match="최대 인스턴스"):
            mgr._check_license_limit(db, user_id=99)

    def test_no_license_defaults_to_trial(self):
        """라이센스 없음 → trial 기본값 적용"""
        from app.services.instance_manager import InstanceManager
        mgr = InstanceManager()
        db = MagicMock()

        def query_side(model):
            from app.models.models import License, TradingInstance
            if model is License:
                q = MagicMock()
                q.filter.return_value.order_by.return_value.first.return_value = None  # 라이센스 없음
                return q
            if model is TradingInstance:
                q = MagicMock()
                q.filter.return_value.count.return_value = 0  # 아직 0개 — 통과
                return q
            return MagicMock()

        db.query.side_effect = query_side
        # count=0 이면 trial(max=1) 기준 통과 — 예외 없음
        mgr._check_license_limit(db, user_id=10)


# ════════════════════════════════════════════
# 8. InstanceManager.get_dashboard
# ════════════════════════════════════════════

class TestGetDashboard:
    @pytest.mark.asyncio
    async def test_empty_instances_returns_zeros(self):
        """인스턴스 없으면 모든 수치 0"""
        from app.services.instance_manager import InstanceManager
        mgr = InstanceManager()

        db = MagicMock()
        db.query.return_value.filter.return_value.all.return_value = []

        result = await mgr.get_dashboard(db, user_id=1)

        assert result["total_asset"] == 0.0
        assert result["total_pnl"] == 0.0
        assert result["instance_count"] == 0
        assert result["running_count"] == 0
        assert result["instances"] == []
        assert result["best_instance"] is None
        assert result["worst_instance"] is None

    @pytest.mark.asyncio
    async def test_stopped_instance_no_runtime(self):
        """stopped 인스턴스 — 런타임이 없으면 ★잔고를 읽은 적이 없다★ ⇒ asset=None

        ★2026-10-15 에 바뀐 기대값★ 종전에는 `asset == 0.0` 을 못박았는데, 그 0 이
        화면에서 「자산 0원 · 오늘 +0원 (+0.00%)」 로 ⟪상승 빨강⟫ 에 떨어져
        ⟪정말 0원인 계좌⟫ 와 구별할 길이 0개였다(§178). 재지 못한 칸은 `None` 이다.
        """
        from app.services.instance_manager import InstanceManager
        mgr = InstanceManager()

        fake_inst = MagicMock()
        fake_inst.id = 1
        fake_inst.name = "NH 계좌"
        fake_inst.broker_type = "nh"
        fake_inst.account_no = "NH001"
        fake_inst.is_mock = False
        fake_inst.status = "stopped"
        fake_inst.created_at = datetime(2026, 1, 1, tzinfo=timezone.utc)
        fake_inst.instance_strategies = []

        db = MagicMock()
        db.query.return_value.filter.return_value.all.return_value = [fake_inst]

        # 런타임에 해당 인스턴스 없음
        mgr._runtime.pop(1, None)

        result = await mgr.get_dashboard(db, user_id=1)

        assert result["instance_count"] == 1
        assert result["stopped_count"] == 1
        # ★재지 못한 칸은 `None`★ — 0 으로 지어내지 않는다.
        assert result["instances"][0]["asset"] is None
        assert result["instances"][0]["pnl"] is None
        assert result["instances"][0]["pnl_rate"] is None
        # ★합계는 종전과 같다★ 못 읽은 계좌를 0원으로 더하는 것은 별개 조각이다.
        assert result["total_asset"] == 0.0

    @pytest.mark.asyncio
    async def test_crypto_balance_pnl_is_unmeasured(self):
        """코인 잔고(`CryptoBalance`)는 ★손익 칸이 아예 없다★ ⇒ pnl=None

        ★왜 잠그는가(§178)★ 그 갈래는 `total_krw` + 보유 평가금으로 ⟪자산만⟫ 센다 —
        `total_pnl` 을 읽는 줄이 0개다. 종전에는 그래도 `pnl: 0.0`·`pnl_rate: 0.0` 을
        실어서, 화면이 코인 계좌를 「오늘 +0원 (+0.00%)」 로 ⟪상승 빨강⟫ 에 적었다.
        ★자산은 잰 값이므로 그대로 적는다★ — 칸 하나가 없다고 다른 칸을 버리지 않는다.
        """
        from app.services.instance_manager import InstanceManager
        mgr = InstanceManager()

        fake_inst = MagicMock()
        fake_inst.id = 4
        fake_inst.name = "업비트 계좌"
        fake_inst.broker_type = "upbit"
        fake_inst.account_no = "UP004"
        fake_inst.is_mock = False
        fake_inst.status = "running"
        fake_inst.created_at = datetime(2026, 1, 1, tzinfo=timezone.utc)
        fake_inst.instance_strategies = []

        db = MagicMock()
        db.query.return_value.filter.return_value.all.return_value = [fake_inst]

        holding = MagicMock(spec=["eval_amount"])
        holding.eval_amount = 1_500_000.0
        # `spec` 으로 `total_asset` 속성이 ⟪없는⟫ 코인 잔고를 만든다
        # (MagicMock 은 기본으로 아무 속성이나 만들어 내 갈래가 갈리지 않는다).
        mock_balance = MagicMock(spec=["total_krw", "holdings"])
        mock_balance.total_krw = 500_000.0
        mock_balance.holdings = [holding]

        mock_broker = MagicMock()
        mock_broker.get_balance = AsyncMock(return_value=mock_balance)

        mock_rt = MagicMock()
        mock_rt.broker = mock_broker
        mock_rt._task.done.return_value = False
        mgr._runtime[4] = mock_rt

        result = await mgr.get_dashboard(db, user_id=1)

        row = result["instances"][0]
        assert row["asset"] == 2_000_000.0, "자산은 잰 값이다 — 그대로 적는다"
        assert row["pnl"] is None, "코인 잔고에 손익 칸이 없다 — 0 으로 지어내지 않는다"
        assert row["pnl_rate"] is None
        # ★합계는 종전과 같다★
        assert result["total_asset"] == 2_000_000.0
        assert result["total_pnl"] == 0.0

        mgr._runtime.pop(4, None)

    @pytest.mark.asyncio
    async def test_running_instance_with_balance(self):
        """running 인스턴스 — 브로커 잔고 집계 확인"""
        from app.services.instance_manager import InstanceManager
        mgr = InstanceManager()

        fake_inst = MagicMock()
        fake_inst.id = 2
        fake_inst.name = "한투 계좌"
        fake_inst.broker_type = "hantu"
        fake_inst.account_no = "HT002"
        fake_inst.is_mock = False
        fake_inst.status = "running"
        fake_inst.created_at = datetime(2026, 1, 1, tzinfo=timezone.utc)
        fake_inst.instance_strategies = []

        db = MagicMock()
        db.query.return_value.filter.return_value.all.return_value = [fake_inst]

        # 브로커 잔고 Mock
        mock_balance = MagicMock()
        mock_balance.total_asset = 5_000_000.0
        mock_balance.total_pnl = 200_000.0
        mock_balance.total_pnl_rate = 4.0

        mock_broker = MagicMock()
        mock_broker.get_balance = AsyncMock(return_value=mock_balance)

        mock_rt = MagicMock()
        mock_rt.broker = mock_broker
        # 대시보드는 이제 **task 가 살아 있는지**로 가동중을 판정한다(2026-08-27) —
        # 살아 있는 런타임의 모습으로 만들어 준다. 이게 없으면 백엔드 재시작 뒤
        # 껍데기만 남은 상태와 구분되지 않는다.
        mock_rt._task.done.return_value = False
        mgr._runtime[2] = mock_rt

        result = await mgr.get_dashboard(db, user_id=1)

        assert result["total_asset"] == 5_000_000.0
        assert result["total_pnl"] == 200_000.0
        assert result["instances"][0]["asset"] == 5_000_000.0

        # 정리
        mgr._runtime.pop(2, None)

    @pytest.mark.asyncio
    async def test_broker_exception_handled_gracefully(self):
        """브로커 잔고 조회 예외 → asset=0으로 우아하게 처리"""
        from app.services.instance_manager import InstanceManager
        mgr = InstanceManager()

        fake_inst = MagicMock()
        fake_inst.id = 3
        fake_inst.name = "에러 인스턴스"
        fake_inst.broker_type = "kiwoom"
        fake_inst.account_no = "KW003"
        fake_inst.is_mock = False
        fake_inst.status = "running"
        fake_inst.created_at = datetime(2026, 1, 1, tzinfo=timezone.utc)
        fake_inst.instance_strategies = []

        db = MagicMock()
        db.query.return_value.filter.return_value.all.return_value = [fake_inst]

        mock_broker = MagicMock()
        mock_broker.get_balance = AsyncMock(side_effect=Exception("연결 끊김"))

        mock_rt = MagicMock()
        mock_rt.broker = mock_broker
        mgr._runtime[3] = mock_rt

        result = await mgr.get_dashboard(db, user_id=1)

        # 예외여도 크래시가 없다. ★그리고 그 칸은 ⟪재지 못한 것⟫ 이라 `None` 이다★
        #   (종전 기대값은 `0.0` 이었다 — 화면이 그 0 을 「자산 0원」 이라고 단정했다)
        assert result["instances"][0]["asset"] is None
        assert result["instances"][0]["pnl"] is None
        assert result["total_asset"] == 0.0

        # 정리
        mgr._runtime.pop(3, None)

    @pytest.mark.asyncio
    async def test_dashboard_running_count(self):
        """running/stopped/paused 상태별 카운트 검증"""
        from app.services.instance_manager import InstanceManager
        mgr = InstanceManager()

        def make_inst(inst_id, status):
            m = MagicMock()
            m.id = inst_id
            m.name = f"inst_{inst_id}"
            m.broker_type = "mock"
            m.account_no = f"ACCT_{inst_id}"
            m.is_mock = True
            m.status = status
            m.created_at = datetime(2026, 1, 1, tzinfo=timezone.utc)
            m.instance_strategies = []
            return m

        insts = [
            make_inst(10, "running"),
            make_inst(11, "running"),
            make_inst(12, "stopped"),
            make_inst(13, "paused"),
            make_inst(14, "error"),
        ]

        db = MagicMock()
        db.query.return_value.filter.return_value.all.return_value = insts

        for i in [10, 11, 12, 13, 14]:
            mgr._runtime.pop(i, None)
        # running·paused 는 **실제로 도는 task** 가 있어야 그 상태다(2026-08-27).
        # 런타임이 없으면 대시보드가 stopped 로 정정한다 — 그건 아래 별도 테스트에서 본다.
        for i in (10, 11, 13):
            rt = MagicMock()
            rt._task.done.return_value = False
            mgr._runtime[i] = rt

        result = await mgr.get_dashboard(db, user_id=2)

        assert result["instance_count"] == 5
        assert result["running_count"] == 2
        assert result["stopped_count"] == 1
        assert result["paused_count"] == 1
        assert result["error_count"] == 1

        for i in (10, 11, 13):
            mgr._runtime.pop(i, None)


# ════════════════════════════════════════════
# 9. InstanceManager.create_instance — 중복계좌 키에 asset_class 포함 (Q-185)
# ════════════════════════════════════════════
#
# 크립토 계열(crypto/spot/futures)은 계좌번호 개념이 없어 account_no="" 로
# 인스턴스를 만든다. Mock 기반 테스트(TestCreateInstance)는 실제 SQL 필터링을
# 검증하지 못하므로(어떤 조건을 넣어도 Mock 체인은 그대로 통과), 여기서는
# 인메모리 SQLite + 실제 세션으로 "같은 거래소, 다른 asset_class" 조합이
# 통과하고 "같은 거래소, 같은 asset_class, 같은 빈 계좌번호" 는 여전히
# 막히는지 직접 검증한다 (test_account_deletion.py 의 db_engine 패턴 재사용).

from sqlalchemy import create_engine as _create_engine
from sqlalchemy.orm import sessionmaker as _sessionmaker
from sqlalchemy.pool import StaticPool as _StaticPool


class TestCreateInstanceAssetClassDuplicateKey:
    @pytest.fixture
    def db_session(self):
        from app.db.database import Base
        engine = _create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=_StaticPool,
        )
        Base.metadata.create_all(bind=engine)
        session = _sessionmaker(bind=engine)()
        try:
            yield session
        finally:
            session.close()
            Base.metadata.drop_all(bind=engine)
            engine.dispose()

    @pytest.fixture
    def admin_user_id(self, db_session):
        # is_admin=True → _check_license_limit 가 즉시 return 해 라이센스/등급
        # 테이블 없이도 이 테스트가 검증하려는 중복계좌 키만 순수하게 본다.
        from app.models.models import User
        from app.core.security import get_password_hash
        u = User(
            username="qa185",
            email="qa185@example.com",
            hashed_password=get_password_hash("secret123"),
            is_admin=True,
        )
        db_session.add(u)
        db_session.commit()
        return u.id

    def test_same_exchange_different_asset_class_both_succeed(self, db_session, admin_user_id):
        """같은 거래소·빈 계좌번호라도 asset_class(spot/futures)가 다르면 둘 다 성공."""
        from app.services.instance_manager import InstanceManager
        mgr = InstanceManager()

        spot = mgr.create_instance(
            db=db_session, user_id=admin_user_id, name="okx 현물",
            broker_type="okx", account_no="", api_key="k", api_secret="s",
            asset_class="spot",
        )
        futures = mgr.create_instance(
            db=db_session, user_id=admin_user_id, name="okx 선물",
            broker_type="okx", account_no="", api_key="k", api_secret="s",
            asset_class="futures",
        )
        assert spot.id != futures.id
        assert spot.asset_class == "spot"
        assert futures.asset_class == "futures"

    def test_same_exchange_same_asset_class_empty_account_still_blocked(self, db_session, admin_user_id):
        """진짜 중복(같은 broker_type·같은 asset_class·같은 빈 계좌번호)은 여전히 막힌다."""
        from app.services.instance_manager import InstanceManager
        mgr = InstanceManager()

        mgr.create_instance(
            db=db_session, user_id=admin_user_id, name="okx 현물 1",
            broker_type="okx", account_no="", api_key="k", api_secret="s",
            asset_class="spot",
        )
        with pytest.raises(ValueError, match="동일 계좌"):
            mgr.create_instance(
                db=db_session, user_id=admin_user_id, name="okx 현물 2",
                broker_type="okx", account_no="", api_key="k", api_secret="s",
                asset_class="spot",
            )
