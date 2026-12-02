"""S12 조건검색식 테스트 — condition_engine(규칙 평가) + condition_search(API CRUD/scan)

주의(§178): 아래 합성 캔들은 '규칙 평가기'의 단위 테스트 입력일 뿐 고객 노출 데이터가
아니다. 실서비스 스캔은 condition_engine 이 실데이터(업비트/FDR)만 사용한다.
네트워크 의존을 없애기 위해 스캔 테스트는 캔들 공급 함수만 monkeypatch 한다.
"""
import time

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.ai import condition_engine, signal_scanner


# ═════════════════════════════════════════════════════════════════════════════
# 1) condition_engine — 규칙 평가기 단위 테스트
# ═════════════════════════════════════════════════════════════════════════════
def _flat_candles(n=60, price=100.0, vol=1000.0):
    return [price] * n, [vol] * n


class TestValidateRules:
    def test_valid_rules_ok(self):
        rules = [{"indicator": "rsi", "op": "<", "value": 30, "params": {"period": 14}}]
        assert condition_engine.validate_rules(rules) == []

    def test_empty_rules_rejected(self):
        assert condition_engine.validate_rules([]) != []
        assert condition_engine.validate_rules(None) != []

    def test_unknown_indicator_rejected(self):
        errs = condition_engine.validate_rules(
            [{"indicator": "hoge", "op": "<", "value": 1, "params": {}}]
        )
        assert any("지표" in e for e in errs)

    def test_unknown_op_rejected(self):
        errs = condition_engine.validate_rules(
            [{"indicator": "rsi", "op": "!=", "value": 1, "params": {}}]
        )
        assert any("연산자" in e for e in errs)

    def test_non_numeric_value_rejected(self):
        errs = condition_engine.validate_rules(
            [{"indicator": "rsi", "op": "<", "value": "삼십", "params": {}}]
        )
        assert any("value" in e for e in errs)

    def test_presets_are_all_valid(self):
        """프리셋 5종 시드 — 전부 유효한 규칙이어야 한다."""
        assert len(condition_engine.PRESETS) == 5
        keys = {p["key"] for p in condition_engine.PRESETS}
        assert keys == {
            "rsi_oversold_rebound", "golden_cross_volume", "bb_lower_touch",
            "macd_cross_up", "volume_surge_momentum",
        }
        for p in condition_engine.PRESETS:
            assert condition_engine.validate_rules(p["rules"]) == [], p["key"]
            assert p.get("universe", "all") in condition_engine.VALID_UNIVERSES


