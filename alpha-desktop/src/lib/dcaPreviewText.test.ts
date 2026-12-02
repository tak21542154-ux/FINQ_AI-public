/**
 * 전략 등록 폼 예상 테이블·요약의 단위 — 실측으로 확인한 네 가지 거짓말이 없어졌는지.
 * (2026-08-27 실측: AAPL $3,500 → "약 3,500원" · K200 3계약 → 매입금액 "3원" ·
 *  SHIB 진입가 "0" · 계약 수를 금액으로 놓아 수량 0.0073계약)
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { computeDcaPreview, dcaPlannedTotal, dcaTiersExecutable, dcaTiersUnderCap } from './dcaPreview'
import {
  DCA_CAP_PREFILL_NOTE, DCA_CONTRACT_AMOUNT_NOTE, dcaAmountApplies, dcaAmountText, dcaDropGateNote,
  dcaCapLimitNote, dcaCapPrefillApplies, dcaCapUnit, dcaPriceUnit, dcaQtyText, dcaSizeUnit,
  dcaCapComparable,
  dcaCapOverrunNote,
  dcaTemplateSpecValue,
  dcaTemplateSpecShort,
  dcaCapOverrunShort,
  dcaDropGateApplies, dcaDropGateListNote, dcaDropGateListShort,
  scheduledDropPctText,
} from './dcaPreviewText'
import { scheduledPriceText } from '../api/backend'

describe('dcaSizeUnit', () => {
  it('국내주식·코인은 원, 국내 선물·옵션은 계약', () => {
    expect(dcaSizeUnit('krw', 'stock')).toBe('원')
    expect(dcaSizeUnit('shares', 'kr_futures')).toBe('계약')
  })
  it('해외주식은 USDT 가 아니라 USD 다', () => {
    expect(dcaSizeUnit('usdt', 'us_stock')).toBe('USD($)')
    expect(dcaSizeUnit('usdt', 'spot')).toBe('USDT')
    expect(dcaSizeUnit('usdt', 'futures')).toBe('USDT')
  })
})

describe('dcaAmountText', () => {
  it('달러 투입금을 원으로 적지 않는다', () => {
    expect(dcaAmountText(3500, 'usdt', 'us_stock')).toBe('$3,500.00')
    expect(dcaAmountText(700000, 'krw', 'stock')).toBe('700,000원')
  })
  it('계약 수 입력이면 금액을 모른다 — 0 을 적지 않는다', () => {
    expect(dcaAmountApplies('shares')).toBe(false)
    expect(dcaAmountText(9, 'shares', 'kr_futures')).toBe('—')
    expect(DCA_CONTRACT_AMOUNT_NOTE).toContain('계약 수')
  })
  it('값이 없으면 —', () => {
    expect(dcaAmountText(0, 'krw', 'stock')).toBe('—')
    expect(dcaAmountText(null, 'usdt', 'spot')).toBe('—')
  })
})

describe('computeDcaPreview — 계약 수 입력(sizeIsQuantity)', () => {
  const base = { basePrice: 412.55, dropPct: 2, multiplier: 1, tiers: 3, perTierAmount: 3, stopLossPct: 5 }

  it('3계약은 3계약이다 — 가격으로 나누지 않는다', () => {
    const r = computeDcaPreview({ ...base, sizeIsQuantity: true })
    expect(r.rows.map((x) => x.cumQty)).toEqual([3, 6, 9])
  })

  it('평단은 계약 가중 평균이고, 예상손절가격이 거기서 나온다', () => {
    const r = computeDcaPreview({ ...base, sizeIsQuantity: true })
    const p = [412.55, 412.55 * 0.98, 412.55 * 0.98 * 0.98]
    const avg = (p[0] * 3 + p[1] * 3 + p[2] * 3) / 9
    expect(r.finalAvgPrice).toBeCloseTo(avg, 8)
    expect(r.stopPrice).toBeCloseTo(avg * 0.95, 8)
    // 지수 포인트지 원이 아니다
    expect(scheduledPriceText(r.stopPrice, 'kr_futures')).toContain('pt')
  })

  it('금액은 계산하지 않는다 — 포인트 합을 금액으로 내보내지 않는다', () => {
    const r = computeDcaPreview({ ...base, sizeIsQuantity: true })
    expect(r.amountKnown).toBe(false)
    expect(r.totalAmount).toBe(0)
    expect(r.rows.every((x) => x.cumAmount === 0)).toBe(true)
  })

  it('계약 수에는 매수상한(원)을 대신 쓰지 않는다', () => {
    const r = computeDcaPreview({ basePrice: 412.55, dropPct: 2, multiplier: 1, tiers: 3, capAmount: 3000000, sizeIsQuantity: true })
    expect(r.rows).toEqual([])
  })
})

describe('computeDcaPreview — 금액 입력은 종전 그대로다', () => {
  it('국내주식 결과가 한 자리도 안 바뀐다', () => {
    const r = computeDcaPreview({ basePrice: 71500, dropPct: 3, multiplier: 2, tiers: 3, perTierAmount: 100000, stopLossPct: 5 })
    expect(r.amountKnown).toBe(true)
    expect(r.totalAmount).toBe(700000)
    expect(r.rows[2].cumQty).toBeCloseTo(10.2281, 4)
    expect(Math.round(r.stopPrice)).toBe(65017)
  })
})

describe('dcaQtyText', () => {
  it('추정 수량은 예전과 같은 4자리 — 단위만 붙는다', () => {
    expect(dcaQtyText(10.22811815, 'stock')).toBe('10.2281주')
    expect(dcaQtyText(12582103.5571, 'spot')).toBe('12,582,103.5571개')
    expect(dcaQtyText(9, 'kr_futures')).toBe('9계약')
  })
  it('1 미만 수량은 유효숫자 3자리 — 4자리로 자르면 값이 망가진다', () => {
    expect(dcaQtyText(0.00001234, 'crypto')).toBe('0.0000123개')   // 유효숫자 3자리
    expect(dcaQtyText(0.000078, 'spot')).toBe('0.000078개')       // 4자리면 0.0001개(28% 부풀림)
    expect(dcaQtyText(0.0073, 'crypto')).toBe('0.0073개')
  })
  it('값이 없으면 —', () => {
    expect(dcaQtyText(0, 'stock')).toBe('—')
    expect(dcaQtyText(null, 'stock')).toBe('—')
  })
})

describe('dcaPriceUnit — 1차매수가는 가격이지 사이즈가 아니다', () => {
  it('국내 선물·옵션은 계약이 아니라 지수 포인트(pt)', () => {
    // 종전: dcaSizeUnit 을 그대로 붙여 KOSPI200 선물 385.20 옆에 '계약' 이 찍혔다.
    expect(dcaSizeUnit('shares', 'kr_futures')).toBe('계약')
    expect(dcaPriceUnit('kr_futures')).toBe('pt')
    expect(dcaPriceUnit('kr_options')).toBe('pt')
  })
  it('원화 정산은 원, 해외주식은 USD, 글로벌은 USDT — 종전과 같다', () => {
    expect(dcaPriceUnit('stock')).toBe('원')
    expect(dcaPriceUnit('crypto')).toBe('원')
    expect(dcaPriceUnit('us_stock')).toBe('USD($)')
    expect(dcaPriceUnit('spot')).toBe('USDT')
    expect(dcaPriceUnit('futures')).toBe('USDT')
  })
})

describe('dcaCapUnit — 매수상한은 금액이지 계약 수가 아니다', () => {
  it('국내 선물·옵션도 정산은 원이다', () => {
    // 종전: '500,000계약' 으로 읽혔다(도움말은 "종목당 총 매수 상한 금액").
    expect(dcaCapUnit('kr_futures')).toBe('원')
    expect(dcaCapUnit('kr_options')).toBe('원')
  })
  it('해외 계좌는 계좌 통화 그대로', () => {
    expect(dcaCapUnit('stock')).toBe('원')
    expect(dcaCapUnit('crypto')).toBe('원')
    expect(dcaCapUnit('us_stock')).toBe('USD($)')
    expect(dcaCapUnit('spot')).toBe('USDT')
    expect(dcaCapUnit('futures')).toBe('USDT')
  })
})

describe('dcaCapPrefillApplies — 원 금액 기본값을 환율 없이 옮기지 않는다', () => {
  it('원화 정산 계좌에는 종전대로 옮긴다', () => {
    expect(dcaCapPrefillApplies('stock')).toBe(true)
    expect(dcaCapPrefillApplies('crypto')).toBe(true)
    expect(dcaCapPrefillApplies('kr_futures')).toBe(true)
    expect(dcaCapPrefillApplies('kr_options')).toBe(true)
  })
  it('해외 계좌에는 옮기지 않고 사유를 낸다', () => {
    expect(dcaCapPrefillApplies('us_stock')).toBe(false)
    expect(dcaCapPrefillApplies('spot')).toBe(false)
    expect(dcaCapPrefillApplies('futures')).toBe(false)
    expect(DCA_CAP_PREFILL_NOTE).toContain('원 금액')
  })
})

describe('매수상한 — 상한을 넘는 차수는 등록되지 않는다', () => {
  // 백엔드에 상한 컬럼이 없어(모델 실측) 폼이 회차로 상한을 지킨다.
  it('상한 없음(0)은 종전 그대로 — 요청한 회차 전부', () => {
    expect(dcaTiersUnderCap({ perTierAmount: 500000, multiplier: 2, tiers: 3, capAmount: 0 })).toBe(3)
    const r = computeDcaPreview({ basePrice: 71500, dropPct: 3, multiplier: 2, tiers: 3, perTierAmount: 500000 })
    expect(r.rows).toHaveLength(3)
    expect(r.capLimited).toBe(false)
    expect(r.plannedTiers).toBe(3)
  })

  it('상한 500,000 · 1회 500,000 · 배수2 · 3차 → 1차까지만(종전엔 3,500,000을 사들였다)', () => {
    expect(dcaTiersUnderCap({ perTierAmount: 500000, multiplier: 2, tiers: 3, capAmount: 500000 })).toBe(1)
    const r = computeDcaPreview({ basePrice: 71500, dropPct: 3, multiplier: 2, tiers: 3, perTierAmount: 500000, capAmount: 500000 })
    expect(r.rows).toHaveLength(1)
    expect(r.plannedTiers).toBe(1)
    expect(r.capLimited).toBe(true)
    expect(r.totalAmount).toBe(500000)
  })

  it('상한 안에 다 들어가면 자르지 않는다 — 2,000,000 상한에 100,000×배수2×3차(=700,000)', () => {
    const r = computeDcaPreview({ basePrice: 71500, dropPct: 3, multiplier: 2, tiers: 3, perTierAmount: 100000, capAmount: 2000000 })
    expect(r.plannedTiers).toBe(3)
    expect(r.capLimited).toBe(false)
    expect(r.totalAmount).toBe(700000)
  })

  it('배수1 · cap 균등분할 추정은 부동소수 오차로 마지막 차수를 잃지 않는다', () => {
    // perTier 미지정 → cap/n. 합이 cap 과 정확히 같아야 하고 3차 전부 남아야 한다.
    // 하락폭은 0보다 커야 한다 — 0 이면 엔진이 2차 이후를 돌리지 않아 회차가
    // 1로 줄고(아래 '하락 트리거' 묶음), 이 테스트가 보려는 상한 오차와 무관해진다.
    const r = computeDcaPreview({ basePrice: 100, dropPct: 1, multiplier: 1, tiers: 3, capAmount: 1000000 })
    expect(r.plannedTiers).toBe(3)
    expect(r.capLimited).toBe(false)
  })

  it('1회 투입금이 이미 상한을 넘으면 0 — 등록을 막아야 한다', () => {
    expect(dcaTiersUnderCap({ perTierAmount: 500000, multiplier: 1, tiers: 3, capAmount: 100000 })).toBe(0)
    const r = computeDcaPreview({ basePrice: 71500, dropPct: 3, multiplier: 1, tiers: 3, perTierAmount: 500000, capAmount: 100000 })
    expect(r.rows).toHaveLength(0)
    expect(r.plannedTiers).toBe(0)
    expect(r.capLimited).toBe(true)
  })

  it('계약 수 입력(국내 선물·옵션)에는 상한을 적용하지 않는다 — 원 금액과 계약 수는 비교 불가', () => {
    const r = computeDcaPreview({ basePrice: 412.55, dropPct: 2, multiplier: 1, tiers: 3, perTierAmount: 3, capAmount: 500000, sizeIsQuantity: true })
    expect(r.rows).toHaveLength(3)
    expect(r.capLimited).toBe(false)
  })

  it('안내 문구는 몇 회차가 왜 빠졌는지 말한다', () => {
    expect(dcaCapLimitNote(1, 3, 500000, 'krw', 'stock')).toContain('3회차 중 1회차')
    expect(dcaCapLimitNote(0, 3, 100000, 'krw', 'stock')).toContain('이미 넘습니다')
  })
})

describe('하락 트리거가 0 이면 예상 테이블도 1차까지만 센다', () => {
  // 엔진: `scheduled_strategy_engine.py:2097` — dca_drop_pct 가 0 이면 2차 이후를
  // 평가조차 하지 않는다. 그런데 폼의 예상 테이블은 3행을 찍고 예상필요금액에
  // 3,500,000원을 적었다 — 엔진이 하지 않을 매수를 화면이 예고한 것이다(§178).
  it('실행 회차 판정 — 하락폭 0 · 회차 2 이상이면 1', () => {
    expect(dcaTiersExecutable(3, 0)).toBe(1)
    expect(dcaTiersExecutable(3, 3)).toBe(3)
    expect(dcaTiersExecutable(1, 0)).toBe(1)   // 1차뿐이면 원래 게이트와 무관
    expect(dcaTiersExecutable(10, 0.1)).toBe(10)
  })

  it('하락폭 0 · 1회 500,000 · 배수2 · 3차 → 표 1행 · 예상필요금액 500,000(종전 3,500,000)', () => {
    const r = computeDcaPreview({ basePrice: 71500, dropPct: 0, multiplier: 2, tiers: 3, perTierAmount: 500000 })
    expect(r.rows).toHaveLength(1)
    expect(r.plannedTiers).toBe(1)
    expect(r.totalAmount).toBe(500000)
    expect(r.dcaOff).toBe(true)
    // ★상한 탓으로 돌리지 않는다★ 상한은 걸지도 않았다.
    expect(r.capLimited).toBe(false)
  })

  it('하락폭이 있으면 종전 그대로 — 3행 · 3,500,000', () => {
    const r = computeDcaPreview({ basePrice: 71500, dropPct: 3, multiplier: 2, tiers: 3, perTierAmount: 500000 })
    expect(r.rows).toHaveLength(3)
    expect(r.totalAmount).toBe(3500000)
    expect(r.dcaOff).toBe(false)
  })

  it('하락폭 0 이어도 1차가 상한을 넘으면 그 사실은 그대로 막는다', () => {
    const r = computeDcaPreview({ basePrice: 71500, dropPct: 0, multiplier: 2, tiers: 3, perTierAmount: 500000, capAmount: 100000 })
    expect(r.rows).toHaveLength(0)
    expect(r.plannedTiers).toBe(0)
    expect(r.capLimited).toBe(true)
    expect(r.dcaOff).toBe(true)
  })

  it('안내 문구는 왜 1행뿐인지와 어디를 고치면 되는지를 같이 말한다', () => {
    const note = dcaDropGateNote(3)
    expect(note).toContain('3회차')
    expect(note).toContain('1차')
    expect(note).toContain('하락폭')
  })
})


describe('이미 등록된 전략 — 하락 트리거 0 이라 2차 이후가 실행되지 않는 사실 (상한과 독립)', () => {
  // 백로그 근거: 상한초과 경고의 꼬리말(`dcaOffTail`)이 이 사실을 말하는 유일한
  // 통로였는데, 그 문구는 상한 초과일 때만 만들어진다 — 환경설정 '종목당 매수금액
  // 제한' 이 꺼져 있거나 1차가 상한 안이면 목록·상세가 통째로 침묵했다.

  it('회차 2 이상 + 하락 트리거 0 이면 걸린다', () => {
    expect(dcaDropGateApplies({ tiers: 3, dropPct: 0 })).toBe(true)
    expect(dcaDropGateApplies({ tiers: 2, dropPct: 0 })).toBe(true)
  })

  it('하락 트리거가 있으면 걸리지 않는다 — 화면이 종전 그대로다', () => {
    expect(dcaDropGateApplies({ tiers: 3, dropPct: 3 })).toBe(false)
    expect(dcaDropGateApplies({ tiers: 3, dropPct: 0.5 })).toBe(false)
  })

  it('1차 단발이면 걸리지 않는다 — 물타기가 없으니 잃는 차수도 없다', () => {
    expect(dcaDropGateApplies({ tiers: 1, dropPct: 0 })).toBe(false)
    expect(dcaDropGateApplies({ tiers: undefined, dropPct: 0 })).toBe(false)
  })

  it('★모르면 말하지 않는다★ 구버전 서버가 하락 트리거를 안 주면 판단하지 않는다', () => {
    expect(dcaDropGateApplies({ tiers: 3, dropPct: undefined })).toBe(false)
    expect(dcaDropGateApplies({ tiers: 3, dropPct: null })).toBe(false)
  })

  it('폰(`dcaPlan.dcaDropGateApplies`)과 같은 판정이다 — 같은 전략에 다른 말을 하지 않는다', () => {
    const cases = [
      { tiers: 3, dropPct: 0 }, { tiers: 3, dropPct: 3 }, { tiers: 1, dropPct: 0 },
      { tiers: 3, dropPct: null }, { tiers: 11, dropPct: 0 }, { tiers: 2.4, dropPct: 0 },
    ]
    // 폰 구현을 그대로 옮긴 참조식 — 갈라지면 여기서 깨진다.
    const ref = (i: { tiers?: number | null; dropPct?: number | null }) => {
      const t = Math.max(1, Math.min(10, Math.round(Number(i.tiers) || 1)))
      if (t <= 1) return false
      if (i.dropPct === undefined || i.dropPct === null) return false
      return !(Number(i.dropPct) > 0)
    }
    for (const c of cases) expect(dcaDropGateApplies(c)).toBe(ref(c))
  })

  it('★등록 폼과 다른 문장을 쓴다★ 이미 저장된 전략에는 입력칸이 없으므로 취소·재등록을 가리킨다', () => {
    const note = dcaDropGateListNote(3)
    expect(note).toContain('3회차')
    expect(note).toContain('1차')
    expect(note).toContain('취소')
    expect(note).toContain('다시 등록')
    // 폼 문구는 '입력하세요' 로 끝난다 — 없는 칸을 찾게 하면 안 된다.
    expect(note).not.toContain('입력하세요')
  })

  it('★금액을 한 글자도 말하지 않는다★ 계약 수·잔고 비율 전략도 같은 목록에 섞인다', () => {
    for (const n of [2, 3, 5, 10]) {
      expect(dcaDropGateListNote(n)).not.toMatch(/원|\$/)
      expect(dcaDropGateListShort(n)).not.toMatch(/원|\$/)
    }
  })

  it('한 줄 요약은 회차와 결론을 둘 다 담는다 — 고객이 3회차를 눌렀다는 사실은 숨기지 않는다', () => {
    const short = dcaDropGateListShort(3)
    expect(short).toContain('3회차')
    expect(short).toContain('1차')
    expect(short.length).toBeLessThan(40)
  })

  it('회차 클램프는 총액 계산과 같다 — 1~10 정수, 이상값이면 2차로 읽는다', () => {
    expect(dcaDropGateListNote(99)).toContain('10회차')
    expect(dcaDropGateListNote(1)).toContain('2회차')
    expect(dcaDropGateListShort(0)).toContain('2회차')
  })

  it('★목록에서 상한초과 문구와 배타적이다★ 게이트가 걸린 채 상한도 넘으면 상한 문구가 이미 그 사실을 단다', () => {
    // 목록·상세 배선은 `dcaCapOverrunShort` 가 null 일 때만 게이트 줄을 낸다.
    // 상한을 넘는 경우 그 문구 자체가 꼬리말로 같은 사실을 말하는지 못박는다.
    const over = { entrySizeType: 'krw', assetClass: 'stock', entrySizeValue: 500000, tiers: 3, multiplier: 2, dropPct: 0, capAmount: 100000 }
    expect(dcaCapOverrunShort(over)).toContain('하락 트리거 0')
    expect(dcaCapOverrunNote(over)).toContain('2차 이후는 실행되지 않습니다')
    // 상한을 안 쓰면(0=무제한) 상한 문구는 없고 — 그때 게이트 줄이 유일한 통로다.
    expect(dcaCapOverrunShort({ ...over, capAmount: 0 })).toBeNull()
    expect(dcaDropGateApplies({ tiers: over.tiers, dropPct: over.dropPct })).toBe(true)
  })
})


describe('이미 등록된 전략이 상한을 넘긴 채 살아 있는지 — 목록에서 보여 준다', () => {
  // 백로그 근거: 상한을 지키는 등록 폼이 생기기 전에 등록된 전략들은 서버에
  // 회차 그대로 남아 있고, 백엔드에 상한 컬럼이 없어 엔진이 총액을 막지 않는다.
  const KR = { entrySizeType: 'krw', assetClass: 'stock' }

  it('총 투입금은 등록 폼이 세는 것과 같은 식이다 — 500,000×배수2×3차 = 3,500,000', () => {
    expect(dcaPlannedTotal({ perTierAmount: 500000, multiplier: 2, tiers: 3 })).toBe(3500000)
    expect(dcaPlannedTotal({ perTierAmount: 500000, multiplier: 1, tiers: 1 })).toBe(500000)
  })

  it('상한 500,000 · 3,500,000짜리 전략 → 얼마까지 사는지·몇 회차까지가 상한 안인지 말한다', () => {
    const note = dcaCapOverrunNote({ ...KR, entrySizeValue: 500000, tiers: 3, multiplier: 2, capAmount: 500000 })
    expect(note).toContain('3,500,000')
    expect(note).toContain('3회차 중 1회차')
  })

  it('1회차부터 넘으면 그렇게 말한다', () => {
    const note = dcaCapOverrunNote({ ...KR, entrySizeValue: 500000, tiers: 3, multiplier: 1, capAmount: 100000 })
    expect(note).toContain('1회차부터')
  })

  it('상한 미설정(0)·상한 안에 들어가는 전략은 아무 말도 하지 않는다', () => {
    expect(dcaCapOverrunNote({ ...KR, entrySizeValue: 500000, tiers: 3, multiplier: 2, capAmount: 0 })).toBeNull()
    expect(dcaCapOverrunNote({ ...KR, entrySizeValue: 100000, tiers: 3, multiplier: 2, capAmount: 2000000 })).toBeNull()
    // 합이 상한과 정확히 같은 경우 — 초과가 아니다
    expect(dcaCapOverrunNote({ ...KR, entrySizeValue: 250000, tiers: 2, multiplier: 1, capAmount: 500000 })).toBeNull()
  })

  it('금액이 아닌 투입(계약 수·잔고%)과 해외 통화 계좌는 비교하지 않는다 — 환율·승수가 화면에 없다', () => {
    expect(dcaCapComparable('shares', 'kr_futures')).toBe(false)
    expect(dcaCapComparable('percent_balance', 'stock')).toBe(false)
    expect(dcaCapComparable('usdt', 'us_stock')).toBe(false)
    expect(dcaCapComparable('krw', 'stock')).toBe(true)
    expect(dcaCapOverrunNote({ entrySizeType: 'shares', assetClass: 'kr_futures', entrySizeValue: 3, tiers: 3, multiplier: 2, capAmount: 500000 })).toBeNull()
    expect(dcaCapOverrunNote({ entrySizeType: 'usdt', assetClass: 'us_stock', entrySizeValue: 500000, tiers: 3, multiplier: 2, capAmount: 500000 })).toBeNull()
  })

  // ── 하락 트리거가 0 이면 엔진은 2차 이후를 사지 않는다 ──────────────
  // 근거: alpha-backend/app/engine/scheduled_strategy_engine.py:2097
  //   `if (strategy.dca_max_tiers or 1) <= 1 or (strategy.dca_drop_pct or 0) <= 0: return`
  // 폰(alpha-mobile/src/lib/dcaPlan.ts)은 이미 이 게이트를 태운다 — PC 만 없어
  // 같은 전략을 두 화면이 다르게 말하고 있었다.
  it('하락 트리거 0 → 2차 이후가 실행되지 않으므로 상한 초과 경고를 띄우지 않는다', () => {
    // 1회 500,000 · 3차 · 배수2 = 3,500,000 이라 상한 1,000,000 을 넘는 것처럼 보이지만,
    // 하락 트리거가 0 이라 실제로 들어가는 돈은 1차 500,000 뿐이다 → 초과 아님.
    expect(dcaCapOverrunNote({ ...KR, entrySizeValue: 500000, tiers: 3, multiplier: 2, dropPct: 0, capAmount: 1000000 })).toBeNull()
    expect(dcaCapOverrunShort({ ...KR, entrySizeValue: 500000, tiers: 3, multiplier: 2, dropPct: 0, capAmount: 1000000 })).toBeNull()
  })

  it('하락 트리거가 0 이어도 1차만으로 상한을 넘으면 그 사실은 말한다 — 초과를 숨기지 않는다', () => {
    const note = dcaCapOverrunNote({ ...KR, entrySizeValue: 500000, tiers: 3, multiplier: 2, dropPct: 0, capAmount: 100000 })
    expect(note).toContain('1차 매수 500,000원')
    expect(note).toContain('100,000원')
    expect(note).toContain('2차 이후는 실행되지 않습니다')
    // 실행되지 않을 3,500,000 을 총액으로 적지 않는다
    expect(note).not.toContain('3,500,000')
    expect(dcaCapOverrunShort({ ...KR, entrySizeValue: 500000, tiers: 3, multiplier: 2, dropPct: 0, capAmount: 100000 }))
      .toBe('1차 500,000원 만으로 상한 100,000원 초과 · 하락 트리거 0 이라 2차 이후 미실행')
  })

  it('하락 트리거를 모르면(구버전 서버 응답) 종전 판단을 바꾸지 않는다', () => {
    const before = dcaCapOverrunNote({ ...KR, entrySizeValue: 500000, tiers: 3, multiplier: 2, capAmount: 500000 })
    expect(dcaCapOverrunNote({ ...KR, entrySizeValue: 500000, tiers: 3, multiplier: 2, dropPct: undefined, capAmount: 500000 })).toBe(before)
    expect(dcaCapOverrunNote({ ...KR, entrySizeValue: 500000, tiers: 3, multiplier: 2, dropPct: null, capAmount: 500000 })).toBe(before)
  })

  it('하락 트리거가 있으면 종전과 같다 — 켜져 있는 물타기는 그대로 경고한다', () => {
    const note = dcaCapOverrunNote({ ...KR, entrySizeValue: 500000, tiers: 3, multiplier: 2, dropPct: 3, capAmount: 500000 })
    expect(note).toContain('3,500,000')
    expect(note).toContain('3회차 중 1회차')
  })

  it('1회차 전략은 하락 트리거와 무관하다 — 원래 2차가 없다', () => {
    const a = dcaCapOverrunNote({ ...KR, entrySizeValue: 500000, tiers: 1, multiplier: 1, dropPct: 0, capAmount: 100000 })
    expect(a).toContain('1차 매수 500,000원')
    expect(a).not.toContain('2차 이후는 실행되지 않습니다')
  })

  it('회차 미설정(구버전 서버 응답)은 1회차로 본다 — 없는 차수를 지어내지 않는다', () => {
    expect(dcaCapOverrunNote({ ...KR, entrySizeValue: 300000, tiers: undefined, multiplier: undefined, capAmount: 500000 })).toBeNull()
    expect(dcaCapOverrunNote({ ...KR, entrySizeValue: 700000, tiers: undefined, multiplier: undefined, capAmount: 500000 })).toContain('700,000')
  })

  // ── 목록용 한 줄 요약 — 상세와 같은 계산을 쓴다 ──────────────────────────
  it('한 줄 요약은 총액·상한·상한 안 회차를 그대로 담는다', () => {
    const short = dcaCapOverrunShort({ ...KR, entrySizeValue: 500000, tiers: 3, multiplier: 2, capAmount: 500000 })
    expect(short).toContain('3,500,000')
    expect(short).toContain('500,000')
    expect(short).toContain('1회차까지 상한 안')
  })

  it('1회차부터 넘으면 한 줄 요약도 그렇게 말한다', () => {
    expect(dcaCapOverrunShort({ ...KR, entrySizeValue: 500000, tiers: 3, multiplier: 1, capAmount: 100000 }))
      .toContain('1회차부터 초과')
  })

  it('★목록과 상세가 서로 다른 말을 하지 않는다★ 침묵 조건이 완전히 같다', () => {
    const cases = [
      { ...KR, entrySizeValue: 500000, tiers: 3, multiplier: 2, capAmount: 0 },          // 상한 미설정
      { ...KR, entrySizeValue: 100000, tiers: 3, multiplier: 2, capAmount: 2000000 },    // 상한 안
      { ...KR, entrySizeValue: 250000, tiers: 2, multiplier: 1, capAmount: 500000 },     // 정확히 상한
      { ...KR, entrySizeValue: 0, tiers: 3, multiplier: 2, capAmount: 500000 },          // 투입금 없음
      { entrySizeType: 'shares', assetClass: 'kr_futures', entrySizeValue: 3, tiers: 3, multiplier: 2, capAmount: 500000 },
      { entrySizeType: 'percent_balance', assetClass: 'stock', entrySizeValue: 10, tiers: 3, multiplier: 2, capAmount: 500000 },
      { entrySizeType: 'usdt', assetClass: 'us_stock', entrySizeValue: 500000, tiers: 3, multiplier: 2, capAmount: 500000 },
      { ...KR, entrySizeValue: 500000, tiers: 3, multiplier: 2, capAmount: 500000 },     // 초과
      { ...KR, entrySizeValue: 500000, tiers: 3, multiplier: 1, capAmount: 100000 },     // 1회차부터 초과
      { entrySizeType: 'usdt', assetClass: 'crypto', entrySizeValue: 500000, tiers: 2, multiplier: 2, capAmount: 500000 },
    ]
    for (const c of cases) {
      expect(dcaCapOverrunShort(c) === null).toBe(dcaCapOverrunNote(c) === null)
    }
  })
})

/**
 * 마켓플레이스 템플릿 상세 — 하락 트리거 0 인 템플릿을 '3차 물타기' 로 팔지 않는가.
 * (같은 화면의 백테스트 매핑은 예전부터 `tiers > 1 && drop > 0` 로 게이트를 태웠다)
 */
