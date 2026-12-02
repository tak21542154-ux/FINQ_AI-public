"""
signal_scanner.py — 실데이터 기술적 신호 스캐너 (READ-ONLY)
==========================================================
"AI 포착종목"을 **난수 대신 실데이터 기술적 신호**로 산출한다.

정직 원칙(§178):
  - 실데이터만 사용(가짜/난수 금지). 데이터 없는 종목은 결과에서 제외.
  - 결과는 **"기술적 신호 기반 참고 후보"** — 투자자문·수익보장·일임 아님.
  - 주문/체결 코드 일절 없음. 오직 시세·캔들 조회(READ-ONLY).

데이터 소스:
  - 코인: 업비트 공개 REST (market/all, ticker, candles/days) — 무키·READ-ONLY.
  - 주식: FinanceDataReader(FDR) 일봉 — 무키·클라우드 안전.

지표(각 종목):
  - RSI(14)
  - 이동평균 5/20 골든크로스(+ 20/60 추세 정렬)
  - 거래량 급증(최근 / 평균 비율)
  - 단기 모멘텀(N봉 등락률)
  - MACD 히스토그램(모멘텀 전환)
  - 볼린저밴드 위치(밴드 대비 종가 — 평균회귀 후보)
→ 가중 합산하여 매수 매력도 score(0~1), action = 'BUY' | 'WATCH'.

성능: 유니버스 bounded, 비동기 병렬 fetch, 결과 캐시(모듈 전역).
과최적화 방지: 하드코딩 종목별 파라미터·미래참조(look-ahead) 없음. 모든 지표는
현재 시점까지의 종가/거래량에서만 계산한다.
"""
from __future__ import annotations

import asyncio
import logging
import time
from typing import Any, Dict, List, Optional, Tuple

import httpx

logger = logging.getLogger(__name__)

# ── 상수 ────────────────────────────────────────────────────────────────────
UPBIT_BASE = "https://api.upbit.com/v1"

COIN_UNIVERSE_SIZE = 25        # 업비트 KRW 거래대금 상위 N
STOCK_UNIVERSE_SIZE = 40       # KOSPI/KOSDAQ 유동성 상위 N (유니버스 리스트)
CANDLE_COUNT = 60              # 지표 계산용 최근 일봉 수 (MACD 26+9 안정화 위해 여유)
TOP_N = 10                     # 최종 반환 후보 수
CACHE_TTL = 90.0              # 초 — 결과 캐시(외부 호출 절감)

# RSI 임계
RSI_OVERSOLD = 35.0
RSI_LOW = 45.0
RSI_OVERBOUGHT = 70.0

# BUY 로 승격하는 score 하한
BUY_SCORE = 0.62

# ── 주식 유니버스 (KOSPI/KOSDAQ 유동성 상위, 종목코드→종목명) ──────────────────
# FDR 로 일봉 조회 가능한 대형/거래활발 종목. 데이터 없으면 자동 제외되므로 정직.
STOCK_UNIVERSE: List[Tuple[str, str]] = [
    ("005930", "삼성전자"), ("000660", "SK하이닉스"), ("373220", "LG에너지솔루션"),
    ("207940", "삼성바이오로직스"), ("005380", "현대차"), ("000270", "기아"),
    ("068270", "셀트리온"), ("105560", "KB금융"), ("055550", "신한지주"),
    ("035420", "NAVER"), ("035720", "카카오"), ("012330", "현대모비스"),
    ("006400", "삼성SDI"), ("051910", "LG화학"), ("005490", "POSCO홀딩스"),
    ("015760", "한국전력"), ("066570", "LG전자"), ("034020", "두산에너빌리티"),
    ("329180", "HD현대중공업"), ("011200", "HMM"), ("086790", "하나금융지주"),
    ("017670", "SK텔레콤"), ("010130", "고려아연"), ("096770", "SK이노베이션"),
    ("047810", "한국항공우주"), ("012450", "한화에어로스페이스"), ("042660", "한화오션"),
    ("352820", "하이브"), ("323410", "카카오뱅크"), ("263750", "펄어비스"),
    ("028260", "삼성물산"), ("032830", "삼성생명"), ("018260", "삼성에스디에스"),
    ("003670", "포스코퓨처엠"), ("009150", "삼성전기"), ("010950", "S-Oil"),
    ("259960", "크래프톤"), ("024110", "기업은행"), ("316140", "우리금융지주"),
    ("011070", "LG이노텍"),
]

