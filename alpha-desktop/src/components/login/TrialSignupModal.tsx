import { useState, useEffect, useRef } from 'react'
import { trialSignup, requestPhoneVerify, confirmPhoneVerify, checkBackendReady } from '../../api/backend'
import { apiErrorText } from '../../lib/apiErrorText'
import { backendReadyNote, type BackendReadyVerdict } from '../../lib/backendReadyNote'
import { networkFailText } from '../../lib/networkFailText'
import {
  signupPhoneFault,
  signupPhoneFieldNotice,
  signupPhoneOk,
} from '../../lib/signupPhoneRule'
import {
  signupPasswordFault,
  signupPasswordFieldNotice,
  signupUsernameFault,
  signupUsernameFieldNotice,
} from '../../lib/signupCredentialRule'
import { emailOk, emailFieldNotice } from '../../lib/signupEmailRule'
import {
  signupVerifyCodeDigits,
  signupVerifyCodeFault,
  signupVerifyCodeFieldNotice,
  signupVerifyConfirmEnabled,
} from '../../lib/signupVerifyCodeRule'
import {
  SIGNUP_PHONE_VERIFY_EXPIRED_NOTICE,
  SIGNUP_PHONE_VERIFY_VALID_NOTICE,
  signupPhoneVerifyReopen,
} from '../../lib/signupPhoneVerifyExpiry'
import {
  signupResendCooldownSec,
  signupResendLabel,
  signupResendReady,
} from '../../lib/signupPhoneResend'
import SocialLoginButtons from './SocialLoginButtons'

interface Props {
  onClose: () => void
  onSuccess: () => void
}

