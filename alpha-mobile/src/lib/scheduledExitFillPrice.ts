// 「청산가」 한 칸 — 이 포지션이 **얼마에 팔렸는가**. (2026-10-16 · 조각 `ᵈʳᵛ-ᵉˣᵗᶠˡᵖʳᶜ ㊀` · 폰)
//
// ★PC 는 2026-10-15 에 두 화면이 적기 시작했고 ⟪폰은 0곳이었다⟫(소스로 셌다 · 추측 0건)★
// 서버는 조회마다 `exit_fill_price` 를 내려준다(`routes/scheduled_strategy.py`
// `_to_dict`:291 · 스키마 :183 · 타입이 `number` 라 **언제나 온다**) · 폰 DTO 도 그 칸을
// 들고 있다(`src/api/client.ts:2220`). 그런데 `grep -rn exit_fill_price` 를 폰 전부에
// 돌리면 ★그리는 자리가 0곳★ 이었다 — 타입 선언 하나와 주석 둘뿐이다.
// PC 한 벌은 `alpha-desktop/src/lib/scheduledExitFillPrice.ts` 이고 PC 목록
// (`StrategyRunList:1194`)·전략 상세(`StrategyPanel:1494`)가 그것으로 적는다.
// ⇒ 같은 전략을 PC 로 보면 ⟪얼마에 팔렸는가⟫ 가 적혀 있고 ★폰으로 보면 0글자★ 였다.
//
// ★이 카드는 그 반대쪽 끝만 비워 두었다★ 진입 쪽은 「체결 N @ 가격」(`entry_fill_price`)
// 을 적고 청산 쪽은 「청산 사유」·「실현손익」 을 적으면서 ⟪얼마에 팔렸는가⟫ 만 없었다 —
// 실현손익만으로는 되짚을 수 없고, 증권사 거래내역과 대사하려면 평단과 짝이 되는 수가
// 있어야 한다.
//
// ★왜 ⟪조심스러운가⟫ — 그 값이 체결가가 아닌 회가 있다(§178)★
// 실전 엔진은 매도 주문이 **접수(ack)만 된** 회에도 행을 청산으로 닫으면서
// `exit_fill_price` 에 ⟪그 시점 현재가⟫ 를 적는다(`lib/scheduledExitPending` 머리말 ·
// `exit_fill_confirmed = false` · `exit_fill_source = 'assumed_ack'`). 그 회의 값을
// 그냥 「청산가」 라 단정하면 거짓이다 — 나중에 `_sync_strategy_fill:958` 이 진짜
// 체결가로 **되쓰면 고객이 읽은 수가 말없이 바뀐다.**
//
// ★그래서 새 글자를 0자 짓지 않고 ⟪진입 쪽 잣대⟫ 를 그대로 옮긴다★ 이 카드의 「체결」
// 칸은 같은 갈래에 `ENTRY_FILL_PENDING_AT_PREFIX`(「약 」)를 앞에 붙이고
// `ENTRY_FILL_PRICE_ONLY_HINT`(「 (체결가 확인 중)」)를 뒤에 붙인다 — ★둘 다 이미 있는
// 글자이고 이 파일은 가져다 쓸 뿐이다★.
// ★꼬리말을 ⟪줄로⟫ 적는 까닭★ PC 는 그 사정을 `title`(마우스 툴팁)에 두는데 폰에는
// hover 가 없다 — 그대로 옮기면 아무도 못 읽는다(조각 `ᵈʳᵛ-ᵇʰᵃˡᵗ` 가 같은 까닭으로
// PC 의 툴팁을 폰에서 한 줄로 바꾼 그 판단이다).
//
// ★값이 없는 회에는 ⟪0픽셀⟫ 이다 — 「약 —」 이 되는 것을 막는다★
// `scheduledPriceText` 는 `price <= 0` 을 「—」 로 찍는다(`api/client.ts:3743`).
// 거기에 접두사가 붙으면 「약 —」 이라는 **없는 말**이 선다. 그런 회가 실제로 있다 ::
// ⑴ 반복매매가 재무장한 자리는 이 칸을 `0.0` 으로 되돌린다
// (`scheduled_strategy_engine.py:4920`) ⑵ 자동보유선 계단이 끝난 ⟪잔량 소진⟫ 갈래는
// 2026-10 에 적기 시작했으므로 그 전에 청산된 옛 행은 가격이 0 이다.
//
// ★상태로 거를 필요가 0줄이다 — 엔진이 제 손으로 비운다★ PC 가 `scheduledGroup` 으로
// 가르지 **않는** 그 까닭 그대로다(가르면 되레 청산된 줄에서 사라진다).
//
// ★「청산가」 는 새 낱말이 아니다★ 엔진이 고객이 읽는 점검 메모에 그 글자를 쓴다
// (`scheduled_strategy_engine.py:3560` — 「… 수량 n · 청산가 73,500」) · PC 두 화면의
// 칸 이름도 그 글자다.

import {
  ENTRY_FILL_PENDING_AT_PREFIX,
  ENTRY_FILL_PRICE_ONLY_HINT,
} from './entryFillPending';

/** 칸 이름 — PC 두 화면과 **같은 글자**다(새 낱말 0개). */
export const EXIT_FILL_PRICE_LABEL = '청산가';

/** 이 줄을 **그릴지** — 값이 0 이하이거나 숫자가 아니면 0픽셀(「—」 로 덮지 않는다). */
export function exitFillPriceShown(exitFillPrice?: number | null): boolean {
  return typeof exitFillPrice === 'number'
    && Number.isFinite(exitFillPrice)
    && exitFillPrice > 0;
}

/**
 * 찍히려는 청산가가 «확정 전 가정값» 인가.
 * `exit_fill_confirmed` 를 안 주는 구버전 서버(`undefined`)는 **false** —
 * 「0개」와 「모른다」를 가를 근거가 없으면 종전 꼴을 지킨다(§178).
 * ★판정은 PC 와 글자까지 같다★ (`alpha-desktop/src/lib/scheduledExitFillPrice.ts`)
 */
export function exitFillPricePending(opts: {
  exitFillConfirmed?: boolean;
  exitFillPrice?: number | null;
}): boolean {
  if (!exitFillPriceShown(opts.exitFillPrice)) return false;
  return opts.exitFillConfirmed === false;
}

/** 청산가 앞에 붙일 글자 — 확정이거나 **모르는 회**에는 빈 글자(0픽셀). */
export function exitFillPricePrefix(opts: {
  exitFillConfirmed?: boolean;
  exitFillPrice?: number | null;
}): string {
  return exitFillPricePending(opts) ? ENTRY_FILL_PENDING_AT_PREFIX : '';
}

/** 청산가 뒤에 붙일 꼬리말 — 확정이거나 **모르는 회**에는 빈 글자(0픽셀). */
export function exitFillPriceHint(opts: {
  exitFillConfirmed?: boolean;
  exitFillPrice?: number | null;
}): string {
  return exitFillPricePending(opts) ? ENTRY_FILL_PRICE_ONLY_HINT : '';
}
