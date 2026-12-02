#!/usr/bin/env python3
"""매매화면에 늘 떠 있는 패널이 `useAppStore()` 를 통째로 읽는지 검사한다.

★왜 필요한가★ zustand 는 선택자가 없으면 상태 객체 자체를 스냅샷으로 준다. 그래서
`const { a, b } = useAppStore()` 한 줄은 **스토어의 아무 값이나 바뀌면** 그 컴포넌트를
깨운다. 실시간 호가는 `setOrderBook`(`useBackendWS.ts` · `useBridgeWS.ts`)으로 **매
푸시마다** 들어오는데, 아래 패널들은 `orderBook` 을 한 번도 안 읽는다 — 그 깨움은
전부 헛것이고 저사양 PC 에서 스크롤·타자가 끊긴다.

실측(2026-09-05, react-dom 렌더 수): 호가 100 틱 → 통째 읽기 100 회 / 선택자 0 회.

tsc·build·vitest 는 이것을 못 본다(동작이 같고 타입도 같다). 그래서 줄 검사로 못박는다.

★목록을 늘릴 때의 기준★ **떠 있는 동안 계속 떠 있는 것만** 넣는다(매매 탭의 패널들과
멀티호가 탭·전략 탭). 모달처럼 잠깐 열리는 화면은 호가 틱을 오래 맞지 않으므로 고쳐도
고객이 못 느낀다.
★`orderBook` 을 실제로 쓰는 패널도 넣는다★ 종전에는 `OrderBook.tsx` 를 「깨움이 헛것이
아니다」라며 일부러 뺐지만, 통째 읽기는 **호가 말고도** 깨어난다. 1초 잔고 폴링
(`useBridgePortfolio`)이 세터 아홉 개를 부를 때마다 같이 깨어났다 — 그 몫은 헛것이다.
실측(호가 0틱, 잔고 폴링 100 회): 통째 100 회 / 선택자 0 회. 호가·시세 틱 몫은 선택자로
바꿔도 100 회 그대로다(그건 헛것이 아니다).

실행: python scripts/check_hot_panel_selectors.py
종료코드 0 = 통과 / 1 = 통째 읽기가 남아 있음
"""
from __future__ import annotations

import pathlib
import re
import sys

try:
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
except Exception:  # noqa: BLE001
    pass

ROOT = pathlib.Path(__file__).resolve().parents[1]
BASE = ROOT / "alpha-desktop" / "src" / "components" / "trading"

# 매매 탭(`TradingScreen.tsx`)에서 패널 설정만 켜져 있으면 늘 마운트되는 것들.
HOT_PANELS = [
    ("PortfolioPanel.tsx", "보유종목·체결 표 (panels.portfolio)"),
    ("OrderPanel.tsx", "국내주식 주문 입력칸 (panels.orderPanel)"),
    ("CoinOrderPanel.tsx", "코인·선물 주문 입력칸 (panels.orderPanel)"),
    ("DerivativesOrderPanel.tsx", "국내 선물옵션 주문 입력칸 (panels.orderPanel)"),
    ("FinancePanel.tsx", "재무·종목정보 패널 (panels.finance)"),
    # 멀티호가 탭은 매매 탭이 아니지만 `mainTab === 'multibook'` 인 동안 계속 떠 있고,
    # 하는 일이 호가 8칸이라 틱을 정면으로 맞는다. 이 패널은 `orderBook`·`selectedStock`
    # 을 한 번도 안 읽는다 — 통째로 읽으면 그 깨움이 전부 헛것이다.
    ("MultiOrderbook.tsx", "멀티호가 8슬롯 그리드 (mainTab === 'multibook')"),
    # 전략 탭(`mainTab === 'strategy'`)에 머무는 동안 계속 떠 있다. WS 두 훅은
    # `TradingScreen.tsx:114·116` 에서 탭과 무관하게 돌아가므로 여기서도 호가 틱을 정면으로
    # 맞는다. 셋 다 `orderBook` 을 한 번도 안 읽는다.
    ("StrategyPanel.tsx", "전략 탭 우측 전략 상세 (mainTab === 'strategy')"),
    ("StrategyRunList.tsx", "전략 운용 목록 (portfolioTab === 'strategy')"),
    # 주문칸의 '전략매매' 탭 본문 — `OrderPanel:500`·`CoinOrderPanel:350` 인라인.
    # `selectedStock` 은 진입가 프리필에 실제로 쓴다(시세 틱 깨움은 그대로 남는다).
    ("StrategyForm.tsx", "전략 등록 폼 인라인 (주문칸 '전략매매' 탭)"),
    # 호가창 본체 — `orderBook` 을 실제로 쓰지만(호가 틱 깨움은 헛것이 아니다) 통째로
    # 읽으면 1초 잔고 폴링에도 같이 깨어난다. 위 독스트링의 실측을 보라.
    ("OrderBook.tsx", "10단계 호가창 (panels.orderBook)"),
]

BARE = re.compile(r"=\s*useAppStore\(\s*\)")


def main() -> int:
    bad: list[str] = []
    missing: list[str] = []
    for name, why in HOT_PANELS:
        path = BASE / name
        if not path.exists():
            missing.append(name)
            continue
        for i, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            if line.lstrip().startswith("//"):
                continue
            if BARE.search(line):
                bad.append(f"{name}:{i}  — {why}\n      {line.strip()}")

    if missing:
        print("★파일을 못 찾았다 — 이름이 바뀌었으면 이 목록을 함께 고쳐라★")
        for name in missing:
            print(f"  - {name}")
        return 1

    if bad:
        print("★늘 떠 있는 패널이 스토어를 통째로 읽는다 — 호가 한 틱마다 통째로 다시 그려진다★")
        for b in bad:
            print(f"  - {b}")
        print("\n  고치는 법: 값마다 선택자로 쪼갠다.")
        print("    const positions = useAppStore((s) => s.positions)")
        return 1

    print(f"통과 — 늘 떠 있는 패널 {len(HOT_PANELS)}개 전부 선택자로 읽는다.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
