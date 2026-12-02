import { describe, it, expect } from 'vitest'
import {
  loginReturnTarget,
  hasLoginReturnTarget,
  loginReturnParams,
  loginReturnHref,
  authFlowParams,
  authFlowHref,
  LOGIN_DEFAULT_ROUTE,
  LOGIN_RETURN_ROUTES,
  LOGIN_RETURN_PARAM_KEYS,
} from './loginRedirect'
import { supportOpensWrite, SUPPORT_POST_PARAM } from './supportOpenRequest'

describe('loginReturnTarget', () => {
  it('목록에 있는 길은 그리로 돌려보낸다', () => {
    expect(loginReturnTarget('/support')).toBe('/support')
  })

  it('아무것도 안 실려 오면 첫 화면이다(종전 동작)', () => {
    expect(loginReturnTarget(undefined)).toBe(LOGIN_DEFAULT_ROUTE)
    expect(loginReturnTarget(null)).toBe(LOGIN_DEFAULT_ROUTE)
    expect(loginReturnTarget('')).toBe(LOGIN_DEFAULT_ROUTE)
  })

  // ★§178 — 실려 온 글자를 그대로 믿지 않는다★ 목록 밖은 전부 첫 화면이다.
  it('목록에 없는 길은 전부 첫 화면으로 돌린다', () => {
    for (const bad of [
      '/settings',
      '/(tabs)/portfolio',
      'https://example.com',
      '//example.com',
      '/support/../settings',
      '/SUPPORT',
      'support',
      123,
      {},
      ['/settings'],
    ]) {
      expect(loginReturnTarget(bad)).toBe(LOGIN_DEFAULT_ROUTE)
    }
  })

  it('배열로 오면 첫 값만 본다', () => {
    expect(loginReturnTarget(['/support'])).toBe('/support')
    expect(loginReturnTarget(['/support', '/settings'])).toBe('/support')
  })

  it('앞뒤 공백은 봐 준다', () => {
    expect(loginReturnTarget(' /support ')).toBe('/support')
  })

  it('hasLoginReturnTarget 은 돌아갈 곳이 있을 때만 참이다', () => {
    expect(hasLoginReturnTarget('/support')).toBe(true)
    expect(hasLoginReturnTarget(undefined)).toBe(false)
    expect(hasLoginReturnTarget('/settings')).toBe(false)
  })

  // 목록이 조용히 불어나지 않게 못박는다 — 늘릴 때는 이 줄을 같이 고치게 한다.
  // 2026-09-16(BACKLOG ˢᵉ-a): 주문 화면이 둘째로 들어왔다. 근거는
  // `lib/orderReturnAfterLogin` 머리말 — 이 화면은 경로 칸으로 주문을 만들지 않는다.
  it('돌아갈 수 있는 길은 지금 «게시판·주문 화면» 둘뿐이다', () => {
    expect([...LOGIN_RETURN_ROUTES]).toEqual(['/support', '/order'])
  })

  it('주문 화면도 그리로 돌려보낸다', () => {
    expect(loginReturnTarget('/order')).toBe('/order')
  })
})

