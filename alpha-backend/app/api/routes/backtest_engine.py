"""
backtest_engine.py — 백테스트 엔진 + 성과 투명성 API (신규, prefix /api/backtest)
===============================================================================
조건검색식·전략을 과거 캔들로 시뮬레이션해 승률·MDD·수익분포·거래수를 산출하고,
성과를 '수익보장 없이 숫자로만' 투명하게 제공한다.

재사용(중복 금지):
  - 캔들 소스:
      · 코인(업비트)      : app.api.routes.crypto_backtest.fetch_upbit_candles(페이지네이션)
      · 코인(업비트 분봉)  : app.api.routes.crypto._fetch_upbit_candles
      · 코인(코인원/빗썸)  : app.api.routes.crypto._fetch_coinone_candles / _fetch_bithumb_candles
      · 선물/글로벌        : app.api.routes.futures.get_futures_candles(ccxt 공개)
      · 국내·해외주식 일봉 : app.engine.backtester._load_real_prices(FinanceDataReader)
                             (005930 도 AAPL 도 같은 DataReader 가 받는다)
  - 지표/조건 평가        : app.ai.condition_engine (엔진이 내부에서 재사용)
  - 인증                  : app.api.deps.get_current_user
  - 전략 모델             : app.models.models.ScheduledStrategy

정직 원칙(§178): 캔들 부족 시 엔진이 status='insufficient_data' 로 정직 반환한다.
컴플라이언스: 미래 수익보장 문구 금지, 투자자문·일임 아님, '시스템트레이딩/예약 매매' 표기.

⚠️ 경로 주의: 레거시 POST /api/backtest/run(주식 분할매수 백테스트, alpha-desktop 사용 중)이
이미 존재하므로, 다자산 통합 엔진의 실행 엔드포인트는 POST /api/backtest/simulate 로 제공한다.
"""
from __future__ import annotations

import asyncio
import logging
import re
from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.database import get_db
from app.models.models import ScheduledStrategy, User
from app.services.backtest import engine as bt_engine
from app.services.backtest_usage import record_backtest_run

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/backtest", tags=["Backtest Engine"])

# us_stock 은 국내주식과 **같은 FDR 일봉**을 쓴다(실측 2026-08-26: AAPL 85봉·TSLA 85봉).
# 값을 나눠 받는 이유는 소스가 달라서가 아니라, 결과에 실려 나가는 asset_class 로
# 화면이 통화·시장을 갈라 표기하기 때문이다(AAPL 을 "원" 으로 찍지 않기 위해).
_VALID_ASSET_CLASSES = {"stock", "us_stock", "crypto", "futures"}

# 국내 선물·옵션 — 화면 셋(PC 등록 폼·PC 마켓 상세·폰 마켓 상세)은 이미 막았지만,
# **자동 업데이트를 안 받은 구버전 앱**은 여전히 여기까지 온다. 그 요청은
# `asset_class:'futures'` + 국내 파생 코드로 도착해 ccxt(binance)를 치고 캔들 0개로
# 돌아온다 — 고객 화면엔 '데이터 부족' 만 남아 종목 탓으로 읽힌다(§178: 사유가 엉뚱한
# 데로 옮겨 가는 것). 나가기 전에 같은 사유를 그대로 돌려준다.
#
# ★검증된 슬롯★ 구버전 데스크톱·폰 둘 다 `result.reason` 을 그대로 찍는다
# (`BacktestPreviewModal.tsx:169`, `alpha-mobile/app/marketplace-detail.tsx:494`).
# 새 필드를 만들면 구버전이 못 읽는다 — 기존 `insufficient_data` + `reason` 을 쓴다.
_KR_DERIVATIVE_ASSET_CLASSES = {"kr_futures", "kr_options"}

