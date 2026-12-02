"""
test_holdings_none_is_unreachable.py — 「보유를 못 물었다」가 「보유가 없다」로
흐르지 않는 것을 고정한다(조각 ᵈʳᵛ-ᵏⁱˢᵒᵛˢʰᵒˡᵈ · 2026-10-04).

★왜 냈나 — 근거는 전부 소스다(§178)★
어댑터는 조회 실패를 `None`, 「조회 성공 + 미보유 확정」을 `[]` 로 **구분해서**
말한다(`HantuBroker.get_holdings` docstring). 그 구분이 중요한 까닭은 `[]` 가
「보유 0주 확정」으로 쓰이기 때문이다 — `get_holding_qty` 가 `[]` 에서 `0` 을
돌려주고, 그 0 이 체결 미확정 판단의 근거가 된다.

그런데 두 자리가 그 구분을 흘리고 있었다 ::
 ⑴ `/api/account/holdings` 의 `for row in rows or []` 가 `None` 을 **빈 목록과
   똑같이** 읽어 `X-Holdings-Unreachable` 을 한 건도 세지 않았다. 응답은 200 +
   보유 0건이고 헤더도 없어서, 폰 계좌 탭은 그 0건을 **전부**로 읽고
   「아직 체결된 종목이 없습니다」라고 단정했다.
 ⑵ `KisOverseasBroker.get_holdings` 는 `rt_cd` 를 아예 보지 않아 거절에서 `[]` 를
   냈다 — 미국주식 종목 줄이 통째로 사라지고 예수금 줄만 남아 「다 팔렸다」로
   읽혔다. 자매 메서드 `get_balance` 는 같은 응답의 `rt_cd` 를 보고 예외를
   올리고 있었다(`d9a572f03`) — 한 번의 거절을 두 메서드가 다르게 말했다.
"""

import pytest
from unittest.mock import AsyncMock, MagicMock, patch
from fastapi.testclient import TestClient

from app.api.routes.account import HOLDINGS_UNREACHABLE_HEADER


# ───────────────────────── 라우트 쪽 ─────────────────────────

def _instance(inst_id=7, name="미국주식", is_mock=False):
    i = MagicMock()
    i.id = inst_id
    i.name = name
    i.is_mock = is_mock
    i.asset_class = "us_stock"
    return i


def _runtime_returning(rows):
    rt = MagicMock()

    async def _get_holdings():
        return rows

    rt.broker.get_holdings = _get_holdings
    return rt


@pytest.fixture
def mock_user():
    u = MagicMock()
    u.id = 1
    u.email = "test@alphasystem.kr"
    u.is_active = True
    return u


@pytest.fixture
def client(mock_user):
    from main import app
    from app.api.deps import get_current_user
    from app.db.database import get_db

    db = MagicMock()
    app.dependency_overrides[get_current_user] = lambda: mock_user
    app.dependency_overrides[get_db] = lambda: db
    with TestClient(app) as c:
        c._db = db
        yield c
    app.dependency_overrides.clear()


def _wire(db, instances):
    """라우트가 Account/Holding/TradingInstance 셋을 차례로 묻는다 —
    DB 누적 보유는 0건으로 두어 **인스턴스 쪽만** 본다."""
    from app.models.models import Account, Holding, TradingInstance

    def _query(model):
        q = MagicMock()
        if model is Account:
            q.filter.return_value.first.return_value = None
        elif model is Holding:
            q.filter.return_value.all.return_value = []
        elif model is TradingInstance:
            q.filter.return_value.all.return_value = instances
        return q

    db.query.side_effect = _query


