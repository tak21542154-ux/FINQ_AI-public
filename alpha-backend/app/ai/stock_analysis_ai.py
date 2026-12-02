"""stock_analysis_ai.py — 종목 종합 AI 서술 분석 서비스 (신규, AI백엔드 트랙 소유)
================================================================================
종목 하나에 대해 ★기술적·기본적(재무)·호가★를 종합해 **서술형 분석**을 돌려준다.
`perspective` 를 실으면 「투자 관점(페르소나) 체크리스트」 렌즈가 얹힌다 — 렌즈는
'무엇을 보는가' 일 뿐이고, 판단·추천 금지 규칙은 그대로다(PERSPECTIVES 주석 참조).

★★ 법적/정직 원칙 (자본시장법 §178, 프로젝트 규칙) ★★
  - 이 서비스는 '서술형 분석'만 제공한다. 일임/자문/수익보장/매수추천이 아니다.
  - 응답에는 항상 disclaimer("투자 참고용이며 매수추천·투자자문이 아닙니다")를 포함한다.
  - LLM 프롬프트에도 자문/수익보장/매수추천 금지를 명시한다.
  - '자동매매' 용어 금지 → '시스템트레이딩'.
  - 실데이터만 사용(가짜/랜덤 금지). 데이터 없으면 각 섹션을 정직하게 '빈 상태'로 둔다.
  - AI(anthropic 키) 미연동이면 지어내지 말고 규칙기반 요약 + source='rule'("AI 미연동") 표기.

재사용(수정 금지):
  - 기술적: app.ai.signal_scanner.compute_signal (RSI/MA/거래량/모멘텀/MACD/BB) — 실지표.
    ★ app.services.stock_analysis_service.calc_macd(signal=macd*0.78 근사)는 쓰지 않는다.★
  - 재무: app.api.routes.market.get_financials (네이버 금융 item/main 실데이터).
  - 호가: app.api.routes.market.get_orderbook (bridge/FDR 현재가+호가 실데이터).
  - LLM: app.ai.anthropic_client.is_available()/complete().

캐시: 120초 모듈 캐시(과호출 방지).
"""
from __future__ import annotations

import asyncio
import logging
import os
import time
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional, Tuple

import httpx

from app.ai.signal_scanner import compute_signal

logger = logging.getLogger(__name__)

# 법적 고지 — 모든 응답에 필수 포함
DISCLAIMER = "투자 참고용이며 매수추천·투자자문이 아닙니다."

UPBIT_BASE = "https://api.upbit.com/v1"
# 글로벌(USDT) 인스턴스의 자산군 — 데스크톱 `brokerAssetClass` 와 같은 이름이다.
GLOBAL_ASSET_CLASSES = ("spot", "futures")
GLOBAL_CANDLE_TF = "1d"     # 국내와 같은 일봉 — 지표(compute_signal)가 일봉 기준
GLOBAL_ORDERBOOK_LIMIT = 15
# 일봉 조회(FDR) 한 번의 «벽시계 예산». `0` 이면 안전장치를 끄고 그 자리에서 부른다.
#   ★왜 필요한가★ `analyze()` 는 이 조회를 `asyncio.to_thread` 로 보내는데 to_thread 에는
#   타임아웃이 없다 — FDR 상대가 답을 멈추면 그 워커 스레드는 영영 안 돌아오고,
#   그런 요청이 쌓이면 스레드풀이 말라 백엔드 전체가 답을 멈춘다(`aa9cdea43` 의 그 꼴).
#   ★10초의 근거★ 이 PC 에서 실제로 재니 120일 조회가 **0.44초**였다(2026-09-20 실측 ·
#   추측 0건). 정상값의 스무 배 남짓을 준다 — 백테스트 로더와 같은 수다.
FDR_TIMEOUT_SEC = float(os.environ.get("STOCK_ANALYSIS_FDR_TIMEOUT_SEC", "10"))

CANDLE_COUNT = 60           # 지표 안정화용 최근 일봉 수(MACD 26+9 여유)
MIN_CANDLES = 21            # compute_signal 최소 요구 봉수
CACHE_TTL = 120.0           # 초 — 과호출 방지

# 모듈 전역 캐시: {cache_key: (ts, result)}
_cache: Dict[str, Tuple[float, Dict[str, Any]]] = {}


