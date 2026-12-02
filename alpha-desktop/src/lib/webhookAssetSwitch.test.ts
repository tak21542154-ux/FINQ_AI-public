import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { webhookAssetSwitchPlan, webhookAssetSwitchSizeType, WEBHOOK_SWITCH_FIELD_LABEL } from './webhookAssetSwitch'
import { webhookSizeOptions, type WebhookSizeType } from './webhookSizeUnit'
import type { AssetClass } from '../types'

const PANEL = resolve(__dirname, '../components/webhooks/WebhookPanel.tsx')

const ALL: AssetClass[] = [
  'stock', 'us_stock', 'crypto', 'spot', 'futures', 'kr_futures', 'kr_options',
]

/** 국내주식 계좌로 적어 둔 값 — 이 네 글자가 다른 자산군에서 무엇이 되는지가 이 조각이다. */
const KR = { symbol: '005930', symbolName: '삼성전자', entryValue: '70000', sizeValue: '500000' }
const EMPTY = { symbol: '', symbolName: '', entryValue: '', sizeValue: '' }

describe('★고객이 겪던 실패 — 국내주식으로 적어 둔 값이 해외주식 계좌로 따라갔다★', () => {
  it('국내주식 → 해외주식 이면 네 칸을 다 비운다', () => {
    const p = webhookAssetSwitchPlan('stock', 'us_stock', KR)
    expect(p.clearSymbol).toBe(true)
    expect(p.clearSymbolName).toBe(true)
    expect(p.clearEntryValue).toBe(true)
    expect(p.clearSizeValue).toBe(true)
  })

  it('★왜 비었는지 말한다★ — 두 자산군 이름과 비운 칸 이름이 다 적힌다', () => {
    const n = webhookAssetSwitchPlan('stock', 'us_stock', KR).notice ?? ''
    expect(n).toContain('국내주식')
    expect(n).toContain('해외주식')
    for (const label of Object.values(WEBHOOK_SWITCH_FIELD_LABEL)) {
      expect(n).toContain(label)
    }
  })

  it('★영문 내부 값이 0글자다★ — 자산군 코드·사이즈 타입이 고객 글자로 새지 않는다', () => {
    // 「코인 KR」 은 이 저장소가 쓰는 **고객 글자**다(`ASSET_CLASS_NAMES.crypto`) —
    // 영문 알파벳 자체가 아니라 ★내부 값★ 이 새는지를 센다.
    const LEAK = [...ALL, 'usdt', 'krw', 'shares', 'percent_balance',
      'symbol_name', 'entry_value', 'entry_size_value', 'asset_class']
    for (const to of ALL) {
      const n = webhookAssetSwitchPlan('stock', to, KR).notice ?? ''
      for (const bad of LEAK) expect(n).not.toContain(bad)
    }
  })

  it('국내주식 → 국내 선물·옵션 이면 500000 계약·70000 원 둘 다 비운다', () => {
    for (const to of ['kr_futures', 'kr_options'] as AssetClass[]) {
      const p = webhookAssetSwitchPlan('stock', to, KR)
      expect(p.clearEntryValue).toBe(true)   // 원 → pt
      expect(p.clearSizeValue).toBe(true)    // 원 → 주/계약
      expect(p.clearSymbol).toBe(true)       // 6자리 → 9자리
    }
  })

  it('국내주식에서 다른 여섯 자산군으로 가면 ★가격 칸은 전부★ 비워진다', () => {
    for (const to of ALL.filter((a) => a !== 'stock' && a !== 'crypto')) {
      expect(webhookAssetSwitchPlan('stock', to, KR).clearEntryValue).toBe(true)
    }
  })
})