class TestRouteCountsNoneAsUnreachable:
    def test_none_is_counted_as_unreachable(self, client):
        """★`None` 은 「못 물었다」로 센다★ 종전에는 아무 말 없이 0건이었다."""
        _wire(client._db, [_instance()])
        with patch("app.services.instance_manager.instance_manager._runtime",
                   {7: _runtime_returning(None)}):
            r = client.get("/api/account/holdings")
        assert r.status_code == 200
        assert r.json() == []
        assert r.headers.get(HOLDINGS_UNREACHABLE_HEADER) == "1"

    def test_empty_list_says_nothing(self, client):
        """★`[]` 는 한 자도 안 바뀐다★ 「물어봤고 보유가 없다」는 헤더를 안 붙인다."""
        _wire(client._db, [_instance()])
        with patch("app.services.instance_manager.instance_manager._runtime",
                   {7: _runtime_returning([])}):
            r = client.get("/api/account/holdings")
        assert r.status_code == 200
        assert r.json() == []
        assert HOLDINGS_UNREACHABLE_HEADER not in r.headers

    def test_rows_still_come_through(self, client):
        """보유가 있는 회는 종전과 똑같다 — 줄이 서고 헤더가 없다."""
        _wire(client._db, [_instance()])
        rows = [{"code": "AAPL", "name": "Apple", "qty": 10,
                 "avg_price": 180.0, "cur_price": 190.0}]
        with patch("app.services.instance_manager.instance_manager._runtime",
                   {7: _runtime_returning(rows)}):
            r = client.get("/api/account/holdings")
        assert r.status_code == 200
        body = r.json()
        assert len(body) == 1 and body[0]["stock_code"] == "AAPL"
        assert HOLDINGS_UNREACHABLE_HEADER not in r.headers

    def test_one_account_unreachable_does_not_hide_the_other(self, client):
        """★한 계좌를 못 물어도 다른 계좌 보유는 그대로 선다★ 그리고 그 사실을 말한다."""
        _wire(client._db, [_instance(7, "미국주식"), _instance(9, "국내주식")])
        runtimes = {
            7: _runtime_returning(None),
            9: _runtime_returning([{"code": "005930", "name": "삼성전자", "qty": 5,
                                    "avg_price": 74000.0, "cur_price": 75000.0}]),
        }
        with patch("app.services.instance_manager.instance_manager._runtime", runtimes):
            r = client.get("/api/account/holdings")
        assert r.status_code == 200
        body = r.json()
        assert len(body) == 1 and body[0]["stock_code"] == "005930"
        assert r.headers.get(HOLDINGS_UNREACHABLE_HEADER) == "1"

    def test_exception_path_unchanged(self, client):
        """★종전 `except` 경로는 0줄 안 바뀐다★ 터진 계좌도 여전히 1건으로 센다."""
        _wire(client._db, [_instance()])
        rt = MagicMock()
        rt.broker.get_holdings = AsyncMock(side_effect=RuntimeError("KIS 잔고 조회 실패"))
        with patch("app.services.instance_manager.instance_manager._runtime", {7: rt}):
            r = client.get("/api/account/holdings")
        assert r.status_code == 200
        assert r.headers.get(HOLDINGS_UNREACHABLE_HEADER) == "1"


# ───────────────────────── 어댑터 쪽 ─────────────────────────

def _overseas(payload):
    from app.adapters.kis_overseas_broker import KisOverseasBroker

    b = KisOverseasBroker(is_mock=True)
    b.app_key, b.app_secret, b.token = "k", "s", "t"
    b.account_no = "1234567801"
    res = MagicMock()
    res.json.return_value = payload
    b.client = MagicMock()
    b.client.get = AsyncMock(return_value=res)
    b._ensure = AsyncMock(return_value=True)
    return b


