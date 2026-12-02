import { useState, useEffect } from 'react'
import { requestPasswordReset, confirmPasswordReset, timedFetch, checkBackendReady } from '../../api/backend'
import { API_BASE } from '../../lib/config'
import { NETWORK_FAIL_TEXT } from '../../lib/networkFailText'
import { backendReadyNote, type BackendReadyVerdict } from '../../lib/backendReadyNote'
import { findIdGuide, RESET_PHONE_TAB_NAME } from '../../lib/findIdGuide'
import {
  passwordResetEmailFieldNotice,
  passwordResetEmailFault,
} from '../../lib/passwordResetEmailRule'
import {
  passwordResetPhoneFieldNotice,
  passwordResetPhoneFault,
} from '../../lib/passwordResetPhoneRule'
import {
  RESET_CODE_LEN,
  RESET_CODE_TTL_NOTE,
  passwordResetCodeFieldNotice,
  passwordResetCodeFault,
  passwordResetSmsCodeFieldNotice,
  passwordResetSmsCodeFault,
} from '../../lib/passwordResetCodeRule'
import {
  RESET_RESEND_COOLDOWN_SEC,
  smsResendLabel,
  resetCodeResendLabel,
  resendReady,
} from '../../lib/passwordResetResend'
import {
  resetNewPasswordFieldNotice,
  resetConfirmPasswordFieldNotice,
  resetNewPasswordFault,
} from '../../lib/passwordResetNewPwRule'
import {
  RESET_ID_LABEL,
  RESET_ID_PLACEHOLDER,
  RESET_ID_BLANK_NOTE,
  RESET_PHONE_REQUEST_SUBTITLE,
} from '../../lib/loginIdInput'

/** 바깥 주소는 기본 브라우저로 연다(`Step1Login` 과 같은 방식). */
const openExternal = (url: string) => {
  if (window.electronAPI?.openExternal) window.electronAPI.openExternal(url)
  else window.open(url, '_blank', 'noopener')
}

interface Props {
  onClose: () => void
  // 재설정 완료 후 로그인 화면 복귀 — 부모가 완료 안내 표시.
  onDone: () => void
}

type Method = 'phone' | 'email'
type EmailStage = 'request' | 'confirm'
type PhoneStage = 'request' | 'confirm'

interface PasswordApiResp {
  ok: boolean
  message?: string
}

