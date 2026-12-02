"""한국투자증권 국내 선물·옵션 어댑터 (2026-07, Fable5 · 신규 스캐폴딩)

⚠️⚠️ 미검증 스캐폴딩 — 실주문 경로는 배선만 하고 실호출은 하지 않는다 ⚠️⚠️
    회장님 KIS 선물옵션 계좌(CC계좌)+실키+장중 검증이 있어야 실체결이 가능하다.
    이 어댑터의 buy/sell/modify/cancel 은 TR·파라미터 매핑 구조만 완성돼 있고,
    실제 KIS 서버 POST 는 하지 않는다(_LIVE_ORDER_ENABLED=False). 가짜 체결(성공 가정)
    을 절대 만들지 않는다 — 미검증 상태에서는 "실키 연동 필요" 를 명확히 반환한다.

── 선물옵션이 주식과 다른 위험 (코드 주석 경고) ─────────────────────────────
  · 증거금 거래: 계좌 예수금의 수 배 명목가치를 거래 → 손익이 증폭된다.
  · 승수(multiplier): KOSPI200 선물 25만원/pt, 미니 5만원/pt, 위클리/월물 옵션 상이.
    체결가 × 수량 × 승수 = 실제 손익금액. 수량 1계약이 수천만원 명목가치일 수 있다.
  · 만기(expiry): 매월 두 번째 목요일 등 만기가 존재. 만기 후 종목은 소멸/정산된다.
  · 양방향: 주식과 달리 '매도(신규)' 로 진입(숏)이 가능 → 무한 손실 위험(옵션 매도).
  · 콜/풋(option_type)·행사가(strike) 로 손익 구조가 완전히 달라진다.
  이 위험들 때문에 실키 검증 없이 실주문을 흉내내지 않는다.

── KIS Open API 국내 선물옵션 TR (모의 V / 실전 T 접두) ──────────────────────
  ⚠️ 아래 TR ID 는 KIS 국내선물옵션 명세 기준 구조 매핑이며, 실계좌 검증 전이다.
  · 현재가:   FHMIF10000000 (선물), FHMIF10010000 (옵션)  ※ 시세는 실/모의 공통
  · 잔고:     CTFO6118R (선물옵션 잔고) / 모의 VTFO6118R
  · 주문:     TTTO1101U (선물옵션 신규주문) / 모의 VTTO1101U
  · 정정취소: TTTO1103U (선물옵션 정정취소) / 모의 VTTO1103U
  토큰/헤더/세션은 HantuBroker 재사용 (OAuth2 + appkey/appsecret + tr_id).

선물옵션 계좌(CC계좌)는 국내주식 계좌(종합계좌)와 분리된다 — account_no 는 선물옵션
전용 계좌번호(앞 8자리 CANO + 뒤 2자리 ACNT_PRDT_CD, 상품코드가 주식과 다름)여야 한다.
"""
from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import Optional

from .broker_base import AccountBalance, OrderResult, StockQuote
from .hantu_broker import HantuBroker

logger = logging.getLogger(__name__)

# ⚠️ 실주문 안전장치 — 실키 검증 전까지 실제 KIS 주문 POST 를 막는 마스터 스위치.
#    회장님 실계좌+실키+장중 검증 후에만 True 로 전환한다(가짜 체결 금지).
_LIVE_ORDER_ENABLED = False

# 선물옵션 승수(1pt 당 원화 명목가치) — 상품별 상이. 실제 승수는 종목 마스터에서
# 조회해야 정확하다(아래는 대표값 · 리스크 계산 참고용, 실주문 검증 항목).
CONTRACT_MULTIPLIER = {
    "KOSPI200_FUT": 250_000,   # KOSPI200 선물 (25만원/pt)
    "MINI_KOSPI200_FUT": 50_000,   # 미니 KOSPI200 선물 (5만원/pt)
    "KOSPI200_OPT": 250_000,   # KOSPI200 옵션
}


