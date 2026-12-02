# -*- coding: utf-8 -*-
"""코인 거래소 키 관리 문구 — 거래소를 «한글 이름» 으로 부른다 (2026-10-01 · 조각 ᵈʳᵛ-ᵉˣᵏᵉʸⁿᵃᵐᵉ).

★고객이 겪던 일★ PC 마이페이지 「🔗 코인 거래소 연결」(`CryptoExchangeModal.tsx`)은
드롭다운·목록·확인창·토스트를 **전부 한글**로 적는다(「빗썸」). 그런데 그 상자가
보여 주는 ★서버가 보낸 글자★ 만 영문 코드였다 ::

  · 키를 저장하면  → 「**bithumb** API KEY 저장 완료 (AES-256 암호화)」  (`:70` `r.message` 를 그대로 띄운다)
  · 키 삭제가 404  → 「빗썸 키 삭제 실패: **bithumb** API KEY 없음」      (`:95` `apiErrorText(e)` 로 이어 붙인다)
  · 저장이 거절되면 → 「저장 실패: 지원 거래소: **upbit, bithumb, coinone**」 (`:81`)

★한 줄 안에서 같은 거래소를 두 글자로 불렀다★ — 「빗썸 키 삭제 실패: bithumb API
KEY 없음」. 고객은 그 둘이 같은 것인지 알 길이 없다.

★이름표는 **같은 파일 안에** 이미 있었다★ `crypto.py:_EXCHANGE_LABEL` (세 칸) —
호가·잔고 사유문(`_exchange_label(exchange)` → 「빗썸 API 키가 연결되어 있지 않아
…」)이 이미 그 표를 읽고 있었다. ★키 관리 블록만 그 표를 안 봤다.★
주문 경로는 2026-09-17 에 이미 한글로 옮겨 두었다(`test_crypto_no_key_detail.py`).

여기서 못질하는 계약:
  · 세 자리 모두 거래소를 **한글 이름**으로 적는다
  · 이름표를 **두 벌 만들지 않는다** — 이 블록에 한글 이름이 리터럴로 박히지 않는다
  · 모르는 코드에는 한글 이름을 **지어내지 않는다**(§178) — 받은 값을 그대로 적는다
  · 거절 여부·HTTP 코드·저장되는 값은 **한 칸도 바뀌지 않는다**
"""

import asyncio
import inspect
from unittest.mock import patch

import pytest

from app.api.routes.crypto import (
    SAVABLE_EXCHANGES,
    _EXCHANGE_LABEL,
    _exchange_label,
    delete_exchange_key,
    save_exchange_key,
)
from fastapi import HTTPException


class _Req:
    """`ExchangeKeyRequest` 대역 — 거절 갈래는 세 칸만 읽는다."""

    def __init__(self, exchange: str):
        self.exchange = exchange
        self.access_key = "a" * 20
        self.secret_key = "s" * 20


def _save(exchange: str):
    return asyncio.run(save_exchange_key(_Req(exchange), current_user=None, db=None))


def _delete(exchange: str, cred=None):
    with patch("app.api.routes.crypto._get_user_exchange_cred", return_value=cred):
        class _U:
            id = 1

        return asyncio.run(delete_exchange_key(exchange, current_user=_U(), db=None))


# ── ① 저장 거절 사유 — 고를 수 있는 것을 한글로 센다 ────────────────────────

class TestSaveRejectNamesExchangesInKorean:
    def test_지원_거래소_목록이_한글이다(self):
        with pytest.raises(HTTPException) as e:
            _save("binance")
        d = e.value.detail
        assert "업비트" in d and "빗썸" in d and "코인원" in d, d

    @pytest.mark.parametrize("code", ["upbit", "bithumb", "coinone"])
    def test_영문_코드가_한_건도_없다(self, code):
        with pytest.raises(HTTPException) as e:
            _save("binance")
        assert code not in e.value.detail, e.value.detail

    def test_거절_여부와_상태코드는_그대로다(self):
        with pytest.raises(HTTPException) as e:
            _save("binance")
        assert e.value.status_code == 400

    def test_받은_값을_지어내지_않는다(self):
        """모르는 코드는 **목록에 끼워 넣지 않는다** — 고를 수 있는 것만 적는다."""
        with pytest.raises(HTTPException) as e:
            _save("binance")
        assert "binance" not in e.value.detail


# ── ② 삭제 — 404 사유와 성공 문구 둘 다 ──────────────────────────────────────

class TestDeleteNamesExchangeInKorean:
    @pytest.mark.parametrize("code,name", list(_EXCHANGE_LABEL.items()))
    def test_키가_없을_때_한글_이름을_적는다(self, code, name):
        with pytest.raises(HTTPException) as e:
            _delete(code)
        assert e.value.detail == f"{name} API KEY 없음"
        assert code not in e.value.detail

    @pytest.mark.parametrize("code,name", list(_EXCHANGE_LABEL.items()))
    def test_삭제_성공_문구도_한글_이름이다(self, code, name):
        class _Cred:
            is_active = True

        c = _Cred()
        with patch("app.api.routes.crypto.ExchangeCredential"):
            class _DB:
                def commit(self):
                    pass

            with patch("app.api.routes.crypto._get_user_exchange_cred", return_value=c):
                class _U:
                    id = 1

                out = asyncio.run(delete_exchange_key(code, current_user=_U(), db=_DB()))
        assert out["ok"] is True
        assert out["message"] == f"{name} API KEY 비활성화 완료"
        assert code not in out["message"]
        # ★비활성화라는 «행동» 은 한 칸도 안 바뀐다★
        assert c.is_active is False

    def test_404_여부는_그대로다(self):
        with pytest.raises(HTTPException) as e:
            _delete("upbit")
        assert e.value.status_code == 404

    def test_모르는_코드는_지어내지_않는다(self):
        """표에 없으면 **받은 값 그대로** — '기타 거래소' 로 뭉개지 않는다(§178)."""
        with pytest.raises(HTTPException) as e:
            _delete("binance")
        assert e.value.detail == "binance API KEY 없음"


# ── ③ 이름표를 두 벌 만들지 않는다 ──────────────────────────────────────────

class TestOneNameTable:
    def test_키_관리_블록에_한글_이름이_리터럴로_없다(self):
        """표를 베끼면 또 갈린다 — 이 두 핸들러는 `_exchange_label` 만 읽어야 한다."""
        src = inspect.getsource(save_exchange_key) + inspect.getsource(delete_exchange_key)
        for name in _EXCHANGE_LABEL.values():
            assert name not in src, f"{name} 가 리터럴로 박혔다 — `_exchange_label` 을 써라"
        assert src.count("_exchange_label(") >= 3, src

    def test_저장_가능_목록과_이름표가_같은_칸이다(self):
        """한 칸을 더하고 이름을 안 적으면 사유문이 다시 영문 코드를 적는다."""
        assert set(SAVABLE_EXCHANGES) == set(_EXCHANGE_LABEL), (
            SAVABLE_EXCHANGES, sorted(_EXCHANGE_LABEL)
        )

    def test_표가_화면과_같은_낱말이다(self):
        """PC `CryptoExchangeModal.tsx:16 EXCHANGES` 가 쓰는 그 세 낱말."""
        assert _exchange_label("upbit") == "업비트"
        assert _exchange_label("bithumb") == "빗썸"
        assert _exchange_label("coinone") == "코인원"
