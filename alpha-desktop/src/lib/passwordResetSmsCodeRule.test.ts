/**
 * PC 「비밀번호 재설정」 › ★휴대폰② 인증번호 칸★ 이 누르기 전에 말하는지 —
 * 순수 + 배선 + ★어긋남★ 시험 (2026-10-03 · 조각 ᵈʳᵛ-ᵖʷʳˢᵐˢᶜᵈ)
 *
 * ★이 칸을 집는 까닭★ 이 창은 `useState<Method>('phone')` 으로 열린다 — 무료체험
 * 가입은 이메일이 «선택» 이라 대부분 이메일 코드를 못 받으므로 ★휴대폰이 기본★ 이고,
 * 비밀번호를 잊은 고객이 가장 많이 지나는 길이 휴대폰② 다. 그 확정 화면 세 칸 중
 * 새 비밀번호·확인 두 칸은 이미 칸 아래에 말하는데(`passwordResetNewPwRule`)
 * ★인증번호 칸만 0곳★ 이었고, 바로 옆 이메일② 의 ★같은 이름의 단추★ 는 잠기는데
 * 이 탭의 단추는 언제나 눌렸다.
 *
 * ★배선도 같이 재는 까닭★ 순수 함수만 재면 화면이 그 함수를 ★안 부르기만 해도★
 * 전부 초록인 채로 고객 화면이 종전(칸 아래 0곳 · 언제나 눌리는 단추)으로
 * 되돌아간다.
 *
 * ★어긋남을 재는 까닭★ 자릿수는 백엔드가 내는 꼴에 매여 있어야 한다 — 휴대폰
 * 갈래의 인증번호도 이메일 코드와 ★같은 `_new_code()`★ 가 낸다. 그리고 이 갈래는
 * 다섯이 차면 ★15분 시계 잠금★ 까지 걸리므로(`PHONE_LOCK_MINUTES`) 화면이 멀쩡한
 * 번호를 막으면 고객이 앱 안에서 돌아올 길이 하나 줄어든다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  RESET_CODE_LEN,
  SMS_CODE_FAULT,
  passwordResetSmsCodeFieldNotice,
  passwordResetSmsCodeFault,
  passwordResetCodeFieldNotice,
} from './passwordResetCodeRule'

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf-8')
/** 주석을 뺀 본문 — 머리말이 근거로 종전 코드를 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/^\s*\/\/.*$/gm, '')

const MODAL = body(read('../components/login/PasswordResetModal.tsx'))
const BACKEND = read('../../../alpha-backend/app/api/routes/password_reset.py')

/** 휴대폰② 폼 JSX — 「아이디·휴대폰 번호를 다시 입력할게요」 손잡이로 끝나는 그 폼이다. */
const PHONE_CONFIRM = (() => {
  const end = MODAL.indexOf('아이디·휴대폰 번호를 다시 입력할게요')
  const start = MODAL.lastIndexOf('handlePhoneConfirm', end)
  expect(start, '휴대폰② 폼을 찾지 못했다').toBeGreaterThan(0)
  return MODAL.slice(start, end)
})()

