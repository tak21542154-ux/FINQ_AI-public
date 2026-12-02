"""한국투자증권 해외주식(미국) 어댑터 (2026-07, Fable5)

사장 KIS 앱키에 해외주식 권한 확인됨(2026-07-03 프로브: AAPL 시세 rt_cd=0,
잔고 TTTS3012R 정상) → Alpaca 외에 국내 증권사 계좌로 미국 주식을 매매하는 경로.

- 시세: HHDFS00000300 (EXCD NAS→NYS→AMS 순차 폴백)
- 잔고: TTTS3012R(실전) / VTTS3012R(모의)
- 주문: TTTT1002U 매수 / TTTT1006U 매도 (모의 VTTT1002U/VTTT1006U) — 미국은 지정가만
  지원하므로 '시장가'는 현재가 ±5% 공격적 지정가로 에뮬레이션
- 정정/취소: TTTT1004U (모의 VTTT1004U)

토큰/헤더는 HantuBroker 재사용. 미국 장시간: 23:30~06:00 KST(서머타임 22:30~05:00).
"""
from __future__ import annotations

import logging

from .broker_base import AccountBalance, OrderResult, StockQuote
from .hantu_broker import HantuBroker

logger = logging.getLogger(__name__)

# 시세 조회용 거래소 코드 → 주문용 거래소 코드
EXCD_TO_EXCG = {"NAS": "NASD", "NYS": "NYSE", "AMS": "AMEX"}


