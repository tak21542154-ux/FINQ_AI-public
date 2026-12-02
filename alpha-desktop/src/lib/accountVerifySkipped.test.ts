import { describe, it, expect } from 'vitest'
import {
  accountVerifySkippedReason,
  accountVerifySkippedNote,
  ACCOUNT_VERIFY_SKIPPED_FALLBACK,
  ACCOUNT_VERIFY_BRIDGE_DOWN,
  ACCOUNT_VERIFY_SKIPPED_MEANING,
} from './accountVerifySkipped'
import { NETWORK_FAIL_TEXT } from './apiErrorText'

describe('accountVerifySkipped — 계좌 확인을 «못 한» 회에 할 말', () => {
  it('브리지 타임아웃: 내부 경로(/balance)를 걷어내고 사유만 싣는다', () => {
    const e = new Error('/balance → 브리지가 5초 안에 응답하지 않았습니다.')
    const r = accountVerifySkippedReason(e)
    expect(r).toBe('브리지가 5초 안에 응답하지 않았습니다.')
    expect(r).not.toContain('/balance')
  })

  it('상태코드만 온 회(/balance → 500)는 숫자를 지우지 않는다', () => {
    const r = accountVerifySkippedReason(new Error('/balance → 500'))
    expect(r).toBe(`${ACCOUNT_VERIFY_SKIPPED_FALLBACK} (500)`)
  })

  it('★브리지에 닿지도 못한 회는 «인터넷» 얘기를 하지 않는다★ — 브리지는 이 PC 안이다', () => {
    const r = accountVerifySkippedReason(new TypeError('Failed to fetch'))
    expect(r).toBe(ACCOUNT_VERIFY_BRIDGE_DOWN)
    expect(r).not.toBe(NETWORK_FAIL_TEXT)
    expect(r).not.toContain('인터넷')
  })

  it('서버가 준 사유가 있으면 그 문장을 그대로 싣는다', () => {
    const e = new Error('/balance → 500: {"detail":"키움 OCX 로그인이 끊겼습니다"}')
    expect(accountVerifySkippedReason(e)).toBe('키움 OCX 로그인이 끊겼습니다')
  })

  it('★사유를 한 글자도 못 건지면 지어내지 않는다(§178)★', () => {
    expect(accountVerifySkippedReason(null)).toBe(ACCOUNT_VERIFY_SKIPPED_FALLBACK)
    expect(accountVerifySkippedReason(new Error(''))).toBe(ACCOUNT_VERIFY_SKIPPED_FALLBACK)
    expect(accountVerifySkippedReason({})).toBe(ACCOUNT_VERIFY_SKIPPED_FALLBACK)
    expect(accountVerifySkippedReason(new Error('/balance → '))).toBe(ACCOUNT_VERIFY_SKIPPED_FALLBACK)
  })

  it('★「저장 완료」 라고 말하지 않는다 — 안 한 일을 한 척하지 않는다★', () => {
    const note = accountVerifySkippedNote(new Error('/balance → 500'))
    expect(note).toContain(ACCOUNT_VERIFY_SKIPPED_MEANING)
    expect(note).toContain('확인하지 못했습니다')
    expect(note).not.toContain('저장 완료')
    // ⑴ 갈래(`bal.ok === false`)의 말과 섞이지 않는다 — 그쪽은 「검증 실패」다.
    expect(note).not.toContain('계좌 검증 실패')
  })
})
