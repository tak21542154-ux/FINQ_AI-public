"""KisOverseasBroker.get_order_fills — 해외주식 체결 대사 단위 테스트.

★이 오버라이드가 왜 중요한가★ KisOverseasBroker 는 HantuBroker 를 상속한다.
get_order_fills 를 정의하지 않으면 **국내 체결조회(TTTC8001R, /domestic-stock/)** 가
해외 주문번호로 호출되고, 국내 TR 에 해외 주문이 있을 리 없어 해외 주문은 영원히
'미확정'으로 남는다. 그래서 '상속본이 아닌 자체 구현인지'까지 테스트로 못박는다.

라이브 검증은 미장(23:30~06:00 KST) + 실키가 필요해 별도다 — 여기서는 응답 파싱과
실패 처리 규약만 검증한다.
"""
import pytest
from unittest.mock import AsyncMock, MagicMock, patch

from app.adapters.kis_overseas_broker import KisOverseasBroker


# ── fixture ───────────────────────────────────────────────────────────

@pytest.fixture
def broker():
    b = KisOverseasBroker(is_mock=True)
    b.account_no = "1234567801"
    b.app_key = "k"
    b.app_secret = "s"
    b.token = "t"
    return b


def _resp(payload, headers=None):
    r = MagicMock()
    r.json = MagicMock(return_value=payload)
    # 연속조회는 **응답 헤더**(`tr_cont`)로 다음 쪽 유무를 안다 — MagicMock 이
    # 자동으로 만들어 주는 가짜 헤더가 '쪽이 더 있다'로 읽히지 않게 실제 dict 를 준다.
    r.headers = {} if headers is None else headers
    return r


def _wire(broker, payload=None, exc=None):
    """_ensure/헤더를 우회하고 client.get 만 대역으로 바꾼다."""
    broker._ensure = AsyncMock(return_value=True)
    broker._headers = MagicMock(return_value={})
    broker.client = MagicMock()
    broker.client.get = AsyncMock(
        side_effect=exc if exc else None,
        return_value=None if exc else _resp(payload),
    )
    return broker


# ── 상속본이 아니라 자체 구현이어야 한다 ────────────────────────────────

class TestOverridesDomestic:
    def test_is_own_implementation_not_inherited(self):
        from app.adapters.hantu_broker import HantuBroker
        assert "get_order_fills" in KisOverseasBroker.__dict__, (
            "해외 어댑터가 국내 체결조회를 물려받고 있다 — 해외 주문이 영원히 미확정으로 남는다"
        )
        assert (KisOverseasBroker.get_order_fills
                is not HantuBroker.get_order_fills)

    @pytest.mark.asyncio
    async def test_calls_overseas_endpoint_not_domestic(self, broker):
        _wire(broker, {"output": []})
        await broker.get_order_fills("123", "20260824")
        url = broker.client.get.await_args.args[0]
        assert "/overseas-stock/" in url
        assert "/domestic-stock/" not in url
        assert url.endswith("/trading/inquire-ccnl")

    @pytest.mark.asyncio
    async def test_mock_uses_v_prefixed_tr(self, broker):
        """모의계좌는 VTTS3035R — 실전 TR 로 모의서버를 때리면 응답이 안 온다."""
        _wire(broker, {"output": []})
        await broker.get_order_fills("123", "20260824")
        broker._headers.assert_called_with("VTTS3035R")

    @pytest.mark.asyncio
    async def test_real_uses_t_prefixed_tr(self, broker):
        broker.is_mock = False
        _wire(broker, {"output": []})
        await broker.get_order_fills("123", "20260824")
        broker._headers.assert_called_with("TTTS3035R")


# ── 응답 파싱 ─────────────────────────────────────────────────────────

