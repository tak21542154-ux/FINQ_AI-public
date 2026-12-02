import { describe, it, expect } from 'vitest'
import {
  krxTickSize,
  isOnKrxTick,
  floorToKrxTick,
  ceilToKrxTick,
  stepKrxPrice,
  krxTickHintText,
  krxOffTickWarningText,
  KRX_TICK_TABLE,
  KRX_TICK_ABOVE,
} from './krxTick'

describe('krxTickSize — KRX 2023-01 개편 표', () => {
  it('대역마다 호가 단위가 다르다', () => {
    expect(krxTickSize(1_500)).toBe(1)
    expect(krxTickSize(3_000)).toBe(5)
    expect(krxTickSize(12_000)).toBe(10)
    expect(krxTickSize(35_000)).toBe(50)
    expect(krxTickSize(70_000)).toBe(100)
    expect(krxTickSize(300_000)).toBe(500)
    expect(krxTickSize(700_000)).toBe(1_000)
  })

  it('경계값은 «미만» 이다 — 상한 그 자체는 다음 대역이다', () => {
    expect(krxTickSize(1_999)).toBe(1)
    expect(krxTickSize(2_000)).toBe(5)
    expect(krxTickSize(4_999)).toBe(5)
    expect(krxTickSize(5_000)).toBe(10)
    expect(krxTickSize(19_999)).toBe(10)
    expect(krxTickSize(20_000)).toBe(50)
    expect(krxTickSize(49_999)).toBe(50)
    expect(krxTickSize(50_000)).toBe(100)
    expect(krxTickSize(199_999)).toBe(100)
    expect(krxTickSize(200_000)).toBe(500)
    expect(krxTickSize(499_999)).toBe(500)
    expect(krxTickSize(500_000)).toBe(1_000)
  })

  it('말이 안 되는 값에는 가장 작은 단위를 쓴다(터지지 않는다)', () => {
    expect(krxTickSize(0)).toBe(1)
    expect(krxTickSize(-100)).toBe(1)
    expect(krxTickSize(NaN)).toBe(1)
    // Infinity 는 가격이 아니다 — 「1,000원 단위」라고 단정하지 않는다.
    expect(krxTickSize(Infinity)).toBe(1)
  })

  it('★백엔드 모의체결과 같은 표다★ paper_fill.TICK_TABLE 과 값이 어긋나면 깨진다', () => {
    // alpha-backend/app/engine/paper_fill.py:55 TICK_TABLE 을 그대로 옮긴 것.
    expect(KRX_TICK_TABLE.map((r) => [...r])).toEqual([
      [2_000, 1],
      [5_000, 5],
      [20_000, 10],
      [50_000, 50],
      [200_000, 100],
      [500_000, 500],
    ])
    expect(KRX_TICK_ABOVE).toBe(1_000)
  })
})

describe('isOnKrxTick', () => {
  it('호가 위에 있는 값만 참이다', () => {
    expect(isOnKrxTick(70_100)).toBe(true)
    expect(isOnKrxTick(70_155)).toBe(false)
    expect(isOnKrxTick(1_501)).toBe(true) // 1원 단위 대역
    expect(isOnKrxTick(3_005)).toBe(true)
    expect(isOnKrxTick(3_003)).toBe(false)
  })

  it('원 단위 정수가 아니면 거짓이다 — 주문가는 정수다', () => {
    expect(isOnKrxTick(70_150.7)).toBe(false)
    expect(isOnKrxTick(0)).toBe(false)
    expect(isOnKrxTick(-100)).toBe(false)
    expect(isOnKrxTick(NaN)).toBe(false)
  })
})

