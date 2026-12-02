"""자산군 한 줄의 ⟪금액을 단정했는가⟫ 판정 + 그 말 한 벌 (2026-10-08).

★왜 한 벌인가★ `build_user_portfolio` 의 `by_asset_class` 를 **글자로 그리는
자리**는 셋이다 — 폰 「통합 포트폴리오」(`portfolioClassAmountText.ts`) ·
텔레그램 `/잔고` · **AI 코파일럿 컨텍스트**(`routes/ai_copilot.py`).
앞의 둘은 `cc097edfb` 로 고쳤는데 ★셋째가 남았다★ — 판정을 call site 마다
베껴 쓰고 있었기 때문이다. 이 한 벌이 그것을 쥔다.

★무엇이 잘못이었나 — 소스로 셌다(추측 0건)★ 집계가 자산군 금액을 더하는
자리는 **모의계좌 상태(`PaperAccountState`)뿐**이라
  ⑴ 그 자산군에 **실계좌만** 있는 고객 → `asset_krw` 가 0 으로 남는다
  ⑵ 보유 종목 **현재가를 못 가져온** 자산군 → `asset_krw` 가 0 으로 남는다
두 회 모두 `asset_krw` 0 은 「없다」가 아니라 「못 읽었다」다(§178).
집계는 그것을 `asset_known` 으로 말해 준다.

★`asset_known` 칸이 없으면 「못 읽었다」가 아니다★ 그 칸을 모르는 호출부·
낡은 스냅샷이므로 종전 글자를 **한 글자도 바꾸지 않는다**(모르면 침묵한다).

★새 어휘 0단어★ 「평가 미확인」 은 폰이 이미 쓰는 말이다
(`portfolioClassAmountText.CLASS_ASSET_UNKNOWN` 과 글자까지 같다).
"""
from __future__ import annotations

from typing import Any, Mapping

#: 못 읽은 평가금액 자리에 적는 말 — 금액도 비중도 적지 않는다.
CLASS_ASSET_UNKNOWN = "평가 미확인"


def class_asset_known(v: Mapping[str, Any] | None) -> bool:
    """이 자산군의 평가금액을 ⟪단정할 수 있는가⟫.

    `asset_known` 이 **명시적으로 `False`** 인 회에만 False 다. 칸이 아예
    없으면(구버전 스냅샷) True — 종전 글자를 그대로 두기 위해서다.
    """
    if v is None:
        return True
    return v.get("asset_known") is not False
