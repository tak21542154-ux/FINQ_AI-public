// 호가 폴링을 언제 쉬게 할지 — 사유 하나에 말과 행동을 맞춘다. (2026-09-04)
//
// ★왜 이 파일이 생겼나★ 호가창은 사유와 무관하게 같은 주기로 계속 쳤다
// (주식 10초 = 분당 6회 · 코인 4초 = 분당 15회). 그런데 화면은 같은 순간에
// `retryHelps: false` 로 「앱을 다시 켜도 달라지지 않습니다」·「다시 로그인하면
// 호가가 표시됩니다」라고 말한다 — **말과 행동이 다르다.** 그 사이 저사양 고객
// PC 는 풀릴 수 없는 요청을 계속 만들어 보낸다(호가창은 멀티호가·전략 패널과
// 함께 떠 있어 타이머가 겹친다 — `lib/visibleInterval.ts` 가 생긴 이유와 같다).
//
// ★그런데 '완전 정지' 로 가지 않는다★ `auth`(로그인 만료)에서 멈춰 버리면
// 고객이 시킨 대로 다시 로그인해도 화면이 죽은 채 남는다. 되살릴 신호가 있는지
// 실제로 찾아봤고 — `setAuthToken`(`api/backend.ts:33`)의 `alpha:auth-changed`
// 는 **익명↔인증 '플립' 때만** 뜬다. 토큰이 만료된 채 남아 있다가 재로그인하는
// (바로 이) 경우는 `wasLoggedIn === !!token` 이라 **이벤트가 뜨지 않는다.**
// 그러니 정지가 아니라 **느린 재확인**이다: 헛요청은 30배 줄이면서, 재로그인·
// 서버 배포가 저절로 복구되는 길은 남긴다. 화면 문구는 한 글자도 안 바뀐다.
import type { OrderbookFailText } from './orderbookFailText'

/**
 * 기다려도 안 풀리는 사유일 때 다음 조회까지 쉬는 시간.
 * 5분 — 재로그인·서버 배포를 고객이 알아채기 전에 화면이 스스로 복구되는
 * 상한이면서, 분당 6~15회를 0.2회로 떨어뜨린다.
 */
export const ORDERBOOK_RETRY_PAUSE_MS = 5 * 60_000

/**
 * 실패 문구 한 벌(`retryHelps`)을 그대로 폴링 판단에 쓴다.
 * ★사유 목록을 여기에 다시 적지 않는다★ 두 벌이 되면 문구는 '기다려도 안 된다'
 * 인데 폴링은 계속 도는(지금 고치는 바로 그) 어긋남이 다시 생긴다.
 *
 * @returns 다음 조회까지 쉴 밀리초. 0 이면 평소 주기대로 계속 친다.
 */
export function orderbookRetryPauseMs(text: Pick<OrderbookFailText, 'retryHelps'>): number {
  return text.retryHelps ? 0 : ORDERBOOK_RETRY_PAUSE_MS
}

/** 성공했거나 아직 실패한 적 없으면 쉬지 않는다 — 조회를 막는 쪽으로 틀리지 않게. */
export function orderbookPollPaused(pausedUntilMs: number, nowMs: number): boolean {
  return pausedUntilMs > nowMs
}

/**
 * 멀티호가 **셀 하나**가 다음 조회까지 쉴 시각(에폭 ms). 0 이면 평소 주기대로 친다.
 *
 * ★왜 셀별인가★ 멀티호가는 셀별 타이머가 아니라 부모 effect 하나가
 * `Promise.all` 로 보이는 셀을 **전부 한 번에** 친다(4초 · 8슬롯이면 분당 120요청).
 * 그래서 쉬는 판단은 타이머가 아니라 **종목별**이어야 한다 — 한 셀이 로그인 만료로
 * 쉬는 동안 옆 셀의 호가는 평소대로 계속 들어와야 한다.
 *
 * ★`state==='error'` 로 좁히는 이유★ 글로벌 셀은 호가가 실패해도 **다른 라우트**
 * (`/api/futures/ticker`)에서 현재가가 살아 있으면 `state:'empty'` + `fail` 을 함께
 * 낸다. 그 갈래에서 쉬면 살아 있는 현재가가 5분 동안 멈춘 채 '지금 값' 처럼 보인다
 * (§178). 화면에 아무 값도 없는 `error` 갈래만 쉰다.
 */
export function orderbookCellPauseUntilMs(
  quote: { state: string; fail?: Pick<OrderbookFailText, 'retryHelps'> },
  nowMs: number,
): number {
  if (quote.state !== 'error' || !quote.fail) return 0
  const pause = orderbookRetryPauseMs(quote.fail)
  return pause > 0 ? nowMs + pause : 0
}

/**
 * **쉬는 중임을 화면에 말할 한 줄.** 쉬지 않는 사유(`retryHelps: true`)면 `null`.
 *
 * ★왜 필요한가★ 위 두 함수는 **행동**만 고쳤다. 화면은 마지막 사유를 그대로 들고
 * 있어 「앱을 다시 켜도 달라지지 않습니다」·「서버 업데이트가 필요합니다」라고 말하는데,
 * 그 옆에 조회를 **계속 하고 있다는 말이 한 글자도 없다.** 고객은 조회가 아예 멈춘
 * 줄 알고 앱을 껐다 켠다 — 실제로는 서버가 배포되면 5분 안에 저절로 풀린다.
 * 틀린 말을 한 것은 아니지만, 고객이 할 필요 없는 일을 하게 만든다.
 *
 * ★주기를 문구에 손으로 적지 않는다★ `ORDERBOOK_RETRY_PAUSE_MS` 에서 뽑는다.
 * 두 벌이 되면 이 파일이 막으려던 바로 그 어긋남(말과 행동이 다른 것)이 문구 쪽에서
 * 다시 난다 — 상수를 바꾸면 문구가 자동으로 따라온다.
 *
 * ★'화면이 보이는 동안' 을 빼지 않는다★ 폴링은 `lib/visibleInterval.ts` 로 걸려
 * 있어 창이 가려지면 **정말로 멈춘다**(저사양 PC 대응). 그냥 「5분마다 확인합니다」로
 * 적으면 가려진 동안에도 도는 것처럼 읽혀 §178 위반이다.
 */
export function orderbookRetryPauseNote(
  text: Pick<OrderbookFailText, 'retryHelps'>,
): string | null {
  const pause = orderbookRetryPauseMs(text)
  if (pause <= 0) return null
  return `화면이 보이는 동안 ${Math.round(pause / 60_000)}분마다 다시 확인합니다.`
}