describe('floor/ceilToKrxTick', () => {
  it('가까운 호가로 내리고 올린다', () => {
    expect(floorToKrxTick(70_155)).toBe(70_100)
    expect(ceilToKrxTick(70_155)).toBe(70_200)
    expect(floorToKrxTick(3_003)).toBe(3_000)
    expect(ceilToKrxTick(3_003)).toBe(3_005)
  })

  it('★대역 아래로 새지 않는다★ 대역 시작값은 그 대역 tick 의 배수다', () => {
    expect(floorToKrxTick(20_005)).toBe(20_000)
    expect(floorToKrxTick(50_005)).toBe(50_000)
    expect(floorToKrxTick(200_050)).toBe(200_000)
    expect(floorToKrxTick(500_100)).toBe(500_000)
    expect(floorToKrxTick(2_001)).toBe(2_000)
    expect(floorToKrxTick(5_001)).toBe(5_000)
  })

  it('이미 호가 위면 움직이지 않는다', () => {
    expect(floorToKrxTick(70_100)).toBe(70_100)
    expect(ceilToKrxTick(70_100)).toBe(70_100)
  })
})

describe('stepKrxPrice — [-]/[+] 한 칸', () => {
  it('호가 위에 있으면 한 칸씩 움직인다', () => {
    expect(stepKrxPrice(70_100, 1)).toBe(70_200)
    expect(stepKrxPrice(70_100, -1)).toBe(70_000)
    expect(stepKrxPrice(3_000, 1)).toBe(3_005)
    expect(stepKrxPrice(1_500, -1)).toBe(1_499)
  })

  it('★대역 경계에서 칸을 건너뛰지 않는다★ 20,000 한 칸 아래는 19,990 이다', () => {
    // 지금 가격의 단위(50원)로 빼면 19,950 — 호가 네 칸을 한 번에 뛴다.
    expect(stepKrxPrice(20_000, -1)).toBe(19_990)
    expect(stepKrxPrice(50_000, -1)).toBe(49_950)
    expect(stepKrxPrice(5_000, -1)).toBe(4_995)
    expect(stepKrxPrice(2_000, -1)).toBe(1_999)
    expect(stepKrxPrice(200_000, -1)).toBe(199_900)
    expect(stepKrxPrice(500_000, -1)).toBe(499_500)
  })

  it('올릴 때도 경계를 정확히 밟는다', () => {
    expect(stepKrxPrice(1_999, 1)).toBe(2_000)
    expect(stepKrxPrice(4_995, 1)).toBe(5_000)
    expect(stepKrxPrice(19_990, 1)).toBe(20_000)
    expect(stepKrxPrice(49_950, 1)).toBe(50_000)
  })

  it('★어긋난 값은 한 걸음에 «맞추기만» 한다★ 두 걸음 가지 않는다', () => {
    expect(stepKrxPrice(70_155, 1)).toBe(70_200)
    expect(stepKrxPrice(70_155, -1)).toBe(70_100)
  })

  it('0 아래로 내려가지 않는다', () => {
    expect(stepKrxPrice(1, -1)).toBe(1)
    expect(stepKrxPrice(0, -1)).toBe(0)
    expect(stepKrxPrice(NaN, 1)).toBeNaN()
  })

  // ★BACKLOG ⓡ-1ᵇ¹ᵃ′★ 종전에는 맨 앞에서 `Math.floor(price)` 를 해, 소수를 자른
  // 값이 «호가 위» 에 서면 거기서 **한 칸 더** 움직였다. 소수는 어긋난 값이므로
  // 가는 방향의 가장 가까운 호가에 «붙이기만» 해야 한다.
  it('★소수는 가장 가까운 호가에 붙이기만 한다★ 지나쳐 한 칸 더 가지 않는다', () => {
    expect(stepKrxPrice(1_500.5, -1)).toBe(1_500) // 종전 1,499 — 한 칸 지나쳤다
    expect(stepKrxPrice(1_500.5, 1)).toBe(1_501)
    expect(stepKrxPrice(70_000.5, -1)).toBe(70_000) // 종전 69,900 — 한 칸 지나쳤다
    expect(stepKrxPrice(70_000.5, 1)).toBe(70_100)
  })

  it('호가 위가 아닌 소수는 종전대로 양쪽 가장 가까운 호가로 간다', () => {
    expect(stepKrxPrice(70_050.5, -1)).toBe(70_000)
    expect(stepKrxPrice(70_050.5, 1)).toBe(70_100)
  })

  it('한 걸음의 결과는 언제나 호가 위의 정수다', () => {
    for (const p of [1_500.5, 70_000.5, 70_050.5, 19_999.9, 2_000.4]) {
      for (const dir of [1, -1] as const) {
        const next = stepKrxPrice(p, dir)
        expect(Number.isInteger(next)).toBe(true)
        expect(isOnKrxTick(next)).toBe(true)
      }
    }
  })
})

