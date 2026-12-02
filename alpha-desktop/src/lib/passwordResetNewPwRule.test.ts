/**
 * PC 「비밀번호 재설정」 확정 단계 ★「새 비밀번호」·「새 비밀번호 확인」 두 칸★ 이
 * 누르기 전에 말하는지 — 순수 + 배선 + ★어긋남★ 시험
 * (2026-10-03 · 조각 ᵈʳᵛ-ᵖʷʳᶜᵈʳᵘˡᵉ ㊂ 의 PC 몫)
 *
 * ★배선도 같이 재는 까닭★ 순수 함수만 재면 화면이 그 함수를 ★안 부르기만 해도★
 * 전부 초록인 채로 고객 화면이 종전(칸 아래 0곳 · 누른 뒤 한 회에 한 줄)으로
 * 되돌아간다. 그 되돌아간 화면을 쓰는 사람은 ★비밀번호를 잊어 들어온 고객★ 이다.
 *
 * ★어긋남을 재는 까닭★ `4` 는 백엔드 `MIN_PASSWORD_LENGTH` 에 매여 있어야 하고,
 * 두 문장은 ★종전에 고객이 보던 글자★ 여야 한다. 백엔드가 자릿수를 올리는 날
 * 화면이 종전 자릿수로 막으면 고객은 서버가 거절할 값을 「되는 값」 으로 읽는다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  RESET_PASSWORD_MIN_LENGTH,
  RESET_PASSWORD_SHORT_NOTICE,
  RESET_PASSWORD_MISMATCH_NOTICE,
  resetPasswordLength,
  resetPasswordLongEnough,
  resetNewPasswordFieldNotice,
  resetConfirmPasswordFieldNotice,
  resetNewPasswordFault,
} from './passwordResetNewPwRule'

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf-8')
/** 주석을 뺀 본문 — 머리말이 근거로 종전 코드를 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/^\s*\/\/.*$/gm, '')

const MODAL_SRC = read('../components/login/PasswordResetModal.tsx')
const MODAL = body(MODAL_SRC)
const BACKEND = read('../../../alpha-backend/app/api/routes/password_reset.py')
const PHONE_LIB = read('../../../alpha-mobile/src/lib/passwordResetForm.ts')

// ── 순수 ────────────────────────────────────────────────────────────────────
describe('resetNewPasswordFieldNotice — 「새 비밀번호」 칸 아래 한 줄', () => {
  it('★비운 회는 0픽셀★ 단계가 막 넘어온 순간 고객을 꾸짖지 않는다', () => {
    expect(resetNewPasswordFieldNotice('')).toBeNull()
    expect(resetNewPasswordFieldNotice(null)).toBeNull()
    expect(resetNewPasswordFieldNotice(undefined)).toBeNull()
  })

  it('★짧은 회는 말한다★ 한 자~세 자는 서버가 400 으로 거절하는 값이다', () => {
    for (const v of ['a', 'ab', 'abc', '123']) {
      expect(resetNewPasswordFieldNotice(v), v).toBe(RESET_PASSWORD_SHORT_NOTICE)
    }
  })

  it('★네 자부터 0픽셀★ 서버가 받는 값을 막지 않는다', () => {
    for (const v of ['abcd', '1234', 'a b c', 'Abcd1234!@#']) {
      expect(resetNewPasswordFieldNotice(v), v).toBeNull()
    }
  })

  it('★털지 않는다★ 「    」 네 칸은 서버가 받는 값이다(서버 strip 0회)', () => {
    expect(resetPasswordLength('    ')).toBe(4)
    expect(resetNewPasswordFieldNotice('    ')).toBeNull()
    expect(resetPasswordLongEnough('   ')).toBe(false)
  })
})

describe('resetConfirmPasswordFieldNotice — 「새 비밀번호 확인」 칸 아래 한 줄', () => {
  it('★확인 칸을 안 건드린 회는 0픽셀★ 어긋났다고 말할 근거가 0개다', () => {
    expect(resetConfirmPasswordFieldNotice('abcd', '')).toBeNull()
    expect(resetConfirmPasswordFieldNotice('abcd', null)).toBeNull()
    expect(resetConfirmPasswordFieldNotice('', '')).toBeNull()
  })

  it('★같은 회는 0픽셀★', () => {
    for (const v of ['abcd', '1234', '    ', 'Abcd1234!@#']) {
      expect(resetConfirmPasswordFieldNotice(v, v), v).toBeNull()
    }
  })

  it('★치는 도중(위 칸의 앞부분)은 0픽셀★ 매 글자마다 붉은 줄을 읽히지 않는다', () => {
    for (const cf of ['a', 'ab', 'abc']) {
      expect(resetConfirmPasswordFieldNotice('abcd', cf), cf).toBeNull()
    }
  })

  it('★갈라진 회는 말한다★ 한 글자라도 다르면 지금 눌러도 막히는 회다', () => {
    for (const cf of ['b', 'ax', 'abx', 'abce', 'ABCD']) {
      expect(resetConfirmPasswordFieldNotice('abcd', cf), cf).toBe(RESET_PASSWORD_MISMATCH_NOTICE)
    }
  })

  it('★위 칸보다 길어진 회도 말한다★ 앞부분이 같아도 더는 ‹치는 도중› 이 아니다', () => {
    expect(resetConfirmPasswordFieldNotice('abcd', 'abcde')).toBe(RESET_PASSWORD_MISMATCH_NOTICE)
  })

  it('★위 칸이 빈 회에 확인만 친 것도 어긋남이다★ 지금 누르면 길이에서 막힌다', () => {
    expect(resetConfirmPasswordFieldNotice('', 'abcd')).toBe(RESET_PASSWORD_MISMATCH_NOTICE)
  })

  it('★공백 한 칸 차이도 말한다★ 가려진 칸이 보여주지 않는 그 차이다', () => {
    expect(resetConfirmPasswordFieldNotice('abcd', 'abcd ')).toBe(RESET_PASSWORD_MISMATCH_NOTICE)
  })
})

describe('resetNewPasswordFault — 누른 뒤 앞문', () => {
  it('★종전과 같은 순서다★ 둘 다 어긋난 회에 먼저 하는 말은 길이다', () => {
    expect(resetNewPasswordFault('abc', 'zzzz')).toBe(RESET_PASSWORD_SHORT_NOTICE)
  })

  it('★길이가 되면 일치를 본다★', () => {
    expect(resetNewPasswordFault('abcd', 'abce')).toBe(RESET_PASSWORD_MISMATCH_NOTICE)
    expect(resetNewPasswordFault('abcd', '')).toBe(RESET_PASSWORD_MISMATCH_NOTICE)
  })

  it('★막을 것이 없으면 null★ 종전에 지나가던 회는 그대로 지나간다', () => {
    expect(resetNewPasswordFault('abcd', 'abcd')).toBeNull()
    expect(resetNewPasswordFault('    ', '    ')).toBeNull()
  })

  it('★빈 회의 첫 글자는 종전 그대로 「4자 이상」 이다★', () => {
    expect(resetNewPasswordFault('', '')).toBe(RESET_PASSWORD_SHORT_NOTICE)
  })
})

// ── 배선 ────────────────────────────────────────────────────────────────────
describe('배선 — 화면이 이 한 벌을 실제로 쥐고 있는가', () => {
  it('창이 세 함수를 모두 부른다', () => {
    /* ★import 한 줄을 통째로 적지 않는다★ `scripts/check_all.py` 의 import 검사가
       이 문자열을 **이 파일의 실제 import** 로 읽어 「없는 경로」로 센다
       (그 경로는 창 기준 상대경로다 — `src/lib/` 에서는 풀리지 않는다).
       폰 `passwordResetSource.test.ts` 가 같은 까닭으로 같은 꼴을 쓴다. */
    expect(MODAL).toContain('passwordResetNewPwRule')
    expect(MODAL).toContain('resetNewPasswordFieldNotice(newPassword)')
    expect(MODAL).toContain('resetConfirmPasswordFieldNotice(newPassword, confirmPw)')
    expect(MODAL).toContain('resetNewPasswordFault(newPassword, confirmPw)')
  })

  it('★종전 판정이 창에 남아 있지 않다★ 두 자리가 서로 다른 말을 할 길을 없앴다', () => {
    expect(MODAL).not.toContain('newPassword.length < 4')
    expect(MODAL).not.toContain("setError('새 비밀번호는 4자 이상 입력해주세요.')")
    expect(MODAL).not.toContain("setError('새 비밀번호가 서로 일치하지 않습니다.')")
  })

  it('★두 칸 아래에 줄이 선다(종전 0곳)★', () => {
    expect(MODAL).toContain('{newPwFieldNotice && (')
    expect(MODAL).toContain('{confirmPwFieldNotice && (')
    // 형제 칸들과 ★같은 한 벌★ 의 색·여백이다 — 새 색 0개.
    const cnt = (MODAL.match(/mt-1\.5 text-\[0\.6875rem\] text-loss leading-snug/g) || []).length
    expect(cnt).toBeGreaterThanOrEqual(4) // 이메일① · 이메일② 코드 · 새 비밀번호 · 확인
  })

  it('★앞문은 그대로 두 갈래가 함께 쓴다★ 휴대폰②·이메일② 둘 다 막힌다', () => {
    const calls = (MODAL.match(/if \(!validateNewPassword\(\)\) return/g) || []).length
    expect(calls).toBe(2)
  })

  it('★서버로 보내는 값은 한 글자도 안 바뀐다★ 비밀번호를 털지 않는다', () => {
    expect(MODAL).toContain('new_password: newPassword,')
    expect(MODAL).toContain('confirmPasswordReset(email.trim(), code.trim(), newPassword)')
    expect(MODAL).not.toContain('newPassword.trim()')
  })

  it('★평문 토글은 그대로다★ 이 조각은 두 칸의 type 을 안 건드렸다', () => {
    const typed = (MODAL.match(/type=\{showPw \? 'text' : 'password'\}/g) || []).length
    expect(typed).toBe(2)
  })
})

