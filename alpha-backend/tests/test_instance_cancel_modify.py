"""인스턴스 주문 취소·정정 — `POST /api/instances/{id}/cancel|modify` (WO-B5, 2026-10-28).

배경: 폰·PC 서버 경로 주문(`POST /{id}/order`)은 `Order` 표에 행을 남기지 않아
`/api/order/cancel`(Order 표만 봄)로는 앱에서 낸 지정가를 지울 수 없었다.
새 라우트는 인스턴스 어댑터의 `cancel_order`/`modify_order` 를 직접 부른다.

여기서 고정하는 계약:
  · 지정가 주문 → `open-orders` 에 보임 → `cancel` → 목록에서 사라진다 (e2e · 모의 KIS 모양)
  · 남의 인스턴스 404 · 긴급정지 503(어댑터 호출 0회)
  · 어댑터에 메서드가 없거나 구조적으로 어댑터가 없으면 501
  · 성공은 기본 False — 브로커 거절은 `ok:false` + 원문, 예외는 `unconfirmed:true`(원문 비노출)
  · 제품 안 가상엔진(모의 코인)은 어댑터를 부르지 않고 `ok:false`
  · 어댑터 시그니처 맞춤(빗썸 side→bid/ask, ccxt symbol 필수, 증권사 org_branch_no)
"""
from types import SimpleNamespace
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.adapters.broker_base import OrderResult
from app.services.instance_manager import _encrypt, instance_manager
from app.services.instance_order_manage import (
    PAPER_NO_RESTING_MESSAGE, build_candidates, interpret_result, plan_call, to_crypto_side,
)


# ── 가짜 어댑터 ──────────────────────────────────────────────────────────────

class FakeKisMock:
    """KIS 모의투자 모양 — 접수한 지정가를 들고 있다가 취소·정정에 반응한다."""

    def __init__(self):
        self.book = {}          # odno -> dict
        self.calls = []
        self._seq = 1000

    async def buy(self, code, qty, price, order_type="지정가", credit=False):
        self._seq += 1
        odno = f"{self._seq:010d}"
        self.book[odno] = {
            "odno": odno, "pdno": code, "sll_buy_dvsn_cd": "02",
            "ord_qty": str(qty), "ord_unpr": str(int(price)), "nccs_qty": str(qty),
            "ord_dt": "20261028", "ord_tmd": "093000", "ord_gno_brno": "06010",
        }
        return OrderResult(success=True, order_no=odno, filled_qty=0, filled_price=price)

    async def get_open_orders(self):
        return list(self.book.values())

    async def cancel_order(self, order_no, org_branch_no=""):
        self.calls.append(("cancel", order_no, org_branch_no))
        if order_no not in self.book:
            return OrderResult(success=False, order_no=order_no, message="원주문이 존재하지 않습니다.")
        del self.book[order_no]
        return OrderResult(success=True, order_no=order_no)

    async def modify_order(self, order_no, qty, price, org_branch_no=""):
        self.calls.append(("modify", order_no, qty, price, org_branch_no))
        row = self.book.pop(order_no, None)
        if row is None:
            return OrderResult(success=False, order_no=order_no, message="정정할 주문이 없습니다.")
        self._seq += 1
        new_no = f"{self._seq:010d}"
        row.update(odno=new_no, ord_qty=str(int(qty)), nccs_qty=str(int(qty)), ord_unpr=str(int(price)))
        self.book[new_no] = row
        return OrderResult(success=True, order_no=new_no)


class CancelOnlyCoin:
    """업비트 모양 — 취소만 있고 정정이 없다."""

    def __init__(self):
        self.cancelled = []

    async def cancel_order(self, order_id):
        self.cancelled.append(order_id)
        return SimpleNamespace(success=True, order_id=order_id, state="cancel", message="")


class NoManageAdapter:
    """취소·정정 메서드가 아예 없는 어댑터."""

    async def get_open_orders(self):
        return []


# ── 픽스처 ──────────────────────────────────────────────────────────────────

