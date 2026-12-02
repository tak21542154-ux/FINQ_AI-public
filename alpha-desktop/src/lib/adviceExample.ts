/**
 * AI 포트폴리오 조언 카드가 «예시(미리보기)» 로 내려갔을 때의 판정 — 순수.
 *
 * ★왜 있나(2026-09-04 조각 ㋿¹¹⁸ — 소스로 잰 것)★
 * `UnifiedDashboard` 의 조언 카드는 **머리 배지와 본문이 서로 다른 조건**으로 갈려 있었다.
 * 본문은 `advice` 가 없으면 회색조 예시 블록으로 내려가는데, 배지는 `!hasHoldings` 일
 * 때만 「예시 (미리보기)」를 찍었다. 그런데 `hasHoldings` 는 **코인 도넛 또는 자산군
 * 도넛**이 차 있으면 참인 반면(`hasCoinHoldings || hasAcHoldings`), 조언 호출 가드는
 * **자산군 도넛만** 본다(`acDonut.total <= 0` 이면 아예 부르지 않는다).
 * 그래서 «코인 보유는 읽혔는데 연동계좌 평가금액이 아직 0» 인 구간에서
 * 본문은 예시를 그리는데 머리의 «예시» 표시만 사라졌다 — 예시가 실분석처럼 읽힌다(§178).
 *
 * 여기서 **한 조건**을 정해 배지와 본문이 같이 쓴다. 판정이 있는 화면
 * (조언 도착 · 로딩 중 · 에러)은 이 함수가 `false`/`null` 을 내므로 종전 그대로다.
 */

/** 예시 블록이 뜨는 이유. */
export type AdviceExampleReason =
  /** 보유 자체가 없다 — 종전부터 예시를 띄우던 자리. */
  | 'no-holdings'
  /** 보유는 읽혔는데 조언의 기준이 되는 자산군 평가금액이 아직 없다. */
  | 'no-asset-basis'

export type AdviceCardState = {
  /** 조언 요청이 진행 중인가. */
  loading: boolean
  /** 조언 응답이 도착했는가. */
  hasAdvice: boolean
  /** 조언 요청이 실패했는가. */
  hasError: boolean
  /** 코인·자산군 중 **하나라도** 보유가 읽혔는가(`hasCoinHoldings || hasAcHoldings`). */
  hasHoldings: boolean
}

/**
 * 예시 블록이 뜨는 이유. 뜨지 않으면 `null`.
 *
 * ★본문의 분기 순서와 **같은 순서**여야 한다★ 로딩 → 에러(보유 있을 때만) → 조언 → 예시.
 * 순서가 어긋나면 배지와 본문이 다시 갈린다 — 그게 이 조각이 고치는 결함이다.
 */
export function adviceExampleReason(s: AdviceCardState): AdviceExampleReason | null {
  if (s.loading) return null
  if (s.hasError && s.hasHoldings) return null
  if (s.hasAdvice) return null
  return s.hasHoldings ? 'no-asset-basis' : 'no-holdings'
}

/**
 * 예시 블록 아래 각주.
 *
 * ★이미 연동을 마친 고객에게 «자산 연동 시» 라고 말하지 않는다★ 종전 문구는 보유가
 * 하나도 없는 고객을 전제로 쓰여 있어, 코인은 읽혔는데 계좌 평가금액이 안 잡힌 고객이
 * 읽으면 «연동을 안 했다» 는 뜻이 되어 **하지 않아도 될 일을 하게 만든다.**
 * 없는 원인을 지어내지 않고 **관측한 것만** 적는다 — 평가금액이 아직 안 읽혔다는 사실.
 */
export function adviceExampleFootnote(reason: AdviceExampleReason): string {
  return reason === 'no-asset-basis'
    ? '※ 실제 분석이 아닙니다. 연동된 계좌의 평가금액을 아직 읽지 못해 보유 구조를 분석하지 못했습니다. 잔고가 조회되면 자동으로 바뀝니다.'
    : '※ 실제 분석이 아닙니다. 자산 연동 시 보유 데이터로 자동 대체됩니다.'
}

/** 머리 배지의 `title`. 배지 글자(「예시 (미리보기)」)는 종전 그대로다. */
export function adviceExampleBadgeTitle(reason: AdviceExampleReason): string {
  return reason === 'no-asset-basis'
    ? '실제 분석이 아닌 예시 미리보기입니다. 연동 계좌의 평가금액을 아직 읽지 못했습니다.'
    : '실제 분석이 아닌 예시 미리보기입니다.'
}
