"""증권사·거래소 어댑터가 «같은 규약»을 지키는지 기계가 대조한다.

────────────────────────────────────────────────────────────────────────────
왜 필요한가 — 회장님 질문에 대한 답
────────────────────────────────────────────────────────────────────────────
2026-09-09 회장님: "고객들은 다양한 증권사들을 쓸텐데 그때마다 증권사마다
다 검증을 해봐야되는거야?? 그리고 코인 거래소도 마찬가지이고"

손으로 다 볼 수는 없다. 대신 **모든 어댑터가 같은 규약을 지키게** 하고 그걸
기계가 매번 대조하면 된다. 규약만 지키면 엔진은 어느 증권사든 똑같이 부른다.

종전에는 `test_broker_factory.py` 가 등록된 값이 **«클래스인가»만** 봤다
(`test_all_values_are_classes`). 「그 클래스가 규약을 지키는가」는 아무도 안 봤다.
그래서 메서드가 빠지거나 인자가 어긋난 어댑터를 등록해도 테스트는 전부 통과하고,
**고객이 그 증권사를 연결해 실주문을 넣는 순간에야** 터진다. 돈이 걸린 자리다.

────────────────────────────────────────────────────────────────────────────
무엇을 재나
────────────────────────────────────────────────────────────────────────────
① 규약 메서드가 **전부 구현**돼 있는가(빠짐·추상 그대로 두기 금지)
② 규약이 정한 인자가 **하나도 빠지지 않았는가**
   — 빠지면 엔진이 `buy(code, qty, price, order_type)` 로 부를 때 터진다
③ 어댑터가 **더 붙인 인자에 기본값이 있는가**
   — 없으면 엔진이 규약대로 불렀을 때 터진다. 있으면 안전하다(증권사 고유 기능은
     이런 식으로 얼마든지 더 받아도 된다 — 실제로 한투의 `credit`(신용),
     `org_branch_no`(원주문 지점) 가 그렇게 돼 있다).

★첫 실행 결과(2026-09-15): 증권사 11곳·거래소 3곳 전부 통과.★
즉 이 테스트는 지금 있는 결함을 잡으려고 만든 것이 아니라, **앞으로 생길 결함을
막으려고** 만든 것이다. 지금 깨끗하다는 사실 자체가 이 테스트의 첫 측정값이다.

────────────────────────────────────────────────────────────────────────────
★목록을 손으로 적지 않는다★
────────────────────────────────────────────────────────────────────────────
이 파일에 증권사 이름을 나열하면, 내일 누가 새 증권사를 추가해도 이 테스트는
그것을 **모른 채 통과**한다. 그 함정은 이 저장소가 이미 여러 번 겪었다
(백로그 ㋐-2ᵃ¹ᵃ 「막는 목록이 세 벌이고 아무도 대조하지 않는다」).

그래서 증권사는 `BROKER_MAP` 을 그대로 돌고, 거래소는 팩토리 **소스를 읽어**
`if key == "..."` 를 뽑는다. 새 어댑터를 등록하는 순간 자동으로 검사 대상이 된다.
"""
from __future__ import annotations

import ast
import inspect
import pathlib

import pytest

from app.adapters.broker_base import BrokerAdapter
from app.adapters.broker_registry import BROKER_MAP
from app.adapters.crypto_base import CryptoExchangeAdapter
from app.adapters.crypto_factory import get_crypto_exchange


# ── 규약 메서드 뽑기 ────────────────────────────────────────────────────────

def _abstract_methods(base: type) -> dict[str, object]:
    """base 가 «반드시 구현하라»고 정한 메서드들."""
    return {
        name: fn
        for name, fn in inspect.getmembers(base, inspect.isfunction)
        if getattr(fn, "__isabstractmethod__", False)
    }


def _contract_problems(cls: type, base: type) -> list[str]:
    """cls 가 base 의 규약을 어긴 곳을 전부 찾아 «사람이 읽을 문장»으로 돌려준다."""
    problems: list[str] = []

    for name, base_fn in _abstract_methods(base).items():
        impl = getattr(cls, name, None)

        if impl is None:
            problems.append(f"{name}(): 아예 없다 — 엔진이 부르면 AttributeError 로 터진다")
            continue
        if getattr(impl, "__isabstractmethod__", False):
            problems.append(f"{name}(): 추상 선언만 있고 구현이 없다")
            continue

        try:
            base_params = inspect.signature(base_fn).parameters
            impl_params = inspect.signature(impl).parameters
        except (ValueError, TypeError):
            # 시그니처를 못 읽는 것(C 확장 등)은 판정하지 않는다 — 지어내지 않는다.
            continue

        # ② 규약 인자가 빠졌는가
        for pname in base_params:
            if pname not in impl_params:
                problems.append(
                    f"{name}(): 규약 인자 «{pname}» 가 없다 — "
                    f"엔진이 규약대로 부르면 TypeError 로 터진다"
                )

        # ③ 더 붙인 인자에 기본값이 있는가
        for pname, p in impl_params.items():
            if pname in base_params:
                continue
            if p.kind in (p.VAR_POSITIONAL, p.VAR_KEYWORD):
                continue  # *args / **kwargs 는 규약 호출을 막지 않는다
            if p.default is inspect.Parameter.empty:
                problems.append(
                    f"{name}(): 추가 인자 «{pname}» 에 기본값이 없다 — "
                    f"증권사 고유 인자를 더 받는 것은 괜찮지만 기본값을 줘야 "
                    f"엔진이 규약대로 부를 수 있다"
                )

    return problems


