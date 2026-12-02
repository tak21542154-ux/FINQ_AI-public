/**
 * PC 「비밀번호 재설정」 › 이메일 탭이 ★누르기 전에★ 거절을 말하는지 —
 * 순수 + 배선 + ★어긋남★ 시험 (2026-10-03 · 조각 ᵈʳᵛ-ᵖʷʳᵉᵐʳᵘˡᵉ)
 *
 * ★배선도 같이 재는 까닭★ 순수 함수만 재면 화면이 그 함수를 ★안 부르기만 해도★
 * 전부 초록인 채로 고객 화면이 종전(제 정규식 · 길이 0번 · 영영 오지 않는 메일을
 * 기다리는 코드 칸)으로 되돌아간다.
 *
 * ★어긋남을 재는 까닭★ 이 창의 잣대는 ★제품 한 벌★(`emailRule` → 백엔드
 * `lead_spam_guard`)에 매여 있어야 한다. 사본을 하나 더 두지 않았다는 것을
 * ⟪종전 정규식이 이 저장소에서 사라졌는가⟫ 로 센다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { EMAIL_MAX_LEN, EMAIL_FORMAT_NOTICE, EMAIL_TOO_LONG_NOTICE, emailOk } from './emailRule'
import {
  RESET_EMAIL_WHY_NOTICE,
  RESET_EMAIL_BLANK_FAULT,
  passwordResetEmailFieldNotice,
  passwordResetEmailFault,
} from './passwordResetEmailRule'

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf-8')
/** 주석을 뺀 본문 — 머리말이 근거로 상수·종전 코드를 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/^\s*\/\/.*$/gm, '')

const MODAL = '../components/login/PasswordResetModal.tsx'

// ── 순수 ────────────────────────────────────────────────────────────────────
describe('passwordResetEmailFieldNotice — 누르기 전에 적을 한 줄', () => {
  it('★종전 정규식이 통과시키던 넷을 이제 적는다★ (그 넷이 「보냈습니다」까지 갔다)', () => {
    for (const v of ['hong@gmail..com', 'hong@gmail.c', 'hong@gmail.c0m', 'hong@-gmail.com']) {
      const note = passwordResetEmailFieldNotice(v)
      expect(note, v).toBe(`${EMAIL_FORMAT_NOTICE} ${RESET_EMAIL_WHY_NOTICE}`)
    }
  })

  it('★100자를 넘으면 자릿수를 적는다★ — `users.email` 이 `String(100)` 이라 ★반드시 못 찾는다★', () => {
    const long = 'a'.repeat(EMAIL_MAX_LEN - 9) + '@gmail.com' // 101자
    expect(long.length).toBe(EMAIL_MAX_LEN + 1)
    expect(passwordResetEmailFieldNotice(long)).toBe(
      `${EMAIL_TOO_LONG_NOTICE} ${RESET_EMAIL_WHY_NOTICE}`,
    )
    // 꼭 100자는 ★0픽셀★ 이다 — 저장될 수 있는 주소다
    expect(passwordResetEmailFieldNotice('a'.repeat(EMAIL_MAX_LEN - 10) + '@gmail.com')).toBe(null)
  })

  it('멀쩡한 주소는 ★0픽셀★ 이다', () => {
    for (const v of ['hong@gmail.com', 'a.b+c@sub.example.co.kr', 'HONG@Gmail.COM']) {
      expect(passwordResetEmailFieldNotice(v), v).toBe(null)
    }
  })

  it('★창을 연 순간엔 0픽셀★ 비워 둔 회·공백만 친 회는 한 글자도 없다', () => {
    expect(passwordResetEmailFieldNotice('')).toBe(null)
    expect(passwordResetEmailFieldNotice('   ')).toBe(null)
  })

  it('앞뒤 공백은 턴 뒤에 본다 — 서버도 턴 값으로 찾는다(`resolve_user_by_email`)', () => {
    expect(passwordResetEmailFieldNotice('  hong@gmail.com  ')).toBe(null)
  })

  it('★자리채움 주소(`.local`)를 막지 않는다★ — 제 계정에 박혀 있는 주소다', () => {
    for (const v of [
      'u1@payment.alpha.local',
      'u1@trial.alpha-system.local',
      'u1@homepage.local',
      'u1@migrated.finq.local',
    ]) {
      expect(passwordResetEmailFieldNotice(v), v).toBe(null)
    }
  })

  it('★오타 도메인은 지어내서 막지 않는다(§178)★ `gmail.con` 은 0픽셀이다', () => {
    expect(passwordResetEmailFieldNotice('hong@gmail.con')).toBe(null)
  })

  it('판정은 ★제품 한 벌★ 과 어긋나지 않는다 — `emailOk` 가 참인 회는 언제나 `null`', () => {
    for (const v of [
      'hong@gmail.com', 'hong@gmail..com', 'hong@gmail.c', 'hong@-gmail.com',
      'u1@payment.alpha.local', '  hong@gmail.com  ', 'a'.repeat(95) + '@gmail.com',
    ]) {
      expect(passwordResetEmailFieldNotice(v) === null, v).toBe(emailOk(v))
    }
  })
})

describe('passwordResetEmailFault — 눌렀을 때 막을 것', () => {
  it('★비워 둔 회의 글자는 종전 그대로다★ (0글자 바뀜)', () => {
    expect(passwordResetEmailFault('')).toBe(RESET_EMAIL_BLANK_FAULT)
    expect(passwordResetEmailFault('   ')).toBe(RESET_EMAIL_BLANK_FAULT)
    expect(RESET_EMAIL_BLANK_FAULT).toBe('올바른 이메일 주소를 입력해주세요.')
  })

  it('★칸 아래 줄과 같은 하나다★ 막히는 회의 글자가 둘로 갈리지 않는다', () => {
    for (const v of ['hong@gmail..com', 'hong@gmail.c', 'a'.repeat(95) + '@gmail.com']) {
      expect(passwordResetEmailFault(v), v).toBe(passwordResetEmailFieldNotice(v))
    }
  })

  it('멀쩡한 주소는 막지 않는다', () => {
    expect(passwordResetEmailFault('hong@gmail.com')).toBe(null)
  })
})

// ── 배선 ────────────────────────────────────────────────────────────────────
describe('배선 — 화면이 그 한 벌을 실제로 부른다', () => {
  const src = read(MODAL)
  const src2 = body(src)

  it('★종전 제 정규식이 이 창에서 사라졌다★ (사본을 하나 더 두지 않았다)', () => {
    expect(src2).not.toContain('emailLooksValid')
    expect(src2).not.toContain('[^\s@]+@[^\s@]+')
  })

  it('두 함수를 ' + 'import' + ' 한다', () => {
    expect(src).toContain('passwordResetEmailFieldNotice')
    expect(src).toContain('passwordResetEmailFault')
    expect(src2).toContain('lib/passwordResetEmailRule')
  })

  it('★칸 아래에 그 줄을 그린다★ — 안 그리면 고객은 왜 잠겼는지 모른다', () => {
    expect(src2).toContain('{emailFieldNotice && (')
    expect(src2).toContain('{emailFieldNotice}</p>')
  })

  it('★단추를 잠근다★ — 그리고 ★저장 앞문이 한 번 더 본다★', () => {
    expect(src2).toContain("submitButton('재설정 코드 받기', emailFieldNotice !== null)")
    expect(src2).toContain('passwordResetEmailFault(email)')
  })

  it('★이메일 줄이 다른 칸의 잠금에 섞여 들지 않았다★ — `blocked` 기본값은 여전히 거짓이다', () => {
    expect(src2).toContain('blocked = false')
    // ★이메일② 는 2026-10-03(조각 ᵈʳᵛ-ᵖʷʳᶜᵈʳᵘˡᵉ)부터 ★코드 칸의 제 줄★ 로 잠긴다★ —
    //   그래서 종전의 「인자를 안 받는 「비밀번호 재설정」 이 둘」 은 ★이 회차부터
    //   거짓★ 이다(§178). 남은 하나가 휴대폰② 이고, 그 자리는
    //   `passwordResetCodeRule.test.ts` 가 지킨다. 여기서 세는 것은 ⟪이메일 주소 줄이
    //   코드 칸·휴대폰 칸의 잠금으로 새지 않았는가⟫ 뿐이다.
    expect(src2).not.toContain("submitButton('비밀번호 재설정', emailFieldNotice")
    // ★휴대폰 ①단계는 2026-10-03(조각 ᵈʳᵛ-ᵖʷʳᵖʰⁿʳᵘˡᵉ)부터 ★제 줄★ 로 잠긴다★ —
    //   이 조각(이메일 탭)이 그 칸을 건드렸다는 뜻이 아니다. 그 자리는
    //   `passwordResetPhoneRule.test.ts` 가 지킨다. 여기서는 ⟪이메일 줄이 그 칸의
    //   잠금에 섞여 들지 않았는가⟫ 만 센다.
    expect(src2).toContain("submitButton('인증번호 받기', phoneFieldNotice !== null)")
    expect(src2).not.toContain("submitButton('인증번호 받기', emailFieldNotice")
  })

  it('★enumeration 방지는 한 줄도 안 건드렸다★ 같은 응답·같은 안내·같은 단계 넘김', () => {
    expect(src2).toContain("setEmailStage('confirm')")
    expect(src2).toContain('등록된 이메일이면 재설정 코드를 보냈습니다. 메일함을 확인해주세요.')
  })

  it('★확정 경로는 여전히 0줄 바뀜이다★ 서버로 보내는 값이 같다', () => {
    expect(src2).toContain('confirmPasswordReset(email.trim(), code.trim(), newPassword)')
    // ★「이메일로 받은 코드를 입력해주세요.」 가 이 파일에 없는 것이 맞다★ 그 글자는
    //   2026-10-03(조각 ᵈʳᵛ-ᵖʷʳᶜᵈʳᵘˡᵉ)부터 한 벌이 쥔다
    //   (`passwordResetCodeRule.RESET_CODE_BLANK_FAULT` · 0글자 바뀜). 그 자리를
    //   지키는 시험은 `passwordResetCodeRule.test.ts` 로 옮겼다.
    expect(read('./passwordResetCodeRule.ts')).toContain('이메일로 받은 코드를 입력해주세요.')
  })
})

// ── 어긋남 ──────────────────────────────────────────────────────────────────
describe('어긋남 — 제품 한 벌에 못질한다', () => {
  it('첫 문장 둘은 ★`emailRule` 의 그 상수★ 다 — 사본 0개', () => {
    const rule = read('./passwordResetEmailRule.ts')
    expect(body(rule)).not.toContain('이메일 주소를 example@email.com 형식으로')
    expect(body(rule)).not.toContain('자까지 적을 수 있습니다')
    expect(body(rule)).toContain('EMAIL_FORMAT_NOTICE')
    expect(body(rule)).toContain('EMAIL_TOO_LONG_NOTICE')
  })

  it('★자릿수도 한 벌에서 온다★ 숫자 100 을 제 손으로 적지 않았다', () => {
    expect(body(read('./passwordResetEmailRule.ts'))).not.toMatch(/\b100\b/)
    expect(EMAIL_MAX_LEN).toBe(100)
  })

  it('★둘째 문장은 가입·변경의 그것과 일부러 다르다★ — 여기선 아이디 안내 메일이 가지 않는다', () => {
    expect(RESET_EMAIL_WHY_NOTICE).not.toContain('아이디 안내')
    expect(RESET_EMAIL_WHY_NOTICE).toContain('재설정 코드')
  })
})
