"""최적화 「이력」이 ★시간순★ 인지, `strategy_id` 가 ★정확히 그 전략★ 인지 못박는다(§178).

배경(2026-10-15 · 소스로 셌다) — `_save_log` 는 파일을
`{strategy_id}_{YYYYmmdd_HHMMSS}.json` 으로 짓고, 종전의 `get_history` 는
그 ⟪파일이름 전체⟫ 를 문자열 내림순으로 정렬했다. 전략 ID 는 `str(strategy.id)`
(= 숫자)라서(`ai_scheduler.py:680`) 두 가지가 어긋났다 ::

  ① ★이름이 시각을 눌렀다★ `9_20260101_...` 가 `12_20261015_...` 보다 앞에 섰다.
     `limit` 이 그 순서로 자르므로 ⟪가장 늦게 돈 기록⟫ 이 응답에서 통째로 잘릴 수
     있었다 — 고객 화면(`alpha-web-trading` 「⚙ AI 전략 최적화 결과」)은 받은 것
     가운데서만 고르므로(`aiReportShape.aiOptimizerView`) 되살릴 길이 없다.
  ② ★필터가 접두 일치였다★ `fname.startswith(strategy_id)` 라 `strategy_id=1` 이
     `10_*`·`12_*`·`123_*` 을 다 끌어왔고, 라우트는 그것을 `strategy_id: "1"` 로
     돌려줬다(`api/routes/ai.py:337`) — 1번 것이 아닌 기록을 ⟪1번 것⟫ 이라고 단정했다.

여기서는 ⟪파일을 읽지 않고⟫ 늘어놓는 한 벌(`history_order`·`parse_log_filename`)을
직접 부르고, 아울러 `get_history` 가 ⑴ 시간순으로 ⑵ 정확 일치로 ⑶ 한 파일이 깨져도
나머지를 돌려주는지를 ★임시 폴더에 실제 파일을 깔아⟫ 잠근다.
"""

import json

from app.ai.strategy_optimizer import (
    AIStrategyOptimizer,
    history_order,
    parse_log_filename,
)


class TestParseLogFilename:
    """파일이름을 ⟪전략 ID⟫ 와 ⟪저장 시각⟫ 으로 가른다."""

    def test_가른다(self):
        assert parse_log_filename("default_20260324_220000.json") == (
            "default",
            "20260324_220000",
        )

    def test_전략ID에_밑줄이_있어도_가른다(self):
        # 시각 꼬리가 맨 뒤라 탐욕 매칭이 앞의 이름 전부를 가진다.
        assert parse_log_filename("my_strat_20260324_220000.json") == (
            "my_strat",
            "20260324_220000",
        )

    def test_꼴이_아니면_None(self):
        assert parse_log_filename("default.json") is None
        assert parse_log_filename("default_2026_22.json") is None
        assert parse_log_filename("default_20260324_220000.txt") is None


class TestHistoryOrderIsChronological:
    """★이름이 아니라 시각으로 늘어놓는다★ — 종전 버그 ① 을 잠근다."""

    def test_숫자_전략ID가_시각을_누르지_않는다(self):
        files = [
            "9_20260101_220000.json",    # 가장 오래된 기록
            "12_20261015_220000.json",   # ★가장 늦은 기록★
            "1_20260801_220000.json",
        ]
        # ★종전 꼴(파일이름 문자열 내림순)이면 머리가 `9_...`(가장 오래된 것)였다★
        assert sorted(files, reverse=True)[0] == "9_20260101_220000.json"
        # 이제는 시각이 가장 늦은 것이 머리다.
        assert history_order(files) == [
            "12_20261015_220000.json",
            "1_20260801_220000.json",
            "9_20260101_220000.json",
        ]

    def test_json이_아닌_파일은_안_센다(self):
        assert history_order(["1_20260801_220000.json", "README.md"]) == [
            "1_20260801_220000.json"
        ]

    def test_시각을_못_읽는_이름은_버리지_않고_맨_뒤다(self):
        # §178 — 모르는 것을 지우지 않는다. 다만 시간순 앞에 끼워 넣지도 않는다.
        got = history_order(["legacy.json", "1_20260801_220000.json"])
        assert got == ["1_20260801_220000.json", "legacy.json"]

    def test_빈_목록은_빈_결과다(self):
        assert history_order([]) == []