// ── 돌아갈 곳 «옆에 실린 칸» (2026-09-12, 조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ) ─────────────────────
describe('loginReturnParams', () => {
  it('돌아갈 곳이 목록 안이면 적어 둔 칸을 넘겨준다', () => {
    expect(loginReturnParams('/support', { next: '/support', write: '1' })).toEqual({ write: '1' })
  })

  // ★§178 — 첫 화면으로 돌리는 회에는 아무 칸도 안 붙인다★ 못 알아보는 `next` 에
  //   칸만 실어 보내면, 링크 한 줄로 첫 화면에 엉뚱한 칸을 밀어 넣을 길이 생긴다.
  it('목록 밖으로 돌리는 회에는 아무 칸도 안 붙는다', () => {
    expect(loginReturnParams('/settings', { next: '/settings', write: '1' })).toBeNull()
    expect(loginReturnParams(undefined, { write: '1' })).toBeNull()
  })

  // ★적어 둔 이름만★ 로그인 화면이 받은 칸을 다음 화면에 전부 쏟아 붓지 않는다.
  // (2026-09-24 · 예로 쓰던 `postId` 가 목록에 들어와 `userId` 로 바꿨다 — 조각 ⓐ-3⁴ᵇ.
  //  「목록 밖은 버린다」를 재는 시험이라 목록 «안» 이름을 예로 쓰면 못 재게 된다.)
  it('목록에 없는 이름은 전부 버린다', () => {
    expect(
      loginReturnParams('/support', { next: '/support', id: 'hong', userId: '7', token: 'x' }),
    ).toBeNull()
    expect(
      loginReturnParams('/support', { next: '/support', write: '1', token: 'x' }),
    ).toEqual({ write: '1' })
  })

  it('문자열이 아니거나 빈 값이면 안 넘긴다', () => {
    for (const bad of [1, {}, [], null, undefined, '', '   ']) {
      expect(loginReturnParams('/support', { next: '/support', write: bad })).toBeNull()
    }
  })

  // 받는 화면(`supportOpensWrite`)이 «마지막 것»을 보므로, 거쳐 가도 같은 값이어야 한다.
  it('같은 이름이 여러 번이면 마지막 것을 넘긴다', () => {
    expect(loginReturnParams('/support', { next: '/support', write: ['0', '1'] })).toEqual({
      write: '1',
    })
  })

  it('칸을 아예 안 받았으면 null 이다(종전 동작)', () => {
    expect(loginReturnParams('/support', { next: '/support' })).toBeNull()
    expect(loginReturnParams('/support', null)).toBeNull()
  })

  // 목록이 조용히 불어나지 않게 못박는다 — 늘릴 때는 이 줄을 같이 고치게 한다.
  // 2026-09-16(BACKLOG ˢᵉ-a): `expired` 가 둘째로 들어왔다 — 돌아온 화면이 「왜 새로
  // 열렸는지」를 말하려면 이 칸이 로그인 화면을 넘어가야 한다.
  it('넘겨주는 칸은 지금 «write·expired·postId» 셋뿐이다', () => {
    expect([...LOGIN_RETURN_PARAM_KEYS]).toEqual(['write', 'expired', 'postId'])
  })

  // 이름이 두 벌이 되면 조용히 어긋난다 — 보내는 쪽이 주인이다.
  it('글 번호 칸 이름은 보내는 쪽(`SUPPORT_POST_PARAM`)과 같다', () => {
    expect(LOGIN_RETURN_PARAM_KEYS).toContain(SUPPORT_POST_PARAM)
  })

  // ★답변 알림에서 온 길은 로그인 여부로 갈리지 않는다★ (2026-09-24, 조각 ⓐ-3⁴ᵇ)
  it('글 번호도 돌아갈 곳에 함께 실어 보낸다', () => {
    expect(loginReturnParams('/support', { next: '/support', postId: '12' })).toEqual({
      postId: '12',
    })
    expect(loginReturnHref({ next: '/support', postId: '12' })).toEqual({
      pathname: '/support',
      params: { postId: '12' },
    })
  })

  // 첫 화면으로 돌리는 회에는 여태 그대로 아무 칸도 안 붙는다.
  it('목록 밖에서 온 글 번호는 첫 화면까지 따라가지 않는다', () => {
    expect(loginReturnParams('/settings', { next: '/settings', postId: '12' })).toBeNull()
  })

  it('만료 칸도 돌아갈 곳에 함께 실어 보낸다', () => {
    expect(loginReturnParams('/order', { next: '/order', expired: '1' })).toEqual({
      expired: '1',
    })
  })

  // 첫 화면으로 돌리는 회에는 여태 그대로 아무 칸도 안 붙는다.
  it('목록 밖에서 온 만료 칸은 첫 화면까지 따라가지 않는다', () => {
    expect(loginReturnParams('/settings', { next: '/settings', expired: '1' })).toBeNull()
  })
})

describe('loginReturnHref', () => {
  it('넘겨줄 칸이 없으면 종전 그대로 «경로 하나»다', () => {
    expect(loginReturnHref({ next: '/support' })).toBe('/support')
    expect(loginReturnHref({})).toBe(LOGIN_DEFAULT_ROUTE)
    expect(loginReturnHref(undefined)).toBe(LOGIN_DEFAULT_ROUTE)
  })

  it('넘겨줄 칸이 있으면 경로와 함께 싣는다', () => {
    expect(loginReturnHref({ next: '/support', write: '1' })).toEqual({
      pathname: '/support',
      params: { write: '1' },
    })
  })

  // ★한 줄로 이은 것을 한 줄로 못박는다★ 게시판이 내민 손잡이 → 로그인 → 돌아온 자리.
  //   가운데 한 자리라도 칸을 떨어뜨리면 고객은 다시 «목록»에 떨어진다.
  it('★로그인을 거쳐도 게시판은 «글쓰기를 열어 달라»를 그대로 받는다★', () => {
    const href = loginReturnHref({ next: '/support', write: '1' })
    expect(typeof href).not.toBe('string')
    const params = (href as { params: Record<string, string> }).params
    expect(supportOpensWrite(params.write)).toBe(true)
  })

  it('목록 밖으로 돌리는 회에는 칸이 따라가지 않는다', () => {
    expect(loginReturnHref({ next: '/settings', write: '1' })).toBe(LOGIN_DEFAULT_ROUTE)
  })
})

/* 조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹ — 로그인 ↔ 회원가입을 건너가도 «돌아갈 곳»을 떨어뜨리지 않는다. */

