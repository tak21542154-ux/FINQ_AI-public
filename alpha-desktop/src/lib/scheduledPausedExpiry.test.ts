/**
 * 「일시정지 중에도 유효기간은 흐른다」 — 멈춘 줄이 [재개] 전에 스스로 말하는지
 * (2026-10-04 · 조각 ᵈʳᵛ-ᵖˢᵉˣᵖⁿᵗ)
 *
 * ★무엇을 못 박나★ ⓐ 멈춘 줄에만 적는다 ⓑ 막는 집합(백엔드 400)과 **같은 집합**에만
 * 적는다 ⓒ 못 읽는 값에는 입을 다문다(§178) ⓓ 시각은 KST 다 ⓔ 금액·손익·영문
 * 내부 이름이 고객 글자에 섞이지 않는다.
 */
import { describe, it, expect } from 'vitest'
import {
  scheduledPausedExpiryLine,
  scheduledPausedResumeTarget,
  type PausedExpiryRow,
} from './scheduledPausedExpiry'

const NOW = new Date('2026-10-04T00:00:00Z') // KST 09:00

const row = (over: Partial<PausedExpiryRow> = {}): PausedExpiryRow => ({
  status: 'paused',
  expires_at: '2026-10-07T00:00:00+00:00',
  note: null,
  entry_fill_qty: 0,
  ...over,
})

describe('scheduledPausedResumeTarget — 백엔드 규칙과 같은 꼴', () => {
  it('마커가 가리키는 자리를 그대로 쓴다', () => {
    expect(scheduledPausedResumeTarget(row({ note: '계좌 중지 [paused_from=entered]' }))).toBe('entered')
    expect(
      scheduledPausedResumeTarget(row({ note: '[paused_from=pending_entry]', entry_fill_qty: 10 })),
    ).toBe('pending_entry')
  })

  it('마커가 없으면 보유 여부로 보정한다', () => {
    expect(scheduledPausedResumeTarget(row({ entry_fill_qty: 7 }))).toBe('entered')
    expect(scheduledPausedResumeTarget(row({ entry_fill_qty: 0 }))).toBe('pending_entry')
    expect(scheduledPausedResumeTarget(row({ entry_fill_qty: null }))).toBe('pending_entry')
  })

  it('모르는 마커 값은 무시하고 보유 여부로 떨어진다', () => {
    expect(scheduledPausedResumeTarget(row({ note: '[paused_from=expired]', entry_fill_qty: 3 }))).toBe('entered')
  })
})

describe('멈춘 줄에만 적는다', () => {
  for (const status of ['pending_entry', 'entered', 'entering', 'exiting', 'expired', 'closed']) {
    it(`${status} 에는 0글자`, () => {
      expect(scheduledPausedExpiryLine(row({ status }), NOW)).toBeNull()
    })
  }

  it('paused 면 적는다', () => {
    expect(scheduledPausedExpiryLine(row(), NOW)).not.toBeNull()
  })
})

describe('막는 집합과 같은 집합에만 적는다 — 보유분의 재개는 막히지 않는다', () => {
  it('복귀 자리가 entered 면 0글자다(마커)', () => {
    expect(scheduledPausedExpiryLine(row({ note: '[paused_from=entered]' }), NOW)).toBeNull()
  })

  it('복귀 자리가 entered 면 0글자다(보유 보정)', () => {
    expect(scheduledPausedExpiryLine(row({ entry_fill_qty: 5 }), NOW)).toBeNull()
  })

  it('이미 지난 뒤여도 보유분에는 0글자다', () => {
    expect(
      scheduledPausedExpiryLine(row({ entry_fill_qty: 5, expires_at: '2026-10-01T00:00:00+00:00' }), NOW),
    ).toBeNull()
  })
})

describe('모르는 것은 적지 않는다(§178)', () => {
  it('expires_at 이 없으면 0글자', () => {
    expect(scheduledPausedExpiryLine(row({ expires_at: null }), NOW)).toBeNull()
    expect(scheduledPausedExpiryLine(row({ expires_at: undefined }), NOW)).toBeNull()
    expect(scheduledPausedExpiryLine(row({ expires_at: '   ' }), NOW)).toBeNull()
  })

  it('날짜로 안 읽히면 0글자 — 손상된 값으로 「곧 만료」 라 적지 않는다', () => {
    expect(scheduledPausedExpiryLine(row({ expires_at: '언젠가' }), NOW)).toBeNull()
    expect(scheduledPausedExpiryLine(row({ expires_at: '2026-13-45T99:99:99' }), NOW)).toBeNull()
  })
})

