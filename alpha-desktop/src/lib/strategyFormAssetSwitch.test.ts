import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  strategyFormAssetSwitchPlan,
  strategyFormBuyCapOverwriteNotice,
  STRATEGY_FORM_SWITCH_FIELD_LABEL,
} from './strategyFormAssetSwitch'
import { sizeTypeForAsset } from './marketplaceSizePrefill'
import { webhookSizeOptions } from './webhookSizeUnit'
import { dcaCapPrefillApplies, dcaPriceUnit, dcaSizeUnit } from './dcaPreviewText'
import type { AssetClass } from '../types'

const FORM = resolve(__dirname, '../components/trading/StrategyForm.tsx')
const src = () => readFileSync(FORM, 'utf-8')

const ALL: AssetClass[] = [
  'stock', 'us_stock', 'crypto', 'spot', 'futures', 'kr_futures', 'kr_options',
]

/** 국내주식 계좌에서 폼이 들고 있던 값 — ‹1회 투입금› 500000·‹매수상한› 500000 은
 *  **폼이 미리 채운 것**이다(`isStock ? '500000' : '100'` · `capPrefills` 가 참인 계좌). */
const KR = { symbol: '005930', symbolName: '삼성전자', entryPrice: '70000', perTierAmount: '500000', buyCap: '500000' }
const EMPTY = { symbol: '', symbolName: '', entryPrice: '', perTierAmount: '', buyCap: '' }

describe('★고객이 겪던 실패 — 탭줄에서 계좌만 바꿨는데 원화 숫자가 달러 칸으로 따라갔다★', () => {
  it('국내주식 → 해외주식 이면 네 칸을 다 비운다', () => {
    const p = strategyFormAssetSwitchPlan('stock', 'us_stock', KR)
    expect(p.clearSymbolName).toBe(true)
    expect(p.clearSymbol).toBe(true)
    expect(p.clearEntryPrice).toBe(true)
    expect(p.clearPerTierAmount).toBe(true)
  })

  it('국내주식 → 국내선물 이면 ‹1회 투입금› 이 「계약」 으로 읽히므로 비운다', () => {
    // 500,000원이 500,000**계약** 이 되는 자리다(`dcaSizeUnit('shares') === '계약'`).
    expect(dcaSizeUnit(sizeTypeForAsset('kr_futures'), 'kr_futures')).toBe('계약')
    const p = strategyFormAssetSwitchPlan('stock', 'kr_futures', KR)
    expect(p.clearPerTierAmount).toBe(true)
    // 가격도 원 → pt 로 뜻이 바뀐다.
    expect(dcaPriceUnit('kr_futures')).toBe('pt')
    expect(p.clearEntryPrice).toBe(true)
  })

  it('★아무것도 안 친 고객에게도 일어났다★ 프리필뿐인 ‹1회 투입금› 한 칸만 들고 있어도 비운다', () => {
    const p = strategyFormAssetSwitchPlan('stock', 'us_stock', { ...EMPTY, perTierAmount: '500000' })
    expect(p.clearPerTierAmount).toBe(true)
    expect(p.clearSymbol).toBe(false)
    expect(p.clearSymbolName).toBe(false)
    expect(p.clearEntryPrice).toBe(false)
    expect(p.notice).toContain(STRATEGY_FORM_SWITCH_FIELD_LABEL.perTierAmount)
    // 비우지 않은 칸의 이름은 ★한 글자도★ 적지 않는다.
    expect(p.notice).not.toContain(STRATEGY_FORM_SWITCH_FIELD_LABEL.entryPrice)
  })
})

