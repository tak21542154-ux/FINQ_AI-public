"""Alpaca 해외주식(미국) 어댑터 — v10.2 (2026-05-13)

Alpaca Markets REST v2 API — Paper + Live 양쪽 지원.

핵심:
- 모의(paper): https://paper-api.alpaca.markets
- 실전(live):  https://api.alpaca.markets
- 인증: APCA-API-KEY-ID + APCA-API-SECRET-KEY 헤더
- 주문: POST /v2/orders { symbol, qty, side, type, time_in_force, limit_price }

API 키 없거나 httpx 미설치 시 → mock 모드 (개발/E2E 안전).
"""
from __future__ import annotations

import logging
from typing import Optional

try:
    import httpx
    HTTPX_OK = True
except ImportError:
    HTTPX_OK = False
    httpx = None  # type: ignore

from app.adapters.broker_base import (
    AccountBalance,
    BrokerAdapter,
    OrderResult,
    StockQuote,
)
# ★⟪HTTP 로 자격증명을 거절한 회⟫ 를 가르는 한 벌★ `http_reject_kind.py`.
#   키움(`ab3251a59`)·DB금융투자(`64281d681`)·LS증권(`419284d76`) 이 쓰는 그 한 벌
#   그대로다 — 사본을 만들면 ⟪증권사마다 다른 말을 하는 계좌 목록⟫ 이 된다.
from app.adapters.http_reject_kind import http_reject_error

logger = logging.getLogger(__name__)


