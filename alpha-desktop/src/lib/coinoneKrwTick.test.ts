import { describe, it, expect } from 'vitest'
import {
  COINONE_KRW_TICK_TABLE,
  COINONE_KRW_TICK_ABOVE,
  coinoneKrwTickSize,
  isOnCoinoneKrwTick,
  coinoneOrderPrice,
  stepCoinoneKrwPrice,
  coinoneKrwTickHintText,
  coinoneKrwAlignWarningText,
} from './coinoneKrwTick'
import { cryptoKrwTickSize } from './cryptoKrwTick'

/**
 * ★표는 옮겨 온 것이지 새로 정한 것이 아니다★
 * `alpha-backend/app/adapters/coinone_adapter.py:319 _tick_size` 를 그대로 옮겼다.
 * 값이 한 개라도 다르면 화면이 백엔드와 다른 말을 하게 된다 — 이 파일이 있는 이유다.
 */
function backendCoinoneTick(price: number): number {
  for (const [limit, tick] of [
    [1, 0.0001],
    [10, 0.001],
    [100, 0.01],
    [1_000, 0.1],
    [10_000, 1],
    [100_000, 10],
    [1_000_000, 100],
    [10_000_000, 1_000],
  ] as const) {
    if (price < limit) return tick
  }
  return 10_000
}

describe('coinoneKrwTickSize — 백엔드 어댑터 표와 한 값도 다르지 않다', () => {
  const probes = [
    0.0001, 0.5, 0.9999, 1, 9.999, 10, 99.99, 100, 999.9, 1_000, 9_999, 10_000,
    99_990, 100_000, 300_050, 499_900, 500_000, 999_900, 1_000_000, 1_500_500,
    1_999_500, 2_000_000, 9_999_000, 10_000_000, 85_000_000, 85_001_000,
  ]
  it.each(probes)('%s 원', (p) => {
    expect(coinoneKrwTickSize(p)).toBe(backendCoinoneTick(p))
  })

  it('표의 마지막 칸 위는 10,000원이다', () => {
    expect(COINONE_KRW_TICK_ABOVE).toBe(10_000)
    expect(COINONE_KRW_TICK_TABLE[COINONE_KRW_TICK_TABLE.length - 1]).toEqual([10_000_000, 1_000])
  })

  it('말이 안 되는 값에는 가장 작은 단위를 돌려준다', () => {
    expect(coinoneKrwTickSize(0)).toBe(0.0001)
    expect(coinoneKrwTickSize(-5)).toBe(0.0001)
    expect(coinoneKrwTickSize(NaN)).toBe(0.0001)
  })
})

/**
 * ★이 조각이 찾은 결함 그 자체★ 화면 표(업비트 기준)와 코인원 표가 갈리는 세 대역.
 * 여기가 다시 같아지면(=누가 한쪽 표를 손보면) 이 테스트가 먼저 깨진다.
 */
describe('화면 표(업비트)와 코인원 표가 다른 대역', () => {
  it.each([
    [100_000, 50, 100],
    [300_050, 50, 100],
    [499_900, 50, 100],
    [1_000_000, 500, 1_000],
    [1_500_500, 500, 1_000],
    [10_000_000, 1_000, 10_000],
    [85_001_000, 1_000, 10_000],
  ])('%s 원 — 화면 %s원 / 코인원 %s원', (price, screen, coinone) => {
    expect(cryptoKrwTickSize(price)).toBe(screen)
    expect(coinoneKrwTickSize(price)).toBe(coinone)
  })

  it('나머지 대역은 두 표가 같다 — 다르다고 넓혀 말하지 않는다', () => {
    for (const p of [0.5, 5, 50, 500, 5_000, 50_000, 500_000, 700_000, 2_000_000, 5_000_000]) {
      expect(coinoneKrwTickSize(p)).toBe(cryptoKrwTickSize(p))
    }
  })
})

describe('coinoneOrderPrice — 백엔드가 실제로 실어 보내는 값(내림)', () => {
  it('호가에 맞는 값은 그대로 나간다', () => {
    expect(coinoneOrderPrice(85_000_000)).toBe(85_000_000)
    expect(coinoneOrderPrice(300_000)).toBe(300_000)
    expect(coinoneOrderPrice(0.1234)).toBe(0.1234)
  })

  it('★올림이 아니라 내림이다★ — 매도 지정가는 의도보다 싸게 선다', () => {
    expect(coinoneOrderPrice(85_001_000)).toBe(85_000_000)
    expect(coinoneOrderPrice(1_500_500)).toBe(1_500_000)
    expect(coinoneOrderPrice(300_050)).toBe(300_000)
  })

  it('부동소수로 한 칸 아래로 새지 않는다', () => {
    expect(coinoneOrderPrice(100.1)).toBe(100.1)
    expect(coinoneOrderPrice(1.001)).toBe(1.001)
    expect(coinoneOrderPrice(1_000.9)).toBe(1_000)
  })

  it('호가 단위보다 잘게 친 값은 0원이 된다(백엔드도 그렇다)', () => {
    expect(coinoneOrderPrice(0.00005)).toBe(0)
  })
})