# ─────────────────────────────────────────────────────────────────────────────
# 투자 관점(페르소나) — 인바운드 링크 「주식 투자자 치트키 프롬프트」 (2026-10-17)
# 원문: app.notion.com/p/3d2203c534a08053b3efea1c46943ece
# ─────────────────────────────────────────────────────────────────────────────
# ★원문을 그대로 옮기지 않는다★ 원문은 대가마다 ①~⑥ 체크리스트 뒤에 「매수·보유·
# 매도 중 하나를 선택하여 그 근거를 설명하라」 로 끝난다. 그 문장은 이 서비스가
# 법적으로 못 하는 일이다(자본시장법 §6 · CLAUDE.md 절대 원칙 — 매수추천·자문·일임
# 금지). 값이 있는 쪽은 **체크리스트**, 즉 「무엇을 보는가」 다. 그래서 체크리스트만
# 싣고, 마지막 판단 문장은 「관찰 서술 + 판단은 회원 몫」 으로 바꾼다(_persona_suffix).
# 관점 이름은 그 인물의 실명 의견이 아니라 **분석 렌즈의 이름**이다 — 프롬프트에도
# 그렇게 명시한다(특정 인물의 권유인 것처럼 읽히면 안 된다).
PERSPECTIVES: Dict[str, Dict[str, Any]] = {
    "buffett": {
        "label": "워런 버핏 · 장기 가치",
        "lens": "이해하기 쉬운 사업인지, 지속 가능한 경쟁우위가 있는지, 내재가치 대비 저평가인지를 중심으로 본다.",
        "checklist": [
            "사업의 본질과 수익 구조",
            "경제적 해자와 경쟁력",
            "매출·이익·ROE·현금흐름 등 재무건전성",
            "내재가치와 안전마진",
            "장기적인 성장 가능성과 주요 위험요인",
        ],
    },
    "lynch": {
        "label": "피터 린치 · 성장",
        "lens": "이해할 수 있는 사업인지, 성장 가능성이 있는지, 현재 주가가 합리적인지를 중심으로 본다.",
        "checklist": [
            "사업 이해도와 투자 스토리",
            "매출·이익 성장률과 성장 동력",
            "PER·PEG를 활용한 밸류에이션",
            "재무건전성과 경쟁력",
            "주요 위험요인",
        ],
    },
    "munger": {
        "label": "찰리 멍거 · 퀄리티 복리",
        "lens": "훌륭한 기업인지보다 '이 기업을 오랫동안 보유할 수 있는가' 를 중심으로, 복리와 경쟁우위를 만드는 구조를 본다.",
        "checklist": [
            "사업의 질과 수익 구조",
            "강력하고 지속 가능한 경쟁우위",
            "경영진의 능력과 자본배분",
            "높은 ROIC와 안정적인 현금흐름",
            "기업의 장기 복리 성장 가능성",
        ],
    },
    "livermore": {
        "label": "제시 리버모어 · 추세",
        "lens": "기업의 가치보다 주가의 추세와 시장의 수급·심리를 중심으로 본다.",
        "checklist": [
            "주가의 상승·하락 추세와 추세 전환 여부",
            "거래량과 수급을 통한 매수세·매도세",
            "신고가 돌파와 주요 지지·저항선",
            "시장 및 업종의 전반적인 흐름",
            "손절 기준과 포지션 관리에 영향을 주는 가격 구조",
        ],
    },
    "soros": {
        "label": "조지 소로스 · 매크로",
        "lens": "시장 참여자들의 기대와 실제 현실의 차이, 거시경제 흐름, 시장의 비효율성을 중심으로 본다.",
        "checklist": [
            "금리·인플레이션·환율·경기 등 거시환경",
            "시장의 현재 기대와 실제 펀더멘털의 차이",
            "시장 심리와 자금 흐름",
            "추세를 변화시킬 촉매와 이벤트",
            "시장의 오판 가능성과 반대 시나리오",
        ],
    },
    "bogle": {
        "label": "존 보글 · 인덱스",
        "lens": "시장 예측보다 저비용·분산투자·장기보유를 우선한다.",
        "checklist": [
            "운용보수와 거래비용",
            "시장 전체 또는 충분한 분산 여부",
            "장기 수익률과 추적오차",
            "배당 및 재투자 효과",
            "과도한 매매와 시장 타이밍의 위험",
        ],
    },
    "graham": {
        "label": "벤저민 그레이엄 · 안전마진",
        "lens": "기업의 내재가치와 시장가격의 차이, 안전마진을 가장 중요하게 본다.",
        "checklist": [
            "기업의 본질가치와 재무상태",
            "PER·PBR·부채비율 등 가치평가 지표",
            "안정적인 이익과 배당",
            "현재 주가와 내재가치의 괴리",
            "안전마진의 충분한 확보 여부",
            "시장 변동성과 투자 위험",
        ],
    },
    "marks": {
        "label": "하워드 막스 · 사이클",
        "lens": "펀더멘털뿐 아니라 시장의 사이클과 투자자 심리, 가격에 반영된 기대를 중심으로 본다.",
        "checklist": [
            "경기·산업·신용 사이클의 현재 위치",
            "시장 참여자들의 심리와 낙관·비관 정도",
            "현재 주가에 반영된 기대와 실제 펀더멘털의 차이",
            "기업의 재무건전성과 하방 위험",
            "현재 가격에서의 위험 대비 기대수익",
            "시장이 과도하게 낙관하거나 비관하고 있는 부분",
        ],
    },
}