describe('★「매수상한」 — `:240~242` 가 이미 되돌리지만 그 사실을 말한 줄이 0건이었다★', () => {
  it('국내주식 → 해외주식(capPrefills 참→거짓) 이면 ‹매수상한› 도 안내에 싣는다', () => {
    expect(dcaCapPrefillApplies('stock')).toBe(true)
    expect(dcaCapPrefillApplies('us_stock')).toBe(false)
    const p = strategyFormAssetSwitchPlan('stock', 'us_stock', KR)
    expect(p.clearBuyCap).toBe(true)
    expect(p.notice).toContain(STRATEGY_FORM_SWITCH_FIELD_LABEL.buyCap)
  })

  it('해외주식 → 국내주식(capPrefills 거짓→참) 은 ‹매수상한›을 ★비움 안내에 싣지 않는다★ — 비우는 게 아니라 env 기본값으로 되쓰는 것이라 「비웠습니다」는 거짓말이 된다(§178)', () => {
    const p = strategyFormAssetSwitchPlan('us_stock', 'stock', KR, '300000')
    expect(p.clearBuyCap).toBe(false)
    expect(p.notice).not.toContain(STRATEGY_FORM_SWITCH_FIELD_LABEL.buyCap)
  })

  it('국내주식 → 코인(둘 다 capPrefills 참) 이면 ‹매수상한› 은 그대로 둔다', () => {
    const p = strategyFormAssetSwitchPlan('stock', 'crypto', KR)
    expect(p.clearBuyCap).toBe(false)
    expect(p.notice).not.toContain(STRATEGY_FORM_SWITCH_FIELD_LABEL.buyCap)
  })

  it('‹매수상한› 이 비어 있었으면 «비웠다»고 말하지 않는다', () => {
    const p = strategyFormAssetSwitchPlan('stock', 'us_stock', { ...EMPTY, perTierAmount: '500000' })
    expect(p.clearBuyCap).toBe(false)
    expect(p.notice).not.toContain(STRATEGY_FORM_SWITCH_FIELD_LABEL.buyCap)
  })

  it('★값 자체는 0줄도 안 바꾼다★ — 이 효과는 `:240~242` 대신 비우지 않는다', () => {
    const s = readFileSync(FORM, 'utf-8')
    expect(s).not.toContain('plan.clearBuyCap) setBuyCap')
    expect(s).toContain('perTierAmount: pdAmt, buyCap,')
  })

  it('화면 순서대로 ‹종목코드› 와 ‹1차매수가› 사이에 선다', () => {
    const n = strategyFormAssetSwitchPlan('stock', 'us_stock', KR).notice ?? ''
    expect(n.indexOf(STRATEGY_FORM_SWITCH_FIELD_LABEL.symbol))
      .toBeLessThan(n.indexOf(STRATEGY_FORM_SWITCH_FIELD_LABEL.buyCap))
    expect(n.indexOf(STRATEGY_FORM_SWITCH_FIELD_LABEL.buyCap))
      .toBeLessThan(n.indexOf(STRATEGY_FORM_SWITCH_FIELD_LABEL.entryPrice))
  })
})

describe('★「매수상한」 되쓰기(capPrefills 거짓→참) — `:240~242` 가 env 기본값으로 덮어쓰지만 그 사실을 말한 줄이 0건이었다★', () => {
  it('고객이 적어 둔 값이 있고 되쓸 값과 다르면 ★별도 문장★으로 알린다 — 「비웠습니다」를 쓰지 않는다', () => {
    const p = strategyFormAssetSwitchPlan('us_stock', 'stock', KR, '300000')
    expect(p.overwroteBuyCap).toBe(true)
    expect(p.buyCapOverwriteNotice).not.toBeNull()
    expect(p.buyCapOverwriteNotice).not.toContain('비웠습니다')
    expect(p.buyCapOverwriteNotice).toContain('되돌렸습니다')
    expect(p.buyCapOverwriteNotice).toContain(STRATEGY_FORM_SWITCH_FIELD_LABEL.buyCap)
  })

  it('env 기본값이 비어 있으면(0줄 되쓰기는 아니지만 사실상 비워진다) 그래도 알린다', () => {
    const p = strategyFormAssetSwitchPlan('us_stock', 'stock', KR, '')
    expect(p.overwroteBuyCap).toBe(true)
    expect(p.buyCapOverwriteNotice).not.toBeNull()
  })

  it('고객이 적어 둔 값이 되쓸 값과 ★글자 그대로 같으면★ 화면이 안 바뀌므로 말하지 않는다', () => {
    const p = strategyFormAssetSwitchPlan('us_stock', 'stock', KR, KR.buyCap)
    expect(p.overwroteBuyCap).toBe(false)
    expect(p.buyCapOverwriteNotice).toBeNull()
  })

  it('‹매수상한› 이 비어 있었으면 되쓸 것이 없어 말하지 않는다', () => {
    const p = strategyFormAssetSwitchPlan('us_stock', 'stock', { ...EMPTY, perTierAmount: '100' }, '300000')
    expect(p.overwroteBuyCap).toBe(false)
    expect(p.buyCapOverwriteNotice).toBeNull()
  })

  it('참→참·거짓→거짓(방향이 아니면) 되쓰기 안내가 안 선다', () => {
    expect(strategyFormAssetSwitchPlan('stock', 'crypto', KR, '300000').overwroteBuyCap).toBe(false)
    expect(strategyFormAssetSwitchPlan('spot', 'futures', KR, '300000').overwroteBuyCap).toBe(false)
  })

  it('비움 안내(`notice`)와 되쓰기 안내(`buyCapOverwriteNotice`)는 ★같은 회차에도 따로 선다★', () => {
    // us_stock → stock: 종목코드·종목명·1차매수가·1회투입금 은 비우고(형식·단위가
    // 다르다), ‹매수상한› 은 동시에 되쓰인다 — 두 사건이 같은 전환에서 함께 난다.
    const p = strategyFormAssetSwitchPlan('us_stock', 'stock', KR, '300000')
    expect(p.notice).not.toBeNull()
    expect(p.buyCapOverwriteNotice).not.toBeNull()
  })

  it('★값 자체는 여기서도 0줄도 안 바꾼다★ — `:240~242` 가 여전히 그 몫이다', () => {
    const s = readFileSync(FORM, 'utf-8')
    expect(s).not.toContain('plan.overwroteBuyCap) setBuyCap')
  })

  it('안내 글귀는 폼이 쓰는 ‹매수상한› 이름을 그대로 쓴다 — 지어내지 않는다', () => {
    expect(strategyFormBuyCapOverwriteNotice('국내주식')).toContain('매수상한')
    expect(strategyFormBuyCapOverwriteNotice('국내주식')).toContain('국내주식')
  })
})

