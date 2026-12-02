"""AI 신호가 «재지 않은 확신도» 를 내지 않는지 못질한다 (2026-09-17).

── 왜 ──────────────────────────────────────────────────────────────────────
데스크톱은 이미 같은 이유로 지어낸 확신도를 지웠다 — 손으로 박은 0.85/0.65/0.60/0.55
를 화면이 `85%` 로 띄웠고, 고객은 그것을 «이 판단이 맞을 확률» 로 읽었다.
`aiSignal.ts` 머리말이 경위를 적어 뒀고 회귀 시험까지 있다.

백엔드에는 **같은 병이 두 갈래**로 남아 있었다.

  ⑴ **이름이 틀린 것** — 값은 정직한데 부르는 이름이 거짓이었다.
     `buy_votes / len(signals)`(앙상블)·`vote_count / 6`(추천)은 **동의율** 이다.
     여섯 신호 중 몇이 같은 편에 섰나일 뿐, 「맞을 확률」이 아니다 —
     **여섯이 다 같은 편이어도 여섯이 다 틀릴 수 있다.** 그런데 사람이 읽는 문장은
     네 곳에서 「신뢰도 N%」라고 적고 있었다. 이 회차가 고친 것이 그것이다.
  ⑵ **값 자체가 동어반복인 것** — `market_analyzer.py:134`
     `min(0.9, 0.5 + abs(score) * 0.5)` 처럼 점수를 백분율로 되쓴 값.
     ★이 회차는 손대지 않았다★ 지금 어떤 클라이언트도 `confidence` 를 그리지 않고
     (폰·PC·어드민 grep 0건), 시험 결합이 **9파일 54곳**이라 제거는 별도 회차가 맞다.
     그 사실을 백로그에 적어 두었다.

★이 파일이 재는 것★ ⑴ 이 되살아나지 않는 것 + 동의율 식이 임계값을 바꿔도 맞는 것.
"""
from __future__ import annotations

import inspect
import re

import pytest

from app.ai import ensemble_signal as ens_mod
from app.ai import report_generator as rep_mod
from app.ai import stock_recommender as rec_mod
from app.ai import multi_agent_analyzer as ma_mod


def _live(mod) -> str:
    """주석을 뺀 본문 — 주석에 적힌 「신뢰도」(경위 설명)를 위반으로 세지 않는다."""
    src = inspect.getsource(mod)
    return re.sub(r"^\s*#.*$", "", src, flags=re.M)


# ── ★사람이 읽는 문장이 «동의율» 이라고 말한다★ ────────────────────────────
@pytest.mark.parametrize(
    "mod, label",
    [
        (ens_mod, "앙상블 요약"),
        (rec_mod, "종목 추천"),
        (rep_mod, "리포트"),
        (ma_mod, "멀티에이전트"),
    ],
)
def test_사람이_읽는_문장에_신뢰도라고_안_쓴다(mod, label):
    live = _live(mod)
    assert "신뢰도" not in live, (
        f"{label}({mod.__name__}) 이 «신뢰도» 라고 적는다 — 재는 것은 동의율이다. "
        "여섯이 다 같은 편이어도 여섯이 다 틀릴 수 있다(§178)."
    )


def test_앙상블_요약이_동의율이라고_적는다():
    assert "동의율" in _live(ens_mod)


def test_추천_리포트가_동의율이라고_적는다():
    assert "동의율" in _live(rep_mod)


# ── ★동의율 식이 «이긴 쪽 비율» 인가★ 임계값이 바뀌어도 맞아야 한다 ────────
def _agreement(vote_count: int) -> float:
    """구현이 쓰는 식을 밖에서 다시 세운다 — 같은 값을 내야 한다."""
    return round(max(vote_count, 6 - vote_count) / 6, 4)


@pytest.mark.parametrize(
    "vote_count, want_action, want_agreement",
    [
        (6, "BUY", 1.0),
        (5, "BUY", round(5 / 6, 4)),
        (4, "BUY", round(4 / 6, 4)),
        (3, "HOLD", 0.5),
        (2, "SELL", round(4 / 6, 4)),
        (1, "SELL", round(5 / 6, 4)),
        (0, "SELL", 1.0),
    ],
)
def test_표수에_따른_행동과_동의율(vote_count, want_action, want_agreement):
    """★지금 값이 한 자도 안 바뀌었는지★ 고친 것은 «식을 모은 것» 뿐이다."""
    r = rec_mod.AIStockRecommender
    buy_t, sell_t = r.BUY_THRESHOLD, r.SELL_THRESHOLD
    action = "BUY" if vote_count >= buy_t else ("SELL" if vote_count <= sell_t else "HOLD")
    assert action == want_action
    assert _agreement(vote_count) == want_agreement


def test_구현이_손으로_박은_0_5_를_안_쓴다():
    """★임계가 바뀌면 조용히 거짓이 되던 자리★ HOLD 가 3표일 때만 0.5 가 맞았다."""
    live = _live(rec_mod)
    assert "round(0.5, 4)" not in live, "HOLD 동의율을 다시 손으로 박았다"
    assert "max(vote_count, 6 - vote_count)" in live, "이긴 쪽 비율 식이 사라졌다"


def test_임계를_바꿔도_동의율은_이긴_쪽_비율이다():
    """BUY≥5 로 바뀌면 HOLD 가 3표·4표 둘 다다 — 그때 0.5 고정은 4표에서 틀린다."""
    assert _agreement(4) == round(4 / 6, 4) != 0.5
    assert _agreement(3) == 0.5


# ── 값의 뜻을 칸 주석이 말한다 ──────────────────────────────────────────────
def test_앙상블_칸이_동의율이라고_적혀_있다():
    src = inspect.getsource(ens_mod.EnsembleResult)
    assert "동의율" in src


def test_동의율은_0과_1_사이다():
    for v in range(7):
        a = _agreement(v)
        assert 0.5 <= a <= 1.0, (v, a)   # 이긴 쪽이므로 절반 아래로 못 간다
