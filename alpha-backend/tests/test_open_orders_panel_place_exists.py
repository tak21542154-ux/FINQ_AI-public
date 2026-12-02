"""백엔드가 「걸려 있는지 확인하라」고 짚는 그 칸이 **두 기기에 다 실재하는가**.

★왜 있나(2026-09-20 · 조각 ᵈʳᵛ-p¹)★ 세 꼬리(`KIS_PAPER_ORDER_ERROR_TAIL` ·
`live_order_error_tail` · `paper_ccxt_order_error_tail`)는 여태 「주문 → 정정/취소」
**탭의** … 라고 길부터 적었다. 그 길은 폰의 것이고(`alpha-mobile/app/order.tsx`),
PC 에는 그 이름의 탭이 **0곳**이다 — PC 의 그 칸은 주문 패널(「일반주문」·「전략매매」)
안에 바로 서 있다. 돈이 나갔는지 모르는 회에 PC 고객이 없는 탭을 찾다 포기하면
같은 주문을 한 번 더 낸다(실자금 이중 체결).

`ᵈʳᵛ-o`·`ᵈʳᵛ-p` 가 못 박은 규약 — **화면에 없는 이름을 대지 않는다** — 을 이 자리에
그대로 건다. 기기마다 길이 다르면 «길» 이 아니라 **두 기기가 같이 쓰는 칸 이름**을
적고, 기기별 길은 기기를 밝혀 적는다.
"""

from __future__ import annotations

import io
import pathlib

from app.services.order_error_text import (
    KIS_PAPER_ORDER_ERROR_TAIL,
    live_order_error_tail,
    open_orders_panel_place,
    paper_ccxt_order_error_tail,
)

_ROOT = pathlib.Path(__file__).resolve().parents[2]
_PC = _ROOT / "alpha-desktop/src"
_PHONE = _ROOT / "alpha-mobile"

_TAILS = (
    KIS_PAPER_ORDER_ERROR_TAIL,
    live_order_error_tail("stock"),
    live_order_error_tail("crypto"),
    paper_ccxt_order_error_tail("spot"),
    paper_ccxt_order_error_tail("futures"),
)


def _read(path: pathlib.Path) -> str:
    return io.open(path, encoding="utf-8").read()


def test_PC_에_없는_탭_이름을_길로_적지_않는다():
    """「주문 → 정정/취소」 탭의 … 로 **시작하는** 안내가 한 벌도 없다."""
    for tail in _TAILS:
        assert "「주문 → 정정/취소」 탭의 " not in tail, tail


def test_기기별_길은_기기를_밝혀_적는다():
    """폰의 길은 지우지 않았다 — 「폰은」 이라고 밝힌 채 남는다."""
    for tail in _TAILS:
        assert "(폰은 「주문 → 정정/취소」 탭 안)" in tail, tail


def test_칸_이름은_두_기기에_실재한다():
    """`openOrdersTitle` 한 벌이 두 기기에 다 있고, 두 이름 다 그 함수가 짓는다."""
    pc = _read(_PC / "lib/coinOpenOrders.ts")
    phone = _read(_PHONE / "src/lib/coinOpenOrders.ts")
    for src in (pc, phone):
        assert "미체결 주문`" in src or "미체결 주문'" in src, src[:200]
        assert "export function openOrdersTitle" in src
    # 그 칸을 **정말로 그리는** 화면 — PC 두 곳(주식·코인) · 폰 두 곳(주문·계좌 카드).
    assert "openOrdersTitle(activeAssetClass)" in _read(_PC / "components/trading/OrderPanel.tsx")
    assert "미체결 주문" in _read(_PC / "components/trading/CoinOrderPanel.tsx")
    assert "openOrdersTitle(ac)" in _read(_PHONE / "app/order.tsx")


def test_PC_에는_정정_취소_탭이_없다():
    """이 시험이 지키는 전제 자체를 못 박는다 — PC 에 그 탭이 생기면 여기서 알린다."""
    for name in ("OrderPanel.tsx", "CoinOrderPanel.tsx"):
        src = _read(_PC / "components/trading" / name)
        # 탭 버튼으로 그려지는 이름은 둘뿐이다.
        assert "일반주문" in src and "전략매매" in src
        # 주석에는 남아 있을 수 있으나 **화면에 그리는 문자열**로는 0곳이다.
        drawn = [
            ln for ln in src.splitlines()
            if "정정/취소" in ln and not ln.lstrip().startswith(("//", "*", "/*"))
        ]
        assert drawn == [], drawn


def test_한_벌로_짓는다():
    """꼬리 셋이 같은 함수로 그 자리를 짓는다 — 두 곳이 따로 글자를 가지면 또 갈린다."""
    assert open_orders_panel_place("stock") == "「증권사 미체결 주문」 칸(폰은 「주문 → 정정/취소」 탭 안)"
    assert open_orders_panel_place("crypto") == "「거래소 미체결 주문」 칸(폰은 「주문 → 정정/취소」 탭 안)"
    for tail in _TAILS:
        assert "미체결 주문」 칸(폰은" in tail, tail


def test_경고_한_줄을_떼는_규약이_그대로다():
    """PC·폰이 `…다시 내기 전에 … 확인해 주세요(…)` 를 통째로 떼어 ⚠️ 로 그린다.

    괄호를 하나 더 넣었으므로 그 정규식이 여전히 **뒤 괄호까지** 문는지 본다.
    """
    import re

    action = re.compile(
        r"(?:같은 주문을 )?다시 (?:누르기|내기|시도하기) 전에[\s\S]*?확인해\s?주세요\.?(?:\([^)]*\))?"
    )
    for tail in _TAILS:
        m = action.search(tail)
        assert m, tail
        assert m.group(0).endswith("(체결된 주문은 그 칸에 없습니다)"), m.group(0)
        # 떼고 남은 본문에 토막이 남지 않는다.
        rest = (tail[: m.start()] + tail[m.end():]).strip()
        assert "확인해 주세요" not in rest, rest
