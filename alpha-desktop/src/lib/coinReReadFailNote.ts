/**
 * coinReReadFailNote — 매매 화면 탭줄에서 「거래소에 다시 묻기」를 눌렀는데
 * **한 건도 못 읽은 회차**에 적을 한 줄.
 *
 * ★왜 있나(2026-09-20 조각 ᵈʳᵛ-g⁶ᵃ² · 소스로 셌다 · 추측 0건)★
 * 종전에는 `InstanceTabBar.tsx:179` 가 그 자리에서 원인을 **단정**했다 —
 * 「… 한 건도 읽지 못했습니다 — **계좌의 API 키 상태를 확인해 주세요**」.
 * 그런데 그 갈래에 떨어지는 회는 한 가지가 아니다. `refreshCoinBalances` 는
 * `fetchBalance(...).catch(() => null)` 로 **닿지 못한 회도 삼켜서** 같은
 * 「못 읽음」으로 세고(`succeededOutcomeIds` 는 `total != null` 만 읽었다고 센다),
 * 그래서 인터넷이 끊긴 회·백엔드가 내려간 회·거래소가 거절한 회가 전부
 * 이 한 문장을 읽는다. API 키가 멀쩡한 고객이 **거래소 사이트에 들어가 키를 지우고**
 * **다시 발급하다가** 인스턴스를 멎게 만드는 길이 여기서 열린다.
 *
 * ★정작 아는 것은 버리고 있었다★ 거래소가 거절 사유를 말해 준 회에는 그 한 줄이
 * `outcomeFromCryptoBalance` → `applyCoinBalanceOutcomes` 를 타고 계좌의
 * `coinBalanceReason` 에 **이미 실려 있다**. 화면은 그것을 한 번도 안 읽었다.
 *
 * ★새 어휘를 지지 않는다(§178)★ 사유를 꺼내는 규칙과 머리말은 이미 한 벌이다
 * (`serverErrorReason` 의 `customerReasonTail`·`COIN_SAID_LABEL`) — 그대로 부른다.
 * 아무도 사유를 안 준 회에는 **모른다고 적는다.** 원인을 고르지 않는다.
 */
import { COIN_SAID_LABEL, customerReasonTail } from './serverErrorReason'
import { NETWORK_FAIL_RETRY_ADVICE } from './apiErrorText'

/** 무슨 일이 있었나. 어느 갈래든 이 앞머리는 같다. */
export const COIN_REREAD_FAIL_HEAD = '방금 거래소에 다시 물었지만 한 건도 읽지 못했습니다'

/**
 * 사유를 아무도 안 준 회에 붙일 뒤꼬리.
 * ★원인을 단정하지 않는다★ 닿지 못한 것인지 거래소가 말없이 거절한 것인지
 * 이 자리는 모른다 — 아는 만큼만 적고, 권유는 있던 한 벌을 쓴다.
 */
export const COIN_REREAD_NO_REASON_TAIL =
  `거래소가 사유를 알려 주지 않았습니다 — ${NETWORK_FAIL_RETRY_ADVICE}`

/**
 * 못 읽은 계좌들의 `coinBalanceReason` 을 받아 화면에 적을 한 줄로 만든다.
 *
 * · 찍어도 되는 사유가 하나라도 있으면 **그것만** 적는다(같은 말은 한 번만).
 * · 하나도 없으면 모른다고 적는다.
 */
export function coinReReadFailNote(
  reasons: readonly (string | null | undefined)[],
): string {
  const said: string[] = []
  for (const r of reasons) {
    const tail = customerReasonTail(r, COIN_SAID_LABEL)
    if (tail && !said.includes(tail)) said.push(tail)
  }
  if (said.length === 0) return `${COIN_REREAD_FAIL_HEAD} — ${COIN_REREAD_NO_REASON_TAIL}`
  return `${COIN_REREAD_FAIL_HEAD} — ${said.join(' · ')}`
}