def resolve_perspective(value: Optional[str]) -> Optional[str]:
    """관점 id 정규화 — 빈값·미지원 값은 None(기본 종합 분석). 대소문자 무관.

    ★모르는 값을 조용히 '기본'으로 접는다★ 값을 오타낸 고객에게 400 을 던지기보다
    종합 분석을 주는 편이 낫다 — 다만 응답 `perspective` 가 null 이라 **무엇으로
    분석했는지**는 화면이 정직하게 말할 수 있다(§178).
    """
    if not value:
        return None
    key = str(value).strip().lower()
    return key if key in PERSPECTIVES else None


def _persona_suffix(pid: str) -> str:
    """관점 렌즈의 시스템 프롬프트 꼬리 — 체크리스트 + (추천 금지) 재확인.

    마지막 판단 문장은 원문의 「매수·보유·매도 중 하나를 선택」 대신 **관찰 서술과
    판단 귀속**으로 바꾼다 — 이 문장이 곧 컴플라이언스 가드다.
    """
    p = PERSPECTIVES[pid]
    checklist = "\n".join(f"{i}) {item}" for i, item in enumerate(p["checklist"], 1))
    return (
        f"[분석 관점 — {p['label']}] {p['lens']}\n"
        "아래 체크리스트의 렌즈로, 제공된 실데이터가 실제로 답하는 항목만 골라 서술하세요:\n"
        f"{checklist}\n"
        "데이터가 없는 항목은 그 사실을 정직하게 적고 추측으로 채우지 마세요. "
        "이 관점은 '무엇을 보는가' 일 뿐입니다 — 매수·매도·보유 판단, 목표가·수익률 예측, "
        "특정 인물의 실제 의견이나 권유인 것처럼 읽히는 표현은 금지입니다. "
        "무엇을 할지는 회원이 스스로 정합니다."
    )


# ─────────────────────────────────────────────────────────────────────────────
# 자산군 판별
# ─────────────────────────────────────────────────────────────────────────────
def detect_asset_class(code: str, asset_class: Optional[str] = None) -> str:
    """명시값 우선, 없으면 코드로 추론. 'KRW-XXX'/하이픈 포함 → coin, 그 외 → stock.

    ★글로벌 자산군은 여기서 코인으로 접는다★ 데스크톱 인스턴스의 자산군은
    `crypto`(국내 원화)·`spot`·`futures`(글로벌 USDT) 세 가지다
    (`StockInfoBar.tsx:57`). 이 값이 그대로 오면 종전에는 셋 다 위 두 값이
    아니라서 **코드 모양 추론으로 떨어졌고**, 글로벌 코드는 `BTCUSDT` 처럼
    하이픈이 없어 **코인이 주식으로 분류돼 통째로 빈 분석**이 됐다.
    """
    if asset_class in GLOBAL_ASSET_CLASSES or asset_class == "crypto":
        return "coin"
    if asset_class in ("stock", "coin"):
        return asset_class
    c = (code or "").upper()
    if c.startswith("KRW-") or c.startswith("BTC-") or c.startswith("USDT-") or "-" in c:
        return "coin"
    return "stock"


# ─────────────────────────────────────────────────────────────────────────────
# 캔들 조회 (실데이터, READ-ONLY)
# ─────────────────────────────────────────────────────────────────────────────
def _fetch_stock_candles(code: str) -> Tuple[List[float], List[float]]:
    """FinanceDataReader 일봉(종가/거래량). 실패/없음 시 ([], [])."""
    try:
        import FinanceDataReader as fdr  # 지연 import
        from datetime import date, timedelta

        start = (date.today() - timedelta(days=120)).isoformat()
        # 예산을 넘기면 `TimeoutError` 가 올라오고 아래 `except` 가 이미 갖고 있던
        # 정직한 빈손(`[], []`)으로 간다 — `build_technical_section` 이 「일봉 데이터
        # 없음 (실데이터 미연결)」·`available: False` 를 낸다. **새 사유는 안 짓는다**(§178).
        # 풀 이름을 `stock_analysis` 로 나눠, 멎은 종목분석이 스크린샷 제안(`ai` 풀)의
        # 예산을 먹지 않게 한다.
        from app.ai.fdr_budget import with_fdr_budget  # 지연 import (순환 방지)

        df = with_fdr_budget(
            lambda: fdr.DataReader(code, start),
            timeout=FDR_TIMEOUT_SEC,
            pool="stock_analysis",
        )
    except Exception as e:  # noqa: BLE001
        logger.debug("[stock-analysis] 주식 캔들 실패 %s: %s", code, e)
        return [], []
    if df is None or len(df) == 0:
        return [], []
    try:
        closes = [float(x) for x in df["Close"].tolist()]
        volumes = [float(x) for x in df["Volume"].tolist()] if "Volume" in df.columns else []
    except Exception:  # noqa: BLE001
        return [], []
    return closes, volumes


