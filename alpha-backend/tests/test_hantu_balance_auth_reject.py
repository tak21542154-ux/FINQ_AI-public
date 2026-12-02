# -*- coding: utf-8 -*-
"""한투(KIS) 계좌의 앱키가 ★도는 중에 죽으면★ 계좌 목록이 그것을 적는다 (2026-10-14).

★고객이 겪던 일(소스로 셌다 · 추측 0건)★
[시작] 때는 통한 KIS 계좌의 앱키가 폐기·변경되거나 IP 허용 목록이 바뀌면, 고객이
그것을 읽는 자리가 ★0곳★ 이었다. 주기로 다시 묻는 자리
(`instance_sync_engine._sync_one`)는 `upstream_error_kind(exc) == "auth"` 인 회에만
계좌 목록의 ⚠ 한 줄(`get_runtime_auth_note` → `stop_notice`)을 세우는데,
`upstream_error_kind` 는 예외의 ★클래스 이름★ 만 보고 가른다. 그런데
`hantu_broker.get_balance` 는 **모든** 거절을 `RuntimeError` 로 올려 그 잣대가
언제나 `unknown` 이었다 ⇒ 목록은 그 계좌를 멀쩡한 계좌와 ⟪한 픽셀도 다르지 않게⟫
그렸고, 고객은 주문이 전부 거절될 때까지 그것을 몰랐다.

여기서 고정하는 것:
  ⑴ ★갓 발급받은 토큰★ 을 KIS 가 그 자리에서 다시 토큰류로 거절한 회 — 그리고
     ★그 회에만★ — `BrokerAuthError` 다.
  ⑵ 토큰이 늙어 거절당한 회는 ⟪재발급 후 한 번 더 물어⟫ 풀린다(고객에게 할 말 0글자).
  ⑶ 재발급 자체가 실패한 회는 ★종전 그대로 `RuntimeError`★ — `_issue_token` 은
     KIS 500 과 자격증명 거절을 `False` 하나로 돌려주므로 가릴 근거가 없다(§178).
  ⑷ rate-limit·`rt_cd` 없는 응답·통한 회는 ★종전과 한 바이트도 같다★ (토큰 발급 0회).
  ⑸ 고객이 읽는 문구는 ★한 글자도 바뀌지 않는다★ · 키·URL 을 0글자 싣는다.
  ⑹ 이 조각이 노리는 그 잣대가 실제로 `auth` 로 갈라진다(예외만 바꾸고 잣대가
     안 갈라지면 ⚠ 한 줄은 그대로 0픽셀이다).
"""
from __future__ import annotations

import time
from unittest.mock import AsyncMock, MagicMock

import pytest

from app.adapters.hantu_broker import HantuBroker
from app.brokers.base import BrokerAuthError
from app.services.upstream_error_text import upstream_error_kind

# KIS 토큰류 거절 — 이 저장소가 실측으로 적어 둔 코드 하나(`KIS_TOKEN_ERROR_CODES`).
TOKEN_REJECT = {"rt_cd": "1", "msg_cd": "EGW00121", "msg1": "유효하지 않은 token 입니다"}
RATE_LIMITED = {"rt_cd": "1", "msg_cd": "EGW00201",
                "msg1": "초당 거래건수를 초과하였습니다."}
OK_BALANCE = {"rt_cd": "0", "output2": [{"tot_evlu_amt": 464_550_000,
                                         "dnca_tot_amt": 464_550_000,
                                         "scts_evlu_amt": 0,
                                         "evlu_pfls_smtl_amt": 0}]}