class TestParsing:
    @pytest.mark.asyncio
    async def test_full_fill(self, broker):
        _wire(broker, {"output": [
            {"odno": "0000012345", "ft_ord_qty": "10", "ft_ccld_qty": "10",
             "ft_ccld_unpr3": "231.45", "prcs_stat_name": "완료"},
        ]})
        got = await broker.get_order_fills("12345", "20260824")
        assert got["found"] is True
        assert got["filled_qty"] == 10
        assert got["order_qty"] == 10
        assert got["filled_price"] == pytest.approx(231.45)

    @pytest.mark.asyncio
    async def test_partial_fill_reported_as_is(self, broker):
        """부분체결을 전량으로 부풀리지 않는다 — 판단은 호출부가 한다."""
        _wire(broker, {"output": [
            {"odno": "12345", "ft_ord_qty": "10", "ft_ccld_qty": "3",
             "ft_ccld_unpr3": "230.00"},
        ]})
        got = await broker.get_order_fills("12345", "20260824")
        assert got["filled_qty"] == 3
        assert got["order_qty"] == 10

    @pytest.mark.asyncio
    async def test_accepted_but_unfilled(self, broker):
        """접수만 되고 체결 0 — 미체결 지정가는 정상 상황."""
        _wire(broker, {"output": [
            {"odno": "12345", "ft_ord_qty": "10", "ft_ccld_qty": "0"},
        ]})
        got = await broker.get_order_fills("12345", "20260824")
        assert got["found"] is True
        assert got["filled_qty"] == 0

    @pytest.mark.asyncio
    async def test_zero_padded_order_no_matches(self, broker):
        """KIS 는 주문번호를 0 으로 채워 돌려주기도 한다."""
        _wire(broker, {"output": [{"odno": "0000012345", "ft_ccld_qty": "1",
                                   "ft_ord_qty": "1"}]})
        assert (await broker.get_order_fills("12345", "20260824"))["found"] is True

    @pytest.mark.asyncio
    async def test_alternate_field_names(self, broker):
        """실전/모의 응답 필드명이 달라도 읽어낸다."""
        _wire(broker, {"output": [
            {"odno": "12345", "ord_qty": "5", "ccld_qty": "5", "ccld_unpr": "99.5"},
        ]})
        got = await broker.get_order_fills("12345", "20260824")
        assert got["filled_qty"] == 5
        assert got["filled_price"] == pytest.approx(99.5)


# ── 실패 규약 (§178: 실패는 '체결 안 됨'이 아니라 '모름') ─────────────

class TestFailureContract:
    @pytest.mark.asyncio
    async def test_other_order_no_not_matched(self, broker):
        _wire(broker, {"output": [{"odno": "99999", "ft_ccld_qty": "10"}]})
        got = await broker.get_order_fills("12345", "20260824")
        assert got["found"] is False
        assert got["filled_qty"] == 0

    @pytest.mark.asyncio
    async def test_http_error_returns_not_found(self, broker):
        _wire(broker, exc=RuntimeError("연결 끊김"))
        got = await broker.get_order_fills("12345", "20260824")
        assert got["found"] is False
        assert got["status_name"] == "조회 실패"

    @pytest.mark.asyncio
    async def test_token_failure_returns_not_found(self, broker):
        broker._ensure = AsyncMock(return_value=False)
        got = await broker.get_order_fills("12345", "20260824")
        assert got["found"] is False
        assert got["status_name"] == "토큰 발급 실패"

    @pytest.mark.asyncio
    async def test_empty_output_returns_not_found(self, broker):
        _wire(broker, {"output": [], "msg1": "조회할 자료가 없습니다"})
        got = await broker.get_order_fills("12345", "20260824")
        assert got["found"] is False
        assert got["status_name"] == "조회할 자료가 없습니다"


# ── 보유목록(get_holdings) — 조각 ㋿¹⁹³′ᵃ³‴¹ᵃ·ᵇ ─────────────────────────

@pytest.mark.asyncio
async def test_holdings_carry_code_so_account_route_keeps_them(broker):
    """★미국주식 보유가 계좌 화면에서 통째로 버려지던 것을 막는다(조각 ㋿¹⁹³′ᵃ³‴¹ᵇ)★

    `/api/account/holdings` 는 종목코드를 `code`·`stock_code`·`shcode` 에서만 찾고
    (`app/api/routes/account.py:391`) 못 찾으면 `if not code: continue` 로 버린다.
    이 어댑터는 `symbol` 하나만 실어서 **미국주식 보유가 화면에 닿은 적이 없다.**
    `symbol` 은 그대로 둔다 — 이 이름을 읽는 기존 호출부가 한 자도 안 바뀐다.
    """
    # ★`rt_cd` 를 실어 둔다★ 2026-10-04 부터 `get_holdings` 는 성공을 `rt_cd` 로
    # 확인한다(거절을 「종목 0줄」로 말하지 않기 위해 — `None` 이 판단 불가다).
    # 실제 KIS 성공 응답에는 늘 `rt_cd='0'` 이 있다.
    _wire(broker, {"rt_cd": "0", "output1": [
        {"ovrs_pdno": "AAPL", "ovrs_item_name": "APPLE INC", "ovrs_cblc_qty": "7",
         "pchs_avg_pric": "190.5", "now_pric2": "201.25",
         "frcr_evlu_pfls_amt": "75.25", "ord_psbl_qty": "3"},
    ]})
    rows = await broker.get_holdings()
    assert len(rows) == 1
    r = rows[0]
    assert r["code"] == "AAPL"
    assert r["symbol"] == "AAPL", "기존 이름을 없애면 옛 호출부가 깨진다"
    # 종전 칸은 값이 한 자도 안 바뀐다.
    assert r["name"] == "APPLE INC"
    assert r["quantity"] == 7.0
    assert r["avg_price"] == 190.5
    assert r["current_price"] == 201.25
    assert r["pnl"] == 75.25
    # 주문가능수량(조각 ㋿¹⁹³′ᵃ³‴¹ᵃ) — 총 보유와 다른 칸이다.
    assert r["available"] == 3.0


