import { useState } from 'react'
import { applySocialTokens } from '../../api/backend'

// ─────────────────────────────────────────────────────────────────────────────
// 소셜 로그인 버튼 (카카오 · 네이버 · 구글) — 로그인/무료체험 공용.
//
// 흐름: 버튼 클릭 → electron 메인이 OAuth 창(BrowserWindow)을 열어 백엔드
//   /api/auth/{provider} 로 이동 → 사용자가 각 사에서 로그인 → 백엔드가
//   #access_token=...&refresh_token=... 프래그먼트로 302 리다이렉트 → 메인이
//   그 리다이렉트를 가로채 토큰을 추출해 반환 → 여기서 저장 후 onSuccess().
//
// ★보안★ 클라이언트 시크릿은 백엔드(.env/Render)에만 있고 데스크톱엔 없음.
//   데스크톱은 그저 백엔드 OAuth 시작 URL 을 열 뿐이라 키가 유출되지 않는다.
// ─────────────────────────────────────────────────────────────────────────────

type Provider = 'kakao' | 'naver' | 'google'

/** 마지막으로 성공한 소셜 제공자 저장 키 — 다음 로그인 때 '최근 접속' 말풍선 표시 */
const LAST_SOCIAL_KEY = 'finq_last_social'

function readLastSocial(): Provider | null {
  try {
    const v = localStorage.getItem(LAST_SOCIAL_KEY)
    return v === 'kakao' || v === 'naver' || v === 'google' ? v : null
  } catch {
    return null
  }
}

interface Props {
  /** 토큰 저장 성공 시 호출 — 로그인 화면은 onNext, 가입 모달은 onSuccess */
  onSuccess: () => void
  /** 실패 메시지를 부모 폼에 표시하고 싶을 때. 주면 내부 표시는 생략(이중표시 방지). */
  onError?: (msg: string) => void
  /** 부모가 바쁠 때(폼 제출 중 등) 소셜 버튼 비활성화 */
  disabled?: boolean
  /** 소셜 진행 상태를 부모에 알림 — 부모가 폼 제출을 막을 수 있게 */
  onBusyChange?: (busy: boolean) => void
  /** 시작 전 검증(예: 약관 동의). 오류 문자열을 반환하면 시작을 막고 그 메시지를 표시. */
  guard?: () => string | null
}