export default function TrialSignupModal({ onClose, onSuccess }: Props) {
  const [fullName, setFullName] = useState('')
  const [phone, setPhone] = useState('')
  /**
   * ★이메일 칸 — 종전 0곳이었다(2026-11-02 토니 실측)★ 이 칸이 없어서 PC 로
   * 가입한 고객은 전부 서버가 짓는 자리채움 주소(`{아이디}@trial.alpha-system.local`)
   * 를 받았다 — 그 주소는 카카오/네이버/구글의 진짜 이메일과 영원히 매칭되지
   * 않아, 같은 사람이 나중에 소셜 로그인을 하면 계정이 하나 더 생겼다. 폰
   * (`app/signup.tsx`)은 이미 이 칸이 있다 — 그 한 벌을 그대로 옮긴다
   * (`lib/signupEmailRule`). 선택 칸이라 비워 둬도 종전 그대로 가입된다.
   */
  const [email, setEmail] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [consent, setConsent] = useState(false)
  const [showPw, setShowPw] = useState(false)
  const [loading, setLoading] = useState(false)
  const [socialBusy, setSocialBusy] = useState(false)
  const [error, setError] = useState('')
  // #3 휴대폰 본인인증
  const [codeSent, setCodeSent] = useState(false)
  const [otpCode, setOtpCode] = useState('')
  const [phoneVerified, setPhoneVerified] = useState(false)
  const [otpBusy, setOtpBusy] = useState(false)
  /**
   * ★[재발송] 이 풀리기까지 남은 초 — 종전 0곳(2026-10-08 · 조각 `ᵈʳᵛ-ˢᵘᵖʳˢⁿᵈᶜᵈ`)★
   *
   * 서버는 60초 쿨다운과 ⟪하루 5통⟫ 상한을 둘 다 갖고 있고(`auth.py:753`·`:759`)
   * 성공한 회에 남은 초를 `resend_after` 로 ★내려준다★(`:788`). 그 칸을 읽는 자리가
   * PC·폰 전체에 0곳이라, 응답이 오는 순간부터 [재발송] 이 다시 멀쩡히 눌렸다 —
   * 60초 안에 누르면 아무것도 안 나가고 429 한 줄이 ★약관 체크박스 아래★ 에 서고,
   * 넘겨 누르면 ★하루 다섯 중 하나가 깎였다★(다섯이 차면 그날 가입을 못 한다).
   * 판정·글자·초는 `lib/signupPhoneResend` 한 벌이 쥐고, 그 괄호 토막은 같은 앱
   * 「비밀번호 재설정」 두 갈래가 쓰는 글자 ★그대로★ 다(새 어휘 0글자).
   */
  const [resendLeft, setResendLeft] = useState(0)
  // 모달이 닫힌 뒤 늦게 도착한 응답이 화면 전이를 일으키지 않도록 가드(stale closure 방지)
  const closedRef = useRef(false)

  /**
   * ★누르기 전에 말한다 — PC 가입 창에도(2026-09-25, 조각 ᵈʳᵛ-h⁴ᵐ⁵¹⑶)★
   *
   * ★지어낸 문제가 아니다 — 소스로 셌고 운영에서 실측했다(추측 0건)★
   *   `checkBackendReady` 를 부르는 자리는 PC 전체에 `Step1Login.tsx:42` **하나**였다
   *   (`git grep checkBackendReady alpha-desktop/src` — 맞는 자리 1곳). 폰은 같은 구멍을
   *   2026-09-24 에 이미 메웠는데(`45bbadf2f` · `app/signup.tsx`) **PC 가입 창은 안 셌다**
   *   — 「한쪽이 이미 고친 자국」 부류 그대로다.
   *   그동안 운영 DB 는 2026-09-22 16:00 부터 죽어 있고(`GET /health` → `status:"degraded"` ·
   *   `db:"error"` · Neon 쿼터 초과 · 이 회차가 직접 찔렀다), 무료체험 가입은 로그인과
   *   **같은 DB** 를 탄다.
   * ★PC 는 폰보다 먼저 막힌다★ 이 창의 첫 요청은 [가입하기] 가 아니라
   *   **[인증번호 받기]**(`requestPhoneVerify`)다. 고객은 이름과 휴대폰을 적고 그 버튼을
   *   누른 뒤에야 「인증번호 발송 실패」를 만났고, 그 말은 제 번호를 의심하게 만든다 —
   *   서버가 제 DB 를 못 쓰는 것인데.
   * ★판정도 문구도 한 벌이다★ 로그인 화면과 **같은** `checkBackendReady` ·
   *   `backendReadyNote` 를 부른다. 새 어휘는 0줄이다 — 제목 조각
   *   「가입할 수 없습니다」는 폰 가입 화면이 이미 쓰는 그 말이고, 본문은 백엔드가 이
   *   상황에서 고객에게 이미 보내는 말 그대로다(`lib/backendReadyNote`).
   * ★창을 막지 않는다★ 답을 기다리는 동안에도, `db-down` 인 동안에도 입력칸과
   *   [인증번호 받기]·[가입하기] 는 그대로 산다 — 판정이 낡았을 수 있고, 막으면 살아난
   *   서버에 들어갈 수 있는 고객까지 막는다(§178).
   * ★닿지 못한 회에는 아무 말도 안 한다★ 그 회의 판정은 `unknown` 이고, 그 말은 누른 뒤
   *   `networkFailText` 가 이미 한다 — 판정을 두 벌로 두지 않는다.
   */
  const [readyVerdict, setReadyVerdict] = useState<BackendReadyVerdict>('unknown')
  useEffect(() => {
    checkBackendReady().then(setReadyVerdict)
  }, [])

  // 재발송 쿨다운 카운트다운 — 형제 `PasswordResetModal.tsx:157` 과 ★같은 꼴★ 이다.
  useEffect(() => {
    if (resendLeft <= 0) return
    const t = setTimeout(() => setResendLeft((s) => s - 1), 1000)
    return () => clearTimeout(t)
  }, [resendLeft])

  /**
   * ★누르기 전에 말한다 — 연락처 칸에도(2026-10-03, 조각 ᵈʳᵛ-ˢᵘᵖʰᵈᵍᵗ ㊂)★
   *
   * 종전 앞문은 `!phone.trim()` 하나여서 ★숫자를 0번 셌다★ — 칸이 `[^0-9-]` 를
   * 털어 내므로 「-」 한 글자, 「010」, 「010-123」 이 전부 지나가 그 토막 번호가
   * ★계정의 연락처로 박혔다★(서버 가입 경로의 검사도 「숫자 한 글자」 다).
   * 이 창은 이메일을 아예 묻지 않아 ★비밀번호를 잊으면 돌아올 문이 0개★ 가 된다.
   * 판정·자릿수·문장은 `lib/signupPhoneRule` 한 벌이 쥐고, 그 한 벌은 서버
   * `phone-verify/request` 가 내는 것 그대로다 — 새 어휘 0글자.
   * ★바로 옆 [인증번호 받기] 의 잠김도 같은 한 벌로 바꿨다★ 종전에는 이 JSX 안에
   * `length < 10` 이 숫자로 박혀 있어, 잠긴 까닭을 말하는 자리가 ★0곳★ 이었다.
   */
  const phoneFieldNotice = signupPhoneFieldNotice(phone)
  // 치는 동안 칸 아래에 적히는 한 줄 — 비었거나 통과하는 값이면 null 이라 말이 없다.
  const emailNotice = emailFieldNotice(email)
  // ★누르기 전에 말한다 — 이 두 칸은 종전 0곳이었다(조각 ᵈʳᵛ-ˢᵘᵖᶜʳᵈ)★
  //   판정·자릿수·문장은 `lib/signupCredentialRule` 한 벌이 쥐고, 그 한 벌은 서버
  //   `auth.py` `_trial_signup_core` 의 두 줄(`:139`·`:141`)과 글자 그대로 같다.
  const usernameFieldNotice = signupUsernameFieldNotice(username)
  const passwordFieldNotice = signupPasswordFieldNotice(password)
  // ★인증번호 칸만 ‹왜 흐린가› 를 적을 자리가 0곳이었다(조각 ᵈʳᵛ-ˢᵘᵖᵛᶜᵈ ㊁)★
  //   단추는 종전에도 잠겼다 — 그래서 기회가 깎인 적은 없다. 없던 것은 ★까닭★ 이다.
  //   자릿수·문장은 「비밀번호 재설정」 휴대폰② 가 쓰는 한 벌 그대로다(새 어휘 0단어).
  const otpFieldNotice = signupVerifyCodeFieldNotice(otpCode)

  const onRequestCode = async () => {
    // ★잠금과 손잡이가 같은 답을 본다★ 단추가 이미 잠기므로 이 문이 막는 회는
    //   드물지만(엔터·스페이스), 막는 회에 ★한 통도 안 나가야★ 한다.
    if (!signupResendReady(resendLeft, otpBusy)) return
    setError(''); setOtpBusy(true)
    try {
      // ★남은 초를 지어내지 않는다★ 서버가 `resend_after` 로 말해 준 값을 쓰고,
      //   그 칸이 없는 회에만 형제와 같은 60초로 떨어진다(`signupResendCooldownSec`).
      const res = await requestPhoneVerify(phone.replace(/[^0-9]/g, ''))
      setCodeSent(true)
      setResendLeft(signupResendCooldownSec(res))
    } catch (err) {
      // 종전에는 `err.message` 를 그대로 실어 백엔드에 못 닿으면 고객이 영어
      // `Failed to fetch` 를 읽었다 — 무료체험 가입 화면의 첫 요청이 이 버튼이다.
      setError(networkFailText(err, apiErrorText(err, '인증번호 발송 실패')))
    } finally { setOtpBusy(false) }
  }
  const onConfirmCode = async () => {
    // ★잠금과 글자를 한 벌에서 낸다★ 단추가 이미 잠기므로 이 문이 막는 회는 드물지만,
    //   흐린 단추와 그 까닭이 어긋날 수 없게 둘을 같은 판정에서 낸다.
    const codeFault = signupVerifyCodeFault(otpCode)
    if (codeFault) { setError(codeFault); return }
    setError(''); setOtpBusy(true)
    try {
      await confirmPhoneVerify(phone.replace(/[^0-9]/g, ''), otpCode)
      setPhoneVerified(true)
    } catch (err) {
      setError(networkFailText(err, apiErrorText(err, '인증번호 확인 실패')))
    } finally { setOtpBusy(false) }
  }

  // ESC 로 닫기 — 진행 중이면 무시(요청 완료 후 늦은 성공이 전이시키는 것 방지)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading && !socialBusy) { closedRef.current = true; onClose() }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, loading, socialBusy])

  const safeClose = () => { closedRef.current = true; onClose() }
  const guardSuccess = () => { if (!closedRef.current) onSuccess() }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    // 클라 검증
    if (!fullName.trim()) {
      setError('이름을 입력해주세요.')
      return
    }
    const phoneFault = signupPhoneFault(phone)
    if (phoneFault) {
      setError(phoneFault)
      return
    }
    // ★서버와 같은 판정으로 걸고, 서버가 돌려보내는 그 두 문장을 그대로 말한다★
    //   (칸 아래에 이미 적혀 있다 — 이 줄은 안 읽고 누른 회의 마지막 문이다.)
    if (!emailOk(email)) {
      setError(emailFieldNotice(email) ?? '')
      return
    }
    const usernameFault = signupUsernameFault(username)
    if (usernameFault) {
      setError(usernameFault)
      return
    }
    const passwordFault = signupPasswordFault(password)
    if (passwordFault) {
      setError(passwordFault)
      return
    }
    if (!consent) {
      setError('개인정보 수집·이용 및 이용약관에 동의해주세요.')
      return
    }

    setLoading(true)
    setError('')
    try {
      await trialSignup({
        full_name: fullName.trim(),
        phone: phone.trim(),
        // 빈 칸이면 보내지 않는다 — 서버가 `data.email or ""`로 받아 비어 있으면
        // 여전히 자리채움 주소를 짓는다(선택 칸, 종전 동작 그대로).
        email: email.trim() || undefined,
        username: username.trim(),
        password,
        consent,
      })
      setLoading(false)
      guardSuccess()
    } catch (err) {
      setLoading(false)
      // 판정문·문장 그대로 `lib/networkFailText.ts` 로 옮겼다(동작 동일).
      const shown = networkFailText(err, apiErrorText(err, '가입 실패'))
      /**
       * ★본인인증이 삭은 회에는 ⟪다시 인증할 길⟫ 을 열어 준다(2026-10-08 · 조각 ᵈʳᵛ-ˢᵘᵖᵛʳᶠᵉˣᵖ)★
       *
       * 서버는 본인인증을 30분만 인정한다(`auth.py:703` `within_min=30`) — 넘기면
       * 403 「휴대폰 본인인증을 먼저 완료해주세요.」 다. 그런데 종전 화면은 그 회에
       * ★아무것도 되돌리지 않아★ 연락처 칸(`disabled={phoneVerified}`)과
       * [인증번호 받기](`disabled={… || phoneVerified || …}`) 가 잠긴 채 「✓ 휴대폰
       * 본인인증 완료」 를 계속 그렸다. `setPhoneVerified(false)` 를 부르는 유일한 자리가
       * ★그 잠긴 칸의 `onChange`★ 였으므로 되돌아갈 길이 ⟪0곳⟫ 이었다 — 창을 닫고
       * 이름·연락처·아이디·비밀번호를 처음부터 다시 적는 것이 유일한 길이었다.
       * ★적어 둔 값은 한 글자도 안 지운다★ 되돌리는 것은 인증 상태 셋뿐이고,
       * 이름·아이디·비밀번호·약관·연락처 ★숫자★ 는 그대로 남는다.
       */
      if (signupPhoneVerifyReopen(err, shown)) {
        setPhoneVerified(false)
        setCodeSent(false)
        setOtpCode('')
        setError(SIGNUP_PHONE_VERIFY_EXPIRED_NOTICE)
        return
      }
      setError(shown)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4"
      onClick={() => { if (!loading && !socialBusy) safeClose() }}
    >
      <div
        /* 조각 ㋸⁗³ᵐ²ᶠ — PasswordResetModal 과 같은 병. 창730 은 100%(인증번호 칸이 열린
           상태)부터, 창1040 도 145% 에서 잘렸고 SNS 간편가입 3버튼이 화면 밖이었다.
           max-h-full+overflow 로 잘리는 대신 카드 안에서 스크롤한다. */
        className="relative w-full max-w-sm max-h-full overflow-y-auto bg-navy-900 border border-navy-700 rounded-2xl p-8 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Close */}
        <button
          type="button"
          onClick={safeClose}
          className="absolute right-4 top-4 text-slate-500 hover:text-slate-300 transition-colors"
          aria-label="닫기"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>

        {/* Header */}
        <div className="text-center mb-6">
          <div className="w-14 h-14 bg-gradient-to-br from-alpha to-alpha-dark rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg shadow-alpha/25">
            <span className="text-white text-2xl italic font-bold">α</span>
          </div>
          <h2 className="text-lg font-bold text-bright">7일 무료체험 시작</h2>
          <p className="text-xs text-slate-400 mt-1">카드 등록 없이 바로 시작</p>
        </div>

        {/* ★서버에는 닿았는데 서버가 제 DB 를 못 쓰는 회(조각 ᵈʳᵛ-h⁴ᵐ⁵¹⑶)★
            폰 가입 화면(`alpha-mobile/app/signup.tsx`)의 같은 줄과 **본문이 한 글자도
            같다**(`lib/backendReadyNote`). 닿지도 못한 회는 여기 안 온다 — 그 회의
            판정은 `unknown` 이라 아무것도 안 그리고, 누른 뒤 `networkFailText` 가 말한다.
            첫 입력칸 **위**에 둔다 — 다 채운 뒤에 읽으면 이미 버린 것이다. */}
        {backendReadyNote(readyVerdict) && (
          <p className="text-xxs text-loss bg-loss/10 border border-loss/20 rounded-lg px-3 py-2 mb-4">
            🔴 지금은 가입할 수 없습니다 — {backendReadyNote(readyVerdict)}
          </p>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* 이름 */}
          <div>
            <label className="text-xs text-slate-400 mb-1.5 block">이름</label>
            <input
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="이름 입력"
              className="w-full bg-navy-800 border border-navy-600 rounded-lg px-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-alpha-500 transition-colors"
            />
          </div>

          {/* 연락처 + #3 휴대폰 본인인증 */}
          <div>
            <label className="text-xs text-slate-400 mb-1.5 block">연락처 (본인인증)</label>
            <div className="flex gap-2">
              <input
                type="tel"
                inputMode="tel"
                value={phone}
                /* ★번호를 고치면 쿨다운도 걷는다★ 서버의 60초는 ⟪그 번호⟫ 에 걸린
                   것이므로(`auth.py:749` 가 `phone` 으로 찾는다), 다른 번호를 적은
                   고객을 앞 번호의 쿨다운으로 잡아 두는 것은 거짓이다. */
                onChange={(e) => { setPhone(e.target.value.replace(/[^0-9-]/g, '')); setPhoneVerified(false); setCodeSent(false); setResendLeft(0) }}
                placeholder="010-0000-0000"
                disabled={phoneVerified}
                className="flex-1 min-w-0 bg-navy-800 border border-navy-600 rounded-lg px-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-alpha-500 transition-colors disabled:opacity-60"
              />
              <button
                type="button"
                onClick={onRequestCode}
                disabled={
                  phoneVerified ||
                  !signupPhoneOk(phone) ||
                  !signupResendReady(resendLeft, otpBusy)
                }
                className="shrink-0 px-3 py-2 rounded-lg bg-navy-700 hover:bg-navy-600 border border-navy-500 text-xs text-slate-200 disabled:opacity-50"
              >
                {/* ★잠긴 까닭을 단추가 제 글자로 말한다 — 종전 「재발송」 한 마디였다★
                    글자·초는 `lib/signupPhoneResend` 한 벌이고, 괄호 토막은 같은 앱
                    「비밀번호 재설정」 이 쓰는 그것 그대로다(새 어휘 0글자). */}
                {phoneVerified
                  ? '인증완료'
                  : codeSent
                    ? signupResendLabel(resendLeft)
                    : '인증번호 받기'}
              </button>
            </div>
            {/* ★누르기 전에 말해 주는 자리 — 종전 0곳★ 색은 이 창이 이미 쓰는 `text-loss` 다. */}
            {/* ★누르기 전에 말해 주는 자리 — 종전 0곳★ 색은 이 창이 이미 쓰는 `text-loss` 다. */}
            {phoneFieldNotice && (
              <p className="mt-1.5 text-[0.6875rem] text-loss leading-snug">{phoneFieldNotice}</p>
            )}
            {codeSent && !phoneVerified && (
              <>
                <div className="flex gap-2 mt-2">
                  <input
                    value={otpCode}
                    onChange={(e) => setOtpCode(signupVerifyCodeDigits(e.target.value))}
                    placeholder="인증번호 6자리"
                    inputMode="numeric"
                    className="flex-1 min-w-0 bg-navy-800 border border-navy-600 rounded-lg px-4 py-2 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-alpha-500"
                  />
                  <button
                    type="button"
                    onClick={onConfirmCode}
                    disabled={!signupVerifyConfirmEnabled(otpCode, otpBusy)}
                    className="shrink-0 px-4 py-2 rounded-lg bg-alpha-500 hover:bg-alpha-600 text-white text-xs font-bold disabled:opacity-50"
                  >확인</button>
                </div>
                {/* ★누르기 전에 말해 주는 자리 — 종전 0곳★ 자리·style 은 이웃
                    연락처·아이디·비밀번호 줄이 쓰는 한 벌 그대로고(새 색 0개),
                    칸이 비어 있는 회는 ★0픽셀★ 이다. */}
                {otpFieldNotice && (
                  <p className="mt-1.5 text-[0.6875rem] text-loss leading-snug">{otpFieldNotice}</p>
                )}
              </>
            )}
            {/* ★삭기 전에 미리 말한다(조각 ᵈʳᵛ-ˢᵘᵖᵛʳᶠᵉˣᵖ)★ 서버가 인정하는 창은 30분이다
                (`auth.py:703` `within_min=30`) — 종전에는 그 숫자를 말하는 자리가 0곳이라
                고객은 ⟪완료⟫ 로 읽고 약관을 읽다가 403 을 만났다. 새 색 0개 · 새 줄 0개
                (같은 줄에 `text-slate-500` 토막으로 잇는다). */}
            {phoneVerified && (
              <div className="text-[0.6875rem] text-profit mt-1">
                ✓ 휴대폰 본인인증 완료 <span className="text-slate-500">{SIGNUP_PHONE_VERIFY_VALID_NOTICE}</span>
              </div>
            )}
          </div>

          {/* 이메일 (선택) — lib/signupEmailRule 참고. 비워도 가입된다. */}
          <div>
            <label className="text-xs text-slate-400 mb-1.5 block">
              이메일 <span className="text-slate-600">(선택)</span>
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="example@email.com"
              className="w-full bg-navy-800 border border-navy-600 rounded-lg px-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-alpha-500 transition-colors"
            />
            {/* ★비워 두면 말이 없다★ 형식이 틀렸을 때만, «왜 적으면 좋은지»까지 함께. */}
            {emailNotice ? (
              <p className="mt-1.5 text-[0.6875rem] text-loss leading-snug">{emailNotice}</p>
            ) : (
              <p className="mt-1.5 text-[0.6875rem] text-slate-500 leading-snug">
                나중에 비밀번호를 잊으셨을 때 이 주소로 재설정하거나, 카카오·네이버·구글로
                로그인할 때 같은 계정으로 이어집니다.
              </p>
            )}
          </div>

          {/* 아이디 */}
          <div>
            <label className="text-xs text-slate-400 mb-1.5 block">아이디</label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="아이디 입력 (4자 이상)"
              className="w-full bg-navy-800 border border-navy-600 rounded-lg px-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-alpha-500 transition-colors"
            />
            {usernameFieldNotice && (
              <p className="mt-1.5 text-[0.6875rem] text-loss leading-snug">{usernameFieldNotice}</p>
            )}
          </div>

          {/* 비밀번호 */}
          <div>
            <label className="text-xs text-slate-400 mb-1.5 block">비밀번호</label>
            <div className="relative">
              <input
                type={showPw ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="비밀번호 입력 (4자 이상)"
                className="w-full bg-navy-800 border border-navy-600 rounded-lg px-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-alpha-500 transition-colors pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPw(!showPw)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 transition-colors"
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
            {passwordFieldNotice && (
              <p className="mt-1.5 text-[0.6875rem] text-loss leading-snug">{passwordFieldNotice}</p>
            )}
          </div>

          {/* 동의 */}
          <label className="flex items-start gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
              className="w-3.5 h-3.5 mt-0.5 rounded accent-alpha"
            />
            <span className="text-xs text-slate-400 leading-snug">
              <span className="text-alpha-400">[필수]</span> 개인정보 수집·이용 및 이용약관 동의
            </span>
          </label>

          {error && (
            <p className="text-xs text-loss bg-loss/10 border border-loss/20 rounded-lg px-3 py-2">{error}</p>
          )}

          <button
            type="submit"
            disabled={loading || socialBusy}
            className="w-full bg-alpha-500 hover:bg-alpha-600 disabled:bg-alpha-700/60 text-white font-semibold py-2.5 rounded-lg transition-colors text-sm flex items-center justify-center gap-2"
          >
            {loading ? (
              <>
                <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
                </svg>
                가입 중...
              </>
            ) : '무료체험 시작하기'}
          </button>
        </form>

        {/* SNS 간편가입 — 카카오/네이버/구글 계정으로 바로 무료체험 시작.
            폼 제출 중이면 비활성화, 약관 미동의 시 시작 차단(폼과 동일 기준). */}
        <SocialLoginButtons
          onSuccess={guardSuccess}
          onError={setError}
          disabled={loading}
          onBusyChange={setSocialBusy}
          guard={() => (consent ? null : '개인정보 수집·이용 및 이용약관에 동의해주세요.')}
        />
      </div>
    </div>
  )
}