@dataclass
class DerivativeInstrument:
    """선물옵션 종목 식별자 — 주식(6자리 코드)과 달리 만기·행사가·콜풋이 필요.

    ⚠️ 선물옵션 고유 필드 — 주식 종목과 근본적으로 다르다:
      · symbol: KIS 선물옵션 종목코드(예: 선물 101S3000, 옵션 201S3320 등 9자리 계열)
      · option_type: "call" | "put" | None(선물은 None)
      · strike: 행사가(옵션만) — 예: 320.0 (KOSPI200 옵션 320.0 행사가)
      · expiry: 만기 (YYYYMM 또는 YYYYMMDD) — 만기 후 종목 소멸
      · multiplier: 승수(1pt 당 원화). 손익금액 = 가격 × 수량 × multiplier
    """
    symbol: str
    option_type: Optional[str] = None      # "call" | "put" | None(선물)
    strike: Optional[float] = None         # 행사가 (옵션 전용)
    expiry: Optional[str] = None           # 만기 YYYYMM / YYYYMMDD
    multiplier: int = 250_000              # 승수 (기본 KOSPI200 25만원/pt)

    @property
    def is_option(self) -> bool:
        return self.option_type in ("call", "put")


class KisDerivativesBroker(HantuBroker):
    """KIS 국내 선물·옵션 — HantuBroker 토큰/세션 위에 선물옵션 TR 매핑.

    ⚠️ 실주문 미검증 스캐폴딩. buy/sell/modify/cancel 은 구조만 완성돼 있고
    _LIVE_ORDER_ENABLED=False 인 동안 실제 KIS POST 를 하지 않는다.
    """

    def __init__(self, is_mock: bool = True, asset_class: str = "kr_futures"):
        super().__init__(is_mock=is_mock)
        # 심볼 → DerivativeInstrument 메타 캐시(만기·행사가·콜풋·승수)
        self._instrument_cache: dict[str, DerivativeInstrument] = {}
        #: 인스턴스가 **명시한** 자산군("kr_futures" | "kr_options").
        #  ★왜 필요한가★ 이 어댑터에는 옵션 시세 TR 분기(FHMIF10010000 · 시장분류 "O")가
        #  처음부터 있었지만 **닿을 수 없었다** — 분기 조건이 `_instrument()` 의
        #  `option_type` 인데 그것을 채우는 `register_instrument` 를 부르는 곳이 0곳이고,
        #  unified_registry 도 asset_class 를 어댑터에 넘기지 않았다. 그래서 국내 **옵션**
        #  인스턴스의 현재가까지 전부 **선물** TR 로 나갔다.
        #  ★종목코드 모양으로 넘겨짚지 않는다★ 코드가 9자리인지·201 로 시작하는지 따위로
        #  판정하지 않는다(근거가 독스트링 한 줄뿐이다). 고객이 인스턴스에 **직접 고른**
        #  자산군만 믿는다.
        self.asset_class = (asset_class or "kr_futures").strip().lower()

    async def _ensure(self) -> bool:
        """lazy 연결 — unified_registry 가 sync 생성 후 첫 호출에서 토큰 발급."""
        if self.token and self.is_connected():
            return True
        if not (self.app_key and self.app_secret):
            return False
        return await self.ensure_token()

    def register_instrument(self, inst: DerivativeInstrument) -> None:
        """선물옵션 종목 메타 등록 — 주문/리스크 계산에 만기·행사가·승수 사용."""
        self._instrument_cache[inst.symbol] = inst

    def _instrument(self, symbol: str) -> DerivativeInstrument:
        """캐시된 종목 메타 반환 — 없으면 선물(승수 기본값) 로 가정한 최소 메타."""
        cached = self._instrument_cache.get(symbol)
        if cached:
            return cached
        # 메타 미등록 — 최소 정보만(선물 가정). 실주문 시엔 register_instrument 필요.
        return DerivativeInstrument(symbol=symbol)

    def _is_option(self, symbol: str) -> bool:
        """이 심볼을 **옵션**으로 조회해야 하는가 — 등록된 메타 우선, 없으면 명시 자산군.

        ★두 출처의 순서를 뒤집지 않는다★ `register_instrument` 로 콜/풋이 실제로 등록된
        종목은 그 메타가 맞다(옵션 인스턴스에 선물 종목이 섞여 들어오는 회를 자산군이
        덮어써 버리면 안 된다). 등록이 없을 때만 고객이 고른 자산군으로 판정한다.
        ★모르는 것을 지어내지 않는다★ 여기서 콜/풋·행사가·만기를 만들어 내지 않는다 —
        「옵션으로 조회할 것인가」 하나만 답한다. 그래서 `_instrument()` 가 주는
        승수·심볼(주문 경로가 쓰는 값)은 **한 글자도 바뀌지 않는다.**
        """
        cached = self._instrument_cache.get(symbol)
        if cached:
            return cached.is_option
        return self.asset_class == "kr_options"

    # ── 시세 ──────────────────────────────────────────────────────────────
    async def get_quote(self, code: str) -> StockQuote:
        """선물옵션 현재가 — FHMIF10000000(선물)/FHMIF10010000(옵션).

        시세 TR 은 실/모의 공통. 옵션이면 옵션 TR 로 분기.
        실데이터 조회 실패 시 price=0 인 빈 시세 반환(가짜 시세 금지).
        """
        await self._ensure()
        sym = (code or "").strip().upper()
        # 등록 메타가 있으면 그것, 없으면 인스턴스가 명시한 자산군(_is_option 참고).
        # 종전에는 `_instrument(sym).is_option` 이라 옵션 갈래에 영영 닿지 못했다.
        is_opt = self._is_option(sym)
        tr_id = "FHMIF10010000" if is_opt else "FHMIF10000000"
        # 시장분류코드: 선물 F / 옵션 O (KIS 국내선물옵션 시세 파라미터)
        cond_mrkt = "O" if is_opt else "F"
        try:
            # ★「초당 거래건수」 거절에 다시 묻는다(2026-10-04)★ 종전에는 `self.client.get`
            #   을 **한 번** 던지고 끝이라, 그 한 번이 KIS 한도에 빗나가면 거절 본문에
            #   `output` 이 없어 `last` 가 0 → **현재가 0원**이 되었다. 엔진은 0원을
            #   '시세 없음' 으로 읽어 그 회차 점검을 통째로 건너뛰고 고객 화면에
            #   「시세를 가져오지 못해 이번 점검을 건너뛰었습니다」 를 찍는다 —
            #   시세는 멀쩡한데 말이다(국내주식이 `42d8e6890` 에서 고친 그 자리다).
            #   판정·간격·횟수는 상속한 **같은 한 벌**을 되묻는다
            #   (`_is_rate_limited`·`_retry_backoff` · 새 규칙 0개). 연속조회를 쓰지
            #   않는 한 페이지 조회라 응답 헤더를 볼 필요가 없어 `_get_inquiry` 로 족하다.
            data = await self._get_inquiry(
                "/uapi/domestic-futureoption/v1/quotations/inquire-price",
                tr_id,
                {"FID_COND_MRKT_DIV_CODE": cond_mrkt, "FID_INPUT_ISCD": sym},
            )
            out = data.get("output", {}) or {}
            last = float(out.get("futs_prpr") or out.get("optn_prpr") or out.get("prpr") or 0)
            if last > 0:
                return StockQuote(
                    code=sym, name=sym,
                    price=last,
                    change=float(out.get("futs_prdy_vrss") or out.get("prdy_vrss") or 0),
                    change_rate=float(out.get("prdy_ctrt") or 0),
                    volume=int(float(out.get("acml_vol") or 0)),
                    open_price=float(out.get("futs_oprc") or out.get("oprc") or 0),
                    high=float(out.get("futs_hgpr") or out.get("hgpr") or 0),
                    low=float(out.get("futs_lwpr") or out.get("lwpr") or 0),
                )
        except Exception as e:  # noqa: BLE001
            logger.warning("[KisDerivatives] 시세 조회 실패 %s: %s", sym, e)
        # 실데이터 없음 — 빈 시세(가짜 값 금지)
        return StockQuote(code=sym, name=sym, price=0.0, change=0.0, change_rate=0.0,
                          volume=0, open_price=0.0, high=0.0, low=0.0)

    # ── 잔고 ──────────────────────────────────────────────────────────────
    async def get_balance(self) -> AccountBalance:
        """선물옵션 계좌 잔고 — CTFO6118R(실전)/VTFO6118R(모의).

        ⚠️ 선물옵션 잔고는 예탁총액·증거금·평가손익 구조가 주식과 다르다.
        실데이터 조회 실패 시 0 잔고(가짜 잔고 금지).
        """
        await self._ensure()
        tr_id = "VTFO6118R" if self.is_mock else "CTFO6118R"
        try:
            # ★「초당 거래건수」 거절에 다시 묻는다(2026-10-04)★ 거절 본문에는
            #   `output2` 가 없어 아래 후보키 읽기 `f(...)` 가 전부 0.0 → 예탁총액·
            #   주문가능현금·평가손익이 **모두 0원**이 되었다. 「국내선물옵션」 자산군을
            #   쓰는 고객은 그 화면을 「살 돈이 없다」로 읽는다. 상속한 같은 한 벌이다.
            data = await self._get_inquiry(
                "/uapi/domestic-futureoption/v1/trading/inquire-balance",
                tr_id,
                {"CANO": self.account_no[:8], "ACNT_PRDT_CD": self.account_no[8:],
                 "MGNA_DVSN": "01", "EXCC_STAT_CD": "1",
                 "CTX_AREA_FK200": "", "CTX_AREA_NK200": ""},
            )
            o2 = data.get("output2", {}) or {}
            if isinstance(o2, list):
                o2 = o2[0] if o2 else {}

            def f(*keys):
                for k in keys:
                    v = o2.get(k)
                    if v not in (None, ""):
                        try:
                            return float(v)
                        except (TypeError, ValueError):
                            pass
                return 0.0
            return AccountBalance(
                total_asset=f("dnca_cash", "prsm_dpast", "tot_dnca_amt"),
                available_cash=f("ord_psbl_cash", "ord_psbl_amt"),
                stock_value=f("evlu_amt", "futr_evlu_amt"),
                total_pnl=f("evlu_pfls_amt", "tot_evlu_pfls_amt"),
                pnl_rate=f("evlu_pfls_rt"),
            )
        except Exception as e:  # noqa: BLE001
            logger.warning("[KisDerivatives] 잔고 조회 실패: %s", e)
        return AccountBalance()

    async def get_holdings(self) -> list:
        """선물옵션 보유 포지션 — 진입방향(매수/매도)·평가손익 포함."""
        await self._ensure()
        tr_id = "VTFO6118R" if self.is_mock else "CTFO6118R"
        try:
            # ★「초당 거래건수」 거절에 다시 묻는다(2026-10-04)★ 거절 본문에는
            #   `output1` 이 없어 **보유 포지션이 0줄**이 되었다 — 고객 계좌 화면의
            #   선물옵션 줄이 통째로 사라지고 「다 청산됐다」로 읽힌다. 상속한 같은 한 벌.
            rows = (await self._get_inquiry(
                "/uapi/domestic-futureoption/v1/trading/inquire-balance",
                tr_id,
                {"CANO": self.account_no[:8], "ACNT_PRDT_CD": self.account_no[8:],
                 "MGNA_DVSN": "01", "EXCC_STAT_CD": "1",
                 "CTX_AREA_FK200": "", "CTX_AREA_NK200": ""},
            )).get("output1", []) or []
        except Exception as e:  # noqa: BLE001
            logger.warning("[KisDerivatives] 보유 조회 실패: %s", e)
            return []
        holdings = []
        for r in rows:
            qty = float(r.get("cblc_qty") or r.get("hldg_qty") or 0)
            if qty == 0:
                continue
            # sll_buy_dvsn_cd: 01 매도 / 02 매수 (선물옵션 진입방향)
            side_cd = r.get("sll_buy_dvsn_cd", "")
            symbol = r.get("shtn_pdno", "") or r.get("pdno", "")
            holdings.append({
                "symbol": symbol,
                # ★`code` 를 함께 싣는다(조각 ㋿¹⁹³′ᵃ³‴¹ᵇ¹)★ `/api/account/holdings` 는
                # `code`/`stock_code`/`shcode` 만 읽어(`routes/account.py` 의 `code = ...`)
                # `symbol` 만 실은 줄을 **한 줄도 남기지 않고 버렸다** — 선물옵션 보유가
                # 고객 계좌 화면에 통째로 없었다. `symbol` 은 그대로 둔다(이 이름을 읽는
                # 기존 호출부가 한 자도 안 바뀐다).
                "code": symbol,
                "name": r.get("prdt_name", ""),
                "quantity": qty,
                # 방향: 선물옵션은 매도진입(숏) 가능 → 부호로 표시
                "side": "sell" if side_cd == "01" else "buy",
                # ★`qty` 도 함께 싣는다(2026-10-04)★ 상속받은 `get_holding_qty` 는
                #   보유 줄의 `h["qty"]` 를 **대괄호로** 읽는다(`hantu_broker.py:383`) —
                #   이 줄에 `quantity` 만 있어서 그 자리가 `KeyError` 로 터졌다. 엔진이
                #   `except Exception` 으로 받아 경고만 남기고 지나갔기 때문에
                #   (`scheduled_strategy_engine.py:1457` fill 교차확인) **국내 선물·옵션은
                #   그 보조 확인을 한 번도 받지 못했다** — 당일체결 조회가 지연된 진입은
                #   포지션으로 교차확인할 길이 있는데도 「체결 미확정」으로 남았다.
                #   해외주식이 `175aad370` 에서 닫은 **같은 어긋남**이다.
                #   ★부호를 싣지 않는다 — `quantity` 와 똑같은 절대값이다★ 이 줄을 읽는
                #   `/api/account/holdings` 는 `qty` 를 **먼저** 보고(`account.py:562`)
                #   `qty <= 0` 인 줄을 버린다 — 음수를 실으면 ⟪숏 포지션이 고객 계좌
                #   화면에서 통째로 사라진다⟫. 그 라우트는 「수량 부호로 추론하지
                #   않는다」를 못으로 박아 두었다(`account.py:451`). 지금 값이 `quantity`
                #   와 같으므로 라우트가 읽는 수는 ★한 자도 안 바뀐다★.
                #   방향이 필요한 자리는 아래 `get_holding_qty` 가 `side` 로 가린다.
                "qty": qty,
                "avg_price": float(r.get("pchs_avg_pric") or 0),
                "current_price": float(r.get("idxx") or r.get("prpr") or 0),
                "pnl": float(r.get("evlu_pfls_amt") or 0),
            })
        return holdings

    async def get_holding_qty(self, symbol: str):
        """특정 종목 보유수량 — ★매도진입(숏)이 걸린 종목은 `None`(판단 불가)★

        상속본(`HantuBroker.get_holding_qty`)과 다른 것은 ⟪숏을 가리는 한 줄⟫ 뿐이다.
        종목 찾기(선행 0 무시 매칭)는 ★같은 한 벌★ 을 되묻는다(`_match_holding`).

        ★왜 가리나(§178)★ 이 값은 fill 교차확인의 ⟪보조 신호⟫ 로만 쓰인다 —
        엔진은 `BUY` + `boundary='entry'` 인 acked 주문에 `held >= need` 를 보고
        체결을 확정한다(`scheduled_strategy_engine.py:1469`). 선물·옵션은 주식과 달리
        ★매도로도 신규 진입(숏)한다★. 같은 종목에 숏 3계약이 있는데 다른 전략의
        ⟪롱 2계약 진입⟫ 이 acked 라면, 그 3 은 `3 >= 2` 를 **통과시켜 ‹아직 안 된
        체결›을 확정으로 위조한다**. 숏은 롱 진입을 corroborate 할 수 없다.
        `None` 은 「판단 불가」라 엔진이 그 회의 판단을 미루고 주문을 `acked` 로
        남긴다 — 당일체결 조회가 제 몫을 한다. `0` 으로 말하면 「미보유 확정」이라
        거짓이다(포지션은 실제로 있다).
        """
        holdings = await self.get_holdings()
        if holdings is None:
            return None
        h = self._match_holding(holdings, symbol)
        if h is None:
            return 0  # 조회 성공 + 그 종목 포지션 없음(확정)
        if str(h.get("side", "")).lower() == "sell":
            return None
        return h["qty"]

    # ── 주문 (⚠️ 구조만 — 실호출 미구현 · 가짜 체결 금지) ────────────────────
    def _order_tr_id(self) -> str:
        """선물옵션 신규주문 TR — 실전 TTTO1101U / 모의 VTTO1101U."""
        return "VTTO1101U" if self.is_mock else "TTTO1101U"

    def _build_order_payload(self, inst: DerivativeInstrument, qty: int,
                             price: float, side: str, order_type: str) -> dict:
        """KIS 선물옵션 주문 JSON 바디 구성 — 실주문 검증 시 이 payload 를 POST 한다.

        ⚠️ 파라미터 매핑 구조만 검증 완료. 실주문 POST 는 _LIVE_ORDER_ENABLED 로 차단.
          · SLL_BUY_DVSN_CD: 01 매도(신규 숏 가능) / 02 매수
          · ORD_DVSN_CD: 01 지정가 / 02 시장가 (선물옵션 주문구분)
          · SHTN_PDNO: 선물옵션 단축종목코드
        """
        # 방향: 선물옵션은 '매도(01)' 로도 신규 진입(숏)이 가능하다 — 주식과 다른 위험.
        sll_buy = "01" if side == "sell" else "02"
        ord_dvsn = "02" if str(order_type).lower() in ("market", "시장가") else "01"
        return {
            "CANO": self.account_no[:8],
            "ACNT_PRDT_CD": self.account_no[8:],
            "SLL_BUY_DVSN_CD": sll_buy,
            "SHTN_PDNO": inst.symbol,
            "ORD_QTY": str(int(qty)),
            # 시장가면 단가 0, 지정가면 지정가(선물옵션 가격은 pt 단위, 승수 별도)
            "UNIT_PRICE": "0" if ord_dvsn == "02" else f"{price}",
            "NMPR_TYPE_CD": "",
            "KRX_NMPR_CNDT_CD": "",
            "ORD_DVSN_CD": ord_dvsn,
        }

    async def _place(self, code: str, qty: int, price: float, side: str,
                     order_type: str) -> OrderResult:
        """선물옵션 신규주문 — ⚠️ 실호출 미구현(스캐폴딩).

        _LIVE_ORDER_ENABLED=False 인 동안 실제 KIS POST 를 하지 않고, 실키 검증이
        필요함을 명확히 반환한다(가짜 체결/성공 가정 절대 금지 · §178).
        실주문 활성화 시엔 아래 payload 를 self.client.post 로 전송하도록 배선만 돼 있다.
        """
        await self._ensure()
        inst = self._instrument((code or "").strip().upper())
        tr_id = self._order_tr_id()
        payload = self._build_order_payload(inst, qty, price, side, order_type)
        # 리스크 로깅 — 명목가치(승수 반영) 를 남겨 실주문 검증 시 참고.
        notional = (price or 0) * int(qty) * inst.multiplier
        logger.info(
            "[KisDerivatives] (미전송) 선물옵션 주문 구성 tr=%s side=%s sym=%s qty=%s "
            "price=%s 승수=%s 명목가치=%s payload=%s",
            tr_id, side, inst.symbol, qty, price, inst.multiplier, notional, payload,
        )
        if not _LIVE_ORDER_ENABLED:
            # ⚠️ 미검증 — 실주문 경로 차단. 정직하게 미전송 사실을 반환.
            return OrderResult(
                success=False,
                message=("선물옵션 실주문 미검증 — 실키(선물옵션 계좌)·장중 검증 후 "
                         "_LIVE_ORDER_ENABLED 활성화 필요. (주문 미전송)"),
            )
        # ── 실주문 활성화 시 배선(현재 도달 불가) ─────────────────────────
        # res = await self.client.post(
        #     f"{self.base}/uapi/domestic-futureoption/v1/trading/order",
        #     headers=self._headers(tr_id), json=payload,
        # )
        # data = res.json()
        # if data.get("rt_cd") == "0":
        #     return OrderResult(success=True,
        #                        order_no=data.get("output", {}).get("ODNO", ""))
        # return OrderResult(success=False, message=data.get("msg1", "선물옵션 주문 실패"))
        return OrderResult(success=False, message="선물옵션 실주문 경로 비활성(미검증)")

    async def buy(self, code: str, qty: int, price: float, order_type: str = "지정가",
                  credit: bool = False) -> OrderResult:
        """매수 진입 — 선물 롱 / 옵션 매수. ⚠️ 실호출 미구현(스캐폴딩)."""
        return await self._place(code, qty, price, "buy", order_type)

    async def sell(self, code: str, qty: int, price: float,
                   order_type: str = "지정가") -> OrderResult:
        """매도 진입(숏) 또는 청산 — ⚠️ 선물옵션은 '매도'로 신규 숏 진입이 가능하다.
        옵션 매도는 이론상 무한손실 위험. 실호출 미구현(스캐폴딩)."""
        return await self._place(code, qty, price, "sell", order_type)

    async def modify_order(self, order_no: str, qty: int, price: float,
                           org_branch_no: str = "", code: str = "") -> OrderResult:
        """정정 — TTTO1103U/VTTO1103U. ⚠️ 실호출 미구현(스캐폴딩)."""
        if not _LIVE_ORDER_ENABLED:
            return OrderResult(success=False, order_no=order_no,
                               message="선물옵션 정정 미검증 — 실키 연동 필요(미전송)")
        return OrderResult(success=False, order_no=order_no,
                           message="선물옵션 정정 경로 비활성(미검증)")

    async def cancel_order(self, order_no: str, org_branch_no: str = "",
                           code: str = "") -> OrderResult:
        """취소 — TTTO1103U/VTTO1103U(취소구분). ⚠️ 실호출 미구현(스캐폴딩)."""
        if not _LIVE_ORDER_ENABLED:
            return OrderResult(success=False, order_no=order_no,
                               message="선물옵션 취소 미검증 — 실키 연동 필요(미전송)")
        return OrderResult(success=False, order_no=order_no,
                           message="선물옵션 취소 경로 비활성(미검증)")

    async def get_orderbook(self, code: str) -> dict:
        """호가 — MVP 는 시세 기반 최소 구조(선물옵션 전용 호가 TR 은 실키 검증 후)."""
        q = await self.get_quote(code)
        return {"code": code,
                "asks": [{"price": q.price, "qty": 0}] if q.price else [],
                "bids": [{"price": q.price, "qty": 0}] if q.price else []}
