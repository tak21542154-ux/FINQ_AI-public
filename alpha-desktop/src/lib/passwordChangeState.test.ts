import { describe, it, expect } from 'vitest'
import {
  passwordChangeOutcome,
  passwordChangeNote,
  PASSWORD_UNCONFIRMED_NOTE,
  PASSWORD_REJECTED_NOTE,
} from './passwordChangeState'

describe('passwordChangeOutcome', () => {
  it('서버가 바꿨다고 말하면 changed', () => {
    expect(passwordChangeOutcome({ ok: true, message: '비밀번호가 변경되었습니다.' })).toBe('changed')
  })

  it('본문을 못 읽으면 unconfirmed — 성공으로 지어내지 않는다(§178)', () => {
    expect(passwordChangeOutcome({ ok: false, unconfirmed: true })).toBe('unconfirmed')
  })

  it('★모름이 성공보다 먼저다★ ok 가 붙어 와도 unconfirmed 면 모른다', () => {
    expect(passwordChangeOutcome({ ok: true, unconfirmed: true })).toBe('unconfirmed')
  })

  it('아무것도 못 받았으면 모른다 — 실패라고도 단정하지 않는다', () => {
    expect(passwordChangeOutcome(null)).toBe('unconfirmed')
    expect(passwordChangeOutcome(undefined)).toBe('unconfirmed')
  })

  it('서버가 명시적으로 거절하면 rejected', () => {
    expect(passwordChangeOutcome({ ok: false })).toBe('rejected')
    expect(passwordChangeOutcome({ ok: false, message: '현재 비밀번호가 일치하지 않습니다.' })).toBe('rejected')
  })
})

describe('passwordChangeNote', () => {
  it('모를 때는 다시 시도가 아니라 로그인으로 확인하라고 말한다', () => {
    expect(passwordChangeNote({ ok: false, unconfirmed: true })).toBe(PASSWORD_UNCONFIRMED_NOTE)
    expect(PASSWORD_UNCONFIRMED_NOTE).not.toContain('다시 시도')
  })

  it('거절 사유는 서버가 준 말 그대로 전한다 — 눌러 뭉개지 않는다', () => {
    expect(passwordChangeNote({ ok: false, message: '새 비밀번호가 현재 비밀번호와 같습니다.' })).toBe(
      '새 비밀번호가 현재 비밀번호와 같습니다.',
    )
  })

  it('사유가 없거나 공백뿐이면 기본 문구 — 사유를 지어내지 않는다', () => {
    expect(passwordChangeNote({ ok: false })).toBe(PASSWORD_REJECTED_NOTE)
    expect(passwordChangeNote({ ok: false, message: '   ' })).toBe(PASSWORD_REJECTED_NOTE)
  })
})
