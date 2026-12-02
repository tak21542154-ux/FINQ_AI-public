import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { WEBHOOK_PRICE_HINT, webhookPriceHint } from './webhookPriceHint'
import { dcaPriceUnit } from './dcaPreviewText'
import type { AssetClass } from '../types'

const PANEL = resolve(__dirname, '../components/webhooks/WebhookPanel.tsx')
const ORDER_PANEL = resolve(__dirname, '../components/trading/OrderPanel.tsx')
const SCHEDULED_ENTRY = resolve(__dirname, './scheduledEntry.ts')

const ALL: AssetClass[] = [
  'stock', 'us_stock', 'crypto', 'spot', 'futures', 'kr_futures', 'kr_options',
]

describe('‹진입 가격› 예시가 ★국내주식 원화 숫자가 아니다★', () => {
  it('일곱 자산군 어디에도 종전 상수 70000 이 0글자다', () => {
    for (const ac of ALL) {
      expect(webhookPriceHint(ac)).not.toContain('70000')
    }
  })

  it('★숫자를 지어내지 않았다(§178)★ — 어느 자산군에도 시세 숫자가 0글자다', () => {
    for (const ac of ALL) {
      expect(webhookPriceHint(ac)).not.toMatch(/\d/)
    }
  })

  it('해외주식은 달러라고 말한다 — USDT 도 원도 아니다', () => {
    const hint = webhookPriceHint('us_stock')
    expect(hint).toContain('USD')
    expect(hint).not.toContain('USDT')
    expect(hint).not.toContain('원')
  })

  it('글로벌 현물·선물은 USDT 다', () => {
    expect(webhookPriceHint('spot')).toContain('USDT')
    expect(webhookPriceHint('futures')).toContain('USDT')
  })

  it('★국내 선물·옵션은 통화가 아니라 지수 포인트다★ — 원이 0글자다', () => {
    for (const ac of ['kr_futures', 'kr_options'] as AssetClass[]) {
      expect(webhookPriceHint(ac)).toContain('pt')
      expect(webhookPriceHint(ac)).not.toContain('원')
      expect(webhookPriceHint(ac)).not.toContain('USD')
    }
  })

  it('국내주식·코인은 원화다', () => {
    expect(webhookPriceHint('stock')).toContain('원')
    expect(webhookPriceHint('crypto')).toContain('원')
  })
})

describe('단위가 앱 공용 한 벌(dcaPriceUnit)과 ★갈리지 않는다★', () => {
  it('자산군마다 그 한 벌이 돌려주는 단위를 그대로 담는다 — 한쪽만 고치면 빨강', () => {
    for (const ac of ALL) {
      // `dcaPriceUnit` 의 'USD($)' 는 괄호를 품으므로 핵심 낱말로 견준다.
      const core = dcaPriceUnit(ac).replace('($)', '')
      expect(webhookPriceHint(ac)).toContain(core)
    }
  })

  it('원화 자산군에 외화 단위가 섞이지 않는다', () => {
    for (const ac of ['stock', 'crypto'] as AssetClass[]) {
      expect(dcaPriceUnit(ac)).toBe('원')
      expect(webhookPriceHint(ac)).not.toContain('USD')
      expect(webhookPriceHint(ac)).not.toContain('pt')
    }
  })
})

describe('일곱 자산군 전부 말이 있다 — 기본값으로 떨어지는 자산군이 0개다', () => {
  it('표에 빈 글자가 0개이고 전 자산군이 예시를 갖는다', () => {
    for (const ac of ALL) {
      expect(WEBHOOK_PRICE_HINT[ac]).toBeTruthy()
      expect(webhookPriceHint(ac)).toBe(WEBHOOK_PRICE_HINT[ac])
    }
  })

  it('자산군을 못 읽은 회에 달러·포인트라고 단정하지 않는다(§178) — 원화 쪽으로 남는다', () => {
    for (const v of [null, undefined, '', '무슨자산군']) {
      expect(webhookPriceHint(v)).toBe(WEBHOOK_PRICE_HINT.stock)
    }
  })
})

describe('글자를 지어내지 않았다 — 저장소가 이미 쓰는 말인지 소스로 센다', () => {
  it('「진입 가격」 은 형제 폼(예약매매) 의 같은 칸 placeholder 글자 그대로다', () => {
    expect(readFileSync(SCHEDULED_ENTRY, 'utf-8')).toContain("valuePlaceholder: '진입 가격'")
  })

  it('「USD $」 는 PC 수동주문 패널의 가격 라벨 글자 그대로다', () => {
    expect(readFileSync(ORDER_PANEL, 'utf-8')).toContain('가격 (USD $)')
  })

  it('「진입 가격」 은 그 칸 바로 위 라벨 그대로라 한 줄 안에서 어긋나지 않는다', () => {
    expect(readFileSync(PANEL, 'utf-8')).toContain('진입 가격 *')
  })
})

describe('배선이 빠지면 빨강이다 — 화면이 제 표를 다시 갖지 않는다', () => {
  const src = readFileSync(PANEL, 'utf-8')

  it('‹진입 가격› 칸이 이 한 벌을 부른다', () => {
    expect(src).toContain('webhookPriceHint(assetClass)')
  })

  it('화면 안에 종전 상수 placeholder 가 0개다', () => {
    expect(src).not.toContain('placeholder="예: 70000"')
  })
})