class TestEvaluateRule:
    def test_price_less_than(self):
        closes, vols = _flat_candles(price=100.0)
        ok, latest = condition_engine.evaluate_rule(
            {"indicator": "price", "op": "<", "value": 150, "params": {}}, closes, vols
        )
        assert ok is True and latest == 100.0

    def test_price_greater_than_false(self):
        closes, vols = _flat_candles(price=100.0)
        ok, _ = condition_engine.evaluate_rule(
            {"indicator": "price", "op": ">", "value": 150, "params": {}}, closes, vols
        )
        assert ok is False

    def test_rsi_oversold_on_downtrend(self):
        # 지속 하락 → RSI ≈ 0 → RSI < 30 충족
        closes = [200.0 - i for i in range(60)]
        vols = [1000.0] * 60
        ok, latest = condition_engine.evaluate_rule(
            {"indicator": "rsi", "op": "<", "value": 30, "params": {"period": 14}}, closes, vols
        )
        assert ok is True
        assert latest is not None and latest < 30

    def test_ma_cross_up_golden_cross(self):
        # 횡보 → 눌림 → 마지막 봉 급반등: MA5-MA20 이 직전봉 음수 → 최신봉 양수 (상향돌파)
        # 직전봉: MA5=90, MA20=97.5 → diff=-7.5 / 최신봉: MA5=100, MA20=99.5 → diff=+0.5
        closes = [100.0] * 54 + [90.0] * 5 + [140.0]
        vols = [1000.0] * len(closes)
        ok, latest = condition_engine.evaluate_rule(
            {"indicator": "ma_cross", "op": "cross_up", "value": 0,
             "params": {"fast": 5, "slow": 20}}, closes, vols
        )
        assert ok is True
        assert latest is not None and latest > 0

    def test_cross_up_requires_actual_cross(self):
        # 처음부터 계속 위(정배열 유지)면 '돌파'가 아니므로 미충족
        closes = [100.0 + i for i in range(60)]
        vols = [1000.0] * 60
        ok, _ = condition_engine.evaluate_rule(
            {"indicator": "ma_cross", "op": "cross_up", "value": 0,
             "params": {"fast": 5, "slow": 20}}, closes, vols
        )
        assert ok is False

    def test_volume_surge(self):
        vols = [1000.0] * 59 + [3500.0]  # 마지막 날 평균 대비 3.5배
        closes = [100.0] * 60
        ok, latest = condition_engine.evaluate_rule(
            {"indicator": "volume_surge", "op": ">=", "value": 3, "params": {"base": 20}},
            closes, vols,
        )
        assert ok is True
        assert latest == pytest.approx(3.5)

    def test_change_rate(self):
        closes = [100.0] * 59 + [105.0]  # 전일比 +5%
        vols = [1000.0] * 60
        ok, latest = condition_engine.evaluate_rule(
            {"indicator": "change_rate", "op": ">=", "value": 0, "params": {}}, closes, vols
        )
        assert ok is True and latest == pytest.approx(5.0)
        ok2, _ = condition_engine.evaluate_rule(
            {"indicator": "change_rate", "op": "<=", "value": 15, "params": {}}, closes, vols
        )
        assert ok2 is True

    def test_insufficient_data_returns_none(self):
        # 데이터 부족 시 (None, None) — 정직 제외 신호
        ok, latest = condition_engine.evaluate_rule(
            {"indicator": "rsi", "op": "<", "value": 30, "params": {"period": 14}},
            [100.0] * 5, [1000.0] * 5,
        )
        assert ok is None and latest is None


class TestEvaluateSymbol:
    def test_and_combination_all_must_match(self):
        closes = [200.0 - i for i in range(60)]  # 하락 → RSI 과매도 충족
        vols = [1000.0] * 60
        rules = [
            {"indicator": "rsi", "op": "<", "value": 30, "params": {"period": 14}},
            {"indicator": "price", "op": ">", "value": 1000, "params": {}},  # 미충족
        ]
        r = condition_engine.evaluate_symbol(rules, closes, vols)
        assert r is not None and r["matched"] is False
        # 근거값은 전 규칙에 대해 채워진다
        assert "rsi" in r["evidence"] and "price" in r["evidence"]

    def test_matched_with_evidence(self):
        closes = [200.0 - i for i in range(60)]
        vols = [1000.0] * 60
        rules = [{"indicator": "rsi", "op": "<", "value": 30, "params": {"period": 14}}]
        r = condition_engine.evaluate_symbol(rules, closes, vols)
        assert r is not None and r["matched"] is True
        assert r["evidence"]["rsi"] < 30

    def test_short_data_excluded_honestly(self):
        # 21봉 미만 → None (§178 정직 제외)
        rules = [{"indicator": "price", "op": ">", "value": 0, "params": {}}]
        assert condition_engine.evaluate_symbol(rules, [100.0] * 20, [1.0] * 20) is None

    def test_duplicate_indicator_evidence_keys(self):
        closes = [100.0] * 59 + [105.0]
        vols = [1000.0] * 60
        rules = [
            {"indicator": "change_rate", "op": ">=", "value": 0, "params": {}},
            {"indicator": "change_rate", "op": "<=", "value": 15, "params": {}},
        ]
        r = condition_engine.evaluate_symbol(rules, closes, vols)
        assert r is not None and r["matched"] is True
        assert "change_rate" in r["evidence"] and "change_rate#2" in r["evidence"]