def _broker(*, inquiry_bodies: list[dict], token_status: int = 200,
            token_body: dict | None = None, token_raises: bool = False) -> HantuBroker:
    """조회 응답을 순서대로 돌려주는 어댑터. 토큰 발급은 `client.post` 한 번이다."""
    b = HantuBroker(is_mock=False)
    b.token = "old-tok"
    b.token_expires_at = time.time() + 86400   # 우리 시계로는 아직 살아 있다
    b.account_no = "1234567801"
    b.app_key, b.app_secret = "key", "secret"

    bodies = list(inquiry_bodies)

    async def _get(*_a, **_k):
        res = MagicMock()
        res.json.return_value = bodies.pop(0) if bodies else bodies_last
        return res

    bodies_last = inquiry_bodies[-1]

    async def _post(*_a, **_k):
        if token_raises:
            raise RuntimeError("토큰 발급 중 네트워크 오류")
        res = MagicMock()
        res.status_code = token_status
        res.json.return_value = token_body if token_body is not None else {
            "access_token": "fresh-tok", "expires_in": 86400}
        return res

    b.client = AsyncMock()
    b.client.get = AsyncMock(side_effect=_get)
    b.client.post = AsyncMock(side_effect=_post)
    return b


# ── ⑴ 갓 발급받은 토큰도 거절당하면 ⟪자격증명 거절⟫ 이다 ────────────────────────

class TestFreshTokenStillRejected:
    @pytest.mark.asyncio
    async def test_it_raises_broker_auth_error(self):
        """KIS 가 1초 전에 내준 토큰을 다시 토큰류로 거절한다 — 남는 설명은 키뿐이다."""
        b = _broker(inquiry_bodies=[TOKEN_REJECT, TOKEN_REJECT])
        with pytest.raises(BrokerAuthError):
            await b.get_balance()
        # 조회 2회(원래 + 새 토큰으로 한 번) · 토큰 발급 1회(재시도 루프 0개).
        assert b.client.get.await_count == 2
        assert b.client.post.await_count == 1

    @pytest.mark.asyncio
    async def test_the_sentence_is_unchanged(self):
        """⑸ 고객이 읽는 문구는 종전과 한 글자도 같다 — 갈래만 갈랐다."""
        b = _broker(inquiry_bodies=[TOKEN_REJECT, TOKEN_REJECT])
        with pytest.raises(BrokerAuthError) as ei:
            await b.get_balance()
        assert str(ei.value) == (
            "KIS 잔고 조회 실패 — 유효하지 않은 token 입니다 (rt_cd=1)")

    @pytest.mark.asyncio
    async def test_it_carries_no_key_and_no_url(self):
        """⑸ 이 문장은 고객 화면에 그대로 적힌다 — 키·주소가 섞이면 그것이 나간다."""
        b = _broker(inquiry_bodies=[TOKEN_REJECT, TOKEN_REJECT])
        with pytest.raises(BrokerAuthError) as ei:
            await b.get_balance()
        msg = str(ei.value)
        assert "key" not in msg and "secret" not in msg
        assert "https://" not in msg and "old-tok" not in msg and "fresh-tok" not in msg

    @pytest.mark.asyncio
    async def test_it_is_still_an_exception_for_every_existing_caller(self):
        """`except Exception` 으로 받던 호출부(라우트·검증)는 한 줄도 안 바뀐다."""
        b = _broker(inquiry_bodies=[TOKEN_REJECT, TOKEN_REJECT])
        with pytest.raises(Exception):
            await b.get_balance()


# ── ⑵ 토큰이 늙은 회는 재발급으로 풀린다 — 고객에게 할 말 0글자 ────────────────

class TestStaleTokenHealsItself:
    @pytest.mark.asyncio
    async def test_second_ask_with_fresh_token_succeeds(self):
        b = _broker(inquiry_bodies=[TOKEN_REJECT, OK_BALANCE])
        bal = await b.get_balance()
        assert bal.available_cash == 464_550_000
        assert b.client.post.await_count == 1
        assert b.token == "fresh-tok"

    @pytest.mark.asyncio
    async def test_it_does_not_say_zero_won(self):
        """★§178★ 종전에 이 자리가 낸 거짓말(예수금 0원)로 되돌아가지 않는다."""
        b = _broker(inquiry_bodies=[TOKEN_REJECT, OK_BALANCE])
        bal = await b.get_balance()
        assert bal.available_cash != 0


