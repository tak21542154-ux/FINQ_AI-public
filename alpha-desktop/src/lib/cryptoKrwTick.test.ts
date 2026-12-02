import { describe, it, expect } from 'vitest'
import {
  cryptoKrwTickSize,
  isOnCryptoKrwTick,
  floorToCryptoKrwTick,
  ceilToCryptoKrwTick,
  stepCryptoKrwPrice,
  cryptoKrwTickHintText,
  cryptoKrwOffTickWarningText,
  CRYPTO_KRW_TICK_TABLE,
  CRYPTO_KRW_TICK_ABOVE,
} from './cryptoKrwTick'

/**
 * ★표는 옮겨 온 것이지 새로 정한 것이 아니다★ `CoinOrderPanel.tsx` 안에 있던
 * `getCryptoTick` 과 값이 한 개라도 다르면 안 된다 — 옮기면서 손보면 잰 적 없는 것을
 * 바꾸는 셈이다.
 */
function legacyGetCryptoTick(price: number): number {
  if (price < 1) return 0.0001
  if (price < 10) return 0.001
  if (price < 100) return 0.01
  if (price < 1000) return 0.1
  if (price < 10000) return 1
  if (price < 100000) return 10
  if (price < 500000) return 50
  if (price < 1000000) return 100
  if (price < 2000000) return 500
  return 1000
}

describe('cryptoKrwTickSize — 옮겨 온 표와 한 값도 다르지 않다', () => {
  it('종전 패널 안의 표와 같은 값을 낸다', () => {
    const probes = [
      0.5, 0.9999, 1, 1.5, 9.999, 10, 50, 99.99, 100, 500, 999.9, 1000, 5000,
      9999, 10000, 50000, 99990, 100000, 300000, 499950, 500000, 700000,
      999900, 1000000, 1500000, 1999500, 2000000, 5000000, 85000000,
    ]
    for (const p of probes) {
      expect(cryptoKrwTickSize(p), `price=${p}`).toBe(legacyGetCryptoTick(p))
    }
  })

  it('표 자체의 값도 못박는다(업비트 원화 마켓 기준으로 옮겨 온 것)', () => {
    expect(CRYPTO_KRW_TICK_TABLE.map((r) => [r[0], r[1]])).toEqual([
      [1, 0.0001],
      [10, 0.001],
      [100, 0.01],
      [1_000, 0.1],
      [10_000, 1],
      [100_000, 10],
      [500_000, 50],
      [1_000_000, 100],
      [2_000_000, 500],
    ])
    expect(CRYPTO_KRW_TICK_ABOVE).toBe(1000)
  })

  it('말이 안 되는 값은 가장 작은 단위로 본다(던지지 않는다)', () => {
    expect(cryptoKrwTickSize(0)).toBe(0.0001)
    expect(cryptoKrwTickSize(-5)).toBe(0.0001)
    expect(cryptoKrwTickSize(NaN)).toBe(0.0001)
  })
})

describe('isOnCryptoKrwTick', () => {
  it('대역별로 올라 있는 값을 가려낸다', () => {
    expect(isOnCryptoKrwTick(0.5)).toBe(true)      // 0.0001 배수
    expect(isOnCryptoKrwTick(0.9999)).toBe(true)
    expect(isOnCryptoKrwTick(9.999)).toBe(true)    // 0.001 배수
    expect(isOnCryptoKrwTick(99.99)).toBe(true)    // 0.01 배수
    expect(isOnCryptoKrwTick(999.9)).toBe(true)    // 0.1 배수
    expect(isOnCryptoKrwTick(9999)).toBe(true)     // 1 배수
    expect(isOnCryptoKrwTick(99990)).toBe(true)    // 10 배수
    expect(isOnCryptoKrwTick(100050)).toBe(true)   // 50 배수
    expect(isOnCryptoKrwTick(85000000)).toBe(true) // 1000 배수
  })

  it('어긋난 값을 가려낸다', () => {
    expect(isOnCryptoKrwTick(99.995)).toBe(false)
    expect(isOnCryptoKrwTick(1500.55)).toBe(false)
    expect(isOnCryptoKrwTick(100005)).toBe(false)  // 50 단위 대역
    expect(isOnCryptoKrwTick(85000001)).toBe(false)
  })

  it('0.0001 원보다 잘게 친 값은 어느 칸에도 못 올라간다', () => {
    expect(isOnCryptoKrwTick(0.00005)).toBe(false)
  })

  it('0·음수·NaN 은 false 다', () => {
    expect(isOnCryptoKrwTick(0)).toBe(false)
    expect(isOnCryptoKrwTick(-1)).toBe(false)
    expect(isOnCryptoKrwTick(NaN)).toBe(false)
  })
})

