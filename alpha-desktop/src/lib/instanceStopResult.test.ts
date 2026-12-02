import { describe, expect, it } from 'vitest'
import { instanceStopVerdict } from './instanceStopResult'
import { SCHEDULED_MAIN_TAB_LABEL, pausedStrategiesResumeNote } from './scheduledResumeGuide'

describe('instanceStopVerdict', () => {
  it('중지 성공은 목록을 중지로 바꾼다', () => {
    const v = instanceStopVerdict({ status: 'stopped' })
    expect(v.stopped).toBe(true)
    expect(v.text).toContain('중지했습니다')
  })

  it('함께 멈춘 전략 건수는 실제로 셀 수 있을 때만 말한다', () => {
    expect(instanceStopVerdict({ status: 'stopped', paused_strategies: [1, 2] }).text).toContain(
      '전략 2건',
    )
    expect(instanceStopVerdict({ status: 'stopped', paused_strategies: [] }).text).not.toContain(
      '전략',
    )
    expect(instanceStopVerdict({ status: 'stopped' }).text).not.toContain('전략')
  })

  it('★핵심★ stop_failed 를 성공으로 읽지 않는다', () => {
    const v = instanceStopVerdict({
      status: 'stop_failed',
      reason: '매매 엔진 실행이 취소 신호를 받고도 5초 안에 끝나지 않았습니다',
    })
    expect(v.stopped).toBe(false)
    expect(v.text).toContain('완전히 멈추지 않았습니다')
    expect(v.text).toContain('주문이 더 나갔을 수 있습니다')
    expect(v.text).toContain('5초 안에 끝나지 않았습니다')
    expect(v.text).toContain('직접 확인')
  })

  it('사유가 없으면 지어내지 않는다', () => {
    const v = instanceStopVerdict({ status: 'stop_failed' })
    expect(v.stopped).toBe(false)
    expect(v.text).not.toContain('사유:')
  })

  it('실패 갈래에서도 함께 멈춘 전략은 사실대로 말한다', () => {
    const v = instanceStopVerdict({ status: 'stop_failed', paused_strategies: [7] })
    expect(v.text).toContain('전략 1건도 함께 멈췄습니다')
  })

  it('모르는 응답을 중지로 읽지 않는다', () => {
    for (const res of [null, undefined, {}, { status: '' }, { status: 'weird' }]) {
      const v = instanceStopVerdict(res)
      expect(v.stopped).toBe(false)
      expect(v.text).toContain('알 수 없습니다')
    }
    expect(instanceStopVerdict({ status: 'weird' }).text).toContain('weird')
  })
})

// ── 증권사에 남은 주문 (2026-09-14 · BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ²ᵃ) ───────────────
//
// [중지] 도 [일시정지] 와 같은 `pause_strategies_for_instance` 를 부른다 — 전략 상태만
// 바뀌고 증권사에 낸 지정가 미체결 주문은 그대로 살아 있다. 그런데 일시정지만 그 사실을
// 말하고 더 센 말인 [중지] 가 침묵했다.
describe('instanceStopVerdict — 증권사에 남은 주문', () => {
  const NOTE =
    '중지는 이미 낸 주문을 취소하지 않습니다 — 증권사에 낸 주문 3건이 아직 체결되지 않았습니다. 증권사 앱에서 확인·취소해 주세요.'

  it('서버가 준 문장을 성공 문구에 그대로 싣는다', () => {
    const v = instanceStopVerdict({ status: 'stopped', paused_strategies: [1, 2], open_orders_note: NOTE })
    expect(v.stopped).toBe(true)
    expect(v.text).toContain(NOTE)
    // 전략이 함께 멈춘 사실도 그대로 남아 있어야 한다 — 덮어쓰지 않는다.
    expect(v.text).toContain('전략 2건도 함께 멈췄습니다')
  })

  it('정지 실패 갈래에서도 말한다 — 그때가 더 중요하다', () => {
    const v = instanceStopVerdict({ status: 'stop_failed', reason: 'engine stuck', open_orders_note: NOTE })
    expect(v.stopped).toBe(false)
    expect(v.text).toContain(NOTE)
    expect(v.text).toContain('사유: engine stuck')
  })

  it('칸이 없거나 빈 문자열이면 종전과 글자 하나 다르지 않다', () => {
    const before = instanceStopVerdict({ status: 'stopped', paused_strategies: [1] }).text
    expect(instanceStopVerdict({ status: 'stopped', paused_strategies: [1], open_orders_note: '   ' }).text)
      .toBe(before)
    expect(instanceStopVerdict({ status: 'stopped', paused_strategies: [1], open_orders_note: 3 }).text)
      .toBe(before)
  })

  it('여기서 문장을 지어내지 않는다 — 서버가 말이 없으면 침묵한다', () => {
    expect(instanceStopVerdict({ status: 'stopped', paused_strategies: [1] }).text)
      .not.toContain('증권사 앱')
  })
})

// ── [중지] 도 «재개는 수동» 을 말한다 (2026-09-25 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹) ──────────────
//
// 백엔드는 [중지] 에서도 [일시정지] 와 같은 `pause_strategies_for_instance` 를 부르고
// (`instance_manager.py:2039` ↔ `:2156`), 다시 [▶ 시작] 을 눌러도 전략을 되살리지
// 않는다(`resume_strategies_for_instance` 는 별도 라우트다). 그런데 그 사실을 말하는
// 것은 [일시정지] 뿐이었다 — 그 한 벌을 [중지] 도 쓰게 했다.
describe('instanceStopVerdict — 함께 멈춘 전략을 어디서 켜나', () => {
  it('★결함★ 「함께 멈췄습니다」 로 끝나지 않는다 — 재개가 수동임을 말한다', () => {
    const v = instanceStopVerdict({ status: 'stopped', paused_strategies: [1, 2] })
    expect(v.text).toContain('자동으로 재개되지 않으니')
    expect(v.text).toContain('직접 켜 주세요.')
  })

  it('[일시정지] 와 **같은 한 벌**이다 — 두 벌을 만들지 않는다', () => {
    const v = instanceStopVerdict({ status: 'stopped', paused_strategies: [1, 2, 3] })
    expect(v.text).toContain(pausedStrategiesResumeNote(3))
  })

  it('가리키는 자리는 PC 에 실재하는 그 탭이다', () => {
    const v = instanceStopVerdict({ status: 'stopped', paused_strategies: [1] })
    expect(v.text).toContain(`「${SCHEDULED_MAIN_TAB_LABEL}」`)
  })

  it('셀 것이 0건이면 한 글자도 안 붙는다(종전 그대로)', () => {
    expect(instanceStopVerdict({ status: 'stopped', paused_strategies: [] }).text)
      .not.toContain('직접 켜 주세요')
  })
})
