import { readFileSync } from 'fs'
import { join } from 'path'

import { describe, it, expect } from 'vitest'
import {
  ORDER_ROUTE,
  ORDER_RETURN_NOTICE,
  ORDER_RETURN_HEAD,
  orderReturnNotice,
  orderReturnNoticeText,
  orderBackAction,
} from './orderReturnAfterLogin'
import {
  ORDER_CHECK_LEDGER,
  MOCK_ORDER_CHECK_LEDGER,
  MOCK_STOPPED_ORDER_CHECK_LEDGER,
  orderCheckLedgerText,
} from './orderPlaceResult'
import { openOrdersTitle } from './coinOpenOrders'
import {
  LOGIN_DEFAULT_ROUTE,
  LOGIN_RETURN_ROUTES,
  loginReturnHref,
} from './loginRedirect'
import { sessionExpiredHref, SESSION_EXPIRED_PARAM } from './sessionExpiryRedirect'

describe('주문 화면에서 만료된 고객은 주문 화면으로 돌아온다', () => {
  it('만료 신호가 `/order` 를 돌아갈 곳으로 싣는다', () => {
    expect(sessionExpiredHref('/order')).toEqual({
      pathname: '/login',
      params: { [SESSION_EXPIRED_PARAM]: '1', next: ORDER_ROUTE },
    })
  })

  it('로그인을 마치면 그 주문 화면으로 돌려보낸다 — 첫 화면이 아니다', () => {
    const href = loginReturnHref({ next: ORDER_ROUTE, [SESSION_EXPIRED_PARAM]: '1' })
    expect(href).toEqual({
      pathname: ORDER_ROUTE,
      params: { [SESSION_EXPIRED_PARAM]: '1' },
    })
  })

  // ★칸 이름이 어긋나면 돌아온 화면이 «왜 새로 열렸는지» 를 영영 말하지 못한다★
  // 두 파일이 서로를 import 할 수 없어(순환) 글자로 적혀 있으므로 여기서 대조한다.
  it('돌아갈 때 실어 보내는 칸 이름이 만료 칸과 같다', () => {
    const href = loginReturnHref({ next: ORDER_ROUTE, [SESSION_EXPIRED_PARAM]: '1' })
    expect(typeof href).toBe('object')
    expect((href as { params: Record<string, string> }).params[SESSION_EXPIRED_PARAM]).toBe('1')
  })

  it('목록에 들어 있다', () => {
    expect(LOGIN_RETURN_ROUTES).toContain(ORDER_ROUTE)
  })
})

describe('orderReturnNotice', () => {
  it('만료를 거쳐 온 회에만 말한다', () => {
    expect(orderReturnNotice({ [SESSION_EXPIRED_PARAM]: '1' })).toBe(ORDER_RETURN_NOTICE)
  })

  it('그냥 들어온 회에는 아무 말도 안 한다', () => {
    for (const bad of [null, undefined, {}, [], 'x', { [SESSION_EXPIRED_PARAM]: '0' }, { [SESSION_EXPIRED_PARAM]: 1 }]) {
      expect(orderReturnNotice(bad as never)).toBeNull()
    }
  })

  it('같은 이름이 여러 번이면 첫 값만 본다', () => {
    expect(orderReturnNotice({ [SESSION_EXPIRED_PARAM]: ['1', '0'] })).toBe(ORDER_RETURN_NOTICE)
    expect(orderReturnNotice({ [SESSION_EXPIRED_PARAM]: ['0', '1'] })).toBeNull()
  })

  // ★§178 — 모르는 것을 단정하지 않는다★ 이 화면은 직전 주문이 접수됐는지 모른다.
  it('주문이 나갔다/안 나갔다 를 단정하지 않는다', () => {
    expect(ORDER_RETURN_NOTICE).not.toMatch(/전송되지 않았습니다|접수되지 않았습니다|취소되었습니다/)
    // 대신 확인할 자리를 알려 준다.
    expect(ORDER_RETURN_NOTICE).toContain('미체결')
  })

  it('칸이 비어 있는 이유를 적는다', () => {
    expect(ORDER_RETURN_NOTICE).toContain('수량')
    expect(ORDER_RETURN_NOTICE).toContain('가격')
  })
})

describe('orderBackAction', () => {
  it('갈 곳이 있으면 여태 그대로 뒤로 간다', () => {
    expect(orderBackAction(true)).toEqual({ kind: 'back' })
  })

  // ★눌러도 아무 일이 없는 화살표를 남기지 않는다★ 로그인을 거쳐 돌아온 회가 그렇다.
  it('갈 곳이 없으면 첫 화면으로 내보낸다', () => {
    expect(orderBackAction(false)).toEqual({ kind: 'replace', pathname: LOGIN_DEFAULT_ROUTE })
  })

  it('모르면(불리언이 아니면) 갇히는 쪽이 아니라 나가는 쪽을 고른다', () => {
    for (const unknown of [undefined, null, 'true', 1, {}]) {
      expect(orderBackAction(unknown)).toEqual({ kind: 'replace', pathname: LOGIN_DEFAULT_ROUTE })
    }
  })
})

