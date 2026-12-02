import { describe, it, expect } from 'vitest'
import {
  parseOrderPriceInput,
  stepOrderPrice,
  orderTickHint,
  orderOffTickWarning,
} from './orderPriceStep'
import { stepKrxPrice, krxTickHintText, krxOffTickWarningText } from './krxTick'

const KR = { isUsStock: false, fallback: null as number | null }
const US = { isUsStock: true, fallback: null as number | null }

describe('parseOrderPriceInput — 못 읽으면 0 으로 때우지 않는다', () => {
  it('숫자를 읽는다(쉼표·공백은 걷어낸다)', () => {
    expect(parseOrderPriceInput('70100')).toBe(70100)
    expect(parseOrderPriceInput('70,100')).toBe(70100)
    expect(parseOrderPriceInput(' 70100 ')).toBe(70100)
    expect(parseOrderPriceInput('70.15')).toBe(70.15)
  })
  it('빈 칸·글자·0·음수는 null 이다', () => {
    for (const raw of ['', '   ', 'abc', '0', '-100', '1e3', '1.2.3']) {
      expect(parseOrderPriceInput(raw)).toBeNull()
    }
  })
})

describe('[▼] 가 대역 경계에서 칸을 건너뛰던 것 — ⓡ-1ᵇ¹ᵇ', () => {
  // 종전 OrderPanel 의 `snapToTick(cur - tick, 'up')` 이 내던 값 → 맞는 값
  const cases: Array<[number, number, number]> = [
    [2_000, 1_995, 1_999],
    [5_000, 4_990, 4_995],
    [20_000, 19_950, 19_990],
    [50_000, 49_900, 49_950],
    [200_000, 199_500, 199_900],
    [500_000, 499_000, 499_500],
  ]
  for (const [cur, wrong, right] of cases) {
    it(`${cur.toLocaleString()}원에서 한 칸 내리면 ${right.toLocaleString()}원이다`, () => {
      expect(stepOrderPrice(String(cur), -1, KR)).toBe(String(right))
      expect(stepOrderPrice(String(cur), -1, KR)).not.toBe(String(wrong))
    })
  }
})

describe('[▲]/[▼] 는 «호가 한 칸» 이다 — 정정 창·폰과 같은 한 벌', () => {
  it('국내주식은 `stepKrxPrice` 와 한 글자도 다르지 않다', () => {
    for (const p of [1_500, 1_999, 2_000, 4_995, 5_000, 19_990, 20_000, 70_100, 70_155, 499_500, 1_000_000]) {
      expect(stepOrderPrice(String(p), 1, KR)).toBe(String(stepKrxPrice(p, 1)))
      expect(stepOrderPrice(String(p), -1, KR)).toBe(String(stepKrxPrice(p, -1)))
    }
  })
  it('호가에 어긋난 값은 «가는 방향의» 가장 가까운 호가에 붙이기만 한다(두 걸음 가지 않는다)', () => {
    expect(stepOrderPrice('70155', 1, KR)).toBe('70200')
    expect(stepOrderPrice('70155', -1, KR)).toBe('70100')
  })
  it('칸이 비어 있으면 지금 종목의 현재가에서 한 칸 움직인다', () => {
    expect(stepOrderPrice('', 1, { isUsStock: false, fallback: 70_100 })).toBe('70200')
    expect(stepOrderPrice('', -1, { isUsStock: false, fallback: 20_000 })).toBe('19990')
  })
  it('★기준이 없으면 칸을 그대로 둔다 — 근거 없는 「1원」을 만들지 않는다★', () => {
    expect(stepOrderPrice('', 1, KR)).toBe('')
    expect(stepOrderPrice('', -1, KR)).toBe('')
    expect(stepOrderPrice('abc', 1, KR)).toBe('abc')
    expect(stepOrderPrice('', 1, { isUsStock: false, fallback: 0 })).toBe('')
  })
})

describe('미국주식은 KRX 호가가 아니다', () => {
  it('$0.01 씩 움직이고 소수 두 자리로 적는다', () => {
    expect(stepOrderPrice('70.15', 1, US)).toBe('70.16')
    expect(stepOrderPrice('70.15', -1, US)).toBe('70.14')
    expect(stepOrderPrice('', 1, { isUsStock: true, fallback: 12.3 })).toBe('12.31')
  })
  it('0 이하로 내려가지 않는다', () => {
    expect(stepOrderPrice('0.01', -1, US)).toBe('0.01')
  })
  it('호가 단위 안내도 경고도 하지 않는다', () => {
    expect(orderTickHint('70.15', US)).toBeNull()
    expect(orderOffTickWarning('70.15', US)).toBeNull()
    expect(orderTickHint('', { isUsStock: true, fallback: 12.3 })).toBeNull()
  })
})

describe('화면에 적는 두 줄 — 문구는 정정 창·폰과 한 벌이다', () => {
  it('호가 단위 안내는 `krxTickHintText` 그대로다', () => {
    expect(orderTickHint('70100', KR)).toBe(krxTickHintText(70_100))
    expect(orderTickHint('1500', KR)).toBe(krxTickHintText(1_500))
  })
  it('칸이 비면 현재가 대역으로 안내한다', () => {
    expect(orderTickHint('', { isUsStock: false, fallback: 70_100 })).toBe(krxTickHintText(70_100))
  })
  it('★모르면 아무 말도 하지 않는다(§178)★ 기준이 없으면 줄 자체가 없다', () => {
    expect(orderTickHint('', KR)).toBeNull()
    expect(orderTickHint('abc', KR)).toBeNull()
  })
  it('호가에 맞는 값에는 경고하지 않는다', () => {
    expect(orderOffTickWarning('70100', KR)).toBeNull()
    expect(orderOffTickWarning('1999', KR)).toBeNull()
  })
  it('어긋난 값에는 가까운 호가 둘을 적는다(`krxOffTickWarningText` 그대로)', () => {
    expect(orderOffTickWarning('70155', KR)).toBe(krxOffTickWarningText(70_155))
    expect(orderOffTickWarning('70155', KR)).toContain('70,100')
    expect(orderOffTickWarning('70155', KR)).toContain('70,200')
  })
  it('★경고는 «타이핑한 값» 에만 한다★ 빈 칸에 현재가를 끌어와 경고하지 않는다', () => {
    expect(orderOffTickWarning('', { isUsStock: false, fallback: 70_155 })).toBeNull()
  })
})
