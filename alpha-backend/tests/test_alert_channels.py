"""v12 알림 멀티 채널 (디스코드 + 슬랙 webhook) 테스트 (2026-05-19).

- 게이트: 인증 필요
- discord_alert / slack_alert 의 URL 검증 + httpx 모킹
- alert_fanout: 채널별 활성화 토글 동작
- API: 채널 등록 + 조회 + 테스트 발송
"""
import os
import sys
import uuid

import pytest
import httpx
from fastapi.testclient import TestClient

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import main  # noqa: E402
from app.db.database import SessionLocal  # noqa: E402
from app.models.models import User  # noqa: E402
from app.services.discord_alert import send_discord  # noqa: E402
from app.services.slack_alert import send_slack  # noqa: E402
from app.services import alert_fanout as fanout  # noqa: E402
from app.services.alert_fanout import notify_user, send_test_to_user  # noqa: E402

client = TestClient(main.app)


# ─── 게이트 ───────────────────────────────────────────────────────


def test_alert_channels_get_requires_auth():
    assert client.get("/api/user/alert-channels").status_code in (401, 403)


def test_alert_channels_put_requires_auth():
    assert client.put("/api/user/alert-channels", json={}).status_code in (401, 403)


def test_alert_channels_test_requires_auth():
    assert client.post("/api/user/alert-channels/test").status_code in (401, 403)


# ─── 서비스 단위 (네트워크 없이) ─────────────────────────────────


def test_discord_rejects_invalid_url():
    assert send_discord("", "test") is False
    assert send_discord("http://evil.example.com/webhook", "test") is False
    assert send_discord("https://hooks.slack.com/services/x", "test") is False


def test_slack_rejects_invalid_url():
    assert send_slack("", "test") is False
    assert send_slack("https://discord.com/api/webhooks/x/y", "test") is False


def test_discord_calls_httpx(monkeypatch):
    """유효 URL 이면 httpx.post 호출."""
    calls = []

    def fake_post(url, json=None, timeout=None):
        calls.append({"url": url, "json": json})
        return _FakeResponse(200)

    monkeypatch.setattr(httpx, "post", fake_post)
    ok = send_discord(
        "https://discord.com/api/webhooks/123/abc",
        "hello",
        embed_title="제목",
        embed_fields=[{"name": "k", "value": "v"}],
    )
    assert ok is True
    assert len(calls) == 1
    assert calls[0]["json"]["content"] == "hello"
    assert calls[0]["json"]["embeds"][0]["title"] == "제목"


def test_slack_calls_httpx(monkeypatch):
    calls = []
    monkeypatch.setattr(httpx, "post", lambda url, json=None, timeout=None: (calls.append({"url": url, "json": json}), _FakeResponse(200))[1])
    ok = send_slack("https://hooks.slack.com/services/T/B/X", "body", title="제목")
    assert ok is True
    assert calls[0]["json"]["text"] == "body"


def test_discord_handles_http_error(monkeypatch):
    monkeypatch.setattr(httpx, "post", lambda *a, **kw: _FakeResponse(500))
    assert send_discord("https://discord.com/api/webhooks/123/abc", "x") is False


# ─── fanout 통합 ──────────────────────────────────────────────────


class _FakeResponse:
    def __init__(self, status: int):
        self.status_code = status

    def raise_for_status(self):
        if self.status_code >= 400:
            raise httpx.HTTPStatusError("err", request=None, response=None)


@pytest.fixture
def db_user():
    db = SessionLocal()
    suffix = uuid.uuid4().hex[:8]
    u = User(
        username=f"alert_{suffix}",
        email=f"alert_{suffix}@test.com",
        hashed_password="x",
        full_name=f"Alert Test {suffix}",
        is_active=True,
        is_admin=False,
        telegram_alerts_enabled=False,
        discord_alerts_enabled=False,
        slack_alerts_enabled=False,
    )
    db.add(u)
    db.commit()
    db.refresh(u)
    yield db, u
    db.query(User).filter(User.id == u.id).delete()
    db.commit()
    db.close()


def test_fanout_no_channels_active(db_user, monkeypatch):
    db, u = db_user
    r = notify_user(db, u.id, title="t", message="m")
    assert r["channels_tried"] == []
    assert r["channels_ok"] == []


