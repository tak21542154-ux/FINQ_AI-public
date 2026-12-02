"""이미 연동된 고객이 보낸 「여섯 자리 숫자」가 «만료된 연동 코드» 로 읽히던 일.

★왜 있나(2026-09-27 · 조각 ᵈʳᵛ-ˢⁱˣᵈᵍ)★ **국내 종목코드는 여섯 자리다**
(`005930` 삼성전자 · `373220` LG에너지솔루션 …). 그런데 `process_update` 는
연결 코드 갈래를 **사용자 조회보다 먼저** 탔고, 그 갈래의 정규식은 `/link` 없이
맨 여섯 자리도 코드로 받았다. 그래서 **멀쩡히 연동을 끝낸** 고객이 시스템 트레이딩
봇에 종목코드를 보내면 — 트레이딩 봇에 가장 자연스러운 입력이다 — 이 답이 왔다:

    ⚠️ 유효하지 않거나 만료된 코드입니다.
    폰 앱 [설정] → [텔레그램 연동 (6자리 코드)] … 에서 연결 코드를 다시 발급받아
    5분 내에 보내주세요.

연결은 멀쩡한데 **끊겼다고 말한** 것이다. 고객은 연동을 처음부터 다시 했고, 다시
해도(코드를 새로 받아 보내면 성공하므로) 또 종목코드를 보내면 같은 말을 들었다.

이 파일이 못 박는 것 — ⓐ 이미 연동된 회의 맨 여섯 자리는 연동 갈래를 **안 탄다**
ⓑ 그 자리에 「이미 연동되어 있다」는 **조회로 아는 사실**과 «정말 옮겨 붙이려면»
의 길(`/link`)이 같이 선다 ⓒ **미연결 고객의 갈래는 한 글자도 안 바뀐다**.
"""

from __future__ import annotations

import app.services.telegram_chatbot as bot
from app.services.telegram_chatbot import (
    TELEGRAM_LINK_PLACE,
    _try_consume_link_code,
    handle_command,
)

_SAMSUNG = "005930"  # 맨 앞이 0 인 종목코드 — 발급 코드는 100000~999999 라 절대 안 겹친다
_LGES = "373220"     # 발급 코드와 «겹칠 수 있는» 꼴의 종목코드


class _FakeUser:
    id = 7
    full_name = "테스트"
    username = "t"


class _FakeDb:
    def close(self) -> None:
        pass


# ── ⓐ 이미 연동된 회는 연동 갈래를 안 탄다 ───────────────────────────────


def test_이미_연동된_회의_맨_여섯_자리는_연동_시도가_아니다():
    for code in (_SAMSUNG, _LGES):
        assert _try_consume_link_code(None, "100", code, already_linked=True) is None


def test_link_을_붙인_회는_이미_연동돼도_종전대로_시도한다():
    """«다른 계좌로 옮겨 붙이는» 길을 막지 않는다 — 뜻이 분명한 입력이다."""
    reply = _try_consume_link_code(None, "100", f"/link {_SAMSUNG}", already_linked=True)
    assert reply is not None
    assert "유효하지 않거나 만료된 코드" in reply


# ── ⓒ 미연결 고객의 갈래는 한 글자도 안 바뀐다 ───────────────────────────


def test_미연결_회의_맨_여섯_자리는_종전처럼_연동_시도다():
    reply = _try_consume_link_code(None, "100", _SAMSUNG)
    assert reply is not None
    assert "유효하지 않거나 만료된 코드" in reply
    assert TELEGRAM_LINK_PLACE in reply


def test_코드_꼴이_아니면_이미_연동_여부와_무관하게_안_탄다():
    for linked in (True, False):
        assert _try_consume_link_code(None, "100", "/잔고", already_linked=linked) is None


# ── ⓑ 그 여섯 자가 떨어지는 자리가 «연결은 멀쩡하다» 를 말한다 ───────────


def test_이미_연동된_고객의_여섯_자리_답은_연결이_멀쩡하다고_적는다():
    reply = handle_command(None, _FakeUser(), _SAMSUNG)
    assert "이미 연동되어 있습니다" in reply
    assert "다시 보내실 필요가 없습니다" in reply
    # ★«끊겼다» 고 말하던 옛 문구는 0건이다★
    assert "만료된 코드" not in reply
    assert "5분 내에 보내주세요" not in reply


def test_정말_옮겨_붙이려는_고객에게는_그_길을_적는다():
    reply = handle_command(None, _FakeUser(), _SAMSUNG)
    assert f"/link {_SAMSUNG}" in reply


def test_명령_목록은_그대로_같이_나간다():
    reply = handle_command(None, _FakeUser(), _LGES)
    assert "/잔고" in reply and "/예약" in reply


def test_무엇을_하려던_여섯_자인지_단정하지_않는다():
    """종목코드라고 단정하면 «연동 코드를 다시 보낸» 고객에게 거짓말이 된다(§178)."""
    reply = handle_command(None, _FakeUser(), _SAMSUNG)
    assert "종목" not in reply


def test_여섯_자리가_아닌_모르는_명령의_답은_한_글자도_안_바뀐다():
    reply = handle_command(None, _FakeUser(), "안녕하세요")
    assert "인식할 수 없는 명령" in reply
    assert "이미 연동되어 있습니다" not in reply


def test_다섯_자리_일곱_자리는_이_갈래를_안_탄다():
    for t in ("00593", "0059300"):
        reply = handle_command(None, _FakeUser(), t)
        assert "이미 연동되어 있습니다" not in reply


def test_정상_명령이_이_갈래로_새지_않는다():
    reply = handle_command(None, _FakeUser(), "/도움말")
    assert "이미 연동되어 있습니다" not in reply


# ── webhook 한 바퀴 — 실제로 고객에게 나가는 말풍선을 잰다 ────────────────


def _run_update(monkeypatch, *, linked: bool, text: str) -> str:
    sent: list[str] = []
    monkeypatch.setattr(bot, "SessionLocal", lambda: _FakeDb())
    monkeypatch.setattr(bot, "_find_user", lambda db, cid: _FakeUser() if linked else None)
    monkeypatch.setattr(bot, "send_message", lambda cid, msg: sent.append(msg) or True)
    bot.process_update({"message": {"chat": {"id": "100"}, "text": text}})
    assert len(sent) == 1
    return sent[0]


def test_연동된_고객이_종목코드를_보내면_끊겼다는_말이_안_간다(monkeypatch):
    msg = _run_update(monkeypatch, linked=True, text=_SAMSUNG)
    assert "만료된 코드" not in msg
    assert "이미 연동되어 있습니다" in msg


def test_미연동_고객이_틀린_코드를_보내면_종전_안내가_그대로_간다(monkeypatch):
    msg = _run_update(monkeypatch, linked=False, text=_SAMSUNG)
    assert "유효하지 않거나 만료된 코드" in msg
    assert TELEGRAM_LINK_PLACE in msg
