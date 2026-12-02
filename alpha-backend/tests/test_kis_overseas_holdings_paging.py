# -*- coding: utf-8 -*-
"""KisOverseasBroker.get_holdings — 보유 목록의 쪽나눔(연속조회).

★왜 냈나(2026-10-04)★ 이 메서드는 커서(`CTX_AREA_FK200`/`NK200`)를 `""` 로만
보내고 `output1` **한 쪽만** 읽었다. 보유 종목이 많은 미국주식 계좌에서 ★2쪽이
조용히 빠져★ 고객 계좌 화면에 그 종목 줄이 아예 없었다 — 없는 줄로 보이는 보유는
⟪청산 못 한 포지션⟫ 이다. 국내(`HantuBroker.get_holdings`, `bc3e95473`)는 같은
구멍을 먼저 닫았고, 재시도(`fa0028588`)는 이미 얹혀 있었다.

★반환 규약은 한 글자도 바뀌지 않는다(§178)★ `None`=못 물었다 · `[]`=물어봤고
보유 없음. 쪽 상한을 넘으면 반쯤 읽은 목록을 ★버리고 `None`★ 이다 — 라우트가
그 `None` 을 `X-Holdings-Unreachable` 로 세어 화면이 「못 물어본 계좌가 N개」를
말한다(`175aad370`). 반쯤 읽은 목록을 주면 `get_holding_qty` 가 빠진 종목을
「0주」로 확정한다.
"""
import pytest
from unittest.mock import AsyncMock, MagicMock

from app.adapters.kis_overseas_broker import KisOverseasBroker

RATE_LIMITED = {"rt_cd": "1", "msg_cd": "EGW00201",
                "msg1": "초당 거래건수를 초과하였습니다."}


@pytest.fixture
def broker():
    b = KisOverseasBroker(is_mock=False)
    b.account_no = "1234567801"
    b.app_key = "k"
    b.app_secret = "s"
    b.token = "t"
    b._ensure = AsyncMock(return_value=True)
    b._headers = MagicMock(return_value={})
    return b


def _resp(payload, headers=None):
    r = MagicMock()
    r.json = MagicMock(return_value=payload)
    # 연속조회는 **응답 헤더**(`tr_cont`)로 다음 쪽 유무를 안다 — MagicMock 이
    # 자동으로 만드는 가짜 헤더가 '쪽이 더 있다'로 읽히지 않게 실제 dict 를 준다.
    r.headers = {} if headers is None else headers
    return r


def _row(sym="AAPL", qty="10"):
    return {"ovrs_pdno": sym, "ovrs_item_name": sym, "ovrs_cblc_qty": qty,
            "pchs_avg_pric": "100.5", "now_pric2": "190.25",
            "frcr_evlu_pfls_amt": "897.5", "ord_psbl_qty": qty}


def _wire(broker, pages):
    """쪽 목록을 차례로 돌려주는 대역 — 호출 파라미터·헤더를 모아 둔다."""
    calls: list = []
    seq = list(pages)

    async def _get(url, **kw):
        calls.append({"url": url, "params": dict(kw.get("params") or {}),
                      "headers": dict(kw.get("headers") or {})})
        payload, headers = seq[min(len(calls) - 1, len(seq) - 1)]
        return _resp(payload, headers)

    broker.client = MagicMock()
    broker.client.get = _get
    return calls


# ── ⑴ 2쪽이 조용히 빠지지 않는다 ────────────────────────────────────────

