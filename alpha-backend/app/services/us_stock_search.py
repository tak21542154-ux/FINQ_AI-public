"""해외주식(미국) 종목 검색 — 20종목만 고를 수 있던 문제.

★왜 필요한가★ 해외주식 모의투자에서 고를 수 있는 종목이 대형주 20개
(`US_STOCK_UNIVERSE`)뿐이었다. 국내는 전 종목 검색을 열었는데 해외만 남았다.

FinanceDataReader 의 거래소별 상장목록으로 **약 7,000종목**을 검색한다
(2026-08-24 실측: NASDAQ 3,978 · NYSE 2,796 · AMEX 317). 심볼과 회사명은 불변
사실이라 지어낼 여지가 없다.

★거래소를 함께 돌려주는 이유★ KIS 해외 시세 TR 은 종목이 어느 거래소 상장인지
모르면 NAS→NYS→AMS 를 순차로 두드린다. 상장목록이 거래소를 알려주므로 그걸
넘기면 **한 번에 맞는다.** 7,000종목을 열면서 조회 비용까지 3배로 늘릴 수는 없다.

★조회 실패 시 지어내지 않는다(§178)★ 목록을 못 받으면 빈 결과 + 사유를 돌려준다.

★첫 조회를 기다리게 하지 않는다★ 세 거래소를 받는 데 실측 14.5초가 걸린다.
그 시간을 첫 검색 사용자가 그대로 뒤집어쓰면 화면이 멈춘 것처럼 보인다. 캐시가
비어 있으면 **백그라운드로 받기 시작하고 '준비 중' 을 즉시 돌려준다.** 몇 초 뒤
다시 검색하면 결과가 나온다 — 기다리게 하는 대신 사실대로 말한다.

★캐시★ 상장·폐지는 하루 단위 사건이라 12시간이면 충분하다. 실패는 캐시하지
않는다 — 반나절 동안 검색이 죽는다.
"""
from __future__ import annotations

import contextlib
import io
import logging
import os
import re
import threading
import time
from concurrent.futures import (
    Future,
    ThreadPoolExecutor,
    TimeoutError as _FuturesTimeout,
)
from typing import List, Optional, Tuple

logger = logging.getLogger(__name__)