class TestScan:
    @pytest.mark.asyncio
    async def test_scan_uses_candles_and_excludes_short(self, monkeypatch):
        async def fake_candles(universe="all", force=False):
            return [
                # 하락 종목 → RSI<30 충족
                {"code": "005930", "name": "삼성전자", "asset": "stock",
                 "closes": [200.0 - i for i in range(60)], "volumes": [1000.0] * 60},
                # 상승 종목 → RSI<30 미충족
                {"code": "000660", "name": "SK하이닉스", "asset": "stock",
                 "closes": [100.0 + i for i in range(60)], "volumes": [1000.0] * 60},
                # 데이터 부족 종목 → 정직 제외
                {"code": "999999", "name": "데이터부족", "asset": "stock",
                 "closes": [100.0] * 10, "volumes": [1.0] * 10},
            ]

        monkeypatch.setattr(condition_engine, "get_universe_candles", fake_candles)
        rules = [{"indicator": "rsi", "op": "<", "value": 30, "params": {"period": 14}}]
        result = await condition_engine.scan(rules, universe="stock")
        assert result["scanned"] == 3
        assert result["excluded"] == 1
        assert result["matched"] == 1
        assert result["items"][0]["code"] == "005930"
        assert result["items"][0]["price"] == pytest.approx(200.0 - 59)
        assert "rsi" in result["items"][0]["evidence"]
        # §178 고지 + tz-aware UTC 타임스탬프
        assert "매수추천이 아닙니다" in result["notice"]
        assert "+00:00" in result["generated_at"]

    @pytest.mark.asyncio
    async def test_코인을_훑은_스캔은_어느_거래소_일봉인지_에코한다(self, monkeypatch):
        """§178 — 조건검색의 코인 일봉은 업비트 한 곳 고정이다(`_fetch_coin_candles`).

        화면이 그 상수를 베껴 적으면 소스가 바뀌는 날 화면만 거짓이 된다.
        **서버가 말하게** 하고, 화면은 에코된 값만 쓴다.
        """
        async def fake_candles(universe="all", force=False):
            return [
                {"code": "KRW-BTC", "name": "비트코인", "asset": "coin",
                 "closes": [200.0 - i for i in range(60)], "volumes": [1000.0] * 60},
            ]

        monkeypatch.setattr(condition_engine, "get_universe_candles", fake_candles)
        rules = [{"indicator": "rsi", "op": "<", "value": 30, "params": {"period": 14}}]
        result = await condition_engine.scan(rules, universe="coin")
        assert result["coin_exchange"] == condition_engine.COIN_CANDLE_EXCHANGE
        assert result["coin_exchange"] == "upbit"

    @pytest.mark.asyncio
    async def test_국내주식만_훑은_스캔에는_거래소를_적지_않는다(self, monkeypatch):
        """코인을 한 종목도 안 훑었으면 「업비트」를 붙이는 것이 거짓이다."""
        async def fake_candles(universe="all", force=False):
            return [
                {"code": "005930", "name": "삼성전자", "asset": "stock",
                 "closes": [200.0 - i for i in range(60)], "volumes": [1000.0] * 60},
            ]

        monkeypatch.setattr(condition_engine, "get_universe_candles", fake_candles)
        rules = [{"indicator": "rsi", "op": "<", "value": 30, "params": {"period": 14}}]
        result = await condition_engine.scan(rules, universe="stock")
        assert "coin_exchange" not in result

    @pytest.mark.asyncio
    async def test_코인이_데이터부족으로_전부_제외돼도_거래소는_에코한다(self, monkeypatch):
        """제외된 것도 **업비트에 물어서** 제외된 것이다 — 그 자리가 가장 필요한 회차다."""
        async def fake_candles(universe="all", force=False):
            return [
                {"code": "KRW-BTC", "name": "비트코인", "asset": "coin",
                 "closes": [100.0] * 10, "volumes": [1.0] * 10},
            ]

        monkeypatch.setattr(condition_engine, "get_universe_candles", fake_candles)
        rules = [{"indicator": "rsi", "op": "<", "value": 30, "params": {"period": 14}}]
        result = await condition_engine.scan(rules, universe="coin")
        assert result["excluded"] == 1 and result["matched"] == 0
        assert result["coin_exchange"] == "upbit"

    @pytest.mark.asyncio
    async def test_scan_invalid_rules_raises(self):
        with pytest.raises(ValueError):
            await condition_engine.scan(
                [{"indicator": "nope", "op": "<", "value": 1, "params": {}}]
            )

    @pytest.mark.asyncio
    async def test_scan_invalid_universe_raises(self):
        with pytest.raises(ValueError):
            await condition_engine.scan(
                [{"indicator": "price", "op": ">", "value": 0, "params": {}}],
                universe="mars",
            )


