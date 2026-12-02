"""저장된 거래소 API 키를 ⟪서버가 못 읽을 때⟫ 고객이 읽는 것 (2026-10-07).

★고객이 겪던 일★ 저장된 암호문이 풀리지 않는 일은 실제로 일어난다 — 서버의
자격증명 키가 바뀌었거나(`CRYPTO_ENCRYPT_KEY`/`ENCRYPTION_KEY`), 지금 쓰는 것과
다른 꼴로 저장된 옛 행이거나. 그런데 그 둘을 받아 주는 자리가 라우트에 **한 곳도
없었다** ::

    crypto.py         거래소 키 목록 · 주문 · 잔고 · 전략 시작
    coin_portfolio.py 보유 코인

`decrypt()` 가 **못 푼 암호문을 그대로 돌려주면**(이 저장소의 오래된 폴백 —
`except: return value`) 그 바이트가 **고객의 API 키인 양 거래소로 나간다.**
고객이 받는 것은 거래소가 내는 인증 실패뿐이고, **무엇을 해야 하는지가 0글자**다.
`decrypt()` 가 **예외로 끝나면**(자격증명 암호화를 `app/core/encryption.py` 로
모은 뒤의 꼴) 고객은 전역 핸들러의 「서버에서 오류가 발생했습니다」만 읽는다.
특히 **거래소 키 목록**이 죽으면 고객은 그 못 읽히는 키를 지우고 다시 넣을 화면에
**들어갈 수조차 없다** — 스스로 빠져나올 길이 없는 상태였다.

여기서 못질하는 계약:
  · 못 푼 값을 **평문처럼 되돌려 주지 않는다** (`safe_decrypt` → `None`)
  · «예외» 와 «입력이 그대로 돌아옴» **둘 다** 못 푼 것으로 센다
  · 고객이 **할 수 있는 일**(지우고 다시 등록)을 말한다
  · 거래소를 **한글 이름**으로 부른다
  · 사유를 **단정하지 않는다**(§178) — 키 교체인지 서버 설정인지 우리는 모른다
  · 고객 화면 문구에 **예외 원문·API 경로·환경변수 이름이 없다**
  · **목록 라우트는 한 건이 안 풀려도 뜬다** (고객이 지우러 들어갈 수 있어야 한다)

★`ExchangeCredential` 자체의 암호화 계약은 여기서 세지 않는다★
그것은 `app/core/encryption.py` 와 그 시험의 몫이다. 이 파일이 지키는 것은
«못 읽었을 때 고객에게 할 말» 한 벌이므로, 모델이 어느 꼴로 실패하든 같은 답이
나오는지를 **두 꼴의 대역 모델**로 함께 못질한다.
"""

import asyncio

import pytest
from fastapi import HTTPException

from app.models.exchange_credential import ExchangeCredential
from app.services.credential_error_text import (
    CREDENTIAL_UNREADABLE_STATUS,
    credential_unreadable_message,
    safe_decrypt,
)

CIPHERTEXT = "gAAAAABpc19ub3QtcmVhZGFibGUtYW55LW1vcmU="
PLAINTEXT = "customer-secret-api-key"


class _RaisingModel:
    """못 풀면 **예외로 끝내는** 꼴 — 자격증명 암호화를 한 벌로 모은 뒤의 모델."""

    @staticmethod
    def decrypt(value):
        if value == "readable":
            return PLAINTEXT
        raise ValueError("InvalidTag")  # 원문이 고객 화면에 새면 안 된다


class _EchoingModel:
    """못 풀면 **입력을 그대로 돌려주는** 꼴 — 이 저장소의 오래된 폴백.

    `decrypt()` 의 마지막 `except` 가 `return value` 다. 그래서 «그대로 돌아옴» 은
    짐작이 아니라 «두 except 를 모두 지났다» 는 뜻이다.
    """

    @staticmethod
    def decrypt(value):
        return PLAINTEXT if value == "readable" else value


class _AlsoHasTryDecrypt(_RaisingModel):
    """`try_decrypt()` 도 가진 모델 — 그래도 푸는 길은 `decrypt()` 한 줄기다.

    ★왜 못질하는가★ `try_decrypt()` 를 먼저 쓰도록 두었다가, `decrypt` 를 대역으로
    바꿔 둔 기존 시험 4건(코인 잔고·보유·주문)이 그 대역을 지나쳐 깨졌다.
    길이 둘이면 같은 값이 부르는 자리마다 다르게 읽힌다.
    """

    @staticmethod
    def try_decrypt(value):  # pragma: no cover - 불리지 않는 것이 계약이다
        raise AssertionError("safe_decrypt 는 decrypt 한 줄기만 쓴다")


ALL_MODELS = [_RaisingModel, _EchoingModel, _AlsoHasTryDecrypt]


