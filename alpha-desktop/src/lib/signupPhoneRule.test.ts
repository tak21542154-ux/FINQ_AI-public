import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  SIGNUP_PHONE_BLANK_FAULT,
  SIGNUP_PHONE_MIN_DIGITS,
  SIGNUP_PHONE_SHORT_NOTICE,
  signupPhoneDigits,
  signupPhoneFault,
  signupPhoneFieldNotice,
  signupPhoneOk,
} from './signupPhoneRule'

/**
 * PC 「무료체험 가입」 창의 연락처 칸이 ★숫자를 0번 셌다★
 * (2026-10-03 · 조각 `ᵈʳᵛ-ˢᵘᵖʰᵈᵍᵗ` ㊂)
 *
 * 이 파일이 재는 것은 넷이다 ::
 *   ⑴ ★순수 판정★ 종전 앞문(`!phone.trim()`)을 지나갔던 토막 번호가 이제 걸리는가
 *   ⑵ ★화면 배선★ 그 줄이 칸 아래에 서고 · 옆 버튼 잠김과 [가입하기] 앞문이 같은 한 벌인가
 *   ⑶ ★어긋남★ 자릿수·문장이 서버(`auth.py`)와 글자 그대로 같은가
 *   ⑷ ★안 건드린 것★ 빈 칸 문장 · 인증 흐름 · 서버로 보내는 값
 */

const here = (...p: string[]) => resolve(__dirname, ...p)
const read = (...p: string[]) => readFileSync(here(...p), 'utf-8')

const MODAL = read('..', 'components', 'login', 'TrialSignupModal.tsx')
const BACKEND_AUTH = read(
  '..', '..', '..', 'alpha-backend', 'app', 'api', 'routes', 'auth.py',
)
const BACKEND_RESET = read(
  '..', '..', '..', 'alpha-backend', 'app', 'api', 'routes', 'password_reset.py',
)

/* ── ⑴ 순수 판정 ─────────────────────────────────────────────────────── */

describe('signupPhoneFieldNotice — 종전 앞문을 지나갔던 토막 번호', () => {
  /**
   * 종전 앞문은 `!phone.trim()` 하나였고, 칸은 `[^0-9-]` 를 털어 낸다.
   * 그래서 이 다섯은 전부 [가입하기] 를 지나 ★계정에 박혔다★.
   */
  const PASSED_BEFORE = ['-', '0', '010', '0101234', '010-123']

  it.each(PASSED_BEFORE)('«%s» 는 이제 서버로 나가지 못한다', (v) => {
    expect(signupPhoneOk(v)).toBe(false)
    expect(signupPhoneFault(v)).not.toBeNull()
  })

  it.each(['0', '010', '0101234', '010-123'])(
    '«%s» 는 칸 아래에 한 줄이 선다',
    (v) => {
      expect(signupPhoneFieldNotice(v)).toBe(SIGNUP_PHONE_SHORT_NOTICE)
    },
  )

  it('빈 칸·창을 막 연 회는 0픽셀이다 (아무것도 안 했는데 틀렸다고 말하지 않는다)', () => {
    expect(signupPhoneFieldNotice('')).toBeNull()
    expect(signupPhoneFieldNotice('   ')).toBeNull()
    expect(signupPhoneFieldNotice(null)).toBeNull()
    expect(signupPhoneFieldNotice(undefined)).toBeNull()
  })

  it('숫자가 0개인 회는 칸 아래가 0픽셀이고 ★종전 토스트★ 가 그 몫을 한다', () => {
    for (const v of ['', '   ', '-', '--', '-   -']) {
      expect(signupPhoneFieldNotice(v)).toBeNull()
      expect(signupPhoneFault(v)).toBe(SIGNUP_PHONE_BLANK_FAULT)
    }
  })

  it('멀쩡한 번호는 0픽셀이고 종전처럼 지나간다 (하이픈을 적든 안 적든)', () => {
    for (const v of ['01012345678', '010-1234-5678', '0101234567']) {
      expect(signupPhoneFieldNotice(v)).toBeNull()
      expect(signupPhoneFault(v)).toBeNull()
      expect(signupPhoneOk(v)).toBe(true)
    }
  })

  it('★새로 막히는 것은 자릿수 하나다★ 011·016 같은 옛 번호도 종전대로 지나간다', () => {
    for (const v of ['0111234567', '016-123-4567', '0311234567']) {
      expect(signupPhoneOk(v)).toBe(true)
      expect(signupPhoneFault(v)).toBeNull()
    }
  })

  it('경계는 딱 한 자리에서 갈린다', () => {
    const d = (n: number) => '0'.repeat(n)
    expect(signupPhoneOk(d(SIGNUP_PHONE_MIN_DIGITS - 1))).toBe(false)
    expect(signupPhoneOk(d(SIGNUP_PHONE_MIN_DIGITS))).toBe(true)
    expect(signupPhoneOk(d(SIGNUP_PHONE_MIN_DIGITS + 1))).toBe(true)
  })

  it('signupPhoneDigits 는 숫자만 남긴다', () => {
    expect(signupPhoneDigits('010-1234-5678')).toBe('01012345678')
    expect(signupPhoneDigits(' 010 1234 5678 ')).toBe('01012345678')
    expect(signupPhoneDigits(null)).toBe('')
  })
})

/* ── ⑵ 화면 배선 ─────────────────────────────────────────────────────── */

