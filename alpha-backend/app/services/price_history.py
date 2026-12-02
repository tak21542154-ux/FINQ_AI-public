"""일봉 종가 시계열 조회 — **실데이터 전용** 공용 모듈.

★§178 정직 원칙★
    이 모듈은 "난수/추정치로 주가를 만들지 않는다" 는 규약을 한 곳에 모은다.
    과거 코드베이스 곳곳(`_mock_price_history`, `_build_mock_price_history`)이
    `random.gauss` / `random.uniform` 난수 워크로 가짜 주가를 만들어
    **실종목 코드(005930 삼성전자 등)에 매매신호를 붙여** 클라이언트 응답과
    FCM 푸시로 내보냈다. 데이터가 없으면 **그 종목을 제외**하고, 전부 없으면
    **아무것도 발송하지 않는다** — 빈 상태 + 사유가 정답이다.

FinanceDataReader 는 동기 라이브러리이므로 async 컨텍스트에서는
`fetch_closes_map()`(내부적으로 `asyncio.to_thread`)을 쓴다.

★타임아웃 필수★ (2026-08-08 실장애 사후조치)
    FDR 이 감싸는 데이터소스 중 일부는 `requests` 타임아웃을 노출하지 않는다.
    상대가 TCP 연결만 받고 응답을 주지 않으면 `fdr.DataReader()` 가 **무한
    대기**한다. 이 모듈이 `asyncio.to_thread` 없이(예: 동기 스케줄러 함수
    안에서) 직접 불리면 그 무한 대기가 asyncio 이벤트 루프를 통째로 멈춘다 —
    단일 워커 프로세스에서는 `/api/health` 를 포함한 전 요청이 응답 불가
    상태가 되고, keep-alive 크론이 계속 실패한다(render-keepalive 반복 실패
    메일의 실제 원인이었다). `to_thread` 로 감싸도 스레드 하나를 영구히
    점유해 풀이 서서히 고갈되는 문제는 남는다.
    → 모든 FDR 호출을 데몬 스레드 + 데드라인(`_FDR_TIMEOUT_SEC`)으로 감싼다.
      초과 시 예외를 던지지 않고 정직하게 ``None`` 을 반환한다(§178: 추정치로
      메우지 않음). 호출부(동기든 async-미포장이든)는 최악의 경우에도
      이 시간 안에 반드시 돌아온다.
"""

from __future__ import annotations

import asyncio
import logging
import threading
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import date, datetime, timedelta, timezone
from typing import Any, Awaitable, Callable, Dict, Iterable, List, Optional, Tuple

logger = logging.getLogger(__name__)

# 6시그널 앙상블·이상감지 모두 20일 이상을 요구한다.
MIN_CLOSES = 21

# FDR 응답 대기 상한(초). 콜드스타트+실조회를 감안해 넉넉히 잡되, 스케줄러
# 루프(수십 종목 순회)가 무한정 밀리지 않도록 상한을 둔다.
_FDR_TIMEOUT_SEC = 15.0


def _fdr_read(code: str, start: str):
    """`fdr.DataReader(code, start)` 를 데드라인 안에서 실행. 초과·예외 시 ``None``.

    데몬 스레드에서 실행하므로 타임아웃이 나도 원래 요청이 물밑에서 계속
    돌 수 있지만(강제 kill 불가), 호출부는 더 기다리지 않고 돌아온다 —
    한 번의 상대 무응답이 앱 전체를 멈추는 것보다는 낫다.
    """
    box: dict = {}

    def _run() -> None:
        try:
            import FinanceDataReader as fdr  # 지연 import (cold start 회피)

            box["df"] = fdr.DataReader(code, start)
        except Exception as e:  # import 실패·네트워크·상장폐지·코드오류 모두 여기로
            box["err"] = e

    th = threading.Thread(target=_run, daemon=True)
    th.start()
    th.join(_FDR_TIMEOUT_SEC)
    if th.is_alive():
        logger.warning(
            "[price_history] FDR 응답 없음(%.0fs 초과) — 포기 %s", _FDR_TIMEOUT_SEC, code
        )
        return None
    if "err" in box:
        logger.debug("[price_history] FDR 조회 실패 %s: %s", code, box["err"])
        return None
    return box.get("df")