class TestPaging:
    @pytest.mark.asyncio
    async def test_두_쪽을_다_읽어_합쳐_준다(self, broker):
        calls = _wire(broker, [
            ({"rt_cd": "0", "output1": [_row("AAPL")],
              "ctx_area_fk200": "F1", "ctx_area_nk200": "N1"}, {"tr_cont": "F"}),
            ({"rt_cd": "0", "output1": [_row("TSLA")],
              "ctx_area_fk200": "", "ctx_area_nk200": ""}, {"tr_cont": "D"}),
        ])
        rows = await broker.get_holdings()
        assert [r["code"] for r in rows] == ["AAPL", "TSLA"], (
            "2쪽에 있는 보유가 고객 계좌 화면에서 사라졌다")
        assert len(calls) == 2

    @pytest.mark.asyncio
    async def test_둘째_쪽에_커서와_tr_cont_N_을_싣는다(self, broker):
        calls = _wire(broker, [
            ({"rt_cd": "0", "output1": [_row("AAPL")],
              "ctx_area_fk200": "F1", "ctx_area_nk200": "N1"}, {"tr_cont": "M"}),
            ({"rt_cd": "0", "output1": [], "ctx_area_fk200": "",
              "ctx_area_nk200": ""}, {"tr_cont": "D"}),
        ])
        await broker.get_holdings()
        assert calls[0]["params"]["CTX_AREA_FK200"] == ""
        assert calls[0]["params"]["CTX_AREA_NK200"] == ""
        assert "tr_cont" not in calls[0]["headers"], "첫 쪽은 종전과 한 글자도 같아야 한다"
        assert calls[1]["params"]["CTX_AREA_FK200"] == "F1"
        assert calls[1]["params"]["CTX_AREA_NK200"] == "N1"
        assert calls[1]["headers"]["tr_cont"] == "N"

    @pytest.mark.asyncio
    async def test_쪽이_하나면_호출_1회로_종전과_같다(self, broker):
        calls = _wire(broker, [
            ({"rt_cd": "0", "output1": [_row("AAPL")],
              "ctx_area_fk200": "", "ctx_area_nk200": ""}, {}),
        ])
        rows = await broker.get_holdings()
        assert [r["code"] for r in rows] == ["AAPL"]
        assert len(calls) == 1, "느려지면 안 된다"

    @pytest.mark.asyncio
    async def test_헤더가_없으면_커서_비공백을_계속으로_읽는다(self, broker):
        calls = _wire(broker, [
            ({"rt_cd": "0", "output1": [_row("AAPL")],
              "ctx_area_fk200": "F1", "ctx_area_nk200": "N1"}, {}),
            ({"rt_cd": "0", "output1": [_row("TSLA")],
              "ctx_area_fk200": "", "ctx_area_nk200": ""}, {}),
        ])
        rows = await broker.get_holdings()
        assert [r["code"] for r in rows] == ["AAPL", "TSLA"]
        assert len(calls) == 2

    @pytest.mark.asyncio
    async def test_주소와_TR_파라미터는_0글자_안_바뀐다(self, broker):
        calls = _wire(broker, [
            ({"rt_cd": "0", "output1": [], "ctx_area_nk200": ""}, {}),
        ])
        await broker.get_holdings()
        assert calls[0]["url"].endswith(
            "/uapi/overseas-stock/v1/trading/inquire-balance")
        p = calls[0]["params"]
        assert p["CANO"] == "12345678" and p["ACNT_PRDT_CD"] == "01"
        assert p["OVRS_EXCG_CD"] == "NASD" and p["TR_CRCY_CD"] == "USD"


# ── ⑵ 다 못 읽으면 「보유 없음」이 아니다 ───────────────────────────────

class TestIncomplete:
    @pytest.mark.asyncio
    async def test_쪽_상한을_넘으면_반쯤_읽은_목록을_버리고_None(self, broker):
        # 영원히 「쪽이 더 있다」고 말하는 TR
        calls = _wire(broker, [
            ({"rt_cd": "0", "output1": [_row("AAPL")],
              "ctx_area_fk200": "F", "ctx_area_nk200": "N"}, {"tr_cont": "M"}),
        ])
        rows = await broker.get_holdings()
        assert rows is None, (
            "반쯤 읽은 목록을 주면 화면이 ⟪이게 전부⟫ 로 읽고 "
            "`get_holding_qty` 가 빠진 종목을 「0주」로 확정한다")
        assert len(calls) == 10, "국내와 같은 쪽 상한(MAX_PAGES=10)"

    @pytest.mark.asyncio
    async def test_둘째_쪽이_거절되면_첫_쪽을_버리고_None(self, broker, monkeypatch):
        monkeypatch.setattr(KisOverseasBroker, "_retry_backoff",
                            staticmethod(lambda attempt: 0.0))
        _wire(broker, [
            ({"rt_cd": "0", "output1": [_row("AAPL")],
              "ctx_area_fk200": "F1", "ctx_area_nk200": "N1"}, {"tr_cont": "F"}),
            ({"rt_cd": "1", "msg_cd": "40570000",
              "msg1": "해외주식 권한이 없습니다."}, {}),
        ])
        assert await broker.get_holdings() is None


# ── ⑶ 쪽을 돌면서도 종전 규약·재시도는 그대로다 ─────────────────────────