class TestStockUniverse:
    """국내주식 유니버스가 고정 40종목이 아니라 **당일 거래대금 상위**여야 한다."""

    def test_fdr_실패시_고정목록으로_되돌아간다(self, monkeypatch):
        """§178 — 목록을 못 받으면 지어내지 않고 기존 고정 유니버스로 정직 폴백."""
        import builtins

        real_import = builtins.__import__

        def boom(name, *a, **k):
            if name == "FinanceDataReader":
                raise RuntimeError("네트워크 없음")
            return real_import(name, *a, **k)

        monkeypatch.setattr(builtins, "__import__", boom)
        rows, source = condition_engine._build_stock_universe_sync()
        assert source == "fixed"
        # 넓히려다 좁히면 안 된다 — 기존 40종목은 그대로 남는다.
        assert len(rows) == signal_scanner.STOCK_UNIVERSE_SIZE
        assert ("005930", "삼성전자") in rows

    def test_예산초과분은_다음_스캔에서_이어받는다(self, monkeypatch):
        """예산 안에 못 받은 종목을 매번 처음부터 받으면 유니버스가 영영 안 찬다."""
        import asyncio

        uni = [(f"{i:06d}", f"종목{i}") for i in range(5)]
        fetched: list = []

        async def fake_universe():
            return uni, "krx_amount"

        def fake_fetch(code, name):
            fetched.append(code)
            # 000003 은 계속 실패하는 종목 — 매번 다시 시도되지만 결과에는 없다.
            if code == "000003":
                return None
            return {"code": code, "name": name, "asset": "stock",
                    "closes": [1.0] * 60, "volumes": [1.0] * 60}

        monkeypatch.setattr(condition_engine, "_stock_universe", fake_universe)
        monkeypatch.setattr(condition_engine, "_fetch_stock_candles_sync", fake_fetch)
        condition_engine._stock_bar_cache.clear()

        async def run():
            return await condition_engine._fetch_all_stock_candles(),                    await condition_engine._fetch_all_stock_candles()

        first, second = asyncio.run(run())
        assert [r["code"] for r in first] == ["000000", "000001", "000002", "000004"]
        assert first == second                      # 결과는 같고
        assert fetched.count("000000") == 1         # 받아 둔 종목은 다시 안 받는다
        assert fetched.count("000003") == 2         # 못 받은 종목만 다시 시도
        # 유니버스를 다 못 채웠으므로 '부분' 이라고 정직하게 표시된다
        assert condition_engine._stock_partial["v"] is True
        condition_engine._stock_bar_cache.clear()

    def test_부분수집이면_긴_캐시로_굳히지_않는다(self, monkeypatch):
        """반쪽 목록을 10분간 붙들면 고객이 그동안 좁은 유니버스만 본다."""
        import asyncio

        async def fake_stock():
            condition_engine._stock_partial["v"] = True
            return [{"code": "005930", "name": "삼성전자", "asset": "stock",
                     "closes": [1.0] * 60, "volumes": [1.0] * 60}]

        monkeypatch.setattr(condition_engine, "_fetch_all_stock_candles", fake_stock)
        condition_engine._candle_cache["stock"] = {"ts": 0.0, "data": None}
        asyncio.run(condition_engine.get_universe_candles("stock"))
        assert condition_engine._candle_cache["stock"]["ttl"] == condition_engine.CACHE_TTL
        condition_engine._candle_cache["stock"] = {"ts": 0.0, "data": None}
        condition_engine._stock_partial["v"] = False


