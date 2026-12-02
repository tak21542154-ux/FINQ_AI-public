"""★「오늘 PnL」 을 말하는 세 채널이 ⟪확정 전 청산⟫ 을 모두 적는가★ (2026-10-08)

★왜 ⟪세 채널을 한 시험이⟫ 묶나 — 직전 조각의 교훈이다★
`by_asset_class` 를 그리는 세 자리는 판정을 call site 마다 베껴 써서
★AI 컨텍스트 한 곳이 끝까지 안 고쳐졌다★(`90fd1bd10` 이 그것을 닫았다).
그래서 이 시험은 ⟪글자⟫ 가 아니라 ⟪세 자리가 같은 한 벌을 읽는가⟫ 를 못박는다 —
한 곳만 고쳐지는 날이 다시 오면 여기가 빨개진다.

★세 채널★ 텔레그램 `/잔고` · 텔레그램 `/수익` · AI 코파일럿 컨텍스트.
(폰 「통합 포트폴리오」는 같은 `summary` 를 HTTP 로 받는다 — 그 화면은 별 조각이다.)
"""
import pytest

from app.api.routes.ai_copilot import _build_context_block
from app.services.portfolio_pnl_text import (
    PNL_UNCONFIRMED_TAIL,
    today_pnl_unconfirmed_note,
)
from app.services.telegram_chatbot import _fmt_krw, handle_command

NOTE_1 = today_pnl_unconfirmed_note(1)


class FakeUser:
    id = 1
    username = "tester"
    is_active = True


def _snap(unconfirmed_exits: int | None, pnl_krw: float = 500_000.0):
    cell = {
        "asset_krw": 0.0, "cash_krw": 0.0, "count": 0, "running": 0,
        "pct": 0.0, "asset_known": True, "cash_known": True,
    }
    summary = {
        "total_krw": 0.0, "asset_krw": 0.0, "cash_krw": 0.0,
        "today_pnl_krw": pnl_krw, "today_pnl_pct": 0.0,
        "today_pnl_pct_known": False,
        "instance_count": 1, "running_count": 0,
        "notice": "",
        "today_pnl_notice": today_pnl_unconfirmed_note(unconfirmed_exits),
    }
    if unconfirmed_exits is not None:
        summary["unconfirmed_exits"] = unconfirmed_exits
        summary["today_pnl_confirmed"] = unconfirmed_exits == 0
    return {
        "summary": summary,
        "by_asset_class": {"stock": cell},
        "scheduled": {"pending": 0, "entered": 0, "exited_today": 2},
    }


def _context(monkeypatch, snap) -> str:
    monkeypatch.setattr(
        "app.api.routes.ai_copilot.build_user_portfolio", lambda db, user: snap
    )
    return _build_context_block(db=None, user=FakeUser())  # type: ignore[arg-type]


def _bot(monkeypatch, snap, cmd: str) -> str:
    monkeypatch.setattr(
        "app.services.telegram_chatbot.build_user_portfolio", lambda db, user: snap
    )
    return handle_command(db=None, user=FakeUser(), text=cmd)  # type: ignore[arg-type]


CHANNELS = ("/잔고", "/수익", "ai-context")


def _render(monkeypatch, snap, channel: str) -> str:
    if channel == "ai-context":
        return _context(monkeypatch, snap)
    return _bot(monkeypatch, snap, channel)


# ── 셋 다 적는다 ─────────────────────────────────────────────────────────────

@pytest.mark.parametrize("channel", CHANNELS)
def test_every_channel_says_the_sum_is_not_final(monkeypatch, channel):
    """★이 회차가 고친 것★ 접수만 된 청산이 섞인 합계에 그 사실이 선다."""
    out = _render(monkeypatch, _snap(1), channel)
    assert NOTE_1 in out
    assert PNL_UNCONFIRMED_TAIL in out


@pytest.mark.parametrize("channel", CHANNELS)
def test_every_channel_counts_how_many(monkeypatch, channel):
    """「일부」 가 아니라 ⟪몇 건⟫ 인지 적는다 — 고객이 셀 수 있어야 한다."""
    assert "3건" in _render(monkeypatch, _snap(3), channel)


# ── 확정된 회·모르는 회는 ⟪한 글자도⟫ 달라지지 않는다 ───────────────────────

@pytest.mark.parametrize("channel", CHANNELS)
def test_every_channel_is_silent_when_all_exits_are_confirmed(monkeypatch, channel):
    """없는 각주를 만들지 않는다 — 전부 확정된 고객은 종전과 같다(§178)."""
    out = _render(monkeypatch, _snap(0), channel)
    assert PNL_UNCONFIRMED_TAIL not in out
    assert "확인 중" not in out


@pytest.mark.parametrize("channel", CHANNELS)
def test_every_channel_is_silent_on_an_old_snapshot(monkeypatch, channel):
    """★칸이 없으면 침묵한다★ 구버전 집계를 「확인 중」 으로 단정하지 않는다."""
    out = _render(monkeypatch, _snap(None), channel)
    assert PNL_UNCONFIRMED_TAIL not in out


# ── 합계 자체는 한 원도 바뀌지 않는다 ───────────────────────────────────────

@pytest.mark.parametrize("channel", CHANNELS)
def test_the_amount_itself_is_unchanged(monkeypatch, channel):
    """확정 전 손익을 ⟪빼 버리면⟫ 그것도 거짓이다 — 수는 그대로 적고 사실을 덧붙인다.

    ★채널마다 금액 꼴이 다르다★ 봇은 `_fmt_krw`(「50만」), 컨텍스트는
    `:+,.0f`(「+500,000」) 다 — 이 조각은 그 꼴을 **한 글자도 바꾸지 않았다**.
    """
    out = _render(monkeypatch, _snap(1), channel)
    expected = "+500,000" if channel == "ai-context" else _fmt_krw(500_000.0)
    assert expected in out