class TestContractUnchanged:
    @pytest.mark.asyncio
    async def test_성공하고_보유가_없으면_빈_목록이다(self, broker):
        _wire(broker, [({"rt_cd": "0", "output1": [], "ctx_area_nk200": ""}, {})])
        assert await broker.get_holdings() == []

    @pytest.mark.asyncio
    async def test_거절은_종목_0줄이_아니라_None_이다(self, broker, monkeypatch):
        monkeypatch.setattr(KisOverseasBroker, "_retry_backoff",
                            staticmethod(lambda attempt: 0.0))
        _wire(broker, [({"rt_cd": "1", "msg_cd": "40570000",
                         "msg1": "계좌번호 오류"}, {})])
        assert await broker.get_holdings() is None

    @pytest.mark.asyncio
    async def test_한_쪽이_막히면_그_쪽을_다시_묻는다(self, broker, monkeypatch):
        monkeypatch.setattr(KisOverseasBroker, "_retry_backoff",
                            staticmethod(lambda attempt: 0.0))
        calls = _wire(broker, [
            (RATE_LIMITED, {}),
            ({"rt_cd": "0", "output1": [_row("AAPL")],
              "ctx_area_fk200": "", "ctx_area_nk200": ""}, {}),
        ])
        rows = await broker.get_holdings()
        assert [r["code"] for r in rows] == ["AAPL"], (
            "기다렸다 다시 물으면 성공하는 거절인데 종목 줄이 사라졌다")
        assert len(calls) == 2

    @pytest.mark.asyncio
    async def test_둘째_쪽이_막혀도_그_쪽을_다시_묻는다(self, broker, monkeypatch):
        monkeypatch.setattr(KisOverseasBroker, "_retry_backoff",
                            staticmethod(lambda attempt: 0.0))
        calls = _wire(broker, [
            ({"rt_cd": "0", "output1": [_row("AAPL")],
              "ctx_area_fk200": "F1", "ctx_area_nk200": "N1"}, {"tr_cont": "F"}),
            (RATE_LIMITED, {}),
            ({"rt_cd": "0", "output1": [_row("TSLA")],
              "ctx_area_fk200": "", "ctx_area_nk200": ""}, {"tr_cont": "D"}),
        ])
        rows = await broker.get_holdings()
        assert [r["code"] for r in rows] == ["AAPL", "TSLA"]
        assert len(calls) == 3

    @pytest.mark.asyncio
    async def test_네트워크_예외는_종전대로_올려_보낸다(self, broker):
        broker.client = MagicMock()
        broker.client.get = AsyncMock(side_effect=RuntimeError("boom"))
        with pytest.raises(RuntimeError):
            await broker.get_holdings()

    @pytest.mark.asyncio
    async def test_싣는_칸은_한_글자도_안_바뀐다(self, broker):
        _wire(broker, [({"rt_cd": "0", "output1": [_row("AAPL", "7")],
                         "ctx_area_nk200": ""}, {})])
        rows = await broker.get_holdings()
        r = rows[0]
        assert r["symbol"] == "AAPL" and r["code"] == "AAPL"
        assert r["quantity"] == 7.0 and r["qty"] == 7.0
        assert r["avg_price"] == 100.5 and r["current_price"] == 190.25
        assert r["pnl"] == 897.5 and r["available"] == 7.0

    @pytest.mark.asyncio
    async def test_주문가능수량을_못_읽으면_키를_아예_안_만든다(self, broker):
        row = _row("AAPL")
        row.pop("ord_psbl_qty")
        _wire(broker, [({"rt_cd": "0", "output1": [row],
                         "ctx_area_nk200": ""}, {})])
        rows = await broker.get_holdings()
        assert "available" not in rows[0], (
            "0 으로 채우면 「팔 것이 없다」, qty 로 채우면 「전량 팔 수 있다」는 거짓이다")

    @pytest.mark.asyncio
    async def test_수량_0인_줄은_쪽마다_걸러진다(self, broker):
        _wire(broker, [
            ({"rt_cd": "0", "output1": [_row("AAPL", "0"), _row("TSLA", "3")],
              "ctx_area_fk200": "F1", "ctx_area_nk200": "N1"}, {"tr_cont": "F"}),
            ({"rt_cd": "0", "output1": [_row("MSFT", "0")],
              "ctx_area_nk200": ""}, {"tr_cont": "D"}),
        ])
        rows = await broker.get_holdings()
        assert [r["code"] for r in rows] == ["TSLA"]