class TestSafeDecryptNeverLeaksUnreadableValue:
    """★핵심★ 못 푼 것을 ⟪푼 척⟫ 하지 않는다 — 실패하는 꼴이 달라도 답은 하나다."""

    @pytest.mark.parametrize("model", ALL_MODELS)
    def test_못_푼_값은_None_이다(self, model):
        assert safe_decrypt(model, CIPHERTEXT) is None

    @pytest.mark.parametrize("model", ALL_MODELS)
    def test_암호문이_평문인_척_새지_않는다(self, model):
        """이것이 새면 그 바이트가 고객의 키인 양 거래소로 나간다."""
        assert safe_decrypt(model, CIPHERTEXT) != CIPHERTEXT

    @pytest.mark.parametrize("model", ALL_MODELS)
    def test_풀리는_값은_그대로_풀린다(self, model):
        """대조군 — '항상 None' 으로 헛돌지 않는 것을 고정한다."""
        assert safe_decrypt(model, "readable") == PLAINTEXT

    @pytest.mark.parametrize("model", ALL_MODELS)
    def test_빈_값은_빈_문자열이다(self, model):
        """저장된 것이 없는 것은 결함이 아니다 — 부르는 쪽의 '키 없음' 분기가 받는다."""
        assert safe_decrypt(model, "") == ""
        assert safe_decrypt(model, None) == ""

    def test_푸는_길은_decrypt_한_줄기다(self):
        """`try_decrypt()` 가 있어도 `decrypt()` 로 간다 — 대역이 빗나가지 않게."""
        called = []

        class Both:
            @staticmethod
            def decrypt(value):
                called.append(value)
                return PLAINTEXT

            @staticmethod
            def try_decrypt(value):  # pragma: no cover
                raise AssertionError("이 길로 오면 안 된다")

        assert safe_decrypt(Both, CIPHERTEXT) == PLAINTEXT
        assert called == [CIPHERTEXT]

    def test_실제_모델에서도_암호문이_아닌_값은_None_이다(self):
        """대역이 아닌 `ExchangeCredential` 로도 한 번 — 둘 중 어느 꼴이어도 같다."""
        assert safe_decrypt(ExchangeCredential, "not-a-ciphertext-at-all") is None


class TestCustomerMessage:
    """고객이 읽는 한 문장 — 할 수 있는 일이 적혀 있어야 한다."""

    def test_고객이_갈_자리와_할_일을_말한다(self):
        m = credential_unreadable_message("업비트")
        assert "거래소 연결" in m, m
        assert "삭제" in m and "다시 등록" in m, m

    def test_거래소를_한글_이름으로_부른다(self):
        assert "업비트" in credential_unreadable_message("업비트")

    def test_api_경로나_예외_원문이_없다(self):
        m = credential_unreadable_message("빗썸")
        for 새면_안되는_것 in ("/api/", "ENCRYPTION_KEY", "InvalidTag", "Traceback"):
            assert 새면_안되는_것 not in m, (새면_안되는_것, m)

    def test_사유를_단정하지_않는다(self):
        """왜 안 풀렸는지 우리는 모른다(§178) — 키가 '만료'·'틀렸다' 고 말하지 않는다."""
        m = credential_unreadable_message("업비트")
        for 단정 in ("만료", "잘못된 키", "키가 틀렸", "유출"):
            assert 단정 not in m, (단정, m)

    @pytest.mark.parametrize("label", ["", "   ", None])
    def test_이름을_모르면_지어내지_않는다(self, label):
        m = credential_unreadable_message(label)
        assert "거래소" in m
        assert "None" not in m, m

    def test_상태코드는_409_다(self):
        """400(고객 요청이 틀렸다)도 500(서버가 깨졌다)도 아니다 — 다시 등록하면 풀린다."""
        assert CREDENTIAL_UNREADABLE_STATUS == 409


# ── 라우트 — 고객이 실제로 읽는 자리 ────────────────────────────────
#
# ★`TestClient(app)` 을 쓰지 않는다★ 앱 전체를 올리면 상장목록 예열·거래소
#   퍼블릭 조회가 따라와 이 파일 하나가 3분 넘게 걸린다(실측). 여기서 셀 것은
#   **라우트 함수가 못 읽은 키를 어떻게 다루는가** 뿐이므로 그 함수를 직접 부른다.


class _UnreadableCred:
    """DB 에는 **있는데** 서버가 못 읽는 행."""

    id = 7
    user_id = 1
    exchange = "upbit"
    access_key_enc = CIPHERTEXT
    secret_key_enc = CIPHERTEXT
    is_active = True
    created_at = None


class _ReadableCred(_UnreadableCred):
    id = 8
    access_key_enc = "readable-access-key-blob"
    secret_key_enc = "readable-secret-key-blob"


class _FakeUser:
    id = 1
    username = "tester"


class _FakeQuery:
    def __init__(self, rows):
        self._rows = rows

    def filter(self, *a, **kw):
        return self

    def all(self):
        return self._rows


