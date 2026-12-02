"""백테스트 기간 — 고정 종료일은 조용히 낡는다 (§178).

★고친 문제★
    `BacktestConfig.end_date` 기본값이 `"2026-05-25"` 로 박혀 있었다.

    시간이 갈수록 백테스트가 **최근 구간을 빼먹은 채** 돌고, 화면에는 그것이
    최신 검증 결과처럼 보인다. 고객은 1년 묵은 구간의 수익률을 보고 전략을
    고르게 된다. 데이터를 지어내는 것은 아니지만, **최신인 척하는 결과**를
    보여준다는 점에서 같은 종류의 거짓이다.

    기본값을 '오늘' 로 바꿨다. 기간을 좁히려면 호출부가 명시적으로 넘긴다.
"""

from datetime import date

import pytest

from app.services.backtesting import BacktestConfig


class TestDefaultEndDate:
    def test_default_is_today(self):
        assert BacktestConfig().end_date == date.today().isoformat()

    def test_two_instances_agree(self):
        """default_factory 가 인스턴스마다 평가돼도 같은 날이면 같아야 한다."""
        assert BacktestConfig().end_date == BacktestConfig().end_date

    def test_explicit_value_is_respected(self):
        """★기간을 좁히는 기능을 없앤 게 아니다★ — 명시 지정은 그대로 동작한다."""
        assert BacktestConfig(end_date="2024-01-01").end_date == "2024-01-01"

    def test_start_date_unchanged(self):
        """시작일은 고정이 맞다 — 과거 시작점은 시간이 지나도 낡지 않는다."""
        assert BacktestConfig().start_date == "2023-01-01"

    def test_no_hardcoded_end_date_in_code(self):
        """주석·독스트링은 위반이 아니다 — AST 로 실행 코드만 검사한다."""
        import ast
        import inspect
        import re

        from app.services import backtesting as bt

        tree = ast.parse(inspect.getsource(bt))
        offenders = []
        for node in ast.walk(tree):
            if isinstance(node, ast.Constant) and isinstance(node.value, str):
                if re.fullmatch(r"20(2[5-9]|3\d)-\d{2}-\d{2}", node.value):
                    if node.value != "2023-01-01":   # 시작일은 허용
                        offenders.append(f"line {node.lineno}: {node.value}")
        assert not offenders, (
            "고정 종료일이 코드에 남아 있다(조용히 낡는다):\n" + "\n".join(offenders)
        )

    def test_config_is_usable_for_year_calc(self):
        """end_date 는 연 환산(샤프 등) 계산에 쓰인다 — 파싱 가능해야 한다."""
        from datetime import datetime

        cfg = BacktestConfig()
        parsed = datetime.fromisoformat(cfg.end_date)
        assert parsed.date() == date.today()