@pytest.fixture()
def env():
    from main import app
    from app.db.database import get_db
    from app.models.models import PlatformSettings, TradingInstance

    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    TradingInstance.__table__.create(engine)
    PlatformSettings.__table__.create(engine)
    Session = sessionmaker(bind=engine, autoflush=False)

    def _get_db():
        db = Session()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _get_db
    runtime = {}

    def make(*, user_id=1, broker_type="hantu", asset_class="stock", is_mock=True,
             connection_type="openapi", keys=True, name="t"):
        db = Session()
        inst = TradingInstance(
            user_id=user_id, name=name, broker_type=broker_type, asset_class=asset_class,
            account_no="8101234501", is_mock=is_mock, status="running",
            connection_type=connection_type,
            api_key_enc=_encrypt("k") if keys else None,
            api_secret_enc=_encrypt("s") if keys else None,
            config={},
        )
        db.add(inst)
        db.commit()
        iid = inst.id
        db.close()
        return iid

    def halt(on=True):
        db = Session()
        db.add(PlatformSettings(id=1, trading_halted=on, halted_asset_classes=[], halted_reason="테스트"))
        db.commit()
        db.close()

    with patch.object(instance_manager, "_runtime", runtime), TestClient(app) as client:
        yield SimpleNamespace(client=client, make=make, halt=halt, runtime=runtime)
    app.dependency_overrides.pop(get_db, None)


def _attach(env, iid, broker):
    env.runtime[iid] = SimpleNamespace(broker=broker)


# ── e2e: 지정가 → 미체결 목록 → 취소 → 사라짐 ─────────────────────────────────

def test_지정가_주문이_미체결에_보이고_취소하면_목록에서_사라진다(env):
    iid = env.make()
    fake = FakeKisMock()
    _attach(env, iid, fake)

    r = env.client.post(f"/api/instances/{iid}/order", json={
        "side": "buy", "symbol": "005930", "quantity": 10, "price": 70000, "order_type": "limit"})
    assert r.status_code == 200 and r.json()["ok"] is True
    odno = r.json()["order_id"]

    lst = env.client.get(f"/api/instances/{iid}/open-orders").json()
    assert lst["items"] is not None and len(lst["items"]) == 1
    row = lst["items"][0]
    # 취소에 필요한 값이 목록에 실린다.
    assert row["order_id"] == odno and row["order_no"] == odno
    assert row["symbol"] == "005930" and row["side"] == "buy"
    assert row["quantity"] == 10 and row["remaining_quantity"] == 10

    c = env.client.post(f"/api/instances/{iid}/cancel", json={
        "order_no": row["order_no"], "symbol": row["symbol"], "side": row["side"], "qty": 10})
    assert c.status_code == 200, c.text
    body = c.json()
    assert body["ok"] is True and body["action"] == "cancel" and body["unconfirmed"] is False
    assert fake.calls == [("cancel", odno, "")]

    assert env.client.get(f"/api/instances/{iid}/open-orders").json()["items"] == []


def test_정정하면_가격이_바뀌고_새_주문번호가_온다(env):
    iid = env.make()
    fake = FakeKisMock()
    _attach(env, iid, fake)
    odno = env.client.post(f"/api/instances/{iid}/order", json={
        "side": "buy", "symbol": "005930", "quantity": 10, "price": 70000, "order_type": "limit",
    }).json()["order_id"]

    m = env.client.post(f"/api/instances/{iid}/modify", json={
        "order_no": odno, "symbol": "005930", "qty": 10, "price": 69000, "org_branch_no": "06010"})
    assert m.status_code == 200, m.text
    body = m.json()
    assert body["ok"] is True and body["new_order_no"] and body["new_order_no"] != odno
    assert fake.calls[-1] == ("modify", odno, 10, 69000.0, "06010")

    items = env.client.get(f"/api/instances/{iid}/open-orders").json()["items"]
    assert len(items) == 1 and items[0]["price"] == 69000.0


# ── 권한·킬스위치 ────────────────────────────────────────────────────────────

def test_남의_인스턴스는_404_이고_어댑터를_부르지_않는다(env):
    iid = env.make(user_id=2)
    fake = FakeKisMock()
    _attach(env, iid, fake)
    for path, body in (("cancel", {"order_no": "1"}),
                       ("modify", {"order_no": "1", "symbol": "005930", "qty": 1, "price": 1})):
        r = env.client.post(f"/api/instances/{iid}/{path}", json=body)
        assert r.status_code == 404
    assert fake.calls == []


def test_긴급정지면_503_이고_어댑터를_부르지_않는다(env):
    iid = env.make()
    fake = FakeKisMock()
    _attach(env, iid, fake)
    env.halt(True)
    r = env.client.post(f"/api/instances/{iid}/cancel", json={"order_no": "1"})
    assert r.status_code == 503
    assert "긴급 정지" in r.json()["detail"]
    assert fake.calls == []