def real_closes_sync(
    code: str, days: int = 90, min_len: int = MIN_CLOSES
) -> Optional[List[float]]:
    """FDR 일봉 종가 시계열(실데이터). 실패·부족 시 ``None``.

    ★난수/추정치로 대체하지 않는다.★ 호출부는 ``None`` 을 받으면 해당 종목을
    결과에서 **제외**해야 하며, 기본값·데모값으로 채워선 안 된다.
    """
    start = (date.today() - timedelta(days=days)).isoformat()
    df = _fdr_read(code, start)
    if df is None or len(df) < min_len or "Close" not in getattr(df, "columns", []):
        return None
    try:
        return [float(x) for x in df["Close"].tolist()]
    except Exception:
        return None


def real_quote_sync(code: str, days: int = 10) -> Optional[Dict[str, float]]:
    """최근 체결가·전일대비·거래량(실데이터). 실패 시 ``None``.

    반환 ``{"price", "change_pct", "volume"}`` + 조회된 경우에 한해
    ``{"open", "high", "low", "prev_close"}``. 이미 읽은 일봉에서 함께 꺼내므로
    **추가 네트워크 호출이 없다.** 없는 항목은 **키 자체를 넣지 않는다** —
    0 이나 추정치로 메우지 않는다(§178).

    일봉 2행 이상이 있어야 전일대비를 계산할 수 있으므로 그보다 적으면 ``None``.
    """
    start = (date.today() - timedelta(days=days)).isoformat()
    df = _fdr_read(code, start)
    try:
        if df is None or len(df) < 2:
            return None
        cols = getattr(df, "columns", [])
        if "Close" not in cols:
            return None
        closes = [float(x) for x in df["Close"].tolist()]
        price, prev = closes[-1], closes[-2]
        if price <= 0 or prev <= 0:
            return None
        volume = 0.0
        if "Volume" in cols:
            volume = float(df["Volume"].tolist()[-1] or 0.0)
        out = {
            "price": price,
            "change_pct": round((price / prev - 1.0) * 100.0, 2),
            "volume": volume,
            "prev_close": prev,
        }
        # 시가·고가·저가는 있으면 담고, 없으면 **키를 넣지 않는다**(추정 금지).
        for key, col in (("open", "Open"), ("high", "High"), ("low", "Low")):
            if col in cols:
                try:
                    val = float(df[col].tolist()[-1])
                except (TypeError, ValueError):
                    continue
                if val > 0:
                    out[key] = val
        return out
    except Exception as e:
        logger.debug("[price_history] FDR 시세 파싱 실패 %s: %s", code, e)
        return None


def _index_dates(df) -> List[str]:
    """FDR 데이터프레임 인덱스를 ``YYYY-MM-DD`` 문자열 목록으로.

    길이는 **항상** ``len(df)`` 다. 파싱이 안 되는 값은 빈 문자열로 자리를
    지킨다 — 건너뛰면 그 뒤 모든 봉의 날짜가 한 칸씩 밀린다.
    """
    # ★`index or []` 로 쓰지 말 것★ 판다스 Index 는 불리언 평가에서 ValueError 를
    # 던진다. 그러면 호출부의 try 가 삼켜 **국내·미국 주식 차트가 통째로 사라진다.**
    idx = getattr(df, "index", None)
    out: List[str] = []
    for ts in (list(idx) if idx is not None else []):
        try:
            out.append(ts.strftime("%Y-%m-%d"))
        except Exception:  # noqa: BLE001 — 문자열 인덱스 등
            text = str(ts)[:10]
            out.append(text if len(text) == 10 and text[4] == "-" else "")
    return out


def real_ohlcv_sync(
    code: str, days: int = 400, min_len: int = 60
) -> Optional[Dict[str, list]]:
    """일봉 OHLCV 시계열(실데이터). 실패·부족 시 ``None``.

    반환 ``{"closes", "highs", "lows", "opens", "volumes", "dates"}`` — 모두 같은 길이.
    이치모쿠(52일)·MA120 까지 쓰려면 넉넉한 구간이 필요해 기본 400일을 받는다.
    ★추정치로 채우지 않는다(§178).★

    ``dates`` 는 각 봉의 **거래일**이다. FDR 이 주는 인덱스를 그대로 옮긴다 —
    예전엔 이걸 버렸고, 그래서 이 시계열을 받은 차트가 **마지막 봉이 언제인지
    말할 수 없었다.** 휴장·데이터 지연으로 마지막 봉이 며칠 전이어도 고객은
    그것을 '오늘' 로 읽었다.
    """
    start = (date.today() - timedelta(days=days)).isoformat()
    df = _fdr_read(code, start)
    try:
        if df is None or len(df) < min_len:
            return None
        cols = getattr(df, "columns", [])
        for need in ("Open", "High", "Low", "Close"):
            if need not in cols:
                return None
        out = {
            "dates": _index_dates(df),
            "opens": [float(x) for x in df["Open"].tolist()],
            "highs": [float(x) for x in df["High"].tolist()],
            "lows": [float(x) for x in df["Low"].tolist()],
            "closes": [float(x) for x in df["Close"].tolist()],
            "volumes": [
                float(x or 0.0) for x in
                (df["Volume"].tolist() if "Volume" in cols else [0.0] * len(df))
            ],
        }
        if not out["closes"] or out["closes"][-1] <= 0:
            return None
        return out
    except Exception as e:
        logger.debug("[price_history] FDR OHLCV 파싱 실패 %s: %s", code, e)
        return None