LISTING_TTL_SEC = 12 * 3600
#: 상장목록 **한 벌을 받는 데** 고객 요청이 내줄 수 있는 상한(초).
#  ★왜★ `fdr.StockListing` 에는 타임아웃이 한 곳도 없었다. 시세 출처가 답을 멈추면
#  `_load_listing` 을 그 자리에서 부르는 길 — `/public/top-markets?market=us_stock`
#  (동기 라우트다) — 은 **영영** 기다렸다. 넘기면 이 요청만 «빈 목록» 으로 돌아가고,
#  받아오던 일은 **배경에서 마저 돌아 캐시를 채운다**(첫 조달은 실측 14.5초다).
#  `0` 이면 안전장치를 끄고 종전대로 그 자리에서 끝까지 기다린다.
LISTING_BUDGET_SEC = float(os.environ.get("US_LISTING_TIMEOUT_SEC", "8"))
#: ★부분 성공은 오래 붙들지 않는다★ 세 거래소 중 하나만 빠져도 유니버스의 절반이
#: 사라진다(2026-08-24 실측 NASDAQ 3,978 / 전체 7,091 = 56%). 그 반쪽을 12시간
#: 캐시하면 일시적 실패 한 번이 **반나절 동안** AAPL·TSLA 를 '없는 종목' 으로 만든다.
#: 빠진 거래소를 곧 다시 받도록 부분 성공은 짧게만 붙든다.
PARTIAL_TTL_SEC = 15 * 60
#: (조회시각, [(symbol, name, exchange)]) — exchange 는 KIS EXCD 코드.
_cache: Tuple[float, List[Tuple[str, str, str]]] | None = None
#: ★받아오는 일은 «한 번에 하나» 다★ 여러 고객이 동시에 검색해도 14.5초짜리 적재를
#  그 수만큼 띄우지 않는다. 종전에는 `threading.Lock` 이 그 문지기였는데, **멎은
#  조달이 그 락을 영영 붙들면** `warm_up()` 이 늘 「이미 누가 받고 있다」로 돌아가
#  해외주식 검색이 «준비 중» 에서 영영 낫지 않았다. 도는 조달 그 자체(Future)를
#  문지기로 쓰면 그 갇힘이 없다 — 끝난 조달은 `done()` 이라 다음 요청이 새로 띄운다.
_fetch_lock = threading.Lock()
_fetch_inflight: "Future | None" = None
_fetch_pool: ThreadPoolExecutor | None = None
#: 마지막으로 끝난 적재가 **한 행도 못 얻었는지**. 첫 적재(아직 안 끝났다)와
#: 반복 실패(끝났는데 0행)를 고객에게 다르게 말하기 위한 것뿐이다.
#: ★예외 내용은 담지 않는다★ 요청 URL·응답 본문이 화면으로 새지 않게 bool 만 둔다.
_last_load_failed = False
#: 마지막으로 끝난 적재에서 **한 종목도 못 얻은** 거래소 이름들. 부분 성공을 고객에게
#: 그대로 말하기 위한 것뿐이다. ★예외 내용은 담지 않는다★ 거래소 이름만 담는다 —
#: 요청 URL·응답 본문이 화면으로 새지 않게.
_missing_markets: Tuple[str, ...] = ()
#: ``_load_listing`` 이 '캐시가 아직 신선하다' 고 볼 시한. 온전히 받았으면
#: ``LISTING_TTL_SEC``, 부분이면 ``PARTIAL_TTL_SEC`` — 즉 부분 캐시는 뒤에서 다시
#: 받으러 갈 수 있다. ★검색이 읽는 ``_cached_rows`` 는 이 값을 쓰지 않는다★
#: 짧게 만료시키면 15분 뒤 고객이 **잘 받아진 NYSE 종목까지** 못 찾는다.
_cache_ttl_sec = LISTING_TTL_SEC
#: 마지막 '부분 보충' 시도 시각. 보충이 또 실패하면 캐시 시각이 그대로라 검색마다
#: 14.5초짜리 적재가 새로 뜬다 — 그 되풀이를 막는 문지기.
_partial_retry_at = 0.0

#: FDR 거래소명 → KIS 해외 시세 EXCD 코드.
_MARKETS = (("NASDAQ", "NAS"), ("NYSE", "NYS"), ("AMEX", "AMS"))
#: 보통주 티커만. '.'·'^' 가 붙은 것은 우선주·워런트·지수로 시세 경로가 다르다.
_SYMBOL_RE = re.compile(r"^[A-Z]{1,5}$")


def _fetcher() -> ThreadPoolExecutor:
    """조달 전용 스레드 하나. ★풀을 나눠 둔다★ 멎은 해외 상장목록 조달이 국내
    상장목록(`krx-listing`)·시세 예산(`app/ai/fdr_budget.py`)까지 먹으면 안 된다."""
    global _fetch_pool
    if _fetch_pool is None:
        _fetch_pool = ThreadPoolExecutor(max_workers=1,
                                         thread_name_prefix="us-listing")
    return _fetch_pool


def _start_fetch() -> "Future":
    """조달을 띄우거나 **이미 도는 것**을 돌려준다 — 같은 일을 두 번 띄우지 않는다."""
    global _fetch_inflight
    with _fetch_lock:
        fut = _fetch_inflight
        if fut is None or fut.done():
            fut = _fetcher().submit(_fetch_listing)
            _fetch_inflight = fut
        return fut


