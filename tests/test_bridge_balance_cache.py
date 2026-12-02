# -*- coding: utf-8 -*-
"""브리지 잔고 캐시 — 「주문가능금액」과 「추정예탁자산」이 같은 키를 다투지 않는다.

BACKLOG 조각 ㋿¹⁹⁵ᶠ′³ᶜ. 종전에는 opw00018 이 `_cache["balance"]` 를 통째로 갈아치우며
계좌 총액을 `deposit` 키에 앉혔고, 그 값이 PC 주문패널의 「매수가능 (예수금)」과
[100%] 수량 기준으로 나갔다.
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "broker_bridge"))

from balance_cache import (  # noqa: E402
    DEPOSIT_FIELD_ORDERABLE,
    merge_balance_snapshot,
    orderable_deposit,
)


class TestOrderableDeposit:
    def test_숫자를_읽는다(self):
        assert orderable_deposit("1234500") == 1234500

    def test_키움_영_패딩(self):
        assert orderable_deposit("000000001234500") == 1234500

    def test_공백을_턴다(self):
        assert orderable_deposit("  4200 ") == 4200

    def test_정말_0원은_0으로_읽는다(self):
        assert orderable_deposit("0") == 0

    def test_빈칸은_0이_아니라_모름이다(self):
        # ★핵심★ 「아직 안 왔다」를 0 으로 바꾸면 「매수가능 0원」이 사실이 된다.
        assert orderable_deposit("") is None
        assert orderable_deposit("   ") is None
        assert orderable_deposit(None) is None

    def test_숫자가_아니면_모름이다(self):
        assert orderable_deposit("N/A") is None

    def test_음수는_주문가능금액이_아니다(self):
        # 부호만 떼어 그럴듯한 숫자로 만들지 않는다.
        assert orderable_deposit("-500") is None


class TestMergeBalanceSnapshot:
    def _snapshot(self):
        return {
            "total_buy": 9_000_000,
            "total_eval": 10_000_000,
            "total_profit": 1_000_000,
            "total_profit_rate": 11.1,
            "estimated_assets": 10_050_000,
            "total_asset": 10_050_000,
            "holdings": [{"shcode": "005930", "qty": 10}],
        }

    def test_읽어둔_주문가능금액을_잃지_않는다(self):
        prev = {"deposit": 50_000, "deposit_field": DEPOSIT_FIELD_ORDERABLE}
        merged = merge_balance_snapshot(prev, self._snapshot())
        assert merged["deposit"] == 50_000
        assert merged["deposit_field"] == DEPOSIT_FIELD_ORDERABLE

    def test_추정예탁자산이_예수금_자리를_차지하지_않는다(self):
        # 이게 고객이 겪던 바로 그 일이다 — 현금 5만원인 계좌에 매수가능 1,005만원.
        prev = {"deposit": 50_000}
        merged = merge_balance_snapshot(prev, self._snapshot())
        assert merged["deposit"] != merged["estimated_assets"]
        assert merged["estimated_assets"] == 10_050_000

    def test_예수금을_한번도_못_읽었으면_키가_없다(self):
        merged = merge_balance_snapshot({}, self._snapshot())
        assert "deposit" not in merged
        assert "deposit_field" not in merged

    def test_종전_캐시가_없어도_터지지_않는다(self):
        merged = merge_balance_snapshot(None, self._snapshot())
        assert "deposit" not in merged
        assert merged["total_eval"] == 10_000_000

    def test_스냅샷이_실어보낸_deposit_은_버린다(self):
        # opw00018 은 「주문가능금액」을 읽지 않는다 — 이 TR 이 낸 값은 예수금이 아니다.
        snap = self._snapshot()
        snap["deposit"] = 10_050_000
        merged = merge_balance_snapshot({"deposit": 50_000}, snap)
        assert merged["deposit"] == 50_000

    def test_스냅샷의_deposit_은_종전값이_없으면_그냥_사라진다(self):
        snap = self._snapshot()
        snap["deposit"] = 10_050_000
        merged = merge_balance_snapshot({}, snap)
        assert "deposit" not in merged

    def test_합계와_보유목록은_새_스냅샷_그대로다(self):
        merged = merge_balance_snapshot({"deposit": 1}, self._snapshot())
        assert merged["total_buy"] == 9_000_000
        assert merged["holdings"] == [{"shcode": "005930", "qty": 10}]

    def test_종전_스냅샷의_다른_키는_들고가지_않는다(self):
        # 보유가 사라진 계좌에 옛 보유목록이 남으면 없는 보유를 그린다.
        prev = {"deposit": 1, "holdings": [{"shcode": "000660", "qty": 5}]}
        merged = merge_balance_snapshot(prev, self._snapshot())
        assert merged["holdings"] == [{"shcode": "005930", "qty": 10}]

    def test_None_예수금은_들고가지_않는다(self):
        merged = merge_balance_snapshot({"deposit": None}, self._snapshot())
        assert "deposit" not in merged

    def test_0원_예수금은_들고간다(self):
        # 정말 0원인 계좌 — 이건 읽은 값이다.
        merged = merge_balance_snapshot({"deposit": 0}, self._snapshot())
        assert merged["deposit"] == 0

    def test_원본_스냅샷을_바꾸지_않는다(self):
        snap = self._snapshot()
        merge_balance_snapshot({"deposit": 7}, snap)
        assert "deposit" not in snap
