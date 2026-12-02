import { useState, useEffect } from 'react'
import { login as backendLogin, checkBackendHealth, checkBackendReady } from '../../api/backend'
import { useEnvSettingsStore } from '../../store/useEnvSettingsStore'
import { apiErrorText } from '../../lib/apiErrorText'
import { NETWORK_FAIL_REASON, NETWORK_FAIL_TEXT } from '../../lib/networkFailText'
import { backendReadyNote, type BackendReadyVerdict } from '../../lib/backendReadyNote'
import { findIdGuide } from '../../lib/findIdGuide'
import { LOGIN_ID_BLANK_NOTE, LOGIN_ID_LABEL, LOGIN_ID_PLACEHOLDER, loginIdIsBlank, loginIdToSend } from '../../lib/loginIdInput'
import TrialSignupModal from './TrialSignupModal'
import PasswordResetModal from './PasswordResetModal'
import SocialLoginButtons from './SocialLoginButtons'
import SystemTradingInfoModal from './SystemTradingInfoModal'

/** 바깥 주소는 기본 브라우저로 연다(`MyLicenseModal` 과 같은 방식). */
const openExternal = (url: string) => {
  if (window.electronAPI?.openExternal) window.electronAPI.openExternal(url)
  else window.open(url, '_blank', 'noopener')
}

interface Props {
  /** 로그인한 회원 id 를 함께 넘긴다 — 온보딩 표시 여부를 계정별로 판단하기 위함. */
  onNext: (userId?: number | null) => void
  /** 이 화면을 떠나는 이유가 «가입» 일 때만 불린다 — 다음 단계가 그 사실을 말하기 위함
   *  (조각 ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³, `lib/signupDoneNote`).
   *  ★로그인·SNS 로그인에서는 부르지 않는다★ 그 고객은 가입한 적이 없다. */
  onSignedUp?: () => void
}