def test_fanout_discord_only(db_user, monkeypatch):
    db, u = db_user
    u.discord_webhook_url = "https://discord.com/api/webhooks/123/abc"
    u.discord_alerts_enabled = True
    db.commit()

    calls = []
    monkeypatch.setattr(httpx, "post", lambda url, json=None, timeout=None: (calls.append(url), _FakeResponse(200))[1])

    r = notify_user(db, u.id, title="제목", message="본문")
    assert "discord" in r["channels_tried"]
    assert "discord" in r["channels_ok"]
    assert r["discord"] is True
    assert "slack" not in r["channels_tried"]


def test_fanout_partial_failure(db_user, monkeypatch):
    """디스코드 실패해도 슬랙은 시도 + ok 결과는 슬랙만 표시."""
    db, u = db_user
    u.discord_webhook_url = "https://discord.com/api/webhooks/123/abc"
    u.discord_alerts_enabled = True
    u.slack_webhook_url = "https://hooks.slack.com/services/T/B/X"
    u.slack_alerts_enabled = True
    db.commit()

    def fake_post(url, json=None, timeout=None):
        if "discord" in url:
            return _FakeResponse(500)
        return _FakeResponse(200)

    monkeypatch.setattr(httpx, "post", fake_post)

    r = notify_user(db, u.id, title="t", message="m")
    assert r["discord"] is False
    assert r["slack"] is True
    assert "slack" in r["channels_ok"]
    assert "discord" not in r["channels_ok"]


def test_send_test_to_user_helper(db_user, monkeypatch):
    db, u = db_user
    u.discord_webhook_url = "https://discord.com/api/webhooks/123/abc"
    u.discord_alerts_enabled = True
    db.commit()
    monkeypatch.setattr(httpx, "post", lambda *a, **kw: _FakeResponse(200))
    r = send_test_to_user(db, u.id)
    assert r["discord"] is True


# ── 테스트 메시지가 «실제로 오는 것» 만 말한다(§178 · 2026-10-02) ──────────────
# ★이 글귀는 고객이 방금 등록한 그 채널로 날아간다★ 종전에는 「체결/일일리포트/만료
#   알림이 이 채널로 전송됩니다」 라고 적었는데 셋 중 **둘이 0건**이었다 — 셈은
#   `alert_fanout.CHANNEL_DELIVERS_NOTICE` 머리말에 있다. 디스코드를 등록한 고객이
#   그 한 통을 「이제 체결이 여기로 온다」 는 확인으로 읽고 앱 「알림」·푸시를 안 봤다.

def _test_message(monkeypatch, db, user_id: int) -> str:
    """고객 채널로 실제로 날아가는 본문을 가로채 돌려준다(통은 안 나간다)."""
    sent: list[str] = []

    def _grab(url, *a, **kw):
        body = (kw.get("json") or {}).get("content") or ""
        if body:
            sent.append(body)
        return _FakeResponse(200)

    monkeypatch.setattr(httpx, "post", _grab)
    send_test_to_user(db, user_id)
    assert sent, "테스트 통이 한 통도 안 나갔다 — 본문을 셀 수 없다"
    return sent[0]


def test_test_message_promises_only_the_expiry_notice(db_user, monkeypatch):
    """★셋 중 참인 하나만 약속한다★ 체결·일일리포트는 이 채널로 0건이다."""
    db, u = db_user
    u.discord_webhook_url = "https://discord.com/api/webhooks/123/abc"
    u.discord_alerts_enabled = True
    db.commit()
    body = _test_message(monkeypatch, db, u.id)

    assert fanout.CHANNEL_DELIVERS_NOTICE in body
    # ★거짓이던 두 낱말이 돌아오지 않는다★
    assert "일일리포트" not in body
    assert "체결/일일리포트/만료알림" not in body


def test_test_message_says_where_fills_actually_arrive(db_user, monkeypatch):
    """★체결을 «안 온다» 고만 하면 고객은 어디를 볼지 모른다★ 오는 곳을 같이 적는다."""
    db, u = db_user
    u.discord_webhook_url = "https://discord.com/api/webhooks/123/abc"
    u.discord_alerts_enabled = True
    db.commit()
    body = _test_message(monkeypatch, db, u.id)

    assert fanout.FILL_NOTICE_PLACE in body
    # 「체결」 을 말하는 그 한 번이 «어디로 오는가» 와 붙어 있다 — 떼면 거짓으로 돌아간다.
    assert f"체결 알림은 {fanout.FILL_NOTICE_PLACE}로" in body