describe('dcaTemplateSpecValue — 없는 물타기를 팔지 않는다', () => {
  it('하락 트리거가 있으면 종전대로 회차·하락%·배수를 그대로 적는다', () => {
    expect(dcaTemplateSpecValue({ tiers: 3, dropPct: 5, multiplier: 2 })).toBe(
      '최대 3차 · 하락 -5% 마다 · 2배수',
    )
  })

  it('하락 트리거가 0 이면 1차만 실행된다고 말하고 회차는 숨기지 않는다', () => {
    const v = dcaTemplateSpecValue({ tiers: 3, dropPct: 0, multiplier: 2 })
    expect(v).toContain('1차만 실행')
    expect(v).toContain('3차')
    expect(v).not.toContain('-0%')
  })

  it('하락 트리거가 없는(null) 템플릿도 같은 판단을 받는다 — 구버전 payload', () => {
    expect(dcaTemplateSpecValue({ tiers: 5, dropPct: null, multiplier: null })).toContain('1차만 실행')
  })

  it('공유 모달 한 줄 요약도 같은 게이트다', () => {
    expect(dcaTemplateSpecShort({ tiers: 3, dropPct: 5 })).toBe('물타기 3차/-5%')
    expect(dcaTemplateSpecShort({ tiers: 3, dropPct: 0 })).toContain('1차만 실행')
  })

  it('상세와 요약이 서로 다른 판단을 내리지 않는다', () => {
    for (const drop of [0, null, undefined, 0.5, 5, 50]) {
      const gatedLong = dcaTemplateSpecValue({ tiers: 3, dropPct: drop, multiplier: 2 }).includes('1차만 실행')
      const gatedShort = dcaTemplateSpecShort({ tiers: 3, dropPct: drop }).includes('1차만 실행')
      expect(gatedLong).toBe(gatedShort)
    }
  })
})