class _FakeDb:
    def __init__(self, rows):
        self._rows = rows

    def query(self, *a, **kw):
        return _FakeQuery(self._rows)


def _unreadable_everything(model, value):
    """어느 값도 풀리지 않는 서버 — 키가 바뀐 뒤의 상태."""
    return "" if not value else None


def _only_readable_rows(model, value):
    """`_ReadableCred` 의 값만 풀린다 — 섞여 있을 때를 세기 위한 것."""
    if not value:
        return ""
    return PLAINTEXT if str(value).startswith("readable-") else None


class TestExchangeKeyListStaysUp:
    """★이 목록이 죽으면 고객은 그 키를 ⟪지울 화면⟫ 에 못 들어간다★"""

    def _list(self, monkeypatch, rows, decrypt):
        from app.api.routes import crypto

        monkeypatch.setattr(crypto, "safe_decrypt", decrypt)
        return asyncio.run(
            crypto.list_exchange_keys(current_user=_FakeUser(), db=_FakeDb(rows))
        )

    def test_한_건도_안_풀려도_목록은_나온다(self, monkeypatch):
        out = self._list(monkeypatch, [_UnreadableCred()], _unreadable_everything)
        assert out["ok"] is True
        assert len(out["keys"]) == 1

    def test_못_읽은_줄은_hint_대신_사유를_단다(self, monkeypatch):
        row = self._list(monkeypatch, [_UnreadableCred()], _unreadable_everything)["keys"][0]
        assert row["unreadable"] is True, row
        assert row["access_key_hint"] is None, row
        assert "다시 등록" in (row.get("reason") or ""), row
        assert "업비트" in row["reason"], row

    def test_못_읽은_줄이_암호문을_hint_로_새지_않는다(self, monkeypatch):
        """예전 코드는 `decrypt(...)[:6] + '***'` 였다 — 안 풀리면 암호문 앞 6글자가 나갔다."""
        row = self._list(monkeypatch, [_UnreadableCred()], _unreadable_everything)["keys"][0]
        assert CIPHERTEXT[:6] not in str(row), row

    def test_풀리는_줄은_종전대로_hint_를_낸다(self, monkeypatch):
        """대조군 — 사유를 붙이게 됐다고 정상인 줄에 경고를 달지 않는다."""
        row = self._list(monkeypatch, [_ReadableCred()], _only_readable_rows)["keys"][0]
        assert row["unreadable"] is False, row
        assert row["access_key_hint"] == PLAINTEXT[:6] + "***", row
        assert "reason" not in row, row

    def test_한_건이_안_풀려도_나머지_줄은_그대로_보인다(self, monkeypatch):
        """★이것이 핵심★ 한 거래소가 깨져도 다른 거래소 연결이 화면에서 사라지지 않는다."""
        out = self._list(
            monkeypatch, [_UnreadableCred(), _ReadableCred()], _only_readable_rows
        )
        flags = [r["unreadable"] for r in out["keys"]]
        assert flags == [True, False], out["keys"]


class TestBalanceSaysWhatToDo:
    """잔고 — 못 읽은 키로 거래소를 부르지 않고, 409 + 할 일을 낸다."""

    def _balance(self, monkeypatch, decrypt=_unreadable_everything):
        from app.api.routes import crypto

        monkeypatch.setattr(crypto, "safe_decrypt", decrypt)
        monkeypatch.setattr(crypto, "_linked_exchanges", lambda db, uid: ["upbit"])
        monkeypatch.setattr(
            crypto, "_get_user_exchange_cred", lambda db, uid, ex: _UnreadableCred()
        )
        with pytest.raises(HTTPException) as err:
            asyncio.run(
                crypto.get_balance(
                    exchange="upbit", current_user=_FakeUser(), db=_FakeDb([])
                )
            )
        return err.value

    def test_못_읽으면_409_다(self, monkeypatch):
        """400(고객 요청이 틀렸다)도 500(서버가 깨졌다)도 아니다 — 다시 등록하면 풀린다."""
        assert self._balance(monkeypatch).status_code == CREDENTIAL_UNREADABLE_STATUS

    def test_못_읽으면_할_일을_말한다(self, monkeypatch):
        detail = self._balance(monkeypatch).detail
        assert "다시 등록" in detail, detail
        assert "업비트" in detail, detail

    def test_못_읽으면_0원_을_정상조회로_내지_않는다(self, monkeypatch):
        """§178 — 사유 대신 '총 평가자산 0원' 을 그리면 고객은 계좌가 빈 줄 안다."""
        assert self._balance(monkeypatch).status_code != 200

    def test_예외_원문이_고객_문구에_없다(self, monkeypatch):
        detail = self._balance(monkeypatch).detail
        for 새면_안되는_것 in ("InvalidTag", "Traceback", "ENCRYPTION_KEY", CIPHERTEXT[:6]):
            assert 새면_안되는_것 not in detail, (새면_안되는_것, detail)