# ── 모듈 전역 캐시 ────────────────────────────────────────────────────────────
_cache: Dict[str, Any] = {"ts": 0.0, "data": None}


# ─────────────────────────────────────────────────────────────────────────────
# 지표 계산 (numpy 불필요 — 순수 파이썬, 의존성 최소화)
# ─────────────────────────────────────────────────────────────────────────────
def _rsi(closes: List[float], period: int = 14) -> Optional[float]:
    """Wilder RSI. 데이터 부족 시 None."""
    if len(closes) < period + 1:
        return None
    gains = 0.0
    losses = 0.0
    # 최초 평균
    for i in range(1, period + 1):
        delta = closes[i] - closes[i - 1]
        if delta >= 0:
            gains += delta
        else:
            losses -= delta
    avg_gain = gains / period
    avg_loss = losses / period
    # 이후 Wilder 평활
    for i in range(period + 1, len(closes)):
        delta = closes[i] - closes[i - 1]
        gain = delta if delta > 0 else 0.0
        loss = -delta if delta < 0 else 0.0
        avg_gain = (avg_gain * (period - 1) + gain) / period
        avg_loss = (avg_loss * (period - 1) + loss) / period
    if avg_loss == 0:
        return 100.0
    rs = avg_gain / avg_loss
    return 100.0 - (100.0 / (1.0 + rs))


def _sma(values: List[float], n: int) -> Optional[float]:
    if len(values) < n:
        return None
    return sum(values[-n:]) / n


def _golden_cross(closes: List[float]) -> Tuple[bool, Optional[float], Optional[float]]:
    """5일선이 20일선 위 = 정배열/골든크로스 상태. (state, ma5, ma20)."""
    ma5 = _sma(closes, 5)
    ma20 = _sma(closes, 20)
    if ma5 is None or ma20 is None:
        return False, ma5, ma20
    return (ma5 > ma20), ma5, ma20


def _volume_surge(volumes: List[float], recent: int = 1, base: int = 20) -> Optional[float]:
    """최근 거래량 / 과거 평균 거래량 비율. 1.0=평균, 2.0=200%."""
    if len(volumes) < base + recent:
        return None
    recent_avg = sum(volumes[-recent:]) / recent
    base_avg = sum(volumes[-(base + recent):-recent]) / base
    if base_avg <= 0:
        return None
    return recent_avg / base_avg


def _momentum(closes: List[float], n: int = 5) -> Optional[float]:
    """N봉 전 대비 등락률(%)."""
    if len(closes) < n + 1:
        return None
    past = closes[-(n + 1)]
    if past <= 0:
        return None
    return (closes[-1] - past) / past * 100.0


def _macd_hist(closes: List[float]) -> Tuple[Optional[float], Optional[float]]:
    """MACD 히스토그램의 (최신, 직전) 값. 데이터 부족/결측 시 (None, None).

    표준 MACD(12,26,9). 히스토그램>0=상승 모멘텀, 상승 전환(직전<=0→최신>0)=매수 신호.
    app.engine.indicators.macd 재사용(중복 구현 금지).
    """
    # MACD(26) + signal(9) 안정화에 ~35봉 필요
    if len(closes) < 35:
        return None, None
    try:
        from app.engine.indicators import macd as _macd
        hist = _macd(closes).get("histogram") or []
    except Exception:  # noqa: BLE001 — 지표 실패는 정직하게 결측 처리
        return None, None
    vals = [h for h in hist if h is not None]
    if not vals:
        return None, None
    latest = vals[-1]
    prev = vals[-2] if len(vals) >= 2 else None
    return latest, prev


def _bb_position(closes: List[float], period: int = 20) -> Optional[float]:
    """볼린저밴드 내 종가 위치(0=하단, 0.5=중앙, 1=상단). 밴드 폭 0/결측 시 None.

    낮을수록(<=0.2) 하단 눌림 = 평균회귀 매수 후보, 높을수록(>=0.9) 상단 과열.
    """
    if len(closes) < period:
        return None
    try:
        from app.engine.indicators import bollinger_bands as _bb
        band = _bb(closes, period=period)
    except Exception:  # noqa: BLE001
        return None
    upper = band.get("upper", [])
    lower = band.get("lower", [])
    if not upper or not lower or upper[-1] is None or lower[-1] is None:
        return None
    up = float(upper[-1])
    lo = float(lower[-1])
    if up <= lo:
        return None
    return (closes[-1] - lo) / (up - lo)


