import { describe, it, expect } from 'vitest'
import { statusBarVersionChip } from './statusBarVersionChip'

describe('statusBarVersionChip — 왼쪽 하단 버전 칩 (회장님 지시 2026-10-14)', () => {
  it('아직 아무 소식이 없으면 버전만 적는다 — 확인 안 된 것을 최신이라 하지 않는다 (§178)', () => {
    const chip = statusBarVersionChip('1.0.34', null)
    expect(chip.label).toBe('v1.0.34')
    expect(chip.tone).toBe('muted')
    expect(chip.title).toContain('눌러서 업데이트 확인')
  })

  it('최신이라 확인됐을 때만 «최신»이라 적는다', () => {
    const chip = statusBarVersionChip('1.0.35', 'none')
    expect(chip.label).toBe('v1.0.35 · 최신')
    expect(chip.tone).toBe('ok')
  })

  it('새 버전이 있으면 «지금 → 새 버전» 으로 적는다 (내려받는 중)', () => {
    for (const phase of ['available', 'progress'] as const) {
      const chip = statusBarVersionChip('1.0.35', phase, '1.0.36')
      expect(chip.label).toBe('v1.0.35 → v1.0.36')
      expect(chip.tone).toBe('alert')
    }
  })

  it('다운로드가 끝나면 «재시작 필요» 를 붙인다', () => {
    const chip = statusBarVersionChip('1.0.35', 'downloaded', '1.0.36')
    expect(chip.label).toBe('v1.0.35 → v1.0.36 · 재시작 필요')
    expect(chip.tone).toBe('alert')
  })

  it('새 버전의 이름을 못 받으면 일반형 — 없는 번호를 지어내지 않는다', () => {
    expect(statusBarVersionChip('1.0.35', 'available').label).toBe('v1.0.35 · 새 버전 있음')
    expect(statusBarVersionChip('1.0.35', 'downloaded').label).toBe('v1.0.35 · 재시작 필요')
  })

  it('확인이 실패하면 버전만 남긴다 — 사유는 팝업이 그대로 말한다', () => {
    const chip = statusBarVersionChip('1.0.34', 'error')
    expect(chip.label).toBe('v1.0.34')
    expect(chip.tone).toBe('muted')
    expect(chip.title).toContain('문제')
  })

  it('어떤 갈래에서도 버전 문구가 빠지지 않는다', () => {
    const phases = [null, 'none', 'available', 'progress', 'downloaded', 'error'] as const
    for (const phase of phases) {
      expect(statusBarVersionChip('1.0.35', phase).label).toContain('v1.0.35')
    }
    expect(statusBarVersionChip('1.0.35', 'downloaded', '1.0.36').label).toContain('v1.0.35')
  })
})
