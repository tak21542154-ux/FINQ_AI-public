"""모의투자 호가창이 비었을 때 «왜» 비었는지 한 문장으로 만든다(§178).

★왜 있나(2026-09-17 · 소스로 셌다)★
국내주식 실호가는 `paper_market._kis_depth` 가 KIS 10호가로 채우는데, 그 함수는
**장중에만** 부른다(`_kr_market_open()` 가드 — 장외 호가로 체결하면 안 되고,
쓰지도 않을 조회로 KIS 요청 한도를 태우지 않으려는 자리다). 그런데 라우트
(`routes/paper_trading._orderbook_impl`)는 호가가 비면 이유를 가리지 않고 늘
「실시간 호가가 연동되지 않아 현재가만 제공합니다」한 문장만 돌려줬고, 데스크톱
모의투자 패널은 그 문장을 **그대로** 화면에 적는다(`PaperTradingPanel.tsx:624`).

즉 퇴근 뒤(장외)에 모의투자를 열어 본 고객은 「이 제품은 호가창이 연동돼 있지
않구나」로 읽는다 — **거짓이다.** 장이 열리면 10호가가 실제로 들어온다.

★말하지 «않는» 것★
· 장중인데 호가가 비면 종전 문장 그대로다 — 그때는 키 미설정·조회 거절일 수 있고
  이 모듈은 그것을 모른다. 모르는 것을 「장 때문」이라고 말하지 않는다.
· 국내주식이 아닌 자산군은 한 글자도 바꾸지 않는다. 미국주식은 장중에도 호가
  출처가 아예 없고(`paper_market_global` — Yahoo, 호가 없음), 코인·현물·선물은
  24시간이라 이 갈래로 오지 않는다. 미국주식에 이 문장을 쓰면 「정규장에는
  호가가 온다」는 거짓말이 된다.
· 시간표·다음 개장 시각을 이 모듈이 짓지 않는다 — `market_hours` 한 벌을 옮긴다.
"""

from __future__ import annotations

from datetime import datetime
from typing import Optional

#: 종전 문장. 이유를 모를 때는 이것을 그대로 쓴다.
DEPTH_NOT_WIRED = "실시간 호가가 연동되지 않아 현재가만 제공합니다."

#: `paper_market.describe_source` 가 호가 없을 때 쓰는 출처 문구. ★이 글자와
#: 똑같을 때만★ 갈아끼운다 — 지연 시세·시세 없음 갈래를 건드리지 않는 자물쇠다.
DEPTH_NOT_WIRED_LABEL = "실시간 현재가 기준(호가 미연동)"

#: 장 밖이라 호가가 없을 때의 출처 문구. 종전과 길이가 거의 같아(18→17자)
#: 현재가 옆 한 줄(`paper-account.tsx:699`)의 줄바꿈이 달라지지 않는다.
OUT_OF_SESSION_LABEL = "실시간 현재가 기준(정규장 밖)"

#: 장 밖이라서 호가가 없다고 말해도 되는 자산군 — 장중에 실제로 호가가 들어오는
#: 곳만이다(국내주식 = KIS 10호가).
_DEPTH_IN_SESSION_MARKETS = ("kr_stock",)


def _closed_session(market: str, now: Optional[datetime]):
    """지금이 «장 밖이라고 말해도 되는» 상태면 그 세션, 아니면 ``None``.

    모르는 것을 「장 때문」이라고 말하지 않기 위한 자물쇠 한 벌이다 —
    사유 문장과 출처 문구가 **같은 판정**을 쓴다.
    """
    if market not in _DEPTH_IN_SESSION_MARKETS:
        return None
    try:
        from app.services import market_hours

        sess = market_hours.session(market, now)
    except Exception:  # noqa: BLE001 — 시간 판정이 죽어도 호가창은 떠야 한다
        return None
    if sess.is_open or not sess.label:
        return None
    return sess


def orderbook_reason(market: str, has_depth: bool,
                     now: Optional[datetime] = None) -> str:
    """호가창 응답의 ``reason``. 호가가 있으면 빈 문자열."""
    if has_depth:
        return ""
    sess = _closed_session(market, now)
    if sess is None:
        return DEPTH_NOT_WIRED

    regular = f"정규장({sess.schedule})" if sess.schedule else "정규장"
    return (f"{sess.label} · 실시간 호가는 {regular}에만 들어옵니다 — "
            f"지금은 현재가만 보여 드립니다.")


def source_label(label: str, market: str, has_depth: bool,
                 now: Optional[datetime] = None) -> str:
    """시세·호가 응답의 ``source_label``. 장 밖의 「호가 미연동」만 갈아끼운다.

    ★왜★ 사유 문장은 고쳤는데 **바로 옆 출처 문구**는 옛말 그대로였다.
    장외에 모의투자를 열면 호가창 아래에는 「장 마감 …」이라고 적히는데
    현재가 옆에는 여전히 「(호가 미연동)」이 붙어, 한 화면이 두 말을 했다.

    ★글자까지 같을 때만 바꾼다★ `describe_source` 의 다른 갈래
    (「실시간 시세 없음」·「지연 시세(전일 종가 기준)」·「실시간 호가 기준」)는
    장 시간과 무관하게 참이므로 한 글자도 건드리지 않는다.
    """
    if has_depth or label != DEPTH_NOT_WIRED_LABEL:
        return label
    return OUT_OF_SESSION_LABEL if _closed_session(market, now) else label
