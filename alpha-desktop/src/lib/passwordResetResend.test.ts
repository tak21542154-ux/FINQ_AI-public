/**
 * PC 「비밀번호 재설정」 › ★이메일② 제자리 재전송★ — 순수 + 배선 + ★어긋남★ 시험
 * (2026-10-03 · 조각 ᵈʳᵛ-ᵖʷʳᶜᵈʳˢⁿᵈ)
 *
 * ★배선도 같이 재는 까닭★ 순수 함수만 재면 화면이 손잡이를 ★안 그리기만 해도★ 전부
 * 초록인 채로 이메일② 가 종전(재전송 0개)으로 돌아간다. 그 돌아간 화면에서 다섯이
 * 차서 429 로 막힌 고객은 ⟪코드를 다시 요청해주세요⟫ 라는 말만 듣고 그 말이 가리키는
 * 손잡이를 0개 보게 된다.
 *
 * ★어긋남을 재는 까닭★ ⑴ 쿨다운 `60` 은 형제 휴대폰 갈래의 숫자여야 한다(한 창에서
 * 두 손잡이가 다른 속도로 풀리면 고객이 그 차이를 물을 자리가 없다) ⑵ 「재설정 코드」
 * 는 이 탭이 이미 쓰는 말이어야 한다(새 어휘 0단어) ⑶ `reset-request` 가
 * `reset_attempts` 를 0 으로 되돌린다는 ★이 조각의 전제★ 가 백엔드에 실제로 있어야
 * 한다 — 그것이 사라지면 이 손잡이는 ⟪막힌 고객을 푸는 길⟫ 이 아니게 된다(§178).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  RESET_RESEND_COOLDOWN_SEC,
  SMS_RESEND_NOUN,
  RESET_CODE_RESEND_NOUN,
  resendLabel,
  smsResendLabel,
  resetCodeResendLabel,
  resendReady,
} from './passwordResetResend'
import { RESET_CODE_LEN } from './passwordResetCodeRule'

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf-8')
/** 주석을 뺀 본문 — 머리말이 근거로 종전 코드를 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/^\s*\/\/.*$/gm, '')

const MODAL_SRC = read('../components/login/PasswordResetModal.tsx')
const MODAL = body(MODAL_SRC)
const BACKEND = read('../../../alpha-backend/app/api/routes/password_reset.py')
const CODE_RULE = read('./passwordResetCodeRule.ts')

/** 이메일 확정 단계 JSX — 「이메일을 다시 입력할게요」 손잡이로 끝나는 그 폼이다. */
const EMAIL_CONFIRM = (() => {
  const end = MODAL.indexOf('이메일을 다시 입력할게요')
  const start = MODAL.lastIndexOf('handleConfirm', end)
  expect(start, '이메일② 폼을 찾지 못했다').toBeGreaterThan(0)
  return MODAL.slice(start, end)
})()

/** 휴대폰 확정 단계 JSX — 「아이디·휴대폰 번호를 다시 입력할게요」 로 끝나는 폼이다. */
const PHONE_CONFIRM = (() => {
  const end = MODAL.indexOf('아이디·휴대폰 번호를 다시 입력할게요')
  const start = MODAL.lastIndexOf('handlePhoneConfirm', end)
  expect(start, '휴대폰② 폼을 찾지 못했다').toBeGreaterThan(0)
  return MODAL.slice(start, end)
})()

// ── 순수 ────────────────────────────────────────────────────────────────────
describe('resendLabel — 손잡이에 적을 글자', () => {
  it('★남은 시간을 지어내지 않는다★ 0 이하면 「바로 누를 수 있다」고만 말한다', () => {
    for (const s of [0, -1, -60, -0.4]) {
      expect(resetCodeResendLabel(s), String(s)).toBe('재설정 코드 재전송')
      expect(smsResendLabel(s), String(s)).toBe('인증번호 재전송')
    }
  })

  it('★숫자가 아닌 회도 잠그지 않는다★ NaN·Infinity 는 0 으로 읽는다', () => {
    for (const s of [NaN, Infinity, -Infinity]) {
      expect(resetCodeResendLabel(s)).toBe('재설정 코드 재전송')
    }
  })

  it('남은 초를 적는다 — ★올림★ 이다(0.2초 남았는데 「0초 후」라 적으면 거짓이다)', () => {
    expect(resetCodeResendLabel(60)).toBe('재설정 코드 재전송 (60초 후 가능)')
    expect(resetCodeResendLabel(1)).toBe('재설정 코드 재전송 (1초 후 가능)')
    expect(resetCodeResendLabel(0.2)).toBe('재설정 코드 재전송 (1초 후 가능)')
    expect(resetCodeResendLabel(59.4)).toBe('재설정 코드 재전송 (60초 후 가능)')
  })

  it('두 갈래는 ★낱말 하나만★ 다르다 — 꼴은 같은 하나다', () => {
    for (const s of [0, 1, 7, 60]) {
      expect(resetCodeResendLabel(s)).toBe(resendLabel(RESET_CODE_RESEND_NOUN, s))
      expect(smsResendLabel(s)).toBe(resendLabel(SMS_RESEND_NOUN, s))
      expect(resetCodeResendLabel(s).replace(RESET_CODE_RESEND_NOUN, '◇')).toBe(
        smsResendLabel(s).replace(SMS_RESEND_NOUN, '◇'),
      )
    }
  })
})

