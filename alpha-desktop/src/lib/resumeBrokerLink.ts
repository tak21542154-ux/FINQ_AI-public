/**
 * ★2단계에서 [뒤로] 로 돌아온 고객은 «다시 로그인»해야 했다
 *  (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ)★
 *
 * 실측 — `Step2Broker` 의 [뒤로] 는 `setLoginStep(1)` 하나뿐이다
 * (`screens/LoginScreen.tsx`). 그러면 `Step1Login` 이 **다시 마운트**되고
 * 비밀번호 칸이 빈 채로 뜬다(`password` 는 `useState('')` 로 시작한다).
 * 토큰은 이미 저장돼 있는데(`backendLogin` 성공 뒤에만 `onNext`)
 * 그 사실을 쓰는 길이 이 화면에 **0건**이었다 — 2단계로 되돌아가는 손잡이가
 * 없어서, 연동 화면을 잠깐 물러났던 고객은 아이디·비밀번호를 처음부터
 * 다시 넣어야 했다.
 *
 * ★§178 — 지어내지 않는다★
 * · 「로그인은 이미 마치셨습니다」는 추측이 아니다 — 이 손잡이는 **2단계에서
 *   [뒤로] 를 누른 고객에게만** 뜬다. 거기 닿으려면 백엔드 로그인이 성공해
 *   토큰이 저장돼야 한다.
 * · 연동이 «끝났다»고 말하지 않는다. 되돌아가는 곳은 연동을 **하는** 화면이다.
 * · 아래 칸이 비어 있는 이유도 같이 적는다 — 다른 아이디로 로그인할 수도
 *   있기 때문이고, 그 길을 막지 않는다(폼은 그대로 아래에 있다).
 * · ★연동 조회가 막힌(`blocked`) 고객에게는 안 뜬다★ 그 칸(「연동 상태를
 *   확인하지 못했습니다」)은 **일부러 멈춘 자리**다 — 이미 연동한 계좌가
 *   있는지 알 수 없어서 연동 화면을 다시 띄우지 않기로 한 곳이라
 *   (`loginOnboardDecision`), 여기서 2단계로 건너뛰게 하면 그 판단을
 *   무너뜨리고 같은 계좌를 또 만들게 한다.
 */

/** 손잡이의 이름 — 되돌아가는 곳이 「증권사 연동」 화면이라는 사실만 말한다. */
export const RESUME_BROKER_ACTION = '이어서 연동하기'

export interface ResumeBrokerPrompt {
  /** 왜 이 화면으로 돌아왔고 왜 비밀번호를 다시 안 넣어도 되는지. */
  note: string
  /** 손잡이에 적을 글자 — `note` 가 가리키는 이름과 항상 같다. */
  action: string
}

/**
 * 1단계 화면이 «2단계로 되돌아가는 손잡이»를 내밀지 결정한다.
 *
 * @param cameBackFromBroker 2단계(증권사 연동)의 [뒤로] 를 눌러 온 고객인가.
 * @param blocked 「연동 상태를 확인하지 못했습니다」 칸이 떠 있는가(일부러 멈춘 자리).
 * @returns 내밀 것이 없으면 `null` — 할 말이 없으면 만들지 않는다.
 */
export function resumeBrokerLinkPrompt(opts: {
  cameBackFromBroker: boolean
  blocked: boolean
}): ResumeBrokerPrompt | null {
  if (!opts.cameBackFromBroker) return null
  if (opts.blocked) return null
  return {
    note:
      '「증권사 연동」에서 돌아오셨습니다. 로그인은 이미 마치셨으니' +
      ` 아이디·비밀번호를 다시 넣지 않으셔도 됩니다 — [${RESUME_BROKER_ACTION}]` +
      ' 를 누르시면 그 화면으로 돌아갑니다.' +
      ' 아래 칸이 비어 있는 것은 다른 아이디로 로그인하실 수도 있기 때문입니다.',
    action: RESUME_BROKER_ACTION,
  }
}