# ── ⑶ 재발급이 실패한 회는 가릴 근거가 없다 — 종전 그대로 ───────────────────────

class TestReissueFailedStaysSilent:
    @pytest.mark.asyncio
    async def test_non_200_token_response_is_not_auth(self):
        """`_issue_token` 은 KIS 500 과 자격증명 거절을 `False` 하나로 돌려준다."""
        b = _broker(inquiry_bodies=[TOKEN_REJECT], token_status=500)
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert not isinstance(ei.value, BrokerAuthError)
        assert b.client.get.await_count == 1   # 새 토큰이 없으니 다시 묻지 않는다

    @pytest.mark.asyncio
    async def test_token_body_without_access_token_is_not_auth(self):
        b = _broker(inquiry_bodies=[TOKEN_REJECT], token_body={})
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert not isinstance(ei.value, BrokerAuthError)

    @pytest.mark.asyncio
    async def test_a_network_error_while_reissuing_is_not_auth(self):
        b = _broker(inquiry_bodies=[TOKEN_REJECT], token_raises=True)
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert not isinstance(ei.value, BrokerAuthError)


# ── ⑷ 토큰류가 아닌 회는 종전과 한 바이트도 같다 ───────────────────────────────

class TestEverythingElseIsUnchanged:
    @pytest.mark.asyncio
    async def test_rate_limit_is_not_auth_and_issues_no_token(self):
        """「초당 거래건수 초과」 를 「키를 확인하세요」 로 말하면 없는 병을 적는다."""
        b = _broker(inquiry_bodies=[RATE_LIMITED] * 3)
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert not isinstance(ei.value, BrokerAuthError)
        assert b.client.post.await_count == 0

    @pytest.mark.asyncio
    async def test_a_response_without_rt_cd_is_not_auth(self):
        b = _broker(inquiry_bodies=[{"output2": [{"tot_evlu_amt": 1}]}])
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert not isinstance(ei.value, BrokerAuthError)
        assert b.client.post.await_count == 0

    @pytest.mark.asyncio
    async def test_a_plain_rejection_is_not_auth(self):
        b = _broker(inquiry_bodies=[{"rt_cd": "1", "msg1": "입력값 오류입니다"}])
        with pytest.raises(RuntimeError) as ei:
            await b.get_balance()
        assert not isinstance(ei.value, BrokerAuthError)
        assert b.client.post.await_count == 0

    @pytest.mark.asyncio
    async def test_a_successful_ask_is_untouched(self):
        """★통한 회는 증권사 호출이 0회 늘지 않는다★ 조회 1회 · 토큰 발급 0회."""
        b = _broker(inquiry_bodies=[OK_BALANCE])
        bal = await b.get_balance()
        assert bal.total_asset == 464_550_000
        assert b.client.get.await_count == 1
        assert b.client.post.await_count == 0


# ── ⑹ 그 잣대가 실제로 갈라지는가 (예외만 바꾸고 안 갈라지면 ⚠ 는 0픽셀이다) ──

class TestItReachesTheNoticeGate:
    def test_broker_auth_error_is_the_auth_kind(self):
        assert upstream_error_kind(BrokerAuthError("x")) == "auth"

    def test_runtime_error_stays_unknown(self):
        """종전 갈래는 ⚠ 를 세우지 않는다 — 그것이 §178 이다."""
        assert upstream_error_kind(RuntimeError("x")) == "unknown"

    @pytest.mark.asyncio
    async def test_the_exception_this_adapter_raises_is_the_auth_kind(self):
        """순수함수 둘이 초록이어도 어댑터가 그 클래스로 올리지 않으면 0픽셀이다."""
        b = _broker(inquiry_bodies=[TOKEN_REJECT, TOKEN_REJECT])
        with pytest.raises(Exception) as ei:
            await b.get_balance()
        assert upstream_error_kind(ei.value) == "auth"