export default function SocialLoginButtons({ onSuccess, onError, disabled, onBusyChange, guard }: Props) {
  const [loading, setLoading] = useState<Provider | null>(null)
  const [localErr, setLocalErr] = useState('')
  // 마운트 시 1회만 읽음 — 로그인 성공 직후 갱신되면 어색하므로 렌더 기준 고정
  const [lastSocial] = useState<Provider | null>(readLastSocial)

  const report = (msg: string) => {
    // onError 가 있으면 부모가 표시하므로 내부 표시는 하지 않음(이중표시 방지).
    if (onError) onError(msg)
    else setLocalErr(msg)
  }

  const handle = async (provider: Provider) => {
    if (loading || disabled) return
    const guardErr = guard?.()
    if (guardErr) {
      report(guardErr)
      return
    }
    if (!window.electronAPI?.socialLogin) {
      report('소셜 로그인은 데스크톱 앱에서 이용할 수 있습니다.')
      return
    }
    setLoading(provider)
    setLocalErr('')
    onBusyChange?.(true)
    try {
      const r = await window.electronAPI.socialLogin(provider)
      if (r?.ok && r.access_token) {
        applySocialTokens(r.access_token, r.refresh_token)
        try { localStorage.setItem(LAST_SOCIAL_KEY, provider) } catch { /* noop */ }
        onSuccess()
      } else if (r?.error === 'cancelled') {
        // 사용자가 OAuth 창을 닫음 — 조용히 무시
      } else if (r?.error) {
        // 백엔드 오류 페이지/메인 프로세스가 전달한 한국어 메시지 그대로 표시
        report(r.error)
      } else {
        report('소셜 로그인 실패')
      }
    } catch {
      report('소셜 로그인 중 오류가 발생했습니다.')
    } finally {
      setLoading(null)
      onBusyChange?.(false)
    }
  }

  return (
    <div className="mt-5">
      <div className="flex items-center gap-3 mb-3">
        <div className="flex-1 h-px bg-navy-700" />
        <span className="text-[0.625rem] text-slate-500 whitespace-nowrap">SNS 계정으로 간편하게</span>
        <div className="flex-1 h-px bg-navy-700" />
      </div>

      <div className="grid grid-cols-3 gap-2">
        {/* 카카오 */}
        <button
          type="button"
          disabled={loading !== null || disabled}
          onClick={() => handle('kakao')}
          title="카카오로 시작"
          className="relative h-11 rounded-lg bg-[#FEE500] hover:brightness-95 disabled:opacity-60 flex items-center justify-center gap-1.5 transition-all"
        >
          {lastSocial === 'kakao' && <RecentBadge />}
          {loading === 'kakao' ? (
            <Spinner dark />
          ) : (
            <>
              <svg width="17" height="17" viewBox="0 0 24 24" fill="#191600" aria-hidden="true">
                <path d="M12 3C6.48 3 2 6.48 2 10.77c0 2.74 1.83 5.15 4.6 6.52-.15.53-.96 3.3-.99 3.52 0 0-.02.17.09.24.11.06.24.01.24.01.31-.04 3.63-2.38 4.2-2.79.6.09 1.22.13 1.86.13 5.52 0 10-3.48 10-7.77S17.52 3 12 3z" />
              </svg>
              <span className="text-[#191600] text-xs font-bold">카카오</span>
            </>
          )}
        </button>

        {/* 네이버 */}
        <button
          type="button"
          disabled={loading !== null || disabled}
          onClick={() => handle('naver')}
          title="네이버로 시작"
          className="relative h-11 rounded-lg bg-[#03C75A] hover:brightness-95 disabled:opacity-60 flex items-center justify-center gap-1.5 transition-all"
        >
          {lastSocial === 'naver' && <RecentBadge />}
          {loading === 'naver' ? (
            <Spinner />
          ) : (
            <>
              <svg width="13" height="13" viewBox="0 0 24 24" fill="#ffffff" aria-hidden="true">
                <path d="M16.27 12.85 7.53 0H0v24h7.73V11.15L16.47 24H24V0h-7.73v12.85z" />
              </svg>
              <span className="text-white text-xs font-bold">네이버</span>
            </>
          )}
        </button>

        {/* 구글 */}
        <button
          type="button"
          disabled={loading !== null || disabled}
          onClick={() => handle('google')}
          title="구글로 시작"
          className="relative h-11 rounded-lg bg-white hover:brightness-95 disabled:opacity-60 flex items-center justify-center gap-1.5 border border-navy-600 transition-all"
        >
          {lastSocial === 'google' && <RecentBadge />}
          {loading === 'google' ? (
            <Spinner dark />
          ) : (
            <>
              <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
              <span className="text-[#1f1f1f] text-xs font-bold">구글</span>
            </>
          )}
        </button>
      </div>

      {localErr && <p className="text-xs text-loss mt-2">{localErr}</p>}
    </div>
  )
}

/** '최근 접속' 말풍선 배지 — 마지막으로 성공한 소셜 제공자 버튼 위에 표시 */
function RecentBadge() {
  return (
    <span
      aria-hidden="true"
      className="absolute -top-2.5 left-1/2 -translate-x-1/2 z-10 pointer-events-none select-none"
    >
      <span className="relative block whitespace-nowrap rounded-full bg-alpha-500 px-2 py-[3px] text-[0.625rem] font-bold leading-none text-white shadow-md shadow-navy-950/50 ring-1 ring-navy-900/60">
        최근 접속
        {/* 말풍선 꼬리 */}
        <span className="absolute -bottom-[3px] left-1/2 h-1.5 w-1.5 -translate-x-1/2 rotate-45 bg-alpha-500" />
      </span>
    </span>
  )
}

function Spinner({ dark }: { dark?: boolean }) {
  const color = dark ? '#191600' : '#ffffff'
  return (
    <svg className="animate-spin w-4 h-4" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle className="opacity-25" cx="12" cy="12" r="10" stroke={color} strokeWidth="4" />
      <path className="opacity-75" fill={color} d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
    </svg>
  )
}
