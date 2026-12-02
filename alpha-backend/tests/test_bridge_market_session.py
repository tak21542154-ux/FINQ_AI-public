"""브리지 장 구간(FID 215) — 「장 시작 전」을 화면이 알 수 있게 (회귀 고정).

과거 결함(실제로 센 것): `broker_bridge/bridge_server.py` 의 FID 215 watcher 는
`4`/`8`/`9`(장종료·장마감)만 `market_closed=True` 로 접고 `3`(장시작)에서 껐다.
**`0`(장시작전)은 아무 데도 실리지 않았다.** 그래서 개장 전에 브리지가 받아 오는 값
(= 직전 정규장 종가)이 데스크톱 호가창에서 「현재가」라 불렸고, 그 숫자는 주문 가격
칸의 첫 값으로도 들어간다(`orderPriceSeed`).

여기서 못박는 것 둘:
  ① 구간(`market_session`)이 `0` 을 `'pre_open'` 으로 낸다 — 화면이 말할 수 있게 된다.
  ② **단락 스위치(`market_closed`)는 종전과 한 글자도 다르지 않다.** 개장 전에 그것을
     켜면 실시간성 TR 이 안 나가 화면이 통째로 빈다.
"""

import sys
from pathlib import Path

import pytest

# broker_bridge 는 백엔드 패키지 밖이라 경로를 직접 추가한다(순수 모듈, 의존성 없음).
_BRIDGE_DIR = Path(__file__).resolve().parents[2] / "broker_bridge"
if str(_BRIDGE_DIR) not in sys.path:
    sys.path.insert(0, str(_BRIDGE_DIR))

market_session = pytest.importorskip(
    "market_session", reason="broker_bridge/market_session.py 가 없다"
)

PRE_OPEN = market_session.PRE_OPEN
OPEN = market_session.OPEN
CLOSED = market_session.CLOSED
next_session = market_session.next_market_session
next_closed = market_session.next_market_closed


class TestSession:
    def test_pre_open_is_reported(self):
        """★이 조각의 고침★ `0`(장시작전)이 이제 화면까지 간다."""
        assert next_session("0", None) == PRE_OPEN

    def test_open_statuses(self):
        # `2`(장종료전)는 15:20 동시호가 진입 — 장은 아직 끝나지 않았다.
        assert next_session("3", PRE_OPEN) == OPEN
        assert next_session("2", OPEN) == OPEN

    @pytest.mark.parametrize("status", ["4", "8", "9"])
    def test_closed_statuses(self, status):
        assert next_session(status, OPEN) == CLOSED

    def test_whitespace_is_tolerated(self):
        # 키움 원문은 공백이 섞여 온다(호출부도 strip 한다).
        assert next_session(" 0 ", None) == PRE_OPEN

    @pytest.mark.parametrize("bad", ["", "7", "x", None, 0, True])
    def test_unknown_keeps_previous(self, bad):
        """★모르는 것을 지어내지 않는다(§178)★ 직전 값을 지킨다."""
        assert next_session(bad, OPEN) == OPEN
        assert next_session(bad, None) is None

    def test_full_day_walk(self):
        """하루 한 바퀴 — 개장 전 → 장중 → 마감."""
        s = None
        for status, expect in [
            ("0", PRE_OPEN), ("3", OPEN), ("2", OPEN), ("4", CLOSED), ("9", CLOSED),
        ]:
            s = next_session(status, s)
            assert s == expect


class TestClosedFlagUnchanged:
    """★TR 단락 스위치는 종전 그대로다★ 하나라도 달라지면 화면이 통째로 빈다."""

    @pytest.mark.parametrize("status", ["4", "8", "9"])
    def test_closing_statuses_set_true(self, status):
        assert next_closed(status, False) is True

    def test_open_status_sets_false(self):
        assert next_closed("3", True) is False

    @pytest.mark.parametrize("status", ["0", "2", "", "7", None])
    def test_other_statuses_keep_previous(self, status):
        """★개장 전(`0`)에 단락을 켜지 않는다★ 그때 TR 은 그대로 나가야 한다."""
        assert next_closed(status, False) is False
        assert next_closed(status, True) is True