def test_fill_fanout_has_no_production_caller():
    """★위 글귀의 근거를 못 박는다★ 체결을 이 채널로 보내는 함수는 있지만 운영
    코드에서 부르는 곳이 **0곳**이다. 누가 이으면 이 시험이 빨개지고, 그때
    테스트 메시지 글귀도 같이 고쳐야 한다(안 고치면 다시 거짓이 된다).
    """
    import pathlib

    root = pathlib.Path(fanout.__file__).resolve().parent.parent  # app/
    hits = []
    for f in root.rglob("*.py"):
        if f.name == "alert_fanout.py":
            continue
        txt = f.read_text(encoding="utf-8", errors="ignore")
        # 주석·문서를 세면 거짓이 된다 — 실제 호출 꼴만 센다.
        if "notify_trade_fill(" in txt.replace("`notify_trade_fill(", ""):
            hits.append(str(f.relative_to(root)))
    assert hits == [], f"체결 fanout 에 운영 호출자가 생겼다: {hits}"
    assert callable(fanout.notify_trade_fill)


# ─── 실패 «사유» (2026-10-02 · 조각 ᵈʳᵛ-ᵃᶜᵗˢᵗ ⑵) ────────────────────
#
# ★무엇을 못 박는가★ 종전에는 `notify_user` 가 채널마다 ``True/False`` 만 줘서
#   「webhook 을 지워 영영 안 되는 주소」와 「지금 잠깐 안 되는 회」가 한 값이었다.
#   고객 화면은 그래서 「잠시 후 다시 시도해주세요」만 되풀이할 수밖에 없었고,
#   그 채널로 오는 **라이선스 만료 안내**를 못 받은 채 이용이 끊겼다.

from app.services.channel_fail_reason import (  # noqa: E402
    REASON_BAD_URL,
    REASON_FORBIDDEN,
    REASON_GONE,
    REASON_NO_BOT_TOKEN,
    REASON_RATE_LIMITED,
    REASON_UPSTREAM,
    channel_fail_text,
    classify_http_failure,
    status_code_of,
)
from app.services.discord_alert import send_discord_detailed  # noqa: E402
from app.services.slack_alert import send_slack_detailed  # noqa: E402


class _FakeErrResponse:
    """`HTTPStatusError.response` 자리에 설 것 — 상태 코드만 든다."""

    def __init__(self, status: int):
        self.status_code = status


def _raiser(status: int):
    """`httpx.post` 대역 — `raise_for_status()` 가 그 상태 코드를 들고 터진다."""

    class _R:
        status_code = status

        def raise_for_status(self):
            raise httpx.HTTPStatusError(
                "err", request=None, response=_FakeErrResponse(status)
            )

    return lambda *a, **kw: _R()


def test_classify_maps_only_codes_it_knows():
    assert classify_http_failure(404) == REASON_GONE
    assert classify_http_failure(410) == REASON_GONE
    assert classify_http_failure(401) == REASON_FORBIDDEN
    assert classify_http_failure(403) == REASON_FORBIDDEN
    assert classify_http_failure(429) == REASON_RATE_LIMITED
    # ★모르는 코드를 지어내지 않는다★ 500·418 둘 다 「닿지 못했다」로만 읽는다.
    assert classify_http_failure(500) == REASON_UPSTREAM
    assert classify_http_failure(418) == REASON_UPSTREAM
    # ★아예 닿지 못한 회(타임아웃·DNS)는 상태 코드가 0건이다★
    assert classify_http_failure(None) == REASON_UPSTREAM


def test_status_code_of_invents_nothing():
    assert status_code_of(ValueError("x")) is None
    assert status_code_of(
        httpx.HTTPStatusError("e", request=None, response=None)
    ) is None
    assert status_code_of(
        httpx.HTTPStatusError("e", request=None, response=_FakeErrResponse(404))
    ) == 404


def test_fail_text_says_nothing_when_reason_unknown():
    """★모르면 ``None``★ — 화면은 그 회에 사유를 한 글자도 안 적는다(§178)."""
    assert channel_fail_text("디스코드", None) is None
    assert channel_fail_text("디스코드", "made_up_code") is None


def test_fail_text_carries_the_channel_name_customers_see():
    txt = channel_fail_text("디스코드", REASON_GONE)
    assert txt and "디스코드" in txt
    # ★「다시 등록」 까지 말해야 고객이 스스로 되돌릴 수 있다★
    assert "다시 등록" in txt


def test_fail_text_never_leaks_tokens_or_urls():
    """예외 원문·webhook 주소·봇 토큰은 한 글자도 안 싣는다."""
    for reason in (REASON_BAD_URL, REASON_GONE, REASON_FORBIDDEN,
                   REASON_RATE_LIMITED, REASON_UPSTREAM, REASON_NO_BOT_TOKEN):
        txt = channel_fail_text("디스코드", reason)
        assert txt
        for leak in ("http", "token", "Traceback", "Error", "bot"):
            assert leak not in txt, (reason, leak, txt)