def compute_signal(
    closes: List[float],
    volumes: List[float],
) -> Optional[Dict[str, Any]]:
    """
    캔들(종가/거래량 시계열)에서 기술적 신호를 계산해 score/action/reason 반환.
    데이터가 지표 계산에 부족하면 None (→ 호출자가 제외).

    score(0~1): 여러 신호를 가중 합산한 매수 매력도. 예측·수익보장 아님.
    """
    if not closes or len(closes) < 21:
        return None

    rsi = _rsi(closes, 14)
    cross_up, ma5, ma20 = _golden_cross(closes)
    ma60 = _sma(closes, 60)
    surge = _volume_surge(volumes) if volumes else None
    mom = _momentum(closes, 5)
    macd_hist, macd_prev = _macd_hist(closes)
    bb_pos = _bb_position(closes)

    if rsi is None or ma5 is None or ma20 is None:
        return None

    reasons: List[str] = []
    score = 0.0

    # ── 가중치(합계 상한 ≈ 1.0). 여러 신호가 함께 정렬될 때만 BUY 로 승격 ──────────
    # 1) RSI (0.22) — 과매도일수록 매수 매력↑, 과매수는 감점
    if rsi <= RSI_OVERSOLD:
        score += 0.22
        reasons.append(f"RSI {rsi:.0f} 과매도")
    elif rsi <= RSI_LOW:
        score += 0.13
        reasons.append(f"RSI {rsi:.0f} 반등권")
    elif rsi >= RSI_OVERBOUGHT:
        score -= 0.12
        reasons.append(f"RSI {rsi:.0f} 과열")
    else:
        score += 0.05
        reasons.append(f"RSI {rsi:.0f} 중립")

    # 2) 이동평균 추세 (0.20) — 5>20 정배열 기본, 20>60 이면 중기 추세 가점
    if cross_up:
        gap = (ma5 - ma20) / ma20 * 100.0 if ma20 else 0.0
        score += 0.15
        reasons.append(f"5>20 정배열(+{gap:.1f}%)")
        if ma60 is not None and ma20 > ma60:
            score += 0.05
            reasons.append("20>60 중기상승")
    else:
        reasons.append("5<20 역배열")

    # 3) 거래량 급증 (0.15)
    if surge is not None:
        pct = surge * 100.0
        if surge >= 2.0:
            score += 0.15
            reasons.append(f"거래량 {pct:.0f}%")
        elif surge >= 1.3:
            score += 0.09
            reasons.append(f"거래량 {pct:.0f}%")
        else:
            reasons.append(f"거래량 {pct:.0f}%")

    # 4) 단기 모멘텀 (0.13) — 완만한 상승을 선호(급등은 과열로 절제)
    if mom is not None:
        if 0.5 <= mom <= 8.0:
            score += 0.13
            reasons.append(f"5일 +{mom:.1f}%")
        elif mom > 8.0:
            score += 0.06
            reasons.append(f"5일 +{mom:.1f}%(급등)")
        elif mom <= -5.0:
            score -= 0.05
            reasons.append(f"5일 {mom:.1f}%")
        else:
            reasons.append(f"5일 {mom:+.1f}%")

    # 5) MACD 히스토그램 (0.18) — 상승 전환/양수 모멘텀
    if macd_hist is not None:
        if macd_prev is not None and macd_prev <= 0 < macd_hist:
            score += 0.18
            reasons.append("MACD 상승전환")
        elif macd_hist > 0:
            score += 0.10
            reasons.append("MACD 양(+)")
        elif macd_hist < 0:
            score -= 0.05
            reasons.append("MACD 음(-)")

    # 6) 볼린저밴드 위치 (0.10) — 하단 눌림=평균회귀 후보 가점, 상단 과열 감점
    if bb_pos is not None:
        if bb_pos <= 0.2:
            score += 0.10
            reasons.append("BB 하단권")
        elif bb_pos >= 0.9:
            score -= 0.05
            reasons.append("BB 상단권")

    # score 클램프 0~1
    score = max(0.0, min(1.0, score))
    action = "BUY" if score >= BUY_SCORE else "WATCH"

    return {
        "action": action,
        "score": round(score, 3),
        "reason": " · ".join(reasons),
        "rsi": round(rsi, 1),
        "ma5": round(ma5, 2),
        "ma20": round(ma20, 2),
        "vol_ratio": round(surge, 2) if surge is not None else None,
        "momentum": round(mom, 2) if mom is not None else None,
        "macd_hist": round(macd_hist, 4) if macd_hist is not None else None,
        "bb_pos": round(bb_pos, 3) if bb_pos is not None else None,
    }


