import { describe, it, expect } from 'vitest'
import {
  cryptoStrategyShortcut,
  CRYPTO_STRATEGY_NO_CREATE_NOTE,
  CRYPTO_STRATEGY_TOGGLE_NOTE,
} from './cryptoStrategyShortcut'

describe('cryptoStrategyShortcut', () => {
  it('조회 실패면 줄 수를 근거로 아무 말도 하지 않는다 (§178)', () => {
    // 서버를 못 봤으면 '만들 수 없다' 도 '실행할 수 있다' 도 사실이 아니다.
    expect(cryptoStrategyShortcut('failed', 0)).toEqual({ kind: 'failed', note: '' })
    // 실패했는데 줄이 남아 있어도(직전 렌더의 잔상) 실패가 이긴다.
    expect(cryptoStrategyShortcut('failed', 3)).toEqual({ kind: 'failed', note: '' })
  })

  it('전략 0건이면 앱에서 만들 수 없다는 사실을 밝힌다', () => {
    const v = cryptoStrategyShortcut('ok', 0)
    expect(v.kind).toBe('none')
    expect(v.note).toBe(CRYPTO_STRATEGY_NO_CREATE_NOTE)
  })

  it('전략이 있으면 이 탭에서 실제로 되는 일(실행/중지)을 가리킨다', () => {
    const v = cryptoStrategyShortcut('ok', 1)
    expect(v.kind).toBe('has_rows')
    expect(v.note).toBe(CRYPTO_STRATEGY_TOGGLE_NOTE)
    expect(cryptoStrategyShortcut('ok', 12).note).toBe(CRYPTO_STRATEGY_TOGGLE_NOTE)
  })

  it('없는 화면으로 보내겠다는 말을 하지 않는다', () => {
    // '만들기' 를 누르라거나 어떤 화면으로 가라는 안내를 붙이면 그 화면이 없어
    // 고객이 또 헛걸음한다 — 그런 말이 문장에 없어야 한다.
    for (const note of [CRYPTO_STRATEGY_NO_CREATE_NOTE, CRYPTO_STRATEGY_TOGGLE_NOTE]) {
      expect(note).not.toMatch(/눌러|이동|바로가기|탭하/)
    }
  })

  it('컴플라이언스 — 자동매매·수익보장 표현이 없다', () => {
    for (const note of [CRYPTO_STRATEGY_NO_CREATE_NOTE, CRYPTO_STRATEGY_TOGGLE_NOTE]) {
      expect(note).not.toMatch(/자동매매|수익보장|보장|추천/)
    }
  })
})
