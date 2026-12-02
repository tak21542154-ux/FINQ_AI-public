/**
 * PC 「비밀번호 재설정」 › ★이메일② 코드 칸★ 이 누르기 전에 거절을 말하는지 —
 * 순수 + 배선 + ★어긋남★ 시험 (2026-10-03 · 조각 ᵈʳᵛ-ᵖʷʳᶜᵈʳᵘˡᵉ)
 *
 * ★배선도 같이 재는 까닭★ 순수 함수만 재면 화면이 그 함수를 ★안 부르기만 해도★
 * 전부 초록인 채로 고객 화면이 종전(칸 아래 0곳 · 언제나 눌리는 단추 · `maxLength`
 * 없음 · 숫자 손질 0줄)으로 되돌아간다. 그 되돌아간 화면이 깎는 것은 ★고객의
 * 남은 기회★ 다.
 *
 * ★어긋남을 재는 까닭★ `6`·`5`·`15` 셋은 백엔드 상수에 매여 있어야 한다
 * (`password_reset.py` · `_new_code` 의 `:06d` · `MAX_RESET_ATTEMPTS` ·
 * `RESET_CODE_TTL_MINUTES`). 백엔드가 자릿수를 바꾸는 날 ★화면이 멀쩡한 코드를
 * 막으면★ 비밀번호를 잊은 고객이 앱 안에서 돌아올 길이 하나 줄어든다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  RESET_CODE_LEN,
  RESET_CODE_MAX_ATTEMPTS,
  RESET_CODE_TTL_MINUTES,
  RESET_CODE_BLANK_FAULT,
  RESET_CODE_SHAPE_NOTICE,
  RESET_CODE_TTL_NOTE,
  resetCodeLooksIssued,
  passwordResetCodeFieldNotice,
  passwordResetCodeFault,
  SMS_CODE_FAULT,
  passwordResetSmsCodeFieldNotice,
} from './passwordResetCodeRule'

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf-8')
/** 주석을 뺀 본문 — 머리말이 근거로 종전 코드를 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/^\s*\/\/.*$/gm, '')

const MODAL_SRC = read('../components/login/PasswordResetModal.tsx')
const MODAL = body(MODAL_SRC)
const BACKEND = read('../../../alpha-backend/app/api/routes/password_reset.py')
const PHONE_LIB = read('../../../alpha-mobile/src/lib/passwordResetForm.ts')
/** 새 비밀번호 두 칸의 글자·판정이 사는 한 벌(조각 ᵈʳᵛ-ᵖʷʳᶜᵈʳᵘˡᵉ ㊂). */
const NEW_PW_LIB = read('./passwordResetNewPwRule.ts')

// ── 순수 ────────────────────────────────────────────────────────────────────
describe('passwordResetCodeFieldNotice — 누르기 전에 적을 한 줄', () => {
  it('★비워 둔 회는 0픽셀★ 단계가 막 넘어온 순간 고객을 꾸짖지 않는다', () => {
    for (const v of ['', '   ', '\t', ' \n ']) {
      expect(passwordResetCodeFieldNotice(v), JSON.stringify(v)).toBeNull()
    }
  })

  it('★여섯 자 숫자는 0픽셀★ 서버가 내는 꼴이다(앞자리 0 포함)', () => {
    for (const v of ['123456', '000000', '000123', '999999', ' 123456 ']) {
      expect(passwordResetCodeFieldNotice(v), v).toBeNull()
    }
  })

  it('★덜 적은 회는 말한다★ 한 자~다섯 자는 맞을 수가 없다', () => {
    for (const v of ['1', '12', '123', '1234', '12345']) {
      expect(passwordResetCodeFieldNotice(v), v).toBe(RESET_CODE_SHAPE_NOTICE)
    }
  })

  it('★넘치는 회·숫자가 아닌 회도 말한다★ 메일에서 글자째 긁어 붙인 회가 이것이다', () => {
    for (const v of ['1234567', '코드123456', '123456 코드', 'abcdef', '12-34-56', '１２３４５６']) {
      expect(passwordResetCodeFieldNotice(v), v).toBe(RESET_CODE_SHAPE_NOTICE)
    }
  })

  it('★이 한 벌은 ⟪맞는 코드인가⟫ 를 모른다 — 모르면 말하지 않는다(§178)★', () => {
    // 꼴만 본다. 틀린 코드든 맞은 코드든 여섯 자 숫자면 0픽셀이다.
    expect(resetCodeLooksIssued('000000')).toBe(true)
    expect(resetCodeLooksIssued('654321')).toBe(true)
    expect(resetCodeLooksIssued('12345')).toBe(false)
  })
})

