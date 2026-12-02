"""브리지가 밝히는 **모의투자/실서버** — 「체결」 표가 어느 서버의 체결인지 말할 수 있게.

과거 결함(실제로 센 것): `broker_bridge/bridge_server.py` 의 `_on_connect` 는
`GetLoginInfo("GetServerGubun")` 을 **읽기는 했는데** 그 값이 지역변수라 콘솔에 한 줄
찍고 끝이었다. 전역에도 캐시에도 안 남고 `/balance`·`/deposit`·`/executions` 어느
응답에도 안 실렸다. 그래서 데스크톱 「체결」 표(키움 브리지 국내주식 장부 한 벌)는
거기 뜬 체결이 **모의투자 로그인으로 낸 것인지 실계좌로 낸 것인지 알 방법이 없었다.**

여기서 못박는 것 둘:
  ① 아는 값(`"1"` 모의투자 · `"0"` 실서버)은 판정한다.
  ② **빈 문자열을 「실서버」라고 단정하지 않는다(§178).** `dynamicCall` 이 실패해도
     빈 문자열이 돌아오므로 「실서버다」와 「못 읽었다」가 구분되지 않는다. 실계좌라고
     잘못 적으면 모의투자 체결을 실거래로 읽는다 — 모르면 `None` 이고, 읽는 쪽은
     종전과 똑같이 아무 말도 하지 않는다.
"""

import sys
from pathlib import Path

import pytest

# broker_bridge 는 백엔드 패키지 밖이라 경로를 직접 추가한다(순수 모듈, 의존성 없음).
_BRIDGE_DIR = Path(__file__).resolve().parents[2] / "broker_bridge"
if str(_BRIDGE_DIR) not in sys.path:
    sys.path.insert(0, str(_BRIDGE_DIR))

server_kind = pytest.importorskip(
    "server_kind", reason="broker_bridge/server_kind.py 가 없다"
)

MOCK = server_kind.MOCK
REAL = server_kind.REAL
kind = server_kind.server_kind_from_gubun


class TestKnownValues:
    def test_1_은_모의투자다(self):
        assert kind("1") == MOCK

    def test_0_은_실서버다(self):
        assert kind("0") == REAL

    def test_앞뒤_공백은_값이_아니다(self):
        # 키움이 준 원문에 공백이 섞여도 같은 값이다.
        assert kind(" 1 ") == MOCK
        assert kind("0\n") == REAL


class TestUnknownStaysUnknown:
    """★모르면 모른다고 둔다★ 여기 있는 값들은 전부 `None` 이어야 한다."""

    @pytest.mark.parametrize(
        "raw",
        [
            "",        # dynamicCall 실패도, 실서버도 이 값이다 — 구분이 안 된다
            "   ",
            "2",       # 표에 없는 값
            "mock",
            None,      # 아직 로그인 전
            1,         # 문자열이 아니다
            True,
            object(),
        ],
    )
    def test_아는_값이_아니면_None(self, raw):
        assert kind(raw) is None

    def test_빈_문자열을_실서버라_부르지_않는다(self):
        # ★이 한 줄이 이 모듈의 이유다★ 종전 콘솔 문구는
        # `"모의투자" if server_type == "1" else "실서버"` 로 빈 값을 실서버라 불렀다.
        # 고객 화면에 나갈 값은 그렇게 뭉뚱그리면 안 된다.
        assert kind("") != REAL
        assert kind("") is None


class TestValuesAreDistinct:
    def test_두_값은_서로_다르다(self):
        assert MOCK != REAL

    def test_값이_화면_문구가_아니다(self):
        # 화면 문구는 데스크톱(`bridgeServerKindNote`)이 정한다 — 여기서는 판정만 낸다.
        assert MOCK == "mock"
        assert REAL == "real"
