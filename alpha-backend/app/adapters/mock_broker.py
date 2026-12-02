"""프로그램 내장 모의투자 어댑터 — 실시세 기반 가상 체결.

★무엇이 달라졌나 (구 구현의 문제)★
    예전 `MockBroker` 는 증권사 없이 도는 대신 **시장을 통째로 지어냈다.**

        MOCK_STOCKS = {"005930": {"base": 74800}, ...}   # 하드코딩 기준가
        cur_price = base * (1 + random.uniform(-0.03, 0.03))
        total_pnl = stock_value * 0.02;  pnl_rate = 2.0   # 언제나 +2% 수익
        asks = [{"price": base + i*100, "qty": random.randint(1000, 30000)}]

    고객 화면에는 이것이 삼성전자의 진짜 시세·호가·수익률로 보였다. 기준가는
    갱신되지 않아 시간이 갈수록 실제와 벌어졌고, 수익률은 무엇을 사든 +2% 였다.

★지금 구조★
    · 시세·호가: `app/services/paper_market.py` 가 **실데이터**만 조달한다
      (KIS 실시간 → FDR 일봉 순, 없으면 ``None``).
    · 체결: `app/engine/paper_fill.py` 가 실제 호가를 소진하며 계산한다.
      호가가 없으면 현재가 단일가로 체결하고 **그 사실을 결과에 남긴다.**
    · 계좌: `app/engine/paper_account.py` 가 현금·평균단가·실현손익을 관리하고,
      **실시세로만** 평가한다. 현재가가 없는 종목은 평가를 비우고 사유를 붙인다.
    · 증권사 계정·API 키·모의투자 신청이 필요 없다. 주문만 밖으로 안 나갈 뿐,
      나머지는 실제 시장 데이터다.

`MockBroker` 라는 이름은 호출부가 많아 유지하되, 의미가 분명한 `PaperBroker`
별칭을 함께 제공한다.
"""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timezone
from typing import Optional

from .broker_base import AccountBalance, BrokerAdapter, OrderResult, StockQuote

logger = logging.getLogger(__name__)

#: 모의투자 기본 예수금. `app.engine.paper_account` 를 모듈 최상단에서 import 하면
#: `app.engine.__init__` → strategy_engine → adapters → 여기로 되돌아오는 순환이
#: 생긴다(어댑터는 엔진의 잎이다). 그래서 값만 복제하고 클래스는 지연 import 한다.
DEFAULT_SEED_CASH = 10_000_000.0

#: 잔고 시계열 보존 상한
MAX_SNAPSHOTS = 500


def stock_name(code: str) -> str:
    """종목코드 → 종목명. 모르면 코드를 그대로 돌려준다(지어내지 않는다)."""
    try:
        from app.ai.signal_scanner import STOCK_UNIVERSE

        for c, n in STOCK_UNIVERSE:
            if c == code:
                return n
    except Exception:  # pragma: no cover - import 경로 문제만 해당
        pass
    return code