class TestCustomSymbolAssets:
    """지정 종목 스캔 — 자산군 판정과 '빠진 종목' 정직 보고."""

    def test_해외주식_티커가_지원으로_판정된다(self):
        """국내주식과 같은 FDR 소스라 AAPL·TSLA 도 훑을 수 있다."""
        assert condition_engine.classify_symbol("AAPL") == "us_stock"
        assert condition_engine.classify_symbol("tsla") == "us_stock"
        assert condition_engine.classify_symbol("005930") == "stock"
        assert condition_engine.classify_symbol("KRW-BTC") == "coin"
        # 소스가 없는 것은 여전히 없다고 말한다 — 있는 척 훑지 않는다(§178).
        assert condition_engine.classify_symbol("BTC/USDT") is None
        assert condition_engine.classify_symbol("BTC/USDT:USDT") is None
        assert condition_engine.classify_symbol("BRK.B") is None

    def test_일봉을_못_받은_종목은_조용히_사라지지_않는다(self, monkeypatch):
        """'지원함' 으로 판정해 놓고 못 받으면 어느 종목인지 고객이 알 길이 없다."""
        import asyncio

        def fake_fetch(code, name, asset="stock"):
            if code == "ZZZZZ":
                return None              # 티커는 맞는 모양인데 상장 종목이 아니다
            return {"code": code, "name": name, "asset": asset,
                    "closes": [1.0] * 60, "volumes": [1.0] * 60}

        async def no_coin(items, force=False):
            return {}

        monkeypatch.setattr(condition_engine, "_fetch_stock_candles_sync", fake_fetch)
        monkeypatch.setattr(condition_engine, "_custom_coin_candles", no_coin)
        condition_engine._stock_bar_cache.clear()
        condition_engine._stock_draining.clear()

        rows, unsupported = asyncio.run(condition_engine.get_symbol_candles([
            {"code": "005930", "name": "삼성전자"},
            {"code": "AAPL", "name": "애플"},
            {"code": "ZZZZZ", "name": "없는티커"},
            {"code": "BTC/USDT", "name": "비트코인"},
        ]))
        assert [r["code"] for r in rows] == ["005930", "AAPL"]
        # 해외주식은 국내주식과 섞이지 않는다 — 화면이 둘을 구분해 말할 수 있어야 한다.
        assert {r["code"]: r["asset"] for r in rows} == {"005930": "stock", "AAPL": "us_stock"}
        skipped = {u["code"]: u["reason"] for u in unsupported}
        assert set(skipped) == {"ZZZZZ", "BTC/USDT"}
        assert "일봉을 받지 못했습니다" in skipped["ZZZZZ"]
        assert "소스가 없는" in skipped["BTC/USDT"]
        condition_engine._stock_bar_cache.clear()


