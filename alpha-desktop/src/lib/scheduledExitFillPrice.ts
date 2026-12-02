// 「청산가」 한 칸 — 이 포지션이 **얼마에 팔렸는가**. (2026-10-15 · 조각 `ᵈʳᵛ-ᵉˣᵗᶠˡᵖʳᶜ`)
//
// ★서버는 진작부터 싣고 있었고 그리는 화면이 0곳이었다(소스로 셌다 · 추측 0건)★
// 조회마다 `exit_fill_price` 가 함께 내려온다(`routes/scheduled_strategy.py` `_to_dict`
// :291 · 스키마 :183 · 타입이 `number` 라 **언제나 온다**). 그런데
// `grep -rn exit_fill_price` 를 PC·폰 전부에 돌리면 ★그리는 자리가 0곳★ 이다 —
// 타입 선언 둘(`api/backend.ts:1911` · 폰 `src/api/client.ts:2211`)과 주석 넷뿐이다.
// 진입 쪽 짝인 `entry_fill_price` 는 「평단」 으로 **네 화면**이 적는데
// (`StrategyRunList:1042` · `StrategyPanel:864` · 예약매매 패널 · 폰 카드)
// ⟪얼마에 팔렸는가⟫ 만 비어 있었다 — 형제 조각 `ᵈʳᵛ-ᵉˣᵗᶠˡᵈᵃᵗ ㊁` 가 「청산가는 아직
// 0곳이다」 로 적어 둔 그 자리다(시각은 2026-10-15 에 두 화면이 닫았다).
//
// ★왜 ⟪시각보다 조심스러운가⟫ — 그 값이 체결가가 아닌 회가 있다(§178)★
// 실전 엔진은 매도 주문이 **접수(ack)만 된** 회에도 행을 청산으로 닫으면서
// `exit_fill_price` 에 ⟪그 시점 현재가⟫ 를 적는다(`lib/scheduledExitPending` 머리말 ·
// `exit_fill_confirmed = False` · `exit_fill_source = 'assumed_ack'`). 그 회의 값을
// 그냥 「청산가」 라 단정하면 거짓이다 — 나중에 `_sync_strategy_fill:958` 이 진짜
// 체결가로 **되쓰면 고객이 읽은 수가 말없이 바뀐다.**
//
// ★그래서 새 낱말을 짓지 않고 ⟪진입 쪽 잣대⟫ 를 그대로 옮긴다★ 「평단」 칸은 같은
// 갈래에 「약 」 을 앞에 붙여 적는다(`lib/entryFillPending` `ENTRY_FILL_PENDING_PREFIX` —
// 폰 카드가 2026-09 부터 쓰던 그 글자다). 이 파일은 그 접두사를 **그대로 가져다 쓴다**
// (새 글자 0자). 꾸밈말 한 문장만 ⟪무엇이 미확정인지 이름으로 부르는⟫ 틀
// (`ENTRY_FILL_PENDING_AVG_NOTE` 「진입 체결가 확인 중 — 확정되면 이 평단이 바뀔 수
// 있습니다.」)에 맞춰 청산 쪽으로 적는다 — 같은 상자의 실현손익 고지
// (`EXIT_PNL_UNCONFIRMED_NOTE`)는 ⟪실현손익⟫ 을 가리키는 문장이라 이 칸을 못 가린다.
//
// ★값이 없는 회에는 ⟪0픽셀⟫ 이다 — 「약 —」 이 되는 것을 막는다★
// `scheduledPriceText` 는 `price <= 0` 을 「—」 로 찍는다(`api/backend.ts:4634`).
// 거기에 접두사가 붙으면 「약 —」 이라는 **없는 말**이 선다(형제 「평단」 칸이 겪고
// 고친 그 병 — `entryFillAvgPending` 이 `price <= 0` 을 거르는 까닭이다).
// ★그런 회가 실제로 있다★ ⑴ 반복매매가 재무장한 자리는 이 칸을 `0.0` 으로 되돌린다
// (`scheduled_strategy_engine.py:4920` — 시각은 `None` 이라 짝이 맞는다) ⑵ 자동보유선
// 계단이 끝난 ⟪잔량 소진⟫ 갈래는 **2026-10 에 적기 시작했지만**(`:3545`) 그 전에
// 청산된 옛 행은 시각만 있고 가격이 0 이다 — 그 회에도 시각 줄은 참이고
// 이 줄만 0픽셀이다(형제 `scheduledExitFilledAtLabel` 머리말이 적어 둔 그대로다).
//
// ★「청산가」 는 새 낱말이 아니다★ 엔진이 고객이 읽는 점검 메모에 그 글자를 쓴다
// (`scheduled_strategy_engine.py:3560` — 「… 수량 n · 청산가 73,500」).

import { ENTRY_FILL_PENDING_PREFIX } from './entryFillPending'

/** 접수만 확인된 회의 청산가 꾸밈말 — 모르는 것을 **이름으로** 부른다. */
export const EXIT_FILL_PRICE_PENDING_NOTE =
  '청산 체결가 확인 중 — 확정되면 이 청산가가 바뀔 수 있습니다.'

/** 이 줄을 **그릴지** — 값이 0 이하이거나 숫자가 아니면 0픽셀(「—」 로 덮지 않는다). */
export function exitFillPriceShown(exitFillPrice?: number | null): boolean {
  return typeof exitFillPrice === 'number'
    && Number.isFinite(exitFillPrice)
    && exitFillPrice > 0
}

/**
 * 찍히려는 청산가가 «확정 전 가정값» 인가.
 * `exit_fill_confirmed` 를 안 주는 구버전 서버(`undefined`)는 **false** —
 * 「0개」와 「모른다」를 가를 근거가 없으면 종전 꼴을 지킨다(§178).
 */
export function exitFillPricePending(opts: {
  exitFillConfirmed?: boolean
  exitFillPrice?: number | null
}): boolean {
  if (!exitFillPriceShown(opts.exitFillPrice)) return false
  return opts.exitFillConfirmed === false
}

/** 청산가 앞에 붙일 글자 — 확정이거나 **모르는 회**에는 빈 글자(0픽셀). */
export function exitFillPricePrefix(opts: {
  exitFillConfirmed?: boolean
  exitFillPrice?: number | null
}): string {
  return exitFillPricePending(opts) ? ENTRY_FILL_PENDING_PREFIX : ''
}

/** 청산가 칸에 붙일 고지. 확정이거나 **모르는 회**에는 `null`(아무 말도 안 한다). */
export function exitFillPriceNote(opts: {
  exitFillConfirmed?: boolean
  exitFillPrice?: number | null
}): string | null {
  return exitFillPricePending(opts) ? EXIT_FILL_PRICE_PENDING_NOTE : null
}
