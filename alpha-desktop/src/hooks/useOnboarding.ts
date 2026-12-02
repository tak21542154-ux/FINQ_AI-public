/**
 * useOnboarding — 7일 온보딩 상태 fetch 훅 (Phase B1/B2)
 *
 * GET /api/onboarding/status 를 호출해 온보딩 체크리스트 + 승격 넛지가 쓰는 상태를 제공.
 *
 * ⚠️ 정직 원칙(§178): 백엔드가 아직 안 떠 있거나 오류일 때 '가짜 완료 상태'로 대체하지
 *   않는다. 실패 시 data=null → 소비 컴포넌트가 카드를 조용히 숨긴다. 로딩 중엔 스켈레톤.
 *
 * OnboardingChecklist 와 PromotionNudge 가 각각 이 훅을 사용해도 중복 네트워크 호출이
 * 발생하지 않도록, 모듈 레벨에서 짧은 TTL 캐시 + in-flight 요청 dedupe 를 둔다.
 */
import { useCallback, useEffect, useState } from 'react'
import { fetchOnboardingStatus, getAuthToken, type OnboardingStatus } from '../api/backend'

const TTL_MS = 60_000

let cache: { data: OnboardingStatus; ts: number } | null = null
let inflight: Promise<OnboardingStatus> | null = null

// 공유 로더 — 캐시가 유효하면 재사용, 진행 중 요청이 있으면 그 프라미스를 공유.
export async function loadShared(force: boolean): Promise<OnboardingStatus> {
  if (!force && cache && Date.now() - cache.ts < TTL_MS) return cache.data
  if (inflight) return inflight
  inflight = (async () => {
    try {
      const res = await fetchOnboardingStatus()
      cache = { data: res, ts: Date.now() }
      return res
    } finally {
      inflight = null
    }
  })()
  return inflight
}

// 계정 전환(익명↔인증 '플립') 시 이전 계정의 캐시가 새 계정 화면에 그대로 보이지 않도록
// 무효화 — 형제 스토어(useWebhookCreatedStore 등) 3개와 같은 패턴: 모듈 로드 시 한 번 구독.
// 토큰 **갱신**에는 뜨지 않는 이벤트라(그쪽은 AUTH_TOKEN_CHANGED_EVENT) 자동 갱신 중에
// 캐시가 지워지는 일은 없다.
if (typeof window !== 'undefined') {
  window.addEventListener('alpha:auth-changed', () => {
    cache = null
    inflight = null
  })
}

export interface UseOnboardingResult {
  data: OnboardingStatus | null
  loading: boolean
  error: boolean
  reload: () => void
}

export function useOnboarding(): UseOnboardingResult {
  const [data, setData] = useState<OnboardingStatus | null>(cache?.data ?? null)
  const [loading, setLoading] = useState<boolean>(!cache)
  const [error, setError] = useState<boolean>(false)
  // nonce 를 올려 강제 재조회 트리거. 첫 로드(0)는 TTL 캐시 허용, 수동 reload 는 강제.
  const [nonce, setNonce] = useState(0)

  const reload = useCallback(() => setNonce((n) => n + 1), [])

  useEffect(() => {
    // 미인증이면 호출하지 않고 조용히 빈 상태(카드 숨김).
    if (!getAuthToken()) {
      setData(null)
      setError(false)
      setLoading(false)
      return
    }
    let cancelled = false
    setLoading(true)
    loadShared(nonce > 0)
      .then((res) => {
        if (cancelled) return
        setData(res)
        setError(false)
      })
      .catch(() => {
        if (cancelled) return
        // 실패는 위조하지 않고 숨김 처리 — 가짜 완료 상태 금지.
        setData(null)
        setError(true)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => { cancelled = true }
  }, [nonce])

  return { data, loading, error, reload }
}
