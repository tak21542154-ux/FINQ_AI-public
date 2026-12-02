/**
 * ★2단계(증권사 연동)에 도착한 PC 고객에게 «무슨 일이 일어났는지» 말하는 한 줄★
 *  (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ → 로그인만 한 고객까지 ᵃ³ᵃ)
 *
 * 실측 — PC 가입은 모달이다(`components/login/TrialSignupModal.tsx`). 성공하면
 * `onSuccess()` 하나로 끝나고 호출부(`Step1Login.tsx:213`)는
 * `setShowTrial(false); onNext()` 뿐이라, 고객 화면에서는 **가입창이 사라지고
 * 「증권사 연동」이 대신 떠 있다.** 가입이 됐다는 말도, 다음이 무엇인지도 없다.
 * 폰은 `3f025dfb1` 로 「가입 완료 → 어디로 가는지」를 이미 갈랐는데 PC 에는
 * 그 왕복 자체가 없었다.
 *
 * 더 나쁜 경우가 하나 더 있다. 오류 화면에서 [앱 새로고침 후 고객 게시판 열기] 를
 * 눌러 온 고객은 로그인 화면이 쪽지를 들고 있다가 매매 화면 바로 앞에서 다시 놓는다
 * (`CRASH_BOARD_LOGIN_WAIT_NOTE`, 커밋 `bfa3c440b`). 그런데 그 안내는 **1단계에만**
 * 그려진다 — 2단계로 넘어가는 순간 사라진다.
 *
 * ★로그인만 한 고객도 2단계에 온다(조각 ᵃ³ᵃ)★ 쪽지를 들고 2단계로 넘어오는 길은
 * 가입만이 아니다. 이미 계정이 있는 고객이 **로그인만** 해도, 서버 조회가 성공하고
 * 연동 계좌가 0건이면 그대로 2단계다(`loginOnboardDecision.decideAfterLogin` →
 * `next: 'onboarding'`, 계좌가 하나라도 있으면 `main` 이라 여기 오지 않는다).
 * 그 고객은 종전에 1단계의 게시판 안내를 두고 온 뒤로 「내가 뭘 부르고 있었지」를
 * 다시 볼 곳이 없었다 — 증권사 연동은 오래 걸리는 일이라 더 그렇다.
 * 두 경우가 **같은 한 자리**(`Step2Broker` 의 `doneNote`)를 쓰므로 줄이 겹칠 일은
 * 구조적으로 없다 — 가입 고객에게는 가입 문장이, 로그인만 한 고객에게는 게시판
 * 문장이 하나씩 나간다.
 *
 * ★§178 — 지어내지 않는다★
 * - 「연결을 마치면」이라고 적는다. 국내주식(stock) 실연동은 연결 뒤에 계좌 설정
 *   (Step3)이 한 단계 더 있어(`LoginScreen.handleBrokerNext`) 「연결하면 바로
 *   매매 화면」은 거짓이 된다.
 * - 「나중에 연동하기 (모의투자 모드)」는 그 화면에 **실제로 있는 버튼 이름**
 *   그대로다(`Step2Broker.tsx:386`). 그 길은 `skipped=true` 로 곧장 메인이다.
 * - 게시판 문장은 쪽지를 **실제로 집어 든 경우에만** 붙인다. 안 들고 있으면
 *   열어 주겠다고 말하지 않는다.
 * - 「연결된 증권사·거래소가 아직 없어」는 추측이 아니다 — 서버 조회가 0건일 때만
 *   이 화면이 뜬다(위 `decideAfterLogin`).
 * - 가입도 아니고 쪽지도 없으면 `null` 이다. 할 말이 없으면 만들지 않는다.
 */

import { SUPPORT_BOARD_NAME } from './supportBoardView'

/** 그 화면에 실제로 있는 건너뛰기 버튼 이름 (`Step2Broker.tsx:386`). */
const SKIP_BUTTON = '[나중에 연동하기 (모의투자 모드)]'

/** 2단계(증권사 연동)에 적을 한 줄. 적을 것이 없으면 `null`. */
export function signupDoneNote(opts: {
  /** 이 화면에 온 것이 방금 «가입» 때문인가 (로그인만 한 경우는 false) */
  justSignedUp: boolean
  /** 오류 화면이 부른 「고객 게시판」 쪽지를 로그인 화면이 들고 있는가 */
  boardPending: boolean
}): string | null {
  /** 쪽지를 들고 있을 때 «언제» 열리는지 — 두 경우가 같은 약속을 한다. */
  const boardOpensWhen =
    `연결을 마치거나 아래 ${SKIP_BUTTON} 를 고르시면,`

  if (opts.justSignedUp) {
    const head = '가입이 완료되었습니다. 이어서 거래하실 증권사·거래소를 연결해 주세요.'
    const tail = opts.boardPending
      ? ` ${boardOpensWhen} 부르셨던 「${SUPPORT_BOARD_NAME}」도 그때 함께 열립니다.`
      : ` 지금 연결하지 않으셔도 아래 ${SKIP_BUTTON} 로` +
        ' 모의투자부터 시작하실 수 있습니다.'

    return head + tail
  }

  // 로그인만 한 고객 — 화면을 바꿀 이유는 쪽지를 들고 있을 때뿐이다.
  if (!opts.boardPending) return null

  return (
    `「${SUPPORT_BOARD_NAME}」을 열려고 앱을 다시 띄우셨습니다.` +
    ' 연결된 증권사·거래소가 아직 없어 이 화면이 먼저 떴습니다.' +
    ` ${boardOpensWhen} 게시판이 그때 열립니다.`
  )
}