# ─────────────────────────────────────────────────────────────────────────────
# 제안 전략 (전략매매 간편 등록용) — 실데이터 지표에서만 파생, 난수 금지
# ─────────────────────────────────────────────────────────────────────────────
# ⚠️ §178: 이 값은 '기술적 지표에서 파생한 참고 파라미터'일 뿐 투자자문·수익보장 아님.
#    사용자가 [예]를 눌러 예약매매(사전동의)로 등록할 때의 기본값 제안에만 쓰인다.
#
# 파생 논리(모두 지표 기반, 합리적 범위 클램프):
#   drop_pct(차수 간 하락폭) — 변동성(모멘텀 절대값)·거래량 급증이 클수록 넓게(3~10%).
#   tiers(회차)             — 과매도(RSI 낮음)·거래량 급증일수록 적극적으로 늘림(1~10).
#   multiplier(배수)        — 과매도 강도에 비례해 물타기 배수 상향(1~4).
#   take_profit_pct(목표선) — 변동성이 클수록 목표도 넓게(3~10%).
#   stop_loss_pct(손절선)   — 목표선 대비 여유 있게, 회차가 많을수록 넓게(3~15%).
def _clamp(v: float, lo: float, hi: float) -> float:
    return max(lo, min(hi, v))


def _suggest_strategy(sig: Dict[str, Any]) -> Dict[str, Any]:
    """compute_signal 결과(실지표)에서 전략매매 제안 파라미터 산출. 난수 없음."""
    rsi = sig.get("rsi")
    vol_ratio = sig.get("vol_ratio")   # 1.0=평균, 2.0=200%
    momentum = sig.get("momentum")     # 최근 5봉 등락률 %
    bb_pos = sig.get("bb_pos")         # 0=밴드하단, 1=밴드상단

    # 안전 기본값(지표 결측 시)
    rsi_v = float(rsi) if isinstance(rsi, (int, float)) else 50.0
    vol_v = float(vol_ratio) if isinstance(vol_ratio, (int, float)) else 1.0
    mom_abs = abs(float(momentum)) if isinstance(momentum, (int, float)) else 3.0

    # 변동성 프록시: 최근 등락 크기 + 거래량 초과분. 클수록 폭을 넓게 잡는다.
    volatility = mom_abs + max(0.0, (vol_v - 1.0)) * 4.0

    # 과매도 강도(0~1): RSI 기반 + 볼린저 하단 눌림을 결합(둘 다 낮을수록 강함).
    oversold_rsi = _clamp((60.0 - rsi_v) / 30.0, 0.0, 1.0)
    if isinstance(bb_pos, (int, float)):
        oversold_bb = _clamp(1.0 - float(bb_pos) / 0.5, 0.0, 1.0)  # bb_pos<=0.5 구간에서 상승
        oversold = _clamp(0.7 * oversold_rsi + 0.3 * oversold_bb, 0.0, 1.0)
    else:
        oversold = oversold_rsi

    # drop_pct — 기본 4% + 변동성 가중. 3~10% 클램프.
    drop_pct = _clamp(3.5 + volatility * 0.5, 3.0, 10.0)

    # tiers — 기본 2 + 과매도/거래량 가중. 1~10 클램프.
    tiers = int(round(_clamp(2.0 + oversold * 4.0 + max(0.0, vol_v - 1.3) * 2.0, 1.0, 10.0)))

    # multiplier — 과매도일수록 물타기 배수↑. 1~4 클램프.
    multiplier = round(_clamp(1.0 + oversold * 2.0, 1.0, 4.0), 1)

    # take_profit_pct — 변동성이 클수록 목표도 넓게. 3~10% 클램프.
    take_profit_pct = _clamp(3.0 + volatility * 0.45, 3.0, 10.0)

    # stop_loss_pct — 목표 대비 여유 + 회차가 많을수록 넓게. 3~15% 클램프.
    stop_loss_pct = _clamp(take_profit_pct + 2.0 + tiers * 0.7, 3.0, 15.0)

    return {
        "drop_pct": round(drop_pct, 1),
        "tiers": tiers,
        "multiplier": multiplier,
        "take_profit_pct": round(take_profit_pct, 1),
        "stop_loss_pct": round(stop_loss_pct, 1),
    }


