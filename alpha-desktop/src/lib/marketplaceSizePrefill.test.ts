/**
 * 마켓 복제 → 등록 폼 «1회 투입금» 단위 대조.
 *
 * ★고객이 겪던 것★ 글로벌 선물 계좌가 활성인 채로 국내주식 템플릿을 복제하면
 * 폼에 `100000` 이 들어가고 옆 단위는 'USDT' 였다. 10만원 전략이 10만 USDT 로 읽혔다.
 */
import { describe, it, expect } from 'vitest'
import { marketplaceSizePrefill, marketplaceSizePrefillShort, sizeTypeForAsset, strategyFormSizeValue } from './marketplaceSizePrefill'
import { dcaSizeUnit } from './dcaPreviewText'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

describe('sizeTypeForAsset', () => {
  it('백엔드 정합 — 원화 정산은 krw, 해외는 usdt, 국내 파생은 계약 수', () => {
    expect(sizeTypeForAsset('stock')).toBe('krw')
    expect(sizeTypeForAsset('crypto')).toBe('krw')
    expect(sizeTypeForAsset('us_stock')).toBe('usdt')
    expect(sizeTypeForAsset('spot')).toBe('usdt')
    expect(sizeTypeForAsset('futures')).toBe('usdt')
    expect(sizeTypeForAsset('kr_futures')).toBe('shares')
    expect(sizeTypeForAsset('kr_options')).toBe('shares')
  })
  it('모르는 자산군·빈 값은 폼 기본과 같은 usdt 로 떨어진다(기존 sizeTypeFor 와 동일)', () => {
    expect(sizeTypeForAsset(null)).toBe('usdt')
    expect(sizeTypeForAsset('')).toBe('usdt')
  })
})

