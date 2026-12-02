"""국내주식 종목 검색 — 체험 고객이 '내가 아는 종목' 을 매매할 수 있게.

★왜 필요한가★ 모의투자에서 고를 수 있는 국내 종목이 **40개**(시그널 스캐너
유니버스)뿐이었다. 모바일은 그마저 안 쓰고 하드코딩 6종목이었다. "실제 프로그램을
체험한다" 는데 자기가 아는 종목이 목록에 없으면 체험이 되지 않는다.

FinanceDataReader 의 KRX 상장목록으로 **전 종목(약 2,900)** 을 검색한다. 코드와
종목명은 불변 사실이라 지어낼 여지가 없다.

★조회 실패 시 지어내지 않는다(§178)★ 목록을 못 받으면 빈 결과 + 사유를 돌려준다.
호출부는 기존 40종목 유니버스로 폴백하되 **'전체 검색이 아니다' 를 밝힌다.**

★캐시★ 상장목록은 하루에 바뀌어 봐야 몇 건이다. 매 검색마다 받으면 느리고
외부에 부담을 준다. 12시간 캐시로 충분하다.
"""
from __future__ import annotations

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

#: 상장목록 캐시 수명(초). 상장·폐지는 하루 단위 사건이다.
LISTING_TTL_SEC = 12 * 3600
#: 상장목록 **한 벌을 받는 데** 고객 요청이 내줄 수 있는 상한(초).
#  ★왜★ `fdr.StockListing("KRX")` 에는 타임아웃이 한 곳도 없었다. 시세 출처가
#  답을 멈추면 이 함수를 타는 요청은 **영영** 기다렸다 — 검색(`/api/paper/search`)·
#  거래대금 상위(`/public/top-markets`)·종목명 조회가 전부 그 길이다.
#  넘기면 이 요청만 «빈 목록 + 사유» 로 돌아가고, 받아오던 일은 **배경에서 마저
#  돌아 캐시를 채운다** — 헛수고가 아니라 다음 검색이 바로 나온다.
#  `0` 이면 안전장치를 끄고 종전대로 그 자리에서 끝까지 기다린다.
LISTING_BUDGET_SEC = float(os.environ.get("KR_LISTING_TIMEOUT_SEC", "8"))
#: (조회시각, [(code, name, market, marcap, caution)]) — 실패는 캐시하지 않는다.
_cache: Tuple[float, List[Tuple[str, str, str, float, str]]] | None = None

#: {코드: 최근 거래일 거래대금} — 상장목록을 읽는 **같은 조회**에서 함께 담는다.
#  ★행 모양은 건드리지 않는다★ 여기에 칸을 더하면 이 모듈의 계약을 쓰는 곳이 모두
#  깨진다(실제로 기존 테스트 14건이 깨졌다). 곁 사전이면 네트워크는 그대로 한 번이고
#  기존 계약도 그대로다. 랜딩의 '거래대금 상위' 스캔 범위가 이 값을 쓴다.
_amounts: dict = {}


def _caution_of(dept: str) -> str:
    """거래소가 지정한 소속부에서 **주의가 필요한 사실**만 뽑는다.

    ★막지 않고 알린다★ 관리종목도 스팩도 실전에서 살 수 있다. 모의에서만 막으면
    '모의가 실전과 다르다' 가 되고, 아무 말도 안 하면 고객이 모르고 산다.
    거래소가 지정한 사실을 그대로 전달할 뿐 좋다·나쁘다를 말하지 않는다
    (투자자문이 되지 않도록).
    """
    d = (dept or "").strip()
    if "관리종목" in d:
        return "관리종목"
    if "SPAC" in d.upper() or "스팩" in d:
        return "스팩"
    if "투자주의" in d or "환기" in d:
        return "투자주의환기"
    return ""

_CODE_RE = re.compile(r"^\d{6}$")


#: ★받아오는 일은 «한 번에 하나» 다★ 예산을 넘겨 포기한 요청이 쌓여도 KRX 를
#  그 수만큼 다시 부르지 않는다 — 이미 도는 조달에 함께 매달렸다가 제 예산이
#  다하면 각자 빈 목록으로 간다. 모듈 머리말의 "매 검색마다 받으면 느리고 외부에
#  부담을 준다" 를 예산을 붙이면서도 지키는 자리다.
_fetch_lock = threading.Lock()
_fetch_inflight: "Future | None" = None
_fetch_pool: ThreadPoolExecutor | None = None


