"""회원 내장 모의투자 API — 증권사 계정 없이 프로그램 안에서 매매.

차트·호가를 보며 매수/매도를 넣으면 우리 서버가 **실제 시장 데이터**에 대고
체결을 계산한다. 증권사 모의투자 계좌 신청·OCX 로그인·API 키가 필요 없다.

★기존 경로와 별개다(무엇도 대체하지 않는다)★
    /api/account/*        실계좌(증권사 연동) 조회 — 그대로
    /api/ai/paper/*       AI 자동 모의투자(시스템 검증 루프) — 그대로
    /api/paper/*          기존 전역 페이퍼 트레이더(backtest.py) — 그대로
    /api/paper-trading/*  ← 이 파일. 회원이 직접 넣는 **회원별** 모의 주문

  ※ 기존 `/api/paper/*` 는 프로세스 전역 싱글턴 하나를 모든 회원이 공유하고
    메모리에만 존재한다(재시작하면 사라짐). 이 라우터는 회원별 계좌를 DB 에
    영속한다. 기존 경로를 건드리지 않았으므로 그쪽을 쓰던 화면은 그대로 돈다.

★§178★ 실시세가 없으면 체결하지 않고 사유를 돌려준다. 화면은 그 사유를
그대로 보여줘야 한다 — 가짜 체결·가짜 호가를 만들지 않는다.
"""

from __future__ import annotations

import logging
from typing import Optional

from fastapi import APIRouter, Body, Depends, HTTPException, Query
from pydantic import BaseModel, Field, model_validator
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.db.database import get_db
from app.models.models import User
from app.models.go_live import GoLiveTransition  # noqa: F401  (Base 등록 체인)
from app.models.paper_account import PaperAccountState  # noqa: F401  (Base 등록 체인)
from app.services import paper_trading_service as svc

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/paper-trading", tags=["모의투자(회원별)"])


#: 자산군 쿼리 파라미터. 계좌는 자산군별로 분리 저장되므로 원화 계좌와 달러 계좌가
#: 섞이지 않는다. 실거래가 지원하는 5자산군을 모의투자도 전부 지원한다 —
#: 체험 고객이 만져보지 못한 자산군은 실전 전환 판단 근거가 되지 못한다.
MarketQ = Query(
    "kr_stock",
    description="kr_stock | crypto | us_stock | spot | futures",
)


class OrderRequest(BaseModel):
    code: str = Field(..., description="종목코드(주식 6자리) 또는 마켓코드(코인 KRW-BTC)")
    side: str = Field(..., description="buy | sell")
    #: 코인은 0.001 BTC 처럼 **소수 수량**이 정상이다. 주식은 1주 단위라
    #: 엔진(`PaperAccount.place_order`)이 소수 수량을 **거절한다** — 실전
    #: 증권사와 같다. 예전 주석은 「잘라낸다」였는데 사실이 아니었고, 그래서
    #: 1.9 를 보내면 1.9주가 그대로 체결돼 보유로 남았다.
    qty: float = Field(..., gt=0, description="주문 수량 (코인은 소수 가능)")
    order_type: str = Field("지정가", description="지정가 | 시장가")
    price: Optional[float] = Field(None, description="지정가일 때의 주문 가격")
    market: str = Field("kr_stock",
                        description="kr_stock | crypto | us_stock | spot | futures")


