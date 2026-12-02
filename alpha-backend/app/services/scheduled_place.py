"""예약매매를 **어디서** 등록·확인하는가 — 두 기기에 실재하는 이름 한 벌.

★왜 이 파일이 있는가(2026-10-01 · 조각 ᵈʳᵛ-ˢᶜʰᵈᵖˡᶜ · 소스로 셌다 · 추측 0건)★

서버가 고객에게 「거기서 직접 등록하세요」라고 적던 자리는 **세 곳**이고, 세 곳이
모두 `[예약 매매] 메뉴` 라고만 했다. 그런데 ::

  · PC 프로그램 :: 상단 메인 탭줄에 **실재하는 탭**이다 —
    `alpha-desktop/src/screens/TradingScreen.tsx:76`
    `{ id: 'scheduled', label: '예약 매매', icon: '📅' }`
    (그 글자를 한 벌로 들고 있는 것이 `lib/scheduledResumeGuide.SCHEDULED_MAIN_TAB_LABEL`)
  · 폰 앱 :: ★그 이름의 탭이 없다★ 하단 탭은 「홈 · 시스템 · 계좌 · 정보 · 시세」
    다섯뿐이고(`alpha-mobile/app/(tabs)/_layout.tsx`), `scheduled` 는 거기서
    `href: null` 이라 **탭바에 아예 안 뜬다**. 들어가는 길은 「시스템」 탭 안의 카드
    (`app/(tabs)/system.tsx:384` `title={SCHEDULED_SCREEN_TITLE}`)이고, 그 화면
    머리글이 「예약 매매」다(`app/(tabs)/scheduled.tsx:699`).

★폰은 제 문장을 이미 고쳤다 — 못 고치는 것이 서버 문장이었다★
`alpha-mobile/src/lib/scheduledResumeGuide.ts` 가 2026-09-25(조각 `ᵈʳᵛ-h⁴ᵐ⁶¹`)에
`SCHEDULED_WHERE = 「시스템」 탭 › 「예약 매매」` 를 세우고 그 이유를 이렇게 적어
두었다 — 「돈이 걸린 전략이 멈춘 채로 남는 회에 고객이 켤 자리를 찾다 못 찾는다」.
서버가 보내는 글자는 그 상수를 지나가지 않으므로 **서버가 고쳐야 바뀐다.**

★앞선 회차의 판단이 낡은 것이었다(§178 — 정직하게 적는다)★
`telegram_chatbot.py` 의 2026-09-20 주석(조각 `ᵈʳᵛ-p²`)은 「예약 매매는 PC·폰 양쪽에
실재한다 — 쟀고, 결함이 아니다」라고 적었다. 그때 센 것은 **이름이 있는가** 였고,
폰에서 그것이 **탭이 아니라는 한 걸음**은 사흘 뒤(09-23 `ᵈʳᵛ-o¹ᵇ⁹`)에야 폰 쪽에서
측정됐다. 이름은 맞았고 **찾아가는 길이 틀렸다.**

★이름을 새로 짓지 않았다★ 「예약 매매」·「시스템」 은 두 기기가 **이미 그리는**
글자다. 기기를 괄호로 밝혀 적는 꼴도 이 코드베이스가 이미 쓴다 ::
`api/routes/scheduled_strategy.CONDITION_SEARCH_PLACE` ·
`services/instance_manager.SNIPER_SCREEN_PLACE` ·
`services/order_error_text.open_orders_panel_place()`.

★왜 `services` 의 독립 파일인가★ 이 글자를 쓰는 둘이 서로 다른 층에 있다
(`engine/wild_sniper.py` · `services/telegram_chatbot.py`). 한쪽에 두고 다른
쪽이 가져가면 없던 의존이 생긴다 — 글자만 든 작은 모듈을 두는 꼴은 같은 폴더가
이미 여럿 쓴다(`grade_names.py` · `asset_class_label.py` · `order_error_text.py`).
"""

from __future__ import annotations

__all__ = ["SCHEDULED_PLACE"]

#: 예약매매 화면이 **두 기기에서 그려지는 이름**과, 거기까지 가는 길.
#: 꼴은 `CONDITION_SEARCH_PLACE` 와 같다 — 같은 고객이 두 안내를 나란히 읽는다.
SCHEDULED_PLACE = "「예약 매매」(PC 프로그램은 탭 · 폰 앱은 「시스템」 탭 안)"