@pytest.mark.asyncio
async def test_holdings_orderable_absent_is_not_invented(broker):
    """★주문가능수량을 못 읽으면 키를 아예 안 만든다(§178)★

    0 으로 채우면 「팔 것이 없다」, 총 보유로 채우면 「전량 팔 수 있다」는 거짓이 된다.
    키가 없으면 라우트의 `_orderable_or_none` 이 `None` 을 내고 화면은 종전 그대로다.
    """
    _wire(broker, {"rt_cd": "0", "output1": [
        # 그 칸이 아예 없는 응답
        {"ovrs_pdno": "MSFT", "ovrs_item_name": "MICROSOFT", "ovrs_cblc_qty": "2",
         "pchs_avg_pric": "400", "now_pric2": "410", "frcr_evlu_pfls_amt": "20"},
        # 숫자가 아닌 값
        {"ovrs_pdno": "TSLA", "ovrs_item_name": "TESLA", "ovrs_cblc_qty": "1",
         "pchs_avg_pric": "250", "now_pric2": "255", "frcr_evlu_pfls_amt": "5",
         "ord_psbl_qty": ""},
    ]})
    rows = {r["code"]: r for r in await broker.get_holdings()}
    assert "available" not in rows["MSFT"], "안 준 칸을 지어냈다"
    assert "available" not in rows["TSLA"], "숫자가 아닌 값을 읽었다"


# ── 「초당 거래건수」 거절에 다시 묻는가 (조각 ᵏⁱˢᵒᵛᶠⁱˡˡʳᵗ) ──────────────
#
# ★왜 냈나(2026-10-04)★ 국내(`HantuBroker.get_order_fills`)는 이 재시도를
# `ebd3ecd4e` 에서 얻었는데 **해외만 `self.client.get` 한 번으로 남아 있었다**.
# 그 한 번이 「원장에서 허용 가능한 초당 거래건수를 초과하였습니다」로 빗나가면
# 거절 본문에 `output` 이 없어 `found: False` 가 되고, 대사·체결 폴링은 그것을
# 「판단 불가 · 유지+경고」로 받는다 — ★이미 체결된 미국주식 주문이
# 「체결 미확정」★ 으로 고객 주문 내역에 그대로 머물렀다.
# 운영 실측 근거는 `.ai-team/KIS_VERIFY.md`(2026-09-21·09-28 · 실전투자 서버).

_OV_RATE_LIMITED = {"rt_cd": "1", "msg_cd": "EGW00201",
                    "msg1": "원장에서 허용 가능한 초당 거래건수를 초과하였습니다."}
_OV_FILLED = {"rt_cd": "0", "output": [
    {"odno": "0000012345", "ft_ord_qty": "10", "ft_ccld_qty": "10",
     "ft_ccld_unpr3": "231.45", "prcs_stat_name": "완료"}]}


def _wire_seq(broker, payloads):
    """응답을 차례로 준다(마지막 것은 계속 반복) — `_headers` 는 진짜를 쓴다.

    보내는 요청이 0글자 안 바뀌었는지 보려면 헤더도 진짜여야 한다.
    """
    broker._ensure = AsyncMock(return_value=True)
    seq = list(payloads)

    async def _get(*_a, **_kw):
        return _resp(seq.pop(0) if len(seq) > 1 else seq[0])

    broker.client = MagicMock()
    broker.client.get = AsyncMock(side_effect=_get)
    return broker