class ResetRequest(BaseModel):
    """계좌 초기화 요청.

    ★시드는 자산군이 정한다★ 예전에는 `seed_cash` 기본값이 자산군과 무관하게
    10,000,000 이었고 하한이 100,000 이었다. 그래서 달러 계좌(해외주식·글로벌
    현물/선물, 시드 $7,000)는 **초기화가 아예 불가능**했다:
      · 올바른 7,000 을 보내면 하한(100,000)에 걸려 422 로 거부됐고,
      · 안 보내면 1천만 **달러** 계좌가 생겼다(원화 기준값이 그대로 들어갔다).
    둘 다 연습 손익을 무의미하게 만든다.

    이제 `seed_cash` 를 생략하면 자산군 설정의 시드를 쓴다. 직접 주는 것은
    남겨 두되(연습 규모를 바꿔 보고 싶을 수 있다) 하한을 통화에 맞춘다.
    """

    #: 생략하면 자산군 시드(원화 1천만 / 달러 7천). 직접 줄 때만 검증한다.
    seed_cash: Optional[float] = Field(None, gt=0, le=1_000_000_000)
    market: str = Field("kr_stock",
                        description="kr_stock | crypto | us_stock | spot | futures")

    #: 통화별 최소 시드. ★하한을 없애면 안 된다★ 1원짜리 계좌로는 아무것도 못 사고
    #: 수익률이 무한대로 튄다. 예전 하한(100,000)은 원화 기준이라 달러 계좌를
    #: 막아버렸다 — 없애는 게 아니라 통화에 맞추는 것이 답이다.
    _MIN_SEED = {"KRW": 100_000.0, "USD": 100.0}

    @model_validator(mode="after")
    def _check_seed_for_market(self):
        if self.seed_cash is None:
            return self
        from app.services.paper_trading_service import MARKETS

        cfg = MARKETS.get(self.market) or {}
        cur = cfg.get("currency", "KRW")
        low = self._MIN_SEED.get(cur, 100_000.0)
        if self.seed_cash < low:
            raise ValueError(
                f"{self.market}({cur}) 최소 시드는 {low:,.0f} 입니다 "
                f"— 받은 값 {self.seed_cash:,.0f}")
        return self


