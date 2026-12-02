"""AI 코파일럿 사용량은 «고객이 답을 실제로 받은 회차» 만 센다(§178).

★왜 이 시험이 있나★ `POST /api/ai/copilot/ask` 는 `ai_copilot_call` 을 **LLM 을
부르기 전에** 적고 있었다. 그 수는 두 곳이 읽는데 **둘 다 고객에게 보인다** ::
  ⑴ `GET /api/account/license` 의 `usage.ai_used_30d` → 폰·PC 「내 라이선스」 막대
  ⑵ 같은 핸들러의 **429 한도 차단** — 못 받은 답이 다음 질문을 실제로 끊는다.
그래서 캔드 문장(`mock: True`)·빈 응답·500 이 전부 고객 한도를 깎았다.

★표를 베껴 적지 않는다★ 아래 시험은 이벤트 이름·읽는 자리를 상수와 견주는 것이
아니라 `account.py` 와 `ai_copilot.py` 를 **직접 열어** 확인한다 — 한쪽이 조용히
바뀌면 여기가 먼저 빨강이 된다.
"""
from __future__ import annotations

import asyncio
import io
import pathlib

import pytest

from app.services import ai_usage

APP_DIR = pathlib.Path(ai_usage.__file__).resolve().parents[1]
ACCOUNT_SRC = io.open(APP_DIR / "api" / "routes" / "account.py", encoding="utf-8").read()
COPILOT_PATH = APP_DIR / "api" / "routes" / "ai_copilot.py"
COPILOT_SRC = io.open(COPILOT_PATH, encoding="utf-8").read()


# ───────────────────────── 이름이 읽는 쪽과 같은가 ─────────────────────────

def test_event_name_is_the_one_account_license_counts():
    """「내 라이선스」가 세는 문자열이 상수와 **한 글자도** 다르지 않아야 한다."""
    assert f'UserActivityEvent.event_type == "{ai_usage.AI_COPILOT_CALL_EVENT}"' in ACCOUNT_SRC


def test_account_license_puts_that_count_into_ai_used_30d():
    """센 값이 **고객이 그리는 그 칸**에 실려야 한다 — 다른 칸이면 화면은 0픽셀 바뀐다."""
    assert '"ai_used_30d": int(ai_used_30d)' in ACCOUNT_SRC


def test_limit_check_reads_the_same_constant_not_a_copy():
    """429 로 막는 수와 화면에 그리는 수가 갈리면 고객은 「막힌 까닭」을 못 본다."""
    assert "UserActivityEvent.event_type == AI_COPILOT_CALL_EVENT" in COPILOT_SRC
    assert 'event_type == "ai_copilot_call"' not in COPILOT_SRC


def test_feature_string_unchanged():
    """「📜 내 기록」·어드민 행동 분석이 이미 보는 값이다 — 바꾸면 그 화면이 갈린다."""
    assert ai_usage.AI_COPILOT_FEATURE == "copilot.ask"


# ─────────────── ★§178 — 답이 안 나간 회차는 안 센다★ ───────────────

def _record_sites() -> list[int]:
    """`_record_copilot_usage(` 를 **부르는** 줄 번호(정의 줄은 뺀다)."""
    return [
        i
        for i, line in enumerate(COPILOT_SRC.splitlines(), 1)
        if "_record_copilot_usage(" in line and not line.lstrip().startswith("def ")
    ]


def test_recorded_from_exactly_one_place():
    assert len(_record_sites()) == 1, _record_sites()


def test_not_recorded_before_the_llm_is_called():
    """★핵심★ 기록이 `anthropic_client.complete(` 보다 **뒤** 에 있어야 한다."""
    complete_at = COPILOT_SRC.index("anthropic_client.complete(")
    complete_line = COPILOT_SRC[:complete_at].count("\n") + 1
    assert _record_sites()[0] > complete_line