class TestCoinPrefetch:
    """예산에 걸려 빠진 코인을 배경에서 마저 받아 두는가 (첫 스캔 51종목 문제)."""

    def _setup(self, monkeypatch, universe, slow, chunk=None):
        """slow 에 든 마켓은 첫 시도만 느리다(예산 초과 재현) — 재시도는 즉시."""
        import asyncio

        attempts: dict = {}
        frontiers: list = []

        async def fake_universe(client, limit=None):
            return [{"market": m, "name": m} for m in universe]

        async def fake_fetch(client, market, name):
            attempts[market] = attempts.get(market, 0) + 1
            frontiers.append(condition_engine._coin_gate["next"] - time.monotonic())
            if market in slow and attempts[market] == 1:
                await asyncio.sleep(5)          # 예산 안에 절대 못 들어온다
            if market == "KRW-DEAD":
                return None                     # 상장 60일 미만 — 받아도 안 되는 종목
            return {"code": market, "name": name, "asset": "coin",
                    "closes": [1.0] * 60, "volumes": [1.0] * 60}

        monkeypatch.setattr(signal_scanner, "_coin_universe", fake_universe)
        monkeypatch.setattr(condition_engine, "_fetch_coin_candles", fake_fetch)
        monkeypatch.setattr(condition_engine, "COIN_FETCH_BUDGET", 0.2)
        if chunk is not None:
            monkeypatch.setattr(condition_engine, "COIN_PREFETCH_CHUNK", chunk)
        condition_engine._coin_bar_cache.clear()
        condition_engine._coin_prefetch["running"] = False
        condition_engine._coin_gate["next"] = 0.0
        condition_engine._candle_cache["coin"] = {"ts": 0.0, "data": None}
        return attempts, frontiers

    def test_예산에_걸린_종목을_배경에서_마저_받는다(self, monkeypatch):
        """첫 스캔이 반쪽이어도 두 번째 스캔은 전 종목이어야 한다."""
        import asyncio

        uni = [f"KRW-{i:02d}" for i in range(6)]
        attempts, _ = self._setup(monkeypatch, uni, slow=set(uni[2:]))

        async def run():
            first = await condition_engine._fetch_all_coin_candles()
            for _ in range(300):                # 배경 예열이 캐시를 채울 때까지
                await asyncio.sleep(0.02)
                if len(condition_engine._coin_bar_cache) == len(uni):
                    break
            second = await condition_engine._fetch_all_coin_candles()
            return first, second

        first, second = asyncio.run(run())
        assert [r["code"] for r in first] == uni[:2]      # 예산 안에 온 것만
        assert [r["code"] for r in second] == uni          # 배경 예열 뒤엔 전 종목
        assert attempts[uni[0]] == 1                       # 받아 둔 것은 다시 안 받는다
        condition_engine._coin_bar_cache.clear()
        condition_engine._candle_cache["coin"] = {"ts": 0.0, "data": None}

    def test_예열이_끝나면_반쪽_캐시를_턴다(self, monkeypatch):
        """반쪽 목록이 60초 살아 있으면 채워 놓고도 좁은 결과를 계속 돌려준다."""
        import asyncio

        uni = [f"KRW-{i:02d}" for i in range(6)]
        self._setup(monkeypatch, uni, slow=set(uni[2:]))

        async def run():
            await condition_engine.get_universe_candles("coin")
            assert condition_engine._candle_cache["coin"]["data"] is not None
            for _ in range(300):
                await asyncio.sleep(0.02)
                if condition_engine._candle_cache["coin"]["data"] is None:
                    return True
            return False

        assert asyncio.run(run()) is True
        condition_engine._coin_bar_cache.clear()
        condition_engine._candle_cache["coin"] = {"ts": 0.0, "data": None}

    def test_예산이_남았으면_예열하지_않는다(self, monkeypatch):
        """받아도 안 되는 종목(상장 60일 미만)에 배경 요청을 낭비하면 안 된다."""
        import asyncio

        uni = ["KRW-00", "KRW-DEAD"]
        attempts, _ = self._setup(monkeypatch, uni, slow=set())
        spawned: list = []
        monkeypatch.setattr(
            condition_engine, "_prefetch_coin_candles",
            lambda markets: spawned.append(markets) or _noop(),
        )

        async def run():
            await condition_engine._fetch_all_coin_candles()
            await asyncio.sleep(0.1)

        asyncio.run(run())
        assert spawned == []
        assert attempts["KRW-DEAD"] == 1
        condition_engine._coin_bar_cache.clear()
        condition_engine._candle_cache["coin"] = {"ts": 0.0, "data": None}

    def test_예열이_게이트를_통째로_예약하지_않는다(self, monkeypatch):
        """한꺼번에 예약하면 그 사이 들어온 고객 스캔이 굶는다(3f4ae523 의 함정)."""
        import asyncio

        uni = [f"KRW-{i:02d}" for i in range(40)]
        _, frontiers = self._setup(monkeypatch, uni, slow=set(uni[1:]), chunk=8)

        async def run():
            await condition_engine._fetch_all_coin_candles()
            for _ in range(400):
                await asyncio.sleep(0.02)
                if len(condition_engine._coin_bar_cache) == len(uni):
                    break

        asyncio.run(run())
        # 예열 구간(첫 스캔 이후)의 frontier 는 CHUNK/RPS 를 크게 넘지 않는다.
        tail = frontiers[len(uni):]
        limit = condition_engine.COIN_PREFETCH_CHUNK / condition_engine.COIN_RPS + 0.5
        assert tail, "배경 예열이 아예 돌지 않았다"
        assert max(tail) < limit, f"게이트 frontier {max(tail):.2f}s > {limit:.2f}s"
        condition_engine._coin_bar_cache.clear()
        condition_engine._candle_cache["coin"] = {"ts": 0.0, "data": None}


async def _noop():
    return None


def test_candle_cache_60s(monkeypatch):
    """60초 캐시 — 두 번째 호출은 외부 fetch 를 하지 않아야 한다."""
    import asyncio

    calls = {"n": 0}

    async def fake_fetch():
        calls["n"] += 1
        return [{"code": "KRW-BTC", "name": "비트코인", "asset": "coin",
                 "closes": [1.0] * 60, "volumes": [1.0] * 60}]

    monkeypatch.setattr(condition_engine, "_fetch_all_coin_candles", fake_fetch)
    # 캐시 초기화
    condition_engine._candle_cache["coin"] = {"ts": 0.0, "data": None}

    async def run():
        a = await condition_engine.get_universe_candles("coin")
        b = await condition_engine.get_universe_candles("coin")
        return a, b

    a, b = asyncio.run(run())
    assert calls["n"] == 1  # 두 번째는 캐시 히트
    assert a == b
    # 정리 — 다른 테스트 오염 방지
    condition_engine._candle_cache["coin"] = {"ts": 0.0, "data": None}


