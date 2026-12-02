/**
 * PC 「무료체험 가입」 › ★휴대폰 인증번호 [재발송] 쿨다운★ — 순수 + 배선 + ★어긋남★ 시험
 * (2026-10-08 · 조각 ᵈʳᵛ-ˢᵘᵖʳˢⁿᵈᶜᵈ)
 *
 * ★배선도 같이 재는 까닭★ 순수 함수만 재면 화면이 ★그 함수를 안 부르기만 해도★ 전부
 * 초록인 채로 가입 창이 종전(쿨다운 0곳)으로 돌아간다. 그 돌아간 화면에서 문자가
 * 늦는 고객은 [재발송] 을 눌러 ⟪하루 다섯⟫ 을 태우고 「내일 다시 시도하세요」 를
 * 읽는다 — ★그날 가입을 못 한다★.
 *
 * ★어긋남을 재는 까닭★
 *   ⑴ 쿨다운의 ★근거가 서버★ 여야 한다 — 서버의 60초(`auth.py`)와 하루 5통 상한이
 *     사라지면 이 손잡이는 ⟪지어낸 한도⟫ 가 된다(§178).
 *   ⑵ 서버가 내려주는 `resend_after` 를 ★실제로 읽어야★ 한다 — 안 읽으면 이 조각이
 *     내세운 「지어내지 않는다」 가 거짓이 된다.
 *   ⑶ 괄호 토막은 형제 「비밀번호 재설정」 의 글자와 ★같아야★ 한다(새 어휘 0글자) —
 *     한 앱에서 같은 잠김을 두 가지로 설명하면 고객이 기기를 의심한다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  SIGNUP_RESEND_NOUN,
  signupResendCooldownSec,
  signupResendLabel,
  signupResendReady,
  siblingResendLabel,
} from './signupPhoneResend'
import { RESET_RESEND_COOLDOWN_SEC } from './passwordResetResend'

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf-8')
/** 주석을 뺀 본문 — 머리말이 근거로 종전 코드를 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/^\s*\/\/.*$/gm, '')

const MODAL = body(read('../components/login/TrialSignupModal.tsx'))
const AUTH_PY = read('../../../alpha-backend/app/api/routes/auth.py')

describe('signupResendCooldownSec — ★서버가 말해 준 초를 쓰고, 없으면 형제의 값★', () => {
  it('응답의 `resend_after` 를 그대로 쓴다', () => {
    expect(signupResendCooldownSec({ ok: true, resend_after: 60 })).toBe(60)
    expect(signupResendCooldownSec({ ok: true, resend_after: 90 })).toBe(90)
  })

  it('문자로 온 회도 수로 읽는다(프록시가 꼴을 바꿔 보내는 배포가 있다)', () => {
    expect(signupResendCooldownSec({ resend_after: '45' })).toBe(45)
  })

  it('소수는 ★올림★ 이다 — 잠긴 채 「0초 후 가능」 이라 적는 것이 거짓이다', () => {
    expect(signupResendCooldownSec({ resend_after: 59.2 })).toBe(60)
  })

  it('칸이 없거나·0·음수·쓰레기면 ★0 으로 떨어지지 않고★ 형제의 값을 쓴다', () => {
    for (const res of [{ ok: true }, {}, null, undefined, { resend_after: 0 }, { resend_after: -5 }, { resend_after: 'soon' }, { resend_after: null }]) {
      expect(signupResendCooldownSec(res)).toBe(RESET_RESEND_COOLDOWN_SEC)
    }
  })
})

describe('signupResendLabel — ★단추가 제 글자로 잠긴 까닭을 말한다★', () => {
  it('남은 시간이 없으면 종전 그 낱말 한 마디다(새 어휘 0글자)', () => {
    expect(signupResendLabel(0)).toBe('재발송')
    expect(signupResendLabel(-1)).toBe('재발송')
    expect(signupResendLabel(Number.NaN)).toBe('재발송')
  })

  it('남은 시간이 있으면 ★올림한 초★ 를 적는다', () => {
    expect(signupResendLabel(60)).toBe('재발송 (60초 후 가능)')
    expect(signupResendLabel(0.2)).toBe('재발송 (1초 후 가능)')
  })

  it('★괄호 토막이 형제 「비밀번호 재설정」 의 글자와 한 글자도 다르지 않다★', () => {
    for (const sec of [1, 7, 60]) {
      const sibling = siblingResendLabel('인증번호', sec) // 「인증번호 재전송 (N초 후 가능)」
      const suffix = sibling.slice(sibling.indexOf('('))
      expect(signupResendLabel(sec).endsWith(suffix)).toBe(true)
    }
  })

  it('낱말은 ★이 단추에 이미 적혀 있던 그것★ 이다 — 새 어휘 0글자', () => {
    expect(SIGNUP_RESEND_NOUN).toBe('재발송')
    // 그 낱말은 이제 이 한 벌이 쥔다 — 창의 JSX 에는 사본이 ★0개★ 여야 한다.
    expect(MODAL).not.toContain("'재발송'")
  })
})

describe('signupResendReady — ★손잡이와 `disabled` 가 같은 답을 본다★', () => {
  it('남은 시간이 있으면 못 누른다', () => {
    expect(signupResendReady(1, false)).toBe(false)
    expect(signupResendReady(60, false)).toBe(false)
  })

  it('요청이 날아가 있는 동안에도 못 누른다', () => {
    expect(signupResendReady(0, true)).toBe(false)
  })

  it('둘 다 아니면 누를 수 있다', () => {
    expect(signupResendReady(0, false)).toBe(true)
    expect(signupResendReady(Number.NaN, false)).toBe(true)
  })
})

describe('배선 — 가입 창이 ★실제로 이 한 벌을 쓴다★', () => {
  it('세 함수를 다 부른다', () => {
    expect(MODAL).toContain('signupResendCooldownSec')
    expect(MODAL).toContain('signupResendLabel')
    expect(MODAL).toContain('signupResendReady')
  })

  it('발송 성공한 회에 ★서버의 값으로★ 쿨다운을 건다', () => {
    expect(MODAL).toMatch(/setResendLeft\(signupResendCooldownSec\(res\)\)/)
  })

  it('[재발송] 단추가 ★그 판정으로 잠기고★ ★그 글자를 적는다★', () => {
    expect(MODAL).toMatch(/disabled=\{[^}]*!signupResendReady\(resendLeft, otpBusy\)/)
    expect(MODAL).toContain('signupResendLabel(resendLeft)')
  })

  it('손잡이도 같은 문을 지난다 — 잠긴 단추를 엔터로 눌러도 한 통도 안 나간다', () => {
    expect(MODAL).toMatch(/if \(!signupResendReady\(resendLeft, otpBusy\)\) return/)
  })

  it('★번호를 고치면 쿨다운을 걷는다★ — 서버의 60초는 ⟪그 번호⟫ 에 걸린 것이다', () => {
    expect(MODAL).toMatch(/setCodeSent\(false\); setResendLeft\(0\)/)
  })

  it('★더 막지 않는다★ — 이 판정을 보는 `disabled` 는 [재발송] ⟪하나뿐⟫ 이다', () => {
    // 창의 모든 `disabled=` 자리를 셌다 — 그중 이 판정을 보는 것은 하나여야 한다.
    const gates = MODAL.split('disabled=').slice(1)
    expect(gates.length).toBeGreaterThanOrEqual(4) // 번호칸·[인증번호 받기]·[확인]·제제
    // 각 `disabled=` 다음 `className` 전까지가 그 한 자리의 판정문이다.
    const exprs = gates.map((g) => g.slice(0, g.indexOf('className') >= 0 ? g.indexOf('className') : g.length))
    expect(exprs.filter((e) => e.includes('signupResendReady'))).toHaveLength(1)
    // [확인]·[가입하기] 는 종전 판정 그대로다(한 줄도 안 바뀜).
    expect(MODAL).toContain('disabled={!signupVerifyConfirmEnabled(otpCode, otpBusy)}')
    expect(MODAL).toContain('disabled={loading}')
  })
})

describe('어긋남 — ★이 조각의 전제가 서버에 실제로 있다★(§178)', () => {
  it('서버에 60초 쿨다운이 있다', () => {
    expect(AUTH_PY).toContain('잠시 후 다시 시도하세요 (1분 간격).')
    expect(AUTH_PY).toMatch(/total_seconds\(\) < 60/)
  })

  it('★하루 5통 상한이 있다 — 이 조각이 지키려는 것이 그것이다★', () => {
    expect(AUTH_PY).toMatch(/day_count >= 5/)
    expect(AUTH_PY).toContain('오늘 인증 요청 한도를 초과했습니다.')
  })

  it('서버가 성공한 회에 `resend_after` 를 내려준다 — 우리가 읽는 그 칸이다', () => {
    expect(AUTH_PY).toMatch(/"resend_after":\s*60/)
  })

  it('쿨다운 기본값이 형제와 같은 수다 — 한 창에서 두 속도로 풀리지 않는다', () => {
    expect(RESET_RESEND_COOLDOWN_SEC).toBe(60)
  })
})