describe('passwordResetCodeFault — 누른 뒤 막을 것', () => {
  it('★비운 채 누르면 종전 글자 그대로다★ 0글자 바뀜', () => {
    expect(passwordResetCodeFault('')).toBe(RESET_CODE_BLANK_FAULT)
    expect(passwordResetCodeFault('   ')).toBe(RESET_CODE_BLANK_FAULT)
    expect(RESET_CODE_BLANK_FAULT).toBe('이메일로 받은 코드를 입력해주세요.')
  })

  it('★칸 아래 줄과 같은 글자 하나다★ 두 자리가 다른 말을 하지 않는다', () => {
    for (const v of ['12345', '코드123456', 'abcdef']) {
      expect(passwordResetCodeFault(v), v).toBe(passwordResetCodeFieldNotice(v))
    }
  })

  it('★멀쩡한 코드는 막지 않는다★', () => {
    expect(passwordResetCodeFault('123456')).toBeNull()
    expect(passwordResetCodeFault('000000')).toBeNull()
  })

  it('★단추 잠금과 앞문이 정확히 같은 구간이다★ 전수로 견준다', () => {
    const samples = ['', ' ', '1', '12345', '123456', '0000000', 'abcdef', '코드123456', ' 000123 ']
    for (const v of samples) {
      const blocked = passwordResetCodeFieldNotice(v) !== null // 단추가 잠기는 구간
      const stopped = passwordResetCodeFault(v) !== null       // 앞문이 막는 구간
      // 비운 회만 ⟪잠기지 않지만 막힌다⟫ — 종전 토스트의 몫이다.
      if (v.trim().length === 0) {
        expect(blocked, v).toBe(false)
        expect(stopped, v).toBe(true)
      } else {
        expect(blocked, v).toBe(stopped)
      }
    }
  })
})

