"""★AI 코파일럿 컨텍스트·텔레그램 `/잔고` 가 ⟪못 읽은 0원⟫ 을 금액으로 말하지 않는다★
(2026-10-08 · 조각 ᵈʳᵛ-ᶜᵖᵗᶜˡˢᵘⁿᵏ)

★이 시험이 지키는 결함 — 소스로 셌다(추측 0건)★
`build_user_portfolio` 의 `by_asset_class` 를 **글자로 그리는 자리**는 셋이다 ::
  ⑴ 폰 「통합 포트폴리오」(`portfolioClassAmountText.ts`) — `cc097edfb` 로 고쳤다
  ⑵ 텔레그램 `/잔고`                                      — `cc097edfb` 로 고쳤다
  ⑶ **AI 코파일럿 컨텍스트**(`routes/ai_copilot._build_context_block`) — ★남아 있었다★
⑶ 은 `f"- {k}: {v['asset_krw']:,.0f} KRW ({v['pct']:.1f}%, {v['count']}개)"` 로
`asset_known` 을 **한 번도 보지 않았다**. 집계가 자산군 금액을 더하는 자리는
모의계좌 상태뿐이라 ⒜ 실계좌만 가진 자산군 ⒝ 현재가를 못 가져온 자산군 은
`asset_krw` 가 0 으로 남는다 → 모델은 「- stock: 0 KRW (0.0%, 1개)」 를 읽고
★「국내주식은 0원입니다」 라고 확정해서 답했다★. 화면의 거짓말보다 멀리 간다(§178).

그리고 **두 자리 다** `summary.notice`(「금액을 가져오지 못한 N개 계좌는 합계에서
제외했습니다」)를 ★0글자★ 로 두고 있었다 — 폰은 그 문장을 총평가 카드 아래에
⚠ 로 그린다(`app/portfolio.tsx:190`).
"""
import pytest

from app.api.routes.ai_copilot import _build_context_block
from app.services.portfolio_class_text import CLASS_ASSET_UNKNOWN, class_asset_known
from app.services.telegram_chatbot import handle_command


class FakeUser:
    id = 1
    username = "tester"
    is_active = True


def _cell(asset_krw=0.0, pct=0.0, count=1, asset_known=True):
    return {
        "asset_krw": asset_krw, "cash_krw": 0.0, "count": count,
        "running": 1, "pct": pct,
        "asset_known": asset_known, "cash_known": True,
    }


def _snap(by_class, notice=""):
    return {
        "summary": {
            "total_krw": 0.0, "asset_krw": 0.0, "cash_krw": 0.0,
            "today_pnl_krw": 0.0, "today_pnl_pct": 0.0,
            "today_pnl_pct_known": False,
            "instance_count": 1, "running_count": 1,
            "notice": notice,
        },
        "by_asset_class": by_class,
        "scheduled": {"pending": 0, "entered": 0, "exited_today": 0},
    }


def _context(monkeypatch, snap):
    monkeypatch.setattr(
        "app.api.routes.ai_copilot.build_user_portfolio",
        lambda db, user: snap,
    )
    return _build_context_block(db=None, user=FakeUser())  # type: ignore[arg-type]


def _balance(monkeypatch, snap):
    monkeypatch.setattr(
        "app.services.telegram_chatbot.build_user_portfolio",
        lambda db, user: snap,
    )
    return handle_command(db=None, user=FakeUser(), text="/잔고")  # type: ignore[arg-type]


# ── 판정 한 벌 ────────────────────────────────────────────────────────────

def test_known_is_false_only_when_the_snapshot_says_so():
    """★칸이 없으면 「못 읽었다」가 아니다★ 모르면 침묵한다(§178)."""
    assert class_asset_known({"asset_known": False}) is False
    assert class_asset_known({"asset_known": True}) is True
    assert class_asset_known({}) is True          # 칸을 모르는 낡은 스냅샷
    assert class_asset_known(None) is True


# ── ⑶ AI 코파일럿 컨텍스트 ────────────────────────────────────────────────

def test_context_does_not_feed_unread_zero_as_an_amount(monkeypatch):
    """★이 회차가 고친 것★ 못 읽은 자산군에 「0 KRW (0.0%)」 가 0건이다."""
    ctx = _context(monkeypatch, _snap({"stock": _cell(asset_known=False)}))
    # ★자산군 줄만 본다★ 「총평가」 줄의 0 은 다른 칸이고, 그 줄이 무엇을 빼고
    #  센 수인지는 아래 `notice` 시험이 지킨다.
    row = next(l for l in ctx.splitlines() if l.startswith("- stock:"))
    assert row == f"- stock: {CLASS_ASSET_UNKNOWN} (1개)"
    assert "KRW" not in row
    assert "%" not in row


def test_context_keeps_every_character_when_the_amount_is_known(monkeypatch):
    """★단정한 회는 종전과 한 글자도 같다★ (되돌려 깨뜨리는 쪽의 짝)."""
    ctx = _context(monkeypatch, _snap({"stock": _cell(asset_krw=5_000_000.0, pct=100.0)}))
    assert "- stock: 5,000,000 KRW (100.0%, 1개)" in ctx
    assert CLASS_ASSET_UNKNOWN not in ctx


def test_context_carries_the_total_notice(monkeypatch):
    """★「총평가」 가 무엇을 빼고 센 수인지 말한다★ 폰이 그리는 그 문장이다."""
    notice = "금액을 가져오지 못한 2개 계좌는 합계에서 제외했습니다 — 총자산은 실제와 다를 수 있습니다."
    ctx = _context(monkeypatch, _snap({"stock": _cell()}, notice=notice))
    assert notice in ctx


def test_context_invents_no_notice_when_there_is_none(monkeypatch):
    """★없는 각주를 만들지 않는다★ 전부 읽은 고객은 종전과 같다."""
    ctx = _context(monkeypatch, _snap({"stock": _cell()}))
    assert "⚠" not in ctx


# ── ⑵ 텔레그램 `/잔고` — 같은 스냅샷을 읽는 짝 ──────────────────────────

def test_balance_carries_the_total_notice(monkeypatch):
    notice = "금액을 가져오지 못한 1개 계좌는 합계에서 제외했습니다 — 총자산은 실제와 다를 수 있습니다."
    r = _balance(monkeypatch, _snap({"stock": _cell()}, notice=notice))
    assert notice in r


def test_balance_invents_no_notice_when_there_is_none(monkeypatch):
    r = _balance(monkeypatch, _snap({"stock": _cell()}))
    assert "⚠" not in r


def test_balance_says_unknown_only_when_the_snapshot_says_so(monkeypatch):
    """★종전 `if v.get("asset_known")` 는 칸이 없는 회도 「미확인」 으로 적었다★"""
    cell = _cell(asset_krw=5_000_000.0, pct=100.0)
    cell.pop("asset_known")
    r = _balance(monkeypatch, _snap({"stock": cell}))
    assert CLASS_ASSET_UNKNOWN not in r


def test_balance_still_hides_the_unread_zero(monkeypatch):
    """`cc097edfb` 가 세운 것이 이 한 벌로 옮겨도 그대로 선다(회귀)."""
    r = _balance(monkeypatch, _snap({"stock": _cell(asset_known=False)}))
    assert CLASS_ASSET_UNKNOWN in r
    assert "(0.0%)" not in r