@pytest.fixture
def _no_sleep(monkeypatch):
    import asyncio as _a

    async def _instant(_sec):
        return None

    monkeypatch.setattr(_a, "sleep", _instant)


class TestRateLimitRetry:
    @pytest.mark.asyncio
    async def test_retries_and_finds_the_fill(self, broker, _no_sleep):
        """한 번 막히고 두 번째에 열리면 — 그 주문은 「체결 미확정」으로 남지 않는다."""
        _wire_seq(broker, [_OV_RATE_LIMITED, _OV_FILLED])
        got = await broker.get_order_fills("12345", "20260824")
        assert got["found"] is True
        assert got["filled_qty"] == 10
        assert got["filled_price"] == pytest.approx(231.45)
        assert broker.client.get.await_count == 2

    @pytest.mark.asyncio
    async def test_gives_up_after_three_and_keeps_the_old_shape(self, broker, _no_sleep):
        """★체결을 위조하지 않는다(§178)★ 끝내 막히면 종전과 같은 모양·사유다."""
        _wire_seq(broker, [_OV_RATE_LIMITED])
        got = await broker.get_order_fills("12345", "20260824")
        assert got == {"found": False, "filled_qty": 0, "filled_price": 0.0,
                       "order_qty": 0,
                       "status_name": _OV_RATE_LIMITED["msg1"]}
        assert broker.client.get.await_count == 3

    @pytest.mark.asyncio
    async def test_other_rejection_is_not_asked_twice(self, broker, _no_sleep):
        """rate-limit 이 아닌 거절은 답이 같다 — 한도만 더 먹으므로 다시 묻지 않는다."""
        _wire_seq(broker, [{"rt_cd": "1", "msg_cd": "40570000",
                            "msg1": "계좌번호가 올바르지 않습니다."}])
        got = await broker.get_order_fills("12345", "20260824")
        assert got["found"] is False
        assert got["status_name"] == "계좌번호가 올바르지 않습니다."
        assert broker.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_unblocked_call_still_costs_one_request(self, broker, _no_sleep):
        """막히지 않은 회는 호출 1회 — 고침 전과 한 글자도 같다."""
        _wire_seq(broker, [_OV_FILLED])
        assert (await broker.get_order_fills("12345", "20260824"))["found"] is True
        assert broker.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_request_is_byte_for_byte_the_same(self, broker, _no_sleep):
        """주소·tr_id·파라미터가 0글자 바뀌지 않았다."""
        _wire_seq(broker, [_OV_FILLED])
        await broker.get_order_fills("12345", "20260824")
        call = broker.client.get.await_args
        assert call.args[0].endswith(
            "/uapi/overseas-stock/v1/trading/inquire-ccnl")
        assert call.kwargs["headers"]["tr_id"] == "VTTS3035R"
        assert call.kwargs["params"] == {
            "CANO": "12345678", "ACNT_PRDT_CD": "01",
            "PDNO": "", "ORD_STRT_DT": "20260824", "ORD_END_DT": "20260824",
            "SLL_BUY_DVSN": "00", "CCLD_NCCS_DVSN": "00", "OVRS_EXCG_CD": "%",
            "SORT_SQN": "DS", "ORD_DT": "", "ORD_GNO_BRNO": "", "ODNO": "",
            "CTX_AREA_FK200": "", "CTX_AREA_NK200": ""}

    @pytest.mark.asyncio
    async def test_network_exception_is_still_swallowed(self, broker, _no_sleep):
        """★종전 규약 그대로★ 해외는 예외를 올리지 않고 `found: False` 로 삼킨다."""
        broker._ensure = AsyncMock(return_value=True)
        broker.client = MagicMock()
        broker.client.get = AsyncMock(side_effect=RuntimeError("연결 끊김"))
        got = await broker.get_order_fills("12345", "20260824")
        assert got["found"] is False
        assert got["status_name"] == "조회 실패"


# ── ★당일 주문이 많은 계좌에서 첫 쪽만 봤다★ (조각 ᵈʳᵛ-ᵏⁱˢᵇᵃˡʳᵗ ㊁ 마지막 줄) ──
#
# ★왜 냈나(2026-10-04)★ 종전에는 커서(`CTX_AREA_FK200`/`NK200`)를 `""` 로만 보내고
# `output` ★한 쪽만★ 훑었다. KIS 가 이 TR 을 쪽으로 나눠 주면 ★막 낸 주문이 2쪽에
# 있어★ 첫 쪽에서 못 찾고 `found: False` → 호출부 셋(`order_engine._check_fill`·
# `_poll_fill_once`·`scheduled_strategy_engine._reconcile_one`)이 「판단 불가 ·
# 유지+경고」로 받아 ★이미 체결된 미국주식 주문이 「체결 미확정」★ 으로 고객 주문
# 내역에 머물렀다. 국내에서 실제로 그랬다(`7d79a135a`) — 그 쪽 루프를 그대로 베꼈다.
#
# ★약속은 한 글자도 바뀌지 않는다★ 끝까지 못 찾으면 그대로 `found: False` + 사유다.
# 체결을 위조하지 않는다(§178).


