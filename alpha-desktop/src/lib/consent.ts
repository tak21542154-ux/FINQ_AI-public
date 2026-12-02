/**
 * consent — 일일 매매 동의 상태 (#I-6 FABLE5 지적 반영)
 *
 * DailyLaunchModal 이 '오늘 하루 매매 시작' 동의 시 localStorage 에 오늘 날짜를 저장한다.
 * 전략 등록 등 실행 경로는 이 값을 확인해 '실제 사용자 동의'를 증적으로 서명에 담는다
 * (하드코딩 '일일동의' 대신 동의 일자 포함 — 무인가 일임 논란 시 사전동의 증적 강화).
 *
 * ★저장 자리는 하나인데 날짜 함수가 두 벌이었다(조각 ㋿¹³⁹)★
 * 쓰는 쪽(`DailyLaunchModal`)은 `getFullYear/getMonth/getDate` 로 **로컬** 날짜를 저장하고,
 * 읽는 쪽(여기)은 `new Date().toISOString().slice(0, 10)` 로 **UTC** 날짜를 만들어 비교했다.
 * KST=UTC+9 라 **매일 00:00~09:00 KST** 에는 두 값이 하루 어긋난다. 그 구간에 [예] 를 누른
 * 고객은 모달이 오늘 날짜를 저장해 **동의창이 다시 뜨지 않는데**, 전략을 등록하려 하면
 * 여기가 `consentedToday=false` 를 내어 「오늘의 매매 동의가 필요합니다」로 거절당했다 —
 * 장전 예약매매를 거는 바로 그 시간대에 빠져나갈 길이 없었다. `consentSignature()` 도
 * 같은 구간에서 `일일동의:미확인` 을 실어 위에 적은 사전동의 증적이 비어 나갔다.
 * (같은 UTC 날짜 결함은 `executionSummary.ts:8~13` 에서 한 번 잡혔고 이 파일만 빠져 있었다.)
 *
 * 그래서 **키도 날짜 함수도 한 벌로 모은다.** 날짜는 새로 만들지 않고 이미 있는
 * `kstDateKey`(백엔드가 자른 날짜와 대조하려고 둔 KST 헬퍼)를 그대로 쓴다 — 한국 PC 에서는
 * 로컬=KST 라 저장 동작이 종전과 한 글자도 다르지 않고, 증적 날짜가 서버 KST 날짜와 맞는다.
 */
import { kstDateKey } from './realizedProfitSummary'

/** 동의 일자를 담는 유일한 저장 자리. 쓰는 쪽·읽는 쪽이 같은 상수를 본다. */
export const CONSENT_KEY = 'finq_daily_consent_date'

/** 동의의 '오늘' — KST(UTC+9) 기준 'YYYY-MM-DD'. 저장·판정이 같은 함수를 쓴다. */
export function consentDateKey(now: Date = new Date()): string {
  return kstDateKey(now)
}

export function getDailyConsent(now: Date = new Date()): { consentedToday: boolean; date: string | null } {
  let date: string | null = null
  try { date = localStorage.getItem(CONSENT_KEY) } catch { /* localStorage 불가 */ }
  return { consentedToday: date === consentDateKey(now), date }
}

/** 등록 페이로드 consent_signature 용 — 실제 동의 일자 포함. 미동의면 '미확인'. */
export function consentSignature(now: Date = new Date()): string {
  const { date, consentedToday } = getDailyConsent(now)
  return consentedToday && date ? `일일동의:${date}` : '일일동의:미확인'
}

/**
 * 「오늘의 매매 시작」 창을 **지금** 띄워야 하는가 (조각 ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ²¹¹¹ᵃ¹ᐟᐟᵍ 실측에서 갈라져 나옴).
 *
 * ★실측 — 지어낸 문제가 아니다★ `DailyLaunchModal` 은 이 판정을 **마운트 때 딱 한 번**만
 * 했다(`useEffect(..., [])`). 그 창은 `screen === 'main'` 인 동안 계속 붙어 있으므로,
 * 시스템 트레이딩 PC 를 **밤새 켜 둔 채** 자정을 넘기면 `consentDateKey()` 는 다음 날로
 * 바뀌는데 창은 다시 뜨지 않았다. 그 뒤로는
 *   · `AIRecommendations:154` · `StrategyForm:663` → 「오늘의 매매 동의가 필요합니다」로 **거절**.
 *     동의를 줄 창이 뜨지 않으니 **프로그램을 껐다 켜기 전에는 빠져나갈 길이 없었다.**
 *   · 나머지 셋(`RegisterConfirmModal` · `ImageProposeModal` · `ScheduledStrategyPanel`)은
 *     그대로 등록되면서 감사기록에 `일일동의:미확인` 이 남았다(`d0741473a` 이후).
 * 한 결함이 «고객이 막히는 일» 과 «기록이 비는 일» 을 동시에 만들고 있었다.
 *
 * ★그런데 «다시 재기» 만 붙이면 고객을 창에 가둔다★ [예] 는 저장이 실패해도 진행을
 * 허용한다(그 창의 `handleYes` catch — 세션 내 재표시 방지는 `visible=false` 뿐이었다).
 * 저장이 막힌 PC 에서 주기적으로 다시 재면 창이 60초마다 되살아난다. 그래서 이 판정은
 * **저장된 날짜**와 **이 세션에서 이미 [예] 를 누른 날짜** 둘을 함께 본다.
 *
 * 순수 함수다 — `localStorage` 도 `Date` 도 여기서 읽지 않는다(부르는 쪽이 넘긴다).
 */
export function shouldShowDailyConsent(input: {
  /** `localStorage` 에 저장된 동의 일자. 읽지 못했으면 `null`. */
  storedDate: string | null
  /** 이 세션에서 [예] 를 누른 날짜. 아직 안 눌렀으면 `null`. 저장 실패해도 채워진다. */
  acceptedInSession: string | null
  /** 지금의 '오늘'(KST) — `consentDateKey()`. */
  today: string
}): boolean {
  if (input.storedDate === input.today) return false
  if (input.acceptedInSession === input.today) return false
  return true
}