# ── 검사 대상 모으기 (★손으로 적지 않는다★) ────────────────────────────────

def _broker_cases() -> list[tuple[str, type]]:
    """BROKER_MAP 을 그대로 돈다 — 새 증권사를 등록하면 자동으로 여기 들어온다.

    같은 클래스가 여러 별칭(kis→hantu 등)으로 등록돼 있어도 한 번만 잰다.
    """
    seen: dict[type, str] = {}
    for key, cls in sorted(BROKER_MAP.items()):
        seen.setdefault(cls, key)
    return [(key, cls) for cls, key in seen.items()]


def _exchange_keys() -> list[str]:
    """crypto_factory 소스에서 `if key == "..."` 를 뽑는다.

    ★왜 소스를 읽나★ 이 팩토리는 dict 가 아니라 if 사슬이라 런타임에 목록을
    물어볼 데가 없다. 여기에 이름을 손으로 적으면 새 거래소가 추가돼도 이
    테스트가 모른 채 통과한다 — 그 함정을 피하려고 소스를 읽는다.
    """
    src = pathlib.Path(inspect.getfile(get_crypto_exchange)).read_text(encoding="utf-8")
    keys: list[str] = []
    for node in ast.walk(ast.parse(src)):
        if not isinstance(node, ast.Compare) or len(node.ops) != 1:
            continue
        if not isinstance(node.ops[0], ast.Eq):
            continue
        if not (isinstance(node.left, ast.Name) and node.left.id == "key"):
            continue
        right = node.comparators[0]
        if isinstance(right, ast.Constant) and isinstance(right.value, str):
            keys.append(right.value)
    return sorted(set(keys))


# ═══════════════════════════════════════════════════════════════════════════
# 증권사
# ═══════════════════════════════════════════════════════════════════════════

class TestBrokerContract:
    def test_registry_is_not_empty(self):
        # 목록 자체가 비면 아래 파라미터 테스트가 «0건 통과» 로 조용히 넘어간다.
        assert len(_broker_cases()) >= 5, "등록된 증권사가 너무 적다 — 레지스트리를 확인하라"

    @pytest.mark.parametrize("key,cls", _broker_cases(), ids=lambda v: v if isinstance(v, str) else v.__name__)
    def test_obeys_contract(self, key: str, cls: type):
        problems = _contract_problems(cls, BrokerAdapter)
        assert not problems, (
            f"\n증권사 «{key}»({cls.__name__}) 가 BrokerAdapter 규약을 어겼다:\n  - "
            + "\n  - ".join(problems)
            + "\n\n고객이 이 증권사를 연결해 주문을 넣는 순간 터진다."
        )


# ═══════════════════════════════════════════════════════════════════════════
# 코인 거래소
# ═══════════════════════════════════════════════════════════════════════════

class TestCryptoExchangeContract:
    def test_factory_keys_found(self):
        keys = _exchange_keys()
        assert keys, "팩토리 소스에서 거래소 키를 하나도 못 뽑았다 — 파서가 낡았다"

    @pytest.mark.parametrize("key", _exchange_keys())
    def test_factory_returns_adapter(self, key: str):
        """소스가 안다고 한 이름을 팩토리가 실제로 만들어 주는가."""
        adapter = get_crypto_exchange(key)
        assert isinstance(adapter, CryptoExchangeAdapter), (
            f"«{key}» 가 CryptoExchangeAdapter 가 아니다 — 엔진이 다루지 못한다"
        )

    @pytest.mark.parametrize("key", _exchange_keys())
    def test_obeys_contract(self, key: str):
        cls = type(get_crypto_exchange(key))
        problems = _contract_problems(cls, CryptoExchangeAdapter)
        assert not problems, (
            f"\n거래소 «{key}»({cls.__name__}) 가 CryptoExchangeAdapter 규약을 어겼다:\n  - "
            + "\n  - ".join(problems)
            + "\n\n고객이 이 거래소를 연결해 주문을 넣는 순간 터진다."
        )

    def test_unknown_exchange_raises(self):
        # 모르는 거래소를 조용히 None 으로 넘기면 호출부가 나중에 터진다. §178
        with pytest.raises(ValueError):
            get_crypto_exchange("이런거래소는없다")


# ═══════════════════════════════════════════════════════════════════════════
# 안내문이 실제와 맞는가
# ═══════════════════════════════════════════════════════════════════════════