class KisOverseasBroker(HantuBroker):
    """KIS 해외주식(미국) — HantuBroker 의 토큰/세션 위에 해외 TR 구현."""

    def __init__(self, is_mock: bool = True):
        super().__init__(is_mock=is_mock)
        self.default_excg = "NASD"          # 주문 기본 거래소
        self._excd_cache: dict[str, str] = {}  # 심볼 → 시세 거래소(EXCD)

    async def _ensure(self) -> bool:
        """lazy 연결 — unified_registry 가 sync 생성 후 첫 호출에서 토큰 발급."""
        if self.token and self.is_connected():
            return True
        if not (self.app_key and self.app_secret):
            return False
        return await self.ensure_token()

    # ── 시세 ──────────────────────────────────────────────────────────────
    async def get_quote(self, code: str) -> StockQuote:
        """미국주식 현재가 (HHDFS00000300 · EXCD NAS→NYS→AMS 순차 폴백).

        ★「초당 거래건수」 거절에 다시 묻는다 — 형제들과 같은 한 벌이다★
        (`_get_inquiry` → `_is_rate_limited`·`_retry_backoff` · 새 규칙 0개.)
        2026-10-04 까지 이 파일에서 ★재시도 0회로 남은 마지막 조회★ 가 여기였다 —
        잔고(`a370610e0` 계열)·보유·체결·미체결은 전부 그 한 벌로 옮겨졌는데
        시세만 `self.client.get` 을 한 번 던지고 끝이었다.

        ★그 한 번이 빗나가면 무슨 일이 났나★ 거절 본문에는 `output` 이 없다 →
        `last` 가 0 → 거래소 셋을 다 돌고 ★현재가 $0.00★ 을 돌려줬다. 그 값은
        고객 화면에서 「이 종목이 0달러」로 읽히고, 시장가 주문은 `_order_price`
        → `_place` 에서 「해외주식 가격 조회 실패 — 주문 불가」 로 거절된다.
        그리고 그 거절은 ★잠깐 기다렸다 다시 물으면 그대로 성공하는 거절★ 이다.

        ★보내는 요청은 0글자 바뀌지 않는다★ 주소·`tr_id`·파라미터 그대로이고
        `_headers()` 가 이미 `custtype: "P"` 를 담고 있다(종전의 덮어쓰기와 같은 값).
        막히지 않은 회는 ★호출 1회★ 로 종전과 같다.

        ★끝까지 막힌 회는 종전과 같은 값이다(§178)★ 여기서 예외를 올리지 않는다 —
        `_order_price`·`get_orderbook` 이 `price <= 0` 을 보고 종전과 똑같이
        거절/빈 호가로 말하는 자리이기 때문이다(실자금 주문 경로 0줄). 대신
        증권사가 말해 준 사유를 로그에 남긴다(자매 `get_holdings` 와 같은 꼴).
        """
        await self._ensure()
        sym = code.upper().strip()
        excds = [self._excd_cache[sym]] if sym in self._excd_cache else ["NAS", "NYS", "AMS"]
        last_reject: dict = {}
        for excd in excds:
            data = await self._get_inquiry(
                "/uapi/overseas-price/v1/quotations/price",
                "HHDFS00000300",
                {"AUTH": "", "EXCD": excd, "SYMB": sym},
            )
            if str(data.get("rt_cd", "")) != "0":
                last_reject = data
            out = data.get("output", {}) or {}
            last = float(out.get("last") or 0)
            if last > 0:
                self._excd_cache[sym] = excd
                return StockQuote(
                    code=sym, name=sym,
                    price=last,
                    change=float(out.get("diff") or 0),
                    change_rate=float(out.get("rate") or 0),
                    volume=int(float(out.get("tvol") or 0)),
                    open_price=float(out.get("open") or 0),
                    high=float(out.get("high") or 0),
                    low=float(out.get("low") or 0),
                )
        if last_reject:
            logger.warning(
                "[KisOverseas] %s 시세 조회 실패 — %s (rt_cd=%s) · 「$0.00」 은 "
                "가격이 아니라 ‹못 물어봤다› 다",
                sym,
                last_reject.get("msg1") or "사유 미상",
                last_reject.get("rt_cd") if "rt_cd" in last_reject else "응답에 없음",
            )
        return StockQuote(code=sym, name=sym, price=0.0, change=0.0, change_rate=0.0,
                          volume=0, open_price=0.0, high=0.0, low=0.0)

    # ── 잔고 ──────────────────────────────────────────────────────────────
    async def get_balance(self) -> AccountBalance:
        await self._ensure()
        tr_id = "VTTS3012R" if self.is_mock else "TTTS3012R"
        # ★「초당 거래건수 초과」는 '잔고 0달러' 가 아니다 — 잠깐 기다리면 같은
        #   요청이 그대로 성공한다★ 종전에는 GET 한 번이라, 그 거절 본문에
        #   `output2` 가 없어 아래 `f(...)` 가 전부 0.0 을 읽고 **총자산·예수금·
        #   평가손익이 모두 0달러**가 되었다. 미국주식 인스턴스를 돌리는 고객은
        #   「살 돈이 없다」로 읽는다. 국내(`HantuBroker.get_balance`)는 2026-10-04
        #   에 이 재시도를 얻었는데(`a370610e0`) **해외는 상속만 하고 제 TR 을
        #   재시도 0회로 두고 있었다**.
        #   판정·간격은 국내 조회·주문 경로와 **같은 한 벌**을 되묻는다
        #   (`_get_inquiry` → `_is_rate_limited`·`_retry_backoff`) — 새 규칙 0개.
        #   연속조회(`CTX_AREA_*200`)를 쓰지 않는 한 페이지 조회라 응답 헤더를 볼
        #   필요가 없어 json 만 주는 `_get_inquiry` 로 족하다.
        # ★그리고 2026-10-04 부터는 끝내 막힌 회를 «0달러» 로 말하지 않는다★
        #   아래 `rt_cd` 검사가 그 자리다 — 국내(`HantuBroker.get_balance`)가
        #   2026-08-24 에 같은 거짓말을 고친 그 검사를 그대로 베꼈다.
        data = await self._get_inquiry(
            "/uapi/overseas-stock/v1/trading/inquire-balance", tr_id,
            {"CANO": self.account_no[:8], "ACNT_PRDT_CD": self.account_no[8:],
             "OVRS_EXCG_CD": "NASD", "TR_CRCY_CD": "USD",
             "CTX_AREA_FK200": "", "CTX_AREA_NK200": ""},
        )
        # ★조회 실패를 «0달러» 로 말하지 않는다(§178)★ 종전에는 `rt_cd` 를 아예 보지
        #   않아, rate-limit 이 아닌 거절(계좌번호 오류·해외주식 권한 없음·조회 자료
        #   없음 등)에서 거절 본문에 `output2` 가 없고 아래 `f(...)` 가 전부 0.0 을
        #   읽어 **총자산·예수금·평가손익이 모두 0달러**가 되었다. 매매 앱에서 그
        #   거짓말은 「살 돈이 없다」로 읽힌다 — 국내는 예수금 4억 6,455만원 계좌가
        #   「0원」으로 보고된 실측(2026-08-24)을 근거로 같은 자리를 고쳤고
        #   (`HantuBroker.get_balance`), 해외는 그 검사를 상속받지 못한 채 남아 있었다.
        #   ★부르는 자리들은 이 예외를 이미 받는다★ 국내가 2026-08-24 부터 같은
        #   예외를 올리고 있어서다 — `/api/instances/{id}/balance` 는
        #   `open_orders_error_reason` 으로 **빈 상태+사유**를 내고
        #   (`instances.py:1976`), `instance_sync_engine._fetch_balance` 는 사유별
        #   간격을 두고 물러나며(`:466`), `instance_manager` 의 요약·검증도
        #   `except` 로 감싸 있다(`:2416`·`:1625`).
        #   ★rt_cd='0' 인데 행이 없으면 0달러가 맞다★ 그것은 「조회 성공 + 잔고 행
        #   없음」이다(국내와 같은 판정).
        if str(data.get("rt_cd", "")) != "0":
            raise RuntimeError(
                f"KIS 해외주식 잔고 조회 실패 — {data.get('msg1') or '사유 미상'} "
                f"(rt_cd={data.get('rt_cd') if 'rt_cd' in data else '응답에 없음'})")
        o2 = data.get("output2", {}) or {}
        if isinstance(o2, list):
            o2 = o2[0] if o2 else {}
        # 응답 필드가 배포/모의에 따라 달라 후보 키를 순차 시도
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
            total_asset=f("tot_asst_amt", "frcr_evlu_tota", "tot_evlu_pfls_amt"),
            available_cash=f("frcr_dncl_amt_2", "frcr_dncl_amt", "ord_psbl_frcr_amt"),
            stock_value=f("evlu_amt_smtl", "frcr_buy_amt_smtl1"),
            total_pnl=f("ovrs_tot_pfls", "tot_evlu_pfls_amt"),
            pnl_rate=f("tot_pftrt", "evlu_pfls_rt"),
        )

    async def get_holdings(self) -> list | None:
        """해외주식 보유 목록. 조회 실패 시 None(§178 — `[]`와 구분).

        국내 `HantuBroker.get_holdings` 와 **같은 규약**이다: `None`=판단 불가,
        `[]`=조회 성공 + 미보유 확정.
        """
        await self._ensure()
        tr_id = "VTTS3012R" if self.is_mock else "TTTS3012R"
        # ★잔고와 같은 TR·같은 파라미터다 — 재시도도 같은 한 벌이다★ 이 조회가
        #   「초당 거래건수」로 막히면 거절 본문에 `output1` 이 없어 **보유 0줄**이
        #   되고, 고객 계좌 화면의 미국주식 종목 줄이 통째로 사라진다(예수금 줄만
        #   남는다). 국내 `get_holdings` 는 2026-10-04 에 이 재시도를 얻었다
        #   (`bc3e95473`). 2026-10-04 부터는 아래처럼 쪽을 돌기 때문에 응답 헤더를
        #   함께 봐야 해서 `_get_inquiry` 가 아니라 `_get_inquiry_res` 를 쓴다.
        # ★2026-10-04 부터는 끝내 막힌 회를 «종목 0줄» 로 말하지 않는다★ 종전에는
        #   `rt_cd` 를 아예 보지 않아, rate-limit 이 아닌 거절(계좌번호 오류·해외주식
        #   권한 없음 등)에서 거절 본문에 `output1` 이 없어 `[]` 가 나갔다. 고객 계좌
        #   화면의 미국주식 종목 줄이 통째로 사라지고 예수금 줄만 남아 「다 팔렸다」로
        #   읽혔다. 자매 메서드 `get_balance` 는 같은 응답의 `rt_cd` 를 보고 예외를
        #   올린다(`d9a572f03`) — 같은 한 번의 거절을 두 메서드가 다르게 말하고 있었다.
        #   ★국내 규약을 그대로 베꼈다 — 새 규약 0개★ `HantuBroker.get_holdings` 는
        #   실패를 `None`, 조회 성공+미보유를 `[]` 로 구분한다. 그 구분이 중요한 까닭은
        #   `[]` 가 **「보유 0주」 확정**으로 쓰이기 때문이다 — 상속받은
        #   `get_holding_qty` 가 `[]` 에서 `0` 을 돌려주고, 그 0 이 체결 미확정 판단의
        #   근거가 된다(`scheduled_strategy_engine` fill 교차확인). 실패를 `[]` 로
        #   위장하면 「안 샀다」는 거짓 확정이 그 자리로 흘러든다.
        #   ★`get_holding_qty` 는 `None` 을 이미 받는다★ `holdings is None` 이면
        #   `None`(판단 불가)을 돌려주고, 엔진은 그 회의 판단을 미룬다 — 0 으로
        #   읽히는 길이 없다.
        #   ★`rt_cd='0'` 인데 `output1` 이 없으면 `[]` 가 맞다★ 그것은 「조회 성공 +
        #   보유 행 없음」이다(국내·잔고와 같은 판정).
        # ★이 조회도 보유 «첫 쪽» 만 봤다(2026-10-04)★ 커서(`CTX_AREA_FK200`/
        #   `NK200`)를 `""` 로만 보내고 `output1` 한 쪽만 읽었다 — 보유 종목이 많은
        #   미국주식 계좌에서 ★2쪽이 조용히 빠져★ 고객 계좌 화면에 그 종목 줄이
        #   아예 없었다. 없는 줄로 보이는 보유는 ⟪청산 못 한 포지션⟫ 이다.
        #   국내(`HantuBroker.get_holdings`, `bc3e95473`)의 쪽 루프를 ★그대로
        #   베꼈다★ — 새 규칙 0개 · `MAX_PAGES` 도 같은 10 이다.
        #   연속조회라 응답 헤더(`tr_cont`)를 함께 봐야 해서 json 만 주는
        #   `_get_inquiry` 가 아니라 `_get_inquiry_res` 를 쓴다(판정·간격·횟수는
        #   한 글자도 다르지 않다).
        #   ※ ★해외 TR 의 연속조회를 실응답으로는 못 봤다(§178)★ 이 PC 에 한투
        #     해외계좌가 없다. 선례 2건(`821460548` 체결조회 · `35a8ff448`
        #     미체결)이 쓴 판정을 그대로 쓴다 — 헤더 우선(F/M=계속 · D/E=마지막),
        #     헤더가 없으면 커서 비공백을 '계속'. 커서가 비어 오는(=쪽이 하나인)
        #     계좌는 ★호출 1회★ 로 고침 전과 한 글자도 같다.
        # ★쪽 상한에 걸리면 모아 둔 것을 버리고 `None` 이다★ `get_open_orders` 는
        #   같은 자리에서 예외를 올리는데 여기는 `None` 이 맞다 — 이 메서드의 규약은
        #   `None`(못 물었다)/`[]`(물어봤고 없다) 구분이고, 라우트는 `None` 을
        #   `X-Holdings-Unreachable` 로 세어 화면이 「못 물어본 계좌가 N개」 를 말하게
        #   한다(`175aad370` · `account.py:541`). 반쯤 읽은 목록을 돌려주면 그 화면이
        #   ⟪이게 전부⟫ 로 읽고, `get_holding_qty` 가 빠진 종목을 「0주」로 확정한다.
        holdings: list = []
        fk, nk, cont = "", "", ""
        MAX_PAGES = 10
        for _page in range(MAX_PAGES):
            res = await self._get_inquiry_res(
                "/uapi/overseas-stock/v1/trading/inquire-balance", tr_id,
                {"CANO": self.account_no[:8], "ACNT_PRDT_CD": self.account_no[8:],
                 "OVRS_EXCG_CD": "NASD", "TR_CRCY_CD": "USD",
                 "CTX_AREA_FK200": fk, "CTX_AREA_NK200": nk},
                extra_headers={"tr_cont": cont} if cont else None,
            )
            data = res.json()
            if str(data.get("rt_cd", "")) != "0":
                logger.warning(
                    "[KisOverseas] 보유 목록 조회 실패 — %s (rt_cd=%s) · 「종목 0줄」이 "
                    "아니라 '판단 불가'(None)로 올린다",
                    data.get("msg1") or "사유 미상",
                    data.get("rt_cd") if "rt_cd" in data else "응답에 없음",
                )
                return None
            rows = data.get("output1", []) or []
            holdings.extend(self._holding_rows(rows))
            try:
                cont_resp = str(res.headers.get("tr_cont", "") or "").strip()
            except Exception:  # noqa: BLE001 — 헤더를 못 읽으면 커서만 본다
                cont_resp = ""
            fk = str(data.get("ctx_area_fk200", "") or "").strip()
            nk = str(data.get("ctx_area_nk200", "") or "").strip()
            if not (cont_resp in ("F", "M") or (cont_resp == "" and bool(nk))):
                return holdings
            cont = "N"
        logger.warning(
            "[KisOverseas] 보유 목록이 %d쪽을 넘어 다 읽지 못했다 — 반쯤 읽은 "
            "목록을 버리고 '판단 불가'(None)로 올린다", MAX_PAGES,
        )
        return None

    def _holding_rows(self, rows: list) -> list:
        """`output1` 한 쪽을 고객 화면이 읽는 줄로 옮긴다(쪽 루프가 쪽마다 부른다).

        ★값·이름을 한 글자도 바꾸지 않았다★ 쪽나눔(2026-10-04)을 넣으면서 본문을
        루프 밖으로 옮긴 것뿐이다 — 읽는 KIS 칸, 싣는 키, `available` 을 못 읽을 때
        키를 아예 안 만드는 규칙까지 종전과 같다.
        """
        holdings: list = []
        for r in rows:
            qty = float(r.get("ovrs_cblc_qty") or 0)
            if qty <= 0:
                continue
            item = {
                "symbol": r.get("ovrs_pdno", ""),
                # ★`code` 를 함께 싣는다(조각 ㋿¹⁹³′ᵃ³‴¹ᵇ, 2026-09-05)★ 한투 국내와
                #   **같은 병**이다 — `/api/account/holdings` 는 `code`·`stock_code`·
                #   `shcode` 에서만 종목코드를 찾아(`account.py:391`) `symbol` 만 실은
                #   이 줄을 `if not code: continue` 로 통째로 버렸다. 미국주식 인스턴스를
                #   돌리는 고객의 계좌 화면에 보유가 한 줄도 안 나왔다.
                #   `symbol` 은 그대로 둔다(기존 호출부가 한 자도 안 바뀐다).
                "code": r.get("ovrs_pdno", ""),
                "name": r.get("ovrs_item_name", ""),
                "quantity": qty,
                # ★`qty` 도 함께 싣는다(2026-10-04)★ 상속받은 `get_holding_qty` 는
                #   `h["qty"]` 를 **대괄호로** 읽는다(`hantu_broker.py:383`) — 이 줄에
                #   `quantity` 만 있어서 그 자리가 `KeyError` 로 터졌다. 터진 자리를
                #   엔진이 `except Exception` 으로 받아 경고만 남기고 지나갔기 때문에
                #   (`scheduled_strategy_engine` fill 교차확인) **미국주식은 그 보조
                #   확인을 한 번도 받지 못했다** — 당일체결 조회가 지연된 매수는
                #   잔고로 교차확인할 길이 있는데도 「체결 미확정」으로 남았다.
                #   국내(`hantu_broker.get_holdings`)가 쓰는 이름 그대로다 — 새로 지은
                #   이름이 0개고, `quantity` 는 그대로 둔다(라우트·기존 호출부가 한
                #   자도 안 바뀐다).
                "qty": qty,
                "avg_price": float(r.get("pchs_avg_pric") or 0),
                "current_price": float(r.get("now_pric2") or 0),
                "pnl": float(r.get("frcr_evlu_pfls_amt") or 0),
            }
            # 주문가능수량(조각 ㋿¹⁹³′ᵃ³‴¹ᵃ) — 총 보유(`ovrs_cblc_qty`)와 다른 칸이다.
            # 미체결 매도가 걸린 만큼은 여기서 빠져 온다. 국내(`hantu_broker`)가 같은
            # 이름(`ord_psbl_qty`)으로 이미 읽고 있고, 라우트의 `_orderable_or_none` 도
            # 그 이름을 이미 후보에 두고 있다 — **새로 지은 이름이 0개다.**
            # ★못 읽으면 키를 아예 안 만든다★ 0 으로 채우면 「팔 것이 없다」, `qty` 로
            # 채우면 「전량 팔 수 있다」는 거짓이 된다(§178). 이 PC 에 한투 해외계좌가
            # 없어 실응답으로는 못 봤다 — 그래서 없을 때 종전과 똑같이 떨어지게 둔다.
            try:
                item["available"] = float(r["ord_psbl_qty"])
            except (KeyError, TypeError, ValueError):
                pass
            holdings.append(item)
        return holdings

    # ── 주문 ──────────────────────────────────────────────────────────────
    async def _order_price(self, code: str, price: float, side: str) -> float:
        """미국은 API 지정가만 — 시장가 요청 시 현재가 ±5% 공격적 지정가로 에뮬레이션."""
        if price and price > 0:
            return round(price, 2)
        q = await self.get_quote(code)
        if q.price <= 0:
            return 0.0
        return round(q.price * (1.05 if side == "buy" else 0.95), 2)

    async def _place(self, code: str, qty: int, price: float, side: str) -> OrderResult:
        await self._ensure()
        px = await self._order_price(code, price, side)
        if px <= 0:
            return OrderResult(success=False, message="해외주식 가격 조회 실패 — 주문 불가")
        if side == "buy":
            tr_id = "VTTT1002U" if self.is_mock else "TTTT1002U"
        else:
            tr_id = "VTTT1006U" if self.is_mock else "TTTT1006U"
        sym = code.upper().strip()
        excg = EXCD_TO_EXCG.get(self._excd_cache.get(sym, "NAS"), self.default_excg)
        res = await self.client.post(
            f"{self.base}/uapi/overseas-stock/v1/trading/order",
            headers=self._headers(tr_id),
            json={"CANO": self.account_no[:8], "ACNT_PRDT_CD": self.account_no[8:],
                  "OVRS_EXCG_CD": excg, "PDNO": sym,
                  "ORD_QTY": str(int(qty)), "OVRS_ORD_UNPR": f"{px:.2f}",
                  "ORD_SVR_DVSN_CD": "0", "ORD_DVSN": "00"},
        )
        data = res.json()
        if data.get("rt_cd") == "0":
            return OrderResult(success=True, order_no=data.get("output", {}).get("ODNO", ""),
                               filled_qty=0, filled_price=px)  # 접수 — 체결은 별도 확인
        return OrderResult(success=False, message=data.get("msg1", "해외주문 실패"))

    async def buy(self, code: str, qty: int, price: float, order_type: str = "지정가",
                  credit: bool = False) -> OrderResult:
        # 2026-07: 'limit' 도 지정가 인식 — 이전엔 엔진이 넘긴 'limit' 이 시장가
        # 에뮬레이션(현재가 +5% 공격지정가)으로 변형됐음.
        is_limit = str(order_type).lower() in ("지정가", "limit")
        return await self._place(code, qty, price if is_limit else 0.0, "buy")

    async def sell(self, code: str, qty: int, price: float, order_type: str = "지정가") -> OrderResult:
        is_limit = str(order_type).lower() in ("지정가", "limit")
        return await self._place(code, qty, price if is_limit else 0.0, "sell")

    async def _rvse_cncl(self, order_no: str, code: str, qty: int, price: float, dvsn: str) -> OrderResult:
        await self._ensure()
        tr_id = "VTTT1004U" if self.is_mock else "TTTT1004U"
        sym = code.upper().strip() if code else ""
        excg = EXCD_TO_EXCG.get(self._excd_cache.get(sym, "NAS"), self.default_excg)
        res = await self.client.post(
            f"{self.base}/uapi/overseas-stock/v1/trading/order-rvsecncl",
            headers=self._headers(tr_id),
            json={"CANO": self.account_no[:8], "ACNT_PRDT_CD": self.account_no[8:],
                  "OVRS_EXCG_CD": excg, "PDNO": sym, "ORGN_ODNO": order_no,
                  "RVSE_CNCL_DVSN_CD": dvsn,
                  "ORD_QTY": str(int(qty)), "OVRS_ORD_UNPR": f"{max(price, 0):.2f}",
                  "ORD_SVR_DVSN_CD": "0"},
        )
        data = res.json()
        if data.get("rt_cd") == "0":
            return OrderResult(success=True,
                               order_no=data.get("output", {}).get("ODNO", order_no))
        return OrderResult(success=False, order_no=order_no,
                           message=data.get("msg1", "정정/취소 실패"))

    async def modify_order(self, order_no: str, qty: int, price: float,
                           org_branch_no: str = "", code: str = "") -> OrderResult:
        return await self._rvse_cncl(order_no, code, qty, price, "01")

    async def cancel_order(self, order_no: str, org_branch_no: str = "",
                           code: str = "", qty: int = 0) -> OrderResult:
        # qty: 호출부가 미체결 잔량을 알면 넘긴다(WO-B5). 기본 0 = 종전 동작 그대로.
        return await self._rvse_cncl(order_no, code, int(qty or 0), 0.0, "02")

    async def get_orderbook(self, code: str) -> dict:
        # 해외 호가는 별도 TR — MVP 는 시세 기반으로 대체 (엔진은 get_quote 사용)
        q = await self.get_quote(code)
        return {"code": code, "asks": [{"price": q.price, "qty": 0}] if q.price else [],
                "bids": [{"price": q.price, "qty": 0}] if q.price else []}

    # ── 체결 대사 ─────────────────────────────────────────────────────────
    async def get_order_fills(self, order_no: str, date_yyyymmdd: str = "") -> dict:
        """주문번호로 해외주식 체결 조회 (TTTS3035R/VTTS3035R).

        ★반드시 오버라이드해야 한다★ HantuBroker 를 상속하므로, 이걸 정의하지 않으면
        **국내 체결조회(TTTC8001R, /domestic-stock/)** 가 해외 주문번호로 호출된다.
        국내 TR 에 해외 주문이 있을 리 없어 항상 found=False 를 돌려주고, 해외 주문은
        영원히 '미확정'으로 남는다.

        반환 규약은 국내와 동일: {found, filled_qty, filled_price, order_qty, status_name}
        조회 실패는 found=False 로 — '체결 안 됨'이 아니라 '모름'이며, 호출부
        (order_engine._check_fill)가 체결로 단정하지 않고 미확정을 유지한다(§178).
        """
        import time as _time

        if not await self._ensure():
            return {"found": False, "filled_qty": 0, "filled_price": 0.0,
                    "order_qty": 0, "status_name": "토큰 발급 실패"}

        tr_id = "VTTS3035R" if self.is_mock else "TTTS3035R"
        d = date_yyyymmdd or _time.strftime("%Y%m%d")
        # ★「초당 거래건수 초과」는 '체결 안 됨' 도 '조회 실패' 도 아니다 — 잠깐
        #   기다리면 같은 요청이 그대로 성공한다★ 종전에는 `self.client.get` 을
        #   ★한 번★ 던지고 끝이라, 그 거절 본문에 `output` 이 없어 아래 루프가
        #   한 줄도 못 돌고 `found: False` + `msg1` 로 끝났다. 대사(reconcile)와
        #   체결 폴링(`order_engine._check_fill`·`_poll_fill_once`·
        #   `_reconcile_one`)은 그것을 「판단 불가 · 유지+경고」로 받으므로,
        #   ★이미 체결된 미국주식 주문이 「체결 미확정」★ 으로 고객 주문 내역에
        #   그대로 머물렀다.
        #   ★이 자리는 그 거절에 가장 잘 걸린다★ 재기동 대사가 미결 행마다 이
        #   조회를 ★연달아★ 부른다(`_reconcile_one` 의 ①번 갈래 — `list_day_orders`
        #   보다 먼저다). 국내(`HantuBroker.get_order_fills`)는 2026-10-04 에
        #   같은 자리를 고쳤고(`ebd3ecd4e`) ★해외만 재시도 0회로 남아 있었다★
        #   (`fa0028588`·`d9a572f03` 는 잔고·보유만 손댔다).
        #   판정·간격·횟수는 국내 조회·주문 경로와 ★같은 한 벌★ 을 되묻는다
        #   (`_get_inquiry` → `_is_rate_limited`·`_retry_backoff`) — 새 규칙 0개.
        #   rate-limit 이 아닌 거절(계좌번호 오류 등)은 ★다시 묻지 않는다★ —
        #   답이 같고 한도만 더 먹는다.
        # ★보내는 요청은 0글자 바뀌지 않는다★ 주소·`tr_id`·파라미터 그대로 ·
        #   막히지 않은 회는 ★호출 1회★ 로 종전과 같다.
        # ★반환 규약 0글자 바뀜(§178)★ 세 번까지 막히면 종전과 똑같이
        #   `found: False` + 사유를 돌려준다 — 체결을 위조하지 않는다. 그리고
        #   ★`except` 가 예외를 삼키는 종전 규약도 그대로다★ (국내는 올려 보내고
        #   해외는 `found: False` 로 삼킨다 — 호출부 셋이 둘 다 받는다).
        #
        # ★2026-10-04: 이 조회도 당일 주문 «첫 쪽» 만 보고 있었다★ 커서
        #   (`CTX_AREA_FK200`/`NK200`)를 `""` 로만 보내고 `output` 한 쪽만 훑었다.
        #   KIS 가 이 TR 을 쪽으로 나눠 주면 당일 주문이 많은 계좌에서 ★막 낸
        #   주문이 2쪽에 있어★ 첫 쪽에서 못 찾고 `found: False` → 호출부 셋
        #   (`_check_fill`·`_poll_fill_once`·`_reconcile_one`)이 「판단 불가 ·
        #   유지+경고」로 받아 ★이미 체결된 미국주식 주문이 「체결 미확정」★ 으로
        #   고객 주문 내역에 머물렀다. 국내에서 실제로 그랬다(`7d79a135a`) —
        #   ★그 쪽 루프를 그대로 베꼈다★ (`MAX_PAGES=10` · ⟪찾으면 즉시 멈춘다⟫).
        #   응답 헤더(`tr_cont`)를 봐야 다음 쪽 유무를 알므로 json 만 주는
        #   `_get_inquiry` 가 아니라 `_get_inquiry_res` 를 쓴다 — 판정·간격·횟수는
        #   한 글자도 다르지 않은 ★같은 한 벌★ 이다.
        #   ※ ★해외 TR 의 연속조회를 실응답으로는 못 봤다(§178)★ 이 PC 에 한투
        #     해외계좌가 없다. 그래서 ⟪헤더가 없으면 커서 비공백을 '계속'으로★
        #     보는 국내와 같은 판정을 쓴다 — 커서가 비어 오는(=쪽이 하나인) 계좌는
        #     ★호출 1회★ 로 고침 전과 한 글자도 같다.
        params = {"CANO": self.account_no[:8], "ACNT_PRDT_CD": self.account_no[8:],
                  "PDNO": "", "ORD_STRT_DT": d, "ORD_END_DT": d,
                  "SLL_BUY_DVSN": "00",        # 전체(매도+매수)
                  "CCLD_NCCS_DVSN": "00",      # 전체(체결+미체결)
                  "OVRS_EXCG_CD": "%",         # 전체 거래소
                  "SORT_SQN": "DS", "ORD_DT": "", "ORD_GNO_BRNO": "", "ODNO": "",
                  "CTX_AREA_FK200": "", "CTX_AREA_NK200": ""}
        tr_cont_req = ""      # 첫 요청은 공백, 연속조회는 "N"
        data: dict = {}
        want = str(order_no).lstrip("0")
        MAX_PAGES = 10        # 국내(`get_order_fills`·`list_day_orders`)와 같은 수
        try:
            for _page in range(MAX_PAGES):
                res = await self._get_inquiry_res(
                    "/uapi/overseas-stock/v1/trading/inquire-ccnl", tr_id, params,
                    extra_headers={"tr_cont": tr_cont_req} if tr_cont_req else None,
                )
                data = res.json()
                for row in data.get("output", []) or []:
                    if str(row.get("odno", "")).lstrip("0") != want:
                        continue

                    # 응답 필드가 실전/모의에 따라 달라 후보 키를 순차 시도
                    # (get_balance 와 동일 방식)
                    def f(*keys) -> float:
                        for k in keys:
                            v = row.get(k)
                            if v not in (None, ""):
                                try:
                                    return float(v)
                                except (TypeError, ValueError):
                                    pass
                        return 0.0

                    return {
                        "found": True,
                        "filled_qty": int(f("ft_ccld_qty", "ccld_qty", "tot_ccld_qty")),
                        "filled_price": f("ft_ccld_unpr3", "ccld_unpr", "avg_prvs",
                                          "ft_ord_unpr3"),
                        "order_qty": int(f("ft_ord_qty", "ord_qty")),
                        "status_name": (row.get("prcs_stat_name", "")
                                        or row.get("rvse_cncl_dvsn_name", "")),
                    }
                # 연속조회 판정 — 국내와 ★같은 판정★(tr_cont 응답 헤더가 정본:
                # F/M=계속, D/E=마지막 · 헤더가 없으면 NK200 비공백을 '계속'으로).
                # 거절 본문(rt_cd != '0')에는 커서가 없어 여기서 자연히 멈춘다 →
                # 종전과 똑같이 `found: False` + `msg1` 이다.
                try:
                    tr_cont_resp = str(res.headers.get("tr_cont", "") or "").strip()
                except Exception:  # noqa: BLE001 — 헤더를 못 읽으면 커서만 본다
                    tr_cont_resp = ""
                nk = str(data.get("ctx_area_nk200", "") or "").strip()
                if not (tr_cont_resp in ("F", "M") or (tr_cont_resp == "" and bool(nk))):
                    break
                params = dict(params)
                params["CTX_AREA_FK200"] = str(data.get("ctx_area_fk200", "") or "").strip()
                params["CTX_AREA_NK200"] = nk
                tr_cont_req = "N"
        except Exception as exc:  # noqa: BLE001 — 조회 실패는 '모름'
            logger.warning("[KisOverseas] 체결조회 실패(%s): %s", order_no, exc)
            return {"found": False, "filled_qty": 0, "filled_price": 0.0,
                    "order_qty": 0, "status_name": "조회 실패"}

        # 전 쪽을 다 훑었는데(또는 쪽 상한에 걸렸는데) 그 주문번호가 없었다 —
        # ★체결을 위조하지 않는다★ 종전과 같은 모양으로 `found: False` + 사유다.
        return {"found": False, "filled_qty": 0, "filled_price": 0.0,
                "order_qty": 0, "status_name": data.get("msg1", "")}

    # ── 미체결 조회 ───────────────────────────────────────────────────────
    async def get_open_orders(self) -> list:
        """해외주식 «걸려 있는» 주문 목록 (TTTS3035R/VTTS3035R · READ-ONLY).

        ★왜 냈나(조각 ᵒᵐᶜ-b¹ᵇ²ᵇ, 2026-09-17)★ `/api/instances/{id}/open-orders`
        는 코인 세 자산군만 답하고 해외주식은 「여기서는 확인할 수 없다」였다 —
        막고 있던 것은 이 어댑터에 미체결 조회가 **0개**였던 것 하나다.
        라우트·정규화·화면은 이미 있었다(`futures` 가 같은 길을 먼저 갔다).

        ★새 TR 을 뚫지 않았다★ `get_order_fills` 가 이미 부르는 `inquire-ccnl` 에
        `CCLD_NCCS_DVSN` 만 `02`(미체결)로 준다. 그쪽은 `00`(전체)으로 부르며
        주문번호 하나를 찾는 용도라 목록을 돌려주지 않는다.

        ★실패를 `[]` 로 삼키지 않는다(§178)★ 빈 목록은 화면에 「걸린 주문이
        없습니다」로 나가고, 그것을 보고 한 번 더 내면 **실자금 이중주문**이다.
        토큰·통신·응답코드 어느 쪽이 막혀도 **올려 보낸다** — 라우트가
        `items: null` + 사유로 적는다.

        ★페이지를 다 못 읽으면 «없다»고 하지 않는다(2026-10-04)★ 이 TR 은 쪽으로
        나뉘어 오고, 종전에는 커서를 `""` 로만 보내 **첫 쪽만** 읽었다. 상한
        (`MAX_PAGES`)에 걸리면 모아 둔 것을 버리고 올려 보낸다 — 국내
        (`HantuBroker.get_open_orders`)와 같은 규칙이다.
        """
        import time as _time

        if not await self._ensure():
            raise RuntimeError("해외주식 토큰 발급 실패 — 미체결을 확인하지 못했습니다")

        tr_id = "VTTS3035R" if self.is_mock else "TTTS3035R"
        d = _time.strftime("%Y%m%d")
        out: list = []
        fk, nk = "", ""
        tr_cont_req = ""
        MAX_PAGES = 10        # 국내(`get_open_orders`)·해외(`get_order_fills`)와 같은 수
        for _page in range(MAX_PAGES):
            # ★이 조회는 「초당 거래건수」 한 번에 통째로 넘어졌다★ 같은 파일의
            #   `get_balance`·`get_holdings`(`fa0028588`)·`get_order_fills`
            #   (`2ffc23ae8`)는 재시도를 얻었는데 ★미체결만 GET 한 번★ 으로 남아
            #   있었다. 그 거절도 200 + `rt_cd=1` 이라 바로 아래 검사가 잡아
            #   RuntimeError 로 올라가고, 라우트(`instances.py:1783`)가
            #   `items: null` + 사유로 적어 보내 고객은 「정정/취소」 화면에서
            #   ★자기가 걸어 둔 주문을 한 줄도 못 봤다★ — 기다렸다 다시 물으면
            #   그대로 성공하는 거절인데 말이다(국내는 `052bf6b0b` 에서 닫았다).
            #   판정·간격·횟수는 주문·조회 경로와 ★같은 한 벌★ 이다
            #   (`_get_inquiry_res` → `_is_rate_limited`·`_retry_backoff`) —
            #   새 규칙 0개. rate-limit 이 아닌 거절(계좌번호 오류·권한 없음)은
            #   ★다시 묻지 않는다★ — 답이 같고 한도만 더 먹는다.
            #
            # ★이 조회도 당일 미체결 «첫 쪽» 만 봤다★ 커서(`CTX_AREA_FK200`/
            #   `NK200`)를 `""` 로만 보내고 `output` 한 쪽만 읽었다. 이 TR 은
            #   `get_order_fills` 와 ★같은 TR(TTTS3035R)★ 이라 같은 쪽나눔을
            #   받는다 — 걸어 둔 주문이 많은 계좌에서 ★2쪽이 조용히 빠져★ 고객
            #   「정정/취소」 화면의 줄 수가 줄었다. 없다고 읽은 고객이 한 번 더
            #   내면 ★실자금 이중주문★ 이다. 국내의 쪽 루프를 ★그대로 베꼈다★.
            #   연속조회라 응답 헤더(`tr_cont`)를 함께 봐야 해서 json 만 주는
            #   `_get_inquiry` 가 아니라 `_get_inquiry_res` 를 쓴다.
            #   ※ ★해외 TR 의 연속조회를 실응답으로는 못 봤다(§178)★ 이 PC 에
            #     한투 해외계좌가 없다. `821460548`(해외 체결조회)이 쓴 판정을
            #     그대로 쓴다 — 헤더 우선(F/M=계속·D/E=마지막), 헤더가 없으면
            #     커서 비공백을 '계속'. 커서가 비어 오는(=쪽이 하나인) 계좌는
            #     ★호출 1회★ 로 고침 전과 한 글자도 같다.
            res = await self._get_inquiry_res(
                "/uapi/overseas-stock/v1/trading/inquire-ccnl", tr_id,
                {"CANO": self.account_no[:8], "ACNT_PRDT_CD": self.account_no[8:],
                 "PDNO": "", "ORD_STRT_DT": d, "ORD_END_DT": d,
                 "SLL_BUY_DVSN": "00",        # 전체(매도+매수)
                 "CCLD_NCCS_DVSN": "02",      # ★미체결만★
                 "OVRS_EXCG_CD": "%",         # 전체 거래소
                 "SORT_SQN": "DS", "ORD_DT": "", "ORD_GNO_BRNO": "", "ODNO": "",
                 "CTX_AREA_FK200": fk, "CTX_AREA_NK200": nk},
                extra_headers={"tr_cont": tr_cont_req} if tr_cont_req else None,
            )
            data = res.json()
            # ★rt_cd 를 보고 «빈 목록»과 «실패»를 가른다★ KIS 는 실패도 200 으로 준다.
            if str(data.get("rt_cd", "")) != "0":
                raise RuntimeError(data.get("msg1") or "해외주식 미체결 조회 실패")
            rows = data.get("output", []) or []
            if isinstance(rows, list):
                out.extend(rows)
            try:
                tr_cont_resp = str(res.headers.get("tr_cont", "") or "").strip()
            except Exception:  # noqa: BLE001 — 헤더를 못 읽으면 커서만 본다
                tr_cont_resp = ""
            fk = str(data.get("ctx_area_fk200", "") or "").strip()
            nk = str(data.get("ctx_area_nk200", "") or "").strip()
            has_more = tr_cont_resp in ("F", "M") or (tr_cont_resp == "" and bool(nk))
            if not has_more:
                return out
            tr_cont_req = "N"
        # ★다 못 읽었으면 «없다»고 하지 않는다★ 모아 둔 것을 버리고 올려 보낸다 —
        #   국내(`get_open_orders`)와 같은 판단이다. 여기서 `out` 을 돌려주면
        #   고객이 ⟪이게 전부⟫ 로 읽고 한 번 더 낸다(실자금 이중주문).
        raise RuntimeError("해외주식 미체결이 너무 많아 다 읽지 못했습니다 — 증권사 앱에서 확인해 주세요")
