import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  scheduledAssetSwitchPlan,
  scheduledFormSizeChoices,
  scheduledFormSizeType,
  scheduledFormSizeValue,
  SCHEDULED_SWITCH_FIELD_LABEL,
} from './scheduledAssetSwitch'
import { webhookSizeOptions } from './webhookSizeUnit'
import { scheduledEntryValueIsPrice } from './scheduledEntry'
import type { AssetClass } from '../types'

const PANEL = resolve(__dirname, '../components/trading/ScheduledStrategyPanel.tsx')

const ALL: AssetClass[] = [
  'stock', 'us_stock', 'crypto', 'spot', 'futures', 'kr_futures', 'kr_options',
]

/** 국내주식 계좌에서 폼이 들고 있던 값 — ‹사이즈› 100000 은 **폼이 미리 채운 것**이다. */
const KR = { symbol: '005930', symbolName: '삼성전자', entryValue: '70000', entrySize: '100000' }
const EMPTY = { symbol: '', symbolName: '', entryValue: '', entrySize: '' }

describe('★고객이 겪던 실패 — 탭줄에서 계좌만 바꿨는데 원화 숫자가 달러 칸으로 따라갔다★', () => {
  it('국내주식 → 해외주식 이면 네 칸을 다 비운다', () => {
    const p = scheduledAssetSwitchPlan('stock', 'us_stock', 'price_below', KR)
    expect(p.clearSymbol).toBe(true)
    expect(p.clearSymbolName).toBe(true)
    expect(p.clearEntryValue).toBe(true)
    expect(p.clearEntrySize).toBe(true)
  })

  it('★아무것도 안 친 고객도 당했다★ — 프리필된 사이즈 하나만 있어도 비우고 말한다', () => {
    const p = scheduledAssetSwitchPlan('stock', 'us_stock', 'market', { ...EMPTY, entrySize: '100000' })
    expect(p.clearEntrySize).toBe(true)
    expect(p.notice).toContain(SCHEDULED_SWITCH_FIELD_LABEL.entrySize)
    // 빈 칸은 «비웠다»고 말하지 않는다 — 비울 것이 없었다.
    expect(p.notice).not.toContain(SCHEDULED_SWITCH_FIELD_LABEL.symbol)
  })

  it('★왜 비었는지 말한다★ — 두 자산군 이름과 비운 칸 이름이 다 적힌다', () => {
    const n = scheduledAssetSwitchPlan('stock', 'us_stock', 'price_below', KR).notice ?? ''
    expect(n).toContain('국내주식')
    expect(n).toContain('해외주식')
    for (const label of Object.values(SCHEDULED_SWITCH_FIELD_LABEL)) expect(n).toContain(label)
  })

  it('★웹훅 폼과 같은 문장으로 말한다★ — 같은 사건을 두 가지 말로 설명하지 않는다', async () => {
    const { assetSwitchNotice } = await import('./webhookAssetSwitch')
    const n = scheduledAssetSwitchPlan('stock', 'us_stock', 'price_below', KR).notice
    expect(n).toBe(assetSwitchNotice('국내주식', '해외주식', ['종목 코드', '종목명', '진입 가격', '사이즈']))
  })

  it('국내주식 → 국내 선물: 사이즈가 ★계약 수★ 가 되므로 비운다', () => {
    const p = scheduledAssetSwitchPlan('stock', 'kr_futures', 'price_below', KR)
    expect(p.clearEntrySize).toBe(true)
  })
})