def fetch_quotes_map_sync(
    codes: Iterable[str], max_workers: int = 8
) -> Dict[str, Dict[str, float]]:
    """여러 종목 시세를 스레드풀로 병렬 조회(동기 호출부용).

    **조회된 종목만** 담아 반환한다 — 없는 종목은 호출부에서 제외해야 한다.
    async 컨텍스트에서 직접 부르면 이벤트 루프를 막으므로
    `asyncio.to_thread()` 안에서 호출할 것.
    """
    code_list = [c for c in codes if c]
    if not code_list:
        return {}
    out: Dict[str, Dict[str, float]] = {}
    with ThreadPoolExecutor(max_workers=max_workers) as pool:
        futures = {pool.submit(real_quote_sync, c): c for c in code_list}
        for fut in as_completed(futures):
            code = futures[fut]
            try:
                q = fut.result()
            except Exception:
                q = None
            if q:
                out[code] = q
    return out


async def fetch_closes_map(
    codes: Iterable[str], days: int = 90, min_len: int = MIN_CLOSES
) -> Dict[str, List[float]]:
    """여러 종목의 종가 시계열을 병렬 조회. **조회된 종목만** 담아 반환한다.

    반환 dict 에 없는 코드 = 실데이터 없음 → 호출부에서 제외/사유 표기.
    """
    code_list = [c for c in codes if c]
    if not code_list:
        return {}
    series = await asyncio.gather(
        *[asyncio.to_thread(real_closes_sync, c, days, min_len) for c in code_list]
    )
    return {c: s for c, s in zip(code_list, series) if s}


async def fetch_ohlcv_map(
    codes: Iterable[str], days: int = 400, min_len: int = 60
) -> Dict[str, Dict[str, List[float]]]:
    """여러 종목의 OHLCV 를 병렬 조회. **조회된 종목만** 담아 반환한다.

    거래량까지 필요한 호출부(이상 감지 등)를 위한 것.
    """
    code_list = [c for c in codes if c]
    if not code_list:
        return {}
    series = await asyncio.gather(
        *[asyncio.to_thread(real_ohlcv_sync, c, days, min_len) for c in code_list]
    )
    return {c: s for c, s in zip(code_list, series) if s}


# ── 지수 등락률 ───────────────────────────────────────────────────────────────
#   ★왜 여기인가★ 장 마감 요약(스케줄러 텔레그램·푸시)과 앱의
#   `/api/ai/report/closing` 이 **같은 값**을 말해야 한다. 두 곳이 각자 FDR 을
#   부르면 한쪽만 고쳐질 때 서로 다른 지수를 적는다.

_KST_TZ = timezone(timedelta(hours=9))

# 코스피·코스닥 FDR 심볼. 키는 `ReportGenerator.generate_closing_report(market_data=)`
# 가 읽는 이름 그대로다.
INDEX_SYMBOLS: Dict[str, str] = {"kospi": "KS11", "kosdaq": "KQ11"}


def kst_today() -> str:
    """KST 벽시계 날짜(YYYY-MM-DD). 컨테이너 TZ(UTC)와 무관하다."""
    return datetime.now(timezone.utc).astimezone(_KST_TZ).strftime("%Y-%m-%d")