// ── 순수 ────────────────────────────────────────────────────────────────────
describe('순수 — 인증번호 칸 아래에 적을 한 줄', () => {
  it('★비워 둔 회는 0픽셀이다★ 단계가 막 넘어온 순간에 틀렸다고 말하지 않는다', () => {
    for (const v of ['', ' ', '   ']) {
      expect(passwordResetSmsCodeFieldNotice(v), JSON.stringify(v)).toBeNull()
    }
  })

  it('★덜 적은 회·더 적은 회는 말한다★', () => {
    for (const v of ['1', '12', '12345', '1234567', '12345678']) {
      expect(passwordResetSmsCodeFieldNotice(v), v).toBe(SMS_CODE_FAULT)
    }
  })

  it('★숫자 여섯 자는 0픽셀이다 — 앞자리 0 도 지나간다★', () => {
    for (const v of ['123456', '000000', '000123', '999999']) {
      expect(passwordResetSmsCodeFieldNotice(v), v).toBeNull()
    }
  })

  it('★숫자가 아닌 글자가 섞인 여섯 자는 맞을 수가 없다★ 전각 숫자·공백 포함', () => {
    for (const v of ['12345a', '１２３４５６', '12 456', '+12345', '-12345']) {
      expect(passwordResetSmsCodeFieldNotice(v), v).toBe(SMS_CODE_FAULT)
    }
  })

  it('★앞문의 답은 종전 앞문(`length !== 6`)과 모든 값에서 같다 — 새로 막히는 재설정 0건★', () => {
    const values = [
      '', ' ', '1', '12', '12345', '123456', '0000 0', '1234567',
      ' 123456 ', '000000', '12345a', '１２３４５６',
    ]
    for (const v of values) {
      // 종전: `smsCode.trim().length !== 6` → 그 문장. 칸은 숫자만 담는다
      //  (`replace(/\D/g, '')`) 므로 ⟪길이 6 인데 숫자가 아닌 값⟫ 은 이 칸에 담기지 않는다.
      const legacy = v.trim().length !== 6 ? SMS_CODE_FAULT : null
      const digitsOnly = /^[0-9]*$/.test(v.trim())
      if (digitsOnly) {
        expect(passwordResetSmsCodeFault(v), v).toBe(legacy)
      } else {
        // 칸에 담길 수 없는 꼴 — 종전보다 조이기만 하고 ★맞는 번호를 막는 길은 0개★
        expect(passwordResetSmsCodeFault(v), v).toBe(SMS_CODE_FAULT)
      }
    }
  })

  it('★칸 아래 줄과 앞문이 어긋나지 않는다★ 줄이 서 있으면 앞문도 막는다', () => {
    for (const v of ['', '1', '12345', '123456', '1234567', '12345a']) {
      const line = passwordResetSmsCodeFieldNotice(v)
      const fault = passwordResetSmsCodeFault(v)
      if (line !== null) expect(fault, v).toBe(line)
      else if (v.trim().length === 0) expect(fault, v).toBe(SMS_CODE_FAULT) // 비운 회는 누른 뒤 막는다
      else expect(fault, v).toBeNull()
    }
  })

  it('★형제 이메일② 와 ‹말할지 말지› 가 한 글자도 다르지 않다★ 같은 꼴 판정이다', () => {
    for (const v of ['', '1', '12345', '123456', '1234567', '12345a', '１２３４５６']) {
      expect(passwordResetSmsCodeFieldNotice(v) === null, v)
        .toBe(passwordResetCodeFieldNotice(v) === null)
    }
  })
})

// ── 배선 ────────────────────────────────────────────────────────────────────
describe('배선 — 휴대폰② 화면이 이 한 벌을 실제로 쓴다', () => {
  it('★칸 아래 줄이 선다(종전 0곳)★ 자리는 인증번호 칸 바로 아래다', () => {
    expect(MODAL).toContain('passwordResetSmsCodeFieldNotice(smsCode)')
    expect(PHONE_CONFIRM).toContain('{smsCodeFieldNotice}')
    // 그 줄이 ★인증번호 칸과 새 비밀번호 칸 사이★ 에 선다
    const iCode = PHONE_CONFIRM.indexOf('{smsCodeFieldNotice}')
    const iPw = PHONE_CONFIRM.indexOf('{newPasswordFields}')
    expect(iCode).toBeGreaterThan(0)
    expect(iPw).toBeGreaterThan(iCode)
  })

  it('★줄의 색·여백이 형제 이메일② 줄과 같은 하나다 — 새 색 0개★', () => {
    const cls = 'className="mt-1.5 text-[0.6875rem] text-loss leading-snug"'
    expect(PHONE_CONFIRM).toContain(`<p ${cls}>{smsCodeFieldNotice}</p>`)
    expect(MODAL).toContain(`<p ${cls}>{codeFieldNotice}</p>`)
  })

  it('★그 줄이 선 동안 [비밀번호 재설정](휴대폰②) 이 잠긴다★ 종전엔 언제나 눌렸다', () => {
    expect(PHONE_CONFIRM).toContain("submitButton('비밀번호 재설정', smsCodeFieldNotice !== null)")
  })

  it('★앞문이 한 번 더 본다★ 엔터·자동완성으로 잠금이 풀려도 같은 글자로 막는다', () => {
    expect(MODAL).toContain('passwordResetSmsCodeFault(smsCode)')
    // 종전 인라인 앞문·박아 둔 문장은 사라져야 한다(두 벌이면 한쪽만 고쳐지는 날이 온다)
    expect(MODAL).not.toContain('smsCode.trim().length !== 6')
    expect(MODAL).not.toContain(`setError('${SMS_CODE_FAULT}')`)
  })

  it('★자릿수 사본이 사라졌다★ 라벨·`maxLength` 가 한 벌의 수를 본다', () => {
    expect(PHONE_CONFIRM).toContain('maxLength={RESET_CODE_LEN}')
    expect(PHONE_CONFIRM).toContain('인증번호 ({RESET_CODE_LEN}자리)')
    expect(PHONE_CONFIRM).toContain('SMS로 받은 인증번호 ${RESET_CODE_LEN}자리')
    expect(MODAL).not.toContain('maxLength={6}')
  })

  it('★확정 경로·enumeration 방지는 0줄 바뀜★ 같은 호출·같은 값·같은 순서', () => {
    expect(MODAL).toContain('if (!validateNewPassword()) return')
    expect(MODAL).toContain("postPasswordApi('/reset-by-phone/confirm'")
    expect(MODAL).toContain('code: smsCode.trim()')
    expect(MODAL).toContain('등록된 정보와 일치하면 인증번호를 발송했습니다.')
  })

  it('★재전송·수명 줄·되돌아가는 손잡이는 0줄 바뀜★', () => {
    expect(PHONE_CONFIRM).toContain('{smsResendLabel(resendLeft)}')
    expect(PHONE_CONFIRM).toContain('disabled={!resendReady(resendLeft, loading)}')
    expect(PHONE_CONFIRM).toContain('인증번호는 5분간 유효합니다. 5회 실패 시 15분간 잠깁니다.')
  })

  it('★숫자 손질은 종전 그대로다★ 칸에 숫자 아닌 글자가 담기지 않는다', () => {
    expect(PHONE_CONFIRM).toContain('setSmsCode(e.target.value.replace(')
  })
})

