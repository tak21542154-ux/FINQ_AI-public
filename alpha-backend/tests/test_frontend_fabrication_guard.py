"""프론트엔드 §178 회귀 방지 — 지어낸 시세가 화면으로 돌아오지 못하게 막는다.

백엔드는 테스트가 촘촘한데 **화면 쪽에서 값을 지어내면 고객은 똑같이 속는다.**
실제로 같은 하드코딩 표가 백엔드·데스크톱·모바일·어드민에 흩어져 있었다.

★막는 것 ①  하드코딩 기준가 표★
    const MOCK_STOCKS = [{ code: '005930', name: '삼성전자', base: 74800 }, ...]
    이 `base` 가 종목 칩/카드에 "74,800원" 으로 **현재가처럼** 표시되고 주문
    기본가로도 들어갔다. 갱신되지 않는 숫자라 시간이 갈수록 실제와 벌어진다.
    → 코드·이름(불변 사실)만 남기고 시세는 /api/paper-trading/quote 로 조회.

★막는 것 ②  클라이언트 시세 시뮬레이터 재도입★
    `alpha-desktop/src/hooks/useTickSimulator.ts` 는 실틱이 없을 때 랜덤워크로
    가격·호가를 만들어 'alpha:tick' 으로 뿌렸다. ChartPanel/OrderBook 이 그걸
    받아 그렸으므로 고객 화면에는 진짜 시세로 보였다. 2026-07 에 마운트를
    제거했지만 **파일은 남아 있어 다시 붙이기 쉽다.**
    → 어디서도 import/호출되지 않는 상태를 고정한다.

이 테스트는 소스를 문자열로 읽어 검사한다(프론트 테스트 러너 없이 게이트에 포함).
"""

import re
from pathlib import Path

import pytest

#: alpha-backend/tests/ → FINQ_AI/
ROOT = Path(__file__).resolve().parents[2]

DESKTOP = ROOT / "alpha-desktop" / "src"
MOBILE = ROOT / "alpha-mobile"
ADMIN = ROOT / "alpha-admin-web" / "src"


def _read(p: Path) -> str:
    return p.read_text(encoding="utf-8", errors="replace")


def _sources(base: Path):
    if not base.exists():
        return []
    return [
        p for p in base.rglob("*.ts*")
        if "node_modules" not in p.parts and not p.name.endswith(".d.ts")
    ]


# ── ① 하드코딩 기준가 표 ────────────────────────────────────────────────────

#: `base: 74800` 처럼 4자리 이상 숫자를 base 로 박아둔 패턴.
_BASE_PRICE = re.compile(r"\bbase\s*:\s*\d{4,}")

TARGETS = [
    pytest.param(DESKTOP, id="desktop"),
    pytest.param(MOBILE / "app", id="mobile-app"),
    pytest.param(MOBILE / "src", id="mobile-src"),
    pytest.param(ADMIN, id="admin-web"),
]


@pytest.mark.parametrize("base", TARGETS)
def test_no_hardcoded_base_price_tables(base):
    """★핵심★ 종목에 기준가를 박아두지 않는다 — 시세는 조회해서 쓴다."""
    offenders = []
    for p in _sources(base):
        src = _read(p)
        for m in _BASE_PRICE.finditer(src):
            line_no = src[: m.start()].count("\n") + 1
            line = src.splitlines()[line_no - 1]
            # 주석에 과거 사례를 기록한 줄은 위반이 아니다(문서화는 권장 사항).
            stripped = line.strip()
            if stripped.startswith(("*", "//", "/*", "#")):
                continue
            offenders.append(f"{p.relative_to(ROOT)}:{line_no}: {stripped}")
    assert not offenders, (
        "하드코딩 기준가가 남아 있다 — 화면에 현재가처럼 보인다:\n" + "\n".join(offenders)
    )


@pytest.mark.parametrize("base", TARGETS)
def test_quick_stock_lists_have_no_price_field(base):
    """빠른 선택 목록은 코드·이름만 — 값이 늘면 다시 지어내기 시작한다."""
    for p in _sources(base):
        src = _read(p)
        if "QUICK_STOCKS" not in src:
            continue
        block = src.split("QUICK_STOCKS", 1)[1].split("]", 1)[0]
        assert "base" not in block, f"{p.relative_to(ROOT)}: QUICK_STOCKS 에 가격 필드가 있다"


# ── ② 시세 시뮬레이터 재도입 방지 ───────────────────────────────────────────

