"""
broker_factory 단위 테스트 (test_broker_factory.py)

외부 의존성 없이 순수 로직 검증:
1. BrokerMap 상수 검증 (전체 매핑 키 목록)
2. get_broker — 정상 케이스 (별칭 포함)
3. get_broker — 대소문자/공백 정규화
4. get_broker — 지원하지 않는 증권사 ValueError
5. get_broker — is_mock 파라미터 전달
6. list_brokers — 중복 없이 정렬된 목록 반환
"""

import pytest


# ════════════════════════════════════════════
# 1. BrokerMap 상수 검증
# ════════════════════════════════════════════

class TestBrokerMapConstants:
    def test_map_has_mock(self):
        from app.services.broker_factory import _BROKER_MAP
        assert "mock" in _BROKER_MAP

    def test_map_has_major_brokers(self):
        from app.services.broker_factory import _BROKER_MAP
        for key in ("hantu", "kiwoom", "ebest", "daishin", "nh", "samsung", "mirae", "toss"):
            assert key in _BROKER_MAP, f"'{key}' 누락"

    def test_map_has_aliases(self):
        from app.services.broker_factory import _BROKER_MAP
        aliases = {
            "kis": "hantu",
            "koreainvestment": "hantu",
            "ls": "ebest",
            "lssec": "ebest",
            "cybos": "daishin",
            "nhqv": "nh",
            "samsungpop": "samsung",
            "miraeasset": "mirae",
            "tossinvest": "toss",
        }
        for alias, canonical in aliases.items():
            assert alias in _BROKER_MAP, f"별칭 '{alias}' 누락"
            assert _BROKER_MAP[alias] is _BROKER_MAP[canonical], \
                f"별칭 '{alias}' → '{canonical}' 매핑 불일치"

    def test_all_values_are_classes(self):
        from app.services.broker_factory import _BROKER_MAP
        from app.adapters import BrokerAdapter
        for key, cls in _BROKER_MAP.items():
            assert isinstance(cls, type), f"'{key}' 값이 클래스가 아님"
            assert issubclass(cls, BrokerAdapter), f"'{key}' 클래스가 BrokerAdapter 아님"


# ════════════════════════════════════════════
# 2. get_broker — 정상 케이스
# ════════════════════════════════════════════

class TestGetBrokerSuccess:
    def test_mock_broker(self):
        from app.services.broker_factory import get_broker
        from app.adapters import MockBroker
        b = get_broker("mock")
        assert isinstance(b, MockBroker)

    def test_hantu_broker(self):
        from app.services.broker_factory import get_broker
        from app.adapters import HantuBroker
        b = get_broker("hantu")
        assert isinstance(b, HantuBroker)

    def test_kiwoom_broker(self):
        from app.services.broker_factory import get_broker
        from app.adapters import KiwoomBroker
        b = get_broker("kiwoom")
        assert isinstance(b, KiwoomBroker)

    def test_nh_broker(self):
        from app.services.broker_factory import get_broker
        from app.adapters import NHBroker
        b = get_broker("nh")
        assert isinstance(b, NHBroker)

    def test_samsung_broker(self):
        from app.services.broker_factory import get_broker
        from app.adapters import SamsungBroker
        b = get_broker("samsung")
        assert isinstance(b, SamsungBroker)

    def test_mirae_broker(self):
        from app.services.broker_factory import get_broker
        from app.adapters import MiraeBroker
        b = get_broker("mirae")
        assert isinstance(b, MiraeBroker)

    def test_toss_broker(self):
        from app.services.broker_factory import get_broker
        from app.adapters import TossBroker
        b = get_broker("toss")
        assert isinstance(b, TossBroker)


# ════════════════════════════════════════════
# 3. 별칭(alias) 정상 동작
# ════════════════════════════════════════════

class TestGetBrokerAlias:
    def test_kis_alias(self):
        from app.services.broker_factory import get_broker
        from app.adapters import HantuBroker
        b = get_broker("kis")
        assert isinstance(b, HantuBroker)

    def test_koreainvestment_alias(self):
        from app.services.broker_factory import get_broker
        from app.adapters import HantuBroker
        b = get_broker("koreainvestment")
        assert isinstance(b, HantuBroker)

    def test_ls_alias(self):
        from app.services.broker_factory import get_broker
        from app.adapters import EbestBroker
        b = get_broker("ls")
        assert isinstance(b, EbestBroker)

    def test_cybos_alias(self):
        from app.services.broker_factory import get_broker
        from app.adapters import DaishinBroker
        b = get_broker("cybos")
        assert isinstance(b, DaishinBroker)

    def test_nhqv_alias(self):
        from app.services.broker_factory import get_broker
        from app.adapters import NHBroker
        b = get_broker("nhqv")
        assert isinstance(b, NHBroker)

    def test_miraeasset_alias(self):
        from app.services.broker_factory import get_broker
        from app.adapters import MiraeBroker
        b = get_broker("miraeasset")
        assert isinstance(b, MiraeBroker)

    def test_tossinvest_alias(self):
        from app.services.broker_factory import get_broker
        from app.adapters import TossBroker
        b = get_broker("tossinvest")
        assert isinstance(b, TossBroker)