def test_not_recorded_before_the_no_api_key_early_return():
    """키가 없어 캔드 문장이 나가는 갈래(`is_available()`)보다 뒤에 있어야 한다."""
    guard_at = COPILOT_SRC.index("if not anthropic_client.is_available():")
    guard_line = COPILOT_SRC[:guard_at].count("\n") + 1
    assert _record_sites()[0] > guard_line


def test_the_three_answerless_outcomes_still_exist_and_are_not_counted():
    """세지 않기로 한 세 갈래가 **정말 그 자리에 있는지** 확인한다(지어낸 갈래 0건).

    ⓐ 키 없음 → `mock: True` ⓑ 빈 응답 → `mock: True` ⓒ 예외 → 500.
    셋 다 기록 줄보다 **위** 이거나 기록에 닿지 않는 갈래다.
    """
    site = _record_sites()[0]
    lines = COPILOT_SRC.splitlines()
    mock_returns = [i for i, l in enumerate(lines, 1) if '"mock": True' in l]
    assert len(mock_returns) == 2, mock_returns
    assert all(i < site for i in mock_returns)

    err_at = COPILOT_SRC.index('HTTPException(500, f"AI 응답 실패')
    assert COPILOT_SRC[:err_at].count("\n") + 1 > site  # except 블록은 기록 뒤에 온다


def test_policy_refusal_branch_never_counted():
    """정책 거부는 종전에도 안 셌다 — 그 갈래가 기록보다 위에 그대로 있어야 한다."""
    refusal_at = COPILOT_SRC.index('"policy_refused": True')
    assert COPILOT_SRC[:refusal_at].count("\n") + 1 < _record_sites()[0]


# ───────────── 기록이 터져도 고객의 답은 나간다 ─────────────

def test_recorder_swallows_failure(monkeypatch):
    """`record_activity` 가 터져도 예외가 위로 새지 않아야 한다."""
    import app.services.user_activity as ua

    def boom(*a, **k):
        raise RuntimeError("db down")

    monkeypatch.setattr(ua, "record_activity", boom)
    ai_usage.record_ai_copilot_call(object(), 1)  # 예외 없이 지나가야 한다


def test_helper_swallows_onboarding_failure(monkeypatch):
    """온보딩 기록이 터져도 코파일럿 응답은 그대로 나가야 한다."""
    import app.api.routes.ai_copilot as mod
    import app.services.onboarding_service as onb

    monkeypatch.setattr(ai_usage, "record_ai_copilot_call", lambda *a, **k: None)
    monkeypatch.setattr(onb, "record_step", lambda *a, **k: (_ for _ in ()).throw(RuntimeError("x")))
    mod._record_copilot_usage(object(), 1)


def test_recorder_passes_event_name_and_feature_through():
    """무엇을 적는지 실제로 잰다 — 이름과 feature 가 상수 그대로여야 한다."""
    import app.services.user_activity as ua

    seen: dict = {}

    def spy(db, user_id, event_type, feature=None, metadata=None, request=None):
        seen.update(event_type=event_type, feature=feature, user_id=user_id)

    orig = ua.record_activity
    ua.record_activity = spy
    try:
        ai_usage.record_ai_copilot_call(object(), 77)
    finally:
        ua.record_activity = orig

    assert seen["event_type"] == ai_usage.AI_COPILOT_CALL_EVENT
    assert seen["feature"] == ai_usage.AI_COPILOT_FEATURE
    assert seen["user_id"] == 77


# ───────── 두 기기가 이 칸을 정말 그리는가(그려야 고객 화면이 바뀐다) ─────────

REPO = APP_DIR.parents[1]


@pytest.mark.parametrize(
    "rel",
    [
        "alpha-mobile/app/my-license.tsx",
        "alpha-desktop/src/lib/myLicenseView.ts",
    ],
)
def test_both_clients_draw_ai_used_30d(rel):
    path = REPO / rel
    if not path.exists():
        pytest.skip(f"{rel} 없음")
    assert "ai_used_30d" in io.open(path, encoding="utf-8").read()