describe('authFlowParams', () => {
  it('돌아갈 곳과 그 옆 칸을 한 벌로 들고 간다', () => {
    expect(authFlowParams({ next: '/support', write: '1' })).toEqual({
      next: '/support',
      write: '1',
    })
  })

  it('칸 없이 돌아갈 곳만 와도 그것은 들고 간다', () => {
    expect(authFlowParams({ next: '/support' })).toEqual({ next: '/support' })
  })

  // 첫 화면으로 가는 회에 엉뚱한 칸을 실어 보낼 길을 만들지 않는다.
  it('목록 밖·빈 값이면 아무것도 안 들고 간다', () => {
    expect(authFlowParams({ next: '/settings', write: '1' })).toBeNull()
    expect(authFlowParams({ write: '1' })).toBeNull()
    expect(authFlowParams({})).toBeNull()
    expect(authFlowParams(null)).toBeNull()
    expect(authFlowParams(undefined)).toBeNull()
  })

  // 실려 온 원문이 아니라 목록과 대조해 정규화한 값을 넘긴다.
  it('넘기는 next 는 정규화된 값이다', () => {
    expect(authFlowParams({ next: '  /support  ', write: '1' })).toEqual({
      next: '/support',
      write: '1',
    })
    expect(authFlowParams({ next: ['/support'], write: '1' })).toEqual({
      next: '/support',
      write: '1',
    })
  })

  it('목록에 없는 이름은 건너갈 때도 버린다', () => {
    expect(authFlowParams({ next: '/support', write: '1', token: 'x', id: 'hong' })).toEqual({
      next: '/support',
      write: '1',
    })
  })
})

describe('authFlowHref', () => {
  it('들고 갈 것이 없으면 종전 그대로 «경로 하나»다', () => {
    expect(authFlowHref('/signup', {})).toBe('/signup')
    expect(authFlowHref('/login', undefined)).toBe('/login')
  })

  it('들고 갈 것이 있으면 경로와 함께 싣는다', () => {
    expect(authFlowHref('/signup', { next: '/support', write: '1' })).toEqual({
      pathname: '/signup',
      params: { next: '/support', write: '1' },
    })
  })

  // 가입 실패 뒤 로그인으로 되돌릴 때의 `id` — 들고 온 칸과 나란히 간다.
  it('화면이 제 사정으로 덧붙이는 칸과 나란히 싣는다', () => {
    expect(authFlowHref('/login', { next: '/support', write: '1' }, { id: 'hong' })).toEqual({
      pathname: '/login',
      params: { id: 'hong', next: '/support', write: '1' },
    })
    expect(authFlowHref('/login', {}, { id: 'hong' })).toEqual({
      pathname: '/login',
      params: { id: 'hong' },
    })
  })

  // 덧붙이는 칸이 들고 온 칸을 덮어쓰지 못한다.
  it('extra 가 들고 온 칸을 덮어쓰지 못한다', () => {
    expect(
      authFlowHref('/login', { next: '/support', write: '1' }, { next: '/settings', write: '0' }),
    ).toEqual({ pathname: '/login', params: { next: '/support', write: '1' } })
  })
})

/* ★한 줄로 이은 것을 한 줄로 못박는다★
   크래시 → 게시판 → [로그인하고 돌아오기] → 「계정이 없네」 → [회원가입] →
   가입 완료 → **글쓰기가 열린 게시판**. 가운데 한 자리라도 칸을 떨어뜨리면
   고객은 첫 화면에 떨어져 설정 › 고객 지원 을 손으로 다시 찾아야 한다. */
describe('★가입을 거쳐 와도 게시판은 «글쓰기를 열어 달라»를 그대로 받는다★', () => {
  it('로그인 → 회원가입 → 가입 완료 까지 칸이 살아 남는다', () => {
    // ① 게시판이 내민 손잡이가 로그인 화면에 싣는 것
    const atLogin = { next: '/support', write: '1' }
    // ② 로그인 화면의 [회원가입] 이 가입 화면에 싣는 것
    const toSignup = authFlowHref('/signup', atLogin)
    expect(typeof toSignup).not.toBe('string')
    const atSignup = (toSignup as { params: Record<string, string> }).params
    // ③ 가입에 성공하면 그 자리에서 로그인 상태다 — 들고 온 곳으로 그대로 간다
    const afterSignup = loginReturnHref(atSignup)
    expect(typeof afterSignup).not.toBe('string')
    const arrived = afterSignup as { pathname: string; params: Record<string, string> }
    expect(arrived.pathname).toBe('/support')
    expect(supportOpensWrite(arrived.params.write)).toBe(true)
  })

  it('가입 화면에서 로그인으로 되돌아가도 칸이 살아 남는다', () => {
    const atSignup = (authFlowHref('/signup', { next: '/support', write: '1' }) as {
      params: Record<string, string>
    }).params
    const backToLogin = authFlowHref('/login', atSignup, { id: 'hong' })
    const atLogin = (backToLogin as { params: Record<string, string> }).params
    const afterLogin = loginReturnHref(atLogin) as {
      pathname: string
      params: Record<string, string>
    }
    expect(afterLogin.pathname).toBe('/support')
    expect(supportOpensWrite(afterLogin.params.write)).toBe(true)
  })

  it('돌아갈 곳 없이 가입한 고객은 종전 그대로 첫 화면이다', () => {
    expect(authFlowHref('/signup', {})).toBe('/signup')
    expect(loginReturnHref({})).toBe(LOGIN_DEFAULT_ROUTE)
  })
})
