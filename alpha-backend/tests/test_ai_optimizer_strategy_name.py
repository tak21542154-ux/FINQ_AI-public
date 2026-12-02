"""최적화 기록이 ⟪어느 전략의 것인지⟫ 를 ★고객이 부르는 이름★ 으로 남기는지 못박는다.

배경(2026-10-15 운영 실측) — `GET /api/ai/optimization/history?limit=3` 의 두 기록은
전략을 이렇게만 적고 있었다 ::

    "strategy_id": "test"
    "strategy_id": "default"

그리고 그 글자가 그대로 고객 화면에 선다 — 웹 `AIReport.tsx` 「⚙ AI 전략 최적화
결과」 머리줄이 `전략 {strategy_id}` 를 적는다. 22:00 스케줄러가 쌓는 새 기록은
`strategy_id=str(strategy.id)`(`ai_scheduler.py`)라 ★`전략 1`·`전략 12`★ 가 된다.

⟹ 전략이 여럿인 고객은 그 상자가 ⟪내 어느 전략의 결과인지⟫ 를 고를 길이 0개다.
  이 파일이 ⑴ 이름이 기록·반환값에 실리는가 ⑵ 빈 이름을 지어내지 않는가
  ⑶ 이름 칸이 없는 ⟪옛 기록⟫ 을 그대로 돌려주는가 ⑷ 스케줄러가 실제로 넘기는가
  를 잠근다.

★§178★ 이름은 ⟪그 회차에 그 전략이 불린 이름⟫ 이다 — 조회 때 다시 읽지 않는다.
"""

import ast
import json
from pathlib import Path

import pytest

from app.ai.strategy_optimizer import AIStrategyOptimizer, OptimizationLog


_APP = Path(__file__).resolve().parents[1] / "app"
_SCHEDULER = _APP / "ai" / "ai_scheduler.py"

#  빈 이름의 가장 고약한 꼴 — 보이지 않는 글자만 든 이름.
TAB_AND_NEWLINE = chr(9) + chr(10)


@pytest.fixture()
def optimizer(tmp_path) -> AIStrategyOptimizer:
    return AIStrategyOptimizer(log_dir=str(tmp_path / "optim"))


@pytest.fixture()
def price_data() -> list:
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


def _run(optimizer, base_params, price_data, **kw) -> dict:
    return optimizer.optimize(
        current_params=base_params,
        price_data=price_data,
        grid_iter=3,
        random_iter=3,
        **kw,
    )


def _saved(optimizer) -> dict:
    files = sorted(Path(optimizer.log_dir).glob("*.json"))
    assert len(files) == 1, f"로그 파일이 1개가 아니다: {files}"
    return json.loads(files[0].read_text(encoding="utf-8"))


class TestNameRidesAlong:
    """⑴ 이름이 반환값과 ⟪저장된 기록⟫ 둘 다에 실린다."""

    def test_return_carries_name(self, optimizer, base_params, price_data) -> None:
        r = _run(optimizer, base_params, price_data, strategy_id="7", strategy_name="급등주 단기")
        assert r["available"] is True
        assert r["strategy_id"] == "7"
        assert r["strategy_name"] == "급등주 단기"

    def test_saved_log_carries_name(self, optimizer, base_params, price_data) -> None:
        _run(optimizer, base_params, price_data, strategy_id="7", strategy_name="급등주 단기")
        log = _saved(optimizer)
        assert log["strategy_name"] == "급등주 단기", (
            "저장된 기록에 이름이 없으면 화면은 번호만 적는다"
        )
        # ★번호를 지우지 않았다★ 둘 다 있어야 고객이 견줄 수 있다.
        assert log["strategy_id"] == "7"

    def test_dataclass_field_defaults_to_none(self) -> None:
        f = OptimizationLog.__dataclass_fields__["strategy_name"]
        assert f.default is None, "옛 호출부가 이름 없이 부를 수 있어야 한다"


class TestDoesNotInventAName:
    """⑵ 모르면 침묵한다(§178)."""

    @pytest.mark.parametrize("given", [None, "", "   ", TAB_AND_NEWLINE])
    def test_blank_name_is_none(self, optimizer, base_params, price_data, given) -> None:
        r = _run(optimizer, base_params, price_data, strategy_id="9", strategy_name=given)
        assert r["strategy_name"] is None, f"빈 이름({given!r})을 그대로 실었다"
        assert _saved(optimizer)["strategy_name"] is None

    def test_name_is_not_trimmed_away(self, optimizer, base_params, price_data) -> None:
        r = _run(optimizer, base_params, price_data, strategy_id="9", strategy_name="  변동성 돌파  ")
        assert r["strategy_name"] == "변동성 돌파"

    def test_unavailable_round_also_reports_name(self, optimizer, base_params) -> None:
        # 실 가격 데이터가 없으면 기록을 남기지 않는다 — 그래도 ⟪어느 전략⟫ 인지는 말한다.
        r = optimizer.optimize(
            strategy_id="9",
            current_params=base_params,
            price_data=None,
            strategy_name="변동성 돌파",
        )
        assert r["available"] is False
        assert r["strategy_name"] == "변동성 돌파"
        assert list(Path(optimizer.log_dir).glob("*.json")) == []


class TestOldRecordsStayUntouched:
    """⑶ 이름 칸이 ⟪없는⟫ 옛 기록을 지어내지 않는다."""

    def test_history_returns_old_record_untouched(self, optimizer) -> None:
        d = Path(optimizer.log_dir)
        d.mkdir(parents=True, exist_ok=True)
        old = {
            "strategy_id": "default",
            "run_at": "2026-03-24T22:00:00.026234",
            "method": "grid_search",
            "improved": True,
        }
        (d / "default_20260324_220000.json").write_text(
            json.dumps(old, ensure_ascii=False), encoding="utf-8"
        )
        got = optimizer.get_history(limit=5)
        assert len(got) == 1
        assert "strategy_name" not in got[0], (
            "옛 기록에 없는 칸을 조회가 만들어 넣었다 — 화면이 지어낸 이름을 적는다"
        )


class TestSchedulerActuallyPassesIt:
    """⑷ 넘기는 쪽이 없으면 위 전부가 ⟪쓰이지 않는 칸⟫ 이 된다."""

    def test_scheduler_passes_strategy_name(self) -> None:
        tree = ast.parse(_SCHEDULER.read_text(encoding="utf-8"))
        calls = [
            n
            for n in ast.walk(tree)
            if isinstance(n, ast.Call)
            and isinstance(n.func, ast.Attribute)
            and n.func.attr == "optimize"
        ]
        assert calls, "`optimizer.optimize(...)` 호출을 못 찾았다"
        for c in calls:
            kw = {k.arg for k in c.keywords}
            assert "strategy_name" in kw, (
                "스케줄러가 전략 이름을 안 넘긴다 — 기록에 번호만 남는다"
            )
