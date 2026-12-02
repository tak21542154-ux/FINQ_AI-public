/**
 * Q-163 — `useOnboarding` 모듈 캐시가 형제 스토어 3개(useWebhookCreatedStore 등)와
 *   달리 `'alpha:auth-changed'` 를 구독하지 않아, 로그아웃 후 60초 내 재로그인(계정
 *   전환)하면 이전 계정의 온보딩 상태가 새 계정 화면에 그대로 보였다.
 *
 * ★렌더 테스트는 못 한다★ 이 저장소에 `@testing-library/react` 가 없다(package.json
 *   실측 — `AppErrorBoundary.test.tsx` 와 같은 사유). 그래서 훅이 아니라, 캐시 오염의
 *   실제 진원인 `loadShared`(모듈 레벨 공유 로더)를 직접 불러 재현·회귀를 고정한다.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import type { OnboardingStatus } from '../api/backend'

// vi.mock 은 파일 맨 위로 호이스팅된다 — 참조하는 변수는 vi.hoisted 로 같이 끌어올려야
// TDZ 오류가 없다(Vitest 권장 패턴).
const { fetchOnboardingStatus } = vi.hoisted(() => ({
  fetchOnboardingStatus: vi.fn(),
}))

vi.mock('../api/backend', () => ({
  fetchOnboardingStatus,
  getAuthToken: () => 'test-token',
}))

const accountA: OnboardingStatus = {
  steps: {
    strategy_created: true,
    mock_executed: true,
    telegram_linked: true,
    community_engaged: true,
    real_account_linked: true,
  },
  completed_count: 5,
  total: 5,
  trial_days_left: 3,
  first_strategy_at: null,
  first_execution_at: null,
  promotion: { eligible: false, reason: null, win_rate: null },
}

const accountB: OnboardingStatus = {
  steps: {
    strategy_created: false,
    mock_executed: false,
    telegram_linked: false,
    community_engaged: false,
    real_account_linked: false,
  },
  completed_count: 0,
  total: 5,
  trial_days_left: 7,
  first_strategy_at: null,
  first_execution_at: null,
  promotion: { eligible: false, reason: null, win_rate: null },
}

beforeEach(() => {
  vi.resetModules()
  fetchOnboardingStatus.mockReset()
})

describe('loadShared — 계정 전환(alpha:auth-changed) 시 캐시 무효화', () => {
  it('★재현했던 오염★ 로그아웃→재로그인(60초 내)이어도 alpha:auth-changed 를 안 들으면 이전 계정 캐시가 그대로 나왔다 — 이제는 아니다', async () => {
    const { loadShared } = await import('./useOnboarding')
    fetchOnboardingStatus.mockResolvedValueOnce(accountA)
    expect(await loadShared(false)).toEqual(accountA)

    // 계정 전환 — 백엔드는 B 계정 데이터를 주도록 바뀐다.
    fetchOnboardingStatus.mockResolvedValueOnce(accountB)
    window.dispatchEvent(new CustomEvent('alpha:auth-changed'))

    // 캐시 TTL(60s) 안인데도 무효화됐으므로 다시 fetch 해 B 를 받아야 한다.
    expect(await loadShared(false)).toEqual(accountB)
    expect(fetchOnboardingStatus).toHaveBeenCalledTimes(2)
  })

  it('무효화 전에는 TTL 안이면 다시 fetch 하지 않는다(중복 호출 방지 자체는 유지)', async () => {
    const { loadShared } = await import('./useOnboarding')
    fetchOnboardingStatus.mockResolvedValueOnce(accountA)
    expect(await loadShared(false)).toEqual(accountA)
    expect(await loadShared(false)).toEqual(accountA)
    expect(fetchOnboardingStatus).toHaveBeenCalledTimes(1)
  })

  it('토큰 **갱신**(alpha:auth-token-changed)으로는 캐시를 지우지 않는다 — 그 이벤트는 듣지 않는다', async () => {
    const { loadShared } = await import('./useOnboarding')
    fetchOnboardingStatus.mockResolvedValueOnce(accountA)
    expect(await loadShared(false)).toEqual(accountA)

    fetchOnboardingStatus.mockResolvedValueOnce(accountB)
    window.dispatchEvent(new CustomEvent('alpha:auth-token-changed'))

    // 자동 토큰 갱신 중에는 캐시가 살아 있어야 한다 — B 가 와도 캐시된 A 를 그대로 돌려준다.
    expect(await loadShared(false)).toEqual(accountA)
    expect(fetchOnboardingStatus).toHaveBeenCalledTimes(1)
  })

  it('force=true 는 전환 여부와 무관하게 항상 다시 fetch 한다(수동 reload 의 기존 계약)', async () => {
    const { loadShared } = await import('./useOnboarding')
    fetchOnboardingStatus.mockResolvedValueOnce(accountA)
    expect(await loadShared(false)).toEqual(accountA)

    fetchOnboardingStatus.mockResolvedValueOnce(accountA)
    expect(await loadShared(true)).toEqual(accountA)
    expect(fetchOnboardingStatus).toHaveBeenCalledTimes(2)
  })
})
