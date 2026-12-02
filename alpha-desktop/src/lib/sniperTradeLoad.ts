/**
 * WILD_SNIPER 패널의 **「최근 거래」 장부만** 못 읽은 회에 무엇이라고 말할지 — 규칙 한 곳.
 *
 * ★왜 필요한가(2026-09-24 · 소스로 셌다 · 추측 0건)★ 패널의 폴링은 두 라우트를
 * `Promise.all` 로 묶어 불렀다 —
 *   `GET /api/sniper/{id}/status`(봇 스냅샷·마지막 멈춤 사유) ·
 *   `GET /api/sniper/{id}/trades`(청산 장부·승률·누적 PnL).
 * `Promise.all` 은 **하나만 터져도** 통째로 `catch` 로 간다. 그래서 장부만 죽은 회에도
 * `setFailed(true)` 가 돼서 `sniperPanelState` 가 이렇게 갈렸다:
 *   · 스냅샷이 손에 없으면 → `unreachable` — **멀쩡히 읽은 봇 상태·진행 포지션·
 *     마지막 멈춤 사유까지 통째로** 「봇 상태를 아직 읽지 못했습니다」로 가려졌다.
 *   · 스냅샷이 손에 있으면 → `ready` 인데 `sniperStaleNote` 가 켜져서
 *     **방금 읽은 값 위에** 「봇 상태를 지금 읽지 못하고 있습니다 — 아래 값은 N분 전
 *     것입니다」 라는 **거짓 낡음 경고**가 붙었다.
 * 둘 다 «못 읽은 것» 과 «읽은 것» 을 뭉뚱그린 것이다(§178).
 *
 * ★그래서 두 칸을 갈라 받고, 죽은 칸만 사유를 말한다★ 이 파일은 그 «죽은 칸» 몫이다.
 *
 * ★규약은 이 패널이 이미 쓰던 것을 그대로 쓴다★
 *   · 사유 뽑기는 `apiErrorText` 한 벌(경로·상태코드·JSON 껍데기를 걷어낸다).
 *     **해석하지 않는다** — 받은 말을 그 자리에 옮길 뿐이다.
 *   · 한 번이라도 읽은 값은 **지우지 않고 언제 것인지 밝힌다**(`sniperStaleNote`·
 *     `profitFetchedAt` 과 같은 한 벌). 지우면 깜빡이고, 고객이 마지막으로 확인된
 *     장부마저 못 보게 된다.
 *   · 한 번도 못 읽었으면 **건수를 사실로 말하지 않는다** — 「0건」·「거래 없음」은
 *     측정값이 아니다.
 */

import { apiErrorText } from './apiErrorText'
import { profitFetchedAtNote } from './profitFetchedAt'

/** 어느 갈래에서도 참인 관측 사실. 원인을 단정하지 않는다. */
export const SNIPER_TRADES_UNREAD_HEAD = '최근 거래 장부를 읽지 못했습니다'
/** 사유를 한 마디도 못 얻었을 때 할 말 — 봇 상태 쪽과 같은 문장이다. */
export const SNIPER_TRADES_UNREAD_ADVICE = '로그인과 서버 연결을 확인해주세요.'
/** 한 번도 못 읽은 회 — 아래 칸이 **비어 있는 이유**가 이것이다. */
export const SNIPER_TRADES_NEVER_TAIL =
  '아래 건수·승률·누적 실현손익은 확인되지 않았습니다.'
/** 예전 값이 손에 남아 있는데 시각조차 모를 때. */
export const SNIPER_TRADES_STALE_UNKNOWN_TAIL =
  '아래 값은 마지막으로 읽은 시점의 것이며 지금 값이 아닙니다.'

export interface SniperTradeLoadView {
  /** 장부 칸 머리에 세울 한 줄. 잘 읽고 있으면 `null`. */
  note: string | null
  /**
   * 건수(머리글 `(N)`)·승률·「거래 없음」 사유를 **사실로 말해도 되는가**.
   * 한 번도 못 읽었으면 `false` — 그때 `0` 은 측정값이 아니다.
   */
  counted: boolean
}

/**
 * @param failed       마지막 장부 요청이 터졌는가
 * @param answered     장부를 **한 번이라도** 성공적으로 읽은 적이 있는가
 * @param readAt       마지막으로 성공적으로 읽은 시각(ms). 모르면 `null`.
 * @param now          지금(ms)
 * @param failError    터졌을 때 던져진 값. ★해석하지 않는다★
 */
export function sniperTradeLoadView(args: {
  failed: boolean
  answered: boolean
  readAt: number | null
  now: number
  failError?: unknown
}): SniperTradeLoadView {
  const { failed, answered, readAt, now } = args
  if (!failed) return { note: null, counted: answered }

  const why = apiErrorText(args.failError, SNIPER_TRADES_UNREAD_ADVICE).trim()
  const reason = !why || why === SNIPER_TRADES_UNREAD_ADVICE
    ? SNIPER_TRADES_UNREAD_ADVICE
    : why

  // 한 번도 못 읽었다 — 보여 줄 값 자체가 없다. 건수를 사실로 말하지 않는다.
  if (!answered) {
    return {
      note: `${SNIPER_TRADES_UNREAD_HEAD} — ${reason} ${SNIPER_TRADES_NEVER_TAIL}`,
      counted: false,
    }
  }

  // 예전 값이 손에 남아 있다 — 지우지 않고 **언제 것인지** 밝힌다.
  const at = profitFetchedAtNote(readAt, now)
  const tail = at
    ? `아래 값은 ${at.text} 입니다. 그 사이 청산이 더 있었을 수 있습니다.`
    : SNIPER_TRADES_STALE_UNKNOWN_TAIL
  return {
    note: `${SNIPER_TRADES_UNREAD_HEAD} — ${reason} ${tail}`,
    counted: true,
  }
}
