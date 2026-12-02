import { describe, it, expect } from 'vitest'
import {
  scheduledPreviewReason,
  SCHEDULED_PREVIEW_UNAVAILABLE_FALLBACK,
} from './scheduledPreviewReason'

describe('scheduledPreviewReason', () => {
  it('서버가 준 구체적 사유를 그대로 올린다 — 이것이 버려지던 값이다', () => {
    // 실제 백엔드 문구(`scheduled_preview.py:373`)
    const why = '실제 일봉을 받지 못해 지표 조건을 판정할 수 없습니다.'
    expect(scheduledPreviewReason({ unavailable_reason: why })).toBe(why)
  })

  it('note 가 함께 와도 구체적인 unavailable_reason 이 이긴다', () => {
    expect(
      scheduledPreviewReason({ unavailable_reason: '워밍업 일봉이 모자랍니다.', note: '참고 문구' }),
    ).toBe('워밍업 일봉이 모자랍니다.')
  })

  it('unavailable_reason 이 없으면 note 를 쓴다 — 옛 서버 호환', () => {
    expect(scheduledPreviewReason({ note: '옛 서버가 주던 문구' })).toBe('옛 서버가 주던 문구')
  })

  it('공백만 있는 값은 사유가 아니다', () => {
    expect(scheduledPreviewReason({ unavailable_reason: '   ', note: '  ' }))
      .toBe(SCHEDULED_PREVIEW_UNAVAILABLE_FALLBACK)
  })

  it('둘 다 없으면 최후 문구 — 사유를 지어내지 않는다', () => {
    expect(scheduledPreviewReason({})).toBe(SCHEDULED_PREVIEW_UNAVAILABLE_FALLBACK)
    expect(scheduledPreviewReason(null)).toBe(SCHEDULED_PREVIEW_UNAVAILABLE_FALLBACK)
    expect(scheduledPreviewReason(undefined)).toBe(SCHEDULED_PREVIEW_UNAVAILABLE_FALLBACK)
  })

  it('최후 문구는 폰(scheduledPreviewGate)과 글자까지 같다', () => {
    expect(SCHEDULED_PREVIEW_UNAVAILABLE_FALLBACK)
      .toBe('실제 일봉을 받지 못해 미리보기를 제공할 수 없습니다.')
  })
})
