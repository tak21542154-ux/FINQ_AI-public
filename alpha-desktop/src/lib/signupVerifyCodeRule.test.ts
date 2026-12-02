/**
 * signupVerifyCodeRule.test.ts — 조각 ᵈʳᵛ-ˢᵘᵖᵛᶜᵈ ㊁ (PC 가입 창 인증번호 칸)
 *
 * ★시험이 지키는 것 셋★
 *   ⑴ 칸 아래 줄이 서는 구간 = [확인] 이 잠기는 구간 ★정확히 하나★
 *   ⑵ ★종전 잠금과 모든 값에서 같은 답★ — 새로 막히는 가입 0건
 *   ⑶ 자릿수·문장이 ★형제 한 벌에서 왔다★ (새 숫자 0개 · 새 어휘 0단어) —
 *      원문 파일을 열어 글자로 견준다
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  SIGNUP_VERIFY_CODE_FAULT,
  SIGNUP_VERIFY_CODE_LEN,
  signupVerifyCodeDigits,
  signupVerifyCodeFault,
  signupVerifyCodeFieldNotice,
  signupVerifyCodeLooksIssued,
  signupVerifyConfirmEnabled,
} from './signupVerifyCodeRule'
import { RESET_CODE_LEN, SMS_CODE_FAULT } from './passwordResetCodeRule'

describe('자릿수·문장은 형제 한 벌 그대로다 (새 숫자 0개 · 새 어휘 0단어)', () => {
  it('자릿수가 `RESET_CODE_LEN` 과 같은 하나다', () => {
    expect(SIGNUP_VERIFY_CODE_LEN).toBe(RESET_CODE_LEN)
    expect(SIGNUP_VERIFY_CODE_LEN).toBe(6)
  })
  it('문장이 「비밀번호 재설정」 휴대폰② 가 쓰는 글자와 한 글자도 같다', () => {
    expect(SIGNUP_VERIFY_CODE_FAULT).toBe(SMS_CODE_FAULT)
    expect(SIGNUP_VERIFY_CODE_FAULT).toBe('SMS로 받은 인증번호 6자리를 입력해주세요.')
  })
  it('폰 앱 가입 화면이 세우는 줄과도 같은 글자다', () => {
    const phone = readFileSync(
      join(__dirname, '../../../alpha-mobile/src/lib/passwordResetForm.ts'),
      'utf8',
    )
    // 폰의 `RESET_SMS_CODE_FAULT` 선언문에 이 글자가 그대로 있다.
    expect(phone).toContain('SMS로 받은 인증번호')
    expect(phone).toContain('자리를 입력해주세요.')
  })
})

describe('칸에 담기는 값 — 숫자만 여섯 자까지 (종전 JSX 두 토막 그대로)', () => {
  const asIs = (raw: string) => raw.replace(/[^0-9]/g, '').slice(0, 6)
  const RAWS = [
    '', '1', '12345', '123456', '1234567', '123-456', '  123456  ',
    '１２３４５６', '인증 123456', 'abc', '0'.repeat(20), '12 34 56',
  ]
  it.each(RAWS)('종전 손질과 같은 값을 담는다: %j', (raw) => {
    expect(signupVerifyCodeDigits(raw)).toBe(asIs(raw))
  })
  it('여섯 자를 넘기면 앞 여섯 자만 남는다', () => {
    expect(signupVerifyCodeDigits('1234567890')).toBe('123456')
  })
  it('숫자가 하나도 없으면 빈 값이다', () => {
    expect(signupVerifyCodeDigits('----')).toBe('')
  })
})

describe('꼴 판정 — 서버가 맞다고 할 수 있는 값인가', () => {
  it.each(['123456', '000000', '999999'])('숫자 여섯 자는 참: %s', (v) => {
    expect(signupVerifyCodeLooksIssued(v)).toBe(true)
  })
  it.each(['', '1', '12345', '1234567', '１２３４５６', '12345a', '12 456'])(
    '그 밖은 거짓: %j', (v) => { expect(signupVerifyCodeLooksIssued(v)).toBe(false) },
  )
  it('앞뒤 공백은 털어 내고 센다', () => {
    expect(signupVerifyCodeLooksIssued(' 123456 ')).toBe(true)
  })
})

describe('칸 아래 줄 — 비워 둔 회는 0픽셀이다', () => {
  it('칸이 막 열린 순간(빈 값)엔 아무 말도 하지 않는다', () => {
    expect(signupVerifyCodeFieldNotice('')).toBeNull()
    expect(signupVerifyCodeFieldNotice('   ')).toBeNull()
  })
  it.each(['1', '12', '12345'])('덜 적은 회엔 줄이 선다: %s', (v) => {
    expect(signupVerifyCodeFieldNotice(v)).toBe(SIGNUP_VERIFY_CODE_FAULT)
  })
  it('여섯 자를 다 적으면 다시 0픽셀이다', () => {
    expect(signupVerifyCodeFieldNotice('123456')).toBeNull()
  })
})

describe('★줄이 서는 구간 = 단추가 잠기는 구간★ (어긋남 0건)', () => {
  const VALUES = ['', '1', '12', '123', '1234', '12345', '123456']
  it.each(VALUES)('값 %j — 줄이 없을 때만 눌린다', (v) => {
    const notice = signupVerifyCodeFieldNotice(v)
    const enabled = signupVerifyConfirmEnabled(v, false)
    if (v.trim().length === 0) {
      // 비운 회만 예외다 — 말할 것은 없지만 눌리지도 않는다(종전 그대로).
      expect(notice).toBeNull()
      expect(enabled).toBe(false)
    } else {
      expect(enabled).toBe(notice === null)
    }
  })
  it('누른 뒤 막는 글자도 칸 아래 줄과 같은 하나다', () => {
    expect(signupVerifyCodeFault('12345')).toBe(SIGNUP_VERIFY_CODE_FAULT)
    expect(signupVerifyCodeFault('')).toBe(SIGNUP_VERIFY_CODE_FAULT)
    expect(signupVerifyCodeFault('123456')).toBeNull()
  })
})

describe('★종전 잠금과 모든 값에서 같은 답이다 — 새로 막히는 가입 0건★', () => {
  // 종전 JSX: disabled={otpBusy || otpCode.length < 6}
  const asIsEnabled = (code: string, busy: boolean) => !(busy || code.length < 6)
  // 칸이 담을 수 있는 값만 센다(`signupVerifyCodeDigits` 를 지난 값).
  const CODES = ['', '1', '12', '123', '1234', '12345', '123456']
  for (const busy of [false, true]) {
    it.each(CODES)(`busy=${busy} · 값 %j`, (code) => {
      expect(signupVerifyConfirmEnabled(code, busy)).toBe(asIsEnabled(code, busy))
    })
  }
})

describe('가입 창 배선 — 원문을 열어 센다', () => {
  const src = readFileSync(
    join(__dirname, '../components/login/TrialSignupModal.tsx'),
    'utf8',
  )
  it('종전의 손박음 잠금·손질이 원문에서 사라졌다', () => {
    expect(src).not.toContain('otpCode.length < 6')
    expect(src).not.toContain("e.target.value.replace(/[^0-9]/g, '').slice(0, 6)")
  })
  it('[확인] 이 이 한 벌로 잠긴다', () => {
    expect(src).toContain('signupVerifyConfirmEnabled(otpCode, otpBusy)')
  })
  it('칸 아래 줄이 제자리에 하나 섰다', () => {
    expect(src).toContain('signupVerifyCodeFieldNotice(otpCode)')
    expect(src).toContain('{otpFieldNotice}')
  })
  it('누른 뒤 문도 같은 한 벌이다', () => {
    expect(src).toContain('signupVerifyCodeFault(otpCode)')
  })
  it('줄의 style 이 이웃 칸들과 같다', () => {
    const cls = 'mt-1.5 text-[0.6875rem] text-loss leading-snug'
    expect(src.split(cls).length - 1).toBeGreaterThanOrEqual(4) // 연락처·아이디·비밀번호·인증번호
  })
  it('★안 건드린 것★ 칸 라벨·placeholder·인증완료 줄이 종전 글자 그대로다', () => {
    expect(src).toContain('placeholder="인증번호 6자리"')
    expect(src).toContain('✓ 휴대폰 본인인증 완료')
    // ★2026-10-08 조각 `ᵈʳᵛ-ˢᵘᵖʳˢⁿᵈᶜᵈ`★ 「재발송」 한 마디는 쿨다운 초를 함께 적는
    //   한 벌로 옮겼다(`signupResendLabel`). 인증 전/후의 두 글자는 그대로다.
    expect(src).toContain("? '인증완료'")
    expect(src).toContain("'인증번호 받기'")
    expect(src).toContain('signupResendLabel(resendLeft)')
  })
  it('★안 건드린 것★ 서버로 보내는 값이 0글자 바뀌지 않았다', () => {
    expect(src).toContain("confirmPhoneVerify(phone.replace(/[^0-9]/g, ''), otpCode)")
  })
})
