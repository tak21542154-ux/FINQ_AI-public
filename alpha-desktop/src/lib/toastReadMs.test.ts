import { describe, it, expect } from 'vitest'
import { toastReadMs, TOAST_MAX_MS } from './toastReadMs'

// 실측한 그 문구들(조각 ㋿¹⁶ᵇ³²¹) — TemplateDetailModal.tsx:222 이 만드는 조합이다.
const HEAD = '전략 폼에 설정을 적용했습니다 — '
const TRAIL = '트레일링은 이 폼에 입력칸이 없어 빠졌습니다 — 예약 매매 탭에서 직접 등록하세요'
const SIZE = '1회 투입금은 넣지 못했습니다 — 폼에서 사유를 확인하고 직접 입력하세요'
const NONE = HEAD + '값을 확인한 뒤 직접 등록하세요'
const BOTH = HEAD + TRAIL + ' · ' + SIZE

describe('toastReadMs', () => {
  it('절대 baseMs 보다 짧아지지 않는다 — 어떤 문구도 지금보다 빨리 사라지지 않는다', () => {
    for (const t of ['', ' ', '완료', NONE, HEAD + TRAIL, HEAD + SIZE, BOTH]) {
      expect(toastReadMs(t, 3500)).toBeGreaterThanOrEqual(3500)
      expect(toastReadMs(t, 6000)).toBeGreaterThanOrEqual(6000)
    }
  })

  it('빈 문자열·공백은 종류가 정한 시간을 그대로 쓴다', () => {
    expect(toastReadMs('', 3500)).toBe(3500)
    expect(toastReadMs('   ', 4500)).toBe(4500)
  })

  it('둘 다 빠진 복제 토스트(107자·4줄)는 3500ms 로 끝나지 않는다', () => {
    expect(BOTH.length).toBe(107) // 문구가 바뀌면 이 회귀가 먼저 깨진다
    expect(toastReadMs(BOTH, 3500)).toBeGreaterThan(3500)
    expect(toastReadMs(BOTH, 3500)).toBe(TOAST_MAX_MS)
  })

  it('빠진 것이 없는 짧은 복제 토스트보다 길다 — 길이가 시간을 정한다', () => {
    expect(toastReadMs(BOTH, 3500)).toBeGreaterThan(toastReadMs(NONE, 3500))
    expect(toastReadMs(HEAD + TRAIL, 3500)).toBeGreaterThan(toastReadMs(NONE, 3500))
  })

  it('길이에 대해 단조증가하고 상한을 넘지 않는다', () => {
    let prev = 0
    for (const n of [10, 40, 80, 120, 400, 4000]) {
      const ms = toastReadMs('가'.repeat(n), 3500)
      expect(ms).toBeGreaterThanOrEqual(prev)
      expect(ms).toBeLessThanOrEqual(TOAST_MAX_MS)
      prev = ms
    }
    expect(toastReadMs('가'.repeat(4000), 3500)).toBe(TOAST_MAX_MS)
  })

  it('실패 문구의 6000ms 는 하한으로 살아남는다(짧은 error 가 짧아지지 않는다)', () => {
    expect(toastReadMs('복제 실패: 잠시 후 다시 시도해주세요', 6000)).toBe(6000)
  })

  it('타입이 어긋난 값이 와도 종류가 정한 시간으로 물러난다', () => {
    expect(toastReadMs(undefined as unknown as string, 3500)).toBe(3500)
    expect(toastReadMs(null as unknown as string, 3500)).toBe(3500)
  })
})
