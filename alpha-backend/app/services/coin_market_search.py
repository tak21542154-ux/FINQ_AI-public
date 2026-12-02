"""업비트 원화마켓 종목 검색 (랜딩 조건 확인용).

왜 필요한가
  랜딩 '조건 확인' 이 국내주식·해외주식은 전 종목으로 열렸는데 코인만 칩 4개
  (비트코인·이더리움·리플·솔라나)에 묶여 있었다. 업비트 원화마켓은 실측 286종이다.
  "실제 시세로 내 규칙을 확인한다" 면서 자기가 보는 코인이 목록에 없으면 확인이 되지 않는다.

설계 원칙(국내·해외 검색 서비스와 같은 계약)
  · 코드·이름은 업비트가 주는 **사실**이다 — 지어낼 여지가 없다.
  · 목록을 못 가져오면 빈 결과 + 사유. 빈 목록을 성공처럼 주지 않는다(§178).
  · 12시간 캐시 — 상장·폐지는 하루 단위 사건이다. **실패는 캐시하지 않는다**
    (실패까지 캐시하면 반나절 동안 검색이 죽는다).
  · 원화마켓만 — BTC/USDT 마켓은 시세 경로가 달라 섞으면 안 된다.
"""
from __future__ import annotations

import json
import logging
import re
import threading
import time
import urllib.request
from typing import List, Optional, Tuple

logger = logging.getLogger(__name__)

_URL = "https://api.upbit.com/v1/market/all?isDetails=false"
_TTL_SEC = 12 * 3600
_TIMEOUT_SEC = 8

_CODE_RE = re.compile(r"^KRW-[A-Z0-9]{2,12}$")

_cache: Optional[Tuple[float, List[Tuple[str, str, str]]]] = None
_lock = threading.Lock()


def _load() -> List[Tuple[str, str, str]]:
    """(code, korean_name, english_name) 목록. 실패하면 빈 리스트."""
    global _cache
    now = time.time()
    if _cache and (now - _cache[0]) < _TTL_SEC and _cache[1]:
        return _cache[1]

    try:
        req = urllib.request.Request(_URL, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=_TIMEOUT_SEC) as r:
            data = json.load(r)
    except Exception as e:  # noqa: BLE001 — 네트워크/파싱 실패 = 목록 없음
        logger.warning("[coin_search] 업비트 마켓 목록 조회 실패 — 검색 불가: %s", e)
        return []

    rows: List[Tuple[str, str, str]] = []
    try:
        for m in data:
            code = str(m.get("market", "")).strip()
            if not _CODE_RE.match(code):
                continue          # 원화마켓만
            rows.append((code,
                         str(m.get("korean_name", "")).strip(),
                         str(m.get("english_name", "")).strip()))
    except Exception:  # noqa: BLE001 — 형태가 바뀐 경우
        logger.warning("[coin_search] 마켓 목록 형식이 예상과 다름 — 검색 불가")
        return []

    if rows:
        with _lock:
            _cache = (now, rows)
    return rows


def warm_up() -> None:
    """백그라운드로 목록을 미리 받아 둔다. 실패해도 아무 일도 일어나지 않는다."""
    threading.Thread(target=_load, name="warm-upbit-markets", daemon=True).start()


def search(query: str, limit: int = 30) -> dict:
    """코드·한글명·영문명으로 검색.

    Returns:
        {"items": [{"code","name","market"}], "available": bool, "reason": str}
        ``market`` 은 표시용으로 "업비트" 고정이다(원화마켓만 다루므로).

    정렬은 ① 코드 정확일치 ② 이름 앞부분 일치 ③ 이름 안 포함 ④ 코드가 짧은 순.
    거래대금 같은 순위 근거는 이 목록에 없다 — 없는 근거로 순위를 만들지 않는다.
    """
    rows = _load()
    if not rows:
        return {"items": [], "available": False,
                "reason": "코인 목록을 준비하고 있습니다 — 잠시 후 다시 검색해 주세요."}

    q = (query or "").strip()
    if not q:
        return {"items": [], "available": True, "reason": ""}

    qu = q.upper()
    scored = []
    for code, ko, en in rows:
        sym = code.split("-", 1)[1]
        if sym == qu or code == qu:
            rank = 0
        elif ko.startswith(q) or en.upper().startswith(qu) or sym.startswith(qu):
            rank = 1
        elif q in ko or qu in en.upper():
            rank = 2
        else:
            continue
        scored.append((rank, len(sym), code, ko or en))
    scored.sort()
    items = [{"code": c, "name": n, "market": "업비트"} for _r, _l, c, n in scored[:limit]]
    return {"items": items, "available": True,
            "reason": "" if items else "검색 결과가 없습니다."}


def resolve_name(code: str) -> Optional[str]:
    """코드 → 한글명. 모르면 ``None`` (코드만 보여주고 이름을 지어내지 않는다)."""
    for c, ko, en in _load():
        if c == code:
            return ko or en
    return None