describe('★멀쩡한 값을 지우지 않는다 — 고객이 적은 것을 추측으로 날리면 더 나쁘다★', () => {
  it('같은 자산군 계좌끼리 바꾸면 한 칸도 안 비우고 아무 말도 안 한다', () => {
    for (const ac of ALL) {
      const p = webhookAssetSwitchPlan(ac, ac, KR)
      expect([p.clearSymbol, p.clearSymbolName, p.clearEntryValue, p.clearSizeValue])
        .toEqual([false, false, false, false])
      expect(p.notice).toBeNull()
    }
  })

  it('★뜻이 같은 쌍은 남긴다★ 코인 현물 ↔ 코인 선물은 네 칸의 형식·단위가 전부 같다', () => {
    const typed = { symbol: 'BTC/USDT', symbolName: '비트코인', entryValue: '65000', sizeValue: '500' }
    for (const [a, b] of [['spot', 'futures'], ['futures', 'spot']] as Array<[string, string]>) {
      const p = webhookAssetSwitchPlan(a, b, typed)
      expect([p.clearSymbol, p.clearSymbolName, p.clearEntryValue, p.clearSizeValue])
        .toEqual([false, false, false, false])
      expect(p.notice).toBeNull()
    }
  })

  it('안 적은 칸은 «비웠다»고 말하지 않는다 — 가격만 적었으면 가격만 적힌다', () => {
    const p = webhookAssetSwitchPlan('stock', 'us_stock', { ...EMPTY, entryValue: '70000' })
    expect(p.clearEntryValue).toBe(true)
    expect(p.clearSymbol).toBe(false)
    expect(p.notice).toContain(WEBHOOK_SWITCH_FIELD_LABEL.entryValue)
    expect(p.notice).not.toContain(WEBHOOK_SWITCH_FIELD_LABEL.symbol)
  })

  it('네 칸이 다 비어 있으면 자산군이 달라져도 아무 말도 안 한다', () => {
    expect(webhookAssetSwitchPlan('stock', 'us_stock', EMPTY).notice).toBeNull()
  })

  it('공백만 적은 칸은 «적은 것»이 아니다', () => {
    const p = webhookAssetSwitchPlan('stock', 'us_stock', { ...EMPTY, symbol: '   ' })
    expect(p.clearSymbol).toBe(false)
    expect(p.notice).toBeNull()
  })

  it('★모르는 자산군에서는 아무것도 안 비운다(§178)★', () => {
    for (const bad of [null, undefined, '', '   '] as Array<string | null | undefined>) {
      expect(webhookAssetSwitchPlan(bad, 'us_stock', KR).notice).toBeNull()
      expect(webhookAssetSwitchPlan('stock', bad, KR).notice).toBeNull()
    }
  })

  it('★표에 없는 새 자산군 값에서는 어느 쪽으로 가도 한 칸도 안 비운다★', () => {
    // 종전에 여기서 ‹사이즈› 한 칸이 비워졌다 — `webhookSizeOptions` 의 기본값이
    // `usdt` 쪽이라 「원 (KRW)」 과 글자가 달라졌기 때문이다(형제 셋은 국내주식 쪽으로
    // 떨어진다). 이름을 아는 자산군끼리만 비우게 막았다.
    for (const [a, b] of [['stock', 'kr_reits'], ['kr_reits', 'stock'],
      ['kr_reits', 'us_stock']] as Array<[string, string]>) {
      const p = webhookAssetSwitchPlan(a, b, KR)
      expect([p.clearSymbol, p.clearSymbolName, p.clearEntryValue, p.clearSizeValue])
        .toEqual([false, false, false, false])
      expect(p.notice).toBeNull()
    }
  })
})

describe('★한 벌을 쪼개지 않았다 — 표는 하나다★', () => {
  it('사이즈 단위 표가 종전 `sizeOptionsFor` 와 자산군 일곱 칸 전부 같다', () => {
    const was = (ac: AssetClass) =>
      ac === 'kr_futures' || ac === 'kr_options' ? ['shares']
        : ac === 'stock' || ac === 'crypto' ? ['krw', 'percent_balance']
          : ['usdt', 'percent_balance']
    for (const ac of ALL) expect(webhookSizeOptions(ac)).toEqual(was(ac))
  })

  it('패널은 제 표를 다시 짓지 않고 이 한 벌을 부른다', () => {
    const src = readFileSync(PANEL, 'utf-8')
    expect(src).toContain('webhookAssetSwitchPlan')
    expect(src).toContain('webhookSizeOptions')
    // 종전 로컬 표가 남아 있으면 두 벌이 갈린다.
    expect(src).not.toContain("return ['usdt', 'percent_balance']")
  })

  it('★배선이 빠지면 빨강★ 계좌 바꾸기가 네 칸을 실제로 비우고 사유를 그린다', () => {
    const src = readFileSync(PANEL, 'utf-8')
    for (const setter of ["plan.clearSymbol) setSymbol('')", "plan.clearSymbolName) setSymbolName('')",
      "plan.clearEntryValue) setEntryValue('')", "plan.clearSizeValue) setSizeValue('')"]) {
      expect(src).toContain(setter)
    }
    expect(src).toContain('setSwitchNotice(plan.notice)')
    expect(src).toContain('{switchNotice && (')
  })
})

