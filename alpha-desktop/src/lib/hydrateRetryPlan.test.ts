import { describe, it, expect } from 'vitest'
import {
  HYDRATE_RETRY_DELAYS_MS, hydrateRecoveredMessage, hydrateRetryDelayMs,
  hydrateRetryMessage, isRetryableHydrateError,
} from './hydrateRetryPlan'

describe('hydrateRetryPlan — 조회 실패 뒤 다시 부를지', () => {
  it('★이 조각의 회귀★ 첫 실패는 끝이 아니다 — 다시 부를 간격을 준다', () => {
    // 예전에는 실패 한 번이면 목록이 빈 채로 굳었다(재시도 0건).
    const err = new Error('/api/instances → 503: Service Unavailable')
    expect(hydrateRetryDelayMs(1, err)).toBe(HYDRATE_RETRY_DELAYS_MS[0])
  })

  it('Render 콜드스타트의 502·503 과 네트워크 오류를 전부 다시 부른다', () => {
    for (const m of [
      '/api/instances → 502: Bad Gateway',
      '/api/instances → 503: Service Unavailable',
      'Failed to fetch',
      '서버가 응답하지 않습니다(140초 대기). 잠시 후 다시 시도해 주세요.',
      '서버가 목록을 주지 않았습니다',
    ]) {
      expect(isRetryableHydrateError(new Error(m))).toBe(true)
      expect(hydrateRetryDelayMs(1, new Error(m))).not.toBeNull()
    }
  })

  it('인증 실패(401·403)는 다시 부르지 않는다 — 같은 토큰으로 두드려도 같은 답이 온다', () => {
    for (const m of ['/api/instances → 401: Unauthorized', '/api/instances → 403: Forbidden']) {
      expect(isRetryableHydrateError(new Error(m))).toBe(false)
      expect(hydrateRetryDelayMs(1, new Error(m))).toBeNull()
    }
  })

  it('간격은 점점 벌어지고 정해진 횟수에서 멈춘다 — 영원히 두드리지 않는다', () => {
    const err = new Error('Failed to fetch')
    const seen = [1, 2, 3].map((a) => hydrateRetryDelayMs(a, err))
    expect(seen).toEqual([...HYDRATE_RETRY_DELAYS_MS])
    expect(seen[0]!).toBeLessThan(seen[1]!)
    expect(seen[1]!).toBeLessThan(seen[2]!)
    expect(hydrateRetryDelayMs(4, err)).toBeNull()
    expect(hydrateRetryDelayMs(99, err)).toBeNull()
  })

  it('시도 번호가 이상하면 재시도하지 않는다', () => {
    const err = new Error('Failed to fetch')
    expect(hydrateRetryDelayMs(0, err)).toBeNull()
    expect(hydrateRetryDelayMs(-1, err)).toBeNull()
    expect(hydrateRetryDelayMs(Number.NaN, err)).toBeNull()
  })

  /* ★2026-09-24 · 본문을 «서버가 준 한국어 사유» 로 바꿨다★ 종전에는
     `Service Unavailable` 을 기대해, 부팅 화면이 고객에게 영어 한 줄을 읽혔다.
     그 말은 503 말고는 아무것도 안 말하므로 이제 「사유 없음 + 코드」로 간다
     (`apiErrorText` · 2026-09-24 운영 실측). 이 시험이 재는 것 —— 「사유를 지어내지
     않고 그대로 붙인다」 —— 은 그대로라, 사유가 **있는** 본문으로 잰다. */
  it('기다리는 동안의 안내는 사유를 지어내지 않고 그대로 붙인다(§178)', () => {
    const msg = hydrateRetryMessage(new Error('/api/instances → 503: 서버 점검 중입니다'), 1, 3_000)
    expect(msg).toContain('서버 점검 중입니다')
    expect(msg).toContain('3초 뒤 다시 시도')
    expect(msg).toContain('(1/4)')
    // 사유는 남기되 내부 API 경로는 부팅 화면에 싣지 않는다 (조각 ㋕ᶠ¹⁷).
    expect(msg).not.toContain('/api/instances')
    expect(msg).not.toContain('→ 503')
  })

  it('상태코드의 표준 영어 문구뿐이면 부팅 화면에 영어를 안 싣는다', () => {
    const msg = hydrateRetryMessage(new Error('/api/instances → 503: Service Unavailable'), 1, 3_000)
    expect(msg).not.toContain('Service Unavailable')
    expect(msg).toContain('(503)')
    expect(msg).toContain('3초 뒤 다시 시도')
  })

  it('Render 프록시의 HTML 502 를 부팅 화면에 통째로 그리지 않는다 (조각 ㋕ᶠ¹⁷)', () => {
    const msg = hydrateRetryMessage(
      new Error('/api/instances → 502: {"detail":"백엔드가 응답하지 않습니다"}'), 2, 8_000,
    )
    expect(msg).toContain('백엔드가 응답하지 않습니다')
    expect(msg).not.toContain('detail')
    expect(msg).not.toContain('/api/instances')
    expect(msg).toContain('8초 뒤 다시 시도')
  })

  it('422 배열 detail 은 사유로 쓰지 않고 상태코드만 남긴다 — [object Object] 금지', () => {
    const msg = hydrateRetryMessage(
      new Error('/api/instances → 422: {"detail":[{"loc":["query","id"],"msg":"required"}]}'), 1, 3_000,
    )
    expect(msg).toContain('서버가 사유를 주지 않았습니다 (422)')
    expect(msg).not.toContain('[object Object]')
    expect(msg).not.toContain('loc')
  })

  it('재시도 여부 판정은 원문을 그대로 읽는다 — 표시만 갈았지 분기는 그대로다', () => {
    const authErr = new Error('/api/instances → 401: {"detail":"인증이 만료되었습니다"}')
    expect(isRetryableHydrateError(authErr)).toBe(false)
    expect(hydrateRetryDelayMs(1, authErr)).toBeNull()
  })

  it('사유가 비어 있어도 없는 이유를 만들어 내지 않는다', () => {
    expect(hydrateRetryMessage({}, 2, 8_000)).toContain('서버 응답 없음')
    expect(hydrateRetryMessage(new Error('   '), 2, 8_000)).toContain('서버 응답 없음')
  })

  it('재시도로 살아나면 몇 번째에 됐는지 적는다 — 첫 시도에 된 척하지 않는다', () => {
    expect(hydrateRecoveredMessage(3, 2)).toBe('인스턴스 3개 동기화 (2번째 시도에 성공)')
    expect(hydrateRecoveredMessage(0, 3)).toBe('등록된 인스턴스 없음 (3번째 시도에 성공)')
  })
})
