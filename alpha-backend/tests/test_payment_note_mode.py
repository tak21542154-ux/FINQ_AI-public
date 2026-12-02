"""요금 안내 문장이 «이 배포가 실제로 쓰는 결제 방식» 을 말하는가 (조각 ᵈʳᵛ-ᵖᵃʸⁿᵒᵗᵉᵐᵈ)

★왜 이 시험이 있나(§178)★ `GET /api/payment/prices` · `GET /api/payment/plans` 의
`note` 는 **고객이 요금 화면에서 그대로 읽는 문장**이다(PC `licensePriceNotice` 가
서버 문장을 한 글자도 안 고치고 옮긴다). 종전에는 그 자리가 「현재 수기 처리 모드 —
계좌이체 후 어드민에서 수동 연장」 **상수 한 줄**이라, 배포가 어느 모드든 늘 같은
말을 했다. ★10월 판매재개로 `SETTLEBANK_MID` 를 켜면 그 문장이 거짓이 된다★ —
가상계좌가 자동 발급되는데 고객은 「어드민에서 수동 연장」을 읽는다.

★잣대는 «흔적» 이 아니라 «갈리는가» 다★ 두 모드에서 문장이 **달라야** 하고,
두 라우트가 **같은 말** 을 해야 한다(한쪽만 고쳐질 자리다).
"""

import pytest
from fastapi.testclient import TestClient


@pytest.fixture
def client():
    from main import app
    return TestClient(app)


def _notes(client):
    prices = client.get("/api/payment/prices").json()
    plans = client.get("/api/payment/plans").json()
    return prices["note"], plans["note"]


class TestPaymentNoteFollowsMode:
    def test_manual_mode_keeps_the_exact_old_sentence(self, client, monkeypatch):
        """수기 모드(=`SETTLEBANK_MID` 미설정)는 **한 글자도 안 바뀐다**."""
        monkeypatch.setattr("app.services.virtual_account.SETTLEBANK_MID", "")
        price_note, plan_note = _notes(client)
        assert price_note == "현재 수기 처리 모드 — 계좌이체 후 어드민에서 수동 연장"
        assert plan_note == price_note

    def test_auto_mode_stops_saying_manual(self, client, monkeypatch):
        """★이 줄이 결함을 잡는다★ 자동 발급이 켜진 배포는 「수기」라고 말하면 안 된다."""
        monkeypatch.setattr("app.services.virtual_account.SETTLEBANK_MID", "M2200001")
        price_note, plan_note = _notes(client)
        assert "수기" not in price_note
        assert "수동 연장" not in price_note
        assert plan_note == price_note

    def test_auto_mode_says_virtual_account_is_issued_automatically(self, client, monkeypatch):
        """자동 모드에서 고객이 알아야 하는 것 — 가상계좌가 나오고, 입금하면 연장된다."""
        monkeypatch.setattr("app.services.virtual_account.SETTLEBANK_MID", "M2200001")
        price_note, _ = _notes(client)
        assert "가상계좌" in price_note
        assert "자동 연장" in price_note

    def test_auto_mode_does_not_promise_a_button_that_does_not_exist(self, client, monkeypatch):
        """★§178★ 고객이 스스로 발급받는 화면은 아직 0곳이다 — 「여기서」를 약속하지 않는다."""
        monkeypatch.setattr("app.services.virtual_account.SETTLEBANK_MID", "M2200001")
        price_note, _ = _notes(client)
        for promise in ("여기서 발급", "발급 버튼", "아래 버튼"):
            assert promise not in price_note

    def test_two_modes_do_not_say_the_same_thing(self, client, monkeypatch):
        """되돌려 깨뜨리는 잣대 — 상수 한 줄로 되돌리면 이 줄이 빨강이 된다."""
        monkeypatch.setattr("app.services.virtual_account.SETTLEBANK_MID", "")
        manual_note, _ = _notes(client)
        monkeypatch.setattr("app.services.virtual_account.SETTLEBANK_MID", "M2200001")
        auto_note, _ = _notes(client)
        assert manual_note != auto_note

    def test_note_is_never_empty(self, client, monkeypatch):
        """어느 모드든 빈 문자열이면 화면이 결제 방식을 **0글자** 로 말한다."""
        for mid in ("", "M2200001"):
            monkeypatch.setattr("app.services.virtual_account.SETTLEBANK_MID", mid)
            price_note, plan_note = _notes(client)
            assert price_note.strip()
            assert plan_note.strip()