describe('★멀쩡한 값을 지우지 않는다 (§178)★', () => {
  it('같은 자산군 계좌끼리 옮기면 한 칸도 안 비우고 안내도 0줄', () => {
    for (const ac of ALL) {
      const p = scheduledAssetSwitchPlan(ac, ac, 'price_below', KR)
      expect(p.clearSymbol).toBe(false)
      expect(p.clearSymbolName).toBe(false)
      expect(p.clearEntryValue).toBe(false)
      expect(p.clearEntrySize).toBe(false)
      expect(p.notice).toBeNull()
    }
  })

  it('글로벌 현물 ↔ 글로벌 선물은 네 칸의 뜻이 같아 그대로 남는다', () => {
    for (const [a, b] of [['spot', 'futures'], ['futures', 'spot']] as const) {
      const p = scheduledAssetSwitchPlan(a, b, 'price_below', KR)
      expect(p.clearEntrySize).toBe(false)
      expect(p.notice).toBeNull()
    }
  })

  it('국내 선물 ↔ 국내 옵션도 사이즈가 둘 다 계약 수라 그대로 남는다', () => {
    const p = scheduledAssetSwitchPlan('kr_futures', 'kr_options', 'price_below', KR)
    expect(p.clearEntrySize).toBe(false)
  })

  it('★이름을 모르는 자산군에서는 한 칸도 안 비운다★ — 추측으로 지우지 않는다', () => {
    for (const [a, b] of [['stock', 'moon_market'], ['moon_market', 'stock'], ['', 'us_stock'], ['stock', '']]) {
      const p = scheduledAssetSwitchPlan(a, b, 'price_below', KR)
      expect(p.notice).toBeNull()
      expect(p.clearSymbol).toBe(false)
      expect(p.clearEntrySize).toBe(false)
    }
    expect(scheduledAssetSwitchPlan(null, undefined, 'price_below', KR).notice).toBeNull()
  })

  it('빈 칸은 «비웠다»고 말하지 않는다 — 전부 비어 있으면 안내가 0줄', () => {
    expect(scheduledAssetSwitchPlan('stock', 'us_stock', 'price_below', EMPTY).notice).toBeNull()
  })
})

describe('★값칸은 «가격일 때만» 비운다 — 이 폼에만 있는 갈래다★', () => {
  it('RSI 임계값 30 은 자산군을 타지 않는다 — 국내주식 → 해외주식에도 남는다', () => {
    const typed = { ...KR, entryValue: '30' }
    const p = scheduledAssetSwitchPlan('stock', 'us_stock', 'rsi_below', typed)
    expect(p.clearEntryValue).toBe(false)
    expect(p.notice).not.toContain(SCHEDULED_SWITCH_FIELD_LABEL.entryValue)
    // 같은 회에 ‹종목 코드›·‹사이즈› 는 여전히 비운다.
    expect(p.clearSymbol).toBe(true)
    expect(p.clearEntrySize).toBe(true)
  })

  it('MA 기간 20 도 남는다 · 모르는 조건의 값도 남긴다', () => {
    expect(scheduledAssetSwitchPlan('stock', 'us_stock', 'ma_cross_up', { ...KR, entryValue: '20' }).clearEntryValue).toBe(false)
    expect(scheduledAssetSwitchPlan('stock', 'us_stock', 'what_is_this', KR).clearEntryValue).toBe(false)
  })

  it('가격이하·가격이상 두 조건에서는 비운다', () => {
    for (const t of ['price_below', 'price_above']) {
      expect(scheduledEntryValueIsPrice(t)).toBe(true)
      expect(scheduledAssetSwitchPlan('stock', 'us_stock', t, KR).clearEntryValue).toBe(true)
    }
  })
})

describe('★사이즈 단위 표는 폼이 실제로 하는 일과 같아야 한다 — 안내가 거짓이 되지 않게★', () => {
  it('국내 파생은 계약 · 원화 호가(국내주식·원화마켓 코인)는 원화 · 그 외는 달러/USDT', () => {
    expect(scheduledFormSizeType('kr_futures')).toBe('shares')
    expect(scheduledFormSizeType('kr_options')).toBe('shares')
    expect(scheduledFormSizeType('stock')).toBe('krw')
    // ★여기가 고쳐진 칸이다★ 종전에는 `crypto` 가 `usdt` 라 화면에 없는 버튼이 골라져
    //   있었다(BACKLOG `ᵈʳᵛ-ˢᶜʰᶜʳʸᵖᵏʳʷ`). 업비트 원화마켓 호가는 원화다.
    expect(scheduledFormSizeType('crypto')).toBe('krw')
    for (const ac of ['us_stock', 'spot', 'futures']) {
      expect(scheduledFormSizeType(ac)).toBe('usdt')
    }
    // 자산군을 못 읽은 회도 종전 그대로 — 단정하지 않는다.
    expect(scheduledFormSizeType(null)).toBe('usdt')
  })

  it('★형제 한 벌과 갈리지 않는다★ — 웹훅의 단위 표 첫 칸이 곧 이 폼의 기본값이다', () => {
    for (const ac of [...ALL, '', null, 'nope']) {
      expect(scheduledFormSizeType(ac)).toBe(webhookSizeOptions(ac)[0])
    }
  })

  it('★패널이 이 한 벌을 쓰는가★ — 제 손으로 쓴 삼항 표가 남아 있으면 갈린다', () => {
    const src = readFileSync(PANEL, 'utf8')
    expect(src).toContain('scheduledFormSizeType(ac)')
    expect(src).toContain('scheduledFormSizeValue(ac)')
    expect(src).toContain('scheduledFormSizeChoices(ac).map')
    expect(src).not.toContain("setSizeType(isDeriv ? 'shares' : ac === 'stock' ? 'krw' : 'usdt')")
    // 버튼 줄이 제 손으로 쓴 이분법으로 돌아가면 기본값과 다시 갈린다.
    expect(src).not.toContain("isKrwQuoted ? 'krw' : 'usdt'")
  })

  it('★배선이 빠지면 빨강★ — 패널이 네 칸을 비우고 안내를 그리는가', () => {
    const src = readFileSync(PANEL, 'utf8')
    expect(src).toContain('scheduledAssetSwitchPlan(prev, ac, entryType')
    for (const setter of ["setSymbol('')", "setSymbolName('')", "setEntryValue('')", "setEntrySize('')"]) {
      expect(src).toContain(setter)
    }
    expect(src).toContain('setSwitchNotice(plan.notice)')
    expect(src).toContain('{switchNotice && (')
  })
})