class MockBroker(BrokerAdapter):
    """모의투자 어댑터 — 실시세로 가상 체결. 증권사 계정 불필요."""

    #: 거래시간 판정에 쓸 자산군. 하위 클래스가 바꾼다(코인은 24시간).
    paper_market: str = "kr_stock"

    def __init__(self, is_mock: bool = True, seed_cash: float = DEFAULT_SEED_CASH):
        from app.engine.paper_account import PaperAccount

        self.is_mock = is_mock
        self.connected = False
        self.account = PaperAccount(cash=seed_cash, seed_cash=seed_cash)
        self.orders: list = []
        self.snapshots: list = []  # 잔고 시계열 [{ts, total_asset, ...}]

    # ── 시세 조달 ────────────────────────────────────────────────────────
    async def _snapshot_for(self, code: str):
        """실시장 스냅샷. FDR 조회가 블로킹이므로 스레드로 뺀다."""
        from app.services.paper_market import get_snapshot

        return await asyncio.to_thread(get_snapshot, code)

    async def _price_map(self, codes) -> dict:
        """보유 종목 현재가. **조회된 것만** 담는다 — 없는 건 빼서 평가에서 제외."""
        codes = list(codes)
        if not codes:
            return {}
        snaps = await asyncio.gather(*[self._snapshot_for(c) for c in codes])
        return {c: s.last_price for c, s in zip(codes, snaps) if s and s.last_price > 0}

    # ── 연결 ────────────────────────────────────────────────────────────
    async def connect(self, app_key: str = "", app_secret: str = "", account_no: str = "") -> bool:
        """모의투자는 인증이 필요 없다 — 항상 연결된다."""
        self.connected = True
        return True

    async def disconnect(self) -> None:
        self.connected = False

    def is_connected(self) -> bool:
        return self.connected

    # ── 조회 ────────────────────────────────────────────────────────────
    async def get_balance(self) -> AccountBalance:
        v = await self.get_account_summary()
        return AccountBalance(
            total_asset=v["total_asset"],
            available_cash=v["cash"],
            stock_value=v["stock_value"],
            total_pnl=v["unrealized_pnl"],
            pnl_rate=v["unrealized_pnl_rate"],
        )

    async def get_account_summary(self) -> dict:
        """평가 상세 — `partial`/`notice` 로 평가 못 한 종목을 알린다."""
        prices = await self._price_map(self.account.holdings.keys())
        return self.account.valuation(prices)

    async def get_holdings(self) -> list:
        v = await self.get_account_summary()
        rows = []
        for h in v["holdings"]:
            rows.append({**h, "name": stock_name(h["code"])})
        return rows

    async def get_quote(self, code: str) -> StockQuote:
        """현재가·등락률·거래량·시고저.

        ★필드는 구 구현과 동일하게 전부 유지한다.★ 다만 값의 출처가 바뀌었다 —
        예전에는 하드코딩 기준가에 `random.uniform(-3, 3)` 을 곱해 등락률을,
        `random.randint(100000, 20000000)` 으로 거래량을 지어냈다. 지금은 실데이터
        에서 온 값만 채우고, **조회되지 않은 항목은 0 으로 남긴다**(추정 금지).
        실시간 체결가만 있고 시고저가 없는 경우가 정상적으로 존재한다.
        """
        snap = await self._snapshot_for(code)
        if snap is None:
            return StockQuote(code=code, name=stock_name(code))
        change = 0.0
        if snap.prev_close and snap.last_price:
            change = snap.last_price - snap.prev_close
        return StockQuote(
            code=code,
            name=stock_name(code),
            price=snap.last_price,
            change=change,
            change_rate=snap.change_pct or 0.0,
            volume=int(snap.volume or 0),
            open_price=snap.open_price or 0.0,
            high=snap.high or 0.0,
            low=snap.low or 0.0,
        )

    async def get_quote_detail(self, code: str) -> dict:
        """`get_quote` 의 정직판 — 조회되지 않은 항목을 ``None`` 으로 구분해서 준다.

        `StockQuote` 는 dataclass 기본값이 0.0 이라 "거래량 0" 과 "거래량 모름" 을
        구분할 수 없다. 화면이 그 둘을 다르게 보여줘야 할 때 이 메서드를 쓴다.
        """
        snap = await self._snapshot_for(code)
        if snap is None:
            return {
                "code": code, "name": stock_name(code), "available": False,
                "reason": "실시간 시세를 가져오지 못했습니다.",
            }
        return {
            "code": code,
            "name": stock_name(code),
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
        }

    async def get_orderbook(self, code: str) -> dict:
        """호가창. 실호가가 없으면 **빈 호가 + 사유**를 돌려준다.

        구 구현은 기준가 ± 100원 간격에 `random.randint` 잔량을 채워 넣어
        가짜 호가창을 그렸다.
        """
        snap = await self._snapshot_for(code)
        if snap is None:
            return {
                "code": code, "asks": [], "bids": [],
                "available": False, "reason": "실시간 시세를 가져오지 못했습니다.",
            }
        return {
            "code": code,
            "asks": [{"price": lv.price, "qty": lv.qty} for lv in snap.asks],
            "bids": [{"price": lv.price, "qty": lv.qty} for lv in snap.bids],
            "available": snap.has_depth,
            "last_price": snap.last_price,
            "source": snap.source,
            "delayed": snap.delayed,
            "reason": "" if snap.has_depth else "실시간 호가가 연동되지 않아 현재가만 제공합니다.",
        }

    # ── 주문 ────────────────────────────────────────────────────────────
    async def _order(self, side: str, code: str, qty: int, price: float, order_type: str) -> OrderResult:
        # ★거래시간을 지킨다★ 이 게이트가 없을 때는 새벽에도 전일 종가로 체결되고
        #   성공으로 보고됐다. 실전 증권사는 "장 시간이 아닙니다"로 거부한다 —
        #   전략이 모의에서 벌던 수익이 실전에서는 애초에 주문조차 안 나간다.
        #   회원 주문 경로(`paper_trading_service`)는 지정가를 예약주문으로 받지만,
        #   어댑터 경로는 **즉시 체결/미체결이 확정되는 계약**이라 대기를 만들 수
        #   없다(호출부가 ok=True·filled=0 을 체결로 오인한 전례가 있다). 거부한다.
        from app.services import market_hours

        sess = market_hours.session(self.paper_market)
        if not sess.is_open:
            return OrderResult(
                success=False, order_no="", filled_qty=0, filled_price=0.0,
                message=f"{sess.label} — 정규장({sess.schedule})에만 주문할 수 있습니다.",
            )

        snap = await self._snapshot_for(code)
        r = self.account.place_order(
            code=code, side=side, qty=qty, snapshot=snap,
            order_type=order_type, limit_price=price if price else None,
        )
        if r["ok"]:
            self.orders.append({
                "order_no": r["order_no"],
                "type": "매수" if side == "buy" else "매도",
                "code": code, "qty": r["filled_qty"], "price": r["avg_price"],
                # ★고객이 넣은 수량을 버리지 않는다(조각 ㋿¹⁹⁵ᵈ¹ᵃ²′³)★ `qty` 는 **체결된**
                #   수량이라, 부분체결 줄만 놓고 보면 3주 주문이 3주 체결된 것과
                #   10주 주문이 3주만 체결된 것이 **똑같아 보인다.** 그 차이는
                #   `place_order` 가 이미 돌려주는 값에 있는데(`paper_account._as_dict`
                #   `requested_qty`) 여기서 버려지고 있었다. 적어 두기만 하면 된다.
                #   ★대기 주문을 만드는 것이 아니다★ 이 어댑터는 즉시 체결/미체결이
                #   확정되는 계약 그대로다(위 `_order` 주석) — 남은 수량은 주문이 아니라
                #   **안 나간 사실**로만 말한다.
                "order_qty": r.get("requested_qty"),
                "status": "체결" if r["status"] == "filled" else "부분체결",
                "fill_model": r["fill_model"], "delayed": r["delayed"],
                "ts": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            })
            await self._record_snapshot()
        return OrderResult(
            success=r["ok"],
            order_no=r.get("order_no", ""),
            message=r.get("reason", ""),
            filled_qty=r["filled_qty"],
            filled_price=r.get("avg_price", 0.0),
        )

    async def buy(self, code: str, qty: int, price: float, order_type: str = "지정가") -> OrderResult:
        return await self._order("buy", code, qty, price, order_type)

    async def sell(self, code: str, qty: int, price: float, order_type: str = "지정가") -> OrderResult:
        return await self._order("sell", code, qty, price, order_type)

    async def modify_order(self, order_no: str, qty: int, price: float) -> OrderResult:
        """즉시 체결 모델이라 정정할 미체결 주문이 없다 — 사실대로 알린다."""
        return OrderResult(
            success=False, order_no=order_no,
            message="모의투자는 접수 즉시 체결/미체결이 확정되어 정정할 주문이 없습니다.",
        )

    async def cancel_order(self, order_no: str) -> OrderResult:
        for o in self.orders:
            if o["order_no"] == order_no:
                return OrderResult(
                    success=False, order_no=order_no,
                    message="이미 체결된 주문은 취소할 수 없습니다.",
                )
        return OrderResult(success=False, order_no=order_no, message="주문을 찾을 수 없습니다.")

    # ── 잔고 시계열 ──────────────────────────────────────────────────────
    async def _record_snapshot(self) -> None:
        v = await self.get_account_summary()
        self.snapshots.append({
            "ts": datetime.now(timezone.utc).isoformat(timespec="seconds"),
            "total_asset": v["total_asset"],
            "balance": v["cash"],
            "stock_value": v["stock_value"],
            "pnl": v["unrealized_pnl"],
            "realized_pnl": v["realized_pnl"],
            # ★평가 못 한 종목이 있었는지 그대로 남긴다 — 나중에 이 점을 그래프에 표기★
            "partial": v["partial"],
        })
        if len(self.snapshots) > MAX_SNAPSHOTS:
            self.snapshots = self.snapshots[-MAX_SNAPSHOTS:]

    # ── 영속화 ──────────────────────────────────────────────────────────
    def dump_state(self) -> dict:
        return {
            "account": self.account.to_dict(),
            "orders": self.orders[-100:],
            "snapshots": self.snapshots[-MAX_SNAPSHOTS:],
        }

    def load_state(self, state: Optional[dict]) -> None:
        from app.engine.paper_account import PaperAccount

        if not state or not isinstance(state, dict):
            return
        if isinstance(state.get("account"), dict):
            self.account = PaperAccount.from_dict(state["account"])
        if isinstance(state.get("orders"), list):
            self.orders = state["orders"]
        if isinstance(state.get("snapshots"), list):
            self.snapshots = state["snapshots"]

    # ── 되돌리기 ────────────────────────────────────────────────────────
    def _apply_market_rules(self) -> None:
        """새 계좌에 자산군 규칙(수수료·호가·수량 단위)을 입힌다.

        주식은 `PaperAccount` 기본값이 곧 국내주식 규칙이라 할 일이 없다.
        코인은 하위 클래스가 덮어쓴다 — 안 입히면 되돌린 코인 계좌가
        **주식 수수료·정수 수량**으로 돌아간다(`load_state` 와 같은 이유).
        """
        return

    def reset(self) -> float:
        """계좌를 처음 상태로 되돌리고 **되돌린 예수금**을 돌려준다.

        ★왜 메서드인가 (2026-09-18)★ `balance`·`holdings` 는 읽기전용 property 라
        밖에서 `mock.balance = 10_000_000` 을 하면 `AttributeError` 가 난다.
        `reset-mock` 라우트가 정확히 그렇게 하고 있어서, **가동 중인 모의 계좌의
        [초기화] 는 늘 500 으로 끝났다** — DB 의 `mock_state` 만 지워진 채 런타임은
        옛 잔고를 그대로 들고 있었고, 다음 저장에서 그 잔고가 되살아났다.

        비우는 것은 `paper_trading_service.reset_account` 와 같다(예수금만 남긴
        새 계좌). 여기에 어댑터가 들고 있는 주문·잔고 시계열을 더 비운다.
        """
        from app.engine.paper_account import PaperAccount

        seed = getattr(self.account, "seed_cash", None) or DEFAULT_SEED_CASH
        self.account = PaperAccount(cash=seed, seed_cash=seed)
        self._apply_market_rules()
        self.orders = []
        self.snapshots = []
        return self.account.cash

    # ── 편의 ────────────────────────────────────────────────────────────
    @property
    def balance(self) -> float:
        """예수금(현금). 기존 호출부 호환."""
        return self.account.cash

    @property
    def holdings(self) -> dict:
        """{코드: {code, qty, avg_price}} — 기존 호출부 호환."""
        return {
            c: {"code": h.code, "qty": h.qty, "avg_price": h.avg_price}
            for c, h in self.account.holdings.items()
        }


