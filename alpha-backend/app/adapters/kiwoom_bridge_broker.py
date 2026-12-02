"""키움 OCX Bridge proxy 어댑터 (v10.7 — 2026-05-14)

★ 핵심 정책 변경 (2026-05-14):
- API 키 발급 절차 제거 — 사용자가 직접 영웅문/OpenAPI+ 로그인
- 백엔드는 사용자 PC 의 Bridge 서버 (localhost:5000) 에 HTTP 호출
- Bridge 가 키움 OCX 를 통해 실 매매 수행
- 모든 국내 증권사 어댑터를 이 패턴으로 통일 (kiwoom/대신/이베스트/한투 etc)

흐름:
1. 사용자 PC 에서 Bridge 가동 (실행_키움.bat) → 영웅문 로그인 창 → 사용자 인증
2. 백엔드가 사용자 PC bridge URL 에 GET/POST
3. Bridge 가 OCX 호출 → 결과 응답
4. 공인인증서 추가 인증은 OCX 가 자동 처리 (실주문 시 영웅문이 PIN 요청)

Bridge 가 가동되어 있지 않으면 connect/buy/sell 모두 실패 — 사용자에게
"Bridge 가 가동되지 않았습니다 — 실행_키움.bat 더블클릭" 안내.
"""
from __future__ import annotations

import logging
import os
from typing import Optional

import httpx

from .broker_base import AccountBalance, BrokerAdapter, OrderResult, StockQuote

logger = logging.getLogger(__name__)

# 사용자 PC 의 Bridge 서버 — 기본 localhost:5000
DEFAULT_BRIDGE_URL = os.getenv("KIWOOM_BRIDGE_URL", "http://localhost:5000")


#: 이 어댑터가 잔고에서 **실제로 읽는** 금액 칸들. 하나도 안 왔으면 브리지가 그
#: 잔고를 한 번도 읽지 못한 회다 — 0원이 아니라 「못 물었다」로 센다(§178).
#: ★지어내지 않는다★ 바로 아래 `get_balance` 가 `data.get(...)` 으로 읽는 그 이름
#: 그대로이고, 브리지가 싣는 이름(`total_asset`·`deposit`·`total_eval`·
#: `total_profit`·`total_profit_rate`)이 그 안에 있다
#: (`broker_bridge/bridge_server.py` `merge_balance_snapshot` · `get_deposit`).
_BALANCE_AMOUNT_KEYS = (
    "total_asset", "totalAsset",
    "available_cash", "deposit",
    "stock_value", "stockValue", "total_eval",
    "total_pnl", "totalPnl", "total_profit",
    "pnl_rate", "pnlRate", "total_profit_rate",
)


def _cash_field(data: dict) -> Optional[str]:
    """브리지가 알려 준 「이 현금이 어느 칸인가」 이름표. 못 받았으면 None.

    ★왜 필요한가★ 브리지 `/balance` 의 `deposit` 키에는 두 가지가 들어올 수 있다 —
    `opw00001` 의 **주문가능금액**(제 값)과, 그 자리를 덮어쓰던 옛 브리지의
    **추정예탁자산**(현금 + 보유주식 평가금액 = 계좌 총액)이다. 지금 브리지는
    제 이름으로만 싣고 `deposit_field="주문가능금액"` 을 함께 보내지만,
    고객 PC 의 브리지는 자동 업데이트가 없어 **옛 버전이 섞여 돈다.**

    ★이름표는 `deposit` 키에만 걸린다★ `available_cash` 키로 온 수는 브리지가
    이름표를 붙여 보낸 적이 없다 — 그 수에 `deposit_field` 를 갖다 붙이면
    **받은 적 없는 이름표를 지어내는 것**이 된다(§178). 그래서 None 이다.
    """
    if data.get("available_cash") not in (None, ""):
        return None
    label = data.get("deposit_field") or data.get("depositField")
    if not isinstance(label, str):
        return None
    label = label.strip()
    return label or None