describe('marketplaceSizePrefill', () => {
  it('단위가 같으면 넣는다 — 국내주식 템플릿 → 국내주식 계좌', () => {
    const r = marketplaceSizePrefill({
      templateSizeType: 'krw', templateAssetClass: 'stock', templateSizeValue: 100000,
      formSizeType: 'krw', formAssetClass: 'stock',
    })
    expect(r.value).toBe('100000')
    expect(r.note).toBeNull()
  })

  it('★단위가 다르면 넣지 않고 무엇이 다른지 말한다★ 원화 템플릿 → 글로벌 선물 계좌', () => {
    const r = marketplaceSizePrefill({
      templateSizeType: 'krw', templateAssetClass: 'stock', templateSizeValue: 100000,
      formSizeType: 'usdt', formAssetClass: 'futures',
    })
    expect(r.value).toBeNull()
    expect(r.note).toContain('100,000원')
    expect(r.note).toContain('USDT')
  })

  it('해외주식 계좌에는 USD 라고 말한다 — USDT 가 아니다', () => {
    const r = marketplaceSizePrefill({
      templateSizeType: 'krw', templateAssetClass: 'crypto', templateSizeValue: 50000,
      formSizeType: 'usdt', formAssetClass: 'us_stock',
    })
    expect(r.value).toBeNull()
    expect(r.note).toContain('USD($)')
  })

  it('반대 방향도 막는다 — 달러 템플릿 → 국내주식 계좌', () => {
    const r = marketplaceSizePrefill({
      templateSizeType: 'usdt', templateAssetClass: 'futures', templateSizeValue: 500,
      formSizeType: 'krw', formAssetClass: 'stock',
    })
    expect(r.value).toBeNull()
    expect(r.note).toContain('원')
  })

  it('계약 수 템플릿 → 금액 계좌도 막는다', () => {
    const r = marketplaceSizePrefill({
      templateSizeType: 'shares', templateAssetClass: 'kr_futures', templateSizeValue: 3,
      formSizeType: 'krw', formAssetClass: 'stock',
    })
    expect(r.value).toBeNull()
    expect(r.note).not.toBeNull()
  })

  it('잔고 비율은 폼에 칸이 없다 — 숫자만 옮기지 않는다', () => {
    const r = marketplaceSizePrefill({
      templateSizeType: 'percent_balance', templateAssetClass: 'futures', templateSizeValue: 10,
      formSizeType: 'usdt', formAssetClass: 'futures',
    })
    expect(r.value).toBeNull()
    expect(r.note).toContain('10%')
  })

  it('entry_size_type 이 비어 있으면 템플릿 자산군에서 단위를 유도한다', () => {
    const same = marketplaceSizePrefill({
      templateSizeType: null, templateAssetClass: 'stock', templateSizeValue: 70000,
      formSizeType: 'krw', formAssetClass: 'stock',
    })
    expect(same.value).toBe('70000')
    const diff = marketplaceSizePrefill({
      templateSizeType: '', templateAssetClass: 'spot', templateSizeValue: 70000,
      formSizeType: 'krw', formAssetClass: 'stock',
    })
    expect(diff.value).toBeNull()
    expect(diff.note).not.toBeNull()
  })

  it('단위도 자산군도 없으면 넣지 않고 모른다고 말한다', () => {
    const r = marketplaceSizePrefill({
      templateSizeType: null, templateAssetClass: null, templateSizeValue: 100,
      formSizeType: 'krw', formAssetClass: 'stock',
    })
    expect(r.value).toBeNull()
    expect(r.note).toContain('알 수 없어')
  })

  it('옮길 값이 없으면 아무 말도 하지 않는다 — 없는 것을 못 옮겼다고 하지 않는다', () => {
    for (const v of [null, undefined, 0, -1, '', 'abc' as unknown as number]) {
      const r = marketplaceSizePrefill({
        templateSizeType: 'usdt', templateAssetClass: 'futures', templateSizeValue: v as never,
        formSizeType: 'krw', formAssetClass: 'stock',
      })
      expect(r.value).toBeNull()
      expect(r.note).toBeNull()
    }
  })

  it('소수 투입금도 자릿수를 잃지 않고 그대로 넘어간다', () => {
    const r = marketplaceSizePrefill({
      templateSizeType: 'usdt', templateAssetClass: 'spot', templateSizeValue: 12.5,
      formSizeType: 'usdt', formAssetClass: 'spot',
    })
    expect(r.value).toBe('12.5')
  })
})

describe('marketplaceSizePrefillShort — 복제 토스트 한 줄', () => {
  it('단위가 달라 못 넣은 경우에만 말한다', () => {
    expect(marketplaceSizePrefillShort({
      templateSizeType: 'krw', templateAssetClass: 'stock', templateSizeValue: 100000,
      formSizeType: 'usdt', formAssetClass: 'futures',
    })).toContain('1회 투입금은 넣지 못했습니다')
  })

  it('잔고 비율도 못 넣은 것이다 — 말한다', () => {
    expect(marketplaceSizePrefillShort({
      templateSizeType: 'percent_balance', templateAssetClass: 'stock', templateSizeValue: 10,
      formSizeType: 'krw', formAssetClass: 'stock',
    })).toContain('1회 투입금은 넣지 못했습니다')
  })

  it('단위가 같아 넣었으면 아무 말도 하지 않는다', () => {
    expect(marketplaceSizePrefillShort({
      templateSizeType: 'krw', templateAssetClass: 'stock', templateSizeValue: 100000,
      formSizeType: 'krw', formAssetClass: 'stock',
    })).toBeNull()
  })

  it('옮길 값이 아예 없으면 아무 말도 하지 않는다 — 없는 것을 못 넣었다고 하지 않는다', () => {
    expect(marketplaceSizePrefillShort({
      templateSizeType: 'krw', templateAssetClass: 'stock', templateSizeValue: null,
      formSizeType: 'usdt', formAssetClass: 'futures',
    })).toBeNull()
  })
})