# ── 501: 지원하지 않는 연결 ──────────────────────────────────────────────────

def test_어댑터에_취소_메서드가_없으면_501(env):
    iid = env.make()
    _attach(env, iid, NoManageAdapter())
    r = env.client.post(f"/api/instances/{iid}/cancel", json={"order_no": "1"})
    assert r.status_code == 501
    assert "지원하지 않습니다" in r.json()["detail"]


def test_코인은_정정이_없어_501_이고_취소는_된다(env):
    iid = env.make(broker_type="upbit", asset_class="crypto", is_mock=False)
    coin = CancelOnlyCoin()
    _attach(env, iid, coin)
    m = env.client.post(f"/api/instances/{iid}/modify", json={
        "order_no": "U1", "symbol": "KRW-BTC", "qty": 1, "price": 1000})
    assert m.status_code == 501
    c = env.client.post(f"/api/instances/{iid}/cancel", json={
        "order_no": "U1", "symbol": "KRW-BTC", "side": "bid"})
    assert c.status_code == 200 and c.json()["ok"] is True
    assert coin.cancelled == ["U1"]


def test_구조적으로_어댑터가_없는_증권사는_501(env):
    iid = env.make(broker_type="samsung", is_mock=False)   # 어댑터 파일 0건(오주문 방지 게이트)
    r = env.client.post(f"/api/instances/{iid}/cancel", json={"order_no": "1"})
    assert r.status_code == 501, r.text


def test_키움_OCX_실계좌는_서버가_닿지_못해_501(env):
    iid = env.make(broker_type="kiwoom", is_mock=False, connection_type="ocx")
    r = env.client.post(f"/api/instances/{iid}/cancel", json={"order_no": "1"})
    assert r.status_code == 501
    assert "고객 PC" in r.json()["detail"]


def test_지원하지_않는_자산군은_501(env):
    iid = env.make(broker_type="kis", asset_class="kr_futures")
    r = env.client.post(f"/api/instances/{iid}/cancel", json={"order_no": "1"})
    assert r.status_code == 501


# ── 정직한 결과 ──────────────────────────────────────────────────────────────

def test_브로커가_거절하면_ok_false_와_원문을_그대로_준다(env):
    iid = env.make()
    _attach(env, iid, FakeKisMock())
    r = env.client.post(f"/api/instances/{iid}/cancel", json={"order_no": "9999999999"})
    assert r.status_code == 200
    body = r.json()
    assert body["ok"] is False and body["unconfirmed"] is False
    assert body["message"] == "원주문이 존재하지 않습니다."


def test_어댑터가_예외를_던지면_접수불명이고_원문은_노출하지_않는다(env):
    iid = env.make()
    fake = FakeKisMock()

    async def boom(order_no, org_branch_no=""):
        raise RuntimeError("https://openapi.koreainvestment.com/x?appkey=SECRETSECRETSECRETSECRET1234")

    fake.cancel_order = boom
    _attach(env, iid, fake)
    r = env.client.post(f"/api/instances/{iid}/cancel", json={"order_no": "1"})
    assert r.status_code == 200
    body = r.json()
    assert body["ok"] is False and body["unconfirmed"] is True
    assert "SECRET" not in r.text and "https://" not in r.text


def test_모의_코인은_가상엔진이라_어댑터를_부르지_않고_ok_false(env):
    iid = env.make(broker_type="upbit", asset_class="crypto", is_mock=True, keys=False)
    coin = CancelOnlyCoin()
    _attach(env, iid, coin)
    r = env.client.post(f"/api/instances/{iid}/cancel", json={"order_no": "P1", "symbol": "KRW-BTC"})
    assert r.status_code == 200
    assert r.json()["ok"] is False and r.json()["message"] == PAPER_NO_RESTING_MESSAGE
    assert coin.cancelled == []


def test_잘못된_본문은_422(env):
    iid = env.make()
    _attach(env, iid, FakeKisMock())
    assert env.client.post(f"/api/instances/{iid}/cancel", json={"order_no": ""}).status_code == 422
    assert env.client.post(f"/api/instances/{iid}/modify", json={
        "order_no": "1", "symbol": "005930", "qty": 0, "price": 1}).status_code == 422


