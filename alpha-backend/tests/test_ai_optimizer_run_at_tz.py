"""최적화 기록의 ⟪실행 시각⟫ 이 ★시간대를 달고⟫ 나가는지 못박는다(§178).

배경(2026-10-15 운영 실측) — `GET /api/ai/optimization/history?limit=3` 가 돌려준
두 기록의 `run_at` 이 ★꼬리표가 0개★ 였다 ::

    "2026-03-22T22:33:03.382861"   # ← offset 이 없다
    "2026-03-24T22:00:00.026234"

그 글자를 고객 화면이 이렇게 읽는다 ::

  · 웹 `AIReport.tsx` 「⚙ AI 전략 최적화 결과」 머리 ::
      `new Date(optimLog.runAt).toLocaleString("ko-KR")`
  · ES 규격상 ⟪offset 없는 날짜·시각 꼴⟫ 은 ★그 브라우저의 지역 시각⟫ 으로 읽힌다.

⟹ 서버 컨테이너의 시간대와 고객 브라우저의 시간대가 다르면 ⟪잰 적 없는 시각⟫ 이
  「… 실행」 이라고 적힌다. `ai_scheduler` 가 제 머리말(:19~32)에 ★운영 컨테이너는
  UTC★ 라고 적어 두었으므로, 22:00 KST 에 돈 최적화가 고객 화면에
  ★「오후 1:00 실행」★ 으로 적히는 길이 열려 있었다(9시간 어긋남).

이 제품은 ⟪같은 병⟫ 을 한 번 닫았다 — `signal_scanner.scan` 의 `generated_at` 이
naive 라 폰 「AI 포착」 화면이 9시간 어긋난 시각을 찍던 자리다. 그 한 벌(UTC + offset)을
그대로 따르고, 이 파일이 ⑴ 실제 반환값 ⑵ 저장된 로그 ⑶ ★형제 세 자리와 같은 꼴인가⟫
를 함께 잠근다.
"""

from datetime import datetime
from pathlib import Path

import pytest

from app.ai.strategy_optimizer import AIStrategyOptimizer


_SRC = Path(__file__).resolve().parents[1] / "app" / "ai" / "strategy_optimizer.py"


@pytest.fixture()
def optimizer(tmp_path) -> AIStrategyOptimizer:
    return AIStrategyOptimizer(log_dir=str(tmp_path / "optim"))


@pytest.fixture()
def price_data() -> list:
    # 실 가격 데이터가 있어야 `optimize()` 가 로그를 남긴다(없으면 available=False).
    closes = [10000 + (i % 7) * 120 - (i % 3) * 90 for i in range(90)]
    return [{"close": float(c)} for c in closes]


@pytest.fixture()
def base_params() -> dict:
    return {
        "drop_rate": 3.0,
        "multiplier": 1.5,
        "max_rounds": 3,
        "target_rate": 5.0,
        "stop_loss": -5.0,
        "hold_ratio": 50.0,
        "split_count": 3,
    }


def _parsed(run_at: str) -> datetime:
    return datetime.fromisoformat(run_at)


class TestRunAtCarriesTimezone:
    """⑴ 반환값 — 고객 화면이 읽는 그 글자."""

    def test_run_at_has_offset(self, optimizer, base_params, price_data) -> None:
        r = optimizer.optimize(
            strategy_id="tz_check",
            current_params=base_params,
            price_data=price_data,
            grid_iter=3,
            random_iter=3,
        )
        run_at = r["run_at"]
        assert _parsed(run_at).tzinfo is not None, (
            f"run_at 에 시간대가 없다 — 고객 브라우저가 제 지역 시각으로 읽는다: {run_at!r}"
        )
        # 꼬리표가 글자로도 실려 있어야 한다(`+00:00` 또는 `Z`).
        assert run_at.endswith("+00:00") or run_at.endswith("Z"), run_at

    def test_run_at_is_utc(self, optimizer, base_params, price_data) -> None:
        r = optimizer.optimize(
            strategy_id="tz_utc",
            current_params=base_params,
            price_data=price_data,
            grid_iter=3,
            random_iter=3,
        )
        assert _parsed(r["run_at"]).utcoffset().total_seconds() == 0

    def test_run_at_present_when_price_data_missing(self, optimizer, base_params) -> None:
        """★건너뛴 회도 같은 꼴이다★ `available=False` 갈래도 같은 `run_at` 을 싣는다."""
        r = optimizer.optimize(
            strategy_id="tz_skip",
            current_params=base_params,
            price_data=None,
        )
        assert r["available"] is False
        assert _parsed(r["run_at"]).tzinfo is not None