# ═════════════════════════════════════════════════════════════════════════════
# 2) condition_search API — 격리 앱 + in-memory SQLite (실 CRUD)
# ═════════════════════════════════════════════════════════════════════════════
from app.db.database import Base, get_db  # noqa: E402
from app.api.deps import get_current_user  # noqa: E402
from app.models.models import User  # noqa: E402  (users 테이블 metadata 등록)
from app.models.condition_models import UserCondition  # noqa: E402
from app.api.routes.condition_search import router as condition_router  # noqa: E402


@pytest.fixture()
def api_ctx():
    """격리 FastAPI 앱 + in-memory SQLite + 사용자 2명(소유권 검증용)."""
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    TestSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    session = TestSession()
    u1 = User(username="cond_user1", email="c1@test.local", hashed_password="x", is_active=True)
    u2 = User(username="cond_user2", email="c2@test.local", hashed_password="x", is_active=True)
    session.add_all([u1, u2])
    session.commit()
    session.refresh(u1)
    session.refresh(u2)

    app = FastAPI()
    app.include_router(condition_router)

    def _get_db():
        db = TestSession()
        try:
            yield db
        finally:
            db.close()

    current = {"user": u1}
    app.dependency_overrides[get_db] = _get_db
    app.dependency_overrides[get_current_user] = lambda: current["user"]

    client = TestClient(app)
    yield {"client": client, "u1": u1, "u2": u2, "current": current}
    session.close()


VALID_RULES = [{"indicator": "rsi", "op": "<", "value": 30, "params": {"period": 14}}]


class TestConditionCrud:
    def test_list_includes_5_presets(self, api_ctx):
        r = api_ctx["client"].get("/api/condition")
        assert r.status_code == 200
        body = r.json()
        assert len(body["presets"]) == 5
        assert all(p["is_preset"] is True for p in body["presets"])
        assert body["items"] == []
        assert "매수추천이 아닙니다" in body["notice"]

    def test_create_and_list(self, api_ctx):
        c = api_ctx["client"]
        r = c.post("/api/condition", json={"name": "내 RSI 조건", "rules": VALID_RULES, "universe": "stock"})
        assert r.status_code == 200, r.text
        created = r.json()
        assert created["name"] == "내 RSI 조건"
        assert created["is_preset"] is False
        r2 = c.get("/api/condition")
        assert [i["id"] for i in r2.json()["items"]] == [created["id"]]

    def test_create_invalid_rules_400(self, api_ctx):
        r = api_ctx["client"].post(
            "/api/condition",
            json={"name": "bad", "rules": [{"indicator": "x", "op": "<", "value": 1, "params": {}}]},
        )
        assert r.status_code == 400

    def test_create_invalid_universe_400(self, api_ctx):
        r = api_ctx["client"].post(
            "/api/condition", json={"name": "bad", "rules": VALID_RULES, "universe": "mars"}
        )
        assert r.status_code == 400

    def test_clone_preset(self, api_ctx):
        """프리셋 복제 — source_preset 기록 + 복제본만 편집 가능."""
        c = api_ctx["client"]
        preset = c.get("/api/condition").json()["presets"][0]
        r = c.post("/api/condition", json={
            "name": f"{preset['name']} (복제)",
            "rules": preset["rules"],
            "universe": preset["universe"],
            "source_preset": preset["key"],
        })
        assert r.status_code == 200, r.text
        assert r.json()["source_preset"] == preset["key"]

    def test_clone_unknown_preset_400(self, api_ctx):
        r = api_ctx["client"].post("/api/condition", json={
            "name": "x", "rules": VALID_RULES, "source_preset": "no_such_preset",
        })
        assert r.status_code == 400

    def test_update_own(self, api_ctx):
        c = api_ctx["client"]
        cid = c.post("/api/condition", json={"name": "a", "rules": VALID_RULES}).json()["id"]
        r = c.put(f"/api/condition/{cid}", json={"name": "b", "universe": "coin"})
        assert r.status_code == 200
        assert r.json()["name"] == "b"
        assert r.json()["universe"] == "coin"

    def test_delete_own(self, api_ctx):
        c = api_ctx["client"]
        cid = c.post("/api/condition", json={"name": "a", "rules": VALID_RULES}).json()["id"]
        assert c.delete(f"/api/condition/{cid}").status_code == 200
        assert c.get("/api/condition").json()["items"] == []

    def test_ownership_filter_blocks_other_user(self, api_ctx):
        """소유권 필터 — 타인 조건식 수정/삭제/스캔 404 (broker_auth 패턴)."""
        c = api_ctx["client"]
        cid = c.post("/api/condition", json={"name": "u1의 조건", "rules": VALID_RULES}).json()["id"]
        api_ctx["current"]["user"] = api_ctx["u2"]  # 사용자 전환
        assert c.get("/api/condition").json()["items"] == []           # 목록에서 안 보임
        assert c.put(f"/api/condition/{cid}", json={"name": "탈취"}).status_code == 404
        assert c.delete(f"/api/condition/{cid}").status_code == 404
        assert c.post("/api/condition/scan", json={"condition_id": cid}).status_code == 404

    def test_preset_not_mutable(self, api_ctx):
        """프리셋은 DB 행이 아니므로 PUT/DELETE 경로로 수정 불가(읽기전용 원본)."""
        c = api_ctx["client"]
        # 정수 id 가 아니면 422, DB 에 없는 정수면 404 — 어느 쪽이든 수정 불가
        assert c.put("/api/condition/999999", json={"name": "x"}).status_code == 404
        assert c.delete("/api/condition/999999").status_code == 404