async def _fetch_coin_candles(market: str) -> Tuple[List[float], List[float]]:
    """업비트 공개 일봉(종가/거래대금). 실패/없음 시 ([], [])."""
    try:
        async with httpx.AsyncClient(timeout=10, headers={"Accept": "application/json"}) as client:
            r = await client.get(
                f"{UPBIT_BASE}/candles/days",
                params={"market": market, "count": CANDLE_COUNT},
            )
            r.raise_for_status()
            raw = r.json()
    except Exception as e:  # noqa: BLE001
        logger.debug("[stock-analysis] 코인 캔들 실패 %s: %s", market, e)
        return [], []
    if not raw:
        return [], []
    raw = list(reversed(raw))  # 업비트 최신순 → 과거순
    try:
        closes = [float(c["trade_price"]) for c in raw]
        volumes = [float(c.get("candle_acc_trade_price", 0) or 0) for c in raw]
    except Exception:  # noqa: BLE001
        return [], []
    return closes, volumes


# ─────────────────────────────────────────────────────────────────────────────
# 글로벌(USDT) 캔들·호가 — 공개 ccxt 실데이터 (READ-ONLY)
# ─────────────────────────────────────────────────────────────────────────────
# ★새로 만들지 않는다★ 데스크톱 시세바·차트·호가창이 이미 쓰는 그 경로 그대로다
# (`app/api/routes/futures.py` 의 `_public_exchange` / `market_type_for`).
# 종전에는 이 파일의 코인 분기가 `UPBIT_BASE` 한 곳뿐이라, 바이낸스/바이비트 USDT
# 계좌 고객이 「AI 종합분석」을 열면 **자기 시장이 아닌 업비트 원화 마켓**의 지표와
# 호가를 봤다. 값을 지어낸 것은 아니지만 다른 시장의 숫자를 그 시장 것이라고 말한
# 것이라 결과는 같다(§178) — 고객이 그 값으로 진입가를 정한다.
def _global_public(symbol: str, exchange: str):
    """(공개 ccxt 인스턴스, market_type). 만들 수 없으면 (None, market_type)."""
    # 지연 import — 라우터 모듈이 이 서비스보다 늦게 로드돼도 안전하다.
    from app.api.routes.futures import _public_exchange, market_type_for

    market_type = market_type_for(symbol)
    try:
        return _public_exchange(exchange, market_type), market_type
    except Exception as e:  # noqa: BLE001
        logger.debug("[stock-analysis] 글로벌 공개 클라이언트 실패 %s/%s: %s", exchange, symbol, e)
        return None, market_type


async def _fetch_global_candles(symbol: str, exchange: str) -> Tuple[List[float], List[float]]:
    """글로벌 현물/선물 일봉(종가/거래량). 실패/없음 시 ([], []) — 합성 금지(§178)."""
    pub, _ = _global_public(symbol, exchange)
    if pub is None:
        return [], []
    try:
        raw = await pub.fetch_ohlcv(symbol, timeframe=GLOBAL_CANDLE_TF, limit=CANDLE_COUNT)
    except Exception as e:  # noqa: BLE001
        logger.debug("[stock-analysis] 글로벌 캔들 실패 %s/%s: %s", exchange, symbol, e)
        return [], []
    closes: List[float] = []
    volumes: List[float] = []
    for c in (raw or []):
        # ccxt OHLCV = [time, open, high, low, close, volume] — 과거→최신 순이다.
        if not c or len(c) < 6 or c[4] is None:
            continue
        try:
            closes.append(float(c[4]))
            volumes.append(float(c[5] or 0))
        except (TypeError, ValueError):
            continue
    if len(closes) != len(volumes):  # 방어 — compute_signal 이 길이를 맞춰 본다
        volumes = []
    return closes, volumes


async def build_orderbook_section_global(symbol: str, exchange: str) -> Dict[str, Any]:
    """글로벌 현물/선물 호가 섹션(공개 ccxt 실호가). 실패 시 정직 빈상태."""
    pub, _ = _global_public(symbol, exchange)
    if pub is None:
        return {"available": False, "note": f"{exchange} 공개 호가 클라이언트를 만들 수 없습니다",
                "summary": [], "current_price": None}
    try:
        ob = await pub.fetch_order_book(symbol, limit=GLOBAL_ORDERBOOK_LIMIT)
    except Exception as e:  # noqa: BLE001
        logger.debug("[stock-analysis] 글로벌 호가 실패 %s/%s: %s", exchange, symbol, e)
        return {"available": False, "note": "호가 데이터 조회 실패", "summary": [], "current_price": None}

    def _sum_qty(levels: Any) -> Tuple[float, Optional[float]]:
        """(잔량 합, 최우선 호가). ccxt 레벨은 [price, amount]."""
        total = 0.0
        best: Optional[float] = None
        for lv in (levels or []):
            if not lv or len(lv) < 2 or lv[0] is None or lv[1] is None:
                continue
            try:
                price, qty = float(lv[0]), float(lv[1])
            except (TypeError, ValueError):
                continue
            if price <= 0:
                continue
            if best is None:
                best = price
            total += qty
        return total, best

    ask_qty, best_ask = _sum_qty(ob.get("asks") if isinstance(ob, dict) else None)
    bid_qty, best_bid = _sum_qty(ob.get("bids") if isinstance(ob, dict) else None)
    current_price: Optional[float] = None
    if best_ask and best_bid:
        # 업비트 분기와 같은 근사 — 공개 오더북에는 체결가가 없다.
        current_price = round((best_ask + best_bid) / 2, 6)
    return _orderbook_dominance(
        current_price, bid_qty, ask_qty, has_book=bool(best_ask or best_bid)
    )


