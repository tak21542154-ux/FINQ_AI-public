import { describe, expect, it } from 'vitest'
import { instancePauseVerdict } from './instancePauseResult'

describe('instancePauseVerdict', () => {
  it('일시정지 성공은 목록을 일시정지로 바꾼다', () => {
    const v = instancePauseVerdict({ status: 'paused' })
    expect(v.paused).toBe(true)
    expect(v.text).toContain('일시정지했습니다')
  })

  it('★핵심★ pause_failed 를 성공으로 읽지 않는다 — 200 이 왔어도', () => {
    const v = instancePauseVerdict({
      status: 'pause_failed',
      reason: 'engine already disposed',
    })
    expect(v.paused).toBe(false)
    expect(v.text).toContain('멈추지 않았습니다')
    expect(v.text).toContain('주문이 더 나갈 수 있습니다')
    expect(v.text).toContain('engine already disposed')
    expect(v.text).toContain("'중지'")
  })

  it('함께 멈춘 전략 건수는 셀 수 있을 때만 말하고, 재개가 수동이라는 것을 같이 적는다', () => {
    const v = instancePauseVerdict({ status: 'paused', paused_strategies: [7, 8, 9] })
    expect(v.text).toContain('전략 3건')
    expect(v.text).toContain('자동으로 재개되지 않으니')
    // 0건·미보고는 둘 다 침묵한다 — 다른 사실이지만 지어낼 근거는 어느 쪽도 없다.
    expect(instancePauseVerdict({ status: 'paused', paused_strategies: [] }).text).not.toContain('전략')
    expect(instancePauseVerdict({ status: 'paused' }).text).not.toContain('전략')
    // 배열이 아니면 세지 않는다(서버가 건수를 숫자로 바꿔 보내도 개수라 단정하지 않는다).
    expect(instancePauseVerdict({ status: 'paused', paused_strategies: 3 }).text).not.toContain('전략')
  })

  it('사유가 없거나 공백이면 지어내지 않는다', () => {
    expect(instancePauseVerdict({ status: 'pause_failed' }).text).not.toContain('사유')
    expect(instancePauseVerdict({ status: 'pause_failed', reason: '   ' }).text).not.toContain('사유')
  })

  it('모르는 응답·빈 응답은 성공이 아니고, 모른다고 말한다', () => {
    const unknown = instancePauseVerdict({ status: 'weird_state' })
    expect(unknown.paused).toBe(false)
    expect(unknown.text).toContain('알 수 없습니다')
    expect(unknown.text).toContain('weird_state')

    for (const res of [null, undefined, {}, { status: '' }]) {
      const v = instancePauseVerdict(res)
      expect(v.paused).toBe(false)
      expect(v.text).toContain('알 수 없습니다')
    }
  })

  it('폰과 같은 말 한 벌이다 — 성공 문구에 실패 어휘가 섞이지 않는다', () => {
    const ok = instancePauseVerdict({ status: 'paused' })
    expect(ok.text).not.toContain('멈추지 않았습니다')
    expect(ok.text).not.toContain('알 수 없습니다')
  })
})

// ── 증권사에 남은 주문 (2026-09-14 · BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ²) ────────────────
//
// 일시정지는 `ScheduledStrategy.status` 만 바꾼다 — 그 전략들이 증권사에 낸 지정가
// 미체결 주문은 그대로 살아 있다. 종전 문구는 「전략 N건도 함께 멈췄습니다」까지라
// 고객은 계좌를 다 멈춘 줄 알고 창을 닫았다.
describe('instancePauseVerdict — 증권사에 남은 주문', () => {
  const NOTE =
    '일시정지는 이미 낸 주문을 취소하지 않습니다 — 증권사에 낸 주문 3건이 아직 체결되지 않았습니다. 증권사 앱에서 확인·취소해 주세요.'

  it('서버가 준 문장을 성공 문구에 그대로 싣는다', () => {
    const v = instancePauseVerdict({ status: 'paused', paused_strategies: [1, 2], open_orders_note: NOTE })
    expect(v.paused).toBe(true)
    expect(v.text).toContain(NOTE)
    // 전략이 함께 멈춘 사실도 그대로 남아 있어야 한다 — 덮어쓰지 않는다.
    expect(v.text).toContain('예약매매 전략 2건')
  })

  it('일시정지 실패 갈래에서도 말한다 — 그때가 더 중요하다', () => {
    const v = instancePauseVerdict({ status: 'pause_failed', reason: 'engine stuck', open_orders_note: NOTE })
    expect(v.paused).toBe(false)
    expect(v.text).toContain(NOTE)
    expect(v.text).toContain('사유: engine stuck')
  })

  it('칸이 없거나 빈 문자열이면 종전과 글자 하나 다르지 않다', () => {
    const before = instancePauseVerdict({ status: 'paused', paused_strategies: [1] }).text
    expect(instancePauseVerdict({ status: 'paused', paused_strategies: [1], open_orders_note: '   ' }).text)
      .toBe(before)
    expect(instancePauseVerdict({ status: 'paused', paused_strategies: [1], open_orders_note: 3 }).text)
      .toBe(before)
  })

  it('여기서 문장을 지어내지 않는다 — 서버가 말이 없으면 침묵한다', () => {
    expect(instancePauseVerdict({ status: 'paused', paused_strategies: [1] }).text)
      .not.toContain('증권사 앱')
  })
})