describe('floor/ceil — 부동소수로 새지 않는다', () => {
  it('종전 구현이 틀리던 자리에서 맞는 값을 낸다', () => {
    // Math.floor(100.1 / 0.1) * 0.1 === 100 (1000.9999… 로 계산된다)
    expect(floorToCryptoKrwTick(100.1)).toBe(100.1)
    expect(ceilToCryptoKrwTick(100.1)).toBe(100.1)
    expect(floorToCryptoKrwTick(1.001)).toBe(1.001)
    expect(floorToCryptoKrwTick(0.3001)).toBe(0.3001)
  })

  it('어긋난 값을 양쪽으로 붙인다', () => {
    expect(floorToCryptoKrwTick(100005)).toBe(100000)
    expect(ceilToCryptoKrwTick(100005)).toBe(100050)
    expect(floorToCryptoKrwTick(99.995)).toBe(99.99)
    expect(ceilToCryptoKrwTick(99.995)).toBe(100)
  })
})

describe('stepCryptoKrwPrice — ★대역 경계에서 칸을 건너뛰지 않는다★', () => {
  /**
   * 종전 [▼](`snapTick(cur - tick, 'up')`)가 실제로 내놓던 값이다 — 실측해서 적었다.
   * 이 표가 뒤집힌 계약이다.
   */
  it('[▼] 는 한 칸만 내려간다(종전에는 최대 아홉 칸을 뛰었다)', () => {
    const cases: Array<[number, number, number]> = [
      // [현재가, 맞는 한 칸 아래, 종전 구현이 내놓던 값]
      [100000, 99990, 99950],
      [10000, 9999, 9990],
      [1000, 999.9, 999],
      [500000, 499950, 499900],
      [1000000, 999900, 999500],
      [2000000, 1999500, 1999000],
      [100, 99.99, 99.9],
      [10, 9.999, 9.99],
      [1, 0.9999, 0.999],
    ]
    for (const [cur, want, legacy] of cases) {
      expect(stepCryptoKrwPrice(cur, -1), `price=${cur}`).toBe(want)
      expect(want, `price=${cur} 는 종전 값과 달라야 한다`).not.toBe(legacy)
    }
  })

  it('[▲] 는 한 칸 올라간다 — ★종전에는 어떤 가격에서 아무 일도 안 했다★', () => {
    // 종전: snapTick(100 + 0.1, 'down') === 100 (버튼이 죽어 있었다)
    expect(stepCryptoKrwPrice(100, 1)).toBe(100.1)
    expect(stepCryptoKrwPrice(1, 1)).toBe(1.001)
    expect(stepCryptoKrwPrice(0.3, 1)).toBe(0.3001)
    // 대역 경계에서도 한 칸이다
    expect(stepCryptoKrwPrice(99990, 1)).toBe(100000)
    expect(stepCryptoKrwPrice(100000, 1)).toBe(100050)
    expect(stepCryptoKrwPrice(85000000, 1)).toBe(85001000)
  })

  it('어긋난 값은 «가는 방향의» 가장 가까운 호가에 붙이기만 한다(두 걸음 가지 않는다)', () => {
    expect(stepCryptoKrwPrice(100005, -1)).toBe(100000)
    expect(stepCryptoKrwPrice(100005, 1)).toBe(100050)
    expect(stepCryptoKrwPrice(1500.55, -1)).toBe(1500)
    expect(stepCryptoKrwPrice(1500.55, 1)).toBe(1501)
  })

  it('0 아래로 내려가지 않는다 — 0원은 주문가가 아니다', () => {
    expect(stepCryptoKrwPrice(0.0001, -1)).toBe(0.0001)
    expect(stepCryptoKrwPrice(0.00005, -1)).toBe(0.00005)
  })

  it('말이 안 되는 값은 그대로 돌려준다(값을 지어내지 않는다)', () => {
    expect(stepCryptoKrwPrice(0, 1)).toBe(0)
    expect(stepCryptoKrwPrice(-3, -1)).toBe(-3)
    expect(Number.isNaN(stepCryptoKrwPrice(NaN, 1))).toBe(true)
  })

  it('[▲] 뒤에 [▼] 를 누르면 제자리로 돌아온다(대역 경계 포함)', () => {
    for (const p of [0.5, 1, 9.999, 10, 99.99, 100, 999.9, 1000, 9999, 10000,
                     99990, 100000, 499950, 500000, 999900, 1000000, 1999500,
                     2000000, 85000000]) {
      const up = stepCryptoKrwPrice(p, 1)
      expect(stepCryptoKrwPrice(up, -1), `price=${p}`).toBe(p)
    }
  })
})