# ─────────────────────────────────────────────────────────────────────────────
# 섹션별 서술 (정직 빈상태 포함)
# ─────────────────────────────────────────────────────────────────────────────
def build_technical_section(closes: List[float], volumes: List[float]) -> Dict[str, Any]:
    """compute_signal(실지표) 기반 기술적 섹션. 데이터 부족 시 정직 빈상태."""
    if not closes:
        return {"available": False, "note": "일봉 데이터 없음 (실데이터 미연결)", "indicators": {}, "interpretation": []}
    if len(closes) < MIN_CANDLES:
        return {
            "available": False,
            "note": f"데이터 부족({len(closes)}봉 < {MIN_CANDLES}봉) — 지표 계산 불가",
            "indicators": {},
            "interpretation": [],
        }

    sig = compute_signal(closes, volumes)
    if sig is None:
        return {
            "available": False,
            "note": "지표 계산 결측 (실데이터 부족)",
            "indicators": {},
            "interpretation": [],
        }

    indicators = {
        "rsi": sig.get("rsi"),
        "ma5": sig.get("ma5"),
        "ma20": sig.get("ma20"),
        "vol_ratio": sig.get("vol_ratio"),
        "momentum_5d_pct": sig.get("momentum"),
        "macd_hist": sig.get("macd_hist"),
        "bb_pos": sig.get("bb_pos"),
        "last_close": round(float(closes[-1]), 2),
    }
    # reason(실지표 파생 관찰) → 서술 불릿. 예측·매수추천 아님.
    interpretation = [r.strip() for r in str(sig.get("reason", "")).split("·") if r.strip()]
    return {
        "available": True,
        "note": "",
        "indicators": indicators,
        "interpretation": interpretation,
    }


def build_fundamental_section(code: str, asset_class: str, user: Any) -> Dict[str, Any]:
    """재무 섹션. 주식만 해당(네이버 재무 실데이터). 코인은 정직하게 '미해당'."""
    if asset_class != "stock":
        return {
            "available": False,
            "note": "코인은 재무제표(PER/PBR/ROE 등) 해당 없음",
            "metrics": {},
            "interpretation": [],
        }

    try:
        from app.api.routes.market import get_financials
        fin = get_financials(code, user)  # FinancialsResponse
    except Exception as e:  # noqa: BLE001
        logger.debug("[stock-analysis] 재무 조회 실패 %s: %s", code, e)
        return {"available": False, "note": "재무 데이터 조회 실패", "metrics": {}, "interpretation": []}

    metrics = {
        "per": fin.per,
        "eps": fin.eps,
        "pbr": fin.pbr,
        "bps": fin.bps,
        "roe": fin.roe,
        "dividend_yield": fin.dividend_yield,
        "market_cap_eok": fin.market_cap,
    }
    has_any = any(v is not None for v in metrics.values())
    if not has_any:
        # 실데이터가 하나도 없으면 정직 빈상태 (0/가짜로 채우지 않음)
        return {
            "available": False,
            "note": "재무 실데이터 없음 (파싱 실패/미제공)",
            "metrics": metrics,
            "interpretation": [],
        }

    interpretation: List[str] = []
    if fin.per is not None:
        interpretation.append(f"PER {fin.per}배")
    if fin.pbr is not None:
        interpretation.append(f"PBR {fin.pbr}배" + (" (순자산 하회 구간)" if fin.pbr < 1.0 else ""))
    if fin.roe is not None:
        interpretation.append(f"ROE {fin.roe}%")
    if fin.dividend_yield is not None:
        interpretation.append(f"배당수익률 {fin.dividend_yield}%")
    if fin.market_cap is not None:
        interpretation.append(f"시가총액 약 {fin.market_cap:,}억원")

    return {
        "available": True,
        "note": "",
        "name": fin.name or None,
        "metrics": metrics,
        "interpretation": interpretation,
    }