describe('★멀쩡한 값을 지우지 않는다 (§178)★', () => {
  it('같은 자산군 계좌끼리 옮기면 한 칸도 안 비우고 ★아무 말도 안 한다★', () => {
    for (const ac of ALL) {
      const p = strategyFormAssetSwitchPlan(ac, ac, KR)
      expect(p.clearSymbol).toBe(false)
      expect(p.clearSymbolName).toBe(false)
      expect(p.clearEntryPrice).toBe(false)
      expect(p.clearPerTierAmount).toBe(false)
      expect(p.notice).toBeNull()
    }
  })

  it('국내주식 ↔ 코인(원화마켓) 은 ★네 칸 중 종목코드만★ 비운다 — 가격·금액이 둘 다 원이다', () => {
    expect(dcaPriceUnit('stock')).toBe(dcaPriceUnit('crypto'))
    expect(dcaSizeUnit(sizeTypeForAsset('stock'), 'stock'))
      .toBe(dcaSizeUnit(sizeTypeForAsset('crypto'), 'crypto'))
    for (const [a, b] of [['stock', 'crypto'], ['crypto', 'stock']] as const) {
      const p = strategyFormAssetSwitchPlan(a, b, KR)
      expect(p.clearEntryPrice).toBe(false)
      expect(p.clearPerTierAmount).toBe(false)
      expect(p.clearSymbol).toBe(true)   // 005930 ↔ KRW-BTC 는 형식이 다르다
      expect(p.notice).not.toContain(STRATEGY_FORM_SWITCH_FIELD_LABEL.entryPrice)
      expect(p.notice).not.toContain(STRATEGY_FORM_SWITCH_FIELD_LABEL.perTierAmount)
    }
  })

  it('글로벌 현물 ↔ 글로벌 선물은 ★한 칸도★ 안 비운다 — 네 칸의 형식·단위가 전부 같다', () => {
    for (const [a, b] of [['spot', 'futures'], ['futures', 'spot']] as const) {
      const p = strategyFormAssetSwitchPlan(a, b, KR)
      expect(p.notice).toBeNull()
    }
  })

  it('빈 칸은 «비웠다»고 말하지 않는다 — 값이 0개면 안내도 `null`', () => {
    expect(strategyFormAssetSwitchPlan('stock', 'us_stock', EMPTY).notice).toBeNull()
  })

  it('이름을 모르는 자산군에서는 ★한 칸도★ 안 비운다 — 추측으로 날리지 않는다', () => {
    for (const other of ['', '   ', null, undefined, 'bond', 'STOCK_X']) {
      expect(strategyFormAssetSwitchPlan(other, 'us_stock', KR).notice).toBeNull()
      expect(strategyFormAssetSwitchPlan('stock', other, KR).notice).toBeNull()
    }
  })

  it('대문자·여백이 섞여 와도 같은 자산군으로 읽는다', () => {
    expect(strategyFormAssetSwitchPlan(' STOCK ', 'stock', KR).notice).toBeNull()
  })
})