describe('★원화마켓 코인 계좌에서 «어느 버튼도 켜지지 않던» 화면 (BACKLOG ᵈʳᵛ-ˢᶜʰᶜʳʸᵖᵏʳʷ)★', () => {
  it('★기본 단위는 반드시 화면에 그려진 세 버튼 안에 있다★ — 모든 자산군에서', () => {
    for (const ac of [...ALL, '', null, 'nope']) {
      expect(scheduledFormSizeChoices(ac)).toContain(scheduledFormSizeType(ac))
    }
  })

  it('원화 호가 계좌의 금액 버튼은 KRW · 그 밖은 USDT(해외주식은 라벨만 USD)', () => {
    for (const ac of ['stock', 'crypto', 'kr_futures', 'kr_options']) {
      expect(scheduledFormSizeChoices(ac)[0]).toBe('krw')
    }
    for (const ac of ['us_stock', 'spot', 'futures', '', null]) {
      expect(scheduledFormSizeChoices(ac)[0]).toBe('usdt')
    }
    // 금액 칸 말고는 종전 화면 그대로 — 늘 세 칸이다.
    for (const ac of ALL) {
      expect(scheduledFormSizeChoices(ac).slice(1)).toEqual(['shares', 'percent_balance'])
    }
  })

  it('★프리필 숫자는 단위를 따라간다★ — 50 이 «50원» 으로 남지 않는다', () => {
    // 코인은 최소 주문금액 5,000원이 있다(`mock_broker.py:359`) — 50원은 주문이 서지도 않는다.
    expect(scheduledFormSizeValue('crypto')).toBe('100000')
    // 나머지 자산군은 종전 값 그대로다.
    expect(scheduledFormSizeValue('stock')).toBe('100000')
    expect(scheduledFormSizeValue('kr_futures')).toBe('1')
    expect(scheduledFormSizeValue('kr_options')).toBe('1')
    for (const ac of ['us_stock', 'spot', 'futures', null]) {
      expect(scheduledFormSizeValue(ac)).toBe('50')
    }
  })

  it('★원화끼리 옮기면 적어 둔 금액을 지우지 않는다★ — 국내주식 ↔ 원화마켓 코인', () => {
    for (const [a, b] of [['stock', 'crypto'], ['crypto', 'stock']] as const) {
      const plan = scheduledAssetSwitchPlan(a, b, 'price_below', {
        symbol: '', symbolName: '', entryValue: '', entrySize: '100000',
      })
      expect(plan.clearEntrySize).toBe(false)
      expect(plan.notice).toBeNull()
    }
  })

  it('원화마켓 코인 → 해외주식은 금액의 통화가 달라지므로 비우고 말한다', () => {
    const plan = scheduledAssetSwitchPlan('crypto', 'us_stock', 'price_below', {
      symbol: '', symbolName: '', entryValue: '', entrySize: '100000',
    })
    expect(plan.clearEntrySize).toBe(true)
    expect(plan.notice).toContain('사이즈')
  })
})
