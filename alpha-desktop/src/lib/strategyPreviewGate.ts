/**
 * strategyPreviewGate — 「📊 과거 성과 미리보기」 버튼을 누를 수 있는가, 없으면 왜인가.
 *
 * ★왜 있나 — 지어낸 문제가 아니다★
 *
 * 그 버튼은 `disabled` 속성이 **아예 없었다**(`StrategyForm.tsx` 의
 * `<button type="button" onClick={handlePreview}>`). 그런데 `handlePreview` 의 첫 줄이
 * `if (!getAuthToken()) { toastError('로그인이 필요합니다'); return }` 이다 — 즉 로그아웃
 * 고객은 종목·차수·매도선을 다 채우고 누른 뒤에야 토스트 한 줄로 튕긴다.
 * [등록] 버튼에서 `strategySubmitGate` 로 없앤 그 병이 여기 그대로 남아 있었다.
 *
 * ★그러나 판정이 [등록]과 같지 않다 — `strategySubmitGate` 를 쓰면 안 된다★
 * 미리보기는 `/api/backtest/simulate` 만 부르는 **읽기 전용**이라 주문이 나가지 않는다.
 * 그래서 계좌 연결(`activeInstance?.backendId`)이 필요 없다 — 등록용 게이트를 그대로
 * 가져오면 **계좌를 아직 안 붙인 고객의 미리보기까지 막는 과잉 차단**이 된다.
 * 실제로 `handlePreview` 는 `backendId` 를 한 번도 읽지 않는다. 여기서 보는 것은
 * 로그인 하나뿐이다.
 *
 * ★이미 화면에 떠 있는 사유는 두 번 말하지 않는다★
 * 자산군 때문에 미리보기가 막히는 갈래(`previewBlockNote`)는 버튼 **바로 아래** 붉은
 * 상자로 이미 떠 있다. 그 경우 버튼은 못 누르게 하되(눌러도 같은 토스트로 끝난다)
 * `reason` 은 `null` 로 둔다 — 같은 문장을 위아래로 두 번 읽히지 않기 위해서다.
 *
 * 종목코드 미입력·조건식 미선택·보유선 범위처럼 **고객이 지금 채우는 중**인 값은 여기서
 * 보지 않는다. 그건 막힌 상태가 아니라 작성 중이고, 지금처럼 `handlePreview` 의 토스트가
 * 어디를 고쳐야 하는지 말해 준다.
 */

export type StrategyPreviewGateInput = {
  /** `getAuthToken()` 이 있나 — 로그인 상태 */
  loggedIn: boolean
  /**
   * 이 자산군/진입방식에서는 미리보기 자체가 막힌다는 사유. 화면(버튼 아래 붉은 상자)에
   * **이미 떠 있는** 문장이다. 막히지 않으면 `null`.
   */
  blockNoteShown: string | null
}

export type StrategyPreviewGate = {
  disabled: boolean
  /** 왜 못 누르는지. `null` 이면 새로 띄울 것이 없다(누를 수 있거나, 화면에 이미 떠 있다). */
  reason: string | null
}

export function strategyPreviewGate(input: StrategyPreviewGateInput): StrategyPreviewGate {
  // `handlePreview` 와 **같은 순서**로 본다 — 로그인이 첫 관문이다.
  if (!input.loggedIn) {
    return {
      disabled: true,
      // 「로그인이 필요합니다」는 `handlePreview` 가 쓰는 바로 그 말이다(새 어휘 0).
      // 뒷말은 계좌 연결을 시키지 않는다 — 미리보기에는 계좌가 필요 없기 때문이다.
      reason: '로그인이 필요합니다 — 과거 성과는 서버에서 계산합니다(계좌 연결은 필요 없습니다).',
    }
  }
  if (input.blockNoteShown) {
    return { disabled: true, reason: null }
  }
  return { disabled: false, reason: null }
}