describe('cryptoKrwTickHintText', () => {
  it('이 가격대의 호가 단위를 적는다', () => {
    expect(cryptoKrwTickHintText(85000000)).toBe('이 가격대의 호가 단위: 1,000원')
    expect(cryptoKrwTickHintText(50000)).toBe('이 가격대의 호가 단위: 10원')
  })

  it('★소수 단위를 「0」으로 되읽지 않는다★ toLocaleString 은 0.0001 을 0 으로 만든다', () => {
    expect(cryptoKrwTickHintText(0.5)).toBe('이 가격대의 호가 단위: 0.0001원')
    expect(cryptoKrwTickHintText(5)).toBe('이 가격대의 호가 단위: 0.001원')
    expect(cryptoKrwTickHintText(500)).toBe('이 가격대의 호가 단위: 0.1원')
  })

  it('★모르면 아무 말도 하지 않는다(§178)★ 칸을 못 읽으면 null 이다', () => {
    expect(cryptoKrwTickHintText(NaN)).toBeNull()
    expect(cryptoKrwTickHintText(0)).toBeNull()
    expect(cryptoKrwTickHintText(-1)).toBeNull()
  })
})

describe('cryptoKrwOffTickWarningText', () => {
  it('호가에 맞으면 아무 말도 하지 않는다', () => {
    expect(cryptoKrwOffTickWarningText(85000000)).toBeNull()
    expect(cryptoKrwOffTickWarningText(99.99)).toBeNull()
  })

  it('어긋나면 가까운 호가를 ★둘 다★ 적는다(한쪽으로 유도하지 않는다)', () => {
    const t = cryptoKrwOffTickWarningText(100005)
    expect(t).toContain('100,005원은 원화 마켓 호가 단위(50원)에 맞지 않습니다')
    expect(t).toContain('100,000원 또는 100,050원이 가까운 호가입니다')
    expect(t).toContain('거래소에서 반려될 수 있습니다')
  })

  it('소수부는 친 그대로 되읽는다 — 반올림해 주면 안 넣은 숫자를 지어내는 것이다', () => {
    const t = cryptoKrwOffTickWarningText(1500.5555)
    expect(t).toContain('1,500.5555원은')
  })

  it('★막지는 않는다★ 거래소마다 다를 수 있다고 그대로 적는다', () => {
    expect(cryptoKrwOffTickWarningText(100005)).toContain(
      '거래소마다 호가 단위가 달라 전송을 막지는 않습니다',
    )
  })

  it('아래쪽 호가가 없으면 위쪽 하나만 적는다(0원은 주문가가 아니다)', () => {
    const t = cryptoKrwOffTickWarningText(0.00005)
    expect(t).toContain('0.0001원이 가장 가까운 호가입니다')
    expect(t).not.toContain('또는')
  })

  it('★모르면 아무 말도 하지 않는다(§178)★', () => {
    expect(cryptoKrwOffTickWarningText(NaN)).toBeNull()
    expect(cryptoKrwOffTickWarningText(0)).toBeNull()
    expect(cryptoKrwOffTickWarningText(-1)).toBeNull()
  })
})
