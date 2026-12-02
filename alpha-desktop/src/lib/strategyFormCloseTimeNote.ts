// PC 「전략 등록」 폼의 종가매수·종가매도 토글 — 마감 시각 고지 (조각 `ᵈʳᵛ-ᶜˡˢᵗᵐᶠˣᵈ` ㊂ᵇ, 2026-10-10)
//
// ★PC 는 폰과 같은 문장을 못 쓴다★ 폰 등록 폼은 「마감 시각 (KST)」 입력칸이 있어
// 고객이 직접 시각을 고른다(`closeTimeEntryFixedTimeNote`, 폰 `src/lib/closeTimeEntry.ts`).
// PC 등록 폼은 그 칸이 **없다** — `close_time_kst` 를 아예 보내지 않아
// (`alpha-desktop/src/api/backend.ts` 에 선택 필드로만 있고 이 폼이 안 싣는다)
// 백엔드 기본값 `'15:20'`(`app/api/routes/scheduled_strategy.py` `Field(default="15:20")`)
// 으로 등록된다. 폰의 「이 시각은 그대로입니다」 를 그대로 베끼면 ⟪어느 시각⟫ 을
// 가리키는지 없는 문장이 된다 — PC 는 **몇 시로 등록되는지부터** 말해야 한다.
//
// ★엔진이 그 날만 다른 시간표를 안 보는 것은 형제 조각들이 이미 센 사실★
// (PC `lib/sellAtCloseSaved.ts`·`lib/buyAtCloseSaved.ts`·
// `lib/marketplaceBuyAtCloseRow.ts`·`lib/marketplaceSellAtCloseRow.ts` ·
// 폰 `src/lib/closeTimeEntry.ts`) — 여기서 다시 재지 않고 그 결론만 쓴다
// (`engine/scheduled_strategy_engine.py` 의 `_within_close_time_only`·
// `_past_close_time_only` 가 `"HH:MM"` 을 그대로 쪼개 쓰고, `special_hours` 를
// 부르는 자리는 0곳이다).
//
// ★위 다섯 벌과 글자를 `toBe` 로 맞대지 않는다★ 저 상수들은 ⟪등록된 시각이 그대로
// 간다⟫ 만 말한다. 이 문장은 그 앞에 ⟪몇 시로 등록되는가⟫ 를 먼저 말해야 해서
// 새 문장이다 — PC 에만 있는 사실(고를 칸이 없다)을 지우면 거짓이 된다.
//
// ★⚠️ 가 아니라 🕒 다★ 고객이 잘못 고친 것이 아니라 ⟪이렇게 등록된다⟫ 는 사실이다
// (같은 판단을 폰 등록 폼이 먼저 했다 — `closeTimeEntry.ts` 머리말).
//
// ★금액·손익을 한 글자도 말하지 않는다★ 언제 어떻게 등록되는가만 적는다.

/** 백엔드 `Field(default=...)` 원문과 같은 값. PC 폼은 이 칸을 보내지 않아 항상 이 값이 등록된다. */
export const STRATEGY_FORM_CLOSE_TIME_DEFAULT = '15:20'

/**
 * 종가매수·종가매도 토글 아래에 띄울 고지. PC 폼에는 시각을 고르는 칸이 없으므로
 * 「몇 시로 등록되는가」 를 먼저 밝히고, 그 시각이 그 날 실제 마감을 따르지 않는다는
 * 사실을 잇는다.
 */
export const STRATEGY_FORM_CLOSE_TIME_FIXED_NOTE =
  `마감 시각은 ${STRATEGY_FORM_CLOSE_TIME_DEFAULT} 으로 등록되고, 그 날 실제 마감이 달라도 그대로입니다.`

/**
 * 두 토글 중 하나라도 켜져 있을 때만 말한다 — 둘 다 꺼진 국내주식 폼·다른
 * 자산군에는 이 시각이 돌지 않아 적으면 거짓이다(§178).
 */
export function strategyFormCloseTimeNote(input: {
  assetClass: string
  buyAtClose: boolean
  sellAtClose: boolean
}): string | null {
  if (input.assetClass !== 'stock') return null
  return input.buyAtClose || input.sellAtClose ? STRATEGY_FORM_CLOSE_TIME_FIXED_NOTE : null
}