# ─────────────────────────────────────────────────────────────────────────────
# 코인 (업비트 공개 REST, READ-ONLY)
# ─────────────────────────────────────────────────────────────────────────────
async def _coin_universe(
    client: httpx.AsyncClient, limit: Optional[int] = None
) -> List[Dict[str, str]]:
    """업비트 KRW 마켓 거래대금 상위 N. (market, korean_name) 리스트.

    `limit` 미지정이면 AI 추천 레인이 쓰는 기존 `COIN_UNIVERSE_SIZE` 그대로다
    (동작 변화 없음). 조건검색은 더 넓은 유니버스를 쓰므로 값을 넘긴다.
    """
    try:
        r = await client.get(f"{UPBIT_BASE}/market/all", params={"isDetails": "false"})
        r.raise_for_status()
        markets = [m for m in r.json() if str(m.get("market", "")).startswith("KRW-")]
    except Exception as e:
        logger.warning("[scanner] 업비트 마켓 목록 조회 실패: %s", e)
        return []
    if not markets:
        return []

    name_by_market = {m["market"]: m.get("korean_name", m["market"]) for m in markets}
    codes = list(name_by_market.keys())

    # 거래대금(acc_trade_price_24h) 조회 — 업비트 ticker 는 다건 조회 지원
    accs: Dict[str, float] = {}
    # 마켓 수가 많으므로 100개씩 끊어 조회
    for i in range(0, len(codes), 100):
        chunk = codes[i:i + 100]
        try:
            tr = await client.get(f"{UPBIT_BASE}/ticker", params={"markets": ",".join(chunk)})
            tr.raise_for_status()
            for t in tr.json():
                accs[t["market"]] = float(t.get("acc_trade_price_24h", 0) or 0)
        except Exception as e:
            logger.debug("[scanner] ticker chunk 실패: %s", e)

    ranked = sorted(codes, key=lambda c: accs.get(c, 0.0), reverse=True)
    top = ranked[: (limit or COIN_UNIVERSE_SIZE)]
    return [{"market": c, "name": name_by_market.get(c, c)} for c in top]


async def _scan_coin(client: httpx.AsyncClient, market: str, name: str) -> Optional[Dict[str, Any]]:
    """단일 코인 일봉 조회 + 신호 계산. 실패/부족 시 None."""
    try:
        r = await client.get(
            f"{UPBIT_BASE}/candles/days",
            params={"market": market, "count": CANDLE_COUNT},
        )
        r.raise_for_status()
        raw = r.json()
    except Exception as e:
        logger.debug("[scanner] 코인 캔들 실패 %s: %s", market, e)
        return None
    if not raw or len(raw) < 21:
        return None

    # 업비트는 최신순 → 과거순으로 뒤집는다
    raw = list(reversed(raw))
    closes = [float(c["trade_price"]) for c in raw]
    volumes = [float(c.get("candle_acc_trade_price", 0) or 0) for c in raw]

    sig = compute_signal(closes, volumes)
    if sig is None:
        return None

    return {
        "code": market,                 # 예: KRW-BTC
        "name": name,
        "asset": "coin",
        "action": sig["action"],
        "score": sig["score"],
        "reason": sig["reason"],
        "suggested": _suggest_strategy(sig),   # 실지표 파생 전략매매 제안(§178 참고용)
    }


async def _scan_all_coins() -> List[Dict[str, Any]]:
    async with httpx.AsyncClient(timeout=10, headers={"Accept": "application/json"}) as client:
        universe = await _coin_universe(client)
        if not universe:
            return []
        tasks = [_scan_coin(client, u["market"], u["name"]) for u in universe]
        results = await asyncio.gather(*tasks, return_exceptions=True)

    out: List[Dict[str, Any]] = []
    for res in results:
        if isinstance(res, dict):
            out.append(res)
    return out