# KRX 파생 단축코드: 3자리 상품코드 + 월물 영문 1자 + 4자리(101S3000·101W9000·201S3320).
# ★4번째가 영문이어야 한다★ 이 조건이 없으면 binance 의 `1000PEPE` 같은 심볼이 같이
# 걸려 멀쩡한 글로벌 선물 백테스트가 죽는다. 국내주식 6자리·코인 'KRW-'·해외 티커
# (1~5글자)는 길이·모양이 달라 걸리지 않는다.
_KR_DERIVATIVE_CODE_RE = re.compile(r"^\d{3}[A-Z]\d{4}$")


def _kr_derivative_order_not_sent() -> bool:
    """국내 선물·옵션 주문이 증권사로 **전송되지 않는가**. 판정을 사본으로 만들지 않는다.

    PC·폰 사본(`liveOrderBlockedNotice.isLiveOrderBlockedAssetClass`)은 자산군 집합을
    손으로 적어 두지만 서버에는 ★그 사실의 원본★ 이 있다 —
    `kis_derivatives_broker._LIVE_ORDER_ENABLED`(`:42`). 그 스위치가 열리는 날 이 꼬리는
    ★같이 조용해진다★(PC 사본 주석이 약속해 둔 그 동작이다). 이 사유가 뜨는 자산군은
    `kr_futures`·`kr_options` 둘뿐이고 둘 다 그 어댑터로 주문이 나가므로, 자산군을 다시
    셀 필요가 없다.

    ★못 읽은 회는 「전송되지 않는다」 쪽이다(§178)★ 모듈을 못 불러오면 주문도 못 나간다 —
    되는 것처럼 넓혀 말하지 않는다.
    """
    try:
        from app.adapters import kis_derivatives_broker as _deriv
    except Exception:  # noqa: BLE001
        return True
    return not getattr(_deriv, "_LIVE_ORDER_ENABLED", False)