/**
 * 「전략 등록」 폼 ‹1회 투입금› 프리필 — ★단위로 고르는가★.
 *
 * ★고객이 겪던 것★ 코인 계좌에서 폼을 열면 한 글자도 안 쳐도 ★100원★ 이 서 있었고
 * (최소 주문금액 5,000원 미달 → 조건이 도달해도 주문이 안 선다) 국내 선물·옵션에서는
 * ★100계약★ 이 서 있었다(승수 25만원 ⇒ ≈96억원).
 */
describe('strategyFormSizeValue', () => {
  it('★종전 멀쩡했던 네 자산군은 한 글자도 안 바뀐다★ — 국내주식 500000 · 해외/글로벌 100', () => {
    expect(strategyFormSizeValue('stock')).toBe('500000')
    expect(strategyFormSizeValue('us_stock')).toBe('100')
    expect(strategyFormSizeValue('spot')).toBe('100')
    expect(strategyFormSizeValue('futures')).toBe('100')
  })

  it('★코인은 단위가 원이므로 국내주식과 같은 숫자다★ — 100원이 아니다', () => {
    expect(sizeTypeForAsset('crypto')).toBe('krw')
    expect(strategyFormSizeValue('crypto')).toBe(strategyFormSizeValue('stock'))
    expect(strategyFormSizeValue('crypto')).not.toBe('100')
  })

  it('★코인 프리필은 최소 주문금액 5,000원을 넘는다★ (paper_account.py:151)', () => {
    expect(Number(strategyFormSizeValue('crypto'))).toBeGreaterThanOrEqual(5000)
  })

  it('★국내 선물·옵션은 계약 수이므로 1계약이다★ — 100계약이 아니다', () => {
    expect(strategyFormSizeValue('kr_futures')).toBe('1')
    expect(strategyFormSizeValue('kr_options')).toBe('1')
  })

  it('같은 단위면 같은 숫자다 — 자산군 이름으로 갈리지 않는다(이 결함의 꼴)', () => {
    const byUnit = new Map<string, Set<string>>()
    for (const ac of ['stock', 'crypto', 'us_stock', 'spot', 'futures', 'kr_futures', 'kr_options']) {
      const u = sizeTypeForAsset(ac)
      if (!byUnit.has(u)) byUnit.set(u, new Set())
      byUnit.get(u)!.add(strategyFormSizeValue(ac))
    }
    for (const [unit, vals] of byUnit) expect([unit, vals.size]).toEqual([unit, 1])
  })

  it('★계약 단위에 금액 자릿수를 세우지 않는다★ — 「계약」 칸의 값은 만 단위가 아니다', () => {
    for (const ac of ['kr_futures', 'kr_options']) {
      expect(dcaSizeUnit(sizeTypeForAsset(ac), ac)).toBe('계약')
      expect(Number(strategyFormSizeValue(ac))).toBeLessThan(10)
    }
  })

  it('자산군을 못 읽은 회는 종전 글자 그대로다(§178 — 추측으로 안 바꾼다)', () => {
    expect(strategyFormSizeValue(null)).toBe('100')
    expect(strategyFormSizeValue(undefined)).toBe('100')
    expect(strategyFormSizeValue('')).toBe('100')
    expect(strategyFormSizeValue('이상한것')).toBe('100')
  })

  it('★폼이 이 함수를 실제로 부른다★ — 종전 `isStock ? ...` 갈래는 0건이다', () => {
    const src = readFileSync(resolve(__dirname, '../components/trading/StrategyForm.tsx'), 'utf8')
    expect(src).toMatch(/useState\(strategyFormSizeValue\(assetClass\)\)/)
    expect(src).not.toContain("useState(isStock ? '500000' : '100')")
    expect(src).toMatch(/import \{[^}]*strategyFormSizeValue[^}]*\} from '\.\.\/\.\.\/lib\/marketplaceSizePrefill'/)
  })
})