// ── 어긋남 ──────────────────────────────────────────────────────────────────
describe('어긋남 — 숫자와 글자가 제 출처와 같은가', () => {
  it('★4 는 백엔드 MIN_PASSWORD_LENGTH 다★', () => {
    const m = BACKEND.match(/MIN_PASSWORD_LENGTH\s*=\s*(\d+)/)
    expect(m).not.toBeNull()
    expect(Number(m![1])).toBe(RESET_PASSWORD_MIN_LENGTH)
  })

  it('★서버는 비밀번호를 털지 않는다★ 그래서 화면도 털지 않는다', () => {
    expect(BACKEND).toContain('new_password = data.new_password or ""')
    expect(BACKEND).toContain('if len(new_password) < MIN_PASSWORD_LENGTH:')
  })

  it('★두 문장은 폰 형제와 0글자 다르다★', () => {
    expect(PHONE_LIB).toContain(`'${RESET_PASSWORD_SHORT_NOTICE}'`)
    expect(PHONE_LIB).toContain(`'${RESET_PASSWORD_MISMATCH_NOTICE}'`)
  })

  it('★문장에 적은 자릿수가 상수와 같다★', () => {
    expect(RESET_PASSWORD_SHORT_NOTICE).toContain(`${RESET_PASSWORD_MIN_LENGTH}자 이상`)
  })

  it('★시계 잠금·남은 기회를 지어내지 않는다★ 이 두 칸은 기회를 깎지 않는다', () => {
    for (const s of [RESET_PASSWORD_SHORT_NOTICE, RESET_PASSWORD_MISMATCH_NOTICE]) {
      expect(s).not.toContain('잠')
      expect(s).not.toContain('회 실패')
    }
  })
})