def build_orderbook_section_stock(code: str, user: Any) -> Dict[str, Any]:
    """주식 호가 섹션(market.get_orderbook 실데이터). 호가 없으면 현재가만/빈상태 정직."""
    try:
        from fastapi import HTTPException
        from app.api.routes.market import get_orderbook
        try:
            ob = get_orderbook(code, user)  # OrderbookResponse
        except HTTPException as he:
            return {
                "available": False,
                "note": f"현재가/호가 미연결 ({he.detail})",
                "summary": [],
                "current_price": None,
            }
    except Exception as e:  # noqa: BLE001
        logger.debug("[stock-analysis] 호가 조회 실패 %s: %s", code, e)
        return {"available": False, "note": "호가 데이터 조회 실패", "summary": [], "current_price": None}

    ask_qty = sum(int(l.quantity) for l in ob.asks)
    bid_qty = sum(int(l.quantity) for l in ob.bids)
    return _orderbook_dominance(ob.current_price, bid_qty, ask_qty, has_book=bool(ob.asks or ob.bids))


async def build_orderbook_section_coin(market: str) -> Dict[str, Any]:
    """코인 호가 섹션(업비트 공개 orderbook 실데이터)."""
    try:
        async with httpx.AsyncClient(timeout=10, headers={"Accept": "application/json"}) as client:
            r = await client.get(f"{UPBIT_BASE}/orderbook", params={"markets": market})
            r.raise_for_status()
            data = r.json()
    except Exception as e:  # noqa: BLE001
        logger.debug("[stock-analysis] 코인 호가 실패 %s: %s", market, e)
        return {"available": False, "note": "호가 데이터 조회 실패", "summary": [], "current_price": None}

    if not data or not isinstance(data, list):
        return {"available": False, "note": "호가 실데이터 없음", "summary": [], "current_price": None}
    book = data[0]
    bid_qty = float(book.get("total_bid_size", 0) or 0)
    ask_qty = float(book.get("total_ask_size", 0) or 0)
    units = book.get("orderbook_units") or []
    current_price: Optional[float] = None
    if units:
        # 최우선 매수/매도호가 중간값을 현재가 근사(업비트 orderbook 엔 체결가 없음)
        u0 = units[0]
        bp = float(u0.get("bid_price", 0) or 0)
        ap = float(u0.get("ask_price", 0) or 0)
        if bp and ap:
            current_price = round((bp + ap) / 2, 4)
    return _orderbook_dominance(current_price, bid_qty, ask_qty, has_book=bool(units))


def _orderbook_dominance(
    current_price: Optional[float],
    bid_qty: float,
    ask_qty: float,
    has_book: bool,
) -> Dict[str, Any]:
    """매수/매도 잔량 우위 서술(실데이터 파생). 예측 아님."""
    if not has_book or (bid_qty <= 0 and ask_qty <= 0):
        note = "호가 잔량 없음 (장마감/미연결) — 현재가만 제공" if current_price is not None else "호가 실데이터 없음"
        return {
            "available": current_price is not None,
            "note": note,
            "summary": [],
            "current_price": current_price,
            "bid_qty": None,
            "ask_qty": None,
        }
    total = bid_qty + ask_qty
    bid_pct = round(bid_qty / total * 100, 1) if total else 0.0
    ask_pct = round(ask_qty / total * 100, 1) if total else 0.0
    if bid_qty > ask_qty * 1.15:
        dominance = "매수 잔량 우위"
    elif ask_qty > bid_qty * 1.15:
        dominance = "매도 잔량 우위"
    else:
        dominance = "매수·매도 잔량 균형"
    summary = [
        f"{dominance} (매수 {bid_pct}% / 매도 {ask_pct}%)",
    ]
    return {
        "available": True,
        "note": "",
        "summary": summary,
        "current_price": current_price,
        "bid_qty": round(bid_qty, 4),
        "ask_qty": round(ask_qty, 4),
        "dominance": dominance,
    }


# ─────────────────────────────────────────────────────────────────────────────
# 종합 코멘트 (LLM 또는 규칙기반 폴백)
# ─────────────────────────────────────────────────────────────────────────────
_AI_SYSTEM = (
    "당신은 한국 시장 종목 분석가입니다. 제공된 '실데이터'(기술적 지표·재무지표·호가 잔량)"
    "만을 근거로, 해당 종목의 현재 상태를 사실 기반으로 '서술'하세요.\n"
    "절대 규칙: (1) 매수·매도 추천, 투자자문, 목표주가, 수익률·수익 보장 예측을 하지 마세요. "
    "(2) 제공되지 않은 수치·뉴스·재료를 지어내지 마세요. (3) '~로 보입니다/관찰됩니다' 식의 "
    "근거 있는 관찰 서술만 하세요. (4) '자동매매'라는 표현 대신 '시스템트레이딩'을 쓰세요. "
    "(5) 마지막에 반드시 '투자 참고용이며 매수추천·투자자문이 아닙니다'를 덧붙이세요.\n"
    "출력: 기술적/기본적(재무)/호가/종합 순으로 각 1~2문장씩, 자연스러운 한국어 서술."
)


