/**
 * PC 「비밀번호 재설정」 › ★휴대폰 탭★ 이 누르기 전에 거절을 말하는지 —
 * 순수 + 배선 + ★어긋남★ 시험 (2026-10-03 · 조각 ᵈʳᵛ-ᵖʷʳᵖʰⁿʳᵘˡᵉ)
 *
 * ★배선도 같이 재는 까닭★ 순수 함수만 재면 화면이 그 함수를 ★안 부르기만 해도★
 * 전부 초록인 채로 고객 화면이 종전(칸 아래 0곳 · 언제나 눌리는 단추 · 누른 뒤에야
 * 듣는 «일치» 라는 말)으로 되돌아간다.
 *
 * ★어긋남을 재는 까닭★ 이 칸의 자릿수는 ★백엔드가 재설정 요청을 들여다보는 문★
 * 에 매여 있어야 한다(`password_reset.py` · `len(phone_in) >= 9`). 폰 형제도 같은
 * 값을 이름으로 갖고 있다(`passwordResetForm.PHONE_MIN_DIGITS`). 한쪽만 바뀌면 깨진다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  RESET_PHONE_MIN_DIGITS,
  RESET_PHONE_FAULT,
  resetPhoneDigits,
  passwordResetPhoneFieldNotice,
  passwordResetPhoneFault,
} from './passwordResetPhoneRule'
import { RESET_ID_BLANK_NOTE } from './loginIdInput'

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf-8')
/** 주석을 뺀 본문 — 머리말이 근거로 상수·종전 코드를 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/^\s*\/\/.*$/gm, '')

const MODAL_SRC = read('../components/login/PasswordResetModal.tsx')
const MODAL = body(MODAL_SRC)
const BACKEND = read('../../../alpha-backend/app/api/routes/password_reset.py')
const PHONE_LIB = read('../../../alpha-mobile/src/lib/passwordResetForm.ts')

// ── 순수 ────────────────────────────────────────────────────────────────────
describe('passwordResetPhoneFieldNotice — 누르기 전에 적을 한 줄', () => {
  it('★비워 둔 회는 0픽셀★ 창을 연 순간 고객을 꾸짖지 않는다', () => {
    for (const v of ['', '   ', '-', '--', ' - ']) {
      expect(passwordResetPhoneFieldNotice(v), JSON.stringify(v)).toBeNull()
    }
  })

  it('★자릿수가 모자라면 적는다 — 종전엔 누를 때까지 0글자였다★', () => {
    for (const v of ['0', '010', '0101234', '010-123', '01012345']) {
      expect(passwordResetPhoneFieldNotice(v), v).toBe(RESET_PHONE_FAULT)
      expect(resetPhoneDigits(v).length).toBeLessThan(RESET_PHONE_MIN_DIGITS)
    }
  })

  it('★9자리부터는 0픽셀★ — 서버가 들여다보는 번호를 우리가 막지 않는다', () => {
    for (const v of ['021234567', '02-123-4567', '01012345678', '010-1234-5678']) {
      expect(passwordResetPhoneFieldNotice(v), v).toBeNull()
    }
  })

  it('하이픈·공백은 자릿수로 세지 않는다 (서버 `_digits` 와 같은 눈)', () => {
    expect(resetPhoneDigits('010-1234-5678')).toBe('01012345678')
    expect(resetPhoneDigits(' 010 1234 5678 ')).toBe('01012345678')
    // 하이픈만 여덟 개 — 숫자는 0개다
    expect(passwordResetPhoneFieldNotice('--------')).toBeNull() // 빈 값과 같은 회
  })

  it('★형식은 보지 않는다★ 011·016·02 도 9자리면 지나간다 — 이 창이 있어야 하는 옛 회원이다', () => {
    expect(passwordResetPhoneFieldNotice('0111234567')).toBeNull()
    expect(passwordResetPhoneFieldNotice('0161234567')).toBeNull()
  })
})

describe('passwordResetPhoneFault — 눌렀을 때의 앞문', () => {
  it('★아이디가 먼저다 — 종전 순서 그대로★', () => {
    expect(passwordResetPhoneFault('', '010-1234-5678', RESET_ID_BLANK_NOTE)).toBe(RESET_ID_BLANK_NOTE)
    expect(passwordResetPhoneFault('   ', '010', RESET_ID_BLANK_NOTE)).toBe(RESET_ID_BLANK_NOTE)
  })

  it('★비워 둔 번호는 여기서 막힌다★ 칸 아래 줄은 0픽셀이지만 말없이 나가지는 않는다', () => {
    expect(passwordResetPhoneFault('hong', '', RESET_ID_BLANK_NOTE)).toBe(RESET_PHONE_FAULT)
    expect(passwordResetPhoneFieldNotice('')).toBeNull()
  })

  it('자릿수가 모자라면 ★칸 아래 줄과 같은 하나★ 를 말한다', () => {
    expect(passwordResetPhoneFault('hong', '010', RESET_ID_BLANK_NOTE)).toBe(
      passwordResetPhoneFieldNotice('010'),
    )
  })

  it('둘 다 갖추면 막지 않는다 — 되던 요청은 0글자 바뀜', () => {
    expect(passwordResetPhoneFault('hong', '010-1234-5678', RESET_ID_BLANK_NOTE)).toBeNull()
    expect(passwordResetPhoneFault('hong@a.com', '01012345678', RESET_ID_BLANK_NOTE)).toBeNull()
  })
})

// ── 배선 — 화면이 실제로 부르는가 ───────────────────────────────────────────
describe('배선 — 고객 화면이 이 한 벌을 부른다', () => {
  it('모달이 이 한 벌을 가져다 쓴다', () => {
    expect(MODAL_SRC).toContain('passwordResetPhoneRule')
    expect(MODAL).toContain('passwordResetPhoneFieldNotice(phone)')
    expect(MODAL).toContain('passwordResetPhoneFault(username, phone, RESET_ID_BLANK_NOTE)')
  })

  it('★번호 칸 아래에 그 한 줄을 그린다(종전 0곳)★', () => {
    expect(MODAL).toContain('{phoneFieldNotice && (')
    expect(MODAL).toContain('{phoneFieldNotice}</p>')
  })

  it('★[인증번호 받기] 를 잠근다(종전 언제나 눌렸다)★', () => {
    expect(MODAL).toContain("submitButton('인증번호 받기', phoneFieldNotice !== null)")
  })

  it('★종전 인라인 잣대가 이 파일에서 사라졌다★ — 사본이 아니라 못질이다', () => {
    expect(MODAL).not.toContain(".length < 9")
    // 종전 문장을 JSX 안에 직접 적던 자리도 없어야 한다(한 벌의 상수만 쓴다)
    expect(MODAL).not.toContain(`setError('${RESET_PHONE_FAULT}')`)
  })

  /**
   * ★2026-10-03 — 이 시험의 뒤 한 줄이 거짓이 되었다(§178)★
   * 조각 ᵈʳᵛ-ᵖʷʳˢᵐˢᶜᵈ 가 휴대폰② [비밀번호 재설정] 에 ★그 단계의 인증번호 칸 줄★ 을
   * 물렸다(`smsCodeFieldNotice !== null`). 이 시험이 지키려던 것은 ⟪번호 칸의 줄이
   * 다른 단추로 새지 않는가⟫ 이므로 그것을 그대로 센다.
   */
  it('★번호 칸의 줄이 다른 단추로 새지 않는다★ 확정 단계 둘은 제 코드 칸의 줄을 쓴다', () => {
    expect(MODAL).toContain("submitButton('재설정 코드 받기', emailFieldNotice !== null)")
    expect(MODAL).not.toContain("submitButton('비밀번호 재설정', phoneFieldNotice")
    expect(MODAL).toContain("submitButton('비밀번호 재설정', codeFieldNotice !== null)")
    expect(MODAL).toContain("submitButton('비밀번호 재설정', smsCodeFieldNotice !== null)")
  })
})