class TestHistoryOrderFiltersExactly:
    """★접두 일치가 아니라 정확 일치★ — 종전 버그 ② 를 잠근다."""

    def test_1번을_물으면_10번_12번_123번이_안_섞인다(self):
        files = [
            "1_20260801_220000.json",
            "10_20260802_220000.json",
            "12_20260803_220000.json",
            "123_20260804_220000.json",
        ]
        # ★종전 꼴(startswith)이면 넷이 다 끌려왔다★
        assert [f for f in files if f.startswith("1")] == files
        assert history_order(files, "1") == ["1_20260801_220000.json"]

    def test_전략ID를_주면_시각을_못_읽는_이름은_빠진다(self):
        # 그 이름에서는 ⟪어느 전략 것인지⟫ 를 알 수 없다 — 남의 기록을 돌려주지 않는다.
        assert history_order(["legacy.json", "1_20260801_220000.json"], "1") == [
            "1_20260801_220000.json"
        ]

    def test_밑줄이_있는_전략ID도_정확히_가린다(self):
        files = ["my_strat_20260801_220000.json", "my_strat2_20260802_220000.json"]
        assert history_order(files, "my_strat") == ["my_strat_20260801_220000.json"]


def _write_log(log_dir, fname, strategy_id, run_at):
    (log_dir / fname).write_text(
        json.dumps({"strategy_id": strategy_id, "run_at": run_at}, ensure_ascii=False),
        encoding="utf-8",
    )


class TestGetHistory:
    """실제 파일을 깔아 ⟪라우트가 받는 것⟫ 을 잠근다."""

    def _optimizer(self, tmp_path):
        opt = AIStrategyOptimizer()
        opt.log_dir = str(tmp_path)
        return opt

    def test_limit이_가장_늦은_기록부터_자른다(self, tmp_path):
        _write_log(tmp_path, "9_20260101_220000.json", "9", "2026-01-01T13:00:00+00:00")
        _write_log(tmp_path, "12_20261015_220000.json", "12", "2026-10-15T13:00:00+00:00")
        opt = self._optimizer(tmp_path)

        # ★종전에는 `limit=1` 이 `9_...`(2026-01-01) 를 돌려줬다 — 파일이름 정렬 때문이다★
        got = opt.get_history(limit=1)
        assert [h["strategy_id"] for h in got] == ["12"]

        # 전부 받아도 시간순(늦은 것부터)이다.
        got_all = opt.get_history(limit=20)
        assert [h["strategy_id"] for h in got_all] == ["12", "9"]

    def test_전략ID_필터가_남의_기록을_섞지_않는다(self, tmp_path):
        _write_log(tmp_path, "1_20260801_220000.json", "1", "2026-08-01T13:00:00+00:00")
        _write_log(tmp_path, "12_20260803_220000.json", "12", "2026-08-03T13:00:00+00:00")
        opt = self._optimizer(tmp_path)

        got = opt.get_history(strategy_id="1")
        assert [h["strategy_id"] for h in got] == ["1"]

    def test_한_파일이_깨져도_이력이_통째로_사라지지_않는다(self, tmp_path):
        _write_log(tmp_path, "1_20260801_220000.json", "1", "2026-08-01T13:00:00+00:00")
        (tmp_path / "1_20260802_220000.json").write_text("{깨진", encoding="utf-8")
        opt = self._optimizer(tmp_path)

        # 종전에는 `json.load` 가 던지면 바깥 `except` 가 `[]` 를 돌려줘 상자가 통째로 사라졌다.
        got = opt.get_history()
        assert [h["strategy_id"] for h in got] == ["1"]

    def test_폴더가_없으면_빈_목록이다(self, tmp_path):
        opt = AIStrategyOptimizer()
        opt.log_dir = str(tmp_path / "없는폴더")
        assert opt.get_history() == []
