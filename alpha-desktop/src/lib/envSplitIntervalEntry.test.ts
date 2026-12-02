import { describe, it, expect } from 'vitest'
import { envSplitIntervalNotes, envSplitIntervalBlocks } from './envSplitIntervalEntry'
import { FORM_SERVER_RANGES } from './scheduledEntry'

// 조각 ᵈʳᵛ-m²ᵇ — 환경설정 「초 간격」 두 칸이 서버 범위(0~3600)를 넘으면 [적용]을 막는다.
describe('envSplitIntervalNotes — 환경설정 분할 간격', () => {
  it('기본값(10초)과 경계값은 말하지 않는다', () => {
    expect(envSplitIntervalNotes({ splitBuyInterval: '10', splitSellInterval: '10' })).toEqual([])
    expect(envSplitIntervalNotes({ splitBuyInterval: '3600', splitSellInterval: '3600' })).toEqual([])
    expect(envSplitIntervalNotes({ splitBuyInterval: '0', splitSellInterval: '0' })).toEqual([])
  })

  it('빈칸·숫자아님·음수는 세 모달이 0 으로 눌러 싣는다 — 침묵한다', () => {
    for (const v of ['', '   ', 'abc', '-5', null, undefined]) {
      expect(envSplitIntervalNotes({ splitBuyInterval: v, splitSellInterval: v })).toEqual([])
    }
  })

  it('상한을 넘으면 어느 칸을 몇으로 고쳐야 하는지 적는다', () => {
    const notes = envSplitIntervalNotes({ splitBuyInterval: '7200', splitSellInterval: '10' })
    expect(notes).toHaveLength(1)
    expect(notes[0]).toContain('분할매수 간격')
    expect(notes[0]).toContain('7200초')
    expect(notes[0]).toContain(`${FORM_SERVER_RANGES.splitInterval.maxSec}초`)
    // 고객이 어디서 거절당하는지 — 값이 실리는 화면 셋을 적는다.
    expect(notes[0]).toContain('AI 추천')
  })

  it('두 칸이 같이 범위를 넘으면 두 줄이다', () => {
    expect(envSplitIntervalNotes({ splitBuyInterval: '7200', splitSellInterval: '9999' })).toHaveLength(2)
  })

  it('소수는 세 모달의 `Math.round` 뒤 값으로 판정한다', () => {
    expect(envSplitIntervalNotes({ splitBuyInterval: '3600.4' })).toEqual([])
    expect(envSplitIntervalNotes({ splitBuyInterval: '3600.6' })[0]).toContain('3601초')
  })

  it('블록 판정은 문구 유무와 같다', () => {
    expect(envSplitIntervalBlocks({ splitBuyInterval: '10', splitSellInterval: '10' })).toBe(false)
    expect(envSplitIntervalBlocks({ splitBuyInterval: '7200' })).toBe(true)
  })

  it('범위는 백엔드 `Field(ge=0, le=3600)` 와 한 곳에서만 읽는다', () => {
    expect(FORM_SERVER_RANGES.splitInterval).toEqual({ minSec: 0, maxSec: 3600 })
  })
})