// ── 어긋남 — 백엔드·폰 형제와 한 벌인가 ────────────────────────────────────
describe('어긋남 — 자릿수는 백엔드에서 왔다', () => {
  /**
   * ★종전 이 시험은 ⟪날숫자 `9`⟫ 를 백엔드 소스에서 셌다★ — 2026-10-16·10-17 에
   * 두 라우트가 그 수에 ★이름★ 을 붙였으므로(`RESET_PHONE_MIN_DIGITS` ·
   * 조각 `ᵈʳᵛ-ʳˢᵗᵖʰˢʰᵖ`·`ᵈʳᵛ-ʳˢᵗᵖʰᶜᶠᵐ`) ★값이 아니라 그 이름을 센다★.
   * ⟪값은 9 그대로다⟫ — 아래 첫 줄이 그것을 못박는다.
   */
  it('★백엔드 두 라우트가 같은 ⟪이름의⟫ 자릿수로 가른다★ `RESET_PHONE_MIN_DIGITS`', () => {
    // 값이 9 다 — 한쪽만 바뀌면 여기서 깨진다
    expect(BACKEND).toContain(`RESET_PHONE_MIN_DIGITS = ${RESET_PHONE_MIN_DIGITS}`)
    // ①요청은 `_reset_phone_fault` 로, ②확인은 그 한 벌 + 제 `if` 로 같은 수를 센다
    expect(BACKEND).toContain('_fault = _reset_phone_fault(username, data.phone)')
    expect(BACKEND).toContain(
      'if user is not None and len(phone_in) >= RESET_PHONE_MIN_DIGITS:',
    )
    const uses = BACKEND.split('RESET_PHONE_MIN_DIGITS').length - 1
    expect(uses).toBeGreaterThanOrEqual(3) // 선언 · `_reset_phone_fault` · confirm
  })

  it('★폰 형제와 같은 값이다★ `PHONE_MIN_DIGITS`', () => {
    expect(PHONE_LIB).toContain(`PHONE_MIN_DIGITS = ${RESET_PHONE_MIN_DIGITS}`)
  })

  it('★폰 형제와 같은 글자다★ 새 어휘 0글자 — 한쪽만 고치면 깨진다', () => {
    expect(PHONE_LIB).toContain(`RESET_PHONE_FAULT = '${RESET_PHONE_FAULT}'`)
  })

  it('★가입 칸의 10 을 들이지 않았다★ 9자리로 박힌 옛 회원이 이 창의 고객이다', () => {
    expect(RESET_PHONE_MIN_DIGITS).toBe(9)
    expect(passwordResetPhoneFieldNotice('021234567')).toBeNull()
  })

  it('★enumeration 방지는 한 줄도 안 건드렸다★ 서버는 여전히 같은 응답을 낸다', () => {
    expect(BACKEND).toContain('_GENERIC_PHONE_REQUEST_MESSAGE')
    expect(MODAL).toContain("setPhoneStage('confirm')")
  })
})