describe('아직 남은 회 — 남은 기간과 만료 시각을 적는다', () => {
  it('3일 남았다', () => {
    const v = scheduledPausedExpiryLine(row(), NOW)!
    expect(v.kind).toBe('burning')
    expect(v.tone).toBe('warn')
    expect(v.text).toContain('일시정지 중에도 유효기간은 그대로 흐릅니다')
    expect(v.text).toContain('남은 3일')
    expect(v.text).toContain('10/07 09:00 KST 만료')
  })

  it('하루 안쪽은 시간·분으로 적는다', () => {
    const v = scheduledPausedExpiryLine(row({ expires_at: '2026-10-04T05:20:00+00:00' }), NOW)!
    expect(v.text).toContain('남은 5시간 20분')
  })

  it('한 시간 안쪽은 분으로 적는다', () => {
    const v = scheduledPausedExpiryLine(row({ expires_at: '2026-10-04T00:12:00+00:00' }), NOW)!
    expect(v.text).toContain('남은 12분')
  })

  it('1분 미만은 지어내지 않고 그대로 적는다', () => {
    const v = scheduledPausedExpiryLine(row({ expires_at: '2026-10-04T00:00:30+00:00' }), NOW)!
    expect(v.text).toContain('남은 1분 미만')
  })

  it('남은 날이 떨어지면 「N일」 만 적는다(0시간을 안 적는다)', () => {
    const v = scheduledPausedExpiryLine(row({ expires_at: '2026-10-06T00:00:00+00:00' }), NOW)!
    expect(v.text).toContain('남은 2일)')
    expect(v.text).not.toContain('0시간')
  })
})

describe('이미 지난 회 — 재개가 막힌다는 사실과 할 일을 적는다', () => {
  const v = () => scheduledPausedExpiryLine(row({ expires_at: '2026-10-01T03:00:00+00:00' }), NOW)!

  it('kind·tone 이 갈린다', () => {
    expect(v().kind).toBe('expired')
    expect(v().tone).toBe('loss')
  })

  it('백엔드 400 과 같은 말을 한다', () => {
    expect(v().text).toContain('유효기간이 이미 지났습니다')
    expect(v().text).toContain('재개되지 않습니다')
    expect(v().text).toContain('같은 조건으로 새로 등록해주세요')
  })

  it('만료 시각은 KST 다 — 기기 시간대로 찍지 않는다', () => {
    expect(v().text).toContain('10/01 12:00 KST')
  })

  it('정확히 그 시각이면 지난 쪽이다(엔진의 `now >= expires_at` 과 같은 잣대)', () => {
    const at = scheduledPausedExpiryLine(row({ expires_at: '2026-10-04T00:00:00+00:00' }), NOW)!
    expect(at.kind).toBe('expired')
  })
})

describe('offset 이 없는 값도 UTC 로 읽는다 — 9시간 어긋난 만료일을 적지 않는다', () => {
  it('공백 구분·offset 없는 꼴', () => {
    const v = scheduledPausedExpiryLine(row({ expires_at: '2026-10-07 00:00:00' }), NOW)!
    expect(v.text).toContain('10/07 09:00 KST')
    expect(v.text).toContain('남은 3일')
  })
})

describe('고객 글자 위생', () => {
  const texts = [
    scheduledPausedExpiryLine(row(), NOW)!.text,
    scheduledPausedExpiryLine(row({ expires_at: '2026-10-01T00:00:00+00:00' }), NOW)!.text,
  ]

  it('금지표현이 0건이다', () => {
    for (const t of texts) {
      expect(t).not.toContain('자동매매')
      expect(t).not.toContain('수익보장')
      expect(t).not.toContain('투자자문')
      expect(t).not.toContain('일임')
    }
  })

  it('영문 내부 이름·금액·손익이 섞이지 않는다', () => {
    for (const t of texts) {
      //: `KST` 는 일부러 남긴 시간대 표기다(같은 카드의 다른 시각 줄과 한 벌) —
      //:   `pending_entry`·`expires_at` 같은 **내부 이름**만 걸러 낸다.
      expect(t).not.toMatch(/[A-Za-z_]{4,}/)
      expect(t).not.toContain('원')
      expect(t).not.toContain('%')
    }
  })
})
