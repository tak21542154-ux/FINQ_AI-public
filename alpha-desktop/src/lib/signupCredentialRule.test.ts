import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  SIGNUP_PASSWORD_MIN_LENGTH,
  SIGNUP_PASSWORD_SHORT_NOTICE,
  SIGNUP_USERNAME_MIN_LENGTH,
  SIGNUP_USERNAME_SHORT_NOTICE,
  signupPasswordFault,
  signupPasswordFieldNotice,
  signupPasswordLength,
  signupPasswordOk,
  signupUsernameFault,
  signupUsernameFieldNotice,
  signupUsernameLength,
  signupUsernameOk,
} from './signupCredentialRule'

/**
 * PC 「무료체험 가입」 창의 ★아이디·비밀번호 두 칸★ 이 누르기 전에 0글자였다
 * (2026-10-03 · 조각 `ᵈʳᵛ-ˢᵘᵖᶜʳᵈ` — `ᵈʳᵛ-ˢᵘᵖʷᵈᶜᶠᵐ` ㊁ 가 남긴 몫)
 *
 * 이 파일이 재는 것은 넷이다 ::
 *   ⑴ ★순수 판정★ 종전엔 누른 뒤에야 들을 수 있던 두 문장이 칸 아래에 서는가
 *   ⑵ ★화면 배선★ 그 줄이 두 칸 아래에 서고 · [가입하기] 앞문이 같은 한 벌인가
 *   ⑶ ★어긋남★ 자릿수·문장이 서버(`auth.py`)와 글자 그대로 같은가
 *   ⑷ ★안 건드린 것★ 빈 칸의 말 · 서버로 보내는 값 · 이웃 칸 · 폰 쪽 6자
 */

const here = (...p: string[]) => resolve(__dirname, ...p)
const read = (...p: string[]) => readFileSync(here(...p), 'utf-8')

const MODAL = read('..', 'components', 'login', 'TrialSignupModal.tsx')
const BACKEND_AUTH = read(
  '..', '..', '..', 'alpha-backend', 'app', 'api', 'routes', 'auth.py',
)

/* ── ⑴ 순수 판정 ─────────────────────────────────────────────────────── */

describe('아이디 칸 — 종전엔 누른 뒤에만 들을 수 있었다', () => {
  /** 종전 앞문(`username.trim().length < 4`)이 상자에서 막던 그 값들. */
  const TOO_SHORT = ['a', 'ab', 'abc', '홍길동', ' ab ', '  가나  ']

  it.each(TOO_SHORT)('«%s» 는 칸 아래에 한 줄이 선다', (v) => {
    expect(signupUsernameFieldNotice(v)).toBe(SIGNUP_USERNAME_SHORT_NOTICE)
    expect(signupUsernameOk(v)).toBe(false)
  })

  it('창을 막 연 회·비운 회는 0픽셀이다 (아무것도 안 했는데 틀렸다고 말하지 않는다)', () => {
    for (const v of ['', '   ', null, undefined]) {
      expect(signupUsernameFieldNotice(v)).toBeNull()
    }
  })

  it('★빈 회의 앞문은 종전 그대로 막는다★ — 0픽셀이 「통과」를 뜻하지 않는다', () => {
    for (const v of ['', '   ', null, undefined]) {
      expect(signupUsernameFault(v)).toBe(SIGNUP_USERNAME_SHORT_NOTICE)
    }
  })

  it('4자 이상은 종전과 한 글자도 다르지 않게 지나간다', () => {
    for (const v of ['abcd', 'hong1234', '가나다라', ' abcd ']) {
      expect(signupUsernameFieldNotice(v)).toBeNull()
      expect(signupUsernameFault(v)).toBeNull()
      expect(signupUsernameOk(v)).toBe(true)
    }
  })

  it('★서버와 같은 자리에서 센다★ 앞뒤 공백으로 채운 4자는 화면도 서버처럼 막는다', () => {
    expect(signupUsernameLength(' ab ')).toBe(2)
    expect(signupUsernameOk(' ab ')).toBe(false)
  })

  it('경계는 딱 한 글자에서 갈린다', () => {
    const s = (n: number) => 'a'.repeat(n)
    expect(signupUsernameOk(s(SIGNUP_USERNAME_MIN_LENGTH - 1))).toBe(false)
    expect(signupUsernameOk(s(SIGNUP_USERNAME_MIN_LENGTH))).toBe(true)
  })
})