class TestSavedLogCarriesTimezone:
    """⑵ 저장된 로그 — `/api/ai/optimization/history` 가 돌려주는 그 파일."""

    def test_history_run_at_has_offset(self, optimizer, base_params, price_data) -> None:
        optimizer.optimize(
            strategy_id="tz_hist",
            current_params=base_params,
            price_data=price_data,
            grid_iter=3,
            random_iter=3,
        )
        history = optimizer.get_history("tz_hist")
        assert history, "로그가 저장되지 않았다 — 이 시험의 전제가 깨졌다"
        for log in history:
            assert _parsed(log["run_at"]).tzinfo is not None, log["run_at"]


class TestSameShapeAsSiblings:
    """⑶ ★새 꼴을 지어내지 않았다★ — 형제 세 자리와 같은 한 벌인가."""

    def test_source_uses_timezone_utc(self) -> None:
        src = _SRC.read_text(encoding="utf-8")
        assert "datetime.now(timezone.utc).isoformat()" in src
        # 꼬리표 없는 `datetime.now().isoformat()` 이 ★0건★ 이어야 한다.
        assert "datetime.now().isoformat()" not in src

    @pytest.mark.parametrize(
        "rel",
        [
            ("app", "ai", "signal_scanner.py"),
            ("app", "api", "routes", "ai.py"),
            ("app", "ai", "condition_engine.py"),
        ],
    )
    def test_siblings_already_use_the_same_shape(self, rel) -> None:
        """이 셋이 꼴을 바꾸면 이 시험이 빨강으로 알린다(한 벌이 갈라지는 자리다)."""
        path = Path(__file__).resolve().parents[1].joinpath(*rel)
        assert "datetime.now(timezone.utc)" in path.read_text(encoding="utf-8"), path


class TestRolledBackRoundIsNotALie:
    """★덧붙여 재 둔다(§178)★ BACKLOG 조각 ㊄²-4 의 전제를 소스·실행으로 가른다.

    ㊄²-4 는 「`improved: false` 면 화면의 네 칸이 ⟪버린 후보⟫ 의 수다」 라고 적었다.
    ★그 전제는 틀렸다★ — `_grid_search` 가 `best_score` 를 ⟪현재 파라미터의 점수⟫ 로
    세우고 ★strictly `>`★ 일 때만 갈아치우므로, 아무 후보도 현재를 넘지 못한 회
    (= `improved: false`)의 `score_after` 는 `score_before` 와 ★같은 수★ 다.
    이 시험이 그 사실을 잠근다 — 어느 날 갈라지면(예: grid 의 씨앗을 빼면) 빨강이 된다.
    """

    def test_rollback_round_reports_the_params_in_effect(
        self, optimizer, base_params, price_data
    ) -> None:
        """탐색을 0회로 두면 ★후보가 현재를 넘지 못한 회★ 가 ⟪항상⟫ 생긴다."""
        r = optimizer.optimize(
            strategy_id="tz_rollback",
            current_params=base_params,
            price_data=price_data,
            grid_iter=0,
            random_iter=0,
        )
        assert r["improved"] is False
        assert r["score_after"] == r["score_before"]
        assert r["params_after"] == r["params_before"]

    def test_rollback_on_a_full_search_is_not_a_lie_either(
        self, optimizer, base_params, price_data
    ) -> None:
        """전 탐색을 다 돌린 회에도 같다 — 개선된 회에는 이 주장이 없다(§178)."""
        r = optimizer.optimize(
            strategy_id="tz_rollback_full",
            current_params=base_params,
            price_data=price_data,
            grid_iter=30,
            random_iter=30,
        )
        if r.get("improved"):
            # ★개선된 회에는 이 시험이 가릴 것이 0개다★ 그 회의 `score_after` 는
            #   ⟪채택된 후보⟫ 의 수이고 `params_after` 도 그 후보라 어긋남이 없다.
            #   없는 주장을 세우지 않는다(§178) — 그 회는 여기서 끝낸다.
            assert r["params_after"] != r["params_before"]
            return
        assert r["score_after"] == r["score_before"]
        assert r["params_after"] == r["params_before"]