# ─────────────────────────────────────────────────────────────────────────────
# 주식 (FinanceDataReader 일봉) — FDR 는 동기 라이브러리라 스레드풀에서 실행
# ─────────────────────────────────────────────────────────────────────────────
def _scan_stock_sync(code: str, name: str) -> Optional[Dict[str, Any]]:
    """단일 종목 FDR 일봉 조회 + 신호 계산 (블로킹). 실패/부족 시 None."""
    try:
        import FinanceDataReader as fdr  # 지연 import (cold start 회피)
        from datetime import date, timedelta

        start = (date.today() - timedelta(days=90)).isoformat()
        df = fdr.DataReader(code, start)
    except Exception as e:
        logger.debug("[scanner] 주식 FDR 실패 %s: %s", code, e)
        return None
    if df is None or len(df) < 21:
        return None

    try:
        closes = [float(x) for x in df["Close"].tolist()]
        volumes = [float(x) for x in df["Volume"].tolist()] if "Volume" in df.columns else []
    except Exception:
        return None

    sig = compute_signal(closes, volumes)
    if sig is None:
        return None

    return {
        "code": code,                   # 예: 005930
        "name": name,
        "asset": "stock",
        "action": sig["action"],
        "score": sig["score"],
        "reason": sig["reason"],
        "suggested": _suggest_strategy(sig),   # 실지표 파생 전략매매 제안(§178 참고용)
    }


#: FDR 동시 호출 상한 — 종전엔 30종을 한꺼번에 `to_thread` 로 던져 기본 실행기(2vCPU 서버는
#: 워커 6개)를 통째로 점유했고, FDR(내부 requests, 타임아웃 없음)이 늦으면 다른 `to_thread`
#: 사용자까지 전부 기다렸다(2026-10-28 운영 멎음 조사). 넷이면 60초 안에 30종이 끝난다.
STOCK_SCAN_CONCURRENCY = 4
#: 스캔 전체 상한(초) — 넘기면 캐시/503 으로 정직하게 끝낸다. 루프를 붙잡지 않는다.
SCAN_TIMEOUT_SEC = 60.0
_stock_scan_sema: Optional[asyncio.Semaphore] = None


def _sema() -> asyncio.Semaphore:
    global _stock_scan_sema
    if _stock_scan_sema is None:
        _stock_scan_sema = asyncio.Semaphore(STOCK_SCAN_CONCURRENCY)
    return _stock_scan_sema


async def _scan_stock_bounded(code: str, name: str) -> Optional[Dict[str, Any]]:
    async with _sema():
        return await asyncio.to_thread(_scan_stock_sync, code, name)


async def _scan_all_stocks() -> List[Dict[str, Any]]:
    universe = STOCK_UNIVERSE[:STOCK_UNIVERSE_SIZE]
    # 동기 FDR 호출들을 스레드풀에서 **제한 병렬**(STOCK_SCAN_CONCURRENCY) 실행
    tasks = [_scan_stock_bounded(code, name) for code, name in universe]
    results = await asyncio.gather(*tasks, return_exceptions=True)

    out: List[Dict[str, Any]] = []
    for res in results:
        if isinstance(res, dict):
            out.append(res)
    return out


# ─────────────────────────────────────────────────────────────────────────────
# 공개 진입점
# ─────────────────────────────────────────────────────────────────────────────
# ── 시장 국면 게이트 ────────────────────────────────────────────────────────

# 위험회피 국면에서 BUY 를 WATCH 로 내리는 score 여유 — 경계선 바로 위의 약한 신호만.
REGIME_WEAK_MARGIN = 0.08


def _peek_events() -> Dict[str, Any]:
    """경제지표 일정 캐시를 **네트워크 없이** 읽어 신호에 붙일 요약을 만든다.

    스캔 경로가 외부 HTTP 에 묶이지 않게 `peek_calendar()` 만 쓴다. 캐시가 없으면
    빈 dict 이고, 그때는 화면이 일정 블록을 그리지 않는다(가짜 일정 금지).
    """
    from app.services.economic_calendar import event_risk, peek_calendar

    try:
        cal = peek_calendar()
    except Exception:  # noqa: BLE001 — 참고 정보라 스캔을 실패시키지 않는다
        return {}
    return event_risk(cal) if cal else {}


