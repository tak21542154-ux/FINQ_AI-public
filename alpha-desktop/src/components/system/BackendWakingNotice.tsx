import { useEffect, useState } from 'react'
import { BACKEND_WAKING_EVENT } from '../../api/backend'

/**
 * BackendWakingNotice — "서버 깨우는 중" 안내 배너.
 *
 * 운영 백엔드(Render 무료 플랜)는 무트래픽 15분이면 잠들고, 깨어나는 데 1분 남짓
 * 걸린다(2026-08-23 실측 64.6초). 조회 요청은 timedFetch 가 알아서 한 번 더 기다려
 * 주므로 **실패하지는 않지만**, 그 1분 동안 화면에 아무 표시가 없으면 고객은
 * "고장났다" 고 판단하고 앱을 닫는다 — 실제로는 정상 동작 중인데도.
 *
 * 그래서 기다리는 이유를 그대로 말해 준다. 진행률을 지어내지 않는다(§178) —
 * 서버가 언제 깨어날지는 알 수 없으므로 남은 시간을 아는 척하지 않고, 흘러간
 * 시간만 정직하게 보여 준다.
 */
export default function BackendWakingNotice() {
  const [waking, setWaking] = useState(false)
  const [seconds, setSeconds] = useState(0)

  useEffect(() => {
    const onWaking = (e: Event) => {
      const next = Boolean((e as CustomEvent).detail?.waking)
      setWaking(next)
      if (!next) setSeconds(0)
    }
    window.addEventListener(BACKEND_WAKING_EVENT, onWaking)
    return () => window.removeEventListener(BACKEND_WAKING_EVENT, onWaking)
  }, [])

  useEffect(() => {
    if (!waking) return
    const id = window.setInterval(() => setSeconds((s) => s + 1), 1000)
    return () => window.clearInterval(id)
  }, [waking])

  if (!waking) return null

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed top-0 left-0 right-0 z-[60] flex items-center justify-center
                 gap-2 bg-blue-500/90 px-4 py-2 text-sm text-white shadow-lg"
    >
      <span
        className="inline-block h-3 w-3 animate-spin rounded-full
                   border-2 border-white/40 border-t-white"
        aria-hidden="true"
      />
      <span>
        서버를 깨우는 중입니다 — 잠시만 기다려 주세요
        <span className="ml-2 tabular-nums opacity-80">{seconds}초</span>
      </span>
    </div>
  )
}