def _load_listing() -> List[Tuple[str, str, str]]:
    """미국 3개 거래소 상장목록. 실패하면 빈 리스트 — 예외를 던지지 않는다.

    ★예산 안에서만 기다린다★ 못 받으면 빈 리스트다. 부르는 쪽은 이미 그에 대한
    정직한 길을 갖고 있다(거래대금 상위는 «거르지 않는다» · 검색은 `_cached_rows`
    만 읽는다). **새 사유를 짓지 않는다(§178).**
    """
    now = time.time()
    if _cache and (now - _cache[0]) < _cache_ttl_sec and _cache[1]:
        return _cache[1]

    if LISTING_BUDGET_SEC <= 0:
        return _fetch_listing()

    try:
        return _start_fetch().result(timeout=LISTING_BUDGET_SEC) or []
    except _FuturesTimeout:
        logger.warning(
            "[us_search] 해외 상장목록이 %.1f초 예산 안에 안 왔다 — "
            "이 요청은 빈 목록으로 가고 조달은 배경에서 계속된다", LISTING_BUDGET_SEC)
        return []
    except Exception:  # noqa: BLE001 — 조달 쪽이 던지면 목록 없음과 같다
        logger.warning("[us_search] 해외 상장목록 조회 실패")
        return []


def _fetch_listing() -> List[Tuple[str, str, str]]:
    """실제 조달 + 캐시 채우기.

    ★포기한 회에도 이 함수는 끝까지 돈다★ 위에서 예산을 넘겨 빈 목록을 돌려줬어도
    이 스레드는 마저 받아 ``_cache`` 를 채운다 — 그래서 잠시 뒤 다시 치면 나온다.
    """
    global _cache, _last_load_failed, _missing_markets, _cache_ttl_sec
    now = time.time()

    rows: List[Tuple[str, str, str]] = []
    missing: List[str] = []
    for fdr_name, excd in _MARKETS:
        before = len(rows)
        parsed = True
        try:
            import FinanceDataReader as fdr

            # ★진행 막대를 삼킨다★ FDR 이 tqdm 을 stderr 로 뿜는다. 그대로 두면
            #   운영 로그가 진행률로 뒤덮인다.
            with contextlib.redirect_stderr(io.StringIO()):
                os.environ.setdefault("TQDM_DISABLE", "1")
                df = fdr.StockListing(fdr_name)
        except Exception:  # noqa: BLE001 — 한 거래소가 실패해도 나머지는 쓴다
            logger.warning("[us_search] %s 상장목록 조회 실패", fdr_name)
            missing.append(fdr_name)
            continue
        try:
            for sym, name in zip(df["Symbol"], df["Name"]):
                sym = str(sym).strip().upper()
                name = str(name).strip()
                if _SYMBOL_RE.match(sym) and name:
                    rows.append((sym, name, excd))
        except Exception:  # noqa: BLE001 — 컬럼 구성이 바뀐 경우
            logger.warning("[us_search] %s 상장목록 형식이 예상과 다름", fdr_name)
            parsed = False
        if not parsed or len(rows) == before:
            # 예외가 안 났어도 한 종목도 못 얻었으면 '받았다' 고 말할 수 없다.
            missing.append(fdr_name)

    _last_load_failed = not rows
    _missing_markets = tuple(missing)
    if rows:
        _cache = (now, rows)
        _cache_ttl_sec = PARTIAL_TTL_SEC if missing else LISTING_TTL_SEC
    return rows


def _cached_rows() -> List[Tuple[str, str, str]]:
    """캐시에 있는 것만 돌려준다 — 없으면 빈 리스트(받아오지 않는다)."""
    if _cache and (time.time() - _cache[0]) < LISTING_TTL_SEC and _cache[1]:
        return _cache[1]
    return []


def warm_up() -> bool:
    """캐시가 비어 있으면 백그라운드로 채우기 시작한다. 시작했으면 True.

    ★두 번 띄우지 않는다★ 여러 사용자가 동시에 검색하면 14.5초짜리 적재가 그
    수만큼 돈다. **도는 조달 그 자체**를 문지기로 써서 한 번만 돌게 막는다 —
    끝난 조달은 문을 막지 않으므로 «준비 중» 에 갇히지 않는다.
    """
    if _cached_rows():
        return False
    _start_fetch()                       # 이미 돌고 있으면 그것에 얹힌다
    return True