describe('krxTickHintText', () => {
  it('그 가격대의 호가 단위를 적는다', () => {
    expect(krxTickHintText(70_000)).toBe('이 가격대의 호가 단위: 100원')
    expect(krxTickHintText(1_500)).toBe('이 가격대의 호가 단위: 1원')
    expect(krxTickHintText(700_000)).toBe('이 가격대의 호가 단위: 1,000원')
  })

  it('모르면 아무 말도 하지 않는다(§178)', () => {
    expect(krxTickHintText(0)).toBeNull()
    expect(krxTickHintText(-1)).toBeNull()
    expect(krxTickHintText(NaN)).toBeNull()
  })
})

describe('krxOffTickWarningText', () => {
  it('맞는 값에는 아무 말도 하지 않는다', () => {
    expect(krxOffTickWarningText(70_100)).toBeNull()
    expect(krxOffTickWarningText(1_501)).toBeNull()
  })

  it('★가까운 호가를 «둘 다» 적는다★ 한쪽으로 유도하지 않는다', () => {
    const t = krxOffTickWarningText(70_155)
    expect(t).toContain('70,155원')
    expect(t).toContain('호가 단위(100원)')
    expect(t).toContain('70,100원')
    expect(t).toContain('70,200원')
  })

  it('★막지 않는다는 것을 그 자리에서 말한다★ ETF·ETN 은 체계가 다르다', () => {
    expect(krxOffTickWarningText(70_155)).toContain('막지는 않습니다')
  })

  it('값이 아닌 것에는 침묵한다', () => {
    expect(krxOffTickWarningText(0)).toBeNull()
    expect(krxOffTickWarningText(-1)).toBeNull()
    expect(krxOffTickWarningText(NaN)).toBeNull()
  })

  // ★BACKLOG ⓡ-1ᵇ¹ᵃ′ — 옛 계약을 뒤집는다★ 종전에는 정수가 아니면 `null` 이라
  // 화면이 **아무 말도 하지 않았다.** 그런데 가격 칸은 소수를 받는다(PC
  // `parseOrderPriceInput`, 폰 `sanitizePriceInput`). 국내주식 주문가가 원 단위
  // 정수라는 것은 우리가 «아는 사실» 이므로 침묵할 이유가 없다.
  it('★소수에도 말을 한다★ 종전에는 한 마디도 안 했다', () => {
    const w = krxOffTickWarningText(1_500.5)!
    expect(w).toContain('1,500.5원')
    expect(w).toContain('원 단위')
    expect(w).toContain('1,500원 또는 1,501원이 가까운 호가입니다')
    expect(w).toContain('막지는 않습니다')
  })

  it('되읽는 숫자를 반올림하지 않는다(§178) — 고객이 넣지 않은 값을 만들지 않는다', () => {
    expect(krxOffTickWarningText(70_150.7891)).toContain('70,150.7891원')
  })

  it('1원 미만이면 아래쪽 호가가 없으므로 위쪽 하나만 적는다', () => {
    const w = krxOffTickWarningText(0.5)!
    expect(w).toContain('1원이 가장 가까운 호가입니다')
    expect(w).not.toContain('0원')
  })
})
