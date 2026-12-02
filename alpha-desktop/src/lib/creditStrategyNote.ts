// 매매화면 '전략' 탭 목록의 「신용융자」 배지 — 순수 판정 (2026-09-27, 조각 ᵈʳᵛ-ᶜʳᵈˡⁿ⑴)
//
// ★폰 짝을 그대로 옮긴 것이다★ `alpha-mobile/src/lib/creditStrategyNote.ts` 가
//   먼저 섰고(2026-09-27), 그 항목이 「PC 에도 그리는 자리가 0곳이다」를 남은
//   조각으로 적어 뒀다. 같은 계좌를 두 기기에서 본 고객이 같은 사실을 두 가지
//   말로 읽으면 안 되므로 **문구는 한 글자도 다르지 않다.**
//
// ★무엇이 비어 있었나(2026-09-27 · 소스로 셌다 · 추측 0건)★
//   폰 등록 폼(`app/scheduled-new.tsx:1835`)의 「신용융자 매수 (레버리지)」 스위치
//   값은 `use_credit` 으로 저장되고, 엔진은 그 값을 그대로 어댑터에 넘겨 **실제로
//   신용융자 매수 주문**을 낸다(`scheduled_strategy_engine.py:2263`·`:2991`·`:3492`
//   — `credit=bool(getattr(strategy,"use_credit",False))`). 목록 응답도 그 사실을
//   진작부터 싣는다(`routes/scheduled_strategy.py:261`).
//   그런데 PC 에서 `git grep use_credit` 하면 **`backend.ts:1919` 한 줄**뿐이고
//   그것은 «등록 요청»(`ScheduledStrategyCreateBody`) 타입 선언이다 — 목록 **응답**
//   DTO 에도, 그리는 자리에도 **0곳**이었다. 즉 PC 로 자기 전략을 보는 고객은
//   어느 것이 **빌린 돈**으로 사는지 목록에서 읽을 방법이 없었다. 신용융자는
//   이자가 붙고 반대매매가 걸린다.
//
// ★모르는 것을 말하지 않는다(§178)★ 폰과 같은 잣대다.
//   · 구버전 서버는 이 칸을 안 준다(`undefined`) — 그 회는 **아무 말도 하지 않는다.**
//     `false` 로 가정해 「현금 매수」라고 적으면 그것이 단정이다.
//   · `true`(boolean)만 참으로 본다. `'true'`·`1`·`{}` 는 참이 아니다.
//   · 이자율·기간·반대매매 시점을 **0글자** 쓴다 — 백엔드가 한 칸도 안 싣는다.
//   · 자산군으로 거르지 않는다 — 저장된 값은 폼이 보낸 그대로이고 엔진도 자산군을
//     다시 보지 않는다. 화면이 「주식이 아니니 신용이 아닐 것」이라고 고쳐 읽으면
//     실제로 신용으로 나가는 회를 숨긴다.
//
// ★새 어휘를 0글자 지었다★ 아래 두 상수는 폰 등록 폼 스위치의 **글자 그대로**이고
//   (`app/scheduled-new.tsx:1835`·`:1836`) 폰 짝 모듈과 동일하다. PC 등록 폼에는
//   이 스위치가 아예 없다(그것은 별개의 조각이고 회장님 판단이 먼저다).

import { scheduledGroup } from './strategyRunPausedSummary'

/** 폰 등록 폼 스위치 제목 그대로 — `alpha-mobile/app/scheduled-new.tsx:1835`. */
export const CREDIT_STRATEGY_LABEL = '신용융자 매수 (레버리지)'

/** 폰 등록 폼 스위치 경고 그대로 — `:1836`(⚠️ 는 화면이 붙인다). */
export const CREDIT_STRATEGY_RISK =
  '증거금 대비 초과 매수 — 손실 확대 위험. 실계좌 신용약정 필요'

/** 좁은 목록 행에 넣는 배지 글자 — `BUY_HALTED_BADGE` 와 같은 꼴(짧은 말 + 기호). */
export const CREDIT_STRATEGY_BADGE = '⚠️ 신용융자'

export interface CreditStrategyInput {
  /** 목록 응답의 `use_credit`. 구버전 서버는 안 준다(`undefined` = 모름). */
  useCredit?: unknown
}

/**
 * 이 전략이 **신용융자로 산다고 서버가 말했는가**. 모르면 `false` —
 * 「아니다」가 아니라 「말할 근거가 없다」는 뜻이고, 그때 화면은 침묵한다.
 */
export function creditStrategyApplies({ useCredit }: CreditStrategyInput): boolean {
  return useCredit === true
}

/**
 * 한 줄로 풀어 쓴 말 — 배지의 `title`(마우스 툴팁)이 쓴다.
 * 말할 근거가 없으면 `null`(아무것도 안 붙인다). 폰 짝과 한 글자도 다르지 않다.
 */
export function creditStrategyNote(input: CreditStrategyInput): string | null {
  if (!creditStrategyApplies(input)) return null
  return `${CREDIT_STRATEGY_LABEL} — ${CREDIT_STRATEGY_RISK}`
}

/**
 * 목록 행에 「⚠️ 신용융자」를 적어도 되는가 — 그리고 어느 글자인가.
 *
 * ★끝난 전략에는 안 적는다★ 청산완료·만료·취소된 전략은 더 살 것이 없어 「매수」를
 * 앞날의 이야기로 적으면 거짓이다(§178). 분할매수·분할매도가 도는 회는 아직 산다.
 *
 * ★일시정지에는 적는다 — 문을 넓힌 근거(2026-09-28 · 조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓙ)★
 * 2026-09-27 에 옮겨 올 때 쓴 문은 `checkNoteWhileWatching`
 * (`pending_entry`·`entered`·`entering`·`exiting`)이었고 폰 카드도 같은 넷이라
 * **두 기기가 «갈리지 않고 같이»** `paused` 에 0픽셀이었다(소스로 셌다 · 추측 0건).
 * 그런데 PC 목록·폰 목록 모두 일시정지한 전략을 **같은 행으로 그린다**
 * (이 파일 짝인 `StrategyRunList` 의 이웃 둘도 `scheduledGroup(...) === 'active'` 다).
 * 일시정지는 되돌릴 수 있는 정지라 **이미 빌린 돈으로 산 주식이 그대로 남아 이자가
 * 계속 붙고 반대매매 위험도 그대로다** — 즉 멈춰 두면 「빌린 돈으로 샀다」는 사실을
 * 읽을 자리가 폰·PC 어디에도 0곳이 됐다. 그래서 문을 이웃과 같은 판정 한 벌
 * `scheduledGroup`(그 다섯 = 같은 패널 이웃들의 `!TERMINAL_STATUS`)로 바꿨다.
 *
 * ★문구는 0글자 고쳤다★ 이 배지·툴팁은 앞날의 매수를 약속하는 말이 아니라 등록 폼
 * 스위치가 켜져 있다는 **사실**을 옮긴 것이고(위 두 상수 = 폼 글자 그대로), 멈춰 둔
 * 회에도 그 사실과 이자·반대매매 위험은 변하지 않는다. 지금 멈춰 있다는 것은 같은
 * 행의 상태 배지(`statusBadgeClass`)가 따로 적는다.
 *
 * @returns `'⚠️ 신용융자'`, 또는 적을 것이 없으면 `''`.
 */
export function creditStrategyBadgeText(
  status: string | null | undefined,
  useCredit?: unknown,
): string {
  if (!creditStrategyApplies({ useCredit })) return ''
  return scheduledGroup(status) === 'active' ? CREDIT_STRATEGY_BADGE : ''
}
