import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { WEBHOOK_SIZE_HINT_PERCENT, webhookSizeHint } from './webhookSizeHint'
import { webhookSizeUnitLabel, type WebhookSizeType } from './webhookSizeUnit'
import { dcaSizeUnit } from './dcaPreviewText'
import type { AssetClass } from '../types'

const PANEL = resolve(__dirname, '../components/webhooks/WebhookPanel.tsx')
const SCHEDULED_PANEL = resolve(__dirname, '../components/trading/ScheduledStrategyPanel.tsx')
const ORDER_PANEL = resolve(__dirname, '../components/trading/OrderPanel.tsx')

/** 자산군별로 `sizeOptionsFor`(`WebhookPanel.tsx:54`)가 실제로 내주는 금액·수량 타입. */
const MONEY_TYPE: Record<AssetClass, WebhookSizeType> = {
  stock: 'krw',
  crypto: 'krw',
  us_stock: 'usdt',
  spot: 'usdt',
  futures: 'usdt',
  kr_futures: 'shares',
  kr_options: 'shares',
}
const ALL = Object.keys(MONEY_TYPE) as AssetClass[]

describe('‹1회 투입 사이즈› 예시가 ★모든 자산군에 같은 숫자 500000 을 주지 않는다★', () => {
  it('일곱 자산군 어디에도 종전 상수 500000 이 0글자다', () => {
    for (const ac of ALL) {
      expect(webhookSizeHint(MONEY_TYPE[ac], ac)).not.toContain('500000')
    }
  })

  it('★금액을 지어내지 않았다(§178)★ — 금액·수량 칸에 숫자가 0글자다', () => {
    for (const ac of ALL) {
      expect(webhookSizeHint(MONEY_TYPE[ac], ac)).not.toMatch(/\d/)
    }
  })

  it('해외주식은 달러라고 말한다 — USDT 도 원도 아니다', () => {
    const hint = webhookSizeHint('usdt', 'us_stock')
    expect(hint).toContain('USD')
    expect(hint).not.toContain('USDT')
    expect(hint).not.toContain('원')
  })

  it('글로벌 현물·선물은 USDT 다', () => {
    expect(webhookSizeHint('usdt', 'spot')).toContain('USDT')
    expect(webhookSizeHint('usdt', 'futures')).toContain('USDT')
  })

  it('★국내 선물·옵션이 세는 것은 금액이 아니라 계약 수다★ — 원·USD 가 0글자다', () => {
    for (const ac of ['kr_futures', 'kr_options'] as AssetClass[]) {
      const hint = webhookSizeHint('shares', ac)
      expect(hint).toContain('계약')
      expect(hint).not.toContain('원')
      expect(hint).not.toContain('USD')
    }
  })

  it('국내주식·코인은 원화다 — 여기선 500,000원 이 맞는 예시였고 뜻이 안 바뀐다', () => {
    for (const ac of ['stock', 'crypto'] as AssetClass[]) {
      const hint = webhookSizeHint('krw', ac)
      expect(hint).toContain('원')
      expect(hint).not.toContain('USD')
    }
  })
})

describe('단위가 옆칸 ‹단위› 셀렉트와 ★갈리지 않는다★', () => {
  it('자산군마다 셀렉트 글자의 핵심 낱말을 그대로 담는다 — 한쪽만 고치면 빨강', () => {
    for (const ac of ALL) {
      const t = MONEY_TYPE[ac]
      // 셀렉트 글자는 괄호를 품는다(`원 (KRW)`·`USD($)`) — 괄호를 벗겨 핵심 낱말로 견준다.
      const label = webhookSizeUnitLabel(t, ac)
      const core = label.replace(/\s*\(.*\)\s*$/, '').replace('($)', '')
      expect(webhookSizeHint(t, ac)).toContain(core)
      // ★'USD' 를 품는다고 끝이 아니다★ 'USDT' 도 'USD' 를 품으므로, 셀렉트가 USDT 라
      // 적지 않는 자산군(해외주식)에서 placeholder 에 USDT 가 섞이면 빨강이어야 한다.
      if (!label.includes('USDT')) expect(webhookSizeHint(t, ac)).not.toContain('USDT')
    }
  })

  it('형제 경로(예약매매 등록 폼)의 단위 한 벌과도 뜻이 같다', () => {
    for (const ac of ['us_stock', 'spot', 'futures'] as AssetClass[]) {
      expect(webhookSizeHint('usdt', ac)).toContain(dcaSizeUnit('usdt', ac).replace('($)', ''))
    }
    expect(webhookSizeHint('krw', 'stock')).toContain(dcaSizeUnit('krw', 'stock'))
  })

  it('placeholder 안에 괄호가 겹치지 않는다 — `사이즈 (원 (KRW))` 같은 글자가 0개다', () => {
    for (const ac of ALL) {
      const hint = webhookSizeHint(MONEY_TYPE[ac], ac)
      expect(hint.match(/\(/g)?.length ?? 0).toBe(1)
      expect(hint.match(/\)/g)?.length ?? 0).toBe(1)
    }
  })
})

describe('★잔고 % 칸은 한 글자도 안 바뀐다★ — 「예: 10 (%)」 는 맞는 예시였다', () => {
  it('자산군을 무엇으로 줘도 종전 글자 그대로다', () => {
    for (const ac of [...ALL, null, undefined, '']) {
      expect(webhookSizeHint('percent_balance', ac)).toBe('예: 10 (%)')
    }
    expect(WEBHOOK_SIZE_HINT_PERCENT).toBe('예: 10 (%)')
  })
})

describe('자산군을 못 읽은 회에 지어내지 않는다(§178)', () => {
  it('달러라고 단정하지 않고 종전 글자 USDT 쪽으로 남는다', () => {
    for (const v of [null, undefined, '', '무슨자산군']) {
      expect(webhookSizeHint('usdt', v)).toContain('USDT')
    }
  })

  it('원·주/계약은 자산군을 안 본다', () => {
    for (const v of [null, undefined, '', 'us_stock', 'kr_options']) {
      expect(webhookSizeHint('krw', v)).toContain('원')
      expect(webhookSizeHint('shares', v)).toContain('주/계약')
    }
  })
})

describe('글자를 지어내지 않았다 — 저장소가 이미 쓰는 말인지 소스로 센다', () => {
  it('「사이즈 (…)」 꼴은 형제 폼(예약매매) placeholder 그대로다', () => {
    expect(readFileSync(SCHEDULED_PANEL, 'utf-8')).toContain('placeholder={`사이즈 (${sizeUnit})`}')
  })

  it('「USD $」 는 PC 수동주문 패널의 가격 라벨 글자 그대로다', () => {
    expect(readFileSync(ORDER_PANEL, 'utf-8')).toContain('가격 (USD $)')
  })

  it('「주/계약」 은 ‹단위› 셀렉트 글자 그대로다', () => {
    expect(webhookSizeHint('shares', 'kr_futures')).toContain(webhookSizeUnitLabel('shares', 'kr_futures'))
  })
})

describe('배선이 빠지면 빨강이다 — 화면이 제 표를 다시 갖지 않는다', () => {
  const src = readFileSync(PANEL, 'utf-8')

  it('‹1회 투입 사이즈› 칸이 이 한 벌을 부른다', () => {
    expect(src).toContain('webhookSizeHint(sizeType, assetClass)')
  })

  it('화면 안에 종전 숫자 예시가 0글자다', () => {
    expect(src).not.toContain("'예: 500000'")
    expect(src).not.toContain('예: 500000')
  })
})
