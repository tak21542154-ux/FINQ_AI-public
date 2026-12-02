"""코인 주문 — 거래소 «접속»이 안 된 회에 할 말 (2026-10-01).

★고객이 겪던 일★ 거래소 키를 **이미 걸어 둔** 고객이 코인 [매수]·[매도] 를 누르면,
서버는 그 키로 거래소에 붙어 보고(`adapter.connect()` = 잔고 조회 한 번) 실패하면
500 을 돌려준다. 폰·PC 는 그 `detail` 을 **그대로** 화면에 옮긴다. 그 말이 이랬다:

    「upbit 연결 실패」

두 가지가 틀렸다 ::
  ⑴ 거래소를 **영문 코드**로 불렀다 — 같은 핸들러 스무 줄 위의 키 미등록 갈래
     (`_no_exchange_key_detail`)는 2026-09-17 에 이미 「업비트」로 옮겨졌다.
     ★한 화면 안에서 같은 거래소를 두 글자로 부르고 있었다.★
  ⑵ ★「내 주문이 나갔는가」에 한 글자도 답하지 않았다.★ 돈이 걸린 자리에서 고객이
     가장 먼저 알아야 하는 것인데, 체결을 기다릴지 다시 누를지 알 수 없었다.

여기서 못질하는 계약:
  · 거래소를 **한글 이름**으로 말한다(코드 `upbit` 가 아니라 「업비트」)
  · ★주문이 거래소로 나가지 «않았다»는 사실을 말한다★ — 제어흐름이 보증한다
  · 원인(키 만료·권한·IP)을 **단정하지 않는다**(§178 — `connect()` 는 예외를 삼킨다)
  · 모르는 거래소 코드에 한글 이름을 **지어내지 않는다**
  · 데스크톱이 국내 선물옵션 게이트를 가르는 토큰(`backendOrderFailText.ts`
    `isOrderNotSentMessage`)을 **쓰지 않는다** — 쓰면 남의 갈래로 분류된다
  · 이름표를 **두 벌로 만들지 않는다** — 같은 파일의 `_exchange_label` 한 벌만 본다
"""

import inspect

import pytest
from unittest.mock import patch
from fastapi.testclient import TestClient

from app.api.routes.crypto import _connect_failed_detail


class TestExchangeNameIsHuman:
    """⑴ 영문 코드가 고객에게 읽히지 않는다."""

    @pytest.mark.parametrize("code,label", [
        ("upbit", "업비트"), ("bithumb", "빗썸"), ("coinone", "코인원"),
    ])
    def test_거래소를_한글_이름으로_부른다(self, code, label):
        d = _connect_failed_detail(code)
        assert label in d, d
        assert code not in d, d

    def test_모르는_코드는_지어내지_않고_그대로_적는다(self):
        """★§178★ 레지스트리에 없는 코드에 한글 이름을 붙이지 않는다.
        '기타 거래소' 로 뭉개면 고객이 무엇을 보는지 알 수 없게 된다."""
        d = _connect_failed_detail("zzz_unknown")
        assert "zzz_unknown" in d, d

    def test_이름표를_두_벌로_만들지_않는다(self):
        """★표를 복사하면 또 갈린다★ 이 함수 안에 한글 거래소 이름이 **리터럴로**
        적혀 있으면, 레지스트리가 바뀌어도 이 문장만 낡는다."""
        src = inspect.getsource(_connect_failed_detail)
        body = src.split('"""')[-1]  # 독스트링(사유를 적는 자리)은 제외한다
        for label in ("업비트", "빗썸", "코인원"):
            assert label not in body, f"{label} 이 리터럴로 적혀 있다"
        assert "_exchange_label" in body, body


class TestSaysWhetherTheOrderWentOut:
    """⑵ ★이 조각의 고객 가치★ 「내 주문이 나갔는가」에 답한다."""

    @pytest.mark.parametrize("code", ["upbit", "bithumb", "coinone"])
    def test_주문이_전송되지_않았다고_말한다(self, code):
        d = _connect_failed_detail(code)
        assert "전송되지 않았습니다" in d, d

    def test_다시_눌러도_이중주문이_아니라고_말한다(self, ):
        """고객이 가장 두려워하는 것이다 — 「두 번 눌러서 두 번 사면 어쩌지」."""
        d = _connect_failed_detail("upbit")
        assert "두 번" in d, d

    def test_고객이_확인할_자리를_말한다(self):
        d = _connect_failed_detail("upbit")
        assert "코인 거래소 연결" in d, d

    def test_고객이_열_수_없는_api_경로를_적지_않는다(self):
        d = _connect_failed_detail("upbit")
        assert "/api/" not in d, d
        assert "exchange-key" not in d, d