describe('비밀번호 칸 — 가려져 있어 셀 수도 없었다', () => {
  const TOO_SHORT = ['a', 'ab', 'abc', '1', '12', '123']

  it.each(TOO_SHORT)('«%s» 는 칸 아래에 한 줄이 선다', (v) => {
    expect(signupPasswordFieldNotice(v)).toBe(SIGNUP_PASSWORD_SHORT_NOTICE)
    expect(signupPasswordOk(v)).toBe(false)
  })

  it('창을 막 연 회·비운 회는 0픽셀이고, 누르면 종전 그대로 막힌다', () => {
    for (const v of ['', null, undefined]) {
      expect(signupPasswordFieldNotice(v)).toBeNull()
      expect(signupPasswordFault(v)).toBe(SIGNUP_PASSWORD_SHORT_NOTICE)
    }
  })

  it('4자 이상은 종전대로 지나간다', () => {
    for (const v of ['abcd', 'pass1234', '!@#$']) {
      expect(signupPasswordFieldNotice(v)).toBeNull()
      expect(signupPasswordFault(v)).toBeNull()
    }
  })

  it('★여기서는 공백을 털어 내지 않는다★ 서버가 `strip()` 을 0회 하므로 화면도 안 한다', () => {
    expect(signupPasswordLength('    ')).toBe(4)
    expect(signupPasswordOk('    ')).toBe(true)
    expect(signupPasswordFieldNotice('    ')).toBeNull()
    // 「 ab 」 는 네 글자다 — 화면이 털면 서버보다 조여서 이 비밀번호가 화면에서만 막힌다.
    expect(signupPasswordOk(' ab ')).toBe(true)
  })

  it('경계는 딱 한 글자에서 갈린다', () => {
    const s = (n: number) => 'x'.repeat(n)
    expect(signupPasswordOk(s(SIGNUP_PASSWORD_MIN_LENGTH - 1))).toBe(false)
    expect(signupPasswordOk(s(SIGNUP_PASSWORD_MIN_LENGTH))).toBe(true)
  })
})

/* ── ⑵ 화면 배선 ─────────────────────────────────────────────────────── */

describe('TrialSignupModal 배선 — 한 벌이 두 자리를 다 쥐는가', () => {
  it('종전 앞문 두 줄은 창에 0건이다 (★구문★ 으로 센다)', () => {
    expect(MODAL).not.toMatch(/if\s*\(username\.trim\(\)\.length\s*<\s*4\)/)
    expect(MODAL).not.toMatch(/if\s*\(password\.length\s*<\s*4\)/)
  })

  it('[가입하기] 앞문이 그 한 벌을 부른다', () => {
    expect(MODAL).toContain('signupUsernameFault(username)')
    expect(MODAL).toContain('signupPasswordFault(password)')
  })

  it('두 칸 아래에 한 줄씩 그린다 (종전 0곳)', () => {
    expect(MODAL).toContain('signupUsernameFieldNotice(username)')
    expect(MODAL).toContain('signupPasswordFieldNotice(password)')
    expect(MODAL).toContain('{usernameFieldNotice}')
    expect(MODAL).toContain('{passwordFieldNotice}')
  })

  it('네 자리가 모두 한 모듈에서 온다 (잣대를 두 벌로 두지 않는다)', () => {
    const needle = ['..', '..', 'lib', 'signupCredentialRule'].join('/')
    expect(MODAL).toContain(needle)
  })

  it('★색·여백은 이웃 연락처 줄이 쓰는 그 한 벌 그대로다★ (새 색 0개)', () => {
    const line = 'mt-1.5 text-[0.6875rem] text-loss leading-snug'
    // 연락처 한 줄 + 이 조각이 세운 두 줄 = 세 곳이었고, 2026-10-03 조각
    // ᵈʳᵛ-ˢᵘᵖᵛᶜᵈ ㊁ 가 ★인증번호 칸★ 아래에 네 번째 줄을 같은 한 벌로 세웠다.
    // 2026-11-02 — ★이메일 칸★(선택, `lib/signupEmailRule`)이 다섯 번째로
    // 같은 한 벌을 쓴다(형식이 틀렸을 때만 — 빈 칸·통과하는 값은 회색 안내뿐).
    expect(MODAL.split(line).length - 1).toBe(5)
  })
})