class TestScanApi:
    @pytest.fixture(autouse=True)
    def _mock_candles(self, monkeypatch):
        async def fake_candles(universe="all", force=False):
            return [
                {"code": "005930", "name": "삼성전자", "asset": "stock",
                 "closes": [200.0 - i for i in range(60)], "volumes": [1000.0] * 60},
                {"code": "KRW-BTC", "name": "비트코인", "asset": "coin",
                 "closes": [100.0 + i for i in range(60)], "volumes": [1000.0] * 60},
            ]

        monkeypatch.setattr(condition_engine, "get_universe_candles", fake_candles)

    def test_scan_adhoc_rules(self, api_ctx):
        r = api_ctx["client"].post("/api/condition/scan", json={"rules": VALID_RULES})
        assert r.status_code == 200, r.text
        body = r.json()
        assert body["matched"] == 1
        assert body["items"][0]["code"] == "005930"
        assert body["source"]["type"] == "adhoc"
        assert "매수추천이 아닙니다" in body["notice"]

    def test_scan_saved_condition(self, api_ctx):
        c = api_ctx["client"]
        cid = c.post("/api/condition", json={"name": "s", "rules": VALID_RULES}).json()["id"]
        r = c.post("/api/condition/scan", json={"condition_id": cid})
        assert r.status_code == 200
        assert r.json()["source"] == {"type": "user", "id": cid, "name": "s"}

    def test_scan_preset(self, api_ctx):
        r = api_ctx["client"].post("/api/condition/scan", json={"preset_key": "macd_cross_up"})
        assert r.status_code == 200
        assert r.json()["source"]["type"] == "preset"

    def test_scan_unknown_preset_404(self, api_ctx):
        r = api_ctx["client"].post("/api/condition/scan", json={"preset_key": "nope"})
        assert r.status_code == 404

    def test_scan_without_target_400(self, api_ctx):
        r = api_ctx["client"].post("/api/condition/scan", json={})
        assert r.status_code == 400


# ═════════════════════════════════════════════════════════════════════════════
# 3) 통합 — main.py 라우터/모델 등록 체인
# ═════════════════════════════════════════════════════════════════════════════
def test_main_registers_condition_router_and_table():
    """main import 시 /api/condition 라우트와 user_conditions 테이블이 등록돼야 한다."""
    import main as main_module

    paths = {getattr(r, "path", None) for r in main_module.app.routes}
    assert "/api/condition" in paths
    assert "/api/condition/scan" in paths
    assert "user_conditions" in Base.metadata.tables  # create_all 대상 등록 확인