def _serialize_for_llm(
    name: str, code: str, tech: Dict, fund: Dict, book: Dict,
    perspective: Optional[str] = None,
) -> str:
    lines = [f"종목: {name or code} ({code})"]
    if perspective:
        lines.append(f"분석 관점: {PERSPECTIVES[perspective]['label']}")
    lines.append("")
    lines.append("[기술적 지표]")
    if tech.get("available"):
        ind = tech["indicators"]
        lines.append(
            f"RSI={ind.get('rsi')}, MA5={ind.get('ma5')}, MA20={ind.get('ma20')}, "
            f"거래량비={ind.get('vol_ratio')}, 5일모멘텀={ind.get('momentum_5d_pct')}%, "
            f"MACD히스토그램={ind.get('macd_hist')}, 볼린저위치={ind.get('bb_pos')}, "
            f"종가={ind.get('last_close')}"
        )
        lines.append("관찰: " + "; ".join(tech.get("interpretation", [])))
    else:
        lines.append(f"(데이터 없음: {tech.get('note')})")
    lines.append("")
    lines.append("[기본적/재무]")
    if fund.get("available"):
        lines.append("; ".join(fund.get("interpretation", [])))
    else:
        lines.append(f"(데이터 없음: {fund.get('note')})")
    lines.append("")
    lines.append("[호가 잔량]")
    if book.get("available") and book.get("summary"):
        lines.append("; ".join(book.get("summary", [])))
    else:
        lines.append(f"(데이터 없음: {book.get('note')})")
    lines.append("")
    lines.append("위 실데이터만으로 종목 상태를 서술하세요(추천·자문·수익보장 금지).")
    return "\n".join(lines)


def _rule_comment(
    name: str, code: str, tech: Dict, fund: Dict, book: Dict,
    perspective: Optional[str] = None,
) -> str:
    """LLM 미연동/실패 시 규칙기반 서술 요약(정직, 가짜 예측 없음)."""
    parts: List[str] = []
    label = name or code
    if tech.get("available"):
        obs = ", ".join(tech.get("interpretation", [])[:4])
        parts.append(f"[기술적] {label}는 {obs} 상태로 관찰됩니다.")
    else:
        parts.append(f"[기술적] 데이터 없음({tech.get('note')}).")
    if fund.get("available"):
        parts.append("[재무] " + ", ".join(fund.get("interpretation", [])) + " 수준입니다.")
    else:
        parts.append(f"[재무] {fund.get('note')}.")
    if book.get("available") and book.get("summary"):
        parts.append("[호가] " + "; ".join(book.get("summary", [])) + "가 나타납니다.")
    else:
        parts.append(f"[호가] {book.get('note')}.")
    parts.append("(AI 미연동 — 실데이터 규칙 요약)")
    if perspective:
        # 관점을 골랐는데 AI 가 없으면 «렌즈가 빠진 결과» 를 조용히 주지 않는다(§178).
        parts.append(
            f"요청하신 관점('{PERSPECTIVES[perspective]['label']}')은 AI 연동 시 반영됩니다 — "
            "지금은 실데이터 규칙 요약입니다."
        )
    parts.append(DISCLAIMER)
    return " ".join(parts)


async def _make_comment(
    name: str, code: str, tech: Dict, fund: Dict, book: Dict,
    perspective: Optional[str] = None,
) -> Tuple[str, str]:
    """(comment, source) 반환. LLM 가능하면 'ai', 아니면 규칙기반 'rule'."""
    from app.ai import anthropic_client

    if not anthropic_client.is_available():
        return _rule_comment(name, code, tech, fund, book, perspective), "rule"

    system = _AI_SYSTEM
    if perspective:
        system = f"{_AI_SYSTEM}\n\n{_persona_suffix(perspective)}"

    try:
        result = await anthropic_client.complete(
            _serialize_for_llm(name, code, tech, fund, book, perspective),
            system=system,
            max_tokens=800,
            temperature=0.3,
        )
    except Exception as e:  # noqa: BLE001
        logger.warning("[stock-analysis] LLM 호출 실패 %s: %s", code, e)
        result = None

    if not result or not result.get("text", "").strip():
        return _rule_comment(name, code, tech, fund, book, perspective), "rule"

    text = result["text"].strip()
    # 고지가 빠졌으면 반드시 덧붙인다(법적 필수).
    if DISCLAIMER not in text:
        text = f"{text}\n\n{DISCLAIMER}"
    return text, "ai"


# ─────────────────────────────────────────────────────────────────────────────
# 공개 진입점
# ─────────────────────────────────────────────────────────────────────────────
def build_source_market(
    ac: str, code: str, asset_class: Optional[str], symbol: Optional[str], exchange: Optional[str]
) -> Dict[str, Any]:
    """이 분석이 **실제로 어느 시장을 봤는지**. 화면이 그대로 적는다(§178).

    종전에는 응답 어디에도 시장이 없어서, 데스크톱이 「업비트 KRW 마켓」이라고
    **프런트에서 짐작해** 적을 수밖에 없었다. 소스가 갈라진 지금은 짐작이 곧
    거짓이 된다 — 그래서 본 곳을 응답에 싣는다.
    """
    if _is_global(asset_class, symbol):
        sym = symbol or code
        # 'BTC/USDT' · 'BTC/USDT:USDT' → 정산통화 USDT
        quote = sym.split("/")[-1].split(":")[0] if "/" in sym else ""
        from app.api.routes.futures import market_type_for

        return {
            "exchange": exchange or "",
            "symbol": sym,
            "quote": quote,
            "market_type": market_type_for(sym),
        }
    if ac == "coin":
        return {"exchange": "upbit", "symbol": code, "quote": "KRW", "market_type": "spot"}
    return {"exchange": "krx", "symbol": code, "quote": "KRW", "market_type": "spot"}


