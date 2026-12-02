"""분할 진행분이 목록 응답에 실리는가 — 조각 ᵈʳᵛ-ˢᵖˡⁱᵗᵗʳⁿ(2026-09-27).

★고치기 전에 있던 것(소스로 셌다 · 추측 0건)★ 엔진은 조각을 체결할 때마다
`split_buy_done`·`split_sell_done` 을 올리고 다음 조각 시각을 적는다
(`scheduled_strategy_engine._split_buy_tranche:3566` · `_split_sell_tranche:3764`).
텔레그램·체결기록에는 「분할매수 2/3번째 조각」이라고 **이미** 적고 있었다(`:3474`).
그런데 `_to_dict` 가 그 세 칸을 안 실어서 **화면은 읽을 수가 없었다** — 분할매수
3회로 걸어 둔 고객은 배지의 「분할매수 중」만 보고 몇 조각이 나갔는지 알 길이 없었다.
조각 사이는 휴장·연휴를 건너 며칠이다(`:4470`).
"""
from datetime import datetime, timezone


class _S:
    """안 쓰는 필드는 전부 None — 응답이 그 칸에 값을 지어내지 않는지도 같이 본다."""

    def __getattr__(self, k):
        return None

    id = 1
    user_id = 1
    instance_id = 1
    asset_class = "stock"
    symbol = "005930"
    symbol_name = "삼성전자"
    entry_condition_type = "market"
    entry_size_type = "amount"
    status = "entering"


class TestSplitProgressExposed:
    def test_done_counts_ride_along(self):
        """DB 에만 남고 응답에 없으면 화면은 여전히 못 적는다."""
        from app.api.routes.scheduled_strategy import _to_dict

        class S(_S):
            split_buy_count = 3
            split_buy_done = 2
            split_sell_count = 1
            split_sell_done = 0
            split_next_at = datetime(2026, 9, 28, 0, 30, tzinfo=timezone.utc)

        body = _to_dict(S())
        assert body["split_buy_done"] == 2
        assert body["split_sell_done"] == 0
        assert body["split_next_at"] == "2026-09-28T00:30:00+00:00"
        # 등록 횟수는 종전부터 실렸다 — 화면이 「2/3」을 적으려면 둘 다 있어야 한다.
        assert body["split_buy_count"] == 3

    def test_next_tranche_time_is_none_not_a_guess(self):
        """마지막 조각까지 끝났거나 아직 안 정해졌으면 비어 있어야 한다(§178)."""
        from app.api.routes.scheduled_strategy import _to_dict

        body = _to_dict(_S())
        assert body["split_next_at"] is None

    def test_old_rows_read_as_zero_not_none(self):
        """컬럼 추가 이전 행도 정수로 읽힌다 — 화면은 `count<=1` 이면 안 적는다."""
        from app.api.routes.scheduled_strategy import _to_dict

        body = _to_dict(_S())
        assert body["split_buy_done"] == 0
        assert body["split_sell_done"] == 0