// ── 배선 ────────────────────────────────────────────────────────────────────
describe('배선 — 화면이 이 한 벌을 실제로 쓴다', () => {
  it('★칸 아래 줄이 선다(종전 0곳)★', () => {
    expect(MODAL).toContain('passwordResetCodeFieldNotice(code)')
    expect(MODAL).toContain('{codeFieldNotice}')
  })

  it('★그 줄이 선 동안 [비밀번호 재설정](이메일②) 이 잠긴다★', () => {
    expect(MODAL).toContain("submitButton('비밀번호 재설정', codeFieldNotice !== null)")
  })

  it('★앞문이 한 번 더 본다★ 엔터로 잠금이 풀려도 말없이 기회를 깎지 않는다', () => {
    expect(MODAL).toContain('passwordResetCodeFault(code)')
    // 종전 인라인 앞문은 사라져야 한다 — 두 벌이면 한쪽만 고쳐지는 날이 온다
    expect(MODAL).not.toContain('if (!code.trim())')
    expect(MODAL).not.toContain(`setError('${RESET_CODE_BLANK_FAULT}')`)
  })

  it('★칸이 형제 탭처럼 손질된다★ `maxLength` · 숫자만 남김 · 라벨에 자릿수', () => {
    expect(MODAL).toContain('maxLength={RESET_CODE_LEN}')
    expect(MODAL).toContain('setCode(e.target.value.replace(')
    expect(MODAL).toContain('재설정 코드 ({RESET_CODE_LEN}자리)')
  })

  it('★수명·남은 기회를 적는 줄이 선다(종전 0곳)★', () => {
    expect(MODAL).toContain('{RESET_CODE_TTL_NOTE}')
  })

  it('★enumeration 방지·확정 경로는 0줄 바뀜★ 같은 응답·같은 안내·같은 단계 넘김', () => {
    expect(MODAL).toContain("setEmailStage('confirm')")
    expect(MODAL).toContain('등록된 이메일이면 재설정 코드를 보냈습니다. 메일함을 확인해주세요.')
    expect(MODAL).toContain('confirmPasswordReset(email.trim(), code.trim(), newPassword)')
  })

  /**
   * ★2026-10-03 — 이 시험의 앞 두 줄이 거짓이 되었다(§178)★
   * 조각 ᵈʳᵛ-ᵖʷʳˢᵐˢᶜᵈ 가 휴대폰② 도 이 한 벌로 맞췄다 — 그 탭은 ⟪라벨·`maxLength`·
   * 앞문⟫ 셋으로 세고 있었지만 ★칸 아래 줄과 단추 잠금이 0곳★ 이었다. 이제 두 탭이
   * ★한 벌을 함께 쓴다★ — 자릿수·꼴 판정이 하나고 문장만 탭의 말이다.
   */
  it('★휴대폰② 도 같은 한 벌을 쓴다 — 두 탭이 같은 자릿수·같은 꼴 판정이다★', () => {
    expect(MODAL).toContain("submitButton('비밀번호 재설정', smsCodeFieldNotice !== null)")
    expect(MODAL).toContain('passwordResetSmsCodeFieldNotice(smsCode)')
    expect(MODAL).toContain('passwordResetSmsCodeFault(smsCode)')
    expect(MODAL).toContain('{smsCodeFieldNotice}')
    // 종전 인라인 앞문·사본 자릿수는 이 파일에서 사라져야 한다
    expect(MODAL).not.toContain('smsCode.trim().length !== 6')
    expect(MODAL).not.toContain('maxLength={6}')
    expect(MODAL).not.toContain("submitButton('인증번호 받기', codeFieldNotice")
    // 두 갈래의 문장은 ★제 탭의 말★ 이다(서로 섞이지 않는다)
    expect(SMS_CODE_FAULT).toContain('SMS로 받은 인증번호')
    expect(RESET_CODE_SHAPE_NOTICE).toContain('이메일로 받은 코드')
  })

  it('★두 갈래의 꼴 판정은 답이 한 글자도 다르지 않다★ 같은 `resetCodeLooksIssued` 다', () => {
    for (const v of ['', ' ', '1', '12345', '123456', '0000 00', '1234567', 'abcdef', '１２３４５６', ' 123456 ']) {
      expect(passwordResetSmsCodeFieldNotice(v) === null, v)
        .toBe(passwordResetCodeFieldNotice(v) === null)
    }
  })

  /**
   * ★2026-10-03 — 이 시험의 뒤 두 줄이 거짓이 되었다(§178)★
   * 조각 ᵈʳᵛ-ᵖʷʳᶜᵈʳᵘˡᵉ ㊂ 가 그 두 문장을 `lib/passwordResetNewPwRule` 한 벌로
   * 옮겼다 — ★글자는 0건 바뀌었고★ 창에서 사라졌을 뿐이다. 그래서 글자는
   * ★그 한 벌에서★ 찾고, 창에서는 앞문이 그 한 벌을 부르는지만 센다.
   */
  it('★새 비밀번호 두 칸의 판정은 답이 0줄 바뀜★ 길이 → 일치 순서 그대로다', () => {
    expect(MODAL).toContain('if (!validateNewPassword()) return')
    expect(MODAL).toContain('resetNewPasswordFault(newPassword, confirmPw)')
    expect(NEW_PW_LIB).toContain('새 비밀번호는 4자 이상 입력해주세요.')
    expect(NEW_PW_LIB).toContain('새 비밀번호가 서로 일치하지 않습니다.')
  })
})

