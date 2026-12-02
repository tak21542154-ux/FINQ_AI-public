// 「모의투자에서 매수하라」고 시킬 때 **어디로 가라고 할지** — 화면과 분리한 이름 한 벌.
//
// ★종전에는 «있을 때도 있고 없을 때도 있는» 자리를 언제나 가리켰다(2026-09-23 · 조각 ᵈʳᵛ-o¹ᵇ)★
// `ConditionSearchPanel` 은 보유종목이 0개인 회에 「…**모의투자에서 매수**하거나 증권사
// 계좌를 연결한 뒤 다시 시도해 주세요.」 라고 두 자리에서 적었다. 그런데 PC 에서
// 「모의투자」 라고 **그려지는 주문판**(`PaperTradingPanel:404` 의 머리글)은
// `TradingScreen:311·317` 이 보여 주듯 **스위치 둘이 다 켜져 있을 때만** 선다 —
//   ⑴ `panels.orderPanel` (기본 켜짐) ⑵ `panels.paperTrading` (**기본 꺼짐**).
// 즉 증권사 계좌로 들어온 고객(모의 인스턴스가 아니면 `autoEnablePaperTrading` 이
// 안 불린다)은 **화면 어디에도 그 이름이 0픽셀인 채로** 「모의투자에서 매수하라」는 말을
// 듣는다. `ᵈʳᵛ-o¹ᵇ⁸`(「다른 거래소는 아래에서 고르세요」 — 고를 칩이 0개인 회)와 같은 꼴이다.
//
// ★그래서 «설 때» 와 «안 설 때» 를 가른다★ 서 있는 회에는 종전처럼 그 이름만 짚고,
// 꺼져 있는 회에는 **켜는 자리까지** 적는다. 스위치는 레이아웃 설정 모달 안에만 있어
// (`LayoutModal:44` 의 `PANEL_LABELS`) 그 한 걸음을 빼면 고객은 이름만 알고 못 켠다.
//
// ★이름을 두 벌로 두지 않는다★ 아래 글자는 전부 **그 화면이 실제로 그리는 것**이고,
// 짝 시험(`paperPanelGuide.test.ts`)이 소스와 맞대어 잰다 — 한쪽이 바뀌면 시험이 깨진다.
// (`watchlistTabGuide` 가 같은 결함을 고치며 세운 그 규약 그대로다.)

/** `PaperTradingPanel:404` 이 **그리는 머리글**. */
export const PAPER_PANEL_NAME = '모의투자'

/** 상단 메인 탭줄의 실시간 매매 탭에 **그려지는 글자**(`TradingScreen` 의 `MAIN_TABS`). */
export const TRADING_MAIN_TAB_LABEL = '실시간 매매'

/** 상단 타이틀바 설정 버튼에 **그려지는 글자**(`TitleBar:144`). */
export const SETTINGS_BUTTON_NAME = '⚙ 설정'

/** 그 설정 모달 안에서 레이아웃으로 넘어가는 버튼 글자(`AccessibilitySettings:144`). */
export const LAYOUT_ENTRY_NAME = '🗔 워크스페이스 레이아웃'

/** 레이아웃 모달의 주문 열 스위치 이름(`LayoutModal:41` `PANEL_LABELS.orderPanel` 의 머리말). */
export const ORDER_PANEL_SWITCH_NAME = '주문 패널'

/** 레이아웃 모달의 모의투자 스위치 이름(`LayoutModal:44` `PANEL_LABELS.paperTrading` 의 머리말). */
export const PAPER_MODE_SWITCH_NAME = '모의투자 모드'

/** 지금 화면에 그 주문판이 서 있는가. 두 스위치가 **다** 켜져야 선다(`TradingScreen:311·317`). */
export function paperPanelShown(panels: { orderPanel: boolean; paperTrading: boolean }): boolean {
  return panels.orderPanel && panels.paperTrading
}

/**
 * 「보유종목이 없다」에 이어 붙이는 **무엇을 하면 되는지** 한 줄.
 *
 * ★눌러도 같은 자리에서 막히므로 [다시 시도] 를 주지 않는다★ 무엇을 해야 하는지만
 * 적는다(`WATCHLIST_EMPTY_SCAN_TEXT` 가 세운 그 결 그대로다).
 *
 * ★꺼져 있는 회에 «켜라» 를 먼저 적지 않는다★ 증권사 계좌를 이미 가진 고객에게는
 * 그쪽이 더 가까운 길일 수 있어, 두 길을 나란히 둔다.
 */
export function paperBuyGuideText(panels: { orderPanel: boolean; paperTrading: boolean }): string {
  if (paperPanelShown(panels)) {
    return (
      `「${TRADING_MAIN_TAB_LABEL}」 탭 주문 열의 「${PAPER_PANEL_NAME}」 에서 매수하거나, ` +
      '증권사 계좌를 연결한 뒤 다시 시도해 주세요.'
    )
  }
  const off = [
    ...(panels.orderPanel ? [] : [`「${ORDER_PANEL_SWITCH_NAME}」`]),
    `「${PAPER_MODE_SWITCH_NAME}」`,
  ].join('·')
  return (
    `「${PAPER_PANEL_NAME}」 주문판은 지금 꺼져 있습니다 — ` +
    `상단 [${SETTINGS_BUTTON_NAME}] › [${LAYOUT_ENTRY_NAME}] 에서 ${off} 을(를) 켜면 ` +
    `「${TRADING_MAIN_TAB_LABEL}」 탭 주문 열에 뜹니다. ` +
    '증권사 계좌를 연결한 뒤 다시 시도하셔도 됩니다.'
  )
}