def real_index_change_sync(symbol: str, on_date: Optional[str] = None) -> Optional[float]:
    """``on_date`` 종가 기준 지수 등락률(%). 그날 봉이 없으면 ``None``.

    ★어제 것을 «오늘» 로 적지 않는다(§178)★ 휴장·데이터 지연이면 FDR 이 주는
    마지막 봉은 며칠 전 것이다. 날짜를 맞춰 보지 않으면 그 값이 고객 폰에
    「📌 오늘 지수: 코스피가 전일 대비 +1.20% 마감했습니다」 로 뜬다 — 오늘
    장을 본 적도 없이. 날짜가 어긋나면 값을 버리고 사유를 남긴다.
    """
    want = on_date or kst_today()
    df = _fdr_read(symbol, (date.today() - timedelta(days=20)).isoformat())
    try:
        if df is None or len(df) < 2 or "Close" not in getattr(df, "columns", []):
            return None
        dates = _index_dates(df)
        closes = [float(x) for x in df["Close"].tolist()]
        if len(dates) != len(closes):
            return None
        if dates[-1] != want:
            logger.info(
                "[price_history] %s 마지막 봉 %s ≠ %s — 등락률 미표기",
                symbol, dates[-1] or "?", want,
            )
            return None
        cur, prev = closes[-1], closes[-2]
        if cur <= 0 or prev <= 0:
            return None
        return round((cur - prev) / prev * 100.0, 2)
    except Exception as e:  # noqa: BLE001
        logger.debug("[price_history] 지수 등락률 파싱 실패 %s: %s", symbol, e)
        return None


async def fetch_index_changes(on_date: Optional[str] = None) -> Optional[Dict[str, float]]:
    """코스피·코스닥 등락률. **잰 것만** 담고, 하나도 못 재면 ``None``.

    반환 dict 에 없는 키 = 실데이터 없음 → 호출부가 「미연동」 으로 적는다.
    0.0 으로 메우지 않는다 — 그게 이 함수가 생긴 이유다.
    """
    want = on_date or kst_today()
    keys = list(INDEX_SYMBOLS)
    vals = await asyncio.gather(
        *[asyncio.to_thread(real_index_change_sync, INDEX_SYMBOLS[k], want) for k in keys]
    )
    out = {k: v for k, v in zip(keys, vals) if v is not None}
    return out or None


# ── 장 마감 «정각» 의 아직 안 올라온 봉 ───────────────────────────────────────
#   장 마감 요약 루프는 15:30:00 **정각**에 돈다(`ai_scheduler.CLOSING_REPORT_TIME`).
#   종가 단일가 매매가 그 시각에 끝나므로, FDR 이 감싸는 일봉 소스에 «오늘 봉» 이
#   그 순간 이미 올라와 있다는 보장이 없다. 안 올라와 있으면 날짜 검사가 값을 버려
#   (`real_index_change_sync`) 고객 폰에는 다시 「지수 등락률 미연동」 이 찍힌다 —
#   거짓말은 아니지만 고객은 여전히 못 본다.
#   ★공짜다★ 이미 올라와 있으면 첫 조회에서 끝나고 **한 순간도 기다리지 않는다.**
#   늦을 때만 기다리므로, 봉이 제때 오르는 경우 동작이 한 글자도 달라지지 않는다.
CLOSING_INDEX_RETRY_ATTEMPTS = 6      # 첫 조회를 포함한 횟수
CLOSING_INDEX_RETRY_DELAY_SEC = 60.0  # 최대 5분 늦춰진다(6회 = 첫 조회 + 5회 대기)


async def fetch_index_changes_settled(
    on_date: Optional[str] = None,
    attempts: Optional[int] = None,
    delay_sec: Optional[float] = None,
    sleep: Optional[Callable[[float], Awaitable[None]]] = None,
) -> Optional[Dict[str, float]]:
    """`fetch_index_changes` 를 **두 지수가 다 찰 때까지** 짧게 다시 물어본다.

    ★§178★ 기다린다고 없는 값을 지어내지 않는다. 끝까지 못 재면 종전과 똑같이
    ``None``(또는 «잰 것만» 담긴 반쪽 dict)을 돌려주고 호출부가 「미연동」 을 적는다.
    돌려주는 모양은 `fetch_index_changes` 와 완전히 같다.

    기다리는 값은 모듈 상수를 기본값으로 쓴다(**호출 시점에** 읽는다 — 테스트가
    상수를 갈아끼울 수 있어야 한다). 사람이 기다리는 HTTP 요청에서는 쓰지 마라 —
    이 함수는 배경 스케줄러 전용이다.
    """
    tries = CLOSING_INDEX_RETRY_ATTEMPTS if attempts is None else attempts
    wait = CLOSING_INDEX_RETRY_DELAY_SEC if delay_sec is None else delay_sec
    sleeper = sleep or asyncio.sleep
    tries = max(1, int(tries))
    want = set(INDEX_SYMBOLS)

    best: Optional[Dict[str, float]] = None
    for i in range(tries):
        got = await fetch_index_changes(on_date)
        if got and len(got) > len(best or {}):
            best = got
        if got and want.issubset(got):
            if i:
                logger.info(
                    "[price_history] 지수 봉이 %d회째(%.0f초 뒤) 올라왔다", i + 1, i * wait
                )
            return got
        if i == tries - 1:
            break
        logger.info(
            "[price_history] 지수 봉 아직 미확보(%d/%d) — %.0f초 뒤 다시 본다",
            i + 1, tries, wait,
        )
        await sleeper(wait)

    logger.info(
        "[price_history] 지수 봉 %d회 조회에도 미확보 — 잰 것만 돌려준다(%s)",
        tries, sorted(best) if best else "0개",
    )
    return best


