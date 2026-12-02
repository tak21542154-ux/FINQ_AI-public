import { describe, it, expect } from 'vitest'
import { LIVE_ORDER_UNSUPPORTED, liveOrderNotice, liveOrderSupported } from './liveOrderSupport'

describe('liveOrderSupport', () => {
  it('국내 선물·옵션은 사유를 준다', () => {
    expect(liveOrderNotice('kr_futures')).toContain('주문은 나가지 않습니다')
    expect(liveOrderNotice('kr_options')).toContain('주문은 나가지 않습니다')
    expect(liveOrderSupported('kr_futures')).toBe(false)
    expect(liveOrderSupported('kr_options')).toBe(false)
  })

  it('사유는 어느 자산군인지 이름으로 밝힌다 — 두 칸이 같은 말이면 안 된다', () => {
    expect(liveOrderNotice('kr_futures')).toContain('국내 선물')
    expect(liveOrderNotice('kr_options')).toContain('국내 옵션')
    expect(liveOrderNotice('kr_futures')).not.toBe(liveOrderNotice('kr_options'))
  })

  it('실주문이 나가는 자산군은 막지 않는다', () => {
    for (const ac of ['stock', 'us_stock', 'crypto', 'spot', 'futures']) {
      expect(liveOrderNotice(ac)).toBeNull()
      expect(liveOrderSupported(ac)).toBe(true)
    }
  })

  it('빈 값·모르는 자산군은 없는 제약을 지어내지 않는다', () => {
    for (const ac of ['', '   ', null, undefined, 'kr_bonds', 'stock2']) {
      expect(liveOrderNotice(ac)).toBeNull()
      expect(liveOrderSupported(ac)).toBe(true)
    }
  })

  it('대소문자·앞뒤 공백이 섞여 와도 같은 판정이다', () => {
    expect(liveOrderNotice(' KR_Futures ')).toBe(LIVE_ORDER_UNSUPPORTED.kr_futures)
    expect(liveOrderSupported('KR_OPTIONS')).toBe(false)
  })

  it('표에 든 자산군은 둘뿐이다 — 늘리려면 백엔드와 같이 늘려야 한다', () => {
    expect(Object.keys(LIVE_ORDER_UNSUPPORTED).sort()).toEqual(['kr_futures', 'kr_options'])
  })
})