describe('resendReady — 지금 누를 수 있는가', () => {
  it('★보내는 중에는 안 된다★ 쿨다운이 0 이어도 두 통이 나가지 않는다', () => {
    expect(resendReady(0, true)).toBe(false)
    expect(resendReady(-5, true)).toBe(false)
  })

  it('쿨다운이 남은 동안은 안 된다 · 다 돌면 된다', () => {
    expect(resendReady(60, false)).toBe(false)
    expect(resendReady(0.1, false)).toBe(false)
    expect(resendReady(0, false)).toBe(true)
    expect(resendReady(-1, false)).toBe(true)
  })

  it('★숫자가 아닌 회에 영영 잠기지 않는다★ NaN 은 고객을 가두는 쪽이면 안 된다', () => {
    expect(resendReady(NaN, false)).toBe(true)
  })

  it('★라벨과 잠금이 어긋나지 않는다★ 「바로 누를 수 있다」고 적은 회는 눌려야 한다', () => {
    for (const s of [-1, 0, 0.1, 1, 59.9, 60, NaN]) {
      const saysReady = !resetCodeResendLabel(s).includes('초 후 가능')
      expect(resendReady(s, false), String(s)).toBe(saysReady)
    }
  })
})

// ── 배선 ────────────────────────────────────────────────────────────────────
describe('배선 — 화면이 이 한 벌을 실제로 쓴다', () => {
  it('★이메일② 에 재전송 손잡이가 선다(종전 0개)★', () => {
    expect(EMAIL_CONFIRM).toContain('onClick={handleCodeResend}')
    expect(EMAIL_CONFIRM).toContain('{resetCodeResendLabel(resendLeft)}')
  })

  it('★그 손잡이가 쿨다운에 잠긴다★ 글자와 잠금이 같은 판정을 본다', () => {
    const btn = EMAIL_CONFIRM.slice(EMAIL_CONFIRM.indexOf('handleCodeResend'))
    expect(btn).toContain('disabled={!resendReady(resendLeft, loading)}')
  })

  it('★손잡이는 죽은 코드를 손에 남기지 않는다★ 새 코드가 나가면 칸을 비운다', () => {
    const fn = MODAL.slice(MODAL.indexOf('const handleCodeResend'))
    const src = fn.slice(0, fn.indexOf('\n  }'))
    expect(src).toContain('if (!resendReady(resendLeft, loading)) return')
    expect(src).toContain("setCode('')")
    expect(src).toContain('await requestEmailCode()')
  })

  it('★첫 요청과 재전송이 같은 길을 탄다★ 발급 자리가 둘로 갈리지 않았다', () => {
    expect(MODAL.match(/requestPasswordReset\(/g) ?? []).toHaveLength(1)
    expect(MODAL).toContain('const requestEmailCode = async ()')
    // `handleRequest`(엔터·[재설정 코드 받기])도 그 한 자리를 부른다
    const h = MODAL.slice(MODAL.indexOf('const handleRequest'))
    expect(h.slice(0, h.indexOf('\n  }'))).toContain('await requestEmailCode()')
  })

  it('★코드를 받은 회는 쿨다운이 돈다★ 요청 직후 손잡이가 잠겨 있다', () => {
    const fn = MODAL.slice(MODAL.indexOf('const requestEmailCode'))
    const src = fn.slice(0, fn.indexOf('\n  }'))
    expect(src).toContain('setResendLeft(RESET_RESEND_COOLDOWN_SEC)')
  })

  it('★쿨다운 숫자가 화면에 박혀 있지 않다★ 두 갈래가 같은 상수를 본다', () => {
    expect(MODAL).not.toContain('setResendLeft(60)')
    expect(MODAL.match(/setResendLeft\(RESET_RESEND_COOLDOWN_SEC\)/g) ?? []).toHaveLength(2)
  })

  it('★휴대폰② 는 글자가 0건 바뀌었다★ 라벨 템플릿이 이 한 벌로 옮겨졌을 뿐이다', () => {
    expect(PHONE_CONFIRM).toContain('{smsResendLabel(resendLeft)}')
    expect(PHONE_CONFIRM).toContain('disabled={!resendReady(resendLeft, loading)}')
    // 종전 JSX 템플릿·종전 판정이 남아 두 벌이 되지 않았다
    expect(MODAL).not.toContain('초 후 가능)` : ')
    expect(MODAL).not.toContain('disabled={loading || resendLeft > 0}')
  })

  it('★요청 단계로 돌아가는 손잡이는 그대로 남았다★ 주소를 잘못 적은 고객의 길이다', () => {
    // `EMAIL_CONFIRM` 은 그 손잡이 글자 ★앞까지★ 를 자른 것이다 — 그 글자가 아직
    // 창에 있고, 새 손잡이가 ★그보다 위★ 에 선다(형제 휴대폰② 와 같은 순서다).
    expect(MODAL).toContain('이메일을 다시 입력할게요')
    expect(MODAL).toContain("setEmailStage('request')")
    expect(EMAIL_CONFIRM).toContain('onClick={handleCodeResend}')
  })

  it('★enumeration 방지 0줄★ 재전송도 요청 단계와 같은 안내 한 벌을 쓴다', () => {
    expect(MODAL.match(/등록된 이메일이면 재설정 코드를 보냈습니다/g) ?? []).toHaveLength(1)
  })
})

// ── 어긋남 ──────────────────────────────────────────────────────────────────
describe('어긋남 — 백엔드·형제 탭과 매여 있다', () => {
  it('★쿨다운은 형제 휴대폰 갈래의 숫자다★ 한 창에서 두 손잡이가 같은 속도로 풀린다', () => {
    expect(RESET_RESEND_COOLDOWN_SEC).toBe(60)
    // 이 창이 머리주석에 적어 둔 그 값(「인증번호 발송(60초 재전송 쿨다운)」)
    expect(MODAL_SRC).toContain('60초 재전송 쿨다운')
  })

  it('★새 어휘 0단어 — 「재설정 코드」 는 이 탭이 이미 쓰는 말이다★', () => {
    expect(RESET_CODE_RESEND_NOUN).toBe('재설정 코드')
    expect(MODAL).toContain(`${RESET_CODE_RESEND_NOUN} 받기`)
    expect(CODE_RULE).toContain(RESET_CODE_RESEND_NOUN)
  })

  /**
   * ★2026-10-03 — 이 시험의 뒤 한 줄이 거짓이 되었다(§178)★
   * 조각 ᵈʳᵛ-ᵖʷʳˢᵐˢᶜᵈ 가 휴대폰② 라벨의 자릿수 사본 `6` 을 한 벌
   * (`passwordResetCodeRule.RESET_CODE_LEN`)로 옮겼다 — ★고객이 읽는 글자는
   * 0건 바뀌지 않았고★ JSX 가 템플릿이 되었을 뿐이다.
   */
  it('★「인증번호」 도 형제 탭이 이미 쓰는 말이다★', () => {
    expect(SMS_RESEND_NOUN).toBe('인증번호')
    expect(PHONE_CONFIRM).toContain(`${SMS_RESEND_NOUN} ({RESET_CODE_LEN}자리)`)
    // 그 자릿수가 한 벌의 그 수인지까지 못 박는다(=6 · 고객이 읽는 글자 0건 바뀜)
    expect(RESET_CODE_LEN).toBe(6)
  })

  it('★이 조각의 전제 — `reset-request` 가 남은 기회를 0 으로 되돌린다★', () => {
    const fn = BACKEND.slice(BACKEND.indexOf('def reset_request'))
    const src = fn.slice(0, fn.indexOf('\n@router'))
    expect(src).toContain('user.reset_attempts = 0')
    expect(src).toContain('user.reset_code_hash = get_password_hash(code)')
  })

  it('★이메일 갈래에 서버 쿨다운은 0줄이다(§178)★ 막는 문은 화면 쪽 하나다', () => {
    const fn = BACKEND.slice(BACKEND.indexOf('def reset_request'))
    const src = fn.slice(0, fn.indexOf('\n@router'))
    expect(src).not.toContain('cooldown')
    expect(src).not.toContain('RESEND')
  })

  it('★서버가 「다시 요청」 하라고 말하는 자리가 실제로 있다★ 그 말이 이 손잡이의 까닭이다', () => {
    expect(BACKEND).toContain('코드를 다시 요청해주세요.')
    expect(BACKEND).toContain('재설정 코드가 만료되었습니다. 다시 요청해주세요.')
  })
})