/* ── 조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ (2026-09-19) ────────────────────────────────────────
 * ★이 안내가 가리키던 표에는 그 주문이 한 건도 없었다★ 옛 문장은 「「정정/취소」
 *   탭의 미체결 내역에서 확인해 주세요」 였는데, 그 표는 DB `Order` 장부라 이 화면이
 *   내는 주문(`POST /api/instances/{id}/order`)이 **한 건도 안 들어간다.** 접수됐는지
 *   가장 모르는 회에 언제나 빈 표로 보낸 셈이고, 고객은 「안 나갔구나」로 읽고 같은
 *   주문을 한 번 더 낸다(실계좌면 이중주문).
 */
describe('돌아온 안내가 가리키는 곳 (조각 ᶜᵖⁿ-b⁶ᵃ⁴ˣ¹ᵈ²ᵇ)', () => {
  const live = { assetClass: 'stock', isMock: false } as const

  it('★죽은 장부로 보내지 않는다★ 실계좌면 그 주문이 실제로 들어 있는 칸을 댄다', () => {
    const t = orderReturnNoticeText(live)
    expect(t).toContain(`「${openOrdersTitle('stock')}」`)
    expect(t).toContain('「주문 → 정정/취소」')
    // 옛 문장(0건인 표를 가리키던 그 말)은 더 서지 않는다.
    expect(t).not.toContain('「정정/취소」 탭의 미체결 내역')
  })

  it('★말을 두 벌로 두지 않는다★ 주문 결과 알림과 **같은 한 벌**로 짓는다', () => {
    for (const account of [
      live,
      { assetClass: 'stock', isMock: true, running: true },
      { assetClass: 'stock', isMock: true, running: false },
      { assetClass: 'crypto', isMock: false },
      null,
    ]) {
      expect(orderReturnNoticeText(account)).toBe(
        ORDER_RETURN_HEAD + orderCheckLedgerText(account),
      )
    }
  })

  it('모의 계좌도 갈래마다 갈라 말한다 — 옛 문장은 셋을 한 말로 뭉갰다', () => {
    const mock = { assetClass: 'stock', isMock: true } as const
    expect(orderReturnNoticeText({ ...mock, running: true })).toContain(MOCK_ORDER_CHECK_LEDGER)
    expect(orderReturnNoticeText({ ...mock, running: false })).toContain(
      MOCK_STOPPED_ORDER_CHECK_LEDGER,
    )
  })

  // ★모르면 지어내지 않는다(§178)★ 계좌가 아직 안 온 순간은 일반 문장 그대로다.
  it('계좌를 모르면 종전 일반 문장이다', () => {
    expect(orderReturnNoticeText(null)).toBe(ORDER_RETURN_NOTICE)
    expect(ORDER_RETURN_NOTICE).toContain(ORDER_CHECK_LEDGER)
  })

  it('칸에서 읽은 계좌가 문장까지 간다 — 파라미터 갈래도 같은 한 벌이다', () => {
    expect(orderReturnNotice({ [SESSION_EXPIRED_PARAM]: '1' }, live)).toBe(
      orderReturnNoticeText(live),
    )
    // 만료를 거쳐 온 회가 아니면 계좌를 넘겨도 아무 말도 안 한다.
    expect(orderReturnNotice({}, live)).toBeNull()
  })
})

/**
 * ★화면이 계좌를 실제로 넘기는가 — 소스로 못박는다★ 순수함수만 재면, 화면이 옛
 * 한-인자 호출로 남아 있어도 전부 통과한다(그게 이 조각이 고친 병이다).
 * `orderLedgerAccountSource.test.ts` 와 같은 모양이다.
 */
describe('주문 화면이 그 계좌를 안내에도 넘기는가 (소스 대조)', () => {
  const code = readFileSync(join(__dirname, '..', '..', 'app', 'order.tsx'), 'utf-8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

  it('`orderReturnNotice` 호출에 계좌가 실려 간다', () => {
    const at = code.indexOf('orderReturnNotice(')
    expect(at, '`orderReturnNotice` 를 부르는 자리').toBeGreaterThan(-1)
    const end = code.indexOf('});', at)
    expect(end, '그 호출이 닫히는 자리').toBeGreaterThan(at)
    const call = code.slice(at, end)
    expect(call, 'isMock').toContain('isMock:')
    expect(call, 'running').toContain('running:')
    expect(call, 'brokerType').toContain('brokerType:')
    expect(call, 'connectionType').toContain('connectionType:')
  })

  // ★한 번만 짓고 굳히면 계좌는 영영 안 온다★ 마운트 시점엔 `activeInstance` 가 없다.
  it('마운트 한 번만 짓는 `useState` 초기값으로 굳지 않는다', () => {
    // 옛 모양: `useState<string | null>(() => orderReturnNotice(...))`.
    const at = code.indexOf('orderReturnNotice(')
    expect(at, '`orderReturnNotice` 를 부르는 자리').toBeGreaterThan(-1)
    expect(code.slice(Math.max(0, at - 60), at)).not.toContain('useState<')
    // 닫혔는지만 상태로 든다.
    expect(code).toContain('setReturnNoteClosed(true)')
  })
})