def test_ccxt_취소는_symbol_이_없으면_400(env):
    from app.adapters.spot_ccxt_adapter import SpotCCXTAdapter

    iid = env.make(broker_type="binance_spot", asset_class="spot", is_mock=False)
    ad = object.__new__(SpotCCXTAdapter)     # 시그니처만 필요하다 — 네트워크 0
    ad._mock = False
    _attach(env, iid, ad)
    r = env.client.post(f"/api/instances/{iid}/cancel", json={"order_no": "1"})
    assert r.status_code == 400 and "symbol" in r.json()["detail"]


# ── 순수 헬퍼: 시그니처 맞춤·결과 해석 ───────────────────────────────────────

class TestPlanCall:
    def test_빗썸은_market_과_side_를_bid_ask_로_받는다(self):
        from app.adapters.bithumb_adapter import BithumbAdapter

        fn = object.__new__(BithumbAdapter).cancel_order
        cand = build_candidates(asset_class="crypto", symbol="KRW-BTC", side="sell",
                                qty=None, price=None, org_branch_no=None)
        kwargs, missing = plan_call(fn, "B1", cand)
        assert kwargs == {"market": "KRW-BTC", "side": "ask"} and missing == []

    def test_코인원도_같다_업비트는_주문번호_하나(self):
        from app.adapters.coinone_adapter import CoinoneAdapter
        from app.adapters.upbit_adapter import UpbitAdapter

        cand = build_candidates(asset_class="crypto", symbol="BTC", side="buy",
                                qty=None, price=None, org_branch_no=None)
        k1, _ = plan_call(object.__new__(CoinoneAdapter).cancel_order, "C1", cand)
        assert k1 == {"market": "KRW-BTC", "side": "bid"}
        k2, m2 = plan_call(object.__new__(UpbitAdapter).cancel_order, "U1", cand)
        assert k2 == {} and m2 == []

    def test_한투_국내는_org_branch_no_를_받고_정정은_수량_가격(self):
        from app.adapters.hantu_broker import HantuBroker

        ad = object.__new__(HantuBroker)
        cand = build_candidates(asset_class="stock", symbol="005930", side="buy",
                                qty=7, price=69000, org_branch_no="06010")
        assert plan_call(ad.cancel_order, "1", cand)[0] == {"org_branch_no": "06010"}
        k, missing = plan_call(ad.modify_order, "1", cand)
        assert k == {"qty": 7, "price": 69000, "org_branch_no": "06010"} and missing == []

    def test_해외주식_취소는_종목과_잔량을_받는다(self):
        from app.adapters.kis_overseas_broker import KisOverseasBroker

        ad = object.__new__(KisOverseasBroker)
        cand = build_candidates(asset_class="us_stock", symbol="AAPL", side="sell",
                                qty=3, price=None, org_branch_no=None)
        k, missing = plan_call(ad.cancel_order, "1", cand)
        assert k == {"code": "AAPL", "qty": 3} and missing == []

    def test_필수_인자를_못_채우면_missing(self):
        from app.adapters.ccxt_adapter import CCXTAdapter

        cand = build_candidates(asset_class="futures", symbol=None, side=None,
                                qty=None, price=None, org_branch_no=None)
        assert plan_call(object.__new__(CCXTAdapter).cancel_order, "1", cand)[1] == ["symbol"]


class TestInterpret:
    def test_success_를_명시하지_않으면_실패다(self):
        assert interpret_result(SimpleNamespace(message="x")).ok is False
        assert interpret_result(None).ok is False

    def test_성공은_success_true_만(self):
        assert interpret_result(OrderResult(success=True, order_no="1")).ok is True
        assert interpret_result(SimpleNamespace(success="yes")).ok is False

    def test_ccxt_dict(self):
        assert interpret_result({"id": "1", "status": "canceled"}).ok is True
        assert interpret_result({"id": "1", "status": "open"}).ok is False
        assert interpret_result({"id": "1", "status": "canceled", "mock": True}).ok is False
        assert interpret_result({}).ok is False

    def test_원문의_URL_과_긴_토큰은_지운다(self):
        out = interpret_result(OrderResult(
            success=False, message="호출 실패 https://x.y/z?k=1 ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"))
        assert "https://" not in out.message and "ABCDEFGHIJ" not in out.message
        assert "호출 실패" in out.message

    def test_side_변환(self):
        assert to_crypto_side("buy") == "bid" and to_crypto_side("ASK") == "ask"
        assert to_crypto_side("") is None and to_crypto_side("x") is None
