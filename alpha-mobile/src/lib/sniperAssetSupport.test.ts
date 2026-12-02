import { describe, it, expect } from 'vitest'
import {
  SNIPER_ASSET_CLASSES,
  isSniperAsset,
  sniperUnsupportedNotice,
} from './sniperAssetSupport'

describe('isSniperAsset — 백엔드 `routes/sniper.py:80` 과 같은 자산군', () => {
  it('코인 세 자산군을 전부 받는다', () => {
    expect(isSniperAsset('crypto')).toBe(true)
    expect(isSniperAsset('futures')).toBe(true)
    // ★이 줄이 조각 40 이다★ 폰만 막고 있던 코인 «현물».
    expect(isSniperAsset('spot')).toBe(true)
  })

  it('목록이 백엔드가 받는 셋과 정확히 같다', () => {
    expect([...SNIPER_ASSET_CLASSES].sort()).toEqual(['crypto', 'futures', 'spot'])
  })

  it('코인이 아닌 자산군은 받지 않는다', () => {
    for (const ac of ['stock', 'us_stock', 'kr_futures', 'kr_options']) {
      expect(isSniperAsset(ac)).toBe(false)
    }
  })

  it('값이 없거나 공백이면 false — 없는 것을 있다고 하지 않는다', () => {
    expect(isSniperAsset(undefined)).toBe(false)
    expect(isSniperAsset(null)).toBe(false)
    expect(isSniperAsset('   ')).toBe(false)
  })

  it('대소문자·앞뒤 공백은 같은 값으로 본다', () => {
    expect(isSniperAsset(' SPOT ')).toBe(true)
    expect(isSniperAsset('Futures')).toBe(true)
  })
})

describe('sniperUnsupportedNotice', () => {
  it('쓸 수 있는 계좌면 null — 화면은 본문을 그린다', () => {
    expect(sniperUnsupportedNotice('spot')).toBeNull()
    expect(sniperUnsupportedNotice('crypto')).toBeNull()
    expect(sniperUnsupportedNotice('futures')).toBeNull()
  })

  it('안 되는 계좌는 «이 계좌가 무엇인지» 를 이름으로 말한다', () => {
    const n = sniperUnsupportedNotice('stock')!
    expect(n.title).toBe('코인 계좌 전용')
    expect(n.description).toContain('국내주식')
  })

  it('되는 자산군을 이름으로 적는다 — 증권사 이름을 예시로 나열하지 않는다', () => {
    const n = sniperUnsupportedNotice('stock')!
    expect(n.description).toContain('코인 KR')
    expect(n.description).toContain('코인 현물')
    expect(n.description).toContain('코인 선물')
    // 예전 문구는 「Binance · Upbit · Bithumb 등」이라 현물 거래소를 빠뜨린 채
    // 「코인 거래소 전용」이라고만 말했다 — 되는 것을 안 되는 것처럼 읽혔다.
    expect(n.description).not.toContain('Bithumb')
  })

  it('모르는 자산군은 이름을 지어내지 않고 내부 코드를 그대로 적는다 (§178)', () => {
    const n = sniperUnsupportedNotice('some_new_class')!
    expect(n.description).toContain('some_new_class')
  })

  it('자산군을 못 읽었으면 「안 됩니다」가 아니라 못 읽었다고 적는다 (§178)', () => {
    const n = sniperUnsupportedNotice(undefined)!
    expect(n.title).toContain('확인하지 못했습니다')
    expect(n.description).toContain('다시 시도')
    expect(n.title).not.toBe('코인 계좌 전용')
  })
})