#: 의미가 분명한 별칭 — 신규 코드는 이 이름을 쓴다.
PaperBroker = MockBroker


#: 코인 모의투자 기본 예수금(원). 주식과 달리 최소 주문금액(5,000원)이 있어
#: 너무 작으면 연습 자체가 안 된다.
DEFAULT_CRYPTO_SEED_CASH = 10_000_000.0


class PaperCryptoBroker(MockBroker):
    """코인 모의투자 어댑터 — 업비트 **실시세·실호가**로 가상 체결. 거래소 키 불필요.

    ★왜 만들었나 (2026-08-17)★
        `UnifiedRegistry` 는 `asset_class='crypto'` 면 **is_mock 여부와 상관없이**
        실거래소 어댑터(UpbitAdapter 등)를 돌려주고 API 키를 주입했다. 그래서

          1) **모의투자 인스턴스에서 실주문이 나갈 수 있었다.** 키만 있으면
             `buy_limit` 가 업비트 private API 를 그대로 호출했다.
          2) 코인 어댑터에는 `is_mock` 속성이 아예 없어서, 엔진의
             `getattr(broker, "is_mock", True)` 가 **항상 True** 로 읽혔다.
             그 결과 ★실자금 코인 전략매매가 라이센스 게이트를 통째로 건너뛰었다.★

        주식은 이미 `MockBroker` 로 프로그램 내장 모의투자를 했는데 코인만 없었다.
        이 클래스가 그 빈자리다 — 거래소 계정 없이도 코인 전략매매를 연습할 수 있고,
        모의 인스턴스의 주문이 밖으로 나가지 않는다.

    시세는 지어내지 않는다: `paper_market_crypto` 가 업비트 공개 REST 로
    현재가와 30호가를 실제로 가져오고, 못 가져오면 ``None`` 이라 주문이 거부된다.
    """

    #: 코인은 주말·새벽에도 쉬지 않는다 — 국내장 시간표에 휩쓸리면 안 된다.
    paper_market: str = "crypto"

    def __init__(self, is_mock: bool = True, seed_cash: float = DEFAULT_CRYPTO_SEED_CASH,
                 user_id: Optional[int] = None):
        super().__init__(is_mock=is_mock, seed_cash=seed_cash)
        #: 지정되면 **DB 에 저장된 코인 모의투자 계좌**를 쓴다(사용자당 1개).
        #  ★왜 필요한가★ 예약매매 엔진은 평가할 때마다(30초) 레지스트리에서 어댑터를
        #  새로 받는다. 계좌가 객체에만 있으면 **매 평가마다 예수금이 초기화**된다:
        #    · 매수는 매번 새 1천만원으로 성공하고
        #    · 보유는 절대 쌓이지 않으며
        #    · 청산은 "보유 수량이 부족합니다" 로 영원히 실패한다
        #  → 전략이 진입만 반복하고 빠져나오지 못한다. 실측으로 확인했다.
        #
        #  DB 계좌를 쓰면 재기동 후에도 유지되고, **회원이 직접 쓰는 모의투자
        #  화면(/api/paper-trading)과 같은 계좌**가 된다 — 전략이 산 코인이
        #  모의투자 잔고에 그대로 보인다(계좌가 둘로 갈라지지 않는다).
        self.user_id = user_id
        self._apply_crypto_rules()
        if user_id is not None:
            self._load_from_db()

    # ── DB 영속 (사용자당 1계좌) ──────────────────────────────────────────
    def _load_from_db(self) -> None:
        """저장된 계좌를 불러온다. 실패하면 기본 계좌로 계속한다(매매를 막지 않는다)."""
        try:
            from app.db.database import SessionLocal
            from app.services.paper_trading_service import load_account

            db = SessionLocal()
            try:
                self.account = load_account(db, self.user_id, "crypto")
            finally:
                db.close()
        except Exception as exc:  # noqa: BLE001
            logger.warning(
                "[PaperCrypto] 계좌 복원 실패(기본 계좌로 진행) user=%s: %s",
                self.user_id, exc,
            )
            self._apply_crypto_rules()

    def _save_to_db(self) -> None:
        """주문 뒤 계좌를 저장한다. 실패를 조용히 넘기지 않는다 — 저장이 안 되면
        다음 평가에서 **매수가 없던 일이 된다**(§178)."""
        if self.user_id is None:
            return
        try:
            from app.db.database import SessionLocal
            from app.services.paper_trading_service import save_account

            db = SessionLocal()
            try:
                save_account(db, self.user_id, self.account, "crypto")
            finally:
                db.close()
        except Exception as exc:  # noqa: BLE001
            logger.error(
                "[PaperCrypto] 계좌 저장 실패 — 이번 체결이 다음 평가에서 사라진다 "
                "user=%s: %s", self.user_id, exc,
            )

    async def _order(self, side: str, code: str, qty, price: float, order_type: str):
        res = await super()._order(side, code, qty, price, order_type)
        if getattr(res, "success", False):
            self._save_to_db()
        return res

    def _apply_crypto_rules(self) -> None:
        """수수료·세금·호가·수량 단위를 코인 규칙으로. 계좌 데이터가 아니라 설정에서 온다."""
        from app.services.paper_trading_service import market_config

        cfg = market_config("crypto")
        acc = self.account
        acc.commission_rate = cfg["commission_rate"]
        acc.sell_tax_rate = cfg["sell_tax_rate"]
        acc.tick_rule = cfg["tick_rule"]
        acc.integer_qty = cfg["integer_qty"]
        acc.min_order_amount = cfg["min_order_amount"]

    def load_state(self, state: Optional[dict]) -> None:
        """복원 후 **반드시** 코인 규칙을 다시 입힌다.

        `PaperAccount.from_dict` 는 요율·호가규칙을 복원하지 않는다(일부러 —
        DB 에 굳혀두면 요율을 고쳐도 기존 계좌만 옛 값을 쓴다). 여기서 다시
        입히지 않으면 복원된 코인 계좌가 **주식 수수료·정수 수량**으로 돌아간다.
        """
        super().load_state(state)
        self._apply_crypto_rules()

    def _apply_market_rules(self) -> None:
        self._apply_crypto_rules()

    def reset(self) -> float:
        """되돌린 계좌를 **DB 에도 적는다.**

        코인 모의 계좌는 객체가 아니라 DB(`paper_trading_service`)에 산다 — 저장하지
        않으면 다음 평가에서 어댑터를 새로 받을 때 **되돌리기 전 계좌가 다시 올라온다**
        (`_load_from_db`). 고객 눈에는 「초기화했는데 잠시 뒤 원래대로」로 보인다.
        """
        cash = super().reset()
        self._save_to_db()
        return cash

    # ── 시세 조달 (업비트 실데이터) ───────────────────────────────────────
    async def _snapshot_for(self, code: str):
        from app.services.paper_market_crypto import get_crypto_snapshot

        return await asyncio.to_thread(get_crypto_snapshot, code)

    async def get_ticker(self, symbol: str) -> dict:
        """예약매매 엔진의 코인 시세 조회 이름(`_get_current_price` → `get_ticker`).

        ★2026-11-14 — 이것이 없어서 모의 코인 전략이 한 건도 진입하지 못했다★
        엔진은 코인 자산군이면 `fetch_ticker`/`get_ticker` 만 찾는데, 이 어댑터에는
        주식용 `get_quote` 만 있었다. 그래서 가격이 늘 None 이었고 전략은 영원히
        「시세를 가져오지 못해 이번 점검을 건너뛰었습니다」에 머물렀다(로컬 재현).
        체결에 쓰는 것과 **같은 스냅샷**(`_snapshot_for`)을 읽는다 — 판단 가격과
        체결 가격이 다른 출처가 되지 않게. 못 받으면 예외로 사유를 올린다(가짜 가격 금지).
        """
        snap = await self._snapshot_for(symbol)
        if snap is None or not getattr(snap, "last_price", 0):
            raise RuntimeError(f"{symbol} 실시세를 받지 못했습니다(업비트 공개 시세).")
        return {"market": symbol, "trade_price": float(snap.last_price),
                "last": float(snap.last_price)}

    # ── 코인 주문 인터페이스 ─────────────────────────────────────────────
    # 예약매매 엔진(`_place_buy`/`_execute_exit`)이 코인에 대해 호출하는 이름들.
    # 인자 순서가 주식과 다르다(가격이 수량보다 앞) — 엔진 호출부에 맞춘다.
    async def buy_market(self, symbol: str, qty: float) -> OrderResult:
        return await self._order("buy", symbol, qty, 0.0, "시장가")

    async def buy_limit(self, symbol: str, price: float, qty: float) -> OrderResult:
        return await self._order("buy", symbol, qty, price, "지정가")

    async def sell_market(self, symbol: str, qty: float) -> OrderResult:
        return await self._order("sell", symbol, qty, 0.0, "시장가")

    async def sell_limit(self, symbol: str, price: float, qty: float) -> OrderResult:
        return await self._order("sell", symbol, qty, price, "지정가")


