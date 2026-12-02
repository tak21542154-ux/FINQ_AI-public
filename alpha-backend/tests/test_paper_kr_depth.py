"""국내주식 모의투자 호가 연동 — 시장가가 현재가에 정확히 체결되던 문제.

★무엇이 문제였나★ 국내주식은 호가창 없이 **현재가 단일가**로만 체결됐다
(`fill_model='last_price'`). 코인은 업비트 30호가를 실제로 소진하며 체결되는데
국내만 그렇지 못했다. 시장가가 현재가에 정확히 체결되면 **모의가 실전보다
유리해진다** — 실제로는 호가를 소진하며 불리하게 체결된다.

★네트워크를 타지 않는다★ 전부 monkeypatch 로 KIS 응답을 대신한다. 실제 KIS 를
부르면 토큰 제한(1분 1회)에 걸려 다른 검증이 오진된다.
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest

from app.services import paper_market as pm

pytestmark = pytest.mark.real_market_hours

KST = timezone(timedelta(hours=9))
CODE = "005930"
CLOSED = datetime(2026, 8, 24, 6, 54, tzinfo=KST)
OPEN = datetime(2026, 8, 24, 10, 0, tzinfo=KST)

BOOK = {
    "asks": [{"price": 281_600.0, "qty": 10}, {"price": 281_700.0, "qty": 20}],
    "bids": [{"price": 281_500.0, "qty": 15}, {"price": 281_400.0, "qty": 30}],
    "available": True,
    "notice": "KIS 실시간 10호가",
}


@pytest.fixture(autouse=True)
def clear_cache():
    """★캐시를 비우고 시작한다★ 3초 TTL 이라 앞 테스트가 남긴 값이 그대로
    다음 테스트에 흘러들어 '조회 안 함' 이 통과처럼 보인다."""
    pm._depth_cache.clear()
    yield
    pm._depth_cache.clear()


def freeze(monkeypatch, when):
    from app.services import market_hours as mh
    real = mh._kr_session
    monkeypatch.setattr(mh, "is_open",
                        lambda m, now=None: real((now or when).astimezone(KST)).is_open)


def fake_fetch(monkeypatch, result, calls: list):
    import app.adapters.hantu_broker as hb

    def _f(symbol):
        calls.append(symbol)
        return result
    monkeypatch.setattr(hb, "fetch_orderbook", _f)


class TestDepthGating:
    def test_not_fetched_while_closed(self, monkeypatch):
        """장외에는 KIS 를 두드리지 않는다 — 호가가 전 단계 0 으로 온다."""
        freeze(monkeypatch, CLOSED)
        calls: list = []
        fake_fetch(monkeypatch, BOOK, calls)
        assert pm._kis_depth(CODE) is None
        assert calls == []

    def test_fetched_while_open(self, monkeypatch):
        freeze(monkeypatch, OPEN)
        calls: list = []
        fake_fetch(monkeypatch, BOOK, calls)
        assert pm._kis_depth(CODE) == BOOK
        assert calls == [CODE]

    def test_cached_within_ttl(self, monkeypatch):
        """★캐시가 없으면 KIS 초당 제한에 바로 걸린다★ 스냅샷은 시세 폴링과
        주문마다 불린다."""
        freeze(monkeypatch, OPEN)
        calls: list = []
        fake_fetch(monkeypatch, BOOK, calls)
        for _ in range(5):
            pm._kis_depth(CODE)
        assert calls == [CODE], f"TTL 안인데 {len(calls)}번 조회했다"

    def test_unavailable_is_not_attached(self, monkeypatch):
        """KIS 가 호가 없다고 하면 붙이지 않는다 — 지어내지 않는다(§178)."""
        freeze(monkeypatch, OPEN)
        fake_fetch(monkeypatch, {"asks": [], "bids": [], "available": False,
                                 "notice": "장외"}, [])
        assert pm._kis_depth(CODE) is None

    def test_fetch_failure_is_survivable(self, monkeypatch):
        """조회가 터져도 시세 조달은 죽지 않는다 — 호가만 없는 채로 간다."""
        freeze(monkeypatch, OPEN)
        import app.adapters.hantu_broker as hb

        def _boom(symbol):
            raise RuntimeError("KIS 죽음")
        monkeypatch.setattr(hb, "fetch_orderbook", _boom)
        assert pm._kis_depth(CODE) is None

    def test_market_hours_failure_is_survivable(self, monkeypatch):
        """거래시간 판정이 터져도 시세 조달이 죽으면 안 된다."""
        from app.services import market_hours as mh

        def _boom(m, now=None):
            raise RuntimeError("판정 죽음")
        monkeypatch.setattr(mh, "is_open", _boom)
        assert pm._kis_depth(CODE) is None


class TestSnapshotIntegration:
    def test_depth_reaches_snapshot(self, monkeypatch):
        freeze(monkeypatch, OPEN)
        fake_fetch(monkeypatch, BOOK, [])
        snap = pm.get_snapshot(CODE)
        assert snap is not None
        assert snap.has_depth is True
        assert snap.asks[0].price == 281_600.0
        assert snap.bids[0].price == 281_500.0

    def test_explicit_orderbook_wins(self, monkeypatch):
        """호출부가 호가를 직접 주면 그것을 쓴다 — KIS 를 부르지 않는다."""
        freeze(monkeypatch, OPEN)
        calls: list = []
        fake_fetch(monkeypatch, BOOK, calls)
        given = {"asks": [{"price": 999.0, "qty": 1}], "bids": []}
        snap = pm.get_snapshot(CODE, orderbook=given)
        assert snap.asks[0].price == 999.0
        assert calls == []

    def test_no_depth_while_closed(self, monkeypatch):
        freeze(monkeypatch, CLOSED)
        fake_fetch(monkeypatch, BOOK, [])
        snap = pm.get_snapshot(CODE)
        assert snap.has_depth is False, "장외인데 호가가 붙었다"


class TestKisParsing:
    """KIS 응답 파싱 — 장외 0 단계를 가짜 호가로 만들지 않는가."""

    def _run(self, monkeypatch, payload):
        import app.adapters.hantu_broker as hb

        monkeypatch.setattr(hb, "_quote_keys", lambda: ("k", "s"))

        class _Res:
            def json(self):
                return payload

        class _Client:
            def __init__(self, *a, **kw): pass
            def __enter__(self): return self
            def __exit__(self, *a): return False
            def get(self, *a, **kw): return _Res()

        monkeypatch.setattr(hb.httpx, "Client", _Client)
        monkeypatch.setattr(hb, "_ensure_quote_token", lambda c: "tok")
        return hb.fetch_orderbook(CODE)

    def test_zero_levels_are_dropped(self, monkeypatch):
        """장외에는 전 단계가 0 으로 온다 — '0원에 무한 물량' 호가창을 만들면 안 된다."""
        out = self._run(monkeypatch, {
            "rt_cd": "0",
            "output1": {f"askp{i}": "0" for i in range(1, 11)} |
                       {f"askp_rsqn{i}": "0" for i in range(1, 11)} |
                       {f"bidp{i}": "0" for i in range(1, 11)} |
                       {f"bidp_rsqn{i}": "0" for i in range(1, 11)},
        })
        assert out["available"] is False
        assert out["asks"] == [] and out["bids"] == []
        assert "가짜" in out["notice"] or "휴장" in out["notice"]

    def test_real_levels_are_parsed(self, monkeypatch):
        out = self._run(monkeypatch, {
            "rt_cd": "0",
            "output1": {"askp1": "281600", "askp_rsqn1": "10",
                        "askp2": "281700", "askp_rsqn2": "20",
                        "bidp1": "281500", "bidp_rsqn1": "15"},
        })
        assert out["available"] is True
        assert out["asks"] == [{"price": 281_600.0, "qty": 10.0},
                               {"price": 281_700.0, "qty": 20.0}]
        assert out["bids"] == [{"price": 281_500.0, "qty": 15.0}]

    def test_rejection_is_reported(self, monkeypatch):
        out = self._run(monkeypatch, {"rt_cd": "1", "msg1": "모의투자 미지원 TR"})
        assert out["available"] is False
        assert "모의투자 미지원 TR" in out["notice"]

    def test_missing_keys_reported(self, monkeypatch):
        import app.adapters.hantu_broker as hb
        monkeypatch.setattr(hb, "_quote_keys", lambda: ("", ""))
        out = hb.fetch_orderbook(CODE)
        assert out["available"] is False
        assert "키 미설정" in out["notice"]


class TestFailureBackoff:
    """★실패를 짧게 기억하면 KIS 가 느릴 때 시세 경로가 멈춘다★

    3초 TTL 로는 3초마다 10초짜리 타임아웃을 새로 물게 된다. 실패는 더 오래
    기억해서 재시도 간격을 벌린다.
    """

    def test_failure_is_remembered_longer(self, monkeypatch):
        freeze(monkeypatch, OPEN)
        calls: list = []
        fake_fetch(monkeypatch, {"available": False, "asks": [], "bids": []}, calls)

        assert pm._kis_depth(CODE) is None
        assert calls == [CODE]

        # 성공 TTL(3초)은 지났지만 실패 TTL(60초) 안이면 다시 두드리지 않는다.
        ts, depth = pm._depth_cache[CODE]
        pm._depth_cache[CODE] = (ts - (pm.DEPTH_TTL_SEC + 1), depth)
        assert pm._kis_depth(CODE) is None
        assert calls == [CODE], "실패 TTL 안인데 재조회했다"

    def test_failure_retried_after_backoff(self, monkeypatch):
        """영원히 포기하지는 않는다 — 백오프가 지나면 다시 시도한다."""
        freeze(monkeypatch, OPEN)
        calls: list = []
        fake_fetch(monkeypatch, {"available": False, "asks": [], "bids": []}, calls)
        pm._kis_depth(CODE)

        ts, depth = pm._depth_cache[CODE]
        pm._depth_cache[CODE] = (ts - (pm.DEPTH_FAIL_TTL_SEC + 1), depth)
        pm._kis_depth(CODE)
        assert len(calls) == 2

    def test_success_uses_short_ttl(self, monkeypatch):
        """성공은 3초만 — 호가는 빨리 바뀐다."""
        freeze(monkeypatch, OPEN)
        calls: list = []
        fake_fetch(monkeypatch, BOOK, calls)
        pm._kis_depth(CODE)

        ts, depth = pm._depth_cache[CODE]
        pm._depth_cache[CODE] = (ts - (pm.DEPTH_TTL_SEC + 1), depth)
        pm._kis_depth(CODE)
        assert len(calls) == 2



# ── 실시간 현재가(REST) ───────────────────────────────────────────────────
QUOTE = {
    "price": 263_750.0, "change_pct": -6.31, "volume": 4_908_513.0,
    "open": 271_500.0, "high": 272_000.0, "low": 263_000.0,
    "available": True, "notice": "KIS 실시간 현재가",
}


def fake_quote(monkeypatch, result, calls: list):
    import app.adapters.hantu_broker as hb

    def _f(symbol):
        calls.append(symbol)
        return result
    monkeypatch.setattr(hb, "fetch_quote", _f)


@pytest.fixture(autouse=True)
def clear_quote_cache():
    pm._quote_cache.clear()
    yield
    pm._quote_cache.clear()


class TestRestQuote:
    """★장중인데 전일 종가로 체결되던 문제★

    실시간 시세가 KIS WebSocket 캐시에서만 왔다. 구독하지 않은 종목은 캐시가
    영영 비어 FDR 일봉으로 떨어진다. 2026-08-24 09:07 실측에서 일봉 266,500원
    vs 실시간 263,750원 — 어제 가격으로 오늘 매매한 셈이었다.
    """

    def test_not_fetched_while_closed(self, monkeypatch):
        """장외 KIS 응답은 전일 종가다 — 실시간이라고 말하면 거짓말이다."""
        freeze(monkeypatch, CLOSED)
        calls: list = []
        fake_quote(monkeypatch, QUOTE, calls)
        assert pm._from_kis_rest(CODE) is None
        assert calls == []

    def test_used_while_open(self, monkeypatch):
        freeze(monkeypatch, OPEN)
        fake_quote(monkeypatch, QUOTE, [])
        snap = pm._from_kis_rest(CODE)
        assert snap is not None
        assert snap.last_price == 263_750.0
        assert snap.delayed is False
        assert snap.source == "kis_rest"

    def test_ranks_above_daily_close(self, monkeypatch):
        """WS 캐시가 비어도 일봉이 아니라 REST 가 쓰여야 한다."""
        freeze(monkeypatch, OPEN)
        monkeypatch.setattr(pm, "_from_live_cache", lambda code: None)
        fake_quote(monkeypatch, QUOTE, [])
        fake_fetch(monkeypatch, BOOK, [])
        snap = pm.get_snapshot(CODE)
        assert snap.source == "kis_rest"
        assert snap.delayed is False

    def test_ws_cache_still_wins(self, monkeypatch):
        """WS 가 살아 있으면 그걸 쓴다 — REST 는 보완이지 대체가 아니다."""
        from app.engine.paper_fill import MarketSnapshot as MS

        freeze(monkeypatch, OPEN)
        ws = MS(code=CODE, last_price=1.0, source="live_cache", delayed=False)
        monkeypatch.setattr(pm, "_from_live_cache", lambda code: ws)
        calls: list = []
        fake_quote(monkeypatch, QUOTE, calls)
        fake_fetch(monkeypatch, BOOK, [])
        assert pm.get_snapshot(CODE).source == "live_cache"
        assert calls == [], "WS 로 됐는데 REST 를 불렀다"

    def test_falls_back_to_daily_when_rest_fails(self, monkeypatch):
        freeze(monkeypatch, OPEN)
        monkeypatch.setattr(pm, "_from_live_cache", lambda code: None)
        fake_quote(monkeypatch, {"available": False, "price": 0.0,
                                 "notice": "KIS 토큰 발급 실패"}, [])
        fake_fetch(monkeypatch, BOOK, [])
        snap = pm.get_snapshot(CODE)
        assert snap is not None, "REST 가 실패했다고 시세가 통째로 없어지면 안 된다"
        assert snap.source == "fdr_daily"
        assert snap.delayed is True, "일봉인데 실시간이라고 말하면 안 된다"

    def test_missing_fields_stay_none(self, monkeypatch):
        """조회 안 된 값을 0 으로 메우면 '보합·거래량 0' 이라는 거짓이 된다."""
        freeze(monkeypatch, OPEN)
        fake_quote(monkeypatch, {"price": 100.0, "available": True,
                                 "change_pct": None, "volume": None,
                                 "open": None, "high": None, "low": None,
                                 "notice": ""}, [])
        snap = pm._from_kis_rest(CODE)
        assert snap.change_pct is None
        assert snap.volume is None
        assert snap.open_price is None

    def test_cached_within_ttl(self, monkeypatch):
        freeze(monkeypatch, OPEN)
        calls: list = []
        fake_quote(monkeypatch, QUOTE, calls)
        for _ in range(5):
            pm._from_kis_rest(CODE)
        assert calls == [CODE]

    def test_market_hours_failure_is_survivable(self, monkeypatch):
        """거래시간 판정이 터져도 시세 조달이 죽으면 안 된다 — 조회만 건너뛴다."""
        from app.services import market_hours as mh

        def _boom(m, now=None):
            raise RuntimeError("판정 죽음")
        monkeypatch.setattr(mh, "is_open", _boom)
        assert pm._from_kis_rest(CODE) is None


class TestQuoteParsing:
    def _run(self, monkeypatch, payload):
        import app.adapters.hantu_broker as hb

        monkeypatch.setattr(hb, "_quote_keys", lambda: ("k", "s"))

        class _Res:
            def json(self): return payload

        class _Client:
            def __init__(self, *a, **kw): pass
            def __enter__(self): return self
            def __exit__(self, *a): return False
            def get(self, *a, **kw): return _Res()

        monkeypatch.setattr(hb.httpx, "Client", _Client)
        monkeypatch.setattr(hb, "_ensure_quote_token", lambda c: "tok")
        return hb.fetch_quote(CODE)

    def test_zero_price_is_refused(self, monkeypatch):
        out = self._run(monkeypatch, {"rt_cd": "0", "output": {"stck_prpr": "0"}})
        assert out["available"] is False
        assert out["price"] == 0.0

    def test_dash_fields_become_none(self, monkeypatch):
        """KIS 는 값 없음을 '-' 나 빈 문자열로 준다 — 0 으로 읽으면 안 된다."""
        out = self._run(monkeypatch, {"rt_cd": "0", "output": {
            "stck_prpr": "263750", "prdy_ctrt": "-", "acml_vol": "",
        }})
        assert out["available"] is True
        assert out["price"] == 263_750.0
        assert out["change_pct"] is None
        assert out["volume"] is None

    def test_rejection_is_reported(self, monkeypatch):
        out = self._run(monkeypatch, {"rt_cd": "2", "msg1": "INPUT FIELD NOT FOUND"})
        assert out["available"] is False
        assert "INPUT FIELD NOT FOUND" in out["notice"]

    def test_missing_keys_reported(self, monkeypatch):
        import app.adapters.hantu_broker as hb
        for k, v, _m, _l in hb._QUOTE_KEY_CHAIN:
            monkeypatch.delenv(k, raising=False)
            monkeypatch.delenv(v, raising=False)
        out = hb.fetch_quote(CODE)
        assert out["available"] is False
        assert "키 미설정" in out["notice"]
