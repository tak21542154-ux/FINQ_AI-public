/**
 * PC 「👤 마이페이지」 › 「이메일 변경」 이 ★누르기 전에★ 거절을 말하는지 —
 * 순수 + 배선 + ★어긋남★ 시험 (2026-10-03 · 조각 ᵈʳᵛ-ᵉᵐᶜʰᵐʸᵖᵃᵍᵉ)
 *
 * ★배선도 같이 재는 까닭★ 순수 함수만 재면 화면이 그 함수를 ★안 부르기만 해도★
 * 전부 초록인 채로 고객 화면이 종전(0글자 · 서버 왕복)으로 되돌아간다.
 *
 * ★어긋남을 재는 까닭★ 이 줄은 ★서버 한 벌★ 에 매여 있다 — 백엔드가 자릿수·정규식·
 * 문장을 고치면 PC 만 거짓을 말하게 된다. 그래서 백엔드 파일과 형제 두 벌(폰·웹)을
 * 읽어 세어 둔다. ★사본이 아니라 못질이다.★
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  EMAIL_MAX_LEN,
  EMAIL_RE,
  EMAIL_FORMAT_NOTICE,
  EMAIL_TOO_LONG_NOTICE,
  EMAIL_WHY_NOTICE,
  emailBlank,
  emailOk,
  emailChangeFieldNotice,
} from './emailRule'

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf-8')
/** 주석을 뺀 본문 — 머리말이 근거로 상수를 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/^\s*\/\/.*$/gm, '')

describe('emailOk — 서버 `email_ok` 와 같은 답을 낸다', () => {
  it('멀쩡한 주소는 통과한다', () => {
    for (const v of ['hong@gmail.com', 'a.b+c@sub.example.co.kr', 'HONG@Gmail.COM']) {
      expect(emailOk(v)).toBe(true)
    }
  })

  it('★종전 정규식이 통과시키던 넷을 거절한다★ (조각 ᵈʳᵛ-ᵉᵐᶜʰᵍʳᵘˡᵉ 가 센 그 넷)', () => {
    for (const v of ['hong@gmail..com', 'hong@gmail.c', 'hong@-gmail.com', 'hong@gmail-.com']) {
      expect(emailOk(v)).toBe(false)
    }
  })

  it('★100자를 넘으면 거절한다★ — 넘으면 DB 가 터져 「서버 오류」가 됐다', () => {
    const long = 'a'.repeat(EMAIL_MAX_LEN - 9) + '@gmail.com' // 101자
    expect(long.length).toBe(EMAIL_MAX_LEN + 1)
    expect(emailOk(long)).toBe(false)
    expect(emailOk('a'.repeat(EMAIL_MAX_LEN - 10) + '@gmail.com')).toBe(true) // 꼭 100자
  })

  it('빈 값·공백만은 ★통과하지 않는다★ — 이 라우트에는 «선택 칸» 갈림이 0곳이다', () => {
    expect(emailOk('')).toBe(false)
    expect(emailOk('   ')).toBe(false)
  })

  it('앞뒤 공백은 턴 뒤에 본다 — 서버도 턴 값을 저장한다', () => {
    expect(emailOk('  hong@gmail.com  ')).toBe(true)
  })

  it('★오타 도메인은 지어내서 막지 않는다(§178)★ `gmail.con` 은 통과한다', () => {
    expect(emailOk('hong@gmail.con')).toBe(true)
  })

  it('★자리채움 주소(`.local`)를 막지 않는다★ — 그것을 고치러 온 고객의 칸에 들어 있는 값이다', () => {
    for (const v of [
      'u1@payment.alpha.local',
      'u1@trial.alpha-system.local',
      'u1@homepage.local',
      'u1@migrated.finq.local',
    ]) {
      expect(emailOk(v)).toBe(true)
    }
  })

  it('emailBlank 은 공백만 친 회도 «안 적은 것» 으로 본다', () => {
    expect(emailBlank('')).toBe(true)
    expect(emailBlank('   ')).toBe(true)
    expect(emailBlank(' a ')).toBe(false)
  })
})

describe('emailChangeFieldNotice — 걸리는 값과 적힌 이유가 항상 짝이다', () => {
  it('비워 둔 회는 ★0글자★ — 종전 토스트(「변경할 이메일을 입력하세요」)의 몫이다', () => {
    expect(emailChangeFieldNotice('')).toBeNull()
    expect(emailChangeFieldNotice('   ')).toBeNull()
  })

  it('멀쩡한 주소는 ★0글자★ 다', () => {
    expect(emailChangeFieldNotice('hong@gmail.com')).toBeNull()
    expect(emailChangeFieldNotice('u1@payment.alpha.local')).toBeNull()
  })

  it('형식이 틀린 회는 ★형식 문장 + 왜 쓰는지★ 를 적는다', () => {
    expect(emailChangeFieldNotice('hong@gmail..com')).toBe(
      `${EMAIL_FORMAT_NOTICE} ${EMAIL_WHY_NOTICE}`,
    )
  })

  it('★100자를 넘는 회는 «길다» 고 적는다★ — 형식 문장이 아니다', () => {
    const long = 'a'.repeat(EMAIL_MAX_LEN - 9) + '@gmail.com'
    expect(emailChangeFieldNotice(long)).toBe(`${EMAIL_TOO_LONG_NOTICE} ${EMAIL_WHY_NOTICE}`)
    expect(emailChangeFieldNotice(long)).not.toContain(EMAIL_FORMAT_NOTICE)
  })

  it('★길고 형식도 틀린 회는 «길다» 가 이긴다★ — 서버의 `too_long` 분기와 같은 순서다', () => {
    const long = 'a'.repeat(EMAIL_MAX_LEN + 5) // `@` 조차 없다
    expect(emailChangeFieldNotice(long)).toContain(EMAIL_TOO_LONG_NOTICE)
  })

  it('★폰 가입 화면의 둘째 문장을 쓰지 않는다★ 이 라우트는 `EMAIL_WHY_NOTICE` 를 싣는다', () => {
    const t = emailChangeFieldNotice('hong@gmail.c') || ''
    expect(t).not.toContain('나중에 비밀번호를 잊으셨을 때')
    expect(t).toContain('아이디 안내 메일')
  })
})

describe('배선 — PC 「마이페이지」가 그 한 벌을 실제로 부른다', () => {
  const modal = () => body(read('../components/modals/MyPageModal.tsx'))

  it('MyPageModal 은 `emailChangeFieldNotice` 를 import 한다', () => {
    // ★문자열을 쪼개 적는다★ `scripts/check_tracked_imports.py` 가 문자열 리터럴 안의
    //   `from '…'` 을 ★진짜 import★ 로 세어 게이트를 빨갛게 만든다(BACKLOG `ᵍᵃᵗᵉ-ᶜᵏ²`).
    expect(modal()).toContain(`from '../../lib/${'emailRule'}'`)
  })

  it('판정은 ★칸에 적힌 값★ 으로 한다 — 제 손으로 다시 정규식을 들지 않는다', () => {
    const m = modal()
    expect(m).toContain('emailChangeFieldNotice(email)')
    expect(m).not.toContain('[^@\\s]+@')
  })

  it('★단추가 그 답으로 잠긴다★ (종전엔 저장 중·못 읽은 회만 잠겼다)', () => {
    expect(modal()).toContain('emailNotice !== null')
  })

  it('★저장 앞문이 한 번 더 본다★ 잠금이 풀리는 길이 늘어도 조용히 나가지 않는다', () => {
    const m = modal()
    expect(m).toContain('if (emailNotice) { toastError(emailNotice); return }')
    // 종전 토스트는 그대로 — 빈 값·같은 주소는 여전히 그 말이다(같은 말을 두 번 하지 않는다).
    expect(m).toContain("toastInfo('변경할 이메일을 입력하세요')")
  })

  it('그 줄은 ★값이 있을 때만★ 그린다 — 창을 연 순간엔 0픽셀이다', () => {
    expect(modal()).toContain('{emailNotice && (')
    expect(modal()).toContain('{emailNotice}')
  })

  it('★칸 아래다★ 입력칸·단추 묶음보다 뒤에 그린다', () => {
    const m = modal()
    expect(m.indexOf('emailNotice !== null')).toBeLessThan(m.indexOf('{emailNotice && ('))
  })
})

describe('어긋남 — 서버 한 벌과 글자까지 같은가', () => {
  const guard = () => read('../../../alpha-backend/app/services/lead_spam_guard.py')
  const route = () => read('../../../alpha-backend/app/api/routes/auth.py')

  it('★자릿수가 같다★ 서버 `EMAIL_MAX_LEN` 을 읽어 견준다', () => {
    const m = guard().match(/^EMAIL_MAX_LEN\s*=\s*(\d+)/m)
    expect(m).not.toBeNull()
    expect(Number((m as RegExpMatchArray)[1])).toBe(EMAIL_MAX_LEN)
  })

  it('★정규식이 같다★ 서버 `EMAIL_RE` 조각을 이어 붙여 견준다', () => {
    const m = guard().match(/^EMAIL_RE = re\.compile\(([\s\S]*?)\n\)/m)
    expect(m).not.toBeNull()
    const pattern = [...(m as RegExpMatchArray)[1].matchAll(/r"([^"]*)"/g)]
      .map((x) => x[1])
      .join('')
    expect(pattern.length).toBeGreaterThan(0)
    expect(EMAIL_RE.source).toBe(pattern)
  })

  it('★거절 문장 셋이 같다★ 화면이 적는 말과 토스트가 같은 글자다', () => {
    const g = guard()
    expect(g).toContain(`EMAIL_FORMAT_NOTICE = "${EMAIL_FORMAT_NOTICE}"`)
    expect(EMAIL_TOO_LONG_NOTICE).toBe(`이메일 주소는 ${EMAIL_MAX_LEN}자까지 적을 수 있습니다.`)
    expect(g).toContain('EMAIL_TOO_LONG_NOTICE = f"이메일 주소는 {EMAIL_MAX_LEN}자까지 적을 수 있습니다."')
    // 둘째 문장은 여러 줄로 적혀 있어 줄바꿈·들여쓰기를 턴 뒤에 견준다.
    expect(g.replace(/\s+/g, ' ')).toContain(EMAIL_WHY_NOTICE)
  })

  it('★이 라우트가 그 한 벌을 부른다★ — 제 정규식으로 되돌아가면 깨진다', () => {
    const r = route()
    expect(r).toContain('lead_spam_guard.email_ok(email)')
    expect(r).toContain('lead_spam_guard.EMAIL_TOO_LONG_NOTICE')
    expect(r).toContain('lead_spam_guard.EMAIL_FORMAT_NOTICE')
  })

  it('★이 라우트의 둘째 문장은 `EMAIL_WHY_NOTICE` 다★ (가입용이 아니다)', () => {
    const chunk = route().split('lead_spam_guard.email_ok(email)')[1].slice(0, 900)
    expect(chunk).toContain('lead_spam_guard.EMAIL_WHY_NOTICE')
    expect(chunk).not.toContain('EMAIL_WHY_SIGNUP_NOTICE')
  })

  it('★상태코드는 400 이다★ 422 로 갈리면 PC 가 읽는 모양이 달라진다', () => {
    const chunk = route().split('lead_spam_guard.email_ok(email)')[1].slice(0, 900)
    expect(chunk).toContain('status_code=400')
  })
})

describe('어긋남 — 형제 두 벌(폰·웹)과 규칙이 한 벌인가', () => {
  const siblings = [
    '../../../alpha-mobile/src/lib/emailRule.ts',
    '../../../alpha-web-trading/src/lib/emailRule.ts',
  ]

  it('★세 벌의 정규식이 글자까지 같다★', () => {
    for (const p of siblings) {
      const m = body(read(p)).match(/EMAIL_RE\s*=\s*(\/[^\n]*\/)/)
      expect(m, p).not.toBeNull()
      expect((m as RegExpMatchArray)[1], p).toBe(`/${EMAIL_RE.source}/`)
    }
  })

  it('★세 벌의 자릿수가 같다★', () => {
    for (const p of siblings) {
      const m = body(read(p)).match(/EMAIL_MAX_LEN\s*=\s*(\d+)/)
      expect(m, p).not.toBeNull()
      expect(Number((m as RegExpMatchArray)[1]), p).toBe(EMAIL_MAX_LEN)
    }
  })

  it('★형식 문장이 같다★', () => {
    for (const p of siblings) {
      expect(body(read(p)), p).toContain(EMAIL_FORMAT_NOTICE)
    }
  })

  it('★PC 는 빈 값을 통과시키지 않는다 — 형제와 일부러 다르다★ 그쪽 칸은 선택이다', () => {
    // 형제 두 벌의 `emailOk` 는 빈 값에 `return true` 가 있다(선택 칸).
    for (const p of siblings) {
      expect(body(read(p)), p).toMatch(/v\.length === 0\) return true/)
    }
    expect(emailOk('')).toBe(false)
  })
})