class TestOverseasHoldingsContract:
    @pytest.mark.asyncio
    async def test_rejection_is_none(self):
        """거절은 `None`(판단 불가)이다 — 종전에는 `[]`(미보유 확정)였다."""
        b = _overseas({"rt_cd": "1", "msg_cd": "40910000", "msg1": "계좌번호 오류"})
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_missing_rt_cd_is_not_read_as_success(self):
        """`rt_cd` 가 아예 없는 답을 성공으로 읽지 않는다(잔고와 같은 판정)."""
        b = _overseas({"msg1": "본문이 비었다"})
        assert await b.get_holdings() is None

    @pytest.mark.asyncio
    async def test_success_without_rows_is_empty_list(self):
        """★`rt_cd` 가 0 인데 행이 없으면 `[]` 가 맞다★ 「조회 성공 + 미보유」다."""
        b = _overseas({"rt_cd": "0", "output1": []})
        assert await b.get_holdings() == []

    @pytest.mark.asyncio
    async def test_success_rows_unchanged(self):
        """성공한 회의 줄은 한 칸도 안 바뀐다."""
        b = _overseas({"rt_cd": "0", "output1": [{
            "ovrs_pdno": "AAPL", "ovrs_item_name": "APPLE INC",
            "ovrs_cblc_qty": "10", "pchs_avg_pric": "180.5",
            "now_pric2": "190.25", "frcr_evlu_pfls_amt": "97.5",
        }]})
        rows = await b.get_holdings()
        assert len(rows) == 1
        assert rows[0]["symbol"] == "AAPL" and rows[0]["code"] == "AAPL"
        assert rows[0]["quantity"] == 10
        assert rows[0]["avg_price"] == 180.5
        assert rows[0]["current_price"] == 190.25
        assert rows[0]["pnl"] == 97.5

    @pytest.mark.asyncio
    async def test_row_carries_both_quantity_names(self):
        """★`qty` 와 `quantity` 를 함께 싣는다★ 둘 다 읽는 자리가 있다.

        `quantity` — `/api/account/holdings` 의 후보키(종전부터 읽던 이름).
        `qty` — 상속받은 `get_holding_qty` 가 `h["qty"]` 로 **대괄호로** 읽는다
        (`hantu_broker.py`). 이 키가 없던 동안 그 자리는 `KeyError` 로 터졌고,
        엔진이 `except` 로 삼켜서 미국주식은 체결 교차확인을 못 받았다.
        """
        b = _overseas({"rt_cd": "0", "output1": [{
            "ovrs_pdno": "AAPL", "ovrs_cblc_qty": "10",
        }]})
        row = (await b.get_holdings())[0]
        assert row["qty"] == 10
        assert row["quantity"] == 10

    @pytest.mark.asyncio
    async def test_holding_qty_says_dont_know_not_zero(self):
        """★상속받은 `get_holding_qty` 가 「0주」가 아니라 `None` 을 돌려준다★

        이 자리가 `0` 을 돌려주면 체결 교차확인이 「안 샀다」로 확정하게 된다 —
        실자금 경로에 닿는 거짓이다(§178).
        """
        b = _overseas({"rt_cd": "1", "msg1": "해외주식 권한이 없습니다."})
        assert await b.get_holding_qty("AAPL") is None

    @pytest.mark.asyncio
    async def test_holding_qty_zero_only_when_really_not_held(self):
        """조회가 성공하고 그 종목이 없으면 종전처럼 `0`(미보유 확정)이다."""
        b = _overseas({"rt_cd": "0", "output1": [{
            "ovrs_pdno": "TSLA", "ovrs_cblc_qty": "3",
        }]})
        assert await b.get_holding_qty("AAPL") == 0
        assert await b.get_holding_qty("TSLA") == 3

    @pytest.mark.asyncio
    async def test_request_shape_unchanged(self):
        """보내는 요청은 0글자 안 바뀐다 — 주소·TR·파라미터 그대로."""
        b = _overseas({"rt_cd": "0", "output1": []})
        await b.get_holdings()
        args, kwargs = b.client.get.await_args
        url = args[0] if args else kwargs.get("url")
        assert url.endswith("/uapi/overseas-stock/v1/trading/inquire-balance")
        assert kwargs["headers"]["tr_id"] == "VTTS3012R"
        assert kwargs["params"]["OVRS_EXCG_CD"] == "NASD"
        assert kwargs["params"]["TR_CRCY_CD"] == "USD"
        assert kwargs["params"]["CTX_AREA_NK200"] == ""
