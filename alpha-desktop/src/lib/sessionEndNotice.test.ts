import { describe, it, expect, beforeEach } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import {
  markSessionEnd,
  peekSessionEndReason,
  sessionEndNoticeFor,
  takeSessionEndNotice,
  SESSION_EXPIRED_HEAD,
  SESSION_EXPIRED_DETAIL,
} from './sessionEndNotice'

describe('sessionEndNoticeFor — 아는 회에만 말한다', () => {
  it('refresh 거절(만료)은 «왜 여기 있는지» 와 «앱 오류가 아니라는 것» 을 함께 말한다', () => {
    const n = sessionEndNoticeFor('expired')
    expect(n).not.toBeNull()
    expect(n!.head).toBe(SESSION_EXPIRED_HEAD)
    expect(n!.detail).toBe(SESSION_EXPIRED_DETAIL)
  })

  it('고객이 스스로 로그아웃·탈퇴한 회에는 한 글자도 안 적는다', () => {
    expect(sessionEndNoticeFor('logout')).toBeNull()
    expect(sessionEndNoticeFor('account_deleted')).toBeNull()
  })

  it('사유를 모르는 회(앱을 그냥 켠 회)에도 한 글자도 안 적는다', () => {
    expect(sessionEndNoticeFor(null)).toBeNull()
    expect(sessionEndNoticeFor(undefined)).toBeNull()
  })

  it('네트워크를 의심하게 만들지 않는다 — refresh 를 거절당한 것이지 못 닿은 것이 아니다', () => {
    const n = sessionEndNoticeFor('expired')!
    const all = `${n.head} ${n.detail}`
    expect(all).not.toMatch(/인터넷|연결을 확인|네트워크/)
  })

  it('계좌·전략이 어떻게 됐는지는 알 수 없으므로 넓혀 말하지 않는다', () => {
    const n = sessionEndNoticeFor('expired')!
    const all = `${n.head} ${n.detail}`
    expect(all).not.toMatch(/전략|주문|계좌|매매가 중지|그대로 가동/)
  })
})

describe('쪽지는 한 번만 쓴다', () => {
  beforeEach(() => {
    takeSessionEndNotice()
  })

  it('담기지 않은 회에는 null 이다', () => {
    expect(takeSessionEndNotice()).toBeNull()
  })

  it('담은 뒤 처음 읽을 때만 나오고 그 뒤로는 사라진다', () => {
    markSessionEnd('expired')
    expect(peekSessionEndReason()).toBe('expired')
    expect(takeSessionEndNotice()?.head).toBe(SESSION_EXPIRED_HEAD)
    expect(peekSessionEndReason()).toBeNull()
    expect(takeSessionEndNotice()).toBeNull()
  })

  it('로그아웃·탈퇴를 담아도 말은 안 나오고, 쪽지는 그대로 비워진다', () => {
    markSessionEnd('logout')
    expect(takeSessionEndNotice()).toBeNull()
    expect(peekSessionEndReason()).toBeNull()
  })

  it('저장소를 쓰지 않는다 — 앱을 껐다 켠 회는 «튕겨 나온 회» 가 아니다', () => {
    const src = readFileSync(join(__dirname, 'sessionEndNotice.ts'), 'utf-8')
    const code = src.replace(/\/\/.*/g, '').replace(/\/\*[\s\S]*?\*\//g, '')
    expect(code).not.toMatch(/localStorage|sessionStorage|AsyncStorage/)
  })
})

describe('부르는 자리가 사유를 실제로 넘긴다(소스로 잰다)', () => {
  const read = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf-8')

  it('clearAuth() 가 사유를 받아 쪽지를 담는다', () => {
    const src = read('api/backend.ts')
    expect(src).toMatch(/export function clearAuth\(reason: SessionEndReason = 'expired'\)/)
    expect(src).toMatch(/markSessionEnd\(reason\)/)
  })

  it('[로그아웃] 은 «만료» 로 새지 않는다', () => {
    expect(read('components/TitleBar.tsx')).toMatch(/clearAuth\('logout'\)/)
  })

  it('회원 탈퇴 두 자리도 «만료» 로 새지 않는다', () => {
    const src = read('components/modals/DeleteAccountModal.tsx')
    expect(src.match(/clearAuth\('account_deleted'\)/g)?.length).toBe(2)
    // 주석의 설명 문구(`clearAuth() → …`)는 호출이 아니다 — 빼고 센다.
    const code = src.replace(/\/\/.*/g, '').replace(/\/\*[\s\S]*?\*\//g, '')
    expect(code).not.toMatch(/clearAuth\(\)/)
  })

  it('로그인 화면이 마운트와 이벤트 두 자리에서 쪽지를 집는다', () => {
    const src = read('screens/LoginScreen.tsx')
    expect(src).toMatch(/useState<SessionEndNotice \| null>\(\(\) => takeSessionEndNotice\(\)\)/)
    expect(src).toMatch(/addEventListener\('alpha:auth-expired', onEnded\)/)
    expect(src).toMatch(/\{sessionEnd && loginStep === 1 && \(/)
  })
})
