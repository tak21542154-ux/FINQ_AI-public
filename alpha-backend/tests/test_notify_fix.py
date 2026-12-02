"""_notify 알림 배선 회귀 방지 — 존재하는 send_telegram_alert 를 호출하는지."""
import asyncio
from unittest.mock import patch
import app.engine.scheduled_strategy_engine as eng


def test_notify_calls_send_telegram_alert():
    with patch("app.services.telegram_alert.send_telegram_alert", return_value=True) as snd:
        asyncio.run(eng._notify("체결 알림", "삼성전자 10주"))
    snd.assert_called_once()
    assert "체결 알림" in snd.call_args.args[0]
    assert "삼성전자 10주" in snd.call_args.args[0]


def test_notify_swallows_send_failure():
    """발송 실패해도 예외가 매매 흐름으로 전파되지 않음(fail-safe)."""
    with patch("app.services.telegram_alert.send_telegram_alert", side_effect=RuntimeError("net")):
        asyncio.run(eng._notify("긴급정지", "CB paused"))  # 예외 없이 반환되면 통과