// 신규 2단계 폰 재설정 API — backend.ts 수정 금지 조건이라 컴포넌트 로컬 fetch 헬퍼 사용.
// base URL 은 중앙 config(src/lib/config.ts)의 API_BASE 만 사용(하드코딩 금지).
//
// ★맨 `fetch` 가 아니라 `timedFetch` 다 (2026-09-04, 조각 ㋿¹³⁶)★
// 이 헬퍼는 backend.ts 밖에 있어, 그 파일이 `:148` 주석대로 «타임아웃 없는 `fetch` 16군데» 를
// 걷어낼 때 함께 고쳐지지 않았다. 그래서 Render 콜드스타트(`:217` 인용 2026-08-23 실측 64.6초)
// 때 이 창의 **기본 방식인 휴대폰 갈래**만 스피너가 끝없이 돌고 «서버 깨우는 중» 안내도
// 안 떴다(이메일 갈래는 `timedFetch` 를 타 이미 한국어 문장으로 끝난다).
// ★재시도는 붙지 않는다★ `timedFetch` 의 `isIdempotent` 가 POST 를 빼므로 SMS 재발송·
// 비밀번호 확정이 두 번 나가지 않는다 — 타임아웃은 「받았는지 모른다」라 그게 맞다.
async function postPasswordApi(path: string, body: Record<string, string>): Promise<PasswordApiResp> {
  const res = await timedFetch(`${API_BASE}/api/auth/password${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  let parsed: { ok?: boolean; message?: string; detail?: string } | null = null
  try {
    parsed = await res.json()
  } catch {
    parsed = null
  }
  if (!res.ok) {
    const detail = typeof parsed?.detail === 'string' ? parsed.detail : ''
    throw new Error(detail || `요청에 실패했습니다. (HTTP ${res.status})`)
  }
  return {
    ok: parsed?.ok !== false,
    message: typeof parsed?.message === 'string' ? parsed.message : undefined,
  }
}

// 비밀번호 재설정 모달 — 방식 2가지.
//  [기본] 휴대폰 SMS 인증: ①아이디+휴대폰 → 인증번호 발송(60초 재전송 쿨다운)
//         ②인증번호 6자리 + 새 비번 확정. (무료체험 가입은 이메일이 '선택'이라
//         대부분 이메일 코드를 못 받는다 → 폰이 기본)
//  [보조] 이메일 코드: ①이메일 → 코드 발송 ②코드 + 새 비번 확정 (실이메일 가입자용)
// 보안·정직: 대조/해시/만료/시도제한은 백엔드 담당. 성공 위장 없음 — 실패는 그대로 표기.
export default function PasswordResetModal({ onClose, onDone }: Props) {
  const [method, setMethod] = useState<Method>('phone')

  // 공용
  const [newPassword, setNewPassword] = useState('')
  const [confirmPw, setConfirmPw] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  /** 「아이디를 잊으셨나요?」 안내를 펼쳤는가 (조각 `ᵈʳᵛ-h⁴ᵐ⁶¹⑺³` 의 남은 조각 · `lib/findIdGuide`). */
  const [showFindId, setShowFindId] = useState(false)

  // 휴대폰 방식 (2단계: 인증번호 요청 → 확인)
  const [phoneStage, setPhoneStage] = useState<PhoneStage>('request')
  const [username, setUsername] = useState('')
  const [phone, setPhone] = useState('')
  const [smsCode, setSmsCode] = useState('')
  const [resendLeft, setResendLeft] = useState(0) // 재전송 카운트다운(초)

  // 이메일 방식
  const [emailStage, setEmailStage] = useState<EmailStage>('request')
  const [email, setEmail] = useState('')
  const [code, setCode] = useState('')
  const [notice, setNotice] = useState('')

  /**
   * ★누르기 전에 말한다 — 비밀번호 재설정 창에도(2026-09-25, 조각 `ᵈʳᵛ-h⁴ᵐ⁵¹⑷`)★
   *
   * ★지어낸 문제가 아니다 — 소스로 셌고 운영에서 실측했다(추측 0건)★
   *   `checkBackendReady` 를 부르는 자리는 PC 에 **둘**이었다(`Step1Login.tsx:42` ·
   *   `TrialSignupModal.tsx:58` — `git grep checkBackendReady alpha-desktop/src`).
   *   그런데 **로그인이 안 되는 고객이 다음으로 여는 창이 여기다.** 로그인 화면의 빨간
   *   줄은 이 창이 덮어 가리고(`fixed inset-0` 오버레이), 이 창은 서버 상태를 한 번도
   *   묻지 않았다.
   * ★고객이 겪던 것★ 운영 DB 는 2026-09-22 16:00 부터 죽어 있고(`GET /health` →
   *   `status:"degraded"` · `db:"error"` · Neon 쿼터 초과 · 이 회차가 직접 찔렀다),
   *   비밀번호 재설정은 로그인과 **같은 DB** 를 탄다
   *   (`password_reset.py` 의 네 라우트가 `User` 행을 찾는다). 그래서 아이디와 휴대폰을
   *   적고 [인증번호 받기] 를 누른 **뒤에야** 실패를 만났고, 운영은 그 회에 JSON 도 아닌
   *   평문 500 을 낸다 — `postPasswordApi` 의 `parsed` 가 `null` 이라 고객이 읽은 것은
   *   「요청에 실패했습니다. (HTTP 500)」 한 줄이었다. 제 아이디·제 번호를 의심하게
   *   만드는 말인데, 서버가 제 DB 를 못 쓰는 것이다(§178).
   * ★판정도 문구도 한 벌이다★ 로그인 화면·가입 창과 **같은** `checkBackendReady` ·
   *   `backendReadyNote` 를 부른다. 새 어휘는 제목 조각 하나(「비밀번호를 재설정할 수
   *   없습니다」)뿐이고, 본문은 백엔드가 이 상황에서 고객에게 이미 보내는 말 그대로다.
   * ★창을 막지 않는다★ `db-down` 인 동안에도 입력칸과 버튼은 그대로 산다 — 판정이
   *   낡았을 수 있고, 막으면 살아난 서버에서 재설정할 수 있는 고객까지 막는다(§178).
   * ★닿지 못한 회에는 아무 말도 안 한다★ 그 회의 판정은 `unknown` 이고, 그 말은 누른 뒤
   *   `mapNetworkError` 의 `NETWORK_FAIL_TEXT` 가 이미 한다 — 판정을 두 벌로 두지 않는다.
   */
  const [readyVerdict, setReadyVerdict] = useState<BackendReadyVerdict>('unknown')
  useEffect(() => {
    checkBackendReady().then(setReadyVerdict)
  }, [])

  // 재전송 60초 카운트다운
  useEffect(() => {
    if (resendLeft <= 0) return
    const t = setTimeout(() => setResendLeft((s) => s - 1), 1000)
    return () => clearTimeout(t)
  }, [resendLeft])

  // ESC 로 닫기 (TrialSignupModal 패턴 재사용)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  /**
   * ★누르기 전에 말한다 — 이 칸에도(2026-10-03 · 조각 ᵈʳᵛ-ᵖʷʳᵉᵐʳᵘˡᵉ)★
   *
   * 종전 앞문은 제 정규식 한 줄(`emailLooksValid`)이었고 ★길이를 0번 봤다★.
   * 그것을 지나간 `hong@gmail..com`·`hong@gmail.c`·101자 주소는 enumeration 방지
   * 때문에 ⟪「등록된 이메일이면 … 메일함을 확인해주세요」 + 코드 입력 단계⟫ 로
   * 넘어갔다 — 고객은 ★영영 오지 않는 메일★ 을 기다렸다. 판정·문장은
   * `lib/passwordResetEmailRule` 한 벌이 쥔다(그 한 벌은 `emailRule` 을 부른다).
   */
  const emailFieldNotice = passwordResetEmailFieldNotice(email)

  /**
   * ★누르기 전에 말한다 — ‹기본› 탭인 휴대폰 칸에도(2026-10-03 · 조각 ᵈʳᵛ-ᵖʷʳᵖʰⁿʳᵘˡᵉ)★
   *
   * 이 창은 `Method = 'phone'` 으로 열린다 — 비밀번호를 잊은 고객이 ★가장 먼저 보는
   * 칸★ 인데, 번호 칸 아래에 말해 주는 자리가 ★0곳★ 이었고 [인증번호 받기] 는
   * 언제나 눌리는 모양이었다. 그래서 번호를 ★덜 적은★ 고객이 누르고서야
   * 「가입 시 입력한 휴대폰 번호를 정확히 입력해주세요.」 를 만났고 — 이 탭은
   * enumeration 방지로 ⟪맞았는지⟫ 를 영원히 말할 수 없어, 그 말을 «내 계정은 다른
   * 번호인가» 로 읽고 돌아선 고객에게 남는 문은 이메일 탭 하나다(무료체험 가입은
   * 이메일이 선택이라 ★그 문이 없는 고객★ 이 있다).
   */
  const phoneFieldNotice = passwordResetPhoneFieldNotice(phone)

  /**
   * ★누르기 전에 말한다 — 이메일② 코드 칸에도(2026-10-03 · 조각 ᵈʳᵛ-ᵖʷʳᶜᵈʳᵘˡᵉ)★
   *
   * 이 칸만 ★여섯 자를 0번 셌다★ — 바로 옆 휴대폰② 는 라벨·`maxLength`·숫자 손질·
   * 앞문 넷으로 세고 있었다. 서버가 내는 코드는 언제나 숫자 여섯 자인데
   * (`_new_code` 의 `:06d`), 그 꼴이 아닌 값도 그대로 나가 ★해시 대조에서 떨어지며
   * 남은 기회 다섯 중 하나를 깎았다★(`reset_attempts` · 5회면 429 「… 코드를 다시
   * 요청해주세요.」). 판정·문장은 `lib/passwordResetCodeRule` 한 벌이 쥔다.
   */
  const codeFieldNotice = passwordResetCodeFieldNotice(code)

  /**
   * ★누르기 전에 말한다 — 휴대폰② 인증번호 칸에도(2026-10-03 · 조각 ᵈʳᵛ-ᵖʷʳˢᵐˢᶜᵈ)★
   *
   * 이 창이 ★기본으로 여는 탭★ 인데(무료체험 가입은 이메일이 «선택» 이라 대부분
   * 이메일 코드를 못 받는다 — 위 주석) 확정 화면 세 칸 중 ★이 칸만★ 누르기 전에
   * 0글자였다. 새 비밀번호·확인 두 칸은 이미 칸 아래에 말하고
   * (`lib/passwordResetNewPwRule`), 바로 옆 이메일② 는 ★같은 이름의 단추★ 를
   * 잠근다. 종전에 이 칸의 말은 누른 뒤 `error` 상자 하나였고 ★그 상자는 새
   * 비밀번호 두 칸보다 아래★ 에 서서 어느 칸인지 가리키지 않았다.
   * 판정·글자는 형제 이메일② 와 ★같은 한 벌★ 이 쥔다(`lib/passwordResetCodeRule`).
   */
  const smsCodeFieldNotice = passwordResetSmsCodeFieldNotice(smsCode)

  // ★말은 제품 한 벌을 쓴다(2026-09-20)★ 종전 문장은 「…네트워크 상태를
  //   확인해주세요.」였다 — 닿지 못한 이유를 브라우저는 알려 주지 않는데
  //   고객 탓으로 단정해, **서버가 내려간 날 고객이 자기 공유기만 붙잡았다**(§178).
  //   `lib/networkFailText` 가 가리키는 한 벌(`apiErrorText.NETWORK_FAIL_TEXT`)이
  //   제품의 나머지 49곳이 이미 쓰는 그 문장이다. ★가름은 한 줄도 안 바꿨다★
  const mapNetworkError = (msg: string) =>
    msg.includes('Failed to fetch') || msg.includes('NetworkError') || msg.includes('network')
      ? NETWORK_FAIL_TEXT
      : msg

  const switchMethod = (m: Method) => {
    if (loading || m === method) return // 진행 중엔 전환 금지(반대 탭에 loading/error 누출 방지)
    setMethod(m)
    setError('')
    setNotice('')
  }

  /**
   * ★판정·글자는 한 벌이 쥔다(`lib/passwordResetNewPwRule`)★ 답은 종전과 같다
   * (길이 → 일치 · 문장 0글자 바뀜). 칸 아래 두 줄이 같은 한 벌을 보므로
   * ★상자와 줄이 서로 다른 말을 할 자리가 0곳★ 이다.
   */
  const validateNewPassword = (): boolean => {
    const fault = resetNewPasswordFault(newPassword, confirmPw)
    if (fault) {
      setError(fault)
      return false
    }
    return true
  }

  // ── 휴대폰 ① 인증번호 요청 (60초 재전송 쿨다운) ───────────────
  const requestSmsCode = async () => {
    setLoading(true)
    setError('')
    try {
      const res = await postPasswordApi('/reset-by-phone/request', {
        username: username.trim(),
        phone: phone.trim(),
      })
      setLoading(false)
      // enumeration 방지 — 백엔드는 일치 여부와 무관하게 동일 안내를 반환한다.
      setNotice(res.message || '등록된 정보와 일치하면 인증번호를 발송했습니다.')
      setPhoneStage('confirm')
      setResendLeft(RESET_RESEND_COOLDOWN_SEC)
    } catch (err) {
      setLoading(false)
      const msg = err instanceof Error ? err.message : String(err)
      setError(mapNetworkError(msg))
    }
  }

  const handlePhoneRequest = async (e: React.FormEvent) => {
    e.preventDefault()
    // ★판정·글자는 한 벌이 쥔다(`lib/passwordResetPhoneRule`)★ 종전에는 자릿수 `9` 가
    //   이 파일에 숫자로 박혀 있어 ⟪칸 아래 줄⟫ 과 ⟪앞문⟫ 이 두 벌이 될 수 있었다.
    //   순서(아이디 먼저)와 글자는 ★0글자 바뀜★ 이다.
    const fault = passwordResetPhoneFault(username, phone, RESET_ID_BLANK_NOTE)
    if (fault) {
      setError(fault)
      return
    }
    await requestSmsCode()
  }

  const handleSmsResend = async () => {
    if (!resendReady(resendLeft, loading)) return
    setSmsCode('')
    await requestSmsCode()
  }

  // ── 휴대폰 ② 인증번호 + 새 비밀번호 확정 ─────────────────────
  const handlePhoneConfirm = async (e: React.FormEvent) => {
    e.preventDefault()
    // ★판정·글자는 한 벌이 쥔다(`lib/passwordResetCodeRule`)★ 종전에는 자릿수 `6`
    //   과 이 문장이 이 파일에 손으로 박혀 있어 ⟪칸 아래 줄⟫ 과 ⟪앞문⟫ 이 두 벌이
    //   될 수 있었다. ★답은 모든 값에서 종전과 같다★(칸이 숫자만 담는다).
    const smsFault = passwordResetSmsCodeFault(smsCode)
    if (smsFault) {
      setError(smsFault)
      return
    }
    if (!validateNewPassword()) return
    setLoading(true)
    setError('')
    try {
      const res = await postPasswordApi('/reset-by-phone/confirm', {
        username: username.trim(),
        phone: phone.trim(),
        code: smsCode.trim(),
        new_password: newPassword,
      })
      setLoading(false)
      // 성공 위장 금지: ok 가 아니면 에러로 처리(방어적).
      if (res.ok) {
        onDone()
      } else {
        setError(res.message || '재설정에 실패했습니다. 인증번호를 다시 확인해주세요.')
      }
    } catch (err) {
      setLoading(false)
      const msg = err instanceof Error ? err.message : String(err)
      setError(mapNetworkError(msg))
    }
  }

  // ── 이메일 ① 코드 요청 ───────────────────────────────────────
  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault()
    // ★단추를 잠그는 것만으로 두지 않는다★ 엔터·자동완성으로 잠금이 풀리는 길이
    //   늘어도 말없이 서버로 나가지 않는다 — 글자는 칸 아래 줄과 같은 하나다.
    const fault = passwordResetEmailFault(email)
    if (fault) {
      setError(fault)
      return
    }
    await requestEmailCode()
  }

  /**
   * ★이메일 코드 발급은 한 자리다 — 첫 요청과 재전송이 같은 길을 탄다★
   * 두 벌로 두면 한쪽만 고쳐지는 날이 온다(안내 문장·enumeration 규약이 한 벌이다).
   */
  const requestEmailCode = async () => {
    setLoading(true)
    setError('')
    try {
      const res = await requestPasswordReset(email.trim())
      setLoading(false)
      // user enumeration 방지 — 존재여부와 무관하게 동일한 안내 후 코드 입력 단계로.
      setNotice(res.message || '등록된 이메일이면 재설정 코드를 보냈습니다. 메일함을 확인해주세요.')
      setEmailStage('confirm')
      // ★형제 휴대폰 갈래와 같은 쿨다운★ 백엔드에 이메일 쪽 쿨다운은 0줄이라
      //   메일 폭탄을 막는 문은 여기 하나다(`lib/passwordResetResend`).
      setResendLeft(RESET_RESEND_COOLDOWN_SEC)
    } catch (err) {
      setLoading(false)
      const msg = err instanceof Error ? err.message : String(err)
      setError(mapNetworkError(msg))
    }
  }

  /**
   * ★이메일② 제자리 재전송 — 종전 0개(2026-10-03 · 조각 ᵈʳᵛ-ᵖʷʳᶜᵈʳˢⁿᵈ)★
   *
   * 이 창은 세 자리에서 고객에게 ⟪코드를 다시 요청⟫ 하라고 말하는데(서버 429·
   * 만료 400 · 칸 밑 줄) 그 말이 가리키는 손잡이가 ★0개★ 였다. 그리고 그 호출은
   * ★다섯이 차서 막힌 고객을 푸는 유일한 길★ 이다 — `reset-request` 가
   * `reset_attempts` 를 0 으로 되돌린다(`password_reset.py:246`).
   *
   * ★죽은 코드를 손에 남기지 않는다★ 새 코드가 나가므로 칸에 있던 값은 그 순간부터
   * 맞을 수가 없다 — 형제 `handleSmsResend` 가 `setSmsCode('')` 하는 그 까닭이다.
   */
  const handleCodeResend = async () => {
    if (!resendReady(resendLeft, loading)) return
    setCode('')
    await requestEmailCode()
  }

  // ── 이메일 ② 코드 + 새 비밀번호 확정 ─────────────────────────
  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault()
    // ★판정·글자는 한 벌이 쥔다(`lib/passwordResetCodeRule`)★ 종전 앞문은 ‹비었는가›
    //   하나여서 「12345」·「코드123456」 같은 ★맞을 수가 없는 꼴★ 이 그대로 서버로
    //   나가 고객의 남은 기회 다섯 중 하나를 깎았다(`reset_attempts`). 비운 회의
    //   글자는 ★0글자 바뀜★ 이다.
    const codeFault = passwordResetCodeFault(code)
    if (codeFault) {
      setError(codeFault)
      return
    }
    if (!validateNewPassword()) return
    setLoading(true)
    setError('')
    try {
      const res = await confirmPasswordReset(email.trim(), code.trim(), newPassword)
      setLoading(false)
      // 성공 위장 금지: ok 가 아니면 에러로 처리(방어적).
      if (res.ok) {
        onDone()
      } else {
        setError(res.message || '재설정에 실패했습니다. 코드를 다시 확인해주세요.')
      }
    } catch (err) {
      setLoading(false)
      const msg = err instanceof Error ? err.message : String(err)
      setError(mapNetworkError(msg))
    }
  }

  const inputCls =
    'w-full bg-navy-800 border border-navy-600 rounded-lg px-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-alpha-500 transition-colors'

  /** 두 칸 아래 줄 — ★휴대폰②·이메일② 가 함께 쓰는 한 벌★ 이라 한 자리에서 센다. */
  const newPwFieldNotice = resetNewPasswordFieldNotice(newPassword)
  const confirmPwFieldNotice = resetConfirmPasswordFieldNotice(newPassword, confirmPw)

  // 새 비밀번호 + 확인 입력(휴대폰/이메일② 공용)
  const newPasswordFields = (
    <>
      <div>
        <label className="text-xs text-slate-400 mb-1.5 block">새 비밀번호</label>
        <div className="relative">
          <input
            type={showPw ? 'text' : 'password'}
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="새 비밀번호 입력 (4자 이상)"
            className={`${inputCls} pr-10`}
          />
          <button
            type="button"
            onClick={() => setShowPw(!showPw)}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 transition-colors"
            aria-label="비밀번호 표시 전환"
          >
            {showPw ? (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                <line x1="1" y1="1" x2="23" y2="23" />
              </svg>
            ) : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                <circle cx="12" cy="12" r="3" />
              </svg>
            )}
          </button>
        </div>
        {/* ★누르기 전에 말해 주는 자리 — 종전 0곳★ 색·여백은 형제 칸들이 이미 쓰는 그 한 벌이다. */}
        {newPwFieldNotice && (
          <p className="mt-1.5 text-[0.6875rem] text-loss leading-snug">{newPwFieldNotice}</p>
        )}
      </div>
      <div>
        <label className="text-xs text-slate-400 mb-1.5 block">새 비밀번호 확인</label>
        <input
          type={showPw ? 'text' : 'password'}
          value={confirmPw}
          onChange={(e) => setConfirmPw(e.target.value)}
          placeholder="새 비밀번호 재입력"
          className={inputCls}
        />
        {/* ★가려진 두 칸을 눈으로 견줄 길이 0곳이었다★ 치는 도중(위 칸의 앞부분)은 0픽셀이다. */}
        {confirmPwFieldNotice && (
          <p className="mt-1.5 text-[0.6875rem] text-loss leading-snug">{confirmPwFieldNotice}</p>
        )}
      </div>
    </>
  )

  /**
   * `blocked` 는 ★요청 단계의 두 칸★(휴대폰·이메일)과 ★이메일② 코드 칸★ 이 넘긴다.
   * 휴대폰② 는 여전히 0줄이다 — 그 탭은 `maxLength`·숫자 손질·앞문 셋이 이미 세므로
   * 잠금을 더해도 고객 눈에 새로 달라질 것이 없다(§178 · 지어내지 않는다).
   */
  const submitButton = (label: string, blocked = false) => (
    <button
      type="submit"
      disabled={loading || blocked}
      className="w-full bg-alpha-500 hover:bg-alpha-600 disabled:bg-alpha-700/60 text-white font-semibold py-2.5 rounded-lg transition-colors text-sm flex items-center justify-center gap-2"
    >
      {loading ? (
        <>
          <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
          </svg>
          처리 중...
        </>
      ) : label}
    </button>
  )

  const errorBox = error && (
    <p className="text-xs text-loss bg-loss/10 border border-loss/20 rounded-lg px-3 py-2">{error}</p>
  )

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        /* 조각 ㋸⁗³ᵐ²ᶠ — max-h/overflow 가 없어 카드가 뷰포트보다 길어지면 items-center 가
           위아래로 똑같이 밀어내 잘렸다(스크롤도 없었다). 창730·100% 인증단계에서 이미
           위아래 20.8px 씩, 145% 면 191.6px 씩 — [비밀번호 재설정] 버튼이 화면 밖이었다.
           max-h-full 은 오버레이 콘텐츠박스(=뷰포트-p-4) 기준이라 배율과 같이 줄어든다. */
        className="relative w-full max-w-sm max-h-full overflow-y-auto bg-navy-900 border border-navy-700 rounded-2xl p-8 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close */}
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 text-slate-500 hover:text-slate-300 transition-colors"
          aria-label="닫기"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>

        {/* Header */}
        <div className="text-center mb-5">
          <div className="w-14 h-14 bg-gradient-to-br from-alpha to-alpha-dark rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg shadow-alpha/25">
            <span className="text-white text-2xl italic font-bold">α</span>
          </div>
          <h2 className="text-lg font-bold text-bright">비밀번호 재설정</h2>
          <p className="text-xs text-slate-400 mt-1">
            {method === 'phone'
              ? phoneStage === 'request'
                ? RESET_PHONE_REQUEST_SUBTITLE
                : 'SMS로 받은 인증번호와 새 비밀번호를 입력하세요'
              : emailStage === 'request'
                ? '가입한 이메일로 재설정 코드를 보냅니다'
                : '메일로 받은 코드와 새 비밀번호를 입력하세요'}
          </p>
        </div>

        {/* ★서버에는 닿았는데 서버가 제 DB 를 못 쓰는 회(조각 `ᵈʳᵛ-h⁴ᵐ⁵¹⑷`)★
            로그인 화면·가입 창의 같은 줄과 **본문이 한 글자도 같다**
            (`lib/backendReadyNote`). 닿지도 못한 회는 여기 안 온다 — 그 회의 판정은
            `unknown` 이라 아무것도 안 그리고, 누른 뒤 `mapNetworkError` 가 말한다.
            방식 탭보다 **위**에 둔다 — 아이디·휴대폰을 다 적은 뒤에 읽으면 이미 버린 것이다. */}
        {backendReadyNote(readyVerdict) && (
          <p className="text-xs text-loss bg-loss/10 border border-loss/20 rounded-lg px-3 py-2 mb-4">
            🔴 지금은 비밀번호를 재설정할 수 없습니다 — {backendReadyNote(readyVerdict)}
          </p>
        )}

        {/* 방식 선택 탭 — 휴대폰(기본) / 이메일 */}
        <div className="grid grid-cols-2 gap-1 bg-navy-800 border border-navy-700 rounded-lg p-1 mb-5">
          <button
            type="button"
            onClick={() => switchMethod('phone')}
            disabled={loading}
            className={`py-1.5 rounded-md text-xs font-bold transition-all disabled:opacity-60 ${
              method === 'phone' ? 'bg-alpha-500 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            📱 {RESET_PHONE_TAB_NAME}
          </button>
          <button
            type="button"
            onClick={() => switchMethod('email')}
            disabled={loading}
            className={`py-1.5 rounded-md text-xs font-bold transition-all disabled:opacity-60 ${
              method === 'email' ? 'bg-alpha-500 text-white' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            ✉ 이메일 코드
          </button>
        </div>

        {/* ★아이디를 잊은 고객은 이 창 안에서 멈춘다(2026-09-25, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹⑺³` 의 남은 조각)★
            로그인 화면에는 직전 회차(`76a8cec10`)가 「아이디 찾기」를 붙였지만, 그 안내를
            **읽지 않고 곧장 이 창을 연 고객**은 대뜸 「아이디」 칸(휴대폰 탭 기본)이나
            이메일 칸을 마주한다 — 무료체험 가입은 이메일이 «선택» 이라 이메일 탭도 길이
            아니다. 그때 화면이 한 글자도 안 말했고, 안내를 보려면 창을 닫고 로그인
            화면으로 되돌아가야 했다.
            ★문구를 새로 짓지 않는다★ 로그인 화면과 **같은 한 벌**(`lib/findIdGuide`)을
            부르기만 한다. 가리키는 손잡이만 이 자리 기준으로 갈린다(`'passwordReset'`) —
            여기서 「비밀번호 찾기」를 이용하라고 적으면 지금 열려 있는 이 창을 가리킨다.
            ★확인 단계에서는 안 그린다★ 인증번호를 이미 받은 회는 아이디를 아는 회다. */}
        {(method === 'phone' ? phoneStage === 'request' : emailStage === 'request') && (
          <div className="mb-4">
            <button
              type="button"
              onClick={() => setShowFindId((v) => !v)}
              className="text-[0.6875rem] text-slate-400 hover:text-slate-200 transition-colors"
            >
              아이디를 잊으셨나요?
            </button>
            {showFindId && (() => {
              const guide = findIdGuide('passwordReset')
              return (
                <div className="mt-2 px-3 py-3 space-y-2 border border-navy-700 rounded-lg bg-navy-800/60">
                  <p className="text-xs text-slate-300 font-medium">{guide.title}</p>
                  {guide.lines.map((line) => (
                    <p key={line} className="text-[0.6875rem] text-slate-400 leading-snug">{line}</p>
                  ))}
                  <div className="flex items-center gap-3 pt-0.5">
                    <button
                      type="button"
                      onClick={() => openExternal(guide.cta.url)}
                      className="px-2.5 py-1 text-[0.6875rem] font-semibold rounded-lg bg-alpha-600/20 border border-alpha-500/50 text-alpha-200 hover:bg-alpha-600/30 hover:text-alpha-100 transition-colors"
                    >
                      {guide.cta.label}
                    </button>
                    <a href={guide.telHref} className="text-[0.6875rem] text-slate-400 hover:text-slate-200">
                      {guide.phoneText}
                    </a>
                    <button
                      type="button"
                      onClick={() => setShowFindId(false)}
                      className="ml-auto text-[0.6875rem] text-slate-500 hover:text-slate-300"
                    >
                      닫기
                    </button>
                  </div>
                </div>
              )
            })()}
          </div>
        )}

        {method === 'phone' ? (
          phoneStage === 'request' ? (
            <form onSubmit={handlePhoneRequest} className="space-y-4">
              <div>
                <label className="text-xs text-slate-400 mb-1.5 block">{RESET_ID_LABEL}</label>
                <input
                  type="text"
                  autoFocus
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={RESET_ID_PLACEHOLDER}
                  className={inputCls}
                />
              </div>
              <div>
                <label className="text-xs text-slate-400 mb-1.5 block">휴대폰 번호</label>
                <input
                  type="tel"
                  inputMode="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value.replace(/[^0-9-]/g, ''))}
                  placeholder="가입 시 입력한 번호 (010-0000-0000)"
                  className={inputCls}
                />
                {/* ★누르기 전에 말해 주는 자리 — 종전 0곳★ 색은 이 창이 이미 쓰는 `text-loss` 다. */}
                {phoneFieldNotice && (
                  <p className="mt-1.5 text-[0.6875rem] text-loss leading-snug">{phoneFieldNotice}</p>
                )}
              </div>
              {errorBox}
              {submitButton('인증번호 받기', phoneFieldNotice !== null)}
              <p className="text-[0.6875rem] text-slate-500 leading-snug">
                가입 시 입력한 휴대폰 번호와 일치하면 SMS로 인증번호가 발송됩니다.
                SNS(카카오·네이버·구글)로 가입하셨다면 <span className="text-alpha-400">SNS 버튼으로 로그인</span>하세요.
              </p>
            </form>
          ) : (
            <form onSubmit={handlePhoneConfirm} className="space-y-4">
              {notice && (
                <p className="text-xs text-slate-300 bg-alpha/10 border border-alpha/20 rounded-lg px-3 py-2">
                  {notice}
                </p>
              )}
              <div>
                <label className="text-xs text-slate-400 mb-1.5 block">
                  인증번호 ({RESET_CODE_LEN}자리)
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={RESET_CODE_LEN}
                  autoFocus
                  value={smsCode}
                  onChange={(e) => setSmsCode(e.target.value.replace(/\D/g, ''))}
                  placeholder={`SMS로 받은 인증번호 ${RESET_CODE_LEN}자리`}
                  className={inputCls}
                />
                {/* ★누르기 전에 말해 주는 자리 — 종전 0곳★ 자리·색·여백은 형제
                    이메일② 코드 칸 줄과 ★같은 하나★ 다. */}
                {smsCodeFieldNotice && (
                  <p className="mt-1.5 text-[0.6875rem] text-loss leading-snug">{smsCodeFieldNotice}</p>
                )}
              </div>
              {newPasswordFields}
              {errorBox}
              {submitButton('비밀번호 재설정', smsCodeFieldNotice !== null)}
              {/* 재전송 — 60초 쿨다운 (SMS 과금 폭탄 방지, 백엔드도 동일 쿨다운 적용) */}
              <button
                type="button"
                onClick={handleSmsResend}
                disabled={!resendReady(resendLeft, loading)}
                className="w-full text-xs text-slate-500 hover:text-slate-300 disabled:hover:text-slate-500 disabled:opacity-60 transition-colors"
              >
                {smsResendLabel(resendLeft)}
              </button>
              <p className="text-[0.6875rem] text-slate-500 leading-snug">
                인증번호는 5분간 유효합니다. 5회 실패 시 15분간 잠깁니다.
              </p>
              {/* 아이디/휴대폰 재입력 — 요청 단계로 복귀 */}
              <button
                type="button"
                onClick={() => { setPhoneStage('request'); setSmsCode(''); setError(''); setNotice('') }}
                className="w-full text-xs text-slate-500 hover:text-slate-300 transition-colors"
              >
                아이디·휴대폰 번호를 다시 입력할게요
              </button>
            </form>
          )
        ) : emailStage === 'request' ? (
          <form onSubmit={handleRequest} className="space-y-4">
            {/* 이메일 미입력 가입자 안내 — 무료체험은 이메일이 선택 항목 */}
            <p className="text-[0.6875rem] text-slate-400 bg-navy-800/60 border border-navy-700 rounded-lg px-3 py-2 leading-snug">
              가입 시 이메일을 입력하지 않으셨다면 코드를 받을 수 없습니다.
              <br />→ <span className="text-alpha-400">{RESET_PHONE_TAB_NAME}</span> 탭을 이용해주세요.
            </p>
            <div>
              <label className="text-xs text-slate-400 mb-1.5 block">이메일</label>
              <input
                type="email"
                inputMode="email"
                autoFocus
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="가입한 이메일 입력"
                className={inputCls}
              />
              {/* ★누르기 전에 말해 주는 자리 — 종전 0곳★ 색은 이 창이 이미 쓰는 `text-loss` 다. */}
              {emailFieldNotice && (
                <p className="mt-1.5 text-[0.6875rem] text-loss leading-snug">{emailFieldNotice}</p>
              )}
            </div>
            {errorBox}
            {submitButton('재설정 코드 받기', emailFieldNotice !== null)}
          </form>
        ) : (
          <form onSubmit={handleConfirm} className="space-y-4">
            {notice && (
              <p className="text-xs text-slate-300 bg-alpha/10 border border-alpha/20 rounded-lg px-3 py-2">
                {notice}
              </p>
            )}
            <div>
              {/* ★라벨도 형제 탭처럼 자릿수를 적는다★ 종전엔 「재설정 코드」 하나여서
                  고객이 몇 자를 기다리는지 알 길이 없었다(휴대폰② 는 「인증번호 (6자리)」). */}
              <label className="text-xs text-slate-400 mb-1.5 block">
                재설정 코드 ({RESET_CODE_LEN}자리)
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={RESET_CODE_LEN}
                autoFocus
                value={code}
                /* ★숫자만 남긴다 — 휴대폰② 와 같은 손질★ 서버 코드는 `:06d` 라
                   숫자 아닌 글자가 섞인 값은 맞을 수가 없는데, 종전엔 그대로 나가
                   기회 하나를 깎았다(메일에서 「코드: 123456」 을 긁어 붙인 회). */
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                placeholder={`메일로 받은 코드 ${RESET_CODE_LEN}자리`}
                className={inputCls}
              />
              {/* ★누르기 전에 말해 주는 자리 — 종전 0곳★ 색은 이 창이 이미 쓰는 `text-loss` 다. */}
              {codeFieldNotice && (
                <p className="mt-1.5 text-[0.6875rem] text-loss leading-snug">{codeFieldNotice}</p>
              )}
            </div>
            {newPasswordFields}
            {errorBox}
            {submitButton('비밀번호 재설정', codeFieldNotice !== null)}
            {/* ★제자리 재전송 — 종전 0개★ 자리·모양·쿨다운 전부 형제 휴대폰② 와 같다.
                이 손잡이 하나가 ⟪다섯이 차서 429 로 막힌 회⟫ 를 푸는 길이다
                (`reset-request` 가 `reset_attempts` 를 0 으로 되돌린다). */}
            <button
              type="button"
              onClick={handleCodeResend}
              disabled={!resendReady(resendLeft, loading)}
              className="w-full text-xs text-slate-500 hover:text-slate-300 disabled:hover:text-slate-500 disabled:opacity-60 transition-colors"
            >
              {resetCodeResendLabel(resendLeft)}
            </button>
            {/* ★수명과 남은 기회를 적는 줄 — 종전 0곳★ 형제 휴대폰② 는 이미 적는다. */}
            <p className="text-[0.6875rem] text-slate-500 leading-snug">{RESET_CODE_TTL_NOTE}</p>
            {/* 코드 재요청 — 이메일 단계로 복귀 */}
            <button
              type="button"
              onClick={() => { setEmailStage('request'); setCode(''); setError('') }}
              className="w-full text-xs text-slate-500 hover:text-slate-300 transition-colors"
            >
              이메일을 다시 입력할게요
            </button>
          </form>
        )}
      </div>
    </div>
  )
}
