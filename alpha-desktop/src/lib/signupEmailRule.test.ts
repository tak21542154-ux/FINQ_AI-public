/**
 * signupEmailRule.test.ts — PC 무료체험 가입 창의 이메일 규칙이 서버·폰과
 * «같은 답»을 내는가.
 *
 * ★이 시험이 지키는 것★ 규칙을 여러 곳에 적었다는 사실 자체다. 서버가 문구나
 * 정규식을 바꾸면 화면이 조용히 다른 말을 하게 되므로 서버 소스를 읽어 견준다
 * (폰 `alpha-mobile/src/lib/emailRule.test.ts`와 같은 방식).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  EMAIL_RE,
  EMAIL_MAX_LEN,
  EMAIL_FORMAT_NOTICE,
  EMAIL_TOO_LONG_NOTICE,
  EMAIL_WHY_SIGNUP_NOTICE,
  emailOk,
  emailBlank,
  emailFieldNotice,
} from './signupEmailRule'

const ROOT = join(__dirname, '..', '..', '..')
const guardSrc = readFileSync(
  join(ROOT, 'alpha-backend', 'app', 'services', 'lead_spam_guard.py'),
  'utf-8',
)
const authSrc = readFileSync(
  join(ROOT, 'alpha-backend', 'app', 'services', 'auth_service.py'),
  'utf-8',
)
const modalSrc = readFileSync(
  join(ROOT, 'alpha-desktop', 'src', 'components', 'login', 'TrialSignupModal.tsx'),
  'utf-8',
)

describe('서버와 한 벌인가', () => {
  it('정규식이 서버 EMAIL_RE 와 글자까지 같다', () => {
    const block = guardSrc.slice(
      guardSrc.indexOf('EMAIL_RE = re.compile('),
      guardSrc.indexOf('EMAIL_FORMAT_NOTICE'),
    )
    expect(block).toContain('re.compile(')
    const joined = [...block.matchAll(/r"([^"]*)"/g)].map((x) => x[1]).join('')
    expect(joined.length).toBeGreaterThan(0)
    expect(EMAIL_RE.source).toBe(joined.replace(/\\\\/g, '\\'))
  })

  it('자릿수 상한이 서버 EMAIL_MAX_LEN 과 같다', () => {
    const m = guardSrc.match(/^EMAIL_MAX_LEN = (\d+)$/m)
    expect(m).toBeTruthy()
    expect(EMAIL_MAX_LEN).toBe(Number(m![1]))
  })

  it('자릿수 상한이 User.email 컬럼(String(100))을 넘지 않는다', () => {
    expect(EMAIL_MAX_LEN).toBeLessThanOrEqual(100)
  })

  it('안내 문장이 서버 상수와 글자까지 같다', () => {
    const pick = (name: string) => {
      const m = guardSrc.match(new RegExp(`^${name} = \\(?\\s*"([^"]*)"`, 'm'))
      expect(m, `lead_spam_guard.py 에서 ${name} 을 찾지 못했다`).toBeTruthy()
      return m![1]
    }
    expect(EMAIL_FORMAT_NOTICE).toBe(pick('EMAIL_FORMAT_NOTICE'))

    const t = guardSrc.match(/^EMAIL_TOO_LONG_NOTICE = f"([^"]*)"$/m)
    expect(t).toBeTruthy()
    expect(EMAIL_TOO_LONG_NOTICE).toBe(t![1].replace('{EMAIL_MAX_LEN}', String(EMAIL_MAX_LEN)))

    const w = guardSrc.slice(
      guardSrc.indexOf('EMAIL_WHY_SIGNUP_NOTICE = ('),
      guardSrc.indexOf('def email_ok'),
    )
    expect(w).toContain('EMAIL_WHY_SIGNUP_NOTICE = (')
    const joined = [...w.matchAll(/"([^"]*)"/g)].map((x) => x[1]).join('')
    expect(EMAIL_WHY_SIGNUP_NOTICE).toBe(joined)
  })

  it('★가입 경로가 실제로 «가입용» 이유 줄로 422 를 던진다★', () => {
    expect(authSrc).toContain('why=lead_spam_guard.EMAIL_WHY_SIGNUP_NOTICE')
  })
})

describe('판정이 옳은가', () => {
  it('멀쩡한 주소는 통과한다', () => {
    for (const v of [
      'hong@gmail.com',
      'Hong@Example.co.kr',
      'a@b.io',
      'hong.gil.dong+finq@naver.com',
      'hong_123@my-domain.example.com',
      '  hong@gmail.com  ',
    ]) {
      expect(emailOk(v), `막히면 안 되는 주소: ${v}`).toBe(true)
    }
  })

  it('닿지 않는 글자를 막는다', () => {
    for (const v of [
      'hong@gmail', 'hong@', 'hong@@gmail.com', 'hong @gmail.com', 'hong@gmail.c',
      'hong.gmail.com', '@gmail.com', 'hong@gmail..com', 'hong@-gmail.com',
    ]) {
      expect(emailOk(v), `막혀야 하는 글자: ${v}`).toBe(false)
    }
  })

  it('100자를 넘으면 막는다 (DB 컬럼이 100자다)', () => {
    const long = 'x'.repeat(EMAIL_MAX_LEN - 7) + '@ab.com'
    expect(long.length).toBe(EMAIL_MAX_LEN)
    expect(emailOk(long)).toBe(true)
    expect(emailOk('x' + long)).toBe(false)
  })

  it('★비워 두는 길은 열려 있다 — 선택 칸이다★', () => {
    expect(emailOk('')).toBe(true)
    expect(emailOk('   ')).toBe(true)
    expect(emailBlank('')).toBe(true)
    expect(emailBlank('   ')).toBe(true)
    expect(emailBlank('hong@gmail.com')).toBe(false)
  })
})

describe('화면이 말을 하는가', () => {
  it('★걸리는 값과 적힌 이유가 항상 짝이다★', () => {
    for (const v of ['hong.gmail.com', 'hong@', 'hong@gmail', 'h', 'x'.repeat(200)]) {
      if (!emailOk(v)) {
        expect(emailFieldNotice(v), `말 없이 걸린다: ${v}`).toBeTruthy()
      }
    }
  })

  it('통과하는 값·빈 칸에는 아무 말도 하지 않는다', () => {
    expect(emailFieldNotice('')).toBeNull()
    expect(emailFieldNotice('   ')).toBeNull()
    expect(emailFieldNotice('hong@gmail.com')).toBeNull()
  })

  it('이유 줄이 «비밀번호를 잊은 뒤»를 말한다 — 이 칸의 실제 쓰임새다(§178)', () => {
    expect(EMAIL_WHY_SIGNUP_NOTICE).toContain('비밀번호')
    expect(EMAIL_WHY_SIGNUP_NOTICE).toContain('재설정')
  })
})

describe('가입 화면이 실제로 이 규칙에 물려 있는가', () => {
  it('TrialSignupModal.tsx 가 signupEmailRule 을 부른다', () => {
    expect(modalSrc).toContain('emailFieldNotice')
    expect(modalSrc).toContain("from '../../lib/signupEmailRule'")
  })

  it('누르기 전에 칸 아래에 그린다', () => {
    expect(modalSrc).toContain('emailFieldNotice(email)')
  })

  it('가입 요청에 이메일을 싣는다 — 적었는데 서버에 안 가면 이 칸이 거짓이다', () => {
    expect(modalSrc).toMatch(/email:\s*email\.trim\(\)/)
  })
})