class TestFactoryDocMatchesReality:
    def test_error_message_lists_every_supported_exchange(self):
        """지원 안 되는 이름을 넣었을 때 «실제로 되는 것» 을 빠짐없이 알려 주는가.

        고객·개발자가 오타를 냈을 때 읽는 유일한 안내문이다. 여기에 빠진 거래소는
        「없는 것」이나 마찬가지다 — 실제로 coinone 이 지원되는데 독스트링에는
        upbit|bithumb 만 적혀 있었다(2026-09-15 확인).
        """
        try:
            get_crypto_exchange("이런거래소는없다")
        except ValueError as e:
            msg = str(e)
        else:
            pytest.fail("모르는 거래소인데 ValueError 가 안 났다")

        missing = [k for k in _exchange_keys() if k not in msg]
        assert not missing, (
            f"지원하는데 안내문에 없는 거래소: {missing}\n"
            f"안내문: {msg}"
        )


# ═══════════════════════════════════════════════════════════════════════════
# ★검사기 자신이 실제로 «잡는지» 증명한다★
# ═══════════════════════════════════════════════════════════════════════════
#
# 위 테스트들은 전부 통과했다(2026-09-15 기준 어댑터가 깨끗하다). 그런데 «통과만
# 하는 테스트» 는 아무것도 보장하지 않는다 — 검사기가 실은 아무것도 못 잡는데
# 조용히 초록불만 켜고 있을 수도 있다. 그래서 일부러 망가뜨린 어댑터를 먹여
# 세 가지 위반을 각각 잡아내는지 여기서 못박는다.
#
# 이 자기검사가 없으면, 나중에 누가 `_contract_problems` 를 잘못 고쳐 검사기가
# 무력해져도 전체 테스트는 계속 초록이다. 그게 가장 위험한 상태다.

class TestTheCheckerCatchesViolations:
    def test_catches_missing_method(self):
        class 메서드가빠진증권사(BrokerAdapter):
            pass

        problems = _contract_problems(메서드가빠진증권사, BrokerAdapter)
        assert problems, "메서드를 하나도 구현 안 했는데 검사기가 통과시켰다"
        assert any("buy()" in p for p in problems)

    def test_catches_missing_contract_param(self):
        class 인자가빠진증권사(BrokerAdapter):
            async def connect(self, app_key, app_secret, account_no): return True
            async def disconnect(self): pass
            async def get_balance(self): pass
            async def get_holdings(self): return []
            # ★order_type 이 빠졌다★ 엔진은 buy(code, qty, price, order_type) 로 부른다
            async def buy(self, code, qty, price): pass
            async def sell(self, code, qty, price, order_type="지정가"): pass
            async def modify_order(self, order_no, qty, price): pass
            async def cancel_order(self, order_no): pass
            async def get_quote(self, code): pass
            async def get_orderbook(self, code): return {}

        problems = _contract_problems(인자가빠진증권사, BrokerAdapter)
        assert any("order_type" in p for p in problems), (
            "규약 인자가 빠졌는데 검사기가 통과시켰다 — 실주문에서 TypeError 가 난다"
        )

    def test_catches_extra_param_without_default(self):
        class 기본값없는인자를더받는증권사(BrokerAdapter):
            async def connect(self, app_key, app_secret, account_no): return True
            async def disconnect(self): pass
            async def get_balance(self): pass
            async def get_holdings(self): return []
            # ★account_pw 에 기본값이 없다★ 엔진이 규약대로
            #   buy(code, qty, price, order_type) 로 부르면 «필수 인자 빠짐» 으로 터진다.
            #   기본값 있는 인자 뒤에는 기본값 없는 인자를 못 두므로(파이썬 문법),
            #   실제로 이 형태는 «키워드 전용» 으로 나타난다 — 그래서 그렇게 적었다.
            async def buy(self, code, qty, price, order_type="지정가", *, account_pw): pass
            async def sell(self, code, qty, price, order_type="지정가"): pass
            async def modify_order(self, order_no, qty, price): pass
            async def cancel_order(self, order_no): pass
            async def get_quote(self, code): pass
            async def get_orderbook(self, code): return {}

        problems = _contract_problems(기본값없는인자를더받는증권사, BrokerAdapter)
        assert any("account_pw" in p for p in problems)

    def test_accepts_extra_param_with_default(self):
        """증권사 «고유» 인자를 더 받는 것은 막지 않는다 — 기본값만 있으면 된다.

        실제로 한투(`credit` 신용거래)·DB(`org_branch_no` 원주문 지점)가 이렇게 돼
        있다. 이걸 위반으로 잡으면 멀쩡한 어댑터를 뜯게 되므로 여기서 못박는다.
        """
        class 고유인자를더받는증권사(BrokerAdapter):
            async def connect(self, app_key, app_secret, account_no): return True
            async def disconnect(self): pass
            async def get_balance(self): pass
            async def get_holdings(self): return []
            async def buy(self, code, qty, price, order_type="지정가", credit=False): pass
            async def sell(self, code, qty, price, order_type="지정가", credit=False): pass
            async def modify_order(self, order_no, qty, price, org_branch_no=""): pass
            async def cancel_order(self, order_no, org_branch_no=""): pass
            async def get_quote(self, code): pass
            async def get_orderbook(self, code): return {}

        assert _contract_problems(고유인자를더받는증권사, BrokerAdapter) == []