def _kr_derivative_block_reason(asset_class: str, symbol: str) -> Optional[str]:
    """국내 선물·옵션이라 과거 성과를 낼 수 없는 사유. 낼 수 있으면 None.

    ★확실할 때만 막는다★ 코인은 아예 보지 않는다(원화마켓 심볼이 이 모양일 수 없고,
    잘못 걸리면 되던 미리보기를 근거 없이 뺏는다). 모르는 모양은 통과시켜 지금처럼
    캔들 조회까지 가게 둔다 — 판정이 틀려도 동작이 나빠지지 않는 쪽.

    문구는 화면 가드(`alpha-desktop/src/lib/backtestPreviewScope.ts` ·
    `alpha-mobile/src/lib/backtestPreviewScope.ts`)와 **같은 말**이어야 한다.
    같은 고객이 신버전에서는 버튼 아래 붉은 상자로, 구버전에서는 모달 본문으로
    읽는데 말이 다르면 둘 중 하나가 거짓말이 된다.

    ★★2026-10-03 — 이 꼬리가 **갈라져 있었고 둘 다 거짓이었다**(§178)★★
    이 문장은 구버전 모달만 읽는 것이 아니다 — 예약매매 미리보기
    (`scheduled_strategy.preview_scheduled`)가 그대로 `unavailable_reason` 에 실어
    보내고, **지금 배포된** PC·폰이 그 값을 띄운다(`scheduledPreviewReason.ts` ·
    `scheduledPreviewGate.ts`). 그런데 꼬리는 「등록과 운용은 정상적으로 됩니다.」 였다.
      ⑴ ★「운용」 이 거짓★ `kis_derivatives_broker._LIVE_ORDER_ENABLED = False` 라
        조건이 맞아도 주문이 증권사로 **나가지 않는다**(모의도 같다 — `_place()` 의
        차단문은 `is_mock` 을 보지 않는다). 화면 사본 둘은 2026-09-07 에 이 말을
        고쳤는데(`c7f39db31`) **서버만 한 달 가까이 옛 말로 남아**, 같은 고객이 같은
        계좌를 두 문으로 보며 「주문은 안 나간다」 와 「운용은 정상」 을 같이 읽었다.
      ⑵ ★「등록」 도 절반만 참★ `986f6ccf2`(㊕) 뒤로 지표 진입 넷
        (RSI·MACD·이동평균·볼린저)은 바로 이 자산군에서 400·422 로 거절된다 —
        일봉이 없다는 **같은 까닭**이다. 그러니 「등록은 정상」 은 가격 진입에만 참이다.
    ⇒ 되는 것(가격이하·가격이상·즉시 진입의 등록·조건 감시·기록)과 안 되는 것
    (지표 진입 등록 · 주문 전송)을 **갈라 적는다**. 낱말은 새로 짓지 않았다 —
    「가격이하·가격이상·즉시 진입」 은 ㊕ 의 사유문이 쓰는 그 말이고
    (`scheduled_indicator_no_candles_reason`), 지표 넷 이름은
    `_INDICATOR_ENTRY_LABEL` 의 그 글자다.
    세 벌이 다시 갈라지지 않게 `tests/test_kr_derivative_note_parity.py` 가 이 문장과
    TS 두 파일을 **대조한다**.
    """
    ac = (asset_class or "").strip()
    code = (symbol or "").strip().upper()
    if ac == "crypto":
        return None
    if ac in _KR_DERIVATIVE_ASSET_CLASSES:
        label = "국내 선물" if ac == "kr_futures" else "국내 옵션"
    elif _KR_DERIVATIVE_CODE_RE.match(code):
        # 자산군은 접혀서 왔다('futures'). 상품코드로 가른다 — KRX 는 1xx 선물,
        # 2xx 콜옵션·3xx 풋옵션이다. 사유 문장은 어느 쪽이든 같다.
        label = "국내 옵션" if code[0] in ("2", "3") else "국내 선물"
    else:
        return None
    return (
        f"{label}은 과거 성과 미리보기를 아직 지원하지 않습니다 — 과거 일봉을 받아올 곳이 "
        "없어 어떤 종목코드를 넣어도 결과가 나오지 않습니다. 종목 문제가 아니니 다른 월물로 "
        "다시 눌러 보지 않으셔도 됩니다. 가격이하·가격이상·즉시 진입은 등록과 조건 감시·"
        "기록이 정상적으로 되고, 지표 진입(RSI·MACD·이동평균·볼린저)은 같은 까닭으로 "
        "등록되지 않습니다"
        + (" — 다만 이 자산군은 지금 주문이 증권사로 전송되지 않습니다"
           "(모의투자로 켜셔도 같습니다)."
           if _kr_derivative_order_not_sent() else ".")
    )
_FETCH_TIMEOUT_SEC = 20.0
_DEFAULT_LOOKBACK_DAYS = 180
_MAX_LOOKBACK_DAYS = 800


# ─────────────────────────────────────────────────────────────────────────────
# 요청/응답 스키마
# ─────────────────────────────────────────────────────────────────────────────
class BacktestRunRequest(BaseModel):
    symbol: str
    asset_class: str = "stock"          # 'stock' | 'us_stock' | 'crypto' | 'futures'
    interval: str = "1d"
    start: Optional[str] = None         # ISO 'YYYY-MM-DD' (선택)
    end: Optional[str] = None           # ISO 'YYYY-MM-DD' (선택)
    exchange: Optional[str] = None      # 코인/선물 거래소(선택): upbit|coinone|bithumb|binance ...
    lookback_days: Optional[int] = None  # start/end 미지정 시 조회 기간
    rule: Dict[str, Any]                # {"type":"condition"|"strategy", ...}


# ─────────────────────────────────────────────────────────────────────────────
# 캔들 조회 — 기존 소스 재사용 후 엔진 캔들 형태로 정규화(과거→최신)
# ─────────────────────────────────────────────────────────────────────────────
def _days_between(start: Optional[str], end: Optional[str], lookback: Optional[int]) -> int:
    if start and end:
        try:
            d0 = datetime.fromisoformat(start[:10]).date()
            d1 = datetime.fromisoformat(end[:10]).date()
            days = (d1 - d0).days
            if days > 0:
                return min(days + 5, _MAX_LOOKBACK_DAYS)
        except (ValueError, TypeError):
            pass
    if lookback and lookback > 0:
        return min(int(lookback), _MAX_LOOKBACK_DAYS)
    return _DEFAULT_LOOKBACK_DAYS


