"""
AES-256-GCM 암호화 유틸 단위 테스트

coverage:
- encrypt / decrypt 라운드트립
- 동일 평문 → 다른 암호문 (nonce 랜덤성)
- 잘못된 키 길이 오류
- 환경변수 누락 오류
- 빈 문자열 암호화/복호화
- tamper 탐지 (InvalidTag)
- API 키 래퍼 (None 처리)
"""
import base64
import os
import secrets
import pytest


def _make_key() -> str:
    """테스트용 AES-256 키 (32바이트 base64)"""
    return base64.urlsafe_b64encode(secrets.token_bytes(32)).decode()


# ═══════════════════════════════════════════════════════════════════════════
# 기본 암호화 / 복호화
# ═══════════════════════════════════════════════════════════════════════════

class TestEncryptDecrypt:

    def test_roundtrip(self, monkeypatch):
        """encrypt → decrypt → 원본과 동일"""
        monkeypatch.setenv("ENCRYPTION_KEY", _make_key())
        from app.core.encryption import encrypt, decrypt
        plaintext = "비밀번호1234!@#$"
        assert decrypt(encrypt(plaintext)) == plaintext

    def test_empty_string_roundtrip(self, monkeypatch):
        """빈 문자열도 정상 처리"""
        monkeypatch.setenv("ENCRYPTION_KEY", _make_key())
        from app.core.encryption import encrypt, decrypt
        assert decrypt(encrypt("")) == ""

    def test_nonce_is_random(self, monkeypatch):
        """동일 평문이라도 암호문이 매번 다름 (nonce 랜덤성)"""
        monkeypatch.setenv("ENCRYPTION_KEY", _make_key())
        from app.core.encryption import encrypt
        ct1 = encrypt("hello")
        ct2 = encrypt("hello")
        assert ct1 != ct2

    def test_unicode_plaintext(self, monkeypatch):
        """유니코드 문자열 처리"""
        monkeypatch.setenv("ENCRYPTION_KEY", _make_key())
        from app.core.encryption import encrypt, decrypt
        text = "한국어 🎯 암호화 테스트"
        assert decrypt(encrypt(text)) == text

    def test_long_api_key(self, monkeypatch):
        """긴 문자열 (512자 API 키) 처리"""
        monkeypatch.setenv("ENCRYPTION_KEY", _make_key())
        from app.core.encryption import encrypt, decrypt
        long_key = secrets.token_hex(256)  # 512자
        assert decrypt(encrypt(long_key)) == long_key


# ═══════════════════════════════════════════════════════════════════════════
# 오류 케이스
# ═══════════════════════════════════════════════════════════════════════════

class TestEncryptionErrors:

    def test_missing_env_var(self, monkeypatch):
        """ENCRYPTION_KEY 환경변수 없으면 ValueError"""
        monkeypatch.delenv("ENCRYPTION_KEY", raising=False)
        import importlib
        import app.core.encryption as enc_module
        importlib.reload(enc_module)
        with pytest.raises(ValueError, match="ENCRYPTION_KEY"):
            enc_module.encrypt("test")

    def test_wrong_key_length(self, monkeypatch):
        """키 길이 != 32바이트 → ValueError"""
        short_key = base64.urlsafe_b64encode(secrets.token_bytes(16)).decode()
        monkeypatch.setenv("ENCRYPTION_KEY", short_key)
        import importlib
        import app.core.encryption as enc_module
        importlib.reload(enc_module)
        with pytest.raises(ValueError, match="32바이트"):
            enc_module.encrypt("test")

    def test_tamper_detection(self, monkeypatch):
        """암호문 조작 시 InvalidTag 예외"""
        from cryptography.exceptions import InvalidTag
        monkeypatch.setenv("ENCRYPTION_KEY", _make_key())
        import importlib
        import app.core.encryption as enc_module
        importlib.reload(enc_module)
        ct = enc_module.encrypt("original")
        # 마지막 바이트 뒤집기
        blob = bytearray(base64.urlsafe_b64decode(ct))
        blob[-1] ^= 0xFF
        tampered = base64.urlsafe_b64encode(bytes(blob)).decode()
        with pytest.raises(InvalidTag):
            enc_module.decrypt(tampered)

    def test_too_short_ciphertext(self, monkeypatch):
        """암호문이 최소 길이(28바이트) 미만 → ValueError"""
        monkeypatch.setenv("ENCRYPTION_KEY", _make_key())
        import importlib
        import app.core.encryption as enc_module
        importlib.reload(enc_module)
        short = base64.urlsafe_b64encode(b"tooshort").decode()
        with pytest.raises(ValueError, match="너무 짧"):
            enc_module.decrypt(short)

    def test_invalid_base64_decrypt(self, monkeypatch):
        """올바르지 않은 base64 → ValueError"""
        monkeypatch.setenv("ENCRYPTION_KEY", _make_key())
        import importlib
        import app.core.encryption as enc_module
        importlib.reload(enc_module)
        with pytest.raises(ValueError):
            enc_module.decrypt("!!!not_valid_base64!!!")


