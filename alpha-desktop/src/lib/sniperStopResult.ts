/**
 * WILD_SNIPER [정지] 의 결말을 고객 말로 옮기는 규칙 — 화면에서 판정을 만들지 않는다.
 *
 * ★왜 필요한가(2026-10-16 · 백엔드 소스로 셌다 · 추측 0건)★
 *  ⑴ ★「정지 실패」 라고 적으면서 봇은 멈춰 있었다★ `POST /api/sniper/{id}/stop` 은
 *    청산하지 못한 포지션이 남은 회에 **502** 로 나간다 —
 *    「봇은 정지했지만 보유 포지션 N건을 청산하지 못했습니다 (…) — 거래소에서 직접
 *    청산하세요.」(`routes/sniper.py:601`). 그 502 는 `bot.stop()` 과
 *    `_record_user_stop()` 이 **이미 끝난 뒤** 올라온다 — 즉 ⟪봇은 멈췄다⟫ 가 사실이다.
 *    그런데 PC 는 그것을 `catch` 로 받아 「정지 실패: …」 로 적었고
 *    (`WildSniperPanel.onStop`), 그 갈래에서는 `poll()` 도 부르지 않아 패널이
 *    ⟪가동중⟫ 을 그대로 그렸다 ⇒ 고객은 ★멈춘 봇을 돌고 있는 것으로 읽고★,
 *    청산되지 않은 실제 포지션을 거래소에서 처리해야 한다는 말은 「실패」 라는
 *    접두사 뒤로 밀렸다(§178).
 *  ⑵ ★서버가 싣는 두 칸을 읽는 자리가 0곳이었다★ 성공 본문은
 *    `{ok, instance_id, liquidated, already_stopped, open_positions}` 인데
 *    PC `stopSniper` 의 타입은 `{ok: boolean}` 하나였다(`git grep already_stopped --
 *    alpha-desktop alpha-mobile` ⇒ 0건). 그래서
 *    · `already_stopped` — 봇이 **이미 멈춰 있던** 회(스스로 halt 한 뒤)에도
 *      「WILD_SNIPER 정지」 가 떴다. 고객은 제 손으로 끈 것으로 읽는다.
 *    · `open_positions` — [포지션 유지] 로 끈 회에 거래소에 남는 포지션 목록을
 *      서버가 세어 보내는데 화면은 한 글자도 적지 않았다.
 *
 * ★주문·청산 경로는 한 줄도 안 건드린다★ 이 파일에 `fetch`·주문·재시도가 0건이다.
 *  일어난 일을 그대로 말하기만 한다 — 형제 `instanceStopResult`·`openOrdersLeft` 와
 *  같은 꼴이다.
 *
 * ★글자를 새로 짓는 자리를 최소로 두었다★ 502 갈래의 문장은 ⟪서버가 보낸 그 문장⟫
 *  이고(접두사를 떼는 일만 한다), 진짜 실패 갈래는 종전 글자(`정지 실패: …`)와
 *  한 글자도 다르지 않다.
 */
import { apiErrorStatus, apiErrorText } from './apiErrorText'

/**
 * ★이 라우트의 502 는 뜻이 하나다 — ⟪봇은 멈췄고 청산만 실패했다⟫★
 * `stop_bot` 이 올리는 것은 404(정지할 봇이 없다)와 이 502 둘뿐이고(소스로 셌다),
 * 502 는 `sniper_registry.stop()` 이 끝난 뒤에만 올라온다.
 */
export const SNIPER_STOP_LIQUIDATE_FAIL_STATUS = 502

/** 종전 실패 토스트의 기본 사유 — 글자를 바꾸지 않는다. */
export const SNIPER_STOP_FAIL_FALLBACK = '잠시 후 다시 시도해주세요'

export interface SniperStopResultLike {
  /** 실제로 청산이 일어났는가 — 요청값을 되돌려 준 것이 아니다(`sniper.py:612`). */
  liquidated?: unknown
  /** 이 [정지] 전에 이미 멈춰 있었는가(`not was_running`). */
  already_stopped?: unknown
  /** 정지 뒤에도 거래소에 남은 포지션 심볼 — 청산하지 못한 것이다. */
  open_positions?: unknown
}

export interface SniperStopView {
  /** 이 요청 뒤 봇이 실제로 멈췄는가 — 화면을 다시 읽을지 고르는 값이다. */
  stopped: boolean
  /** 띄울 토스트의 결 — 할 일이 남은 회는 성공색으로 지나가지 않는다. */
  kind: 'success' | 'warn' | 'error'
  /** 고객이 읽을 한 줄. */
  text: string
}

/** 거래소에 남은 포지션 한 문장 — 셀 수 없으면 아무 말도 안 한다(§178). */
function openPositionsText(res: SniperStopResultLike | null | undefined): string {
  const raw = Array.isArray(res?.open_positions) ? res?.open_positions : []
  const syms = (raw as unknown[])
    .map((s) => (typeof s === 'string' ? s.trim() : ''))
    .filter((s) => s.length > 0)
  if (syms.length === 0) return ''
  return (
    ` 보유 포지션 ${syms.length}건이 거래소에 그대로 남아 있습니다(${syms.join(', ')}) — ` +
    '봇이 꺼진 뒤에는 이 포지션을 봐 주는 것이 없으니 거래소에서 직접 확인해 주세요.'
  )
}

/**
 * ★이미 멈춰 있던 봇★ — 스스로 멈춘 사유를 이 줄이 지어내지 않는다.
 * 그 사유는 패널이 이미 제 자리에서 적는다(`sniperHaltNotice`·`sniperLastHaltView`).
 */
function alreadyStoppedText(res: SniperStopResultLike | null | undefined): string {
  return res?.already_stopped === true
    ? ' 봇은 이 [정지] 전에 이미 멈춰 있었습니다 — 스스로 멈춘 사유는 위 정지 사유에 적힙니다.'
    : ''
}

/** [정지] 가 200 으로 돌아온 회 — 할 말이 남았으면 성공색으로 지나가지 않는다. */
export function sniperStopSuccessView(
  res: SniperStopResultLike | null | undefined,
): SniperStopView {
  const extra = `${alreadyStoppedText(res)}${openPositionsText(res)}`
  return {
    stopped: true,
    kind: extra ? 'warn' : 'success',
    // ★종전 글자를 지우지 않았다★ 할 말이 없는 회는 어제와 한 글자도 같다.
    text: `WILD_SNIPER 정지${extra}`,
  }
}

/**
 * [정지] 가 예외로 돌아온 회 — ★502 는 실패가 아니다★.
 *
 * 502 에서는 서버 문장이 이미 「봇은 정지했지만 …」 으로 시작하므로 접두사를 붙이지
 * 않는다. 붙이면 한 줄 안에서 「실패」 와 「정지했다」 가 어긋난다.
 */
export function sniperStopFailView(
  err: unknown,
  fallback: string = SNIPER_STOP_FAIL_FALLBACK,
): SniperStopView {
  const reason = apiErrorText(err, fallback)
  if (apiErrorStatus(err) === SNIPER_STOP_LIQUIDATE_FAIL_STATUS) {
    return { stopped: true, kind: 'warn', text: reason }
  }
  return { stopped: false, kind: 'error', text: `정지 실패: ${reason}` }
}