def _resolved_exchange(asset_class: str, exchange: Optional[str]) -> Optional[str]:
    """이 요청이 **실제로 어느 거래소 캔들로 도는가**(요청이 비었으면 갈래별 기본값).

    ★왜 한 벌인가★ 기본값이 `_fetch_crypto`·`_fetch_futures` 안에만 있어서, 화면은
    「무엇을 보냈는지」만 알고 「무엇으로 돌았는지」는 몰랐다. 같은 종목·같은 전략인데
    계좌에 따라 다른 숫자가 나오는데(빗썸 200봉 vs 업비트 180봉) 화면에 그 사실이
    없었다. 응답에 실으려면 폴백을 조회부와 **같은 한 벌**에서 얻어야 한다 —
    두 벌로 두면 화면이 「업비트」라고 적고 실제로는 빗썸으로 도는 회가 생긴다.

    주식 갈래(stock·us_stock)는 거래소 개념이 이 경로에 없다 → `None`.
    """
    e = (exchange or "").lower().strip()
    if asset_class == "crypto":
        return e or "upbit"
    if asset_class == "futures":
        return e or "binance"
    return None


async def _fetch_crypto(symbol: str, exchange: str, interval: str, days: int) -> List[Dict[str, Any]]:
    from app.api.routes import crypto as crypto_routes  # 지연 import(순환 방지)

    ex = _resolved_exchange("crypto", exchange) or "upbit"
    market = symbol.upper() if symbol.upper().startswith("KRW-") else f"KRW-{symbol.upper()}"
    sym = market.replace("KRW-", "")

    if ex == "coinone":
        raw = await crypto_routes._fetch_coinone_candles(sym, interval, min(days, 200))
        return list(reversed(raw))  # 코인원 chart 최신→과거 → 과거→최신
    if ex == "bithumb":
        raw = await crypto_routes._fetch_bithumb_candles(sym, interval, min(days, 200))
        return raw  # 빗썸 candlestick 과거→최신
    # 업비트(기본)
    if interval == "1d":
        from app.api.routes.crypto_backtest import fetch_upbit_candles  # 페이지네이션(일봉)
        return await fetch_upbit_candles(market, days)
    raw = await crypto_routes._fetch_upbit_candles(market, interval, min(days, 200))
    return list(reversed(raw))  # 업비트 분봉 최신→과거 → 과거→최신


async def _fetch_futures(symbol: str, exchange: str, interval: str, days: int) -> List[Dict[str, Any]]:
    from app.api.routes import futures as futures_routes  # 지연 import

    ex = _resolved_exchange("futures", exchange) or "binance"
    count = min(max(days, 30), 500)
    data = await futures_routes.get_futures_candles(
        symbol=symbol, exchange=ex, interval=interval, count=count
    )
    return (data or {}).get("candles", [])  # 이미 과거→최신, time=epoch ms


async def _fetch_stock(symbol: str, days: int) -> List[Dict[str, Any]]:
    from app.engine.backtester import _load_real_prices  # FDR 일봉(과거→최신)

    rows = await asyncio.to_thread(_load_real_prices, symbol, days)
    return rows or []


async def _fetch_candles(req: BacktestRunRequest, days: int) -> List[Dict[str, Any]]:
    """자산군별 캔들 소스 재사용 → 정규화된 엔진 캔들 리스트(과거→최신) 반환."""
    ac = req.asset_class
    if ac == "crypto":
        raw = await _fetch_crypto(req.symbol, req.exchange, req.interval, days)
    elif ac == "futures":
        raw = await _fetch_futures(req.symbol, req.exchange, req.interval, days)
    else:  # stock | us_stock — FDR DataReader 가 국내코드·해외티커를 같이 받는다
        raw = await _fetch_stock(req.symbol, days)
    candles = bt_engine.normalize_candles(raw)
    return _apply_date_window(candles, req.start, req.end)