def _is_global(asset_class: Optional[str], symbol: Optional[str]) -> bool:
    """글로벌 소스로 갈 수 있는가 — 자산군이 글로벌이고 ccxt 심볼이 실렸을 때만.

    심볼이 없으면 못 간다(글로벌 코드 `BTCUSDT` 는 ccxt 심볼이 아니다). 그때는
    종전대로 업비트를 보되, `source_market` 이 그 사실을 적으므로 화면이 거짓을
    말하지 않는다.
    """
    return asset_class in GLOBAL_ASSET_CLASSES and bool(symbol)


async def analyze(
    code: str,
    asset_class: Optional[str],
    user: Any,
    symbol: Optional[str] = None,
    exchange: Optional[str] = None,
    perspective: Optional[str] = None,
) -> Dict[str, Any]:
    """종목 종합 서술 분석. 120초 캐시. 실데이터 없으면 정직 빈상태.

    `symbol`·`exchange` 는 글로벌(USDT) 인스턴스가 싣는다 — 그때는 업비트가 아니라
    그 거래소의 공개 실데이터를 본다.

    `perspective` 는 투자 관점(페르소나) 렌즈 id(`PERSPECTIVES`) — 없거나 모르는
    값이면 기본 종합 분석. ★캐시 키에 관점을 넣는다★ 같은 종목·같은 시장이라도
    관점이 다르면 LLM 이 다른 글을 쓴다 — 키가 하나면 뒤에 온 관점이 앞 관점의
    글을 받는다(`symbol` 을 키에 넣은 것과 같은 이유).
    """
    ac = detect_asset_class(code, asset_class)
    is_global = _is_global(asset_class, symbol)
    ex = (exchange or "binance") if is_global else ""
    pid = resolve_perspective(perspective)
    # ★캐시 키에 시장을 넣는다★ 같은 코드라도 업비트 KRW 와 바이낸스 USDT 는 다른
    #   숫자다. 키가 `coin:BTC` 하나면 뒤에 온 계좌가 앞 계좌의 시장을 받는다.
    cache_key = f"{ac}:{ex}:{symbol}:{code}" if is_global else f"{ac}:{code}"
    if pid:
        cache_key = f"{cache_key}:{pid}"
    now = time.time()
    hit = _cache.get(cache_key)
    if hit and (now - hit[0]) < CACHE_TTL:
        return hit[1]

    # 1) 기술적 — 캔들 조회 후 실지표
    if is_global:
        closes, volumes = await _fetch_global_candles(symbol or code, ex)
    elif ac == "coin":
        closes, volumes = await _fetch_coin_candles(code)
    else:
        closes, volumes = await asyncio.to_thread(_fetch_stock_candles, code)
    technical = build_technical_section(closes, volumes)

    # 2) 재무(주식) + 호가 — 블로킹 호출은 스레드풀/비동기
    if is_global:
        fundamental = build_fundamental_section(code, ac, user)
        orderbook = await build_orderbook_section_global(symbol or code, ex)
    elif ac == "coin":
        fundamental = build_fundamental_section(code, ac, user)
        orderbook = await build_orderbook_section_coin(code)
    else:
        fundamental, orderbook = await asyncio.gather(
            asyncio.to_thread(build_fundamental_section, code, ac, user),
            asyncio.to_thread(build_orderbook_section_stock, code, user),
        )

    # 종목명 확정: 재무(주식)에 이름 있으면 사용, 없으면 코드
    name = fundamental.get("name") if fundamental.get("available") else None
    name = name or code

    # 3) 종합 코멘트(LLM 또는 규칙기반) — 관점 렌즈가 있으면 함께
    ai_comment, source = await _make_comment(name, code, technical, fundamental, orderbook, pid)

    result = {
        "code": code,
        "name": name,
        "asset_class": ac,
        "source_market": build_source_market(ac, code, asset_class, symbol, ex or exchange),
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "technical": technical,
        "fundamental": fundamental,
        "orderbook": orderbook,
        "ai_comment": ai_comment,
        "source": source,           # 'ai' | 'rule'
        # 요청한 관점(있고 유효할 때만). null 이면 기본 종합 분석 — 화면이 정직하게 적는다.
        "perspective": ({"id": pid, "label": PERSPECTIVES[pid]["label"]} if pid else None),
        "disclaimer": DISCLAIMER,   # 법적 필수
    }
    _cache[cache_key] = (now, result)
    return result
