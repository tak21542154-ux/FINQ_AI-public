"""
멀티 인스턴스 유닛 테스트

InstanceManager + get_max_instances + _encrypt/_decrypt 검증
"""
import pytest
from unittest.mock import MagicMock, patch

from app.services.instance_manager import (
    get_max_instances,
    LICENSE_TIERS,
    _encrypt,
    _decrypt,
    RuntimeInstance,
)


# ── 등급별 최대 인스턴스 수 ────────────────────────────────────────────────

class TestGetMaxInstances:
    def test_trial_unlimited(self):
        # 2026-07-11 무료체험 정책: 체험 기간 인스턴스 무제한(None)
        assert get_max_instances("trial") is None

    def test_gold_unlimited(self):
        assert get_max_instances("gold") is None

    def test_platinum_unlimited(self):
        assert get_max_instances("platinum") is None

    def test_diamond_unlimited(self):
        assert get_max_instances("diamond") is None

    def test_vip_unlimited(self):
        assert get_max_instances("vip") is None

    def test_pro_limit_is_5(self):
        assert get_max_instances("pro") == 5

    def test_starter_limit_is_2(self):
        assert get_max_instances("starter") == 2

    def test_unknown_tier_defaults_to_1(self):
        assert get_max_instances("unknown_tier") == 1

    def test_all_tiers_defined(self):
        required = {"trial", "gold", "platinum", "diamond", "vip", "pro", "starter"}
        assert required.issubset(set(LICENSE_TIERS.keys()))


# ── API Key 암/복호화 ──────────────────────────────────────────────────────

class TestEncryptDecrypt:
    def test_encrypt_returns_non_empty(self):
        result = _encrypt("test-api-key-12345")
        assert result != ""
        assert result != "test-api-key-12345"

    def test_decrypt_round_trip(self):
        original = "secret-api-key-xyz"
        encrypted = _encrypt(original)
        decrypted = _decrypt(encrypted)
        assert decrypted == original

    def test_encrypt_empty_string(self):
        assert _encrypt("") == ""

    def test_decrypt_empty_string(self):
        assert _decrypt("") == ""

    def test_encrypt_different_keys_produce_different_ciphertext(self):
        key1 = _encrypt("same-key")
        key2 = _encrypt("same-key")
        # Fernet은 IV를 랜덤하게 생성하므로 같은 입력이라도 출력이 다름
        assert key1 != key2

    def test_decrypt_invalid_cipher_returns_empty(self):
        result = _decrypt("not-a-valid-cipher-text!!")
        assert result == ""


# ── RuntimeInstance 기본 속성 ──────────────────────────────────────────────

class TestRuntimeInstance:
    def _make(self, **kwargs):
        defaults = dict(
            db_id=1,
            user_id=42,
            name="테스트 인스턴스",
            broker_type="mock",
            account_no="123456789",
            is_mock=True,
            api_key="",
            api_secret="",
            config={},
        )
        defaults.update(kwargs)
        return RuntimeInstance(**defaults)

    def test_create_runtime_instance(self):
        inst = self._make()
        assert inst.db_id == 1
        assert inst.user_id == 42
        assert inst.broker_type == "mock"
        assert inst.is_mock is True
        assert inst.status == "stopped"

    def test_initial_status_is_stopped(self):
        inst = self._make(db_id=2, user_id=10, broker_type="kiwoom", account_no="987654321")
        assert inst.status == "stopped"

    def test_name_stored_correctly(self):
        inst = self._make(name="키움 실전 1")
        assert inst.name == "키움 실전 1"