def real_index_change_last_sync(
    symbol: str, max_age_days: int = 7
) -> Optional[Tuple[str, float]]:
    """마지막으로 **끝난** 거래일의 등락률과 그 날짜 ``(YYYY-MM-DD, %)``.

    ★왜 «오늘» 이 아니라 «마지막 거래일» 인가★ 장전 브리핑은 08:30 에 나간다.
    그 시각엔 「오늘 지수」라는 것이 아직 없다 — 고객이 볼 수 있는 가장 최근
    사실은 **직전 거래일 마감**이다. 그래서 `real_index_change_sync` 처럼
    날짜를 맞춰 버리면 장전 브리핑은 영원히 빈칸이 된다.

    대신 **날짜를 함께 돌려준다.** 호출부가 「9월 16일 마감 +1.20%」 처럼 날짜를
    밝혀 적게 하기 위해서다 — 날짜를 숨기면 며칠 전 값이 「전일대비」로 둔갑한다
    (§178). 봉이 ``max_age_days`` 보다 오래됐으면 버린다. 그 정도면 휴장이
    아니라 데이터가 끊긴 것이고, 끊긴 값을 최신인 양 보일 이유가 없다.
    """
    df = _fdr_read(symbol, (date.today() - timedelta(days=30)).isoformat())
    try:
        if df is None or len(df) < 2 or "Close" not in getattr(df, "columns", []):
            return None
        dates = _index_dates(df)
        closes = [float(x) for x in df["Close"].tolist()]
        if len(dates) != len(closes):
            return None
        last = dates[-1]
        if not last:
            return None
        age = (date.fromisoformat(kst_today()) - date.fromisoformat(last)).days
        if age < 0 or age > max_age_days:
            logger.info(
                "[price_history] %s 마지막 봉 %s — %d일 전이라 미표기",
                symbol, last, age,
            )
            return None
        cur, prev = closes[-1], closes[-2]
        if cur <= 0 or prev <= 0:
            return None
        return last, round((cur - prev) / prev * 100.0, 2)
    except Exception as e:  # noqa: BLE001
        logger.debug("[price_history] 직전 거래일 지수 파싱 실패 %s: %s", symbol, e)
        return None


async def fetch_last_index_changes(max_age_days: int = 7) -> Optional[Dict[str, Any]]:
    """직전 거래일 코스피·코스닥 등락률 + 그 날짜(``as_of``). 못 재면 ``None``.

    ★두 지수의 날짜가 어긋나면 오래된 쪽을 버린다★ 한 문장에 섞어 적으면
    고객은 둘 다 같은 날 것으로 읽는다. 없는 키 = 실데이터 없음이다 —
    여기서도 0.0 으로 메우지 않는다.
    """
    keys = list(INDEX_SYMBOLS)
    vals = await asyncio.gather(
        *[
            asyncio.to_thread(real_index_change_last_sync, INDEX_SYMBOLS[k], max_age_days)
            for k in keys
        ]
    )
    pairs = {k: v for k, v in zip(keys, vals) if v is not None}
    if not pairs:
        return None
    as_of = max(d for d, _ in pairs.values())
    out: Dict[str, Any] = {"as_of": as_of}
    for k, (d, pct) in pairs.items():
        if d == as_of:
            out[k] = pct
        else:
            logger.info(
                "[price_history] %s 봉 날짜 %s ≠ %s — 섞지 않고 버린다", k, d, as_of
            )
    return out
