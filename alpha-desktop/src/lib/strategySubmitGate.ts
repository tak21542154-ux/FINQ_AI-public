/**
 * strategySubmitGate — 「전략매매 등록」 [등록] 버튼을 누를 수 있는가, 없으면 왜인가.
 *
 * ★왜 있나 — 지어낸 문제가 아니다★
 *
 * 예전 버튼은 `disabled={submitting || !activeInst}` 하나였다. 그런데
 * `InstanceAddModal` 은 `getAuthToken()` 이 없으면 백엔드 호출을 건너뛰고
 * **`backendId` 없는 로컬 인스턴스만** 만든다("백엔드 미인증 — 로컬 인스턴스만 추가").
 * 즉 ★로그아웃인데 `activeInst` 가 있는 상태가 실제로 된다★ — 그때 버튼은 멀쩡히
 * 눌리고, 고객은 종목·투입금·차수·매도선을 전부 채운 뒤에야 `handleSave` 의
 * 「로그인이 필요합니다」 토스트로 튕긴다. 그 앞의 입력이 전부 헛일이 된다.
 *
 * 그래서 버튼 판정을 미로그인/미연결 배너·`handleSave` 와 **같은 순서**로 맞춘다:
 *   ① 로그인(`getAuthToken()`) → ② 계좌 연결(`activeInstance?.backendId`).
 *
 * ★`disabled` 만으로 끝내면 안 된다★ 왜 못 누르는지가 화면에 없으면 고객은 더
 * 막막해진다. 배너(인라인)·부제(모달)는 **화면 맨 위**라 긴 폼을 끝까지 스크롤하면
 * 보이지 않는다 — 그래서 이 함수는 `reason` 을 같이 돌려주고, 화면은 그것을
 * **버튼 바로 위**에 띄운다. 문구는 배너와 **같은 말**을 쓴다(새 어휘 0).
 *
 * 「오늘의 매매 동의」(`getDailyConsent`) 는 여기서 보지 않는다 — 렌더 시점에 읽어도
 * 동의 시 다시 그려지지 않아 **틀린 상태를 띄울 수 있다**(§178). 그 갈래는 지금처럼
 * `handleSave` 의 토스트가 맡는다.
 */
import { INSTANCE_ADD_WHERE } from './instanceStartGuide'

import { deadInstanceBlockLine } from './deadInstanceRegisterBlock'

export type StrategySubmitGateInput = {
  /** `getAuthToken()` 이 있나 — 로그인 상태 */
  loggedIn: boolean
  /** `activeInstance?.backendId` 가 있나 — 백엔드에 붙은 계좌인가(로컬 전용이면 false) */
  hasAccount: boolean
  /** 등록 요청이 나가는 중인가 */
  submitting: boolean
  /**
   * ★붙을 수 없는 증권사로 만들어진 계좌인가 (2026-09-10 · BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ¹ᶜ)★
   * `deadInstanceNotice(activeInst)` 를 그대로 넘긴다 — 판정을 여기서 다시 짜지 않는다.
   * 없으면 `null`/생략이고, 그때 이 함수는 예전과 **한 글자도 다르지 않게** 동작한다.
   */
  deadNotice?: { mark: string; text: string } | null
}

export type StrategySubmitGate = {
  disabled: boolean
  /** 왜 못 누르는지. `null` 이면 띄울 것이 없다(누를 수 있거나, 등록 중이거나). */
  reason: string | null
}

export function strategySubmitGate(input: StrategySubmitGateInput): StrategySubmitGate {
  if (!input.loggedIn) {
    return {
      disabled: true,
      reason: '로그인이 필요합니다 — 로그인해야 증권사/거래소 계좌를 연결할 수 있습니다.',
    }
  }
  if (!input.hasAccount) {
    return {
      disabled: true,
      reason: `증권사/거래소 계좌를 먼저 연결하세요 — ${INSTANCE_ADD_WHERE} 에서 만들 수 있습니다.`,
    }
  }
  /**
   * ★계좌는 붙어 있는데 그 증권사로는 주문이 한 건도 안 나가는 경우★
   * ②(계좌 연결) 다음에 온다 — 순서가 바뀌면 계좌가 아예 없는 고객에게
   * 「이 계좌로는…」이라고 있지도 않은 계좌를 말하게 된다.
   * 문구는 탭줄 ⛔ · 첫 화면 배너 · 예약매매 폼과 **같은 한 벌**에서 온다
   * (`deadInstanceNotice`) — 여기서 새로 쓰지 않는다.
   * ★막기만 하지 않는다★ 다른 계좌를 고르면 그대로 등록된다는 길까지 적는다.
   */
  if (input.deadNotice) {
    return {
      disabled: true,
      // 앞 한 줄은 토스트로 같은 말을 하는 곳들과 **한 벌**이다(`deadInstanceRegisterBlock`).
      reason: deadInstanceBlockLine(input.deadNotice)
        + ' 상단 탭줄에서 다른 계좌를 고르시면 그대로 등록하실 수 있습니다.',
    }
  }
  return { disabled: input.submitting, reason: null }
}