class TestSaysOnlyWhatItKnows:
    """★§178★ `connect()` 는 예외를 `logger.error` 로 삼키고 `False` 만 준다 —
    키가 틀렸는지·IP 허용 목록인지·거래소가 죽었는지 이 자리는 **모른다**."""

    @pytest.mark.parametrize("word", ["만료", "권한", "잘못", "무효", "IP 허용"])
    def test_원인을_단정하지_않는다(self, word):
        assert word not in _connect_failed_detail("upbit"), word

    def test_auth_갈래의_안내문을_빌려쓰지_않는다(self):
        """`AUTH_HINT` 는 거래소가 키를 **명시적으로 거절한** 갈래의 말이다."""
        from app.services.upstream_error_text import AUTH_HINT
        assert AUTH_HINT not in _connect_failed_detail("upbit")

    def test_자동매매라는_말을_쓰지_않는다(self):
        """컴플라이언스 — '자동매매' 금지, '시스템 트레이딩'."""
        assert "자동매매" not in _connect_failed_detail("upbit")


class TestDoesNotCollideWithDesktopClassifier:
    """★소스로 셌다★ `alpha-desktop/src/lib/backendOrderFailText.ts`
    `isOrderNotSentMessage` 는 아래 세 토막으로 **국내 선물옵션** 실주문 게이트를
    가른다. 코인 주문 실패가 그 글자를 쓰면 남의 갈래로 분류된다."""

    @pytest.mark.parametrize("token", ["주문 미전송", "_LIVE_ORDER_ENABLED", "실주문 경로 비활성"])
    def test_데스크톱이_읽는_토큰을_쓰지_않는다(self, token):
        assert token not in _connect_failed_detail("upbit"), token

    def test_내부_변수명을_화면에_내지_않는다(self):
        d = _connect_failed_detail("upbit")
        assert "adapter" not in d and "connect" not in d, d


# ── 라우트로 한 번 태운다 ──────────────────────────────────────────────────
# 순수 판정만 재면 «만들었지만 아무도 안 쓴다» 를 놓친다.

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


class _NeverConnectsAdapter:
    """거래소가 하던 일을 그 자리에서 그대로 재현한다 — `connect()` 가 `False`.

    ★주문 메서드가 불렸는지 기록한다★ 「주문은 전송되지 않았습니다」 를 글자로만
    적어 두면 다음 사람이 그 위를 고치고도 시험이 통과한다. 실제로 **안 불렸음**을 본다.
    """

    def __init__(self):
        self.order_calls: list[str] = []

    async def connect(self, access_key, secret_key):
        return False

    async def disconnect(self):
        return None

    def _rec(self, name):
        async def f(*a, **k):
            self.order_calls.append(name)
            return {}
        return f

    def __getattr__(self, name):
        if name.startswith(("buy_", "sell_")):
            return self._rec(name)
        raise AttributeError(name)


class _Cred:
    access_key_enc = "x"
    secret_key_enc = "y"


class TestOrderRouteActuallySendsIt:

    def test_주문_실패_본문이_한글_이름과_미전송을_말한다(self, client, auth_headers):
        adapter = _NeverConnectsAdapter()
        with patch("app.api.routes.crypto._get_user_exchange_cred", return_value=_Cred()), \
             patch("app.models.exchange_credential.ExchangeCredential.decrypt", staticmethod(lambda v: "k")), \
             patch("app.services.license_service.is_license_valid", return_value=True), \
             patch("app.adapters.crypto_factory.get_crypto_exchange", return_value=adapter):
            # ★라이선스를 유효로 둔다(2026-10-28 WO-L1)★ 실자금 문지기가 키 확인 뒤에 서서
            #   테스트 유저(라이선스 없음)를 403 으로 막는다 — 이 테스트의 관심사는 그 뒤다.
            resp = client.post(
                "/api/crypto/order",
                headers=auth_headers,
                # ★가격을 넣는다(2026-10-18)★ 지정가(기본값)인데 가격이 없으면
                #   이 회차가 보려는 "거래소 연결 실패"(500) 보다 먼저 "지정가는
                #   가격이 필요합니다"(400) 가 뜬다 — 이 테스트의 관심사가 아니다.
                json={
                    "exchange": "upbit", "symbol": "BTC", "side": "buy",
                    "quantity": 0.001, "price": 50_000_000,
                },
            )
        assert resp.status_code == 500, resp.text
        detail = resp.json().get("detail", "")
        assert "업비트" in detail, detail
        assert "upbit" not in detail, detail
        assert "전송되지 않았습니다" in detail, detail
        # ★글자가 아니라 사실을 본다★ 매수·매도가 한 번도 안 불렸다.
        assert adapter.order_calls == [], adapter.order_calls
