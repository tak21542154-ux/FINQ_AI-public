"""환율 서비스 (v10.4 — 2026-05-14)

5자산군 포트폴리오를 KRW 기준으로 환산.

- USD → KRW (해외주식 / USDT 가격)
- USDT → KRW (코인 현물/선물 마진)
- BTC/ETH 등 코인 → KRW (사용자가 보유 코인 가치를 알 때)

소스:
1. ENV `FX_USD_KRW` 가 있으면 사용 (개발/테스트)
2. httpx 로 https://open.er-api.com/v6/latest/USD (무료 + API key 없음)
3. 실패 시 hardcoded fallback (1350)

캐시: 1시간 TTL. 비행기에서도 멈추지 않게.
"""
from __future__ import annotations

import logging
import os
import time
from typing import Literal, Optional, Tuple

logger = logging.getLogger(__name__)

# 환율 값의 «출처». 화면이 시세와 상수를 구분해 말할 수 있게 한다(§178).
#   env      — ENV `FX_USD_KRW` (개발/테스트에서 못박은 값)
#   live     — 방금 외부 API 에서 받은 실측치
#   cache    — 앞서 받은 실측치를 TTL 안에서 재사용
#   fallback — 아무 데서도 못 구해 `FALLBACK_RATES` 상수를 쓴 것. ★시세가 아니다★
FxSource = Literal["env", "live", "cache", "fallback"]

# 캐시 — (rate, expires_at, source)
#   ★출처를 함께 기억한다★ 폴백값도 TTL 만큼 물려 두는데(그래야 실패 때마다 5초
#   타임아웃을 다시 물지 않는다), 그것을 꺼내면서 `cache` 라 부르면 «한 번 실패한 뒤
#   한 시간 동안» 상수가 실측치 얼굴을 하고 나온다. 꺼낼 때 원래 갈래를 그대로 돌려준다.
_cache: dict[str, tuple[float, float, str]] = {}
TTL_SEC = 3600.0

# 안전 fallback (2026 평균치 근사 — 실패 시 사용)
FALLBACK_RATES = {
    "USD_KRW": 1350.0,
    "USDT_KRW": 1350.0,
    "BTC_KRW": 95_000_000.0,
    "ETH_KRW": 5_000_000.0,
}


def _get_cached(key: str) -> Optional[float]:
    hit = _get_cached_with_source(key)
    return None if hit is None else hit[0]


def _get_cached_with_source(key: str) -> Optional[Tuple[float, str]]:
    """캐시 적중 시 (환율, 원래 출처). 만료/미적중이면 None."""
    if key not in _cache:
        return None
    rate, exp, origin = _cache[key]
    if time.time() > exp:
        return None
    # 폴백에서 온 값은 캐시를 거쳐도 폴백이다. 실측치만 `cache` 로 승격한다.
    return rate, ("fallback" if origin == "fallback" else "cache")


def _set_cache(key: str, rate: float, source: str = "live") -> None:
    _cache[key] = (rate, time.time() + TTL_SEC, source)


def _fetch_usd_krw() -> Optional[float]:
    """무료 ER API 호출. 실패 시 None."""
    try:
        import httpx  # 지연 임포트

        r = httpx.get("https://open.er-api.com/v6/latest/USD", timeout=5.0)
        if r.status_code != 200:
            return None
        data = r.json()
        rate = data.get("rates", {}).get("KRW")
        if rate and rate > 0:
            return float(rate)
    except Exception as exc:  # noqa: BLE001
        logger.debug("FX fetch 실패: %s", exc)
    return None


def get_usd_krw_with_source() -> Tuple[float, FxSource]:
    """USD → KRW 와 그 값이 «어디서 왔는지».

    ★왜 있나(2026-09-04 조각 ㋿¹⁰²)★ 네 갈래(ENV·캐시·라이브·상수 폴백)가 전부
    같은 `float` 하나로 나와서, 화면이 `FALLBACK_RATES["USD_KRW"]=1350.0` 을
    실측 시세와 구분할 방법이 없었다 — 투자분석 시장개요 스트립이 환율을 못 구한
    시간에도 「원/달러 1,350.00」을 시세처럼 찍었다(§178).

    ★`get_usd_krw()` 는 그대로다★ 호출처(`to_krw`·`portfolio_aggregator`·
    `profit_aggregator`·`scheduled_strategy`·`/api/fx`)가 여럿이라 시그니처를
    깨지 않고 함수를 하나 더 연다. 조회 순서·TTL·네트워크 동작도 종전 그대로다.
    """
    # 환경변수 우선 (테스트/개발)
    env = os.getenv("FX_USD_KRW")
    if env:
        try:
            return float(env), "env"
        except Exception:
            pass
    cached = _get_cached_with_source("USD_KRW")
    if cached and cached[0]:
        rate, origin = cached
        return rate, ("fallback" if origin == "fallback" else "cache")
    live = _fetch_usd_krw()
    rate = live or FALLBACK_RATES["USD_KRW"]
    source: FxSource = "live" if live else "fallback"
    _set_cache("USD_KRW", rate, source)
    return rate, source


def get_usd_krw() -> float:
    """USD → KRW (1 USD 당 KRW). 출처까지 필요하면 `get_usd_krw_with_source()`."""
    return get_usd_krw_with_source()[0]


def get_usdt_krw() -> float:
    """USDT ≈ USD 가정. 약간의 프리미엄 무시 (실거래 시 거래소 시세 사용)."""
    return get_usd_krw()


def to_krw(amount: float, currency: str) -> float:
    """금액 + 통화 → KRW 환산."""
    c = (currency or "KRW").upper()
    if c == "KRW":
        return amount
    if c == "USD":
        return amount * get_usd_krw()
    if c == "USDT":
        return amount * get_usdt_krw()
    # 알 수 없는 통화 — KRW 그대로 (안전)
    logger.debug("미지원 통화 %s — KRW 그대로 반환", c)
    return amount


def detect_currency(asset_class: str) -> str:
    """자산군 → 표준 통화 코드."""
    ac = (asset_class or "").lower()
    if ac in ("us_stock", "spot", "futures"):
        return "USD" if ac == "us_stock" else "USDT"
    return "KRW"  # stock, crypto
