/**
 * paperFillCostNote — 모의투자 체결 알림의 **「무엇을 근거로 체결했고 · 얼마가 떼였나」** 한 줄 (순수)
 *
 * ★왜 생겼나(실측 2026-10-08 · 추측 0건 · 소스로 셌다)★
 * 백엔드는 모의주문 응답에 **실제로 떼인 금액**을 실어 준다 —
 * `engine/paper_fill.py:377` `commission = _money(gross * commission_rate)` 와
 * 그 짝인 `tax`. 요율은 **자산군마다 다르다**
 * (`services/paper_trading_service.MARKETS` — 국내주식 위탁 0.015% · 증권거래세
 * 0.15% · 코인 원화마켓 0.05% · 세금 0 · 해외주식 **0.25%** · 세금 0 …).
 * PC 는 그 두 칸을 체결 결과 상자에 적는다
 * (`alpha-desktop/.../PaperTradingPanel.tsx:878-879` — 「 · 수수료 … · 거래세 …」).
 *
 * ★그런데 폰은 그 두 칸을 읽는 자리가 ⟪0곳⟫ 이었다★
 * `grep -rn 'commission' alpha-mobile/app alpha-mobile/src` → 선언줄(`api/client.ts`)
 * 뿐이고 그리는 줄은 0건이었다. 폰 체결 알림이 적던 것은
 * 「매수 10주 @ 70,000원」 + 체결 근거 + 서버 사유 셋뿐이다.
 * ⟹ 고객은 「체결」을 읽고 계좌로 돌아가서 **예수금이 주문금액보다 더 줄어 있는 것**을
 * 보는데, 얼마가 왜 빠졌는지 폰에서는 끝까지 알 수 없었다. 해외주식 0.25% 는
 * 1,000달러 주문에서 2.50달러다 — 연습의 손익이 그만큼 어긋난다.
 *
 * ★§178 — 서버가 말한 것만 말한다★
 *   · 칸이 없거나(옛 백엔드) `0` 이면 **그 조각을 안 적는다** — 「수수료 0원」이라고
 *     단정하지 않는다(코인·해외주식의 거래세가 실제로 0 인 것과, 서버가 안 보낸
 *     것을 화면이 구분할 수 없다). PC 와 같은 규칙이다(PC 도 truthy 일 때만 적는다).
 *   · 숫자가 아닌 값·`NaN`·음수는 모르는 것으로 본다 — `paperMoney` 에 넘기면
 *     `—` 가 나와 「수수료 —」 같은 말이 생긴다.
 *
 * ★새 문구 0글자★ 「수수료」·「거래세」·구분자 ` · ` 는 PC 가 이미 쓰는 그것이고,
 * 금액 표기는 모의투자 한 벌(`paperMoney(값, 자산군)`)을 그대로 쓴다.
 * ★PC 에 있던 빈 머리말 문제는 안 옮긴다★ PC 는 체결 근거가 빈 회
 * (`fill_model` 없음 · `delayed` 아님)에 ` · 수수료 …` 로 **구분자가 머리에 남는다** —
 * 여기서는 빈 조각을 버리고 잇는다(아래 `joinCostParts`).
 */
import { paperMoney, type PaperMarket } from '../api/client';

/** 체결 결과 중 **비용에 해당하는 칸만**. `MyPaperOrderResult`·`MyPaperTrade` 둘 다 맞는다. */
export interface PaperFillCostSource {
  /** 위탁수수료(정산 통화). 서버가 안 주면 `undefined` = 모름. */
  commission?: number | null;
  /** 증권거래세. 국내주식만 0 이 아니다. 서버가 안 주면 `undefined` = 모름. */
  tax?: number | null;
}

/** 조각 사이 구분자 — PC 체결 상자와 같은 글자다. */
export const FILL_COST_SEP = ' · ';

/** 양수인 유한한 수만 값으로 인정한다. 그 밖(없음·0·`NaN`·음수·문자열)은 모른다. */
function positiveAmount(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) return null;
  return raw;
}

/**
 * 「수수료 150원 · 거래세 1,500원」. 서버가 말한 것이 하나도 없으면 `null`
 * (그러면 부르는 쪽이 줄을 한 글자도 안 바꾼다).
 */
export function paperFillCostNote(
  r: PaperFillCostSource | null | undefined,
  market: PaperMarket,
): string | null {
  if (!r) return null;
  const parts: string[] = [];
  const commission = positiveAmount(r.commission);
  if (commission !== null) parts.push(`수수료 ${paperMoney(commission, market)}`);
  const tax = positiveAmount(r.tax);
  if (tax !== null) parts.push(`거래세 ${paperMoney(tax, market)}`);
  return parts.length ? parts.join(FILL_COST_SEP) : null;
}

/**
 * 체결 근거 문구와 비용 문구를 한 줄로 잇는다 — **빈 조각은 버린다**.
 * (PC 는 여기서 구분자가 머리에 남는다. 같은 줄을 두 기기가 다르게 적지 않도록
 *  이 함수가 한 벌로 쥔다.)
 */
export function joinCostParts(...parts: Array<string | null | undefined>): string {
  return parts.map((p) => (p ?? '').trim()).filter(Boolean).join(FILL_COST_SEP);
}
