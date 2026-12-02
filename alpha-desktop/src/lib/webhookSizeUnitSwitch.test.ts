import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { webhookSizeUnitSwitchPlan, sizeUnitSwitchNotice } from './webhookSizeUnitSwitch'
import { webhookSizeOptions, webhookSizeUnitLabel, type WebhookSizeType } from './webhookSizeUnit'
import { WEBHOOK_SWITCH_FIELD_LABEL } from './webhookAssetSwitch'
import type { AssetClass } from '../types'

const PANEL = resolve(__dirname, '../components/webhooks/WebhookPanel.tsx')

const ALL: AssetClass[] = [
  'stock', 'us_stock', 'crypto', 'spot', 'futures', 'kr_futures', 'kr_options',
]

describe('★고객이 겪던 실패 — 단위만 바꿨는데 적어 둔 숫자가 다른 것을 세기 시작했다★', () => {
  it('국내주식 「원 500000」 → ‹잔고 %› 면 숫자를 비운다 (종전엔 「잔고의 500,000%」였다)', () => {
    const p = webhookSizeUnitSwitchPlan('krw', 'percent_balance', 'stock', '500000')
    expect(p.clearSizeValue).toBe(true)
    expect(p.notice).not.toBeNull()
  })

  it('국내주식 「잔고 20%」 → ‹원 (KRW)› 면 숫자를 비운다 (종전엔 「20원」이었다)', () => {
    const p = webhookSizeUnitSwitchPlan('percent_balance', 'krw', 'stock', '20')
    expect(p.clearSizeValue).toBe(true)
  })

  it('★왜 비었는지 말한다★ — 두 단위 글자와 비운 칸 이름이 다 적힌다', () => {
    const n = webhookSizeUnitSwitchPlan('krw', 'percent_balance', 'stock', '500000').notice ?? ''
    expect(n).toContain('원 (KRW)')
    expect(n).toContain('잔고 %')
    expect(n).toContain(WEBHOOK_SWITCH_FIELD_LABEL.sizeValue)
    expect(n).toContain('다시 입력해 주세요')
  })

  it('★「계좌를 바꿨습니다」라고 말하지 않는다★ — 고객이 움직인 것은 단위 셀렉트다', () => {
    const n = webhookSizeUnitSwitchPlan('krw', 'percent_balance', 'stock', '500000').notice ?? ''
    expect(n).toContain('단위를 바꿨습니다')
    expect(n).not.toContain('계좌를 바꿨습니다')
    expect(n).not.toContain('자산군')
  })

  it('★해외주식의 금액은 「USD($)」다★ — 단위 글자는 한 벌(`webhookSizeUnitLabel`)이 짓는다', () => {
    const n = webhookSizeUnitSwitchPlan('usdt', 'percent_balance', 'us_stock', '500').notice ?? ''
    expect(n).toContain(webhookSizeUnitLabel('usdt', 'us_stock'))
    expect(n).not.toContain('USDT')
  })

  it('★영문 내부 값이 0글자다★ — 사이즈 타입·자산군 코드가 고객 글자로 새지 않는다', () => {
    const LEAK = [...ALL, 'usdt', 'krw', 'shares', 'percent_balance',
      'entry_size_type', 'entry_size_value', 'sizeValue', 'asset_class']
    for (const ac of ALL) {
      for (const a of webhookSizeOptions(ac)) {
        for (const b of webhookSizeOptions(ac)) {
          const n = webhookSizeUnitSwitchPlan(a, b, ac, '500000').notice
          if (!n) continue
          for (const bad of LEAK) expect(n).not.toContain(bad)
        }
      }
    }
  })
})

describe('★없는 문제를 만들지 않는다 (§178)★', () => {
  it('같은 값을 다시 고른 회는 아무것도 안 하고 아무 말도 하지 않는다', () => {
    for (const ac of ALL) {
      for (const t of webhookSizeOptions(ac)) {
        const p = webhookSizeUnitSwitchPlan(t, t, ac, '500000')
        expect(p.clearSizeValue).toBe(false)
        expect(p.notice).toBeNull()
      }
    }
  })

  it('칸이 빈 회(공백만 적힌 회 포함)는 비울 것이 0개다 — 말도 하지 않는다', () => {
    for (const v of ['', '   ']) {
      const p = webhookSizeUnitSwitchPlan('krw', 'percent_balance', 'stock', v)
      expect(p.clearSizeValue).toBe(false)
      expect(p.notice).toBeNull()
    }
  })

  it('★단위 글자가 같은 쌍은 비우지 않는다★ — 숫자의 뜻이 그대로다', () => {
    // 이 저장소의 표에는 그런 쌍이 없지만(한 자산군이 내주는 둘은 늘 글자가 다르다),
    // 판정은 ★글자★ 로 재므로 표가 바뀌어도 고객이 적은 값이 추측으로 날아가지 않는다.
    const a: WebhookSizeType = 'usdt'
    const b: WebhookSizeType = 'usdt'
    expect(webhookSizeUnitSwitchPlan(a, b, 'spot', '500').clearSizeValue).toBe(false)
  })

  it('자산군을 못 읽은 회에도 터지지 않고 종전 글자로 말한다', () => {
    for (const ac of [null, undefined, '']) {
      const p = webhookSizeUnitSwitchPlan('usdt', 'percent_balance', ac, '500')
      expect(p.clearSizeValue).toBe(true)
      expect(p.notice).toContain('USDT')
    }
  })
})

describe('★한 자산군이 내주는 단위는 늘 둘이고, 그 둘은 뜻이 다르다★', () => {
  it('셀렉트가 고를 수 있는 서로 다른 쌍 전부에서 비운다 (국내 선물·옵션은 한 칸뿐)', () => {
    for (const ac of ALL) {
      const opts = webhookSizeOptions(ac)
      for (const a of opts) {
        for (const b of opts) {
          const p = webhookSizeUnitSwitchPlan(a, b, ac, '500000')
          expect(p.clearSizeValue).toBe(a !== b)
        }
      }
      // 국내 선물·옵션은 `['shares']` 하나라 이 셀렉트가 움직일 수 없다.
      if (ac === 'kr_futures' || ac === 'kr_options') expect(opts).toHaveLength(1)
      else expect(opts).toHaveLength(2)
    }
  })
})

describe('★문구 한 벌 · 배선★', () => {
  it('`sizeUnitSwitchNotice` 가 짓는 글자 그대로 `notice` 에 선다', () => {
    const p = webhookSizeUnitSwitchPlan('krw', 'percent_balance', 'crypto', '7')
    expect(p.notice).toBe(sizeUnitSwitchNotice(
      webhookSizeUnitLabel('krw', 'crypto'),
      webhookSizeUnitLabel('percent_balance', 'crypto'),
    ))
  })

  it('★패널의 ‹단위› 셀렉트가 이 한 벌을 거친다★ — `setSizeType` 직결이 0건이다', () => {
    const src = readFileSync(PANEL, 'utf-8')
    // ★`from '…'` 글자를 그대로 적지 않는다★ 저장소의 import 검사기가 테스트 안의
    //   문자열까지 경로로 읽어 «없는 경로» 로 센다(`scripts/check_all.py`).
    expect(src).toContain('lib/webhookSizeUnitSwitch')
    expect(src).toContain('onChange={(e) => changeSizeType(')
    expect(src).toContain('webhookSizeUnitSwitchPlan(sizeType, next, assetClass, sizeValue)')
    // 셀렉트가 `setSizeType` 을 직접 부르는 자리는 0곳이어야 한다.
    expect(src).not.toContain('onChange={(e) => setSizeType(')
  })
})