class AlpacaBroker(BrokerAdapter):
    """Alpaca Markets — 미국 주식 매매 어댑터.

    버전: v10.2 (2026-05-13). 신규 자산군 "us_stock" 지원.
    """

    PAPER_BASE = "https://paper-api.alpaca.markets"
    LIVE_BASE = "https://api.alpaca.markets"
    DATA_BASE = "https://data.alpaca.markets"

    def __init__(self, is_mock: bool = True):
        self.is_mock = is_mock
        self.connected = False
        self._api_key: str = ""
        self._api_secret: str = ""
        self._client: Optional["httpx.AsyncClient"] = None
        self._account_no: str = ""

    @property
    def base(self) -> str:
        return self.PAPER_BASE if self.is_mock else self.LIVE_BASE

    def _ensure_client(self) -> None:
        if self._client is None and HTTPX_OK:
            self._client = httpx.AsyncClient(
                timeout=15.0,
                headers={
                    "APCA-API-KEY-ID": self._api_key,
                    "APCA-API-SECRET-KEY": self._api_secret,
                },
            )

    async def connect(self, app_key: str, app_secret: str, account_no: str = "") -> bool:
        self._api_key = app_key
        self._api_secret = app_secret
        self._account_no = account_no or "alpaca"
        if not HTTPX_OK:
            logger.warning("[Alpaca] httpx 미설치 — mock 모드로 동작")
            self.connected = True  # mock 동작
            return True
        if not app_key or not app_secret:
            logger.info("[Alpaca] API 키 누락 — mock 모드")
            self.connected = True
            return True
        self._ensure_client()
        try:
            r = await self._client.get(f"{self.base}/v2/account")
            if r.status_code == 200:
                self.connected = True
                logger.info("[Alpaca] 연결 성공 (paper=%s)", self.is_mock)
                return True
            logger.warning("[Alpaca] 인증 실패: %s", r.text[:200])
            return False
        except Exception as exc:  # noqa: BLE001
            logger.warning("[Alpaca] 연결 오류: %s", exc)
            return False

    async def disconnect(self) -> None:
        if self._client:
            try:
                await self._client.aclose()
            except Exception:
                pass
        self.connected = False

    # ── 잔고 + 시세 ──────────────────────────────────────────────────────────

    async def get_balance(self) -> AccountBalance:
        """계좌 잔고 조회. 조회 실패는 '0달러' 가 아니다 — 사유를 담아 올려 보낸다(§178).

        ★조회 실패를 '0달러' 로 말하지 않는다(§178)★ 종전에는 `except Exception` 이
        네트워크 실패·401·500·깨진 본문을 **전부 삼키고** `AccountBalance()`
        (총자산 0·예수금 0)를 돌려줬다. 한투(2026-08-24)·키움(`1600374f5`)이 이미
        고친 것과 **같은 거짓말**이다. 이 거짓말이 닿는 곳 ::
          · 계좌 화면이 「0달러」 를 **사실처럼** 적는다 — 라우트는 예외를 받으면
            칸을 비우고 증권사가 알려 온 사유를 적게 이미 되어 있다
            (`instances.py` `_empty(open_orders_error_reason(e))`).
          · `instance_manager._validate_broker_cached` 가 **죽은 키·권한 없는 키를
            '유효' 로 읽는다** → 인스턴스가 「실행중」 으로 서서 조건만 감시하고
            주문은 전부 실패한다.
          · 잔고 % 로 사이즈를 잡는 전략이 0 으로 계산해 **영영 진입하지 않는다**.
        """
        if not HTTPX_OK or not self._api_key:
            # mock
            return AccountBalance(
                total_asset=100_000.0,
                available_cash=50_000.0,
                stock_value=50_000.0,
                total_pnl=2_345.67,
                pnl_rate=2.41,
            )
        self._ensure_client()
        try:
            r = await self._client.get(f"{self.base}/v2/account")
        except Exception as exc:  # noqa: BLE001 — 네트워크·타임아웃
            logger.warning("[Alpaca] balance 실패: %s", exc)
            raise RuntimeError(
                f"Alpaca 잔고 조회 실패 — {type(exc).__name__}: {exc}") from exc
        d = self._balance_body(r)
        try:
            return AccountBalance(
                total_asset=float(d.get("portfolio_value") or 0),
                available_cash=float(d.get("cash") or 0),
                stock_value=float(d.get("long_market_value") or 0),
                total_pnl=float(d.get("equity", 0)) - float(d.get("last_equity", 0) or d.get("equity", 0)),
                pnl_rate=0.0,
            )
        except (TypeError, ValueError) as exc:
            # 200 인데 금액 칸이 숫자가 아니다 — 0 으로 넘겨짚지 않는다(§178).
            logger.warning("[Alpaca] balance 숫자 칸 읽기 실패: %s", exc)
            raise RuntimeError(
                "Alpaca 잔고 조회 실패 — 응답의 금액 칸을 숫자로 읽지 못했습니다") from exc

    @staticmethod
    def _balance_body(res) -> dict:
        """잔고 응답에서 **읽을 수 있는 본문**만 낸다 — 못 읽으면 사유를 올려 보낸다.

        ★본문을 그대로 메시지에 싣지 않는다★ 잔고 응답에는 계좌 숫자가 들어 있고,
        사유는 라우트(`open_orders_error_reason`)를 거쳐 고객 화면에 그대로 적힌다.
        그래서 담는 것은 **HTTP 상태와 Alpaca 가 준 사유 문구(`message`)**뿐이다
        (키움 어댑터 `_balance_body` 와 같은 꼴).
        """
        status = getattr(res, "status_code", None)
        body: dict = {}
        try:
            parsed = res.json()
            if isinstance(parsed, dict):
                body = parsed
        except Exception:  # noqa: BLE001 — 본문이 JSON 이 아닌 회(502 HTML 등)
            body = {}
        if status != 200:
            # Alpaca 오류 본문은 {"code": 40110000, "message": "..."} 꼴이다.
            # ★본문 `code` 로 새 갈래를 만들지 않았다 — 세어 보고 그렇게 정했다(§178)★
            #   이 저장소에 적힌 Alpaca 오류코드 증거는 `40110000` ⟪하나⟫ 이고
            #   (`tests/test_alpaca_broker_balance.py:85`·`:249`) 그 둘 다 HTTP
            #   401·403 과 ★함께★ 왔다 ⇒ 아래 한 줄이 이미 그 회를 가른다.
            #   어느 `code` 가 자격증명 거절인지 ⟪실측⟫ 한 것은 0건이라 코드
            #   족보를 지어내지 않는다 — 지어내면 멀쩡한 계좌에 없는 병을 적는다.
            msg = body.get("message") or "사유 미상"
            raise http_reject_error(
                f"Alpaca 잔고 조회 실패 — {msg} "
                f"(HTTP {status if status is not None else '응답에 없음'})",
                status)
        return body

    async def get_quote(self, symbol: str) -> StockQuote:
        """심볼: AAPL, TSLA, MSFT 등 (미국 종목 ticker)."""
        if not HTTPX_OK or not self._api_key:
            return StockQuote(code=symbol, name=symbol, price=100.0, volume=0)
        self._ensure_client()
        try:
            r = await self._client.get(
                f"{self.DATA_BASE}/v2/stocks/{symbol}/quotes/latest",
            )
            r.raise_for_status()
            q = r.json().get("quote", {})
            ask = float(q.get("ap") or 0)
            bid = float(q.get("bp") or 0)
            mid = (ask + bid) / 2 if (ask and bid) else (ask or bid)
            return StockQuote(code=symbol, name=symbol, price=mid)
        except Exception as exc:  # noqa: BLE001
            logger.warning("[Alpaca] quote 실패 %s: %s", symbol, exc)
            return StockQuote(code=symbol, name=symbol)

    async def get_holdings(self):
        """보유 종목 조회. 조회 실패 시 None(§178 — []와 구분).

        ★«못 물었다» 를 «보유 0건» 으로 말하지 않는다(§178)★ 종전에는
        `except Exception: return []` 한 줄이 네트워크 실패·401·403·429·500·502·
        깨진 본문을 **전부 삼키고** 「보유 없음」 으로 말했다. 받는 쪽은 그 `[]` 를
        「물어봤고 보유가 없다」로 읽는다 — `account.py get_holdings` 는 실패를
        `None`/예외로만 세어(`X-Holdings-Unreachable`) 화면이 「못 물어본 계좌가
        N개」를 말하게 하는데, `[]` 는 그 수에 안 들어간다. 그래서 미국주식 계좌
        화면의 종목 줄이 **조용히 0줄**이 되고 폰 계좌 탭은 「아직 체결된 종목이
        없습니다」라고 **단정**했다 — 바로 위 `get_balance` 는 같은 회에 사유를
        적는데(`d7d3a387e`) 종목 줄만 못 물은 사실을 한 자도 안 말했다.
        한투(`hantu_broker.get_holdings`)·키움(`37d015080`)이 이미 쓰는 규약을
        그대로 쓴다 — 새 규약 0개.
        ★`[]` 는 한 자도 안 바뀐다★ 그것은 「물어봤고 보유가 없다」다(Alpaca 는
        미보유를 **빈 배열**로 준다 — GET /v2/positions 는 200 + `[]`).
        ★키가 없는 회는 0줄도 안 바뀐다★ 그것은 모의 경로다.
        """
        if not HTTPX_OK or not self._api_key:
            # mock — 모의 경로는 「못 물었다」가 없다.
            return []
        self._ensure_client()
        try:
            r = await self._client.get(f"{self.base}/v2/positions")
        except Exception as exc:  # noqa: BLE001 — 네트워크·타임아웃: 못 물었다
            logger.warning("[Alpaca] holdings 실패: %s", exc)
            return None
        status = getattr(r, "status_code", None)
        if status != 200:
            # 401·403·429·500·502 … — 「보유 0건」이 아니라 「못 물었다」다.
            #   (판정 한 줄은 같은 파일 `_balance_body` 와 같은 꼴이다.)
            logger.warning(
                "[Alpaca] holdings HTTP %s — 보유 0건이 아니라 '못 물었다'로 센다",
                status if status is not None else "응답에 없음")
            return None
        try:
            rows = r.json()
        except Exception as exc:  # noqa: BLE001 — 본문이 JSON 이 아닌 회(502 HTML 등)
            logger.warning("[Alpaca] holdings 본문을 JSON 으로 읽지 못했습니다: %s", exc)
            return None
        if not isinstance(rows, list):
            # 200 인데 목록이 아니다(오류 dict 등) — 넘겨짚지 않는다.
            logger.warning(
                "[Alpaca] holdings 본문이 목록이 아닙니다: %s", type(rows).__name__)
            return None
        return rows

    # ── 주문 ─────────────────────────────────────────────────────────────────

    async def _place(self, body: dict) -> OrderResult:
        if not HTTPX_OK or not self._api_key:
            return OrderResult(
                success=True,
                order_no=f"mock-{body.get('side')}-{body.get('symbol')}",
                message=f"[mock] {body.get('side')} {body.get('symbol')} {body.get('qty')}@{body.get('limit_price') or 'mkt'}",
            )
        self._ensure_client()
        try:
            r = await self._client.post(f"{self.base}/v2/orders", json=body)
            if r.status_code in (200, 201):
                d = r.json()
                return OrderResult(
                    success=True,
                    order_no=d.get("id", ""),
                    message=d.get("status", ""),
                )
            return OrderResult(success=False, message=f"HTTP {r.status_code}: {r.text[:200]}")
        except Exception as exc:  # noqa: BLE001
            return OrderResult(success=False, message=f"오류: {exc}")

    async def buy(self, code: str, qty: int, price: float, order_type: str = "지정가") -> OrderResult:
        is_limit = order_type in ("지정가", "limit")
        body = {
            "symbol": code,
            "qty": str(qty),
            "side": "buy",
            "type": "limit" if is_limit else "market",
            "time_in_force": "day",
        }
        if is_limit and price > 0:
            body["limit_price"] = str(price)
        return await self._place(body)

    async def sell(self, code: str, qty: int, price: float, order_type: str = "지정가") -> OrderResult:
        is_limit = order_type in ("지정가", "limit")
        body = {
            "symbol": code,
            "qty": str(qty),
            "side": "sell",
            "type": "limit" if is_limit else "market",
            "time_in_force": "day",
        }
        if is_limit and price > 0:
            body["limit_price"] = str(price)
        return await self._place(body)

    async def cancel_order(self, order_no: str) -> OrderResult:
        if not HTTPX_OK or not self._api_key:
            return OrderResult(success=True, order_no=order_no, message="[mock] cancelled")
        self._ensure_client()
        try:
            r = await self._client.delete(f"{self.base}/v2/orders/{order_no}")
            return OrderResult(success=r.status_code in (200, 204), order_no=order_no)
        except Exception as exc:  # noqa: BLE001
            return OrderResult(success=False, message=str(exc))

    async def modify_order(self, order_no: str, qty: int, price: float) -> OrderResult:
        """Alpaca 는 PATCH /v2/orders/{id} 로 정정 가능."""
        if not HTTPX_OK or not self._api_key:
            return OrderResult(success=True, order_no=order_no, message="[mock] modified")
        self._ensure_client()
        try:
            r = await self._client.patch(
                f"{self.base}/v2/orders/{order_no}",
                json={"qty": str(qty), "limit_price": str(price)},
            )
            return OrderResult(success=r.status_code in (200, 201), order_no=order_no)
        except Exception as exc:  # noqa: BLE001
            return OrderResult(success=False, message=str(exc))

    async def get_orderbook(self, symbol: str) -> dict:
        """Alpaca 는 호가창 미제공 — 빈 응답."""
        if not HTTPX_OK or not self._api_key:
            return {"symbol": symbol, "asks": [], "bids": [], "timestamp": None}
        return {"symbol": symbol, "asks": [], "bids": [], "timestamp": None, "note": "Alpaca: orderbook unavailable"}

    async def get_orders(self) -> list:
        if not HTTPX_OK or not self._api_key:
            return []
        self._ensure_client()
        try:
            r = await self._client.get(f"{self.base}/v2/orders?status=all&limit=100")
            r.raise_for_status()
            return r.json()
        except Exception:
            return []