class TestTickSimulatorStaysUnmounted:
    def test_file_is_not_imported_anywhere(self):
        """★핵심★ 랜덤워크 시세 생성기가 다시 붙으면 고객이 가짜 시세를 본다."""
        offenders = []
        for p in _sources(DESKTOP):
            if p.name == "useTickSimulator.ts":
                continue
            src = _read(p)
            for line_no, line in enumerate(src.splitlines(), 1):
                s = line.strip()
                if "useTickSimulator" not in s:
                    continue
                # 제거 사실을 적어둔 주석은 위반이 아니다.
                if s.startswith(("//", "*", "/*")):
                    continue
                offenders.append(f"{p.relative_to(ROOT)}:{line_no}: {s}")
        assert not offenders, (
            "useTickSimulator(가짜 시세 생성기)가 다시 사용되고 있다:\n" + "\n".join(offenders)
        )

    def test_removal_note_is_kept(self):
        """왜 뺐는지 기록이 남아 있어야 다음 사람이 되돌리지 않는다."""
        screen = DESKTOP / "screens" / "TradingScreen.tsx"
        if not screen.exists():
            pytest.skip("TradingScreen.tsx 없음")
        assert "useTickSimulator" in _read(screen), (
            "제거 사유 주석이 사라졌다 — 다음 사람이 이유를 모르고 되살릴 수 있다"
        )


# ── ③ 모의투자 화면이 실시세를 조회하는지 ──────────────────────────────────

@pytest.mark.parametrize(
    "path",
    [
        pytest.param(MOBILE / "app" / "mock-trading.tsx", id="mobile"),
        pytest.param(MOBILE / "app" / "paper-account.tsx", id="mobile-simple"),
        pytest.param(ADMIN / "pages" / "MockTradingPlayground.tsx", id="admin-web"),
        pytest.param(DESKTOP / "components" / "trading" / "PaperTradingPanel.tsx", id="desktop"),
    ],
)
def test_paper_screens_fetch_real_quotes(path):
    """모의투자 화면은 실시세 조회 경로를 실제로 부른다."""
    if not path.exists():
        pytest.skip(f"{path.name} 없음")
    src = _read(path)
    assert "paper-trading/quote" in src or "PaperQuote" in src, (
        f"{path.name}: 실시세 조회 흔적이 없다 — 값을 어디서 가져오는지 확인 필요"
    )


@pytest.mark.parametrize(
    "path",
    [
        pytest.param(MOBILE / "app" / "mock-trading.tsx", id="mobile"),
        pytest.param(ADMIN / "pages" / "MockTradingPlayground.tsx", id="admin-web"),
    ],
)
def test_paper_screens_say_when_quote_missing(path):
    """시세를 못 가져온 종목은 '시세 없음' 이라고 말한다 — 빈칸/0 으로 두지 않는다."""
    if not path.exists():
        pytest.skip(f"{path.name} 없음")
    assert "시세 없음" in _read(path), f"{path.name}: 시세 부재를 알리는 문구가 없다"


@pytest.mark.parametrize(
    "path",
    [
        pytest.param(MOBILE / "app" / "paper-account.tsx", id="mobile-simple"),
        pytest.param(DESKTOP / "components" / "trading" / "PaperTradingPanel.tsx", id="desktop"),
    ],
)
def test_paper_screens_disclose_unpriced_holdings(path):
    """★핵심★ 현재가를 못 가져온 보유 종목은 손익을 비우고 그 사실을 말한다.

    평균단가를 현재가처럼 써서 '손익 0' 으로 보이게 하는 것도 거짓말이다.
    """
    if not path.exists():
        pytest.skip(f"{path.name} 없음")
    src = _read(path)
    assert "valuation_available" in src, (
        f"{path.name}: 평가 가능 여부를 보지 않는다 — 조회 실패를 손익 0 으로 그릴 위험"
    )
    assert "조회 실패" in src, f"{path.name}: 평가 실패를 알리는 문구가 없다"


# ── 전략 점검 진단이 화면에 남아 있는지 ─────────────────────────────────────

@pytest.mark.parametrize(
    "path",
    [
        pytest.param(DESKTOP / "components" / "trading" / "ScheduledStrategyPanel.tsx", id="desktop-panel"),
        pytest.param(DESKTOP / "components" / "trading" / "StrategyRunList.tsx", id="desktop-list"),
        pytest.param(MOBILE / "app" / "(tabs)" / "scheduled.tsx", id="mobile"),
    ],
)
def test_strategy_screens_show_check_note(path):
    """★핵심★ "전략을 걸어놨는데 왜 안 사요?" 에 화면이 답할 수 있어야 한다.

    백엔드가 사유를 기록해도 화면이 안 보여주면 사용자에게는 아무것도 달라지지
    않는다. 엔진은 30초마다 평가하지만 대부분의 틱은 조용히 끝나므로, 그 사유가
    보이지 않으면 '고장'과 '정상 대기'가 구분되지 않는다(§178).
    """
    if not path.exists():
        pytest.skip(f"{path.name} 없음")
    src = _read(path)
    assert "last_check_note" in src, f"{path.name}: 점검 사유를 보여주지 않는다"