class PaperInstanceBroker(MockBroker):
    """해외주식·글로벌 현물·글로벌 선물 **모의투자 인스턴스** 어댑터 — 키 불필요, 계좌는 인스턴스마다 따로.

    ★왜 만들었나 (2026-10-28 · 토니: "모의투자인데 왜 증권사 계좌가 필요한가")★
        `broker_type="mock"` 로 만든 해외주식 인스턴스는 레지스트리가 어댑터를 못 만들어
        「mock 해외주식 계좌로는 주문이 한 건도 나가지 않습니다」(500)로 끝났다 — 무료체험이
        약속한 «키 없이 5개 자산군 모의투자» 가 해외주식에서 깨져 있었다. 글로벌 선물은
        반대로 어댑터는 만들어졌지만 **키 없는 CCXT 흉내**(`mock-order-001`·체결 없음)라
        «성공» 이 가짜였다(§178). 둘 다 이 어댑터로 대체한다 — 시세는 실시세(`paper_market_global`),
        체결·수수료·레버리지·숏은 회원 모의투자 화면과 같은 `PaperAccount` 엔진이다.

    ★계좌는 인스턴스마다 1천만원★ 코인(`PaperCryptoBroker`)은 사용자당 1계좌를 DB 행으로
        쓰지만, 이 어댑터는 인스턴스 `config["mock_state"]` 에 저장한다(국내주식 `MockBroker` 와
        같은 자리) — 인스턴스 둘이 잔고를 나눠 쓰지 않고, 서버가 재시작돼도 보유·예수금이 남는다.
        달러 계좌의 시드는 «원화 1천만원» 을 그 시점 환율로 환산한다.

    주문 인터페이스: us_stock 은 주식(`buy`/`sell`), spot·futures 는 CCXT 규약(`create_order`).
    """

    SEED_KRW = 10_000_000.0

    def __init__(self, market: str, instance_id: Optional[int] = None, is_mock: bool = True):
        from app.services.paper_trading_service import market_config

        cfg = market_config(market)           # 모르는 자산군이면 여기서 예외 — 조용히 다른 규칙으로 가지 않는다
        super().__init__(is_mock=is_mock, seed_cash=self._seed_for(cfg))
        self.paper_market = market
        self.instance_id = instance_id
        self.connected = True
        self._apply_market_rules()
        self._load_from_db()

    @classmethod
    def _seed_for(cls, cfg: dict) -> float:
        if cfg.get("currency", "KRW") == "USD":
            from app.services.fx_rate import get_usd_krw

            return round(cls.SEED_KRW / max(float(get_usd_krw()), 1.0), 2)
        return float(cfg.get("seed_cash", cls.SEED_KRW))

    # ── 자산군 규칙 ─────────────────────────────────────────
    def _apply_market_rules(self) -> None:
        """`paper_trading_service.load_account` 가 입히는 것과 같은 규칙 — 요율은 계좌 데이터가 아니라 설정에서 온다."""
        from app.services.paper_trading_service import market_config

        cfg = market_config(self.paper_market)
        acc = self.account
        acc.currency = cfg.get("currency", "KRW")
        acc.commission_rate = cfg["commission_rate"]
        acc.sell_tax_rate = cfg["sell_tax_rate"]
        acc.tick_rule = cfg["tick_rule"]
        acc.integer_qty = cfg["integer_qty"]
        acc.min_order_amount = cfg["min_order_amount"]
        acc.amount_decimals = int(cfg.get("amount_decimals", 0))
        acc.leverage = float(cfg.get("leverage", 1.0))
        acc.maintenance_margin_rate = float(cfg.get("maintenance_margin_rate", 0.0))
        acc.short_supported = bool(cfg.get("short_supported", False))

    def load_state(self, state: Optional[dict]) -> None:
        super().load_state(state)
        self._apply_market_rules()

    # ── 영속 (인스턴스 config.mock_state) ───────────────────────
    def _load_from_db(self) -> None:
        if self.instance_id is None:
            return
        try:
            from app.db.database import SessionLocal
            from app.models.models import TradingInstance

            db = SessionLocal()
            try:
                inst = db.query(TradingInstance).filter(TradingInstance.id == self.instance_id).first()
                state = (inst.config or {}).get("mock_state") if inst else None
            finally:
                db.close()
            if state:
                self.load_state(state)
        except Exception as exc:  # noqa: BLE001
            logger.warning("[PaperInstance] 계좌 복원 실패(새 계좌로 진행) inst=%s: %s", self.instance_id, exc)

    def _save_to_db(self) -> None:
        """체결 뒤 저장. 저장이 안 되면 다음 평가에서 **체결이 없던 일이 된다** — 조용히 넘기지 않는다(§178)."""
        if self.instance_id is None:
            return
        try:
            from sqlalchemy.orm.attributes import flag_modified
            from app.db.database import SessionLocal
            from app.models.models import TradingInstance

            db = SessionLocal()
            try:
                inst = db.query(TradingInstance).filter(TradingInstance.id == self.instance_id).first()
                if inst is None:
                    return
                cfg = dict(inst.config or {})
                cfg["mock_state"] = self.dump_state()
                inst.config = cfg
                flag_modified(inst, "config")
                db.commit()
            finally:
                db.close()
        except Exception as exc:  # noqa: BLE001
            logger.error("[PaperInstance] 계좌 저장 실패 — 이번 체결이 다음 평가에서 사라진다 inst=%s: %s",
                         self.instance_id, exc)

    async def _order(self, side: str, code: str, qty, price: float, order_type: str):
        res = await super()._order(side, code, qty, price, order_type)
        if getattr(res, "success", False):
            self._save_to_db()
        return res

    def reset(self) -> float:
        cash = super().reset()
        self._save_to_db()
        return cash

    # ── 시세 (실시세) ──────────────────────────────────────────
    async def _snapshot_for(self, code: str):
        from app.services.paper_market_global import get_global_snapshot

        return await get_global_snapshot(code, self.paper_market)

    # ── CCXT 규약 (spot·futures) ───────────────────────────────
    async def create_order(self, symbol: str, side: str, amount: float,
                           price: Optional[float] = None, order_type: str = "limit",
                           params: Optional[dict] = None) -> dict:
        """엔진·주문 라우트가 현물/선물에 부르는 이름. 결과는 CCXT 모양 dict —
        체결이 있으면 `id`, 거부면 `id` 없이 사유(`message`)만 — 거부를 성공으로 포장하지 않는다."""
        ot = "시장가" if str(order_type).lower() == "market" else "지정가"
        res = await self._order(side, symbol, amount, float(price or 0.0), ot)
        if getattr(res, "success", False):
            return {
                "id": res.order_no, "order_no": res.order_no, "symbol": symbol, "side": side,
                "type": order_type, "amount": amount, "filled": res.filled_qty,
                "average": res.filled_price, "price": res.filled_price,
                "status": "closed", "paper": True,
            }
        return {"symbol": symbol, "side": side, "amount": amount, "status": "rejected",
                "success": False, "message": res.message, "paper": True}
