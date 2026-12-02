/**
 * 세션이 끝난 회에 «로그인 화면으로 보내는가» — 그리고 «보내면 안 되는 회에 안 보내는가».
 *
 * 고치기 전(2026-09-16): 보내는 곳이 0곳이라, refresh 까지 만료된 고객은 화면마다
 * 「인증이 만료되었습니다」를 보면서 그 자리에 서 있었다.
 */
import { describe, it, expect } from 'vitest'
import {
  SESSION_EXPIRED_NOTICE,
  normalizePath,
  sessionExpiredHref,
  sessionExpiredNotice,
  shouldLeaveForLogin,
} from './sessionExpiryRedirect'
import { LOGIN_RETURN_ROUTES } from './loginRedirect'

describe('normalizePath', () => {
  it('물음표 뒤와 끝 슬래시를 뗀다', () => {
    expect(normalizePath('/support?write=1')).toBe('/support')
    expect(normalizePath('/support/')).toBe('/support')
    expect(normalizePath('(tabs)')).toBe('/(tabs)')
    expect(normalizePath('/')).toBe('/')
  })

  it('경로가 아닌 값은 빈 문자열 — 지어내지 않는다', () => {
    expect(normalizePath(undefined)).toBe('')
    expect(normalizePath(null)).toBe('')
    expect(normalizePath(42)).toBe('')
  })
})

describe('보낼 회 / 안 보낼 회', () => {
  it('일반 화면에서는 로그인 화면으로 보낸다', () => {
    expect(shouldLeaveForLogin('/(tabs)')).toBe(true)
    expect(shouldLeaveForLogin('/order')).toBe(true)
    expect(shouldLeaveForLogin('/settings')).toBe(true)
  })

  it('★로그인·회원가입 화면은 또 밀지 않는다★', () => {
    expect(shouldLeaveForLogin('/login')).toBe(false)
    expect(shouldLeaveForLogin('/login?next=/support')).toBe(false)
    expect(shouldLeaveForLogin('/signup')).toBe(false)
    expect(sessionExpiredHref('/login')).toBeNull()
    expect(sessionExpiredHref('/signup')).toBeNull()
  })
})

describe('sessionExpiredHref — 어디로 보내는가', () => {
  it('로그인 화면으로 보내면서 «만료로 왔다»를 싣는다', () => {
    expect(sessionExpiredHref('/(tabs)')).toEqual({
      pathname: '/login',
      params: { expired: '1' },
    })
  })

  it('★미리 적어 둔 길에서 온 회만 돌아갈 곳을 싣는다★', () => {
    // 목록 안(`/support`) — 로그인을 마치면 그 자리로 돌아간다.
    expect(LOGIN_RETURN_ROUTES).toContain('/support')
    expect(sessionExpiredHref('/support?write=1')).toEqual({
      pathname: '/login',
      params: { expired: '1', next: '/support' },
    })
    // 목록 안(`/order`, 2026-09-16 BACKLOG ˢᵉ-a) — 주문 화면으로 돌아온다.
    expect(LOGIN_RETURN_ROUTES).toContain('/order')
    expect(sessionExpiredHref('/order')).toEqual({
      pathname: '/login',
      params: { expired: '1', next: '/order' },
    })
    // 목록 밖 — `next` 를 안 붙인다(로그인 뒤 종전대로 첫 화면).
    expect(sessionExpiredHref('/settings')).toEqual({
      pathname: '/login',
      params: { expired: '1' },
    })
  })

  it('경로를 모르는 회에도 로그인 화면까지는 보낸다 — 세워 두지 않는다', () => {
    expect(sessionExpiredHref(undefined)).toEqual({
      pathname: '/login',
      params: { expired: '1' },
    })
  })
})

describe('sessionExpiredNotice — 왜 여기로 왔는지 말해 준다', () => {
  it('만료로 온 회에만 사유가 있다', () => {
    expect(sessionExpiredNotice({ expired: '1' })).toBe(SESSION_EXPIRED_NOTICE)
    expect(sessionExpiredNotice({ expired: ['1'] })).toBe(SESSION_EXPIRED_NOTICE)
  })

  it('그 밖에는 아무 말도 안 한다(종전 화면 그대로)', () => {
    expect(sessionExpiredNotice({})).toBeNull()
    expect(sessionExpiredNotice({ expired: '0' })).toBeNull()
    expect(sessionExpiredNotice({ expired: 'yes' })).toBeNull()
    expect(sessionExpiredNotice(undefined)).toBeNull()
    expect(sessionExpiredNotice(null)).toBeNull()
  })

  it('사유는 «계정에 문제가 생겼다»로 읽히지 않는다(§178)', () => {
    expect(SESSION_EXPIRED_NOTICE).toContain('다시 로그인')
    expect(SESSION_EXPIRED_NOTICE).not.toContain('비밀번호가')
    expect(SESSION_EXPIRED_NOTICE).not.toContain('차단')
  })
})
