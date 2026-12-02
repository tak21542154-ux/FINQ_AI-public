// 예약매매 목록 카드의 「신용융자」 줄 — 순수 판정 (2026-09-27, 조각 ᵈʳᵛ-ᶜʳᵈˡⁿ)
//
// ★왜 있는가(소스로 셌다 · 추측 0건)★
//   등록 폼(`app/scheduled-new.tsx:1835`)에는 「신용융자 매수 (레버리지)」 스위치가
//   있고, 그 값은 `use_credit` 으로 백엔드에 실려 저장된다
//   (`scheduled_strategy.py:1114` → `models.py:613`). 엔진은 그 값을 그대로 어댑터에
//   넘겨 **실제로 신용융자 매수 주문**을 낸다
//   (`scheduled_strategy_engine.py:2263`·`:2991`·`:3492` — `credit=bool(...use_credit)`).
//   목록 응답도 그 사실을 이미 싣는다(`scheduled_strategy.py:261` — `"use_credit"`).
//
//   ★그런데 그 칸을 읽는 자리가 폰·PC 통틀어 0곳이다★ `git grep use_credit` ::
//   · 폰 — `app/scheduled-new.tsx`(보내는 쪽) · `client.ts:1788`(**요청** 타입) ·
//     `lib/creditType.ts`·`lib/orderLoanDate.ts`(주석). 목록 DTO·카드에 **0곳**.
//   · PC — `backend.ts:1919` **요청** 타입 선언 한 줄뿐. 그리는 자리 **0곳**.
//   즉 등록을 마치면 «어느 전략이 빌린 돈으로 사는가» 를 두 기기 어디에서도
//   다시 볼 수 없었다. 폰에는 전략 상세 화면조차 없다(`(tabs)/scheduled.tsx` 주석).
//
// ★모르는 것을 말하지 않는다(§178)★
//   · 구버전 서버는 이 칸을 안 준다(`undefined`) — 그 회는 **아무 말도 하지 않는다.**
//     `false` 로 가정해 「현금 매수」라고 적으면 그것이 단정이다.
//   · `true`(boolean)만 참으로 본다. `'true'`·`1`·`{}` 는 참이 아니다.
//   · 자산군으로 거르지 않는다 — 저장된 값은 폼이 보낸 그대로이고 엔진도 자산군을
//     다시 보지 않는다. 화면이 「주식이 아니니 신용이 아닐 것」이라고 고쳐 읽으면
//     실제로 신용으로 나가는 회를 숨긴다.
//
// ★새 어휘를 0글자 지었다★ 아래 두 상수는 등록 폼 스위치의 **글자 그대로**다
//   (`app/scheduled-new.tsx:1835`·`:1836`). 시험이 그 파일에서 직접 확인한다.

/** 등록 폼 스위치 제목 그대로 — `app/scheduled-new.tsx:1835`. */
export const CREDIT_STRATEGY_LABEL = '신용융자 매수 (레버리지)';

/** 등록 폼 스위치 경고 그대로 — `app/scheduled-new.tsx:1836`(⚠️ 는 화면이 붙인다). */
export const CREDIT_STRATEGY_RISK =
  '증거금 대비 초과 매수 — 손실 확대 위험. 실계좌 신용약정 필요';

export interface CreditStrategyInput {
  /** 목록 응답의 `use_credit`. 구버전 서버는 안 준다(`undefined` = 모름). */
  useCredit?: unknown;
}

/**
 * 이 전략이 **신용융자로 산다고 서버가 말했는가**. 모르면 `false` —
 * 「아니다」가 아니라 「말할 근거가 없다」는 뜻이고, 그때 화면은 침묵한다.
 */
export function creditStrategyApplies({ useCredit }: CreditStrategyInput): boolean {
  return useCredit === true;
}

/**
 * 카드에 적을 한 줄. 말할 근거가 없으면 `null`(줄을 안 그린다).
 */
export function creditStrategyNote(input: CreditStrategyInput): string | null {
  if (!creditStrategyApplies(input)) return null;
  return `${CREDIT_STRATEGY_LABEL} — ${CREDIT_STRATEGY_RISK}`;
}
