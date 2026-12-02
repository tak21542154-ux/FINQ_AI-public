# -*- coding: utf-8 -*-
"""KisOverseasBroker.get_open_orders — 「초당 거래건수」 재시도 + 쪽나눔.

★왜 냈나(2026-10-04)★ 이 메서드는 `self.client.get` 을 ★한 번★ 던지고 끝이었다.

⑴ KIS 의 「원장에서 허용 가능한 초당 거래건수를 초과하였습니다」 거절은 200 +
  `rt_cd=1` 로 온다. 그러면 바로 아래 `rt_cd` 검사가 RuntimeError 로 올리고,
  라우트(`instances.py` 의 `us_stock` 갈래)가 `items: null` + 사유로 적어 보내
  고객은 「정정/취소」 화면에서 ★걸어 둔 주문을 한 줄도 못 봤다★. 기다렸다 다시
  물으면 그대로 성공하는 거절이다(국내는 `052bf6b0b` 에서 닫았다).
⑵ 커서(`CTX_AREA_FK200`/`NK200`)를 `""` 로만 보내고 `output` ★한 쪽만★ 읽었다.
  이 TR 은 `get_order_fills` 와 같은 `TTTS3035R` 이라 같은 쪽나눔을 받는다 —
  걸어 둔 주문이 많은 계좌에서 ★2쪽이 조용히 빠져★ 고객 화면의 줄 수가 줄었다.
  없다고 읽은 고객이 한 번 더 내면 ★실자금 이중주문★ 이다.

★반환 규약은 한 글자도 바뀌지 않는다★ 성공+없음 `[]` · 실패는 ★예외★ (라우트가
`items: null` + 사유로 가른다 — `[]` 와 뭉치면 「걸린 주문이 없습니다」가 된다).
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


def _row(odno="U1", **kw):
    row = {"odno": odno, "pdno": "AAPL", "sll_buy_dvsn_cd": "02",
           "ft_ord_qty": "10", "ft_ccld_qty": "0", "nccs_qty": "10",
           "ft_ord_unpr3": "190.5", "ord_dt": "20261004", "ord_tmd": "233012",
           "prcs_stat_name": "접수"}
    row.update(kw)
    return row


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


# ── ⑴ 「초당 거래건수」는 조회 실패가 아니다 ─────────────────────────────

class TestRateLimitRetry:
    @pytest.mark.asyncio
    async def test_한_번_막혀도_다시_물어_목록을_준다(self, broker, monkeypatch):
        monkeypatch.setattr(KisOverseasBroker, "_retry_backoff",
                            staticmethod(lambda attempt: 0.0))
        calls = _wire(broker, [(RATE_LIMITED, {}),
                               ({"rt_cd": "0", "output": [_row()]}, {})])
        rows = await broker.get_open_orders()
        assert [r["odno"] for r in rows] == ["U1"], (
            "기다렸다 다시 물으면 성공하는 거절인데 고객 화면이 비었다")
        assert len(calls) == 2

    @pytest.mark.asyncio
    async def test_세_번까지_막히면_종전과_같은_사유로_올린다(self, broker, monkeypatch):
        monkeypatch.setattr(KisOverseasBroker, "_retry_backoff",
                            staticmethod(lambda attempt: 0.0))
        calls = _wire(broker, [(RATE_LIMITED, {})])
        with pytest.raises(RuntimeError) as e:
            await broker.get_open_orders()
        assert "초당 거래건수" in str(e.value), "사유 문구는 종전 그대로여야 한다"
        assert len(calls) == 3, "주문·조회 경로와 같은 3회여야 한다"

    @pytest.mark.asyncio
    async def test_rate_limit_이_아닌_거절은_다시_묻지_않는다(self, broker):
        """답이 같고 한도만 더 먹는다 — 그리고 느려지면 안 된다."""
        calls = _wire(broker, [({"rt_cd": "1", "msg1": "조회 권한 없음"}, {})])
        with pytest.raises(RuntimeError) as e:
            await broker.get_open_orders()
        assert "조회 권한 없음" in str(e.value)
        assert len(calls) == 1

    @pytest.mark.asyncio
    async def test_막히지_않은_회는_호출_1회로_종전과_같다(self, broker):
        calls = _wire(broker, [({"rt_cd": "0", "output": [_row()]}, {})])
        assert len(await broker.get_open_orders()) == 1
        assert len(calls) == 1


# ── ⑵ 쪽나눔 ────────────────────────────────────────────────────────────

class TestPagination:
    @pytest.mark.asyncio
    async def test_두_쪽을_모아_준다(self, broker):
        calls = _wire(broker, [
            ({"rt_cd": "0", "output": [_row("U1")],
              "ctx_area_fk200": "F1", "ctx_area_nk200": "N1"}, {"tr_cont": "M"}),
            ({"rt_cd": "0", "output": [_row("U2")]}, {"tr_cont": "D"}),
        ])
        rows = await broker.get_open_orders()
        assert [r["odno"] for r in rows] == ["U1", "U2"], (
            "2쪽이 빠지면 걸어 둔 주문이 화면에서 사라진다 — 한 번 더 내면 이중주문이다")
        assert len(calls) == 2

    @pytest.mark.asyncio
    async def test_첫_쪽은_커서가_공백이고_tr_cont_헤더가_없다(self, broker):
        calls = _wire(broker, [({"rt_cd": "0", "output": []}, {})])
        await broker.get_open_orders()
        assert calls[0]["params"]["CTX_AREA_FK200"] == ""
        assert calls[0]["params"]["CTX_AREA_NK200"] == ""
        assert "tr_cont" not in calls[0]["headers"], "첫 요청의 tr_cont 는 공백이다"

    @pytest.mark.asyncio
    async def test_둘째_쪽은_받은_커서와_tr_cont_N_으로_묻는다(self, broker):
        calls = _wire(broker, [
            ({"rt_cd": "0", "output": [_row("U1")],
              "ctx_area_fk200": "F1", "ctx_area_nk200": "N1"}, {"tr_cont": "F"}),
            ({"rt_cd": "0", "output": []}, {"tr_cont": "E"}),
        ])
        await broker.get_open_orders()
        assert calls[1]["params"]["CTX_AREA_FK200"] == "F1"
        assert calls[1]["params"]["CTX_AREA_NK200"] == "N1"
        assert calls[1]["headers"].get("tr_cont") == "N"

    @pytest.mark.asyncio
    async def test_헤더가_없으면_커서_비공백을_계속으로_본다(self, broker):
        """해외 TR 의 연속조회를 실응답으로 못 봤다 — 해외 체결조회와 같은 판정이다."""
        calls = _wire(broker, [
            ({"rt_cd": "0", "output": [_row("U1")], "ctx_area_nk200": "N1"}, {}),
            ({"rt_cd": "0", "output": [_row("U2")]}, {}),
        ])
        rows = await broker.get_open_orders()
        assert [r["odno"] for r in rows] == ["U1", "U2"]
        assert len(calls) == 2

    @pytest.mark.asyncio
    async def test_커서가_비어_오면_호출_1회로_멈춘다(self, broker):
        calls = _wire(broker, [({"rt_cd": "0", "output": [_row()],
                                 "ctx_area_nk200": ""}, {})])
        await broker.get_open_orders()
        assert len(calls) == 1, "쪽이 하나인 계좌는 고침 전과 한 글자도 같아야 한다"

    @pytest.mark.asyncio
    async def test_둘째_쪽이_막히면_그_쪽을_다시_묻는다(self, broker, monkeypatch):
        monkeypatch.setattr(KisOverseasBroker, "_retry_backoff",
                            staticmethod(lambda attempt: 0.0))
        calls = _wire(broker, [
            ({"rt_cd": "0", "output": [_row("U1")], "ctx_area_nk200": "N1"},
             {"tr_cont": "M"}),
            (RATE_LIMITED, {}),
            ({"rt_cd": "0", "output": [_row("U2")]}, {"tr_cont": "D"}),
        ])
        rows = await broker.get_open_orders()
        assert [r["odno"] for r in rows] == ["U1", "U2"]
        assert len(calls) == 3

    @pytest.mark.asyncio
    async def test_쪽_상한에_걸리면_모은_것을_버리고_올려_보낸다(self, broker):
        """★`[]` 도 «모은 것»도 돌려주지 않는다★ 고객이 ⟪전부⟫ 로 읽으면 이중주문이다."""
        calls = _wire(broker, [({"rt_cd": "0", "output": [_row()],
                                 "ctx_area_nk200": "N1"}, {"tr_cont": "M"})])
        with pytest.raises(RuntimeError) as e:
            await broker.get_open_orders()
        assert "다 읽지 못했습니다" in str(e.value)
        assert len(calls) == 10, "국내와 같은 MAX_PAGES=10 이어야 한다"

    @pytest.mark.asyncio
    async def test_둘째_쪽의_거절은_모은_것을_버리고_올려_보낸다(self, broker):
        calls = _wire(broker, [
            ({"rt_cd": "0", "output": [_row("U1")], "ctx_area_nk200": "N1"},
             {"tr_cont": "M"}),
            ({"rt_cd": "1", "msg1": "조회 권한 없음"}, {}),
        ])
        with pytest.raises(RuntimeError):
            await broker.get_open_orders()
        assert len(calls) == 2


# ── 반환 규약·보내는 요청은 바뀌지 않았다 ───────────────────────────────

class TestContractUnchanged:
    @pytest.mark.asyncio
    async def test_성공_더하기_없음은_빈_목록이다(self, broker):
        _wire(broker, [({"rt_cd": "0", "output": []}, {})])
        assert await broker.get_open_orders() == []

    @pytest.mark.asyncio
    async def test_미체결만_묻고_주소와_TR_이_그대로다(self, broker):
        calls = _wire(broker, [({"rt_cd": "0", "output": []}, {})])
        await broker.get_open_orders()
        assert calls[0]["url"].endswith("/uapi/overseas-stock/v1/trading/inquire-ccnl")
        assert calls[0]["params"]["CCLD_NCCS_DVSN"] == "02"
        assert calls[0]["params"]["OVRS_EXCG_CD"] == "%"
        assert calls[0]["params"]["SLL_BUY_DVSN"] == "00"
        assert broker._headers.call_args[0][0] == "TTTS3035R"

    @pytest.mark.asyncio
    async def test_모의는_모의_TR_그대로다(self, broker):
        broker.is_mock = True
        _wire(broker, [({"rt_cd": "0", "output": []}, {})])
        await broker.get_open_orders()
        assert broker._headers.call_args[0][0] == "VTTS3035R"

    @pytest.mark.asyncio
    async def test_토큰이_없으면_GET_0회에_예외다(self, broker):
        broker._ensure = AsyncMock(return_value=False)
        calls = _wire(broker, [({"rt_cd": "0", "output": []}, {})])
        with pytest.raises(RuntimeError):
            await broker.get_open_orders()
        assert len(calls) == 0

    @pytest.mark.asyncio
    async def test_네트워크_예외는_종전대로_올려_보낸다(self, broker):
        broker.client = MagicMock()
        broker.client.get = AsyncMock(side_effect=OSError("boom"))
        with pytest.raises(OSError):
            await broker.get_open_orders()