describe('stepCoinoneKrwPrice — [▲]/[▼] 는 코인원 호가 한 칸', () => {
  it('BTC 대역은 10,000원씩 움직인다(화면 표라면 1,000원이었다)', () => {
    expect(stepCoinoneKrwPrice(85_000_000, 1)).toBe(85_010_000)
    expect(stepCoinoneKrwPrice(85_000_000, -1)).toBe(84_990_000)
  })

  it('대역 경계에서 칸을 건너뛰지 않는다', () => {
    expect(stepCoinoneKrwPrice(10_000_000, -1)).toBe(9_999_000)
    expect(stepCoinoneKrwPrice(1_000_000, -1)).toBe(999_900)
    expect(stepCoinoneKrwPrice(100_000, -1)).toBe(99_990)
  })

  it('어긋난 값은 먼저 «맞추기만» 한다', () => {
    expect(stepCoinoneKrwPrice(85_001_000, -1)).toBe(85_000_000)
    expect(stepCoinoneKrwPrice(85_001_000, 1)).toBe(85_010_000)
  })

  it('기준이 없으면 값을 만들지 않는다', () => {
    expect(stepCoinoneKrwPrice(0, 1)).toBe(0)
    expect(stepCoinoneKrwPrice(NaN, -1)).toBeNaN()
  })
})

describe('coinoneKrwTickHintText — 코인원 기준이라고 밝힌다', () => {
  it('가격대의 코인원 단위를 적는다', () => {
    expect(coinoneKrwTickHintText(85_000_000)).toBe('이 가격대의 코인원 호가 단위: 10,000원')
    expect(coinoneKrwTickHintText(300_000)).toBe('이 가격대의 코인원 호가 단위: 100원')
  })

  it('0.0001 을 「0」으로 되읽지 않는다', () => {
    expect(coinoneKrwTickHintText(0.5)).toContain('0.0001원')
  })

  it('값이 없으면 아무 말도 하지 않는다', () => {
    expect(coinoneKrwTickHintText(NaN)).toBeNull()
    expect(coinoneKrwTickHintText(0)).toBeNull()
  })
})

describe('coinoneKrwAlignWarningText — 「반려」가 아니라 「이 값으로 접수된다」', () => {
  it('호가에 맞으면 아무 말도 하지 않는다', () => {
    expect(coinoneKrwAlignWarningText(85_000_000, 'sell')).toBeNull()
    expect(coinoneKrwAlignWarningText(85_000_000, 'buy')).toBeNull()
  })

  it('매도는 «의도보다 싸게 팔린다» 를 적는다', () => {
    const t = coinoneKrwAlignWarningText(85_001_000, 'sell')!
    expect(t).toContain('85,001,000원은 코인원 호가 단위(10,000원)에 맞지 않습니다')
    expect(t).toContain('85,000,000원으로 내려서 접수됩니다')
    expect(t).toContain('의도보다 1,000원 싸게 팔립니다')
  })

  it('매수는 «체결이 늦어질 수 있다» 를 적는다 — 방향을 뭉뚱그리지 않는다', () => {
    const t = coinoneKrwAlignWarningText(85_001_000, 'buy')!
    expect(t).toContain('85,000,000원으로 내려서 접수됩니다')
    expect(t).toContain('체결이 늦어질 수 있습니다')
    expect(t).not.toContain('싸게 팔립니다')
  })

  it('★업비트 문구를 재활용하지 않는다★ 코인원에서 일어나는 일은 반려가 아니다', () => {
    const t = coinoneKrwAlignWarningText(300_050, 'buy')!
    expect(t).not.toContain('반려될 수 있습니다')
    expect(t).toContain('300,000원으로 내려서 접수됩니다')
  })

  it('내리면 0원이 되는 값은 «주문을 받지 않는다» 고 적는다', () => {
    const t = coinoneKrwAlignWarningText(0.00005, 'buy')!
    expect(t).toContain('내림하면 0원이라 코인원이 주문을 받지 않습니다')
  })

  it('값이 없으면 아무 말도 하지 않는다', () => {
    expect(coinoneKrwAlignWarningText(NaN, 'buy')).toBeNull()
    expect(coinoneKrwAlignWarningText(0, 'sell')).toBeNull()
  })
})
