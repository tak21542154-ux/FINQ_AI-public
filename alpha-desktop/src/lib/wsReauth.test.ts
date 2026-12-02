/**
 * `shouldReauthWs` — 실시간 연결이 «토큰을 못 썼다» 고 말한 회의 판정.
 *
 * ★고객이 겪던 것★ 앱을 한 시간 넘게 켜 둔 뒤 재연결이 한 번 일어나면(졸았다 깬 PC ·
 * 네트워크 끊김 · 서버 재시작) 만료된 토큰이 실려 나가고, 백엔드는 그 연결을 조용히
 * 익명으로 떨어뜨렸다. 익명 연결에는 **체결 알림(`execution`)과 내 글 댓글 알림
 * (`community_notify`)이 한 건도 안 간다** — 주문을 내고 체결 토스트를 기다려도 안 왔다.
 *
 * 여기서 못 박는 것 — ⑴ 그 회에만 재발급한다 ⑵ 한 번만 한다 ⑶ «모르는 회»(칸이 없는
 * 구 백엔드)·비로그인은 건드리지 않는다.
 */
import { describe, it, expect } from 'vitest'
import { shouldReauthWs } from './wsReauth'

describe('shouldReauthWs', () => {
  it('token_rejected 면 재발급한다 — 이것이 고객이 겪던 그 회다', () => {
    expect(shouldReauthWs({ type: 'connected', auth: 'token_rejected' }, false)).toBe(true)
  })

  it('★한 번만 한다★ 이미 해 봤으면 안 한다 — 재연결 폭풍 금지', () => {
    expect(shouldReauthWs({ type: 'connected', auth: 'token_rejected' }, true)).toBe(false)
  })

  it('정상 인증 연결(user)은 건드리지 않는다', () => {
    expect(shouldReauthWs({ type: 'connected', auth: 'user' }, false)).toBe(false)
  })

  it('비로그인(anonymous)은 건드리지 않는다 — 재발급하면 로그아웃을 흔든다', () => {
    expect(shouldReauthWs({ type: 'connected', auth: 'anonymous' }, false)).toBe(false)
  })

  it('★«모르는 회»★ auth 칸이 없는 응답(구 백엔드)은 거절로 읽지 않는다', () => {
    expect(shouldReauthWs({ type: 'connected' }, false)).toBe(false)
  })

  it('auth 가 낯선 값이어도 거절로 읽지 않는다', () => {
    expect(shouldReauthWs({ type: 'connected', auth: 'whatever' }, false)).toBe(false)
    expect(shouldReauthWs({ type: 'connected', auth: null }, false)).toBe(false)
    expect(shouldReauthWs({ type: 'connected', auth: 1 }, false)).toBe(false)
  })

  it('connected 가 아닌 메시지는 안 본다 — quote 에 auth 가 섞여 와도 무시', () => {
    expect(shouldReauthWs({ type: 'quote', auth: 'token_rejected' }, false)).toBe(false)
  })

  it('메시지가 없거나 비어도 터지지 않는다', () => {
    expect(shouldReauthWs(null, false)).toBe(false)
    expect(shouldReauthWs(undefined, false)).toBe(false)
    expect(shouldReauthWs({}, false)).toBe(false)
  })
})