# ═══════════════════════════════════════════════════════════════════════════
# API 키 래퍼
# ═══════════════════════════════════════════════════════════════════════════

class TestApiKeyWrappers:

    def test_encrypt_api_key_roundtrip(self, monkeypatch):
        """API 키 암호화 → 복호화 라운드트립"""
        monkeypatch.setenv("ENCRYPTION_KEY", _make_key())
        import importlib
        import app.core.encryption as enc_module
        importlib.reload(enc_module)
        api_key = "KIWOOM-APP-KEY-abc123XYZ"
        encrypted = enc_module.encrypt_api_key(api_key)
        assert encrypted is not None
        assert enc_module.decrypt_api_key(encrypted) == api_key

    def test_encrypt_api_key_none(self, monkeypatch):
        """None 입력 → None 반환 (encrypt)"""
        monkeypatch.setenv("ENCRYPTION_KEY", _make_key())
        import importlib
        import app.core.encryption as enc_module
        importlib.reload(enc_module)
        assert enc_module.encrypt_api_key(None) is None

    def test_decrypt_api_key_none(self, monkeypatch):
        """None 입력 → None 반환 (decrypt)"""
        monkeypatch.setenv("ENCRYPTION_KEY", _make_key())
        import importlib
        import app.core.encryption as enc_module
        importlib.reload(enc_module)
        assert enc_module.decrypt_api_key(None) is None

    def test_encrypt_api_key_empty_string(self, monkeypatch):
        """빈 문자열 → None 반환 (falsy 처리)"""
        monkeypatch.setenv("ENCRYPTION_KEY", _make_key())
        import importlib
        import app.core.encryption as enc_module
        importlib.reload(enc_module)
        assert enc_module.encrypt_api_key("") is None


# ═══════════════════════════════════════════════════════════════════════════
# generate_encryption_key 유틸
# ═══════════════════════════════════════════════════════════════════════════

class TestKeyGeneration:

    def test_generated_key_is_valid(self, monkeypatch):
        """generate_encryption_key() 결과가 32바이트 base64"""
        monkeypatch.setenv("ENCRYPTION_KEY", _make_key())
        import importlib
        import app.core.encryption as enc_module
        importlib.reload(enc_module)
        key = enc_module.generate_encryption_key()
        decoded = base64.urlsafe_b64decode(key)
        assert len(decoded) == 32

    def test_generated_keys_are_unique(self, monkeypatch):
        """generate_encryption_key() 호출마다 다른 키"""
        monkeypatch.setenv("ENCRYPTION_KEY", _make_key())
        import importlib
        import app.core.encryption as enc_module
        importlib.reload(enc_module)
        keys = {enc_module.generate_encryption_key() for _ in range(5)}
        assert len(keys) == 5  # 모두 달라야 함