describe('★안내 문장 — 형제 폼과 한 벌이고, 화면에 선 순서로 적는다★', () => {
  it('바뀐 두 자산군 이름을 고객 말로 적는다', () => {
    const n = strategyFormAssetSwitchPlan('stock', 'us_stock', KR).notice ?? ''
    expect(n).toContain('계좌를 바꿨습니다')
    expect(n).toContain('국내주식')
    expect(n).toContain('해외주식')
    expect(n).toContain('다시 입력해 주세요')
  })

  it('‹종목명› 이 ‹종목코드› 보다 먼저 적힌다 — 화면에서 왼쪽이다', () => {
    const n = strategyFormAssetSwitchPlan('stock', 'us_stock', KR).notice ?? ''
    expect(n.indexOf('종목명')).toBeGreaterThanOrEqual(0)
    expect(n.indexOf('종목명')).toBeLessThan(n.indexOf('종목코드'))
    expect(n.indexOf('종목코드')).toBeLessThan(n.indexOf('1차매수가'))
    expect(n.indexOf('1차매수가')).toBeLessThan(n.indexOf('1회 투입금'))
  })

  it('★칸 이름을 지어내지 않았다 — 네 글자가 모두 폼 소스에 있다★', () => {
    const s = src()
    for (const label of Object.values(STRATEGY_FORM_SWITCH_FIELD_LABEL)) {
      expect(s).toContain(label)
    }
  })
})

describe('★단위 판정이 이 폼이 그리는 라벨과 어긋나지 않는다 — 소스로 견줬다★', () => {
  it('사이즈 단위 표가 폼의 `sizeTypeFor` 와 글자 그대로 같다', () => {
    for (const ac of ALL) {
      expect(webhookSizeOptions(ac)[0]).toBe(sizeTypeForAsset(ac))
    }
  })

  it('‹1회 투입금› 은 폼이 그리는 단위가 달라질 때만 비워진다', () => {
    for (const a of ALL) {
      for (const b of ALL) {
        if (a === b) continue
        const unitChanged = dcaSizeUnit(sizeTypeForAsset(a), a) !== dcaSizeUnit(sizeTypeForAsset(b), b)
        expect(strategyFormAssetSwitchPlan(a, b, KR).clearPerTierAmount).toBe(unitChanged)
      }
    }
  })

  it('‹1차매수가› 는 폼이 그리는 가격 단위가 달라질 때만 비워진다', () => {
    for (const a of ALL) {
      for (const b of ALL) {
        if (a === b) continue
        const unitChanged = dcaPriceUnit(a) !== dcaPriceUnit(b)
        expect(strategyFormAssetSwitchPlan(a, b, KR).clearEntryPrice).toBe(unitChanged)
      }
    }
  })
})

describe('★배선 — 폼이 이 한 벌을 실제로 쓰는가(빠지면 빨강)★', () => {
  it('폼이 `strategyFormAssetSwitchPlan` 을 부르고 네 칸을 다 비운다', () => {
    const s = src()
    // ★경로 문자열을 그대로 적지 않는다★ 적어 두면 `scripts/check_all.py` 의
    //   「import 누락」 검사가 이 시험 파일의 **제 위치**에서 그 상대경로를 풀어 보고
    //   없는 경로로 센다(형제 시험들도 같은 이유로 호출만 본다).
    expect(s).toMatch(/import \{[^}]*strategyFormAssetSwitchPlan[^}]*\} from/)
    expect(s).toContain('strategyFormAssetSwitchPlan(prev, assetClass')
    expect(s).toContain('plan.clearSymbolName) setHname')
    expect(s).toContain('plan.clearSymbol) setShcode')
    expect(s).toContain('plan.clearEntryPrice) setEntryPrice')
    expect(s).toContain('plan.clearPerTierAmount) { setPdAmt')
  })

  it('★첫 렌더에는 아무것도 비우지 않는다★ — `prev === null` 이면 멈춘다', () => {
    expect(src()).toContain('if (prev === null || prev === assetClass) return')
  })

  it('비운 까닭을 화면이 말한다 — 안내가 그려진다', () => {
    expect(src()).toContain('{switchNotice && (')
  })

  it('env 기본값을 넘겨야 되쓰기를 가릴 수 있다 — 네 번째 자리에 실제로 실린다', () => {
    const s = src()
    expect(s).toContain('}, env.perStockBuyLimit)')
    expect(s).toContain('setBuyCapOverwriteNotice(plan.buyCapOverwriteNotice)')
  })

  it('되쓰기 까닭도 화면이 말한다 — 안내가 그려진다', () => {
    expect(src()).toContain('{buyCapOverwriteNotice && (')
  })
})
