"""백엔드가 「가서 확인하라」고 짚는 «체결 장부» 가 **그 기기에 실재하는가**.

★왜 있나(2026-09-20 · 조각 ᵈʳᵛ-q¹)★ `MOCK_RUNNING_ORDER_ERROR_TAIL` 은 주문이
나갔는지 **모르는** 회에 「앱 「계좌 → 체결」 에서 확인해 주세요」 라고 **가라고
시켰다.** 그 길은 폰의 것이다 — PC 프로그램에는 「계좌」 라는 이름의 탭이 0곳이고,
「체결」 탭은 있지만 **다른 장부**(키움 브리지 당일 국내주식 + 예약매매 체결)라
`/api/account/executed` 호출이 PC 소스 전체에 0건이다. 즉 PC 고객이 찾아가도 이
주문은 영영 안 뜬다 — 빈 목록을 「안 나갔구나」로 읽고 같은 주문을 한 번 더 냈다.

`ᵈʳᵛ-o`·`ᵈʳᵛ-p`·`ᵈʳᵛ-q` 가 못 박은 규약 — **화면에 없는 이름을 대지 않는다** — 을
이 자리에 건다. 한 기기에만 있는 장부를 짚을 때는 **어느 기기인지 밝힌다.**
"""

from __future__ import annotations

import io
import pathlib
import re

from app.services.order_error_text import (
    MOCK_RUNNING_ORDER_ERROR_TAIL,
    executed_ledger_place,
)

_ROOT = pathlib.Path(__file__).resolve().parents[2]
_PC = _ROOT / "alpha-desktop/src"
_PHONE = _ROOT / "alpha-mobile"


def _read(path: pathlib.Path) -> str:
    return io.open(path, encoding="utf-8").read()


def test_가라고_시키는_자리는_기기를_밝힌다():
    """「… 에서 확인해 주세요」 앞에 그 장부가 **있는 기기** 가 적혀 있다."""
    assert executed_ledger_place() in MOCK_RUNNING_ORDER_ERROR_TAIL
    assert "폰 앱에 있습니다" in MOCK_RUNNING_ORDER_ERROR_TAIL
    assert "PC 프로그램에는 이 목록이 없습니다" in MOCK_RUNNING_ORDER_ERROR_TAIL
    # 기기를 안 밝힌 채 «가라»고 시키던 옛 꼴은 0건이다.
    assert "앱 「계좌 → 체결」 에서 확인해" not in MOCK_RUNNING_ORDER_ERROR_TAIL


def test_한_벌로_짓는다():
    """그 자리를 짓는 함수가 하나다 — 두 곳이 따로 글자를 가지면 또 갈린다."""
    assert executed_ledger_place() == (
        "「계좌 → 체결」(폰 앱에 있습니다 — PC 프로그램에는 이 목록이 없습니다)"
    )


def test_폰에는_그_길이_실재한다():
    """「계좌」 탭 · 그 안의 「체결」 · 그 장부를 부르는 자리 — 셋 다 폰에 있다."""
    assert "계좌" in _read(_PHONE / "app/(tabs)/_layout.tsx")
    assert "executed: '체결'" in _read(_PHONE / "app/(tabs)/account.tsx")
    assert "/api/account/executed" in _read(_PHONE / "src/api/client.ts")


def test_PC_에는_그_장부가_없다():
    """이 시험이 지키는 전제 자체를 못 박는다 — PC 에 생기면 여기서 알린다.

    ⑴ 「계좌」 라는 **탭 이름**이 0곳이고 ⑵ `/api/account/executed` 를 부르는
    **코드 줄**이 0건이다(주석은 그 사실을 적어 두었으므로 뺀다).
    """
    calls: list[str] = []
    for path in _PC.rglob("*.ts*"):
        if path.name.endswith((".test.ts", ".test.tsx")):
            continue
        for ln in _read(path).splitlines():
            stripped = ln.lstrip()
            if stripped.startswith(("//", "*", "/*")):
                continue
            if "/api/account/executed" in ln:
                calls.append(f"{path.name}: {ln.strip()}")
    assert calls == [], calls


def test_경고_한_줄이_기기_안내까지_데려간다():
    """PC·폰이 `…다시 내기 전에 … 확인해 주세요` 를 떼어 ⚠️ 로 그린다.

    괄호를 「주세요」 **앞** 에 두었으므로 그 정규식 안에 통째로 들어가야 한다 —
    밖으로 새면 PC 고객이 강조 줄만 읽고 「없다」는 말을 놓친다.
    """
    action = re.compile(
        r"(?:같은 주문을 )?다시 (?:누르기|내기|시도하기) 전에[\s\S]*?확인해\s?주세요\.?(?:\([^)]*\))?"
    )
    m = action.search(MOCK_RUNNING_ORDER_ERROR_TAIL)
    assert m, MOCK_RUNNING_ORDER_ERROR_TAIL
    assert "PC 프로그램에는 이 목록이 없습니다" in m.group(0), m.group(0)
    assert m.group(0).endswith("확인해 주세요."), m.group(0)
    rest = (
        MOCK_RUNNING_ORDER_ERROR_TAIL[: m.start()]
        + MOCK_RUNNING_ORDER_ERROR_TAIL[m.end():]
    ).strip()
    # 떼고 남은 본문에 토막(홀로 남은 마침표·「확인해 주세요」)이 없다.
    assert not rest.startswith("."), rest
    assert "확인해 주세요" not in rest, rest


def test_안_남는다는_부정문은_한_글자도_안_바뀐다():
    """같은 이름을 적는 다른 꼬리는 「거기에는 안 남는다」라 못 찾아도 잃는 것이 없다."""
    from app.services.order_error_text import (
        KIS_PAPER_ORDER_ERROR_TAIL,
        MOCK_STOPPED_ORDER_ERROR_TAIL,
    )

    assert "앱 「계좌 → 체결」 에는 이 주문이 남지 않습니다." in KIS_PAPER_ORDER_ERROR_TAIL
    assert "앱 「계좌 → 체결」 에도 「미체결」 목록에도 남지 않습니다" in MOCK_STOPPED_ORDER_ERROR_TAIL