describe('TrialSignupModal 배선 — 한 벌이 세 자리를 다 쥐는가', () => {
  it('종전 앞문 한 줄은 창에 0건이다 (머리말이 그 글자를 인용하므로 ★구문★ 으로 센다)', () => {
    expect(MODAL).not.toMatch(/if\s*\(!phone\.trim\(\)\)/)
  })

  it('[가입하기] 앞문이 그 한 벌을 부른다', () => {
    expect(MODAL).toContain('signupPhoneFault(phone)')
  })

  it('칸 아래 한 줄을 그린다', () => {
    expect(MODAL).toContain('signupPhoneFieldNotice(phone)')
    expect(MODAL).toContain('{phoneFieldNotice}')
  })

  it('★옆 버튼 잠김도 같은 한 벌이다★ 자릿수가 JSX 에 숫자로 박혀 있지 않다', () => {
    expect(MODAL).toContain('!signupPhoneOk(phone)')
    expect(MODAL).not.toContain("phone.replace(/[^0-9]/g, '').length < 10")
  })

  it('세 자리가 모두 한 모듈에서 온다 (잣대를 두 벌로 두지 않는다)', () => {
    const imported = ['signupPhoneFault', 'signupPhoneFieldNotice', 'signupPhoneOk']
    const needle = ['..', '..', 'lib', 'signupPhoneRule'].join('/')
    expect(MODAL).toContain(needle)
    for (const name of imported) expect(MODAL).toContain(name)
  })
})

/* ── ⑶ 어긋남 — 서버와 글자가 같은가 ───────────────────────────────── */

describe('어긋남 — 새 자릿수·새 문장을 짓지 않았다', () => {
  // ★2026-10-16 — 서버가 이 둘을 ⟪상수 한 벌⟫ 로 묶었다(`d8aea987c` · 조각 `ᵈʳᵛ-ˢᵘᵖʰᵈᵍᵗ ㊄`)★
  //   종전 이 세 시험은 `auth.py` 의 ⟪리터럴⟫ 을 집어 세고 있었는데, 그 라우트가
  //   `_PHONE_INVALID_DETAIL`·`_PHONE_MIN_DIGITS` 를 부르게 바뀌면서 ★셋 다 빨강★ 이 됐다
  //   (그 회차는 백엔드만 돌려 이 빨강을 못 봤다). ★뜻은 한 글자도 바꾸지 않는다★ —
  //   「글자·자릿수를 화면이 지어내지 않았다」 를 ★그 상수 자리에서★ 센다.
  it('문장은 서버 `phone-verify/request` 의 400 detail 그대로다', () => {
    expect(BACKEND_AUTH).toContain(`_PHONE_INVALID_DETAIL = "${SIGNUP_PHONE_SHORT_NOTICE}"`)
    expect(BACKEND_AUTH).toContain('detail=_PHONE_INVALID_DETAIL')
  })

  it('자릿수는 서버가 거절하는 그 경계다', () => {
    expect(BACKEND_AUTH).toContain(`_PHONE_MIN_DIGITS = ${SIGNUP_PHONE_MIN_DIGITS}`)
    expect(BACKEND_AUTH).toContain('if len(phone) < _PHONE_MIN_DIGITS:')
  })

  it('★가입 경로의 서버도 이제 같은 자릿수를 센다★ — 두 벌이 되지 않게 못박는다', () => {
    // 종전 이 시험은 ⟪가입은 「숫자 한 글자」 면 지나간다⟫ 를 못박아 ★이 앞문이 필요한
    // 까닭★ 으로 삼았다. 그 구멍은 닫혔다(`d8aea987c`) — ★이제는 그 반대를 센다★:
    // 같은 상수가 ⟪가입·인증 발송⟫ 두 자리를 함께 쥐고 있어야 하고, 종전 한 글자
    // 검사는 한 줄도 남아 있지 않아야 한다. (화면 앞문은 여전히 필요하다 — 고객에게
    // ★누르기 전에★ 말하는 자리는 서버가 아니라 이 창이다.)
    expect(BACKEND_AUTH).not.toContain(String.raw`re.sub(r"\D", "", data.phone`)
    expect(BACKEND_AUTH).toContain('if len(_phone_digits) < _PHONE_MIN_DIGITS:')
    const uses = BACKEND_AUTH.split('_PHONE_MIN_DIGITS').length - 1
    expect(uses).toBeGreaterThanOrEqual(3)
  })

  it('★SMS 재설정은 9자리 미만을 아예 안 받는다★ — 토막 번호의 복구 경로가 0개인 까닭', () => {
    expect(BACKEND_RESET).toContain('len(phone_in) >= 9')
  })
})

/* ── ⑷ 안 건드린 것 ─────────────────────────────────────────────────── */

describe('안 건드린 것', () => {
  it('빈 칸 문장은 종전 글자 그대로다 (0글자 바뀜)', () => {
    expect(SIGNUP_PHONE_BLANK_FAULT).toBe('연락처를 입력해주세요.')
  })

  it('인증 발송·확인 흐름은 그대로다 (요청에 숫자만 턴 값을 보낸다)', () => {
    expect(MODAL).toContain("requestPhoneVerify(phone.replace(/[^0-9]/g, ''))")
    expect(MODAL).toContain("confirmPhoneVerify(phone.replace(/[^0-9]/g, ''), otpCode)")
  })

  it('★서버로 보내는 값은 0글자 바뀌지 않았다★', () => {
    expect(MODAL).toContain('phone: phone.trim(),')
  })

  it('번호를 고치면 인증이 초기화되는 것도 그대로다', () => {
    expect(MODAL).toContain('setPhoneVerified(false); setCodeSent(false)')
  })
})