describe('★«단위» 셀렉트를 말없이 되돌리지 않는다 (조각 ᵈʳᵛ-ʷʰᵏˢᶻᵏᵉᵖ)★', () => {
  /** 잔고 % 로 20 을 적어 둔 고객. 이 20 은 ★어느 자산군에서도 같은 20%★ 다. */
  const PCT = { ...EMPTY, sizeValue: '20', sizeType: 'percent_balance' as WebhookSizeType }

  it('★같은 자산군 계좌끼리 바꾸면 고객이 고른 단위가 그대로 선다★ — 종전엔 원(KRW)으로 돌아갔다', () => {
    for (const ac of ALL.filter((a) => a !== 'kr_futures' && a !== 'kr_options')) {
      const p = webhookAssetSwitchPlan(ac, ac, PCT)
      expect(p.sizeType).toBe('percent_balance')
      expect(p.clearSizeValue).toBe(false)
      expect(p.notice).toBeNull()
    }
  })

  it('★잔고 % 는 뜻이 안 바뀐다★ 국내주식 → 해외주식 에서 그 숫자를 비우지도, 말하지도 않는다', () => {
    const p = webhookAssetSwitchPlan('stock', 'us_stock', PCT)
    expect(p.sizeType).toBe('percent_balance')
    expect(p.clearSizeValue).toBe(false)
    expect(p.notice).toBeNull()
  })

  it('★단위를 못 들고 가는 회는 종전 그대로다★ 원(KRW) 은 해외주식에 없다 — 비우고 말한다', () => {
    const p = webhookAssetSwitchPlan('stock', 'us_stock', { ...EMPTY, sizeValue: '500000', sizeType: 'krw' })
    expect(p.sizeType).toBe('usdt')
    expect(p.clearSizeValue).toBe(true)
    expect(p.notice).toContain(WEBHOOK_SWITCH_FIELD_LABEL.sizeValue)
  })

  it('국내 선물·옵션은 ‹주/계약› 하나뿐이라 잔고 % 를 못 들고 간다 — 비우고 말한다', () => {
    for (const to of ['kr_futures', 'kr_options'] as AssetClass[]) {
      const p = webhookAssetSwitchPlan('stock', to, PCT)
      expect(p.sizeType).toBe('shares')
      expect(p.clearSizeValue).toBe(true)
      expect(p.notice).toContain(WEBHOOK_SWITCH_FIELD_LABEL.sizeValue)
    }
  })

  it('★단위를 안 넘기는 회(예약매매 폼)는 일곱×일곱 전부 종전 판정 그대로다★', () => {
    const wasUnit = (ac: string) => {
      const t = webhookSizeOptions(ac)[0]
      return t === 'usdt' && ac === 'us_stock' ? 'USD($)' : t === 'usdt' ? 'USDT'
        : t === 'krw' ? '원 (KRW)' : '주/계약'
    }
    for (const a of ALL) {
      for (const b of ALL) {
        const p = webhookAssetSwitchPlan(a, b, KR)
        const was = a !== b && wasUnit(a) !== wasUnit(b)
        expect(p.clearSizeValue).toBe(was)
        expect(p.sizeType).toBe(webhookSizeOptions(b)[0])
      }
    }
  })

  it('고를 수 있으면 그 값, 없으면 기본값 — 일곱 자산군 × 네 단위를 다 센다', () => {
    const UNITS: WebhookSizeType[] = ['krw', 'usdt', 'shares', 'percent_balance']
    for (const ac of ALL) {
      const opts = webhookSizeOptions(ac)
      for (const u of UNITS) {
        expect(webhookAssetSwitchSizeType(u, ac)).toBe(opts.includes(u) ? u : opts[0])
      }
      // 안 넘긴 회 — 종전 그대로 기본값이다.
      expect(webhookAssetSwitchSizeType(undefined, ac)).toBe(opts[0])
    }
  })

  it('★배선이 빠지면 빨강★ 패널이 셀렉트를 이 판정 값으로 세운다 — 종전 무조건 되돌리기는 0회다', () => {
    const src = readFileSync(PANEL, 'utf-8')
    expect(src).toContain('setSizeType(plan.sizeType)')
    expect(src).toContain('sizeValue, sizeType,')
    expect(src).not.toContain('setSizeType(sizeOptionsFor(nextAc)[0])')
  })
})