def _apply_regime_gate(items: List[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    """마지막 시장 국면 스냅샷을 신호에 반영한다 — **네트워크를 타지 않는다**.

    · `caution`  : BUY 항목에 국면 사유만 붙인다(행동 변경 없음).
    · `restrict` : score 가 `BUY_SCORE + REGIME_WEAK_MARGIN` 미만인 **약한** BUY 만
      WATCH 로 내린다. 강한 기술적 신호는 그대로 둔다 — 국면 하나로 전부 지우면
      급락 뒤 반등 신호까지 사라진다.
    스냅샷이 없거나 판정 불가면 아무것도 하지 않고 `None` 을 돌려준다.
    """
    from app.services.market_regime import regime_gate

    regime = regime_gate()
    if not regime:
        return None
    gate = regime.get("gate") or "normal"
    score, label = regime.get("score"), regime.get("label")
    head = f"시장 국면 {label}({score}/100)"
    for item in items:
        if item.get("action") != "BUY":
            continue
        if gate == "caution":
            item["regime_note"] = f"{head} — 국면이 우호적이지 않습니다(참고)."
        elif gate == "restrict" and float(item.get("score") or 0.0) < BUY_SCORE + REGIME_WEAK_MARGIN:
            item["base_action"] = "BUY"
            item["action"] = "WATCH"
            item["regime_note"] = (
                f"{head} — 위험회피 국면이라 약한 매수 신호를 대기(WATCH)로 내렸습니다."
            )
    return regime


async def scan(force: bool = False) -> Dict[str, Any]:
    """
    코인+주식 유니버스를 스캔해 상위 TOP_N 기술적 신호 후보 반환.
    60초 모듈 캐시. force=True 시 캐시 무시.

    반환:
      {
        "generated_at": iso,
        "universe": {"coin": n, "stock": m},
        "total": k,
        "items": [ {code, name, asset, action, score, reason}, ... ],  # score 내림차순
        "regime": 국면 스냅샷 또는 None,
        "events": 다가오는 고중요도 지표 요약(없으면 {})
      }
    """
    now = time.time()
    if not force and _cache["data"] is not None and (now - _cache["ts"]) < CACHE_TTL:
        return _cache["data"]

    from datetime import datetime, timezone

    # 코인·주식 병렬 스캔 — ★전체 상한 SCAN_TIMEOUT_SEC★ 넘기면 마지막 캐시를 돌려주고,
    #   캐시도 없으면 TimeoutError 를 올려 라우트가 503 으로 정직하게 끝낸다.
    try:
        coins, stocks = await asyncio.wait_for(
            asyncio.gather(_scan_all_coins(), _scan_all_stocks(), return_exceptions=True),
            timeout=SCAN_TIMEOUT_SEC,
        )
    except asyncio.TimeoutError:
        logger.warning("[scanner] 스캔이 %.0f초를 넘겨 중단 — 캐시 %s", SCAN_TIMEOUT_SEC,
                       "반환" if _cache["data"] is not None else "없음(503)")
        if _cache["data"] is not None:
            return _cache["data"]
        raise
    if isinstance(coins, Exception):
        logger.warning("[scanner] 코인 스캔 예외: %s", coins)
        coins = []
    if isinstance(stocks, Exception):
        logger.warning("[scanner] 주식 스캔 예외: %s", stocks)
        stocks = []

    merged = list(coins) + list(stocks)
    # score 내림차순, 동점이면 BUY 우선
    merged.sort(key=lambda x: (x["score"], 1 if x["action"] == "BUY" else 0), reverse=True)
    top = merged[:TOP_N]
    regime = _apply_regime_gate(top)
    events = _peek_events()

    result = {
        # ★시간대를 붙여 내보낸다★ 종전에는 `datetime.now()`(naive) 라 서버 프로세스
        # 시간대에 따라 꼬리표 없는 문자열이 나갔고, 폰 「AI 포착」 화면이 그것을
        # 그대로 잘라 찍어 고객이 9시간 어긋난 시각을 봤다. 이 파일 밖의 같은 칸
        # (`api/routes/ai.py`·`ai/condition_engine.py`)은 이미 UTC 를 못 박고 있다.
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "universe": {"coin": len(coins), "stock": len(stocks)},
        "total": len(top),
        "buy_count": sum(1 for x in top if x["action"] == "BUY"),
        "watch_count": sum(1 for x in top if x["action"] == "WATCH"),
        # 시장 국면 스냅샷이 살아 있을 때만 붙는다 — 없으면 None(게이트 미적용).
        "regime": regime,
        # 다가오는 고중요도 지표 일정(참고용·게이트 미적용). 캐시가 없으면 빈 dict.
        "events": events,
        "items": top,
    }
    _cache["ts"] = now
    _cache["data"] = result
    return result
