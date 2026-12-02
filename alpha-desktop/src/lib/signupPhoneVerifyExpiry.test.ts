import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  SIGNUP_PHONE_VERIFY_EXPIRED_NOTICE,
  SIGNUP_PHONE_VERIFY_GATE_DETAIL,
  SIGNUP_PHONE_VERIFY_VALID_MIN,
  SIGNUP_PHONE_VERIFY_VALID_NOTICE,
  isSignupPhoneVerifyGate,
  signupPhoneVerifyReopen,
} from './signupPhoneVerifyExpiry'

/**
 * PC 「무료체험 가입」 창에서 ★본인인증이 삭으면 되돌아갈 길이 0곳★ 이었다
 * (2026-10-08 · 조각 `ᵈʳᵛ-ˢᵘᵖᵛʳᶠᵉˣᵖ`)
 *
 * 이 파일이 재는 것은 넷이다 ::
 *   ⑴ ★순수 판정★ 그 403 을 가려내는가 · 다른 실패를 끌어들이지 않는가
 *   ⑵ ★화면 배선★ 그 회에 인증 셋이 되돌아가고 · 적어 둔 값은 안 지워지는가
 *   ⑶ ★어긋남★ 30분·문장이 서버(`auth.py`)와 글자 그대로 같은가
 *   ⑷ ★안 건드린 것★ 잠김 조건 · 단추 글자 · 보내는 값
 */

const here = (...p: string[]) => resolve(__dirname, ...p)
const read = (...p: string[]) => readFileSync(here(...p), 'utf-8')

const MODAL = read('..', 'components', 'login', 'TrialSignupModal.tsx')
const BACKEND_AUTH = read(
  '..', '..', '..', 'alpha-backend', 'app', 'api', 'routes', 'auth.py',
)

/* ── ⑴ 순수 판정 ─────────────────────────────────────────────────────── */

describe('본인인증 문을 가려낸다', () => {
  it('서버가 던지는 그 `detail` 그대로를 집는다 (`backend.ts` 는 접두사 0글자로 던진다)', () => {
    expect(isSignupPhoneVerifyGate(new Error(SIGNUP_PHONE_VERIFY_GATE_DETAIL))).toBe(true)
  })

  it('`apiFetch` 꼴 접두사가 붙어 올라온 회도 같은 답이다', () => {
    const wrapped = new Error(
      `/api/auth/trial-signup → 403: {"detail":"${SIGNUP_PHONE_VERIFY_GATE_DETAIL}"}`,
    )
    expect(isSignupPhoneVerifyGate(wrapped)).toBe(true)
  })

  it('`apiErrorText` 를 지난 표시용 문장으로 들어와도 같은 답이다', () => {
    expect(isSignupPhoneVerifyGate(SIGNUP_PHONE_VERIFY_GATE_DETAIL)).toBe(true)
  })

  it('★다른 실패를 끌어들이지 않는다★ 같은 창의 이웃 거절들은 거짓이다', () => {
    for (const other of [
      '이미 사용 중인 아이디입니다.',
      '아이디는 4자 이상 입력해주세요.',
      '비밀번호는 4자 이상 입력해주세요.',
      '개인정보 수집·이용 및 이용약관 동의가 필요합니다.',
      '인증번호가 일치하지 않습니다.',
      '가입 실패 (500)',
    ]) {
      expect(isSignupPhoneVerifyGate(new Error(other))).toBe(false)
    }
  })

  it('빈 실패·없는 실패는 거짓이다 (아무것도 되돌리지 않는다)', () => {
    expect(isSignupPhoneVerifyGate(null)).toBe(false)
    expect(isSignupPhoneVerifyGate(undefined)).toBe(false)
    expect(isSignupPhoneVerifyGate(new Error(''))).toBe(false)
  })

  it('`signupPhoneVerifyReopen` 은 ★둘 중 어느 쪽에 실려 와도★ 참이다', () => {
    expect(signupPhoneVerifyReopen(new Error(SIGNUP_PHONE_VERIFY_GATE_DETAIL), '가입 실패')).toBe(true)
    expect(signupPhoneVerifyReopen(new Error('x'), SIGNUP_PHONE_VERIFY_GATE_DETAIL)).toBe(true)
    expect(signupPhoneVerifyReopen(new Error('x'), '가입 실패 (500)')).toBe(false)
  })
})

describe('그 회에 상자가 할 말', () => {
  it('★서버 문장을 앞에 그대로 둔다★ 고객이 종전에 읽던 그 말이다', () => {
    expect(SIGNUP_PHONE_VERIFY_EXPIRED_NOTICE.startsWith(SIGNUP_PHONE_VERIFY_GATE_DETAIL)).toBe(true)
  })

  it('★그래서 무엇을 누르는가★ 가 그 말 안에 있다 — 화면에 실제로 있는 단추 이름이다', () => {
    expect(SIGNUP_PHONE_VERIFY_EXPIRED_NOTICE).toContain('[인증번호 받기]')
    expect(MODAL).toContain("'인증번호 받기'")
  })

  it('30분이 말 안에 적힌다 (종전엔 그 숫자를 말하는 자리가 0곳)', () => {
    expect(SIGNUP_PHONE_VERIFY_EXPIRED_NOTICE).toContain(`${SIGNUP_PHONE_VERIFY_VALID_MIN}분`)
    expect(SIGNUP_PHONE_VERIFY_VALID_NOTICE).toContain(`${SIGNUP_PHONE_VERIFY_VALID_MIN}분`)
  })
})

