"""코인 주문 거절 문구 — 고객이 «갈 수 있는 자리» 를 말한다 (2026-09-17).

★고객이 겪던 일★ 거래소 API 키를 아직 안 건 고객이 코인 매수를 누르면 400 이
돌아오고, 폰·PC 는 그 `detail` 을 **그대로** 화면에 옮긴다
(폰 `src/lib/cryptoToggleFailNote.ts` — "사유를 해석하지 않는다. 받은 말을 그대로
전한다"). 그 말이 이랬다:

    「upbit API KEY 미등록. /api/crypto/exchange-key 에서 먼저 등록하세요.」

`/api/crypto/exchange-key` 는 **고객이 열 수 없는 주소**다. 고객이 실제로 갈 자리는
PC 마이페이지의 「🔗 코인 거래소 연결」이고, 같은 저장소의 **읽기** 경로는 이미
그렇게 말하고 있었다(`crypto.py` 잔고 · `coin_portfolio.py` 보유코인 — 둘 다 주석에
「주문 API 는 이미 API KEY 미등록 을 말한다」고 적어 두었다). 정작 **돈이 걸린 쓰기**
경로만 옛말이었다. 전략 시작(`POST /strategy/{id}/start`)은 한술 더 떠서 할 일을
**한 글자도** 적지 않았다 — 「upbit API KEY 미등록」이 전부였다.

여기서 못질하는 계약:
  · 고객이 읽는 사유에 **API 경로가 없다**
  · 거래소를 **한글 이름**으로 말한다(코드 `upbit` 가 아니라 「업비트」)
  · 고객이 갈 **자리**(PC 마이페이지 코인 거래소 연결)를 말한다
  · 이미 다른 거래소를 연결해 둔 고객에게는 그 사실도 함께 말한다
  · 모르는 거래소 코드에 한글 이름을 **지어내지 않는다**(§178)
  · 키가 «만료»·«권한 부족» 이라고 단정하지 않는다 — 확인한 것은 '없다' 뿐이다
"""

import pytest
from unittest.mock import patch
from fastapi.testclient import TestClient

from app.api.routes.crypto import _no_exchange_key_detail


def _detail(exchange: str, linked: list[str]):
    """`_linked_exchanges` 만 갈아 끼우고 문장을 받는다(DB 없이 판정만 잰다)."""
    with patch("app.api.routes.crypto._linked_exchanges", return_value=linked):
        return _no_exchange_key_detail(db=None, user_id=1, exchange=exchange)


class TestNoApiPathInDetail:
    """★이 조각이 고친 것★ 고객이 할 수 있는 일이 하나도 없는 글자를 뺀다."""

    @pytest.mark.parametrize("linked", [[], ["bithumb"], ["bithumb", "coinone"]])
    def test_어느_갈래에서도_api_경로가_없다(self, linked):
        d = _detail("upbit", linked)
        assert "/api/" not in d, d
        assert "exchange-key" not in d, d

    @pytest.mark.parametrize("linked", [[], ["bithumb"]])
    def test_고객이_갈_자리를_말한다(self, linked):
        d = _detail("upbit", linked)
        assert "코인 거래소 연결" in d, d
        assert "PC 프로그램" in d, d


class TestExchangeNameIsHuman:

    @pytest.mark.parametrize("code,label", [
        ("upbit", "업비트"), ("bithumb", "빗썸"), ("coinone", "코인원"),
    ])
    def test_거래소를_한글_이름으로_부른다(self, code, label):
        d = _detail(code, [])
        assert label in d, d
        assert code not in d, d

    def test_모르는_코드는_지어내지_않고_그대로_적는다(self):
        """★§178★ 레지스트리에 없는 코드에 한글 이름을 붙이지 않는다."""
        d = _detail("zzz_unknown", [])
        assert "zzz_unknown" in d, d


class TestAlreadyLinkedElsewhere:
    """이미 다른 거래소를 연결해 둔 고객에게 «모르는 채로» 말하지 않는다."""

    def test_연결된_다른_거래소를_이름으로_알려준다(self):
        d = _detail("upbit", ["bithumb", "coinone"])
        assert "빗썸" in d and "코인원" in d, d

    def test_그래도_등록하는_자리는_함께_적는다(self):
        """잔고 조회와 달리 «이 주문» 은 그 거래소 키가 없으면 못 나간다 —
        연결된 곳만 알려 주고 끝내면 할 일이 사라진다."""
        d = _detail("upbit", ["bithumb"])
        assert "코인 거래소 연결" in d, d

    def test_지금_고른_거래소는_연결목록에_섞이지_않는다(self):
        """`_linked_exchanges` 가 이 거래소를 담아 와도(경합) 「업비트가 연결돼 있다」고
        말하면 안 된다 — 지금 그 키를 못 찾아서 여기 온 것이다."""
        d = _detail("upbit", ["upbit"])
        assert "지금 연결된 거래소는" not in d, d


class TestSaysOnlyWhatItKnows:
    """★§178★ 확인한 것은 «활성 자격증명이 한 건도 없다» 뿐이다."""

    @pytest.mark.parametrize("word", ["만료", "권한", "잘못", "무효"])
    def test_원인을_단정하지_않는다(self, word):
        assert word not in _detail("upbit", []), word

    def test_자동매매라는_말을_쓰지_않는다(self):
        """컴플라이언스 — '자동매매' 금지, '시스템 트레이딩'."""
        assert "자동매매" not in _detail("upbit", [])


@pytest.fixture
def client():
    from main import app
    return TestClient(app)


@pytest.fixture
def auth_headers(client):
    resp = client.post("/api/auth/login", json={"username": "admin", "password": "admin1234"})
    if resp.status_code == 200:
        return {"Authorization": f"Bearer {resp.json().get('access_token', '')}"}
    return {"Authorization": "Bearer test_token"}


class TestOrderRouteActuallySendsIt:
    """순수 판정만 재면 «만들었지만 아무도 안 쓴다» 를 놓친다 — 라우트로 한 번 태운다."""

    def test_주문_거절_본문에_api_경로가_없다(self, client, auth_headers):
        with patch("app.api.routes.crypto._get_user_exchange_cred", return_value=None), \
             patch("app.api.routes.crypto._linked_exchanges", return_value=[]):
            resp = client.post(
                "/api/crypto/order",
                headers=auth_headers,
                # ★가격을 넣는다(2026-10-18)★ 지정가(기본값)인데 가격이 없으면
                #   이 회차가 보려는 "API 키 없음" 보다 먼저 "지정가는 가격이
                #   필요합니다"(400) 가 뜬다 — 이 테스트의 관심사가 아니므로
                #   가격을 채워 그 검증을 통과시킨다.
                json={
                    "exchange": "upbit", "symbol": "BTC", "side": "buy",
                    "quantity": 0.001, "price": 50_000_000,
                },
            )
        assert resp.status_code == 400, resp.text
        detail = resp.json().get("detail", "")
        assert "/api/" not in detail, detail
        assert "업비트" in detail and "코인 거래소 연결" in detail, detail