def _fetcher() -> ThreadPoolExecutor:
    """조달 전용 스레드 하나. ★풀을 나눠 둔다★ 멎은 상장목록 조달이 시세·제안
    쪽 예산까지 먹으면 안 된다(`app/ai/fdr_budget.py` 가 나눠 둔 것과 같은 이유)."""
    global _fetch_pool
    if _fetch_pool is None:
        _fetch_pool = ThreadPoolExecutor(max_workers=1,
                                         thread_name_prefix="krx-listing")
    return _fetch_pool


def _load_listing() -> List[Tuple[str, str, str, float, str]]:
    """KRX 상장목록. 실패하면 빈 리스트 — 예외를 밖으로 던지지 않는다.

    ★예산 안에서만 기다린다★ 못 받으면 빈 리스트다. 부르는 쪽은 이미 그에 대한
    정직한 길을 갖고 있다(검색은 "가져오지 못해 검색할 수 없습니다" · 거래대금
    상위는 503 "준비하는 중" · 종목명은 ``None``). **새 사유를 짓지 않는다(§178).**
    """
    now = time.time()
    if _cache and (now - _cache[0]) < LISTING_TTL_SEC and _cache[1]:
        return _cache[1]

    if LISTING_BUDGET_SEC <= 0:
        return _fetch_listing()

    global _fetch_inflight
    with _fetch_lock:
        fut = _fetch_inflight
        if fut is None or fut.done():
            fut = _fetcher().submit(_fetch_listing)
            _fetch_inflight = fut
    try:
        return fut.result(timeout=LISTING_BUDGET_SEC)
    except _FuturesTimeout:
        logger.warning(
            "[kr_search] KRX 상장목록이 %.1f초 예산 안에 안 왔다 — "
            "이 요청은 빈 목록으로 가고 조달은 배경에서 계속된다", LISTING_BUDGET_SEC)
        return []
    except Exception:  # noqa: BLE001 — 조달 쪽이 던지면 목록 없음과 같다
        logger.warning("[kr_search] KRX 상장목록 조회 실패 — 검색 불가")
        return []


def _fetch_listing() -> List[Tuple[str, str, str, float, str]]:
    """실제 조달 + 캐시 채우기.

    ★포기한 회에도 이 함수는 끝까지 돈다★ 위에서 예산을 넘겨 빈 목록을 돌려줬어도
    이 스레드는 마저 받아 ``_cache`` 를 채운다 — 그래서 잠시 뒤 다시 치면 바로
    나온다(첫 조달은 실측 60~90초다).
    """
    global _cache
    now = time.time()
    try:
        import FinanceDataReader as fdr

        df = fdr.StockListing("KRX")
    except Exception:  # noqa: BLE001 — 네트워크/파싱 실패 = 목록 없음
        logger.warning("[kr_search] KRX 상장목록 조회 실패 — 검색 불가")
        return []

    rows: List[Tuple[str, str, str, float, str]] = []
    amounts: dict = {}
    try:
        caps = df["Marcap"] if "Marcap" in df.columns else [0] * len(df)
        depts = df["Dept"] if "Dept" in df.columns else [""] * len(df)
        # 거래대금 — 컬럼이 없는 버전이면 0 으로 두고, 호출부가 '알 수 없음' 으로 다룬다.
        amts = df["Amount"] if "Amount" in df.columns else [0] * len(df)
        for code, name, mkt, cap, dept, amt in zip(df["Code"], df["Name"],
                                                   df.get("Market", []), caps, depts, amts):
            code = str(code).strip()
            name = str(name).strip()
            # ★6자리 숫자 코드만★ ETN·ELW 등은 코드 체계가 달라 시세 경로가 다르다.
            if _CODE_RE.match(code) and name:
                try:
                    cap_f = float(cap)
                except (TypeError, ValueError):
                    cap_f = 0.0
                try:
                    amt_f = float(amt)
                except (TypeError, ValueError):
                    amt_f = 0.0
                if amt_f > 0:
                    amounts[code] = amt_f
                rows.append((code, name, str(mkt).strip(), cap_f,
                             _caution_of(str(dept))))
    except Exception:  # noqa: BLE001 — 컬럼 구성이 바뀐 경우
        logger.warning("[kr_search] 상장목록 형식이 예상과 다름 — 검색 불가")
        return []

    if rows:
        _cache = (now, rows)
        global _amounts
        _amounts = amounts
    return rows


