"""환율 값의 «출처» — 상수 폴백이 실측 시세 얼굴을 하고 나가면 안 된다(§178).

조각 ㋿¹⁰² — `fx_rate.get_usd_krw()` 는 ENV·캐시·라이브·상수 폴백 네 갈래가 전부
같은 `float` 하나로 나와서, 화면이 `FALLBACK_RATES["USD_KRW"]=1350.0` 을 실측치와
구분할 방법이 없었다. `get_usd_krw_with_source()` 가 그 갈래를 말한다.
"""
from unittest.mock import patch

import pytest

from app.services import fx_rate as fx


@pytest.fixture(autouse=True)
def _clean(monkeypatch):
    """모듈 전역 캐시·ENV 를 케이스마다 초기화 (다른 테스트에 새지 않게)."""
    monkeypatch.delenv("FX_USD_KRW", raising=False)
    fx._cache.clear()
    yield
    fx._cache.clear()


def test_env_갈래는_env_로_말한다(monkeypatch):
    monkeypatch.setenv("FX_USD_KRW", "1500")
    rate, source = fx.get_usd_krw_with_source()
    assert (rate, source) == (1500.0, "env")


def test_외부조회_성공은_live():
    with patch.object(fx, "_fetch_usd_krw", return_value=1402.5):
        rate, source = fx.get_usd_krw_with_source()
    assert (rate, source) == (1402.5, "live")


def test_외부조회_실패는_fallback_이라고_말한다():
    with patch.object(fx, "_fetch_usd_krw", return_value=None):
        rate, source = fx.get_usd_krw_with_source()
    assert source == "fallback"
    assert rate == fx.FALLBACK_RATES["USD_KRW"]


def test_실측치는_두번째부터_cache():
    with patch.object(fx, "_fetch_usd_krw", return_value=1402.5) as m:
        assert fx.get_usd_krw_with_source() == (1402.5, "live")
        assert fx.get_usd_krw_with_source() == (1402.5, "cache")
    assert m.call_count == 1  # TTL 안에서는 외부 호출을 다시 하지 않는다(종전 동작)


def test_폴백값은_캐시를_거쳐도_계속_fallback():
    """★이 회차의 핵심★ 한 번 실패하면 TTL(1시간) 동안 상수가 캐시에 남는다.

    그걸 꺼내며 `cache` 라 부르면 상수가 «앞서 받아 둔 실측치» 로 둔갑한다.
    캐싱 자체는 걷지 않는다 — 걷으면 실패 때마다 5초 타임아웃을 다시 문다.
    """
    with patch.object(fx, "_fetch_usd_krw", return_value=None):
        assert fx.get_usd_krw_with_source()[1] == "fallback"
        assert fx.get_usd_krw_with_source()[1] == "fallback"


def test_get_usd_krw_는_종전_그대로_float():
    """호출처(`to_krw`·집계·`/api/fx`)가 여럿이라 시그니처·반환형이 바뀌면 안 된다."""
    with patch.object(fx, "_fetch_usd_krw", return_value=1402.5):
        v = fx.get_usd_krw()
    assert isinstance(v, float) and v == 1402.5


def test_to_krw_는_영향받지_않는다():
    with patch.object(fx, "_fetch_usd_krw", return_value=1400.0):
        assert fx.to_krw(10.0, "USD") == pytest.approx(14000.0)
        assert fx.to_krw(10.0, "KRW") == 10.0


def test_시장개요_환율에_source_가_실린다():
    """`_fetch_fx` 2번 갈래(FDR 실패)가 출처를 그대로 실어 보낸다."""
    from app.api.routes import market_dashboard as md

    with patch.object(md, "_fdr", side_effect=RuntimeError("FDR 없음")), \
         patch.object(fx, "_fetch_usd_krw", return_value=None):
        out = md._fetch_fx()
    assert len(out) == 1
    assert out[0]["name"] == "원/달러"
    assert out[0]["change_pct"] is None
    assert out[0]["source"] == "fallback"