# ════════════════════════════════════════════
# 4. 대소문자 / 공백 정규화
# ════════════════════════════════════════════

class TestGetBrokerNormalization:
    def test_uppercase(self):
        from app.services.broker_factory import get_broker
        from app.adapters import MockBroker
        b = get_broker("MOCK")
        assert isinstance(b, MockBroker)

    def test_mixed_case(self):
        from app.services.broker_factory import get_broker
        from app.adapters import HantuBroker
        b = get_broker("HanTu")
        assert isinstance(b, HantuBroker)

    def test_leading_trailing_spaces(self):
        from app.services.broker_factory import get_broker
        from app.adapters import HantuBroker
        b = get_broker("  hantu  ")
        assert isinstance(b, HantuBroker)

    def test_uppercase_alias(self):
        from app.services.broker_factory import get_broker
        from app.adapters import HantuBroker
        b = get_broker("KIS")
        assert isinstance(b, HantuBroker)


# ════════════════════════════════════════════
# 5. 지원하지 않는 증권사 → ValueError
# ════════════════════════════════════════════

class TestGetBrokerError:
    def test_unknown_broker_raises(self):
        from app.services.broker_factory import get_broker
        with pytest.raises(ValueError, match="지원하지 않는 증권사"):
            get_broker("unknownbroker")

    def test_empty_string_raises(self):
        from app.services.broker_factory import get_broker
        with pytest.raises(ValueError):
            get_broker("")

    def test_error_message_includes_supported_list(self):
        from app.services.broker_factory import get_broker, list_brokers
        with pytest.raises(ValueError) as exc_info:
            get_broker("xyz999")
        error_msg = str(exc_info.value)
        # 지원 목록 중 일부가 에러 메시지에 포함되어야 함
        assert "mock" in error_msg or "hantu" in error_msg


# ════════════════════════════════════════════
# 6. is_mock 파라미터 전달
# ════════════════════════════════════════════

class TestGetBrokerIsMock:
    def test_default_is_mock_true(self):
        from app.services.broker_factory import get_broker
        from app.adapters import HantuBroker
        b = get_broker("hantu")
        assert isinstance(b, HantuBroker)
        assert b.is_mock is True

    def test_is_mock_false(self):
        from app.services.broker_factory import get_broker
        from app.adapters import HantuBroker
        b = get_broker("hantu", is_mock=False)
        assert isinstance(b, HantuBroker)
        assert b.is_mock is False

    def test_mock_broker_is_mock_attr(self):
        from app.services.broker_factory import get_broker
        from app.adapters import MockBroker
        b = get_broker("mock", is_mock=True)
        assert isinstance(b, MockBroker)
        assert b.is_mock is True

    def test_ebest_is_mock(self):
        from app.services.broker_factory import get_broker
        from app.adapters import EbestBroker
        b = get_broker("ebest", is_mock=True)
        assert isinstance(b, EbestBroker)
        assert b.is_mock is True


# ════════════════════════════════════════════
# 7. list_brokers
# ════════════════════════════════════════════

class TestListBrokers:
    def test_returns_list(self):
        from app.services.broker_factory import list_brokers
        result = list_brokers()
        assert isinstance(result, list)

    def test_not_empty(self):
        from app.services.broker_factory import list_brokers
        result = list_brokers()
        assert len(result) > 0

    def test_sorted(self):
        from app.services.broker_factory import list_brokers
        result = list_brokers()
        assert result == sorted(result), "결과가 알파벳 정렬이 아님"

    def test_no_duplicates(self):
        from app.services.broker_factory import list_brokers
        result = list_brokers()
        assert len(result) == len(set(result)), "중복 항목 존재"

    def test_contains_major_brokers(self):
        from app.services.broker_factory import list_brokers
        result = list_brokers()
        for name in ("mock", "hantu", "kiwoom", "nh", "samsung"):
            assert name in result, f"'{name}' 누락"

    def test_all_str(self):
        from app.services.broker_factory import list_brokers
        result = list_brokers()
        for item in result:
            assert isinstance(item, str), f"항목 '{item}'이 str 아님"