def top_by_amount(limit: int = 20) -> List[dict]:
    """최근 거래일 **거래대금** 상위 종목. 못 가져오면 빈 목록.

    ★한 번에 받는다★ 상장목록 한 번이면 전 종목의 거래대금이 함께 온다 —
    종목마다 시세를 부르지 않는다.
    ★순위 근거는 거래대금 하나★ '인기'·'추천' 이 아니다. 거래가 많다는 사실뿐이다.
    ★거래소가 붙인 주의 표시는 함께 넘긴다★ 관리종목·스팩을 조용히 섞어 두지 않는다
    (막지도 않는다 — 실전에서 살 수 있는 종목이다).
    """
    rows = _load_listing()
    if not rows or not _amounts:
        return []
    out = [
        {"code": c, "name": n, "src": "kr", "market": m,
         "trade_amount": _amounts[c], "caution": ct}
        for c, n, m, _cap, ct in rows if c in _amounts
    ]
    out.sort(key=lambda x: x["trade_amount"], reverse=True)
    return out[:limit]


def search(query: str, limit: int = 30) -> dict:
    """코드 또는 종목명으로 검색.

    Returns:
        {"items": [{"code","name","market"}], "available": bool, "reason": str}

    정렬 기준(앞에서부터):
      ① 이름에서 **앞부분 일치**가 뒤쪽 일치보다 위
      ② 같으면 **시가총액이 큰 종목**이 위
    ②가 없으면 '삼성' 검색에 삼성전자가 코드순에 밀려 3번째로 나온다. 시가총액은
    상장목록이 주는 **사실**이라 지어내는 값이 아니다 — 인기순·추천순 같은
    주관적 순위가 아니므로 컴플라이언스상으로도 안전하다.
    """
    rows = _load_listing()
    if not rows:
        # ★없는 것을 약속하지 않는다★ 여기서 돌려주는 목록은 비어 있고, 이 사유를
        #   받아 '기본 종목' 을 대신 채워 주는 호출부도 없다. 종전 문구는
        #   "기본 종목만 표시합니다" 라고 말해 고객이 무언가 보일 것으로 읽었다.
        return {"items": [], "available": False,
                "reason": "거래소(KRX) 상장목록을 가져오지 못해 검색할 수 없습니다 — "
                          "잠시 후 다시 시도해 주세요."}

    q = (query or "").strip()
    if not q:
        return {"items": [], "available": True, "reason": ""}

    if _CODE_RE.match(q):
        hit = [r for r in rows if r[0] == q]
        return {"items": [{"code": c, "name": n, "market": m, "caution": ct}
                          for c, n, m, _cap, ct in hit],
                "available": True,
                "reason": "" if hit else "해당 종목코드를 찾지 못했습니다."}

    ql = q.lower()
    scored = []
    for code, name, mkt, cap, caution in rows:
        pos = name.lower().find(ql)
        if pos < 0:
            continue
        # 앞에서 일치할수록 위 · 같으면 시가총액이 큰 종목이 위(-cap 로 내림차순).
        scored.append((pos, -cap, code, name, mkt, caution))
    scored.sort()
    items = [{"code": c, "name": n, "market": m, "caution": ct}
             for _p, _c, c, n, m, ct in scored[:limit]]
    return {"items": items, "available": True,
            "reason": "" if items else "검색 결과가 없습니다."}


def resolve_name(code: str) -> Optional[str]:
    """종목코드 → 종목명. 모르면 ``None`` (코드만 보여주고 이름을 지어내지 않는다)."""
    for c, n, _m, _cap, _ct in _load_listing():
        if c == code:
            return n
    return None