// ── 어긋남 ──────────────────────────────────────────────────────────────────
describe('어긋남 — 자릿수와 문장은 지어낸 것이 아니다', () => {
  it('★휴대폰 인증번호도 이메일 코드와 같은 `_new_code()` 가 낸다 — 숫자 여섯 자★', () => {
    expect(RESET_CODE_LEN).toBe(6)
    expect(BACKEND).toContain(`randbelow(1_000_000):0${RESET_CODE_LEN}d`)
    // 휴대폰 갈래가 그 함수를 쓰는지까지 본다(쓰지 않게 바뀌면 이 조각의 전제가 깨진다)
    const fn = BACKEND.slice(BACKEND.indexOf('def reset_by_phone_request'))
    const src = fn.slice(0, fn.indexOf('\n@router'))
    expect(src).toContain('code = _new_code()')
    expect(src).toContain('user.phone_verify_code_hash = get_password_hash(code)')
  })

  it('★이 갈래는 다섯이 차면 시계로 잠긴다 — 그래서 멀쩡한 번호를 막으면 더 아프다★', () => {
    expect(BACKEND).toContain('user.phone_reset_attempts = (user.phone_reset_attempts or 0) + 1')
    expect(BACKEND).toContain('PHONE_LOCK_MINUTES = 15')
  })

  it('★문장은 이 탭이 종전에 쓰던 그 글자다 — 새 어휘 0단어★', () => {
    expect(SMS_CODE_FAULT).toBe('SMS로 받은 인증번호 6자리를 입력해주세요.')
  })

  it('★수명 줄은 이 갈래의 5분이다 — 이메일의 15분을 베껴 적지 않았다★', () => {
    expect(BACKEND).toContain('PHONE_CODE_TTL_MINUTES = 5')
    expect(PHONE_CONFIRM).toContain('인증번호는 5분간 유효합니다.')
    expect(PHONE_CONFIRM).not.toContain('코드는 15분간 유효합니다.')
  })

  it('★이 창이 기본으로 여는 탭이 휴대폰이다 — 이 조각의 까닭이다★', () => {
    expect(MODAL).toContain("useState<Method>('phone')")
  })

  it('★같은 창의 두 확정 단추가 이제 같은 꼴로 잠긴다★', () => {
    expect(MODAL).toContain("submitButton('비밀번호 재설정', codeFieldNotice !== null)")
    expect(MODAL).toContain("submitButton('비밀번호 재설정', smsCodeFieldNotice !== null)")
    // 인자를 안 받는 「비밀번호 재설정」 은 ★0개★ 다
    expect(MODAL).not.toContain("submitButton('비밀번호 재설정')")
  })
})