export default function Step1Login({ onNext, onSignedUp }: Props) {
  // ★저장해 둔 아이디도 같은 한 벌로 고른다(조각 `ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽¹⁷⁾`)★ 공백이 섞인 값이
  //   칸에 다시 앉아 매번 같은 401 을 받는 회를 만들지 않는다.
  const [username, setUsername] = useState(() => loginIdToSend(localStorage.getItem('alpha_saved_id') || ''))
  const [password, setPassword] = useState('')
  const [saveId, setSaveId] = useState(() => !!localStorage.getItem('alpha_saved_id'))
  // ★이 체크 상태를 실제로 쓴다(2026-11-02 실사용 버그 수정)★ 예전에는 `useState`
  //   값만 있고 저장·복원 어디에도 안 쓰여 눌러도 아무 일이 없는 죽은 체크박스였다
  //   (`grep -rn autoLogin src` — 선언·렌더 두 곳 말고 0곳). 이제 `alpha_saved_id`
  //   와 같은 자리(로그인 성공 시)에 저장하고, `useAppStore.bootScreen()` 이 완전
  //   재시작(앱을 껐다 켬)에서 로그인 화면을 건너뛸지 판단할 때 이 값을 읽는다
  //   (`lib/sessionRestore`). 같은 실행 안의 새로고침은 이 값과 무관하게 이미 풀린다.
  const [autoLogin, setAutoLogin] = useState(() => localStorage.getItem('alpha_auto_login') === '1')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [showPw, setShowPw] = useState(false)
  const [backendOnline, setBackendOnline] = useState<boolean | null>(null)
  /** 서버가 **지금** 로그인을 처리할 수 있는가 (조각 ᵈʳᵛ-h⁴ᵐ⁵). `unknown` 이면 아무 말도 안 한다. */
  const [readyVerdict, setReadyVerdict] = useState<BackendReadyVerdict>('unknown')
  const [showTrial, setShowTrial] = useState(false)
  const [showReset, setShowReset] = useState(false)
  const [resetDone, setResetDone] = useState(false)
  const [showStInfo, setShowStInfo] = useState(false)
  /** 「아이디 찾기」 안내를 펼쳤는가 (조각 `ᵈʳᵛ-h⁴ᵐ⁶¹⑺³` · `lib/findIdGuide`). */
  const [showFindId, setShowFindId] = useState(false)

  useEffect(() => {
    checkBackendHealth().then(setBackendOnline)
    // ★누르기 전에 말한다(2026-09-24, 조각 ᵈʳᵛ-h⁴ᵐ⁵)★ 위 `checkBackendHealth()` 는
    //   DB 를 안 찌르는 `/api/health` 라, 운영 DB 가 죽어 있어도 늘 「살아 있다」였다.
    //   그동안 고객은 비밀번호를 치고 기다린 **뒤에야** 실패를 만났고, 화면 문구가
    //   「로그인 실패: …」라 제 비밀번호를 의심했다. 근거는 `lib/backendReadyNote` 에.
    checkBackendReady().then(setReadyVerdict)
  }, [])

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault()
    // ★보낼 값은 순수함수 한 벌이 고른다(2026-09-26, 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽¹⁷⁾`)★
    //   종전 이 자리는 칸의 값을 **그대로** 보냈다. 그런데 서버는
    //   `User.username == data.username` 으로 정확히 맞추므로(`auth_service:122`)
    //   붙여 넣기로 따라온 공백 한 칸에 401 「아이디 또는 비밀번호가 올바르지
    //   않습니다」가 났다 — 비밀번호가 멀쩡한 고객이 제 비밀번호를 의심했다.
    //   같은 PC 앱의 가입(`TrialSignupModal:125`)·비번 재설정(`PasswordResetModal:175`)
    //   과 폰(`app/login.tsx:345`)은 이미 떼고 보낸다. 근거는 `lib/loginIdInput` 에.
    const idToSend = loginIdToSend(username)
    if (loginIdIsBlank(username) || !password) {
      setError(LOGIN_ID_BLANK_NOTE)
      return
    }
    setLoading(true)
    setError('')

    // 실제 백엔드 인증만 허용 — 오프라인 무인증 통과 제거.
    // 로그인 응답 성공(토큰 저장) 시에만 다음 단계로 진입한다.
    try {
      const auth = await backendLogin(idToSend, password)
      if (saveId) localStorage.setItem('alpha_saved_id', idToSend)
      else        localStorage.removeItem('alpha_saved_id')
      // "자동 로그인" — 켠 채 로그인에 성공했을 때만 남긴다. 꺼진 채 로그인하면
      // 지워 둔다(이전에 켜 둔 적이 있어도, 지금 고객 뜻은 "끄기" 다).
      if (autoLogin) localStorage.setItem('alpha_auto_login', '1')
      else            localStorage.removeItem('alpha_auto_login')
      setBackendOnline(true)
      setLoading(false)
      // ★PC·폰 설정 동기화(2026-10-11)★ 로그인 직후 서버 공통값을 당겨온다 —
      //   화면 전환(onNext)을 기다리게 하지 않는다(베스트에포트, 실패해도 로컬
      //   값으로 그대로 진행된다).
      void useEnvSettingsStore.getState().syncFromServer()
      onNext(auth?.user_id ?? null)
    } catch (err) {
      setLoading(false)
      const msg = (err instanceof Error) ? err.message : String(err)
      if (msg.includes('401') || msg.includes('Unauthorized')) {
        setError('아이디 또는 비밀번호가 일치하지 않습니다.')
      } else if (msg.includes('Failed to fetch') || msg.includes('NetworkError') || msg.includes('network')) {
        setBackendOnline(false)
        // ★말은 제품 한 벌을 쓴다(2026-09-20)★ 종전 문장은 고객 탓으로 단정했다.
        setError(NETWORK_FAIL_TEXT)
      } else {
        // 종전에는 `msg` 를 그대로 실어 고객이 `로그인 실패: /api/auth/login → 500:
        // {"detail":"…"}` 를 읽었다 — `login` 은 `apiFetch`(backend.ts:253) 라
        // 내부 경로와 JSON 껍데기가 같이 실린다. 표시 직전에만 걷어낸다(조각 ㋕ᵉ³).
        // ★위 두 갈래(401 분기·네트워크)는 건드리지 않았다★ 저기는 `msg` 원문으로
        // 판정하고, 401 은 `backend.ts` 의 throw 형식에 의존하는 분기다.
        setError(`로그인 실패: ${apiErrorText(err, '잠시 후 다시 시도해주세요')}`)
      }
    }
  }

  return (
    <>
    <div className="bg-navy-900 border border-navy-700 rounded-2xl p-8 shadow-2xl">
      {/* Logo */}
      <div className="text-center mb-8">
        <div className="w-16 h-16 bg-gradient-to-br from-alpha to-alpha-dark rounded-2xl flex items-center justify-center mx-auto mb-4 shadow-lg shadow-alpha/25">
          <span className="text-white text-3xl italic font-bold">α</span>
        </div>
        <h1 className="text-xl font-bold text-bright">핀큐AI</h1>
        <p className="text-xs text-slate-400 mt-1 flex items-center justify-center gap-1.5">
          시스템 트레이딩 플랫폼
          {/* ? 도움말 — 시스템 트레이딩이 처음인 사용자용 설명 모달 */}
          <button
            type="button"
            onClick={() => setShowStInfo(true)}
            title="시스템 트레이딩이 뭔가요?"
            className="w-4 h-4 rounded-full bg-navy-700 hover:bg-alpha-500 text-slate-400 hover:text-white text-[0.625rem] font-bold leading-none flex items-center justify-center transition-colors"
            aria-label="시스템 트레이딩 설명 보기"
          >?</button>
        </p>
      </div>

      <form onSubmit={handleLogin} className="space-y-4">
        {/* Username */}
        <div>
          <label className="text-xs text-slate-400 mb-1.5 block">{LOGIN_ID_LABEL}</label>
          <input
            type="text"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            placeholder={LOGIN_ID_PLACEHOLDER}
            className="w-full bg-navy-800 border border-navy-600 rounded-lg px-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-alpha-500 transition-colors"
          />
        </div>

        {/* Password */}
        <div>
          <label className="text-xs text-slate-400 mb-1.5 block">비밀번호</label>
          <div className="relative">
            <input
              type={showPw ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="비밀번호 입력"
              className="w-full bg-navy-800 border border-navy-600 rounded-lg px-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 focus:outline-none focus:border-alpha-500 transition-colors pr-10"
            />
            <button
              type="button"
              onClick={() => setShowPw(!showPw)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300 transition-colors"
            >
              {showPw ? (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/>
                  <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/>
                  <line x1="1" y1="1" x2="23" y2="23"/>
                </svg>
              ) : (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                  <circle cx="12" cy="12" r="3"/>
                </svg>
              )}
            </button>
          </div>
        </div>

        {/* Options */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-4">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={saveId}
                onChange={(e) => setSaveId(e.target.checked)}
                className="w-3.5 h-3.5 rounded accent-blue-500"
              />
              <span className="text-xs text-slate-400">아이디 저장</span>
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={autoLogin}
                onChange={(e) => setAutoLogin(e.target.checked)}
                className="w-3.5 h-3.5 rounded accent-blue-500"
              />
              <span className="text-xs text-slate-400">자동 로그인</span>
            </label>
          </div>
          <div className="flex items-center gap-3">
            {/* ★아이디를 잊은 고객에게 남는 것이 0곳이었다(조각 `ᵈʳᵛ-h⁴ᵐ⁶¹⑺³`)★
                PC 에는 이 손잡이가 애초에 없었고, 옆의 「비밀번호 찾기」는 **아이디를
                요구한다**(`PasswordResetModal:61` 이 기본 탭을 `'phone'` 으로 두고
                `:434` 가 아이디 칸을 그린다). 그래서 아이디를 잊은 고객은 아이디 칸을
                보며 멈췄다 — 무엇을 더 해 볼 수 있는지 화면이 한 글자도 안 말했다.
                ★없는 길을 가리키지 않는다★ 백엔드 아이디 찾기 라우트는 여전히 0곳이고
                이 손잡이는 서버를 한 번도 안 부른다. 문구 한 벌은 `lib/findIdGuide`. */}
            <button
              type="button"
              className="text-xs text-slate-400 hover:text-slate-200"
              onClick={() => setShowFindId((v) => !v)}
            >
              아이디 찾기
            </button>
            <button
              type="button"
              className="text-xs text-alpha-400 hover:text-alpha-300"
              onClick={() => { setResetDone(false); setShowReset(true) }}
            >
              비밀번호 찾기
            </button>
          </div>
        </div>

        {showFindId && (() => {
          const guide = findIdGuide()
          return (
            <div className="panel px-3 py-3 space-y-2 border border-navy-700 rounded-lg bg-navy-800/60">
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

        {resetDone && (
          <p className="text-xs text-success bg-success/10 border border-success/20 rounded-lg px-3 py-2">
            비밀번호 변경 완료 — 새 비밀번호로 로그인해주세요.
          </p>
        )}

        {error && (
          <p className="text-xs text-loss bg-loss/10 border border-loss/20 rounded-lg px-3 py-2">{error}</p>
        )}

        {backendOnline === false && (
          <p className="text-xxs text-loss bg-loss/10 border border-loss/20 rounded-lg px-3 py-2">
            {/* ★바로 위 사유 줄과 같은 말을 쓴다(2026-09-20)★ 종전에는 이 배너만
                「네트워크 상태를 확인해주세요」라 고객이 자기 공유기를 붙잡았다.
                권유(「잠시 후 다시 시도해 주세요」)는 위 줄이 이미 하므로 사유만 적는다. */}
            🔴 로그인할 수 없습니다 — {NETWORK_FAIL_REASON}
          </p>
        )}

        {/* ★서버에는 닿았는데 서버가 제 DB 를 못 쓰는 회(조각 ᵈʳᵛ-h⁴ᵐ⁵)★
            위 갈래(닿지도 못했다)와 **겹치지 않는다** — 닿지 못한 회의 `checkBackendReady()`
            는 `unknown` 이라 말을 안 한다. 문구는 백엔드가 이 상황에서 이미 고객에게
            보내는 말 그대로다(`lib/backendReadyNote`). 모르는 회에는 아무것도 안 그린다. */}
        {backendOnline !== false && backendReadyNote(readyVerdict) && (
          <p className="text-xxs text-loss bg-loss/10 border border-loss/20 rounded-lg px-3 py-2">
            🔴 지금은 로그인할 수 없습니다 — {backendReadyNote(readyVerdict)}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full bg-alpha-500 hover:bg-alpha-600 disabled:bg-alpha-700/60 text-white font-semibold py-2.5 rounded-lg transition-colors text-sm flex items-center justify-center gap-2"
        >
          {loading ? (
            <>
              <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"/>
              </svg>
              로그인 중...
            </>
          ) : '로그인'}
        </button>
      </form>

      {/* SNS 간편 로그인 (카카오·네이버·구글) — 백엔드 /api/auth/{provider} 연동 */}
      <SocialLoginButtons onSuccess={onNext} onError={setError} />

      <div className="mt-6 pt-4 border-t border-navy-700 text-center">
        <p className="text-xs text-slate-500">
          계정이 없으신가요?{' '}
          <button className="text-alpha-400 hover:text-alpha-300" onClick={() => setShowTrial(true)}>7일 무료체험 시작</button>
        </p>
      </div>
    </div>
    {showTrial && (
      <TrialSignupModal
        onClose={() => setShowTrial(false)}
        onSuccess={() => { setShowTrial(false); onSignedUp?.(); onNext() }}
      />
    )}
    {showReset && (
      <PasswordResetModal
        onClose={() => setShowReset(false)}
        onDone={() => { setShowReset(false); setResetDone(true) }}
      />
    )}
    {showStInfo && <SystemTradingInfoModal onClose={() => setShowStInfo(false)} />}
    </>
  )
}
