import { describe, expect, it } from 'vitest'
import { quoteSourceNote } from './quoteSourceNote'

/**
 * 코인 차트 헤더의 출처 표기 — **값이 캔들과 다른 거래소에서 왔을 때만 말한다.**
 *
 * ★근거는 운영 실측이다(2026-08-28)★ 바이낸스 티커는 HTTP 500, OKX 는 200 이다.
 * 시세만 폴백이 붙어 있어 지금은 `· binance` 라고 적힌 헤더 옆에 OKX 값이 뜬다 —
 * 아무 말도 안 하면 고객은 바이낸스 값으로 알고 지정가를 정한다(§178).
 */
describe('quoteSourceNote', () => {
  it('★다른 거래소가 값을 줬으면 그 이름을 적는다★', () => {
    expect(quoteSourceNote('okx', 'binance')).toBe('OKX')
  })

  it('같은 거래소면 적지 않는다 — 바로 옆 칸이 이미 말했다', () => {
    expect(quoteSourceNote('binance', 'binance')).toBeNull()
  })

  it('★`binanceusdm` 은 같은 것으로 본다 — id 가 아니라 표시명으로 비교한다★', () => {
    // 무기한 선물 응답이 밝히는 id 다. 화면에서는 둘 다 `Binance` 라 같은 말이 된다.
    expect(quoteSourceNote('binanceusdm', 'binance')).toBeNull()
  })

  it('출처를 모르면 아무것도 안 적는다 — 거래소를 지어내지 않는다', () => {
    expect(quoteSourceNote(null, 'binance')).toBeNull()
    expect(quoteSourceNote('', 'binance')).toBeNull()
    expect(quoteSourceNote(undefined, 'binance')).toBeNull()
  })

  it('캔들 거래소를 모를 때는 출처를 적는다 — 비교할 대상이 없으면 밝히는 쪽이 맞다', () => {
    expect(quoteSourceNote('okx', null)).toBe('OKX')
  })

  it('대소문자·공백이 달라도 같은 거래소로 본다', () => {
    expect(quoteSourceNote(' OKX ', 'okx')).toBeNull()
  })

  it('모르는 거래소도 그대로 밝힌다(첫 글자만 대문자) — 다르면 말해야 한다', () => {
    expect(quoteSourceNote('kraken', 'binance')).toBe('Kraken')
  })
})