@router.get("/portfolio", summary="모의투자 잔고·보유·평가")
async def portfolio(
    market: str = MarketQ,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """평가는 실시세로만 한다.

    현재가를 못 가져온 종목이 있으면 `partial=true` 와 `notice` 가 함께 온다 —
    화면은 총자산을 단정하지 말고 그 문구를 노출해야 한다.

    레버리지 자산군은 **평가 전에 강제청산을 먼저 판정한다.** 청산가에 닿은 포지션을
    그대로 두고 평가하면, 이미 증거금이 다 날아간 자리를 '보유 중'으로 보여주게 된다.
    청산이 일어났으면 `liquidated` 에 담아 화면이 사용자에게 알릴 수 있게 한다.
    """
    liquidated = await svc.check_liquidations(db, current_user.id, market)
    out = await svc.get_portfolio(db, current_user.id, market)
    if liquidated:
        out["liquidated"] = liquidated
    return out


@router.get("/holdings-symbols", summary="모의투자 보유종목 코드 (조건검색 스캔 대상용)")
def holdings_symbols(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """5자산군에서 **지금 들고 있는 종목코드**만 준다 — 조건검색이 스캔 대상으로 쓴다.

    `symbols` 를 그대로 `POST /api/condition/scan` 의 `symbols` 에 실으면
    "보유 중인 것 가운데 RSI 70 넘은 게 있나" 같은 청산 판단을 물을 수 있다.

    ★`/portfolio` 를 대신 부르면 안 된다★ 그 경로는 조회하면서 대기 주문을
    체결시키고 `newly_filled` 를 돌려준다. 모의투자 화면 말고 다른 화면이 그걸
    부르면 **체결 알림이 그 화면에서 소모되어** 고객이 자기 주문 체결을 못 본다.
    이 경로는 읽기만 한다 — 계좌를 만들지도 체결시키지도 않는다.

    §178: 조건검색이 훑을 수 없는 자산군(글로벌 현물·선물)은 빼지 않고
    `unsupported` 에 사유와 함께 담는다.
    """
    return svc.get_holdings_symbols(db, current_user.id)


@router.get("/trades", summary="모의투자 체결 내역")
def trades(
    limit: int = Query(100, ge=1, le=500),
    market: str = MarketQ,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """각 건에 `fill_model`(order_book/last_price)·`price_source`·`delayed` 가 담긴다 —
    무엇을 근거로 체결했는지 감추지 않는다."""
    return {"trades": svc.get_trades(db, current_user.id, limit, market)}


async def _quote_impl(code: str, market: str) -> dict:
    """조회 실패 시 `available=false` + 사유. 값을 지어내지 않는다."""
    from app.services.paper_market import describe_source
    from app.services.paper_orderbook_notice import source_label

    snap = await svc.snapshot(code, market=market)
    if snap is None:
        return {
            "code": code, "available": False,
            "reason": "실시간 시세를 가져오지 못했습니다.",
        }
    return {
        "code": code,
        "available": True,
        "price": snap.last_price,
        "change_rate": snap.change_pct,
        "prev_close": snap.prev_close,
        "volume": snap.volume,
        "open": snap.open_price,
        "high": snap.high,
        "low": snap.low,
        "source": snap.source,
        "delayed": snap.delayed,
        # ★화면이 그대로 띄울 수 있는 문구★ 'fdr_daily' 같은 내부 이름을 고객에게
        #   보여줄 수는 없다. 호가창 응답에는 이미 있었는데 시세에만 없었고, 그래서
        #   모바일은 지연 여부를 표시할 방법이 없어 그냥 버렸다.
        # ★장 밖에는 「(호가 미연동)」이 거짓이다★ `describe_source` 는 스냅샷만
        #   받아 장 시간을 모른다. 그 한 갈래만 시간 판정으로 갈아끼운다.
        "source_label": source_label(describe_source(snap), market, snap.has_depth),
    }


async def _orderbook_impl(code: str, market: str) -> dict:
    """실호가가 연동되지 않았으면 **빈 호가 + 사유**를 돌려준다.

    구 구현은 기준가 ±100원 간격에 난수 잔량을 채워 가짜 호가창을 그렸다.
    """
    from app.services.paper_market import describe_source
    from app.services.paper_orderbook_notice import orderbook_reason, source_label

    snap = await svc.snapshot(code, market=market)
    if snap is None:
        return {
            "code": code, "asks": [], "bids": [], "available": False,
            "reason": "실시간 시세를 가져오지 못했습니다.",
        }
    return {
        "code": code,
        "asks": [{"price": lv.price, "qty": lv.qty} for lv in snap.asks],
        "bids": [{"price": lv.price, "qty": lv.qty} for lv in snap.bids],
        "available": snap.has_depth,
        "last_price": snap.last_price,
        "source": snap.source,
        # ★사유 줄과 같은 말을 해야 한다★ 아래 `reason` 은 「장 마감 …」이라고
        #   적는데 여기만 「(호가 미연동)」이면 한 화면이 두 말을 한다.
        "source_label": source_label(describe_source(snap), market, snap.has_depth),
        "delayed": snap.delayed,
        # ★비었으면 «왜» 비었는지까지 말한다(§178)★ 장외에는 KIS 10호가를 부르지
        #   않는데(`paper_market._kis_depth`), 종전에는 그때도 「연동되지 않아」라고만
        #   해서 고객이 「이 제품엔 호가창이 없다」로 읽었다. 장중 갈래는 종전 그대로다.
        "reason": orderbook_reason(market, snap.has_depth),
    }


# ── 심볼은 쿼리로 받는다(정본) ────────────────────────────────────────────────
# ★왜 두 벌인가★ 글로벌 현물·선물 심볼에는 슬래시가 있다(BTC/USDT, BTC/USDT:USDT).
# 심볼을 **경로**에 넣으면 `%2F` 로 인코딩해도 라우팅 전에 풀려서 **404** 가 난다 —
# 엔드포인트에 도달조차 못 한다. 실제로 데스크톱 매매 패널에서 현물·선물 종목을
# 고르면 시세·호가가 통째로 404 였고, 화면에는 "시세를 불러오지 못했습니다" 만 떴다.
# 아래 경로형은 이미 배포된 구버전 클라이언트를 위해 남긴다.

@router.get("/quote", summary="현재가 (모의투자용, 실시세)")
async def quote_q(
    code: str = Query(..., min_length=1, max_length=40),
    market: str = MarketQ,
    _user: User = Depends(get_current_user),
):
    return await _quote_impl(code, market)


@router.get("/orderbook", summary="호가창 (모의투자용, 실호가)")
async def orderbook_q(
    code: str = Query(..., min_length=1, max_length=40),
    market: str = MarketQ,
    _user: User = Depends(get_current_user),
):
    return await _orderbook_impl(code, market)


@router.get("/quote/{code}", summary="현재가 — 경로형(구형, 슬래시 심볼 불가)")
async def quote(code: str, market: str = MarketQ, _user: User = Depends(get_current_user)):
    return await _quote_impl(code, market)


@router.get("/orderbook/{code}", summary="호가창 — 경로형(구형, 슬래시 심볼 불가)")
async def orderbook(code: str, market: str = MarketQ, _user: User = Depends(get_current_user)):
    return await _orderbook_impl(code, market)


#: FinanceDataReader 로 일봉을 조달하는 자산군(국내·미국 주식).
FDR_CHART_MARKETS = ("kr_stock", "us_stock")

#: 거래소 공개 API(ccxt)로 일봉을 조달하는 자산군.
#: ★"소스가 없다" 는 틀린 전제였다★ 현재가·호가를 받는 그 엔드포인트가 일봉도 준다
#: (2026-08-26 실측: 바이낸스·OKX·바이빗 × 현물/무기한 6조합 전부 1d 봉 정상).
#: 묻지 않아서 못 그린 것이지 데이터가 없던 게 아니다.
CCXT_CHART_MARKETS = ("spot", "futures")

#: 업비트 공개 캔들로 일봉을 조달하는 자산군(코인 원화마켓).
#: 현재가·호가와 **같은 공개 API** 다 — 키가 필요 없다(2026-08-26 실측 180봉).
UPBIT_CHART_MARKETS = ("crypto",)

#: 일봉 차트를 줄 수 있는 자산군 전체. 이제 5자산군이 모두 여기 있다.
CHART_SUPPORTED_MARKETS = FDR_CHART_MARKETS + CCXT_CHART_MARKETS + UPBIT_CHART_MARKETS


async def _chart_impl(code: str, days: int, market: str) -> dict:
    """일봉 OHLCV. 실데이터가 없으면 `available=false` — 합성 시계열을 주지 않는다."""
    import asyncio

    from app.services.price_history import real_ohlcv_sync

    if market not in CHART_SUPPORTED_MARKETS:
        return {
            "code": code, "market": market, "available": False,
            "reason": f"{market} 자산군은 일봉 차트를 제공하지 않습니다 "
                      f"(지원: {', '.join(CHART_SUPPORTED_MARKETS)}).",
        }

    if market in CCXT_CHART_MARKETS:
        # 시세·호가와 **같은 거래소 후보 체인**을 돈다. 운영(Render 미국 리전)에서
        # 바이낸스가 막히는 것이 전제라, 차트만 한 곳을 믿으면 같은 함정에 빠진다.
        from app.services.paper_market_global import daily_candles

        got = await daily_candles(code, market, days)
        if not got:
            return {
                "code": code, "market": market, "available": False,
                "reason": "차트 데이터를 가져오지 못했습니다 "
                          "(거래소 공개 일봉에 모두 실패).",
            }
        return {"code": code, "market": market, "available": True,
                "days": days, **got}

    if market in UPBIT_CHART_MARKETS:
        # 업비트는 동기 httpx 다 — 이벤트 루프를 막지 않게 스레드로 뺀다.
        from app.services.paper_market_crypto import daily_candles_sync

        got = await asyncio.to_thread(daily_candles_sync, code, days)
        if not got:
            return {
                "code": code, "market": market, "available": False,
                "reason": "차트 데이터를 가져오지 못했습니다 "
                          "(업비트 공개 일봉 조회 실패).",
            }
        return {"code": code, "market": market, "available": True,
                "days": days, **got}

    data = await asyncio.to_thread(real_ohlcv_sync, code, days, 20)
    if not data:
        return {
            "code": code, "market": market, "available": False,
            "reason": "차트 데이터를 가져오지 못했습니다.",
        }
    return {"code": code, "market": market, "available": True, "days": days, **data}


@router.get("/chart", summary="일봉 차트 (모의투자용, 실데이터)")
async def chart_q(
    code: str = Query(..., min_length=1, max_length=40),
    days: int = Query(180, ge=30, le=1000),
    market: str = MarketQ,
    _user: User = Depends(get_current_user),
):
    """★심볼을 쿼리로 받는다★ 이것이 정본이다.

    아래 `/chart/{code}` 는 심볼을 **경로**에 넣는데, 슬래시가 든 심볼
    (`BTC/USDT`, `BTC/USDT:USDT`)은 `%2F` 로 인코딩해도 라우팅 전에 풀려서
    **404 로 떨어진다 — 엔드포인트에 도달조차 못 한다.** 즉 경로형은 구조적으로
    코인 현물·선물을 담을 수 없다. 쓰는 쪽은 이 쿼리형을 쓸 것.

    자산군도 함께 받는다. 예전에는 `market` 이 없어 무엇을 물어도 FDR(국내·미국
    주식)로 갔고, 코인 심볼을 넣으면 **사유 없이 빈 결과**가 나와 화면이
    '데이터를 못 받았다' 와 '이 자산군은 지원 안 한다' 를 구분할 수 없었다.
    """
    return await _chart_impl(code, days, market)


@router.get("/chart/{code}", summary="일봉 차트 — 경로형(구형, 슬래시 심볼 불가)")
async def chart(
    code: str,
    days: int = Query(180, ge=30, le=1000),
    market: str = MarketQ,
    _user: User = Depends(get_current_user),
):
    """구형 경로. 하위호환으로 남긴다 — 슬래시 심볼은 `/chart?code=` 를 쓸 것."""
    return await _chart_impl(code, days, market)


@router.get("/disclosures", summary="모의투자가 실전과 다른 점")
def disclosures(market: str = MarketQ, _user: User = Depends(get_current_user)):
    """이 자산군에서 모의가 실전과 **어디서 다른지**.

    ★왜 있나★ 모의투자의 목적은 실제 프로그램 체험이다. 무엇이 다른지 모르면
    체험이 아니라 오해가 된다. 좋다·나쁘다는 말하지 않고 차이만 적는다
    (해석을 붙이면 투자자문이 된다).
    """
    from app.services.paper_disclosures import differences

    return differences(market)


@router.get("/search", summary="종목 검색 (5자산군 전부)")
async def search_stocks(
    q: str = Query("", max_length=40, description="종목명 일부 · 6자리 코드 · 티커"),
    limit: int = Query(30, ge=1, le=100),
    market: str = Query("kr_stock", pattern="^(kr_stock|us_stock|crypto|spot|futures)$"),
    _user: User = Depends(get_current_user),
):
    """전 종목 검색 — 국내 약 2,900 / 미국 약 7,000 / 코인·글로벌은 거래소 전 종목.

    ★왜 필요한가★ 모의투자에서 고를 수 있는 국내 종목이 40개뿐이었다. "실제
    프로그램을 체험한다" 는데 자기가 아는 종목이 목록에 없으면 체험이 되지 않는다.
    **그 검색이 국내·해외주식에만 있었다.** 코인 원화마켓은 목록 60개, 글로벌
    현물·선물은 거래대금 상위 40개에서 잘려 있어, 그 밖의 종목을 아는 고객은
    5자산군 중 3개에서 **자기 종목을 고를 방법이 아예 없었다.**

    ★정렬★ 이름·티커 앞부분 일치 우선, 같으면
    주식은 시가총액 · 글로벌은 거래대금 큰 순 · 코인은 이름순.
    전부 거래소/상장목록이 준 사실이며 인기순·추천순 같은 주관적 순위가 아니다.
    (업비트 상장목록에는 거래대금이 없으므로 코인은 이름순이다 — 없는 값을
    다른 데서 끌어와 순위처럼 보이게 만들지 않는다.)

    조회 실패 시 빈 결과 + 사유. 목록을 지어내지 않는다(§178).
    """
    import asyncio

    if market == "us_stock":
        from app.services.us_stock_search import search as us_search

        # 목록이 아직 없으면 기다리게 하지 않고 '준비 중' 을 돌려준다.
        return await asyncio.to_thread(us_search, q, limit)

    if market == "crypto":
        from app.services.paper_market_crypto import search_krw_markets

        return await asyncio.to_thread(search_krw_markets, q, limit)

    if market in ("spot", "futures"):
        from app.services.paper_market_global import search_global_markets

        return await search_global_markets(market, q, limit)

    from app.services.kr_stock_search import search as kr_search

    return await asyncio.to_thread(kr_search, q, limit)


@router.get("/markets", summary="거래 가능 종목 목록")
async def markets(market: str = MarketQ, _user: User = Depends(get_current_user)):
    """자산군별 종목 목록.

    · crypto            — 업비트 원화마켓(공개 API)
    · kr_stock          — 시그널 스캐너 유니버스(코드·종목명은 불변 사실)
    · us_stock          — 대형주 고정 유니버스
    · spot / futures    — 거래소 공개 API, 거래대금 상위 USDT 마켓

    조회 실패 시 **빈 목록**이며 목록을 지어내지 않는다(§178).
    그때는 `reason` 에 **왜 비었는지**가 실린다 — 거래소에 못 물어본 것과
    물어봤는데 0건인 것을 화면이 구분할 수 있어야 한다(0건이면 `reason` 은 빈 문자열).
    """
    import asyncio

    if market == "crypto":
        from app.services.paper_market_crypto import list_krw_markets_result

        return {"market": market, **await asyncio.to_thread(list_krw_markets_result, 60)}

    if market in ("us_stock", "spot", "futures"):
        from app.services.paper_market_global import list_global_markets_result

        return {"market": market, **await list_global_markets_result(market, 40)}

    from app.ai.signal_scanner import STOCK_UNIVERSE

    return {
        "market": market,
        "available": True,
        "reason": "",
        "items": [{"code": c, "name": n} for c, n in STOCK_UNIVERSE],
    }


@router.post("/order", summary="모의 주문 (매수/매도)")
async def order(
    req: OrderRequest = Body(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """실시세에 대고 체결을 계산한다. 주문은 증권사로 나가지 않는다.

    응답의 `status` 는 filled / partial / pending / rejected / no_market_data.
    체결되지 않은 경우에도 `reason` 으로 이유를 그대로 돌려준다.
    """
    side = (req.side or "").lower()
    if side not in ("buy", "sell"):
        raise HTTPException(status_code=400, detail="side 는 buy 또는 sell 이어야 합니다.")
    if req.order_type not in ("지정가", "시장가"):
        raise HTTPException(status_code=400, detail="order_type 은 지정가 또는 시장가여야 합니다.")
    if req.order_type == "지정가" and not req.price:
        raise HTTPException(status_code=400, detail="지정가 주문에는 price 가 필요합니다.")

    return await svc.place_order(
        db=db,
        user_id=current_user.id,
        code=req.code,
        side=side,
        qty=req.qty,
        order_type=req.order_type,
        limit_price=req.price,
        market=req.market,
    )


@router.get("/summary", summary="5자산군 계좌 한눈에 비교")
async def summary(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """자산군 5개 계좌를 나란히 요약한다 — 어디서 잘하고 있는지 보기 위한 것.

    · 금액이 아니라 **시드 대비 %**로 비교한다. 계좌 통화·크기가 달라 금액으로는
      비교가 안 된다(원화 1천만 계좌 +10만원 vs 달러 7천 계좌 +100달러).
    · 손대지 않은 자산군은 `started=false` — 수익률 0%와 구분해야 한다.
    · 표본이 충분한 자산군만 `comparable` 에 담는다. 청산 몇 건으로 승률을
      단정하면 거짓말에 가깝다(§178).

    ★이 응답은 사실 보고이지 투자 판단 제안이 아니다.★ 어느 자산군을 하라거나
    실전으로 가라는 해석을 화면에 붙이면 투자자문이 된다 — 숫자만 보여준다.
    """
    return await svc.get_all_markets_summary(db, current_user.id)


@router.get("/performance", summary="모의투자 성과 (승률·손익비·자산 추이)")
async def performance(
    market: str = MarketQ,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """★단정하지 않는다(§178)★

    · `win_rate` 는 **청산된 매도만** 대상이다. 보유 중인 종목의 평가손익은
      확정이 아니므로 승률에 넣지 않는다(`excludes_open_positions`).
    · 표본이 적으면 `reliable: false` + `notice` — 1건 이기고 "승률 100%" 라고
      보여주는 것은 거짓말에 가깝다. 화면은 이 플래그를 반드시 반영해야 한다.
    · `max_drawdown_pct` 는 평가가 온전했던 시점만으로 계산한다(일부 종목이
      빠진 시점을 섞으면 없는 낙폭이 생긴다).
    · `equity_curve` 의 점 간격은 **일정하지 않다** — 조회 시점마다 쌓이므로
      시간축 그대로 그려야 하며 균등 간격인 척 보간해선 안 된다.
    """
    return await svc.get_performance(db, current_user.id, market)


@router.get("/pending", summary="미체결(대기) 주문")
async def pending(
    market: str = MarketQ,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """지정가에 도달하지 않아 대기 중인 주문.

    조회 시점에 체결을 먼저 시도하므로, 이미 가격이 닿은 주문은 여기 남지 않고
    `newly_filled` 로 보고된다.
    """
    filled = await svc.match_pending(db, current_user.id, market)
    acc = svc.load_account(db, current_user.id, market)
    return {
        "pending_orders": acc.pending_orders,
        "reserved_cash": round(acc.reserved_cash, 2),
        "available_cash": round(acc.available_cash, 2),
        "newly_filled": filled,
    }


@router.delete("/order/{order_no}", summary="대기 주문 취소")
def cancel_order(
    order_no: str,
    market: str = MarketQ,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """대기 중인 지정가 주문을 취소하고 잡아둔 예수금을 돌려준다.

    이미 체결된 주문은 취소할 수 없다 — 그 사실을 그대로 알린다.
    """
    return svc.cancel_order(db, current_user.id, order_no, market)


@router.post("/reset", summary="모의투자 계좌 초기화")
def reset(
    req: ResetRequest = Body(default=ResetRequest()),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """예수금만 남기고 보유·내역을 비운다.

    시드를 생략하면 자산군 기본값을 쓴다 — 달러 계좌에 원화 기준값이 들어가지
    않도록(§178: 연습 손익이 무의미해진다).
    """
    seed = req.seed_cash
    if seed is None:
        seed = float(svc.market_config(req.market)["seed_cash"])
    acc = svc.reset_account(db, current_user.id, seed_cash=seed, market=req.market)
    return {"ok": True, "cash": acc.cash, "seed_cash": acc.seed_cash}


@router.get("/go-live/readiness", summary="실전 전환 준비 상태 (자산군별 체크리스트)")
def go_live_readiness(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """모의로 만져 본 다음 **무엇이 남았는지** 알려 준다.

    모의투자는 "실전 전환을 결정하기 전에 만져 보라"고 있는 것인데, 만져 본
    다음 넘어갈 길이 화면에 없었다. 자산군마다 라이선스·실거래 연결·연습 기록을
    나란히 보여 주고, 남은 준비물의 첫 항목을 `next_step` 으로 준다.

    ★사실 보고이지 투자 판단 제안이 아니다★ `ready` 는 **준비물이 갖춰졌다**는
    뜻일 뿐이다. 화면이 여기에 "지금 실전 가세요" 같은 해석을 붙이면 투자자문이
    된다 — `notice` 를 그대로 띄울 것.

    ★§178★ 글로벌 현물·선물은 실거래 연결 수단이 아직 제품에 없다.
    `supported: false` 와 사유가 그대로 오므로 화면은 그 문구를 보여야 한다 —
    "준비 중" 으로 덮지 않는다.

    ★읽기 전용이다★ 이 엔드포인트는 전환을 실행하지 않는다.
    """
    from app.services.go_live_service import get_go_live_readiness

    return get_go_live_readiness(db, current_user.id)


class GoLiveMarkRequest(BaseModel):
    market: str = Field(..., description="kr_stock | crypto | us_stock | spot | futures")


@router.post("/go-live/mark", summary="실전 전환 표시 (기록만 — 주문 권한 아님)")
def go_live_mark(
    req: GoLiveMarkRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """고객이 "이 자산군은 실전으로 넘어갔다" 고 남긴다.

    ★주문 권한이 열리지 않는다★ 실자금 주문 경로는 이 기록을 보지 않는다.
    실주문 가능 여부는 지금처럼 라이선스·증권사 실전 키가 정한다.

    ★준비물이 안 갖춰졌으면 적지 않는다(§178)★ `ok:false` 와 사유가 온다.
    화면은 그 사유를 그대로 보여줘야 한다 — 성공한 것처럼 꾸미지 않는다.

    표시하면 그 자산군의 `next_step` 이 사라진다(남은 준비물이 생기면 다시 온다).
    """
    from app.services.go_live_service import mark_went_live

    return mark_went_live(db, current_user.id, req.market)


@router.post("/go-live/unmark", summary="실전 전환 표시 해제")
def go_live_unmark(
    req: GoLiveMarkRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """잘못 표시했을 때 고객이 스스로 되돌린다. 해제하면 안내가 다시 보인다."""
    from app.services.go_live_service import unmark_went_live

    return unmark_went_live(db, current_user.id, req.market)