/* ── ⑶ 어긋남 — 서버와 글자가 같은가 ───────────────────────────────── */

describe('어긋남 — 새 자릿수·새 문장을 짓지 않았다', () => {
  it('두 문장은 서버 `_trial_signup_core` 의 400 detail 그대로다', () => {
    expect(BACKEND_AUTH).toContain(`"${SIGNUP_USERNAME_SHORT_NOTICE}"`)
    expect(BACKEND_AUTH).toContain(`"${SIGNUP_PASSWORD_SHORT_NOTICE}"`)
  })

  it('두 자릿수는 서버가 거절하는 그 경계다', () => {
    expect(BACKEND_AUTH).toContain(
      `if len((data.username or "").strip()) < ${SIGNUP_USERNAME_MIN_LENGTH}:`,
    )
    expect(BACKEND_AUTH).toContain(
      `if len(data.password or "") < ${SIGNUP_PASSWORD_MIN_LENGTH}:`,
    )
  })

  it('★문장이 자릿수를 말한다 — 둘이 어긋나면 고객에게 거짓을 적는 것이다★', () => {
    expect(SIGNUP_USERNAME_SHORT_NOTICE).toContain(`${SIGNUP_USERNAME_MIN_LENGTH}자 이상`)
    expect(SIGNUP_PASSWORD_SHORT_NOTICE).toContain(`${SIGNUP_PASSWORD_MIN_LENGTH}자 이상`)
  })

  it('★칸의 placeholder 도 같은 자릿수를 말한다★', () => {
    expect(MODAL).toContain(`아이디 입력 (${SIGNUP_USERNAME_MIN_LENGTH}자 이상)`)
    expect(MODAL).toContain(`비밀번호 입력 (${SIGNUP_PASSWORD_MIN_LENGTH}자 이상)`)
  })

  it('★화면이 서버보다 느슨해지면 깨진다★ 서버가 자릿수를 올리면 이 시험이 먼저 빨강이다', () => {
    const m = BACKEND_AUTH.match(/if len\(data\.password or ""\) < (\d+):/)
    expect(m).not.toBeNull()
    expect(SIGNUP_PASSWORD_MIN_LENGTH).toBeGreaterThanOrEqual(Number(m![1]))
  })
})

/* ── ⑷ 안 건드린 것 ─────────────────────────────────────────────────── */

describe('안 건드린 것', () => {
  it('★서버로 보내는 값은 0글자 바뀌지 않았다★', () => {
    expect(MODAL).toContain('username: username.trim(),')
    expect(MODAL).toContain('password,')
  })

  it('평문 토글(눈 아이콘)은 그대로다 — 이 조각이 가림을 바꾸지 않았다', () => {
    expect(MODAL).toContain("type={showPw ? 'text' : 'password'}")
    expect(MODAL).toContain('setShowPw(!showPw)')
  })

  it('이웃 칸의 말은 그대로다 (이름·연락처·약관)', () => {
    expect(MODAL).toContain("setError('이름을 입력해주세요.')")
    expect(MODAL).toContain('signupPhoneFault(phone)')
    expect(MODAL).toContain("setError('개인정보 수집·이용 및 이용약관에 동의해주세요.')")
  })

  it('★폰 가입 창의 6자를 건드리지 않았다★ 통일은 사람이 정할 몫이다', () => {
    const phoneRule = read(
      '..', '..', '..', 'alpha-mobile', 'src', 'lib', 'signupPasswordRule.ts',
    )
    expect(phoneRule).toContain('6')
    expect(SIGNUP_PASSWORD_MIN_LENGTH).toBe(4)
  })
})