// ── 어긋남 ──────────────────────────────────────────────────────────────────
describe('어긋남 — 세 숫자는 백엔드에서 왔다', () => {
  it('★자릿수는 서버가 발급하는 꼴이다★ `_new_code` 의 `:06d`', () => {
    expect(RESET_CODE_LEN).toBe(6)
    expect(BACKEND).toContain(`randbelow(1_000_000):0${RESET_CODE_LEN}d`)
  })

  it('★남은 기회는 `MAX_RESET_ATTEMPTS` 다★', () => {
    expect(BACKEND).toContain(`MAX_RESET_ATTEMPTS = ${RESET_CODE_MAX_ATTEMPTS}`)
  })

  it('★수명은 `RESET_CODE_TTL_MINUTES` 다 — 휴대폰 갈래의 5분이 아니다★', () => {
    expect(BACKEND).toContain(`RESET_CODE_TTL_MINUTES = ${RESET_CODE_TTL_MINUTES}`)
    expect(RESET_CODE_TTL_MINUTES).not.toBe(5) // SMS 쪽 `PHONE_CODE_TTL_MINUTES`
  })

  it('★틀린 코드가 기회를 깎는다는 것이 이 조각의 근거다★ 그 줄이 사라지면 깨진다', () => {
    expect(BACKEND).toContain('user.reset_attempts = (user.reset_attempts or 0) + 1')
    expect(BACKEND).toContain('재설정 시도 횟수를 초과했습니다. 코드를 다시 요청해주세요.')
  })

  it('★이메일 갈래에 시계 잠금은 없다 — 그래서 그 말을 적지 않았다(§178)★', () => {
    // `phone_reset_locked_until` 은 휴대폰 전용이다. 이 줄이 「15분간 잠깁니다」 라고
    // 적으면 거짓이 된다 — 서버가 그 회에 내는 말은 「코드를 다시 요청해주세요」 다.
    expect(RESET_CODE_TTL_NOTE).not.toContain('잠깁니다')
    expect(RESET_CODE_TTL_NOTE).toContain('다시 요청')
    expect(RESET_CODE_TTL_NOTE).toContain(`${RESET_CODE_TTL_MINUTES}분`)
    expect(RESET_CODE_TTL_NOTE).toContain(`${RESET_CODE_MAX_ATTEMPTS}회`)
  })

  /**
   * ★2026-10-03 — 이 시험의 앞 한 줄이 거짓이 되었다(§178)★
   * 조각 ᵈʳᵛ-ᵖʷʳˢᵐˢᶜᵈ 가 그 문장을 창에서 ★이 한 벌로★ 옮겼다(`SMS_CODE_FAULT`) —
   * ★글자는 0건 바뀌지 않았다★. 그래서 글자는 그 한 벌에서 찾는다.
   */
  it('★형제 탭의 「6자리」 를 그대로 끼운 문장이다 — 새 어휘 0개★', () => {
    expect(SMS_CODE_FAULT).toBe('SMS로 받은 인증번호 6자리를 입력해주세요.')
    expect(RESET_CODE_SHAPE_NOTICE).toBe('이메일로 받은 코드 6자리를 입력해주세요.')
  })

  it('★폰도 이제 센다 — 두 기기가 같은 자릿수·같은 글자다★', () => {
    // 2026-10-03 조각 `ᵈʳᵛ-ᵖʷʳᶜᵈʳᵘˡᵉ` ㊁ 가 폰 이메일② 를 이 한 벌의 형제로 맞췄다.
    // ★이 시험은 직전까지 「폰은 아직 0번 센다」 였다★ — 그 문장이 거짓이 된 날
    //   사실로 고친다(§178). 둘 중 하나가 되돌려지면 여기서 빨강이 된다.
    expect(PHONE_LIB).toContain(`SMS_CODE_LEN = ${RESET_CODE_LEN}`)
    expect(PHONE_LIB).toContain(`export const RESET_CODE_LEN = ${RESET_CODE_LEN}`)
    expect(PHONE_LIB).toContain('`이메일로 받은 코드 ${RESET_CODE_LEN}자리를 입력해주세요.`')
    // 비운 회의 글자는 두 기기가 종전부터 같다 — 한 글자도 안 바뀌었다.
    expect(PHONE_LIB).toContain(`RESET_CODE_FAULT = '${RESET_CODE_BLANK_FAULT}'`)
  })
})