class KiwoomBridgeBroker(BrokerAdapter):
    """키움 OpenAPI+ OCX Bridge HTTP proxy.

    사용자가 본인 PC 의 Bridge 서버를 가동하면 백엔드는 그 서버에
    HTTP 호출만 함. OCX 호출은 모두 Bridge 내부에서 처리.
    """

    def __init__(self, is_mock: bool = False, bridge_url: Optional[str] = None):
        self.is_mock = is_mock
        self.bridge_url = (bridge_url or DEFAULT_BRIDGE_URL).rstrip("/")
        self.connected = False
        self._account_no = ""
        self._client: Optional[httpx.AsyncClient] = None
        self._mock = None
        if is_mock:
            from .mock_broker import MockBroker
            self._mock = MockBroker(is_mock=True)

    def dump_state(self) -> dict:
        """mock 모드 state 직렬화 위임."""
        if self._mock is not None:
            return self._mock.dump_state()
        return {}

    def load_state(self, state: dict | None) -> None:
        if self._mock is not None:
            self._mock.load_state(state)

    def _ensure_client(self) -> None:
        if self._client is None:
            self._client = httpx.AsyncClient(timeout=15.0)

    async def _get(self, path: str, **params) -> dict:
        self._ensure_client()
        url = f"{self.bridge_url}{path}"
        try:
            r = await self._client.get(url, params=params)
            r.raise_for_status()
            return r.json()
        except httpx.ConnectError:
            raise ConnectionError(
                f"Bridge 가 가동되지 않았습니다. 사용자 PC 에서 "
                f"`실행_키움.bat` 또는 `bridge_server.py --ws` 를 실행하세요."
            )

    async def _post(self, path: str, json: dict) -> dict:
        self._ensure_client()
        url = f"{self.bridge_url}{path}"
        try:
            r = await self._client.post(url, json=json)
            r.raise_for_status()
            return r.json()
        except httpx.ConnectError:
            raise ConnectionError("Bridge 미가동 — 사용자 PC 에서 Bridge 시작 필요")

    # ── 연결 ─────────────────────────────────────────────────────────────────

    async def connect(self, app_key: str = "", app_secret: str = "", account_no: str = "") -> bool:
        """OCX 정책 — app_key/secret 무시. Bridge healthcheck 만 수행.

        사용자가 본인 PC 에서 영웅문 로그인 (ID/비밀번호 + 공인인증서) 을
        직접 처리한다. 백엔드는 Bridge healthcheck 로 가동 여부만 확인.
        """
        if self.is_mock:
            self.connected = True
            return True
        try:
            health = await self._get("/health")
            self.connected = bool(health.get("ok") or health.get("status") == "ok")
            self._account_no = account_no
            return self.connected
        except Exception as exc:
            logger.warning("[KiwoomBridge] connect 실패: %s", exc)
            return False

    async def disconnect(self) -> None:
        if self._client:
            try:
                await self._client.aclose()
            except Exception:
                pass
        self.connected = False

    def is_connected(self) -> bool:
        return self.connected

    # ── 시세 ─────────────────────────────────────────────────────────────────

    async def get_quote(self, code: str) -> StockQuote:
        if self.is_mock:
            return StockQuote(code=code, name=code, price=70000)
        try:
            data = await self._get("/quote", code=code)
            if not data.get("ok"):
                return StockQuote(code=code, name=code)
            return StockQuote(
                code=code,
                name=data.get("name", code),
                price=float(data.get("price") or 0),
                change=float(data.get("change") or 0),
                change_rate=float(data.get("changeRate") or 0),
                volume=int(data.get("volume") or 0),
                open_price=float(data.get("open") or 0),
                high=float(data.get("high") or 0),
                low=float(data.get("low") or 0),
            )
        except Exception as exc:
            logger.warning("[KiwoomBridge] get_quote 실패 %s: %s", code, exc)
            return StockQuote(code=code, name=code)

    # ── 잔고 ─────────────────────────────────────────────────────────────────

    async def get_balance(self) -> AccountBalance:
        """계좌 잔고 조회. 조회 실패는 '0원' 이 아니다 — 사유를 담아 올려 보낸다(§178).

        ★조회 실패를 「0원」 으로 말하지 않는다(§178)★ 종전 몸은 실패하는 길이
        ★전부★ `AccountBalance()` = 총자산·예수금·주식평가·평가손익이 ★모두 0원★
        이었다 :: `except Exception: return AccountBalance()` 가 `_get` 이 올리는
        `ConnectionError`(「Bridge 가 가동되지 않았습니다 — `실행_키움.bat` …」)·
        `raise_for_status()` 의 HTTP 오류·본문이 JSON 이 아닌 회를 삼켰고,
        브리지가 `{"ok": False, "error": "not connected"}` 로 답한 회(영웅문
        미로그인 · `bridge_server.py:1075`)도 같은 0원이 됐다. 고객은 그것을
        「살 돈이 없다」로 읽는다.

        ★이 어댑터는 그중 가장 자주 꺼진다★ 두드리는 곳이 ★고객 PC 의
        localhost:5000 브리지★ 다 — 영웅문을 닫거나 PC 가 절전에 들거나
        `실행_키움.bat` 을 안 켜면 꺼진다. 같은 파일의 `get_holdings` 가 바로
        그 사유로 「보유 0건」 거짓말을 닫은 자리다.

        ★같은 거짓말의 일곱째 어댑터다 — 여섯으로 센 것이 틀렸다★ 한투
        2026-08-24 · 키움 `1600374f5` · LS `189173d69` · Alpaca `d7d3a387e` ·
        DB `ce4a5a165` · 토스 `744e6317e` 로 「0원 계열은 전부 닫혔다」 고 적었는데
        ★이 어댑터가 그 셈에 없었다★.

        ★이 거짓말이 닿는 곳 — 받는 쪽은 진작부터 예외를 기다렸다★
          · `GET /api/instances/{id}/stock-balance`(`instances.py:1977`)는
            `except Exception` 에서 칸을 비우고 `open_orders_error_reason(e)` 로
            사유를 적는다 — 0원을 주면 그 사유 자리가 영영 비고 「0원」 이 사실처럼
            적힌다(PC·폰이 읽는 자리).
          · `instance_manager._validate_broker_cached`(`:1625`)·
            `instance_sync_engine._fetch_balance`(`:466`)·
            대시보드 집계(`instance_manager:2416`)·`broker_auth.py:264` 는 모두
            ★예외만을★ 「못 물었다」로 센다.
          · 잔고 % 로 사이즈를 잡는 전략은 0원으로 계산해 ★영영 진입하지 않는다★.

        ★판정은 이 파일이 이미 쓰는 한 줄이다 — 새 규약 0개★ 바로 아래
        `get_holdings`(`24972279b`)가 쓰는 ⟪`ok` 가 참인가⟫ 그 판정이고,
        브리지도 그 꼴로만 답한다.

        ★0 이 맞는 답인 회는 0 그대로다★ `ok` 가 참이고 금액 칸이 ★하나라도★
        왔으면 조회는 성공이다 — 그 회의 0 과 `or 0` 폴백은 ★한 글자도★ 안 바뀐다.
        반대로 금액 칸이 ★아예 0개★ 인 회는 브리지 캐시가 한 번도 안 채워진 회다
        (`bridge_server.py:1080` 은 빈 캐시에도 `ok=True` 를 붙여 보낸다 — 영웅문
        접속 직후 · 장 마감 단락 · TR 실패) → 그것은 「0원」 이 아니라 「못 물었다」다.
        `get_holdings` 가 ⟪`positions`/`holdings` 칸이 아예 없는 회⟫ 를 `None` 로
        세는 것과 ★같은 자리 같은 판정★ 이다.

        ★보내는 요청은 0글자 안 바뀐다★ `GET {bridge}/balance` 그대로 · 성공한
        회는 호출 1회 · ★모의 경로 0줄★(`self._mock` 위임) · ★실자금 주문 경로
        0줄★.
        """
        if self.is_mock:
            return await self._mock.get_balance()
        # ★`_get` 이 올리는 것을 삼키지 않는다★ 브리지 미가동(`ConnectionError`)의
        #   문장은 고객이 그대로 읽어야 하는 안내다(「`실행_키움.bat` 더블클릭」) —
        #   여기서 0원으로 바꿔 말하면 그 문장이 갈 곳이 없다.
        data = await self._get("/balance")
        if not isinstance(data, dict):
            raise RuntimeError(
                "키움 브리지 잔고 조회 실패 — 응답 모양을 알아볼 수 없습니다")
        if not data.get("ok"):
            raise RuntimeError(
                f"키움 브리지 잔고 조회 실패 — {data.get('error') or '사유 미상'}")
        if not any(k in data for k in _BALANCE_AMOUNT_KEYS):
            raise RuntimeError(
                "키움 브리지 잔고 조회 실패 — 브리지가 잔고를 아직 한 번도 "
                "읽지 못했습니다(영웅문 접속 직후·장 마감·TR 실패)")
        return AccountBalance(
            total_asset=float(data.get("total_asset") or data.get("totalAsset") or 0),
            available_cash=float(data.get("available_cash") or data.get("deposit") or 0),
            # ★브리지가 제 이름으로 싣는 칸을 함께 읽는다(2026-10-04)★ 종전에는
            #   이 세 줄이 `stock_value`·`total_pnl`·`pnl_rate` 만 찾았는데 브리지는
            #   그 이름을 ★한 번도 싣지 않는다★ — `merge_balance_snapshot`
            #   (`bridge_server.py:459`)이 싣는 이름은 `total_eval`(총평가금액)·
            #   `total_profit`(총평가손익금액)·`total_profit_rate`(총수익률 %)다.
            #   세 쌍이 겹치지 않아 `or 0` 이 ★늘 0 을 집었다★ — 보유 종목이 있어도
            #   주식평가금액·평가손익·수익률이 0원·0% 로 적혔다(§178 가짜 데이터).
            #   `total_asset` 은 2026 어느 회차에 브리지가 제 이름을 함께 싣는 쪽으로
            #   고쳐졌지만(`bridge_server.py:468` 주석) ★나머지 셋은 그때 같이 안
            #   고쳤다★. 이번에는 ⟪어댑터⟫ 쪽을 고친다 — 브리지는 고객 PC 에 깔려
            #   자동 업데이트가 없어, 브리지를 고치면 ★배포된 브리지가 바뀔 때까지
            #   고객에게 안 간다★.
            #   ★종전 이름을 먼저 본다★ 그 이름으로 오는 회(옛/새 어느 브리지든)는
            #   값이 한 글자도 안 바뀐다. 단위도 바꾸지 않는다 — 수익률은 브리지가
            #   이미 퍼센트로 정규화해 싣고(`abs>100` 이면 /100), 다른 어댑터의
            #   `pnl_rate`(KIS `evlu_pfls_rt`·LS `EvalPnlRt`)와 같은 퍼센트다.
            stock_value=float(
                data.get("stock_value") or data.get("stockValue")
                or data.get("total_eval") or 0),
            total_pnl=float(
                data.get("total_pnl") or data.get("totalPnl")
                or data.get("total_profit") or 0),
            pnl_rate=float(
                data.get("pnl_rate") or data.get("pnlRate")
                or data.get("total_profit_rate") or 0),
            cash_field=_cash_field(data),
            # 이 경로는 이름표를 실을 수 있다 — 브리지가 `deposit_field` 를 함께 보낸다
            # (`broker_bridge/balance_cache.py` `DEPOSIT_FIELD_ORDERABLE`). 그래서
            # 이름표가 **없는** 회도 「못 받았다」는 사실로 읽힌다.
            cash_field_expected=True,
        )

    async def get_holdings(self):
        """보유 종목 조회. 조회 실패 시 None(§178 — []와 구분).

        ★«브리지가 안 떠 있다» 를 «보유 0건» 으로 말하지 않는다(§178)★ 종전 몸은
        `except Exception: return []` ★한 줄★ 이었다 — `_get` 이 올리는
        `ConnectionError`(「Bridge 가 가동되지 않았습니다」)·`raise_for_status()` 의
        HTTP 오류·본문이 JSON 이 아닌 회가 ★전부★ 「보유 없음」 이 됐다. 이 어댑터는
        ★고객 PC 의 localhost:5000 브리지★ 를 두드리므로 꺼지는 일이 흔하다
        (영웅문 종료·PC 절전·`실행_키움.bat` 미실행).
        받는 쪽은 `[]` 를 「물어봤고 보유가 없다」로 읽어(`account.py get_holdings` 는
        실패를 `None`/예외로만 세어 `X-Holdings-Unreachable` 에 싣는다) 폰 계좌 탭이
        「아직 체결된 종목이 없습니다」 라고 ★단정★ 했다 — 브리지만 꺼져 있었다.

        ★판정은 이 파일이 이미 쓰는 한 줄이다 — 새 규약 0개★ 바로 위
        `get_balance` 가 `if not data.get("ok")` 를 실패로 읽고, 브리지도 그 꼴로
        답한다(`bridge_server.py:1075` `{"ok": False, "error": "not connected"}`).
        한투·키움·Alpaca·LS·DB금융투자가 닫은 같은 거짓말의 ★여섯째 어댑터★ 다.

        ★`[]` 는 「보유가 참으로 0줄」 인 회만 낸다★ 브리지는 opw00018 이 돌아오면
        보유가 없어도 `holdings` 칸을 ★항상★ 싣는다(`bridge_server.py:469`) —
        그래서 칸이 있고 빈 목록이면 그 0 은 참이다. 반대로 ★칸이 아예 없는 회★ 는
        브리지 캐시가 한 번도 안 채워진 회다(`bridge_server.py:1080` 은 빈 캐시에도
        `ok=True` 를 붙여 보낸다 — 장 마감 단락·TR 실패·접속 직후) → 그것은
        「보유 0건」 이 아니라 「못 물었다」다.

        ★보내는 요청은 0글자 안 바뀐다★ `GET {bridge}/balance` 그대로 · 성공한 회는
        호출 1회 · 줄의 칸 이름도 손대지 않고 그대로 넘긴다(`shcode`·`hname` 을
        라우트가 읽는다) · ★모의 경로 0줄★ · ★실자금 주문 경로 0줄★.
        """
        if self.is_mock:
            return await self._mock.get_holdings()
        try:
            data = await self._get("/balance")
        except Exception as exc:  # noqa: BLE001 — 브리지 미가동·타임아웃·HTTP 오류·깨진 본문
            logger.warning("[KiwoomBridge] get_holdings 실패: %s", exc)
            return None
        if not isinstance(data, dict):
            return None
        # ★브리지가 「안 됐다」고 말한 회다 — 「보유 0건」 으로 바꿔 말하지 않는다★
        if not data.get("ok"):
            return None
        rows = None
        for key in ("positions", "holdings"):
            val = data.get(key)
            if val:
                rows = val  # 종전 `or` 사슬과 같은 순서·같은 판정
                break
            if isinstance(val, list):
                rows = val  # 칸은 있고 빈 목록 — 「물어봤고 보유가 없다」
        if rows is None:
            # 두 칸 중 어느 것도 «목록으로» 오지 않았다 — 모양을 모르는 답이다.
            logger.warning(
                "[KiwoomBridge] get_holdings — 응답에 positions/holdings 목록이 "
                "없습니다(보유 0건이 아니라 '못 물었다'로 센다)")
            return None
        if not isinstance(rows, list) or any(not isinstance(r, dict) for r in rows):
            return None
        return rows

    # ── 주문 ─────────────────────────────────────────────────────────────────

    async def buy(self, code: str, qty: int, price: float, order_type: str = "지정가") -> OrderResult:
        """매수 주문 — Bridge 가 OCX SendOrder 호출. 실주문 시 영웅문이 공인인증서 PIN 요청."""
        if self.is_mock:
            return await self._mock.buy(code, int(qty), price, order_type)
        try:
            data = await self._post("/order/buy", {
                "code": code,
                "qty": qty,
                "price": int(price),
                "order_type": "00" if order_type in ("지정가", "limit") else "03",
            })
            if data.get("ok"):
                return OrderResult(
                    success=True,
                    order_no=data.get("order_no", ""),
                    filled_qty=int(data.get("filled_qty") or qty),
                    filled_price=float(data.get("filled_price") or price),
                    message=data.get("message", ""),
                )
            return OrderResult(success=False, message=data.get("error", "주문 실패"))
        except ConnectionError as exc:
            return OrderResult(success=False, message=str(exc))
        except Exception as exc:
            return OrderResult(success=False, message=f"오류: {exc}")

    async def sell(self, code: str, qty: int, price: float, order_type: str = "지정가") -> OrderResult:
        if self.is_mock:
            return await self._mock.sell(code, int(qty), price, order_type)
        try:
            data = await self._post("/order/sell", {
                "code": code,
                "qty": qty,
                "price": int(price),
                "order_type": "00" if order_type in ("지정가", "limit") else "03",
            })
            if data.get("ok"):
                return OrderResult(
                    success=True,
                    order_no=data.get("order_no", ""),
                    filled_qty=int(data.get("filled_qty") or qty),
                    filled_price=float(data.get("filled_price") or price),
                    message=data.get("message", ""),
                )
            return OrderResult(success=False, message=data.get("error", "주문 실패"))
        except ConnectionError as exc:
            return OrderResult(success=False, message=str(exc))
        except Exception as exc:
            return OrderResult(success=False, message=f"오류: {exc}")

    async def cancel_order(self, order_no: str) -> OrderResult:
        if self.is_mock:
            return OrderResult(success=True, order_no=order_no, message="[mock] cancelled")
        try:
            data = await self._post("/order/cancel", {"order_no": order_no})
            return OrderResult(success=bool(data.get("ok")), order_no=order_no, message=data.get("message", ""))
        except Exception as exc:
            return OrderResult(success=False, message=str(exc))

    async def modify_order(self, order_no: str, qty: int, price: float) -> OrderResult:
        if self.is_mock:
            return OrderResult(success=True, order_no=order_no, message="[mock] modified")
        try:
            data = await self._post("/order/modify", {
                "order_no": order_no, "qty": qty, "price": int(price),
            })
            return OrderResult(success=bool(data.get("ok")), order_no=order_no, message=data.get("message", ""))
        except Exception as exc:
            return OrderResult(success=False, message=str(exc))

    async def get_orderbook(self, code: str) -> dict:
        if self.is_mock:
            return {"code": code, "asks": [], "bids": [], "mock": True}
        try:
            return await self._get("/orderbook", code=code)
        except Exception:
            return {"code": code, "asks": [], "bids": []}