def _apply_date_window(
    candles: List[Dict[str, Any]], start: Optional[str], end: Optional[str]
) -> List[Dict[str, Any]]:
    """ISO 날짜 캔들에 한해 start/end 구간 필터(best-effort). epoch 문자열은 건너뜀."""
    if not (start or end):
        return candles
    s = start[:10] if start else None
    e = end[:10] if end else None

    def _in_range(c: Dict[str, Any]) -> bool:
        d = str(c.get("date", ""))[:10]
        if not d or not d[:4].isdigit():  # ISO 아님(예: 선물 epoch) → 필터 미적용
            return True
        if s and d < s:
            return False
        if e and d > e:
            return False
        return True

    return [c for c in candles if _in_range(c)]


# ─────────────────────────────────────────────────────────────────────────────
# 캔들이 모자랄 때 — 왜 모자랐고 무엇을 하면 되는지
# ─────────────────────────────────────────────────────────────────────────────
# 엔진의 기본 사유는 "캔들 부족: N봉(최소 30봉 필요). 가짜 수익을 생성하지 않습니다(§178)."
# 하나뿐이라, **없는 종목코드 · 요청 기간이 좁음 · 상장 직후라 이력이 짧음 · 시세 소스가
# 잠깐 죽음** 이 전부 같은 문장으로 나갔다(실측 2026-08-28: 999999·ZZZZQQ·ZZZNOPE ·
# 005930 을 2026-08-01~08-06 창으로 → 넷 다 같은 문장). 정직하지만 **다음 행동이 없다.**
# 여기서 갈래를 나눠 각 갈래에 할 일을 붙인다. 숫자는 한 값도 바꾸지 않는다.
#
# ★검증된 슬롯★ 구버전 데스크톱·폰이 그대로 찍는 `result.reason` 에만 쓴다
# (`BacktestPreviewModal.tsx:169`, `alpha-mobile/app/marketplace-detail.tsx:494`).
# 새 필드를 만들면 구버전이 못 읽는다.
_SYMBOL_LABEL = {
    "stock": "종목코드",
    "us_stock": "티커",
    "crypto": "코인 심볼",
    "futures": "선물 심볼",
}


def _shortfall_reason(
    req: "BacktestRunRequest",
    bars: int,
    fetch_failed: bool,
) -> str:
    """캔들이 최소 봉수에 못 미친 이유 + 고객이 할 일. 갈래를 확실할 때만 나눈다."""
    label = _SYMBOL_LABEL.get(req.asset_class, "종목코드")
    sym = (req.symbol or "").strip()
    windowed = bool(req.start or req.end)

    if fetch_failed:
        # 소스가 던졌다 — 종목 문제라고 말하면 고객이 멀쩡한 코드를 계속 고쳐 넣는다.
        return (
            "과거 시세를 받아오지 못했습니다 — 시세 소스가 일시적으로 응답하지 않았습니다. "
            "잠시 뒤 다시 눌러 주세요. 종목 문제가 아니니 코드를 바꿔 넣지 않으셔도 됩니다."
        )

    if bars <= 0:
        base = (
            f"{label} '{sym}' 로 받아온 과거 봉이 한 건도 없습니다(최소 {bt_engine.MIN_BARS}봉 필요). "
            f"{label}에 오타가 없는지 확인해 주세요. 코드가 맞다면 상장 전이거나 상장폐지·"
            "거래정지된 종목일 수 있습니다."
        )
        if windowed:
            # 창이 걸려 있으면 창 때문에 0봉일 수도 있다 — 둘 다 말한다(단정하지 않는다).
            base += " 조회 기간을 좁혀 두셨다면 기간도 함께 넓혀 보세요."
        return base

    if windowed:
        return (
            f"요청하신 기간에는 봉이 {bars}개뿐입니다(최소 {bt_engine.MIN_BARS}봉 필요). "
            "시작일을 앞으로 당기거나 종료일을 뒤로 미뤄 기간을 넓혀 주세요. "
            f"{label} 문제가 아닙니다 — 이 기간 밖에는 봉이 있습니다."
        )

    return (
        f"이 {label}의 과거 봉이 {bars}개뿐입니다(최소 {bt_engine.MIN_BARS}봉 필요). "
        "최근 상장했거나 거래일이 적어 성과를 낼 만큼 이력이 쌓이지 않았습니다. "
        "이력이 더 쌓인 뒤에 다시 눌러 주시거나, 다른 종목으로 확인해 주세요."
    )