/**
 * 예약매매 상세 설정 표의 「하락폭」 칸 — ⟪0 = 꺼짐⟫ 을 숫자로 적지 않는다.
 *
 * ★근거는 소스다★ `dca_drop_pct` 는 `NOT NULL DEFAULT 0`(비활성 센티넬)이고
 * 엔진 `_dca_should_add` 는 `(dca_drop_pct or 0) <= 0` 이면 ★첫 줄에서 돌아선다★
 * (`app/engine/scheduled_strategy_engine.py:3110`). 그 칸이 「0%」 라고 적으면
 * ⟪0% 하락 시 즉시 추가매수⟫ 로 읽혀 뜻이 ★정반대★ 가 된다.
 */
describe('scheduledDropPctText — 「하락폭」 칸', () => {
  it('0 은 ⟪꺼짐⟫ 이라 숫자로 적지 않는다', () => {
    expect(scheduledDropPctText(0)).toBe('없음')
  })
  it('0 보다 큰 값은 ★종전과 한 글자도 같다★', () => {
    expect(scheduledDropPctText(2.5)).toBe('2.5%')
    expect(scheduledDropPctText(3)).toBe('3%')
    expect(scheduledDropPctText(50)).toBe('50%')
  })
  it('못 받은 회는 종전처럼 `—` 다 — 구버전 서버를 「없음」 이라 단정하지 않는다', () => {
    expect(scheduledDropPctText(undefined)).toBe('—')
    expect(scheduledDropPctText(null)).toBe('—')
    expect(scheduledDropPctText(Number.NaN)).toBe('—')
    expect(scheduledDropPctText(Number.POSITIVE_INFINITY)).toBe('—')
  })
  it('음수도 엔진 판정과 같게 ⟪꺼짐⟫ 이다(`<= 0` 에서 돌아선다)', () => {
    expect(scheduledDropPctText(-1)).toBe('없음')
  })
  it('칸에 「%」 가 남지 않는다 — 꺼진 회에 단위를 적으면 다시 수로 읽힌다', () => {
    expect(scheduledDropPctText(0)).not.toContain('%')
  })
  it('`dcaDropGateApplies` 가 참인 회는 반드시 ⟪꺼짐⟫ 으로 적힌다(두 판정이 갈리지 않는다)', () => {
    for (const tiers of [2, 3, 10]) {
      expect(dcaDropGateApplies({ tiers, dropPct: 0 })).toBe(true)
      expect(scheduledDropPctText(0)).toBe('없음')
    }
  })
})

/**
 * 배선 — 상세 표가 그 한 벌을 실제로 부르는지. 순수 시험만으로는 칸이
 * `` `${selected.dca_drop_pct}%` `` 로 되돌아가도 초록불이 뜬다.
 */
describe('배선 — StrategyPanel 상세 표', () => {
  const src = readFileSync(
    resolve(__dirname, '../components/trading/StrategyPanel.tsx'),
    'utf-8',
  )
  const body = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

  it('「하락폭」 칸이 `scheduledDropPctText` 를 쓴다', () => {
    expect(body).toContain('value: scheduledDropPctText(selected.dca_drop_pct)')
  })
  it('옛 꼴(`${selected.dca_drop_pct}%`)이 본문에 0건이다', () => {
    expect(body).not.toContain('${selected.dca_drop_pct}%')
  })
  it('왜 2차가 안 나가는지의 문장은 `dcaDropGateListNote` 한 벌을 그대로 쓴다', () => {
    expect(body).toContain('dcaDropGateListNote(selected.dca_max_tiers ?? 2)')
  })
  it('그 문장이 손에 닿는다 — 칸 줄에 `title` 이 달렸다', () => {
    expect(body).toMatch(/className="flex justify-between text-xxs" title=\{title\}/)
  })
})
