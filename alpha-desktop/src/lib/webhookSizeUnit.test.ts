import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { WEBHOOK_SIZE_LABEL, webhookSizeOptions, webhookSizeUnitLabel, type WebhookSizeType } from './webhookSizeUnit'
import { dcaSizeUnit } from './dcaPreviewText'

const PANEL = resolve(__dirname, '../components/webhooks/WebhookPanel.tsx')

describe('해외주식 웹훅의 금액 단위는 ★USDT 가 아니라 달러★ 다', () => {
  it('us_stock 에서 USDT 가 0글자다 — 종전에는 이 한 칸이 「USDT」였다', () => {
    const label = webhookSizeUnitLabel('usdt', 'us_stock')
    expect(label).not.toContain('USDT')
    expect(label).toContain('USD')
  })

  it('형제 경로(예약매매 등록 폼)와 ★한 글자도 다르지 않다★', () => {
    for (const ac of ['us_stock', 'spot', 'futures', 'stock', 'crypto', null]) {
      expect(webhookSizeUnitLabel('usdt', ac)).toBe(dcaSizeUnit('usdt', ac))
    }
  })

  it('글로벌 현물·선물은 종전 그대로 USDT 다 — 그쪽 정산 통화가 실제로 USDT 다', () => {
    expect(webhookSizeUnitLabel('usdt', 'spot')).toBe('USDT')
    expect(webhookSizeUnitLabel('usdt', 'futures')).toBe('USDT')
  })

  it('자산군을 못 읽은 회에 달러라고 단정하지 않는다(§178) — 종전 글자로 남는다', () => {
    expect(webhookSizeUnitLabel('usdt', null)).toBe('USDT')
    expect(webhookSizeUnitLabel('usdt', undefined)).toBe('USDT')
    expect(webhookSizeUnitLabel('usdt', '')).toBe('USDT')
  })
})

describe('나머지 세 단위는 ★한 글자도 안 바뀐다★', () => {
  it('원·주/계약·잔고 % 는 자산군을 안 본다', () => {
    for (const ac of ['stock', 'us_stock', 'crypto', 'spot', 'futures', 'kr_futures', 'kr_options', null]) {
      expect(webhookSizeUnitLabel('krw', ac)).toBe('원 (KRW)')
      expect(webhookSizeUnitLabel('shares', ac)).toBe('주/계약')
      expect(webhookSizeUnitLabel('percent_balance', ac)).toBe('잔고 %')
    }
  })

  it('네 타입 전부 말이 있다 — 빈 글자가 0개다', () => {
    const types: WebhookSizeType[] = ['krw', 'usdt', 'shares', 'percent_balance']
    for (const t of types) {
      expect(WEBHOOK_SIZE_LABEL[t]).toBeTruthy()
      expect(webhookSizeUnitLabel(t, 'stock')).toBeTruthy()
    }
  })
})

describe('배선이 빠지면 빨강이다 — 화면이 제 표를 다시 갖지 않는다', () => {
  const src = readFileSync(PANEL, 'utf-8')

  it('「단위」 셀렉트가 이 한 벌을 부른다', () => {
    expect(src).toContain('webhookSizeUnitLabel(o, assetClass)')
  })

  it('화면 안에 자산군을 안 보는 단위 표가 0개다', () => {
    expect(src).not.toContain('SIZE_LABEL')
    expect(src).not.toMatch(/usdt:\s*'USDT'/)
  })

  it('★us_stock 에 금액 단위가 하나뿐이라 이 칸의 독자는 100% 다★', () => {
    // 금액으로 넣는 길이 하나이므로 이 글자가 틀리면 전원이 틀린 것을 읽는다.
    // ★종전에는 이 사실을 패널 소스의 글자(`return ['usdt', …]`)로 셌다★ 그 표가
    // 이 파일로 옮겨 와(`webhookSizeOptions`) 이제 **함수에 직접 묻는다** — 글자
    // 맞추기보다 센 그물이고, 패널이 표를 다시 짓지 않는지는 아래 줄이 센다.
    expect(webhookSizeOptions('us_stock').filter((t) => t !== 'percent_balance'))
      .toEqual(['usdt'])
    expect(src).not.toMatch(/return \['usdt',\s*'percent_balance'\]/)
  })
})