# ─────────────────────────────────────────────────────────────────────────────
# 1) POST /api/backtest/simulate — 다자산 통합 백테스트(조건식 or 전략)
# ─────────────────────────────────────────────────────────────────────────────
@router.post("/simulate", summary="백테스트 실행 (조건검색식 또는 전략 파라미터)")
async def run_simulation(
    req: BacktestRunRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """과거 캔들로 조건식/전략을 시뮬레이션해 성과 숫자를 산출한다.

    응답은 엔진 결과(status='ok'|'insufficient_data') + 요청 메타.
    수익을 보장하지 않으며, 결과는 참고용이다(투자자문·일임 아님).
    """
    if not (req.symbol or "").strip():
        raise HTTPException(400, "symbol 은 필수입니다")
    if req.asset_class not in _VALID_ASSET_CLASSES | _KR_DERIVATIVE_ASSET_CLASSES:
        raise HTTPException(400, f"asset_class 는 {sorted(_VALID_ASSET_CLASSES)} 중 하나여야 합니다")
    if not isinstance(req.rule, dict) or req.rule.get("type") not in ("condition", "strategy"):
        raise HTTPException(400, "rule.type 은 'condition' 또는 'strategy' 여야 합니다")

    # 나가기 전에 국내 선물·옵션을 거른다 — 바이낸스에 다녀와 봐야 캔들 0개다.
    kr_note = _kr_derivative_block_reason(req.asset_class, req.symbol)
    if kr_note:
        blocked = bt_engine._insufficient(0, req.interval, [], reason=kr_note)
        blocked["symbol"] = req.symbol
        blocked["asset_class"] = req.asset_class
        return blocked

    days = _days_between(req.start, req.end, req.lookback_days)

    fetch_failed = False
    try:
        candles = await asyncio.wait_for(_fetch_candles(req, days), timeout=_FETCH_TIMEOUT_SEC)
    except asyncio.TimeoutError:
        raise HTTPException(504, "캔들 조회 시간 초과")
    except Exception as e:  # noqa: BLE001
        logger.warning("[backtest] 캔들 조회 실패 %s/%s: %s", req.asset_class, req.symbol, e)
        fetch_failed = True
        candles = []

    try:
        result = await asyncio.to_thread(
            bt_engine.run_backtest, candles, req.rule, req.interval
        )
    except bt_engine.BacktestError as e:
        raise HTTPException(400, str(e))

    # 봉이 모자라 못 돌린 것이면 왜 모자랐는지·무엇을 하면 되는지로 사유를 바꾼다.
    # ★봉이 충분한데 낸 사유(조건식 지표 워밍업 부족)는 건드리지 않는다★ 그쪽이 더 구체적이다.
    bars = int((result.get("period") or {}).get("bars") or 0)
    if result.get("status") == "insufficient_data" and bars < bt_engine.MIN_BARS:
        result["reason"] = _shortfall_reason(req, bars, fetch_failed)

    result["symbol"] = req.symbol
    result["asset_class"] = req.asset_class
    # 어느 거래소 캔들로 돌았는지를 **에코**한다 — 화면이 제가 보낸 값을 적으면
    # 요청을 비운 회차(백엔드 기본값)와 저장된 전략 갈래에서 거짓이 된다(§178).
    ex_used = _resolved_exchange(req.asset_class, req.exchange)
    if ex_used:
        result["exchange"] = ex_used
    # ★사용량 한 회 — 성과가 **나온** 회차만 센다(§178)★ 「내 라이선스 › 백테스트
    # (최근 30일)」이 읽는 그 칸을 적는 자리다(`services/backtest_usage` 머리주석).
    # 캔들을 못 받아 `insufficient_data` 로 끝난 회차는 고객이 결과를 못 받았으니
    # 세지 않는다 — 위 조기 반환(국내 선물·옵션 차단)과 400/504 도 여기 못 온다.
    if result.get("status") == "ok":
        record_backtest_run(
            db, current_user.id,
            route="backtest.simulate", symbol=req.symbol,
            metadata={"asset_class": req.asset_class, "interval": req.interval},
        )
    return result


# ─────────────────────────────────────────────────────────────────────────────
# 2) GET /api/backtest/strategy/{id} — 저장된 예약 매매 전략을 최근 N개월 백테스트
# ─────────────────────────────────────────────────────────────────────────────
def _strategy_to_rule(s: ScheduledStrategy) -> Dict[str, Any]:
    """ScheduledStrategy(사용자 사전 동의 예약 매매) → 엔진 전략 rule 로 매핑."""
    entry_type = s.entry_condition_type or "market"
    if entry_type not in bt_engine._VALID_ENTRY_TYPES:
        entry_type = "market"  # 엔진 미지원 조건은 즉시진입으로 보수적 대체
    rule: Dict[str, Any] = {
        "type": "strategy",
        "entry": {"type": entry_type, "value": float(s.entry_value or 0.0)},
        "target_profit_pct": float(s.take_profit_pct or 0.0),
        "stop_loss_pct": float(s.stop_loss_pct or 0.0),
    }
    if (s.dca_max_tiers or 1) > 1 and (s.dca_drop_pct or 0) > 0:
        rule["dca"] = {
            "max_tiers": int(s.dca_max_tiers),
            "drop_pct": float(s.dca_drop_pct),
            "multiplier": float(s.dca_multiplier or 1.0),
        }
    return rule


@router.get("/strategy/{strategy_id}", summary="저장된 예약 매매 전략 백테스트 (최근 N개월)")
async def backtest_saved_strategy(
    strategy_id: int,
    months: int = Query(6, ge=1, le=24, description="백테스트 기간(개월)"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """본인이 등록한 예약 매매 전략을 과거 캔들로 검증한다(참고용, 수익보장 아님)."""
    s = db.query(ScheduledStrategy).filter(
        ScheduledStrategy.id == strategy_id,
        ScheduledStrategy.user_id == current_user.id,
    ).first()
    if not s:
        raise HTTPException(404, "전략 없음")

    rule = _strategy_to_rule(s)
    interval = "1d"
    days = min(int(months) * 31, _MAX_LOOKBACK_DAYS)
    req = BacktestRunRequest(
        symbol=s.symbol,
        asset_class=s.asset_class if s.asset_class in _VALID_ASSET_CLASSES else "stock",
        interval=interval,
        exchange=None,
        lookback_days=days,
        rule=rule,
    )

    try:
        candles = await asyncio.wait_for(_fetch_candles(req, days), timeout=_FETCH_TIMEOUT_SEC)
    except asyncio.TimeoutError:
        raise HTTPException(504, "캔들 조회 시간 초과")
    except Exception as e:  # noqa: BLE001
        logger.warning("[backtest] 전략 %s 캔들 조회 실패: %s", strategy_id, e)
        candles = []

    try:
        result = await asyncio.to_thread(bt_engine.run_backtest, candles, rule, interval)
    except bt_engine.BacktestError as e:
        raise HTTPException(400, str(e))

    result["strategy_id"] = s.id
    result["symbol"] = s.symbol
    result["symbol_name"] = s.symbol_name or ""
    result["asset_class"] = s.asset_class
    result["applied_rule"] = rule
    # 이 갈래는 위에서 `exchange=None` 을 박는다 — 즉 코인 전략은 계좌가 무엇이든
    # 언제나 업비트 캔들로 돈다. 숨기지 않고 그대로 적는다(§178).
    ex_used = _resolved_exchange(req.asset_class, req.exchange)
    if ex_used:
        result["exchange"] = ex_used
    # 사용량 한 회 — 위 `/simulate` 와 **같은 잣대**다(성과가 나온 회차만).
    if result.get("status") == "ok":
        record_backtest_run(
            db, current_user.id,
            route="backtest.strategy", symbol=s.symbol,
            metadata={"asset_class": s.asset_class, "strategy_id": s.id},
        )
    return result


# ─────────────────────────────────────────────────────────────────────────────
# 3) GET /api/backtest/performance/summary — 성과 투명성 집계(있는 데이터만)
# ─────────────────────────────────────────────────────────────────────────────
@router.get("/performance/summary", summary="성과 투명성 요약 (실현된 예약 매매 전략 통계)")
async def performance_summary(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """본인의 '청산 완료(exited)' 예약 매매 전략의 실현 성과를 숫자로만 투명 집계한다.

    §178: 실제 실현 데이터만 집계한다(합성·추정 금지). 데이터가 없으면 0/빈 값으로 정직 반환.
    미래 수익을 보장하지 않으며, 투자자문·일임이 아니다.
    """
    rows: List[ScheduledStrategy] = db.query(ScheduledStrategy).filter(
        ScheduledStrategy.user_id == current_user.id,
        ScheduledStrategy.status == "exited",
    ).all()

    closed = [r for r in rows if r.realized_pnl_pct is not None]
    n = len(closed)

    def _blank_group() -> Dict[str, Any]:
        return {"closed_count": 0, "win_count": 0, "win_rate": 0.0, "avg_return_pct": 0.0}

    by_asset: Dict[str, Dict[str, Any]] = {}
    total_wins = 0
    sum_pct = 0.0
    best: Optional[Dict[str, Any]] = None
    worst: Optional[Dict[str, Any]] = None

    for r in closed:
        pct = float(r.realized_pnl_pct or 0.0)
        sum_pct += pct
        is_win = pct > 0
        total_wins += 1 if is_win else 0

        g = by_asset.setdefault(r.asset_class or "unknown", _blank_group())
        g["closed_count"] += 1
        g["win_count"] += 1 if is_win else 0
        g["avg_return_pct"] += pct

        rec = {"strategy_id": r.id, "symbol": r.symbol, "realized_pnl_pct": round(pct, 4)}
        if best is None or pct > best["realized_pnl_pct"]:
            best = rec
        if worst is None or pct < worst["realized_pnl_pct"]:
            worst = rec

    for g in by_asset.values():
        c = g["closed_count"]
        g["win_rate"] = round(g["win_count"] / c * 100.0, 2) if c else 0.0
        g["avg_return_pct"] = round(g["avg_return_pct"] / c, 4) if c else 0.0

    # 참고: 진행 중(모니터링/보유) 전략 수도 함께 노출(투명성)
    active_count = db.query(ScheduledStrategy).filter(
        ScheduledStrategy.user_id == current_user.id,
        ScheduledStrategy.status.in_(["pending_entry", "entered"]),
    ).count()

    return {
        "generated_at": datetime.now().astimezone().isoformat(),
        "closed_count": n,
        "win_count": total_wins,
        "win_rate": round(total_wins / n * 100.0, 2) if n else 0.0,
        "avg_return_pct": round(sum_pct / n, 4) if n else 0.0,
        "best": best,
        "worst": worst,
        "by_asset_class": by_asset,
        "active_count": active_count,
        "notice": bt_engine.DISCLAIMER,
    }