def _retry_partial() -> None:
    """부분 적재였으면 백그라운드로 한 번 더 받는다 — 가진 반쪽은 그대로 쓰면서.

    ★있는 것을 뺏지 않는다★ 캐시를 짧게 만료시키는 쪽이 간단하지만, 그러면 15분
    뒤에는 잘 받아진 거래소 종목까지 검색이 안 된다. 대신 뒤에서 다시 받는다.
    ★14.5초짜리 적재를 되풀이하지 않는다★ 보충이 또 실패하면 캐시 시각이 갱신되지
    않아 다음 검색이 또 띄운다 — ``PARTIAL_TTL_SEC`` 간격으로만 시도한다.
    """
    global _partial_retry_at
    if not _missing_markets:
        return
    now = time.time()
    if (now - _partial_retry_at) < PARTIAL_TTL_SEC:
        return
    _partial_retry_at = now
    _start_fetch()                        # 이미 돌고 있으면 그것에 얹힌다


def _missing_note() -> str:
    """받지 못한 거래소가 있으면 그 사실을 한 줄로. 없으면 빈 문자열.

    ★거래소 이름만 담는다★ 예외 문자열·URL 은 담지 않는다.
    """
    if not _missing_markets:
        return ""
    return ("%s 상장목록을 받지 못해 그 거래소 종목은 아직 검색되지 않습니다 — "
            "잠시 후 다시 검색해 주세요." % "·".join(_missing_markets))


def search(query: str, limit: int = 30) -> dict:
    """심볼 또는 회사명으로 검색.

    Returns:
        {"items": [{"code","name","market"}], "available": bool, "reason": str}
        ``market`` 은 KIS EXCD 코드(NAS/NYS/AMS)다 — 화면 표시와 시세 조회에 함께 쓴다.

    정렬은 ① 심볼 정확일치 ② 이름/심볼 앞부분 일치 ③ 심볼이 짧은 순.
    시가총액은 이 목록에 없어(국내와 달리) 쓸 수 없다 — 없는 근거로 순위를 만들지
    않는다.
    """
    rows = _cached_rows()
    if not rows:
        # ★'아직 안 왔다' 와 '못 받았다' 를 같은 문장으로 접지 않는다★
        #   종전에는 둘 다 "준비하고 있습니다" 였다. 상장목록이 계속 안 오는
        #   고객은 조금만 더 기다리면 되는 줄 알고 무한히 다시 검색했다.
        #   판정은 warm_up() 이 새 적재를 띄우기 **전에** 읽는다.
        failed_before = _last_load_failed
        # 기다리게 하지 않는다 — 받기 시작했다는 사실을 그대로 알린다.
        warm_up()
        if failed_before:
            return {"items": [], "available": False,
                    "reason": "거래소(NASDAQ·NYSE·AMEX) 상장목록을 가져오지 못했습니다 — "
                              "다시 받는 중입니다. 잠시 후 다시 검색해 주세요."}
        return {"items": [], "available": False,
                "reason": "종목 목록을 준비하고 있습니다 — 잠시 후 다시 검색해 주세요."}

    # ★반쪽짜리 목록을 온전한 것처럼 말하지 않는다(§178)★ 한 거래소가 빠진 채로
    #   검색하면 그 거래소 종목은 통째로 안 나오는데, 종전에는 「검색 결과가
    #   없습니다.」 라고만 해서 고객이 '상장 안 된 종목' 으로 읽었다.
    caveat = _missing_note()
    if caveat:
        _retry_partial()                  # 가진 것을 쓰면서 빠진 거래소를 메운다

    q = (query or "").strip()
    if not q:
        return {"items": [], "available": True, "reason": caveat}

    qu = q.upper()
    scored = []
    for sym, name, excd in rows:
        if sym == qu:
            rank = 0
        elif sym.startswith(qu):
            rank = 1
        elif name.upper().startswith(qu):
            rank = 2
        elif qu in name.upper():
            rank = 3
        else:
            continue
        scored.append((rank, len(sym), sym, name, excd))
    scored.sort()
    items = [{"code": s, "name": n, "market": e} for _r, _l, s, n, e in scored[:limit]]
    return {"items": items, "available": True,
            "reason": caveat or ("" if items else "검색 결과가 없습니다.")}


def exchange_of(symbol: str) -> Optional[str]:
    """심볼 → KIS EXCD 코드. 모르면 ``None`` (추측하지 않는다)."""
    su = (symbol or "").strip().upper()
    for sym, _n, excd in _cached_rows():
        if sym == su:
            return excd
    return None