/* ── ⑵ 화면 배선 ─────────────────────────────────────────────────────── */

describe('화면 배선 — 되돌아갈 길이 열린다', () => {
  it('실패 갈래가 이 한 벌을 부른다', () => {
    expect(MODAL).toContain("from '../../lib/signupPhoneVerifyExpiry'")
    expect(MODAL).toContain('signupPhoneVerifyReopen(err, shown)')
  })

  it('★인증 셋이 처음 상태로 돌아간다★ — 잠긴 칸과 단추가 다시 열린다', () => {
    const branch = MODAL.slice(MODAL.indexOf('signupPhoneVerifyReopen(err, shown)'))
      .slice(0, 400)
    expect(branch).toContain('setPhoneVerified(false)')
    expect(branch).toContain('setCodeSent(false)')
    expect(branch).toContain("setOtpCode('')")
    expect(branch).toContain('SIGNUP_PHONE_VERIFY_EXPIRED_NOTICE')
  })

  it('★적어 둔 값은 한 글자도 안 지운다★ 이름·아이디·비밀번호·약관·연락처를 비우지 않는다', () => {
    const branch = MODAL.slice(MODAL.indexOf('signupPhoneVerifyReopen(err, shown)'))
      .slice(0, 400)
    for (const wipe of [
      "setFullName('')", "setUsername('')", "setPassword('')",
      "setPhone('')", 'setConsent(false)',
    ]) {
      expect(branch).not.toContain(wipe)
    }
  })

  it('★다른 실패는 종전 그대로 상자에 실린다★', () => {
    expect(MODAL).toContain('setError(shown)')
  })

  it('「✓ 완료」 줄이 유효기간을 함께 적는다', () => {
    expect(MODAL).toContain('✓ 휴대폰 본인인증 완료')
    expect(MODAL).toContain('{SIGNUP_PHONE_VERIFY_VALID_NOTICE}')
  })
})

/* ── ⑶ 서버와 어긋남 ─────────────────────────────────────────────────── */

describe('서버와 어긋나면 깨진다', () => {
  it('30 은 `_is_phone_verified(..., within_min: int = 30)` 그대로다', () => {
    expect(BACKEND_AUTH).toContain(
      `def _is_phone_verified(db: Session, phone_norm: str, within_min: int = ${SIGNUP_PHONE_VERIFY_VALID_MIN})`,
    )
  })

  it('403 문장은 서버가 내는 `detail` 과 글자 그대로 같다', () => {
    expect(BACKEND_AUTH).toContain(`raise HTTPException(403, "${SIGNUP_PHONE_VERIFY_GATE_DETAIL}")`)
  })

  it('그 문이 아직 가입 경로에 서 있다 (`sms_service.is_configured()` 인 운영에서 강제)', () => {
    expect(BACKEND_AUTH).toContain('if sms_service.is_configured() and not _is_phone_verified(db, phone_norm):')
  })
})

/* ── ⑷ 안 건드린 것 ──────────────────────────────────────────────────── */

describe('안 건드린 것', () => {
  it('잠김 조건·단추 글자는 종전 그대로다', () => {
    expect(MODAL).toContain('disabled={phoneVerified}')
    // ★2026-10-08 조각 `ᵈʳᵛ-ˢᵘᵖʳˢⁿᵈᶜᵈ` 가 이 단추에 ⟪재발송 쿨다운⟫ 하나를 더 걸었다★
    //   종전 세 조건은 ★한 줄도 안 빠졌다★ — `otpBusy` 는 그 판정 안으로 들어갔고
    //   (`signupResendReady(resendLeft, otpBusy)`), 나머지 둘은 그대로 서 있다.
    const gate = MODAL.slice(MODAL.indexOf('onClick={onRequestCode}'), MODAL.indexOf('shrink-0 px-3'))
    expect(gate).toContain('phoneVerified')
    expect(gate).toContain('!signupPhoneOk(phone)')
    expect(gate).toContain('signupResendReady(resendLeft, otpBusy)')
    // 인증 전/후의 두 글자는 그대로다 — 쿨다운이 거는 것은 [재발송] 한 자리뿐이다.
    expect(MODAL).toContain("? '인증완료'")
    expect(MODAL).toContain("'인증번호 받기'")
    expect(MODAL).toContain('signupResendLabel(resendLeft)')
  })

  it('가입으로 보내는 값은 종전 그대로다', () => {
    expect(MODAL).toContain('phone: phone.trim()')
    expect(MODAL).toContain('username: username.trim()')
  })
})