def test_discord_detailed_separates_gone_from_transient(monkeypatch):
    """★같은 ``False`` 였던 둘이 갈라진다★ 404 는 영영, 500 은 잠시 후."""
    url = "https://discord.com/api/webhooks/123/abc"
    monkeypatch.setattr(httpx, "post", _raiser(404))
    assert send_discord_detailed(url, "x") == (False, REASON_GONE)
    monkeypatch.setattr(httpx, "post", _raiser(500))
    assert send_discord_detailed(url, "x") == (False, REASON_UPSTREAM)


def test_slack_detailed_reads_the_same_404(monkeypatch):
    """두 채널이 같은 404 를 **같게** 읽는다 — 한 고장이 두 가지로 읽히면 안 된다."""
    monkeypatch.setattr(httpx, "post", _raiser(404))
    assert send_slack_detailed("https://hooks.slack.com/services/T/B/X", "x") == (
        False, REASON_GONE
    )


def test_detailed_rejects_invalid_url_before_network():
    """네트워크를 타기도 전에 막은 회는 사유가 「주소 모양이 아니다」 다."""
    assert send_discord_detailed("", "x") == (False, REASON_BAD_URL)
    assert send_slack_detailed("https://discord.com/api/webhooks/x/y", "x") == (
        False, REASON_BAD_URL
    )


def test_bool_faces_are_unchanged():
    """★부르는 자리를 한 곳도 안 고쳤다★ 종전 얼굴은 여전히 ``bool`` 이다."""
    assert send_discord("", "x") is False
    assert send_slack("", "x") is False


def test_fanout_carries_discord_reason_to_the_customer(db_user, monkeypatch):
    """★이 회차의 고객 가치★ webhook 을 지운 고객이 그 사실을 읽는다."""
    db, u = db_user
    u.discord_alerts_enabled = True
    u.discord_webhook_url = "https://discord.com/api/webhooks/1/x"
    db.commit()
    monkeypatch.setattr(httpx, "post", _raiser(404))

    r = notify_user(db, u.id, title="t", message="m")
    assert r["discord"] is False
    assert r["channels_tried"] == ["discord"]
    assert r["channels_ok"] == []
    reason = r["channel_reasons"]["discord"]
    assert "디스코드" in reason and "다시 등록" in reason


def test_fanout_reasons_key_always_present(db_user):
    """종전 칸은 하나도 안 바뀌고, 새 칸은 **언제나 있다**(읽는 쪽이 터지지 않게)."""
    db, u = db_user
    r = notify_user(db, u.id, title="t", message="m")
    assert r["channels_tried"] == [] and r["channels_ok"] == []
    assert r["channel_reasons"] == {}


def test_fanout_says_nothing_when_it_cannot_know(db_user, monkeypatch):
    """★상태 코드가 없는 회도 사유를 지어내지 않는다★ — 「닿지 못했다」까지만."""
    db, u = db_user
    u.slack_alerts_enabled = True
    u.slack_webhook_url = "https://hooks.slack.com/services/T/B/X"
    db.commit()
    monkeypatch.setattr(httpx, "post", lambda *a, **kw: (_ for _ in ()).throw(
        httpx.ConnectTimeout("timeout")))

    r = notify_user(db, u.id, title="t", message="m")
    assert r["slack"] is False
    txt = r["channel_reasons"]["slack"]
    assert "닿지 못했습니다" in txt
    # 「주소가 없다」·「권한」 같은 짐작은 0글자다.
    assert "없다" not in txt and "권한" not in txt


def test_fanout_tells_the_customer_it_is_not_their_fault(db_user, monkeypatch):
    """★서버에 봇이 없는 회★ 고객이 할 수 있는 일이 0개임을 말한다."""
    db, u = db_user
    u.telegram_alerts_enabled = True
    u.telegram_chat_id = "123456789"
    db.commit()
    monkeypatch.setattr("app.services.telegram_alert._get_token", lambda: "")

    r = notify_user(db, u.id, title="t", message="m")
    assert r["telegram"] is False
    txt = r["channel_reasons"]["telegram"]
    assert "회원님 설정 문제가 아닙니다" in txt
    # ★봇 토큰 값은 한 글자도 안 나간다★
    assert "token" not in txt.lower()