def _wire_pages(broker, pages):
    """쪽을 차례로 준다 — 한 항목은 본문 dict 이거나 `(본문, 응답헤더)` 쌍이다.

    마지막 항목은 계속 반복한다(쪽 상한·재시도 한 벌을 보려면 필요하다).
    `_headers` 는 진짜를 쓴다 — 쪽 2회차의 `tr_cont=N` 이 실렸는지 봐야 한다.
    """
    broker._ensure = AsyncMock(return_value=True)
    seq = list(pages)

    async def _get(*_a, **_kw):
        item = seq.pop(0) if len(seq) > 1 else seq[0]
        payload, hdrs = item if isinstance(item, tuple) else (item, {})
        return _resp(payload, hdrs)

    broker.client = MagicMock()
    broker.client.get = AsyncMock(side_effect=_get)
    return broker


class TestOverseasFillsPagination:
    # 1쪽: 다른 주문만 + 다음 쪽 커서 / 2쪽: 찾는 주문
    PAGE1_OTHERS = {"rt_cd": "0", "ctx_area_fk200": "FK1", "ctx_area_nk200": "NK1",
                    "output": [{"odno": "0000099999", "ft_ord_qty": "5",
                                "ft_ccld_qty": "5", "ft_ccld_unpr3": "10.5",
                                "prcs_stat_name": "완료"}]}

    @pytest.mark.asyncio
    async def test_fill_on_second_page_is_found(self, broker, _no_sleep):
        """★2쪽에 있는 체결을 찾는다★ 종전에는 「체결 미확정」으로 남던 주문이다."""
        _wire_pages(broker, [(self.PAGE1_OTHERS, {"tr_cont": "F"}),
                             (_OV_FILLED, {"tr_cont": "D"})])
        got = await broker.get_order_fills("12345", "20260824")
        assert got["found"] is True
        assert got["filled_qty"] == 10
        assert got["filled_price"] == pytest.approx(231.45)
        assert broker.client.get.await_count == 2

    @pytest.mark.asyncio
    async def test_continuation_page_keeps_tr_cont_and_cursor(self, broker, _no_sleep):
        """2쪽 요청에 `tr_cont=N` 과 커서(FK200/NK200)가 실린다 — 국내와 같은 모양."""
        _wire_pages(broker, [(self.PAGE1_OTHERS, {"tr_cont": "F"}),
                             (_OV_FILLED, {"tr_cont": "D"})])
        await broker.get_order_fills("12345", "20260824")
        first, second = broker.client.get.await_args_list
        assert "tr_cont" not in first.kwargs["headers"]      # 첫 쪽은 종전과 같다
        assert first.kwargs["params"]["CTX_AREA_FK200"] == ""
        assert first.kwargs["params"]["CTX_AREA_NK200"] == ""
        assert second.kwargs["headers"]["tr_cont"] == "N"
        assert second.kwargs["params"]["CTX_AREA_FK200"] == "FK1"
        assert second.kwargs["params"]["CTX_AREA_NK200"] == "NK1"
        # 주소·tr_id·나머지 파라미터는 쪽이 바뀌어도 그대로다
        assert second.args[0].endswith("/uapi/overseas-stock/v1/trading/inquire-ccnl")
        assert second.kwargs["headers"]["tr_id"] == "VTTS3035R"
        assert second.kwargs["params"]["CCLD_NCCS_DVSN"] == "00"
        assert second.kwargs["params"]["OVRS_EXCG_CD"] == "%"

    @pytest.mark.asyncio
    async def test_found_on_first_page_stops_there(self, broker, _no_sleep):
        """★찾으면 즉시 멈춘다★ 다음 쪽 커서가 와 있어도 더 묻지 않는다(한도를 덜 먹는다)."""
        page1 = dict(_OV_FILLED, ctx_area_fk200="FK1", ctx_area_nk200="NK1")
        _wire_pages(broker, [(page1, {"tr_cont": "F"}), (_OV_FILLED, {"tr_cont": "D"})])
        assert (await broker.get_order_fills("12345", "20260824"))["found"] is True
        assert broker.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_cursor_without_header_also_pages(self, broker, _no_sleep):
        """★해외 응답 헤더를 실응답으로 못 봤다(§178)★ 헤더가 없으면 커서만 보고 따라간다."""
        _wire_pages(broker, [(self.PAGE1_OTHERS, {}), (_OV_FILLED, {})])
        got = await broker.get_order_fills("12345", "20260824")
        assert got["found"] is True
        assert broker.client.get.await_count == 2

    @pytest.mark.asyncio
    async def test_rate_limit_on_second_page_is_retried(self, broker, _no_sleep):
        """2쪽에서 「초당 거래건수」에 막히면 ★그 쪽을 다시 묻는다★ — 재시도 한 벌 그대로."""
        _wire_pages(broker, [(self.PAGE1_OTHERS, {"tr_cont": "F"}),
                             (_OV_RATE_LIMITED, {}),
                             (_OV_FILLED, {"tr_cont": "D"})])
        got = await broker.get_order_fills("12345", "20260824")
        assert got["found"] is True
        assert broker.client.get.await_count == 3

    @pytest.mark.asyncio
    async def test_absent_across_all_pages_is_not_found(self, broker, _no_sleep):
        """★전 쪽을 훑어도 없으면 그대로 `found: False`★ 「물어봤고 그 주문이 없다」다."""
        last = {"rt_cd": "0", "msg1": "정상처리 되었습니다.",
                "output": [{"odno": "0000088888", "ft_ord_qty": "1",
                            "ft_ccld_qty": "1"}]}
        _wire_pages(broker, [(self.PAGE1_OTHERS, {"tr_cont": "F"}),
                             (last, {"tr_cont": "D"})])
        got = await broker.get_order_fills("12345", "20260824")
        assert got["found"] is False and got["filled_qty"] == 0
        assert got["status_name"] == "정상처리 되었습니다."
        assert broker.client.get.await_count == 2

    @pytest.mark.asyncio
    async def test_page_cap_stops_and_does_not_fake_a_fill(self, broker, _no_sleep):
        """★쪽 상한(10)에서 멈춘다★ 끝없이 커서가 와도 `found: False` 로 끝난다(§178)."""
        _wire_pages(broker, [(self.PAGE1_OTHERS, {"tr_cont": "F"})])
        got = await broker.get_order_fills("12345", "20260824")
        assert got["found"] is False
        assert broker.client.get.await_count == 10

    @pytest.mark.asyncio
    async def test_rejection_is_not_paginated(self, broker, _no_sleep):
        """★거절에는 커서가 없다★ rate-limit 이 아닌 거절은 종전처럼 한 번에 끝난다."""
        _wire_pages(broker, [{"rt_cd": "1", "msg_cd": "40580000",
                              "msg1": "해외주식 조회 권한이 없습니다."}])
        got = await broker.get_order_fills("12345", "20260824")
        assert got["found"] is False
        assert got["status_name"] == "해외주식 조회 권한이 없습니다."
        assert broker.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_single_page_account_asks_once(self, broker, _no_sleep):
        """주문이 적은 계좌(커서 없음)는 ★종전과 한 번도 다르지 않다★ — 호출 1회."""
        _wire_pages(broker, [{"rt_cd": "0", "msg1": "정상처리 되었습니다.", "output": []}])
        got = await broker.get_order_fills("12345", "20260824")
        assert got["found"] is False
        assert broker.client.get.await_count == 1

    @pytest.mark.asyncio
    async def test_network_error_on_second_page_is_still_swallowed(self, broker, _no_sleep):
        """★해외 종전 규약 그대로★ 2쪽에서 끊겨도 예외를 올리지 않고 `found: False` 다."""
        _wire_pages(broker, [(self.PAGE1_OTHERS, {"tr_cont": "F"})])
        calls = {"n": 0}
        real_get = broker.client.get

        async def _get(*a, **kw):
            calls["n"] += 1
            if calls["n"] > 1:
                raise RuntimeError("연결 끊김")
            return await real_get(*a, **kw)

        broker.client.get = AsyncMock(side_effect=_get)
        got = await broker.get_order_fills("12345", "20260824")
        assert got["found"] is False
        assert got["status_name"] == "조회 실패"
