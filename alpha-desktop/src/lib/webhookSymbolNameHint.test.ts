import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { WEBHOOK_SYMBOL_NAME_HINT, webhookSymbolNameHint } from './webhookSymbolNameHint'
import { webhookSymbolHint } from './webhookSymbolHint'
import type { AssetClass } from '../types'

const PANEL = resolve(__dirname, '../components/webhooks/WebhookPanel.tsx')
const BACKEND = resolve(__dirname, '../api/backend.ts')
const COINMARKET = resolve(__dirname, '../api/coinmarket.ts')
const BROKER_CATALOG = resolve(__dirname, './brokerCatalog.ts')
const MARKETPLACE = resolve(__dirname, '../../../alpha-backend/app/api/routes/marketplace.py')

const ALL: AssetClass[] = [
  'stock', 'us_stock', 'crypto', 'spot', 'futures', 'kr_futures', 'kr_options',
]

describe('국내주식이 아닌 계좌의 ‹종목명› 예시가 ★국내주식 종목명이 아니다★', () => {
  it('해외주식·글로벌·국내파생 어디에도 「삼성전자」가 0글자다 — 종전에는 여섯 다 그것이었다', () => {
    for (const ac of ['us_stock', 'crypto', 'spot', 'futures', 'kr_futures', 'kr_options'] as AssetClass[]) {
      expect(webhookSymbolNameHint(ac)).not.toContain('삼성전자')
    }
  })

  it('해외주식은 회사명이다', () => {
    expect(webhookSymbolNameHint('us_stock')).toBe('예: Apple')
  })

  it('코인·글로벌 현물·선물은 BTC 의 이름이다 — 왼쪽 칸 예시가 셋 다 BTC 다', () => {
    for (const ac of ['crypto', 'spot', 'futures'] as AssetClass[]) {
      expect(webhookSymbolNameHint(ac)).toBe('예: 비트코인')
      expect(webhookSymbolHint(ac)).toContain('BTC')
    }
  })

  it('국내 선물·옵션은 KOSPI200 이고 ★둘이 서로 다르다★(선물/옵션)', () => {
    expect(webhookSymbolNameHint('kr_futures')).toBe('예: KOSPI200 선물')
    expect(webhookSymbolNameHint('kr_options')).toBe('예: KOSPI200 옵션')
    expect(webhookSymbolNameHint('kr_futures')).not.toBe(webhookSymbolNameHint('kr_options'))
  })

  it('★콜/풋·행사가·만기를 지어내지 않았다★ — 저장소에 그 이름이 0건이다', () => {
    for (const ac of ['kr_futures', 'kr_options'] as AssetClass[]) {
      const t = webhookSymbolNameHint(ac)
      expect(t).not.toContain('콜')
      expect(t).not.toContain('풋')
      expect(t).not.toMatch(/\d{3}[A-Z]\d{4}/)
    }
  })
})

describe('★한 줄 안에서 어긋나지 않는다★ — 왼쪽 ‹종목 코드› 칸과 같은 종목을 가리킨다', () => {
  it('어느 자산군에서도 두 칸이 서로 다른 나라 것이 아니다', () => {
    // 해외주식: AAPL ↔ Apple
    expect(webhookSymbolHint('us_stock')).toContain('AAPL')
    expect(webhookSymbolNameHint('us_stock')).toContain('Apple')
    // 국내주식: 005930 ↔ 삼성전자 (종전 그대로)
    expect(webhookSymbolHint('stock')).toContain('005930')
    expect(webhookSymbolNameHint('stock')).toContain('삼성전자')
  })

  it('두 한 벌이 같은 일곱 자산군을 덮는다 — 한쪽만 갈리는 자산군이 0개다', () => {
    for (const ac of ALL) {
      expect(WEBHOOK_SYMBOL_NAME_HINT[ac]).toBeTruthy()
      expect(webhookSymbolNameHint(ac)).toBe(WEBHOOK_SYMBOL_NAME_HINT[ac])
    }
  })
})

describe('국내주식 고객 화면은 ★한 글자도 안 바뀐다★', () => {
  it('종전 글자 그대로다', () => {
    expect(webhookSymbolNameHint('stock')).toBe('예: 삼성전자')
  })

  it('자산군을 못 읽은 회에 해외 회사명이라고 단정하지 않는다(§178) — 종전 글자로 남는다', () => {
    expect(webhookSymbolNameHint(null)).toBe('예: 삼성전자')
    expect(webhookSymbolNameHint(undefined)).toBe('예: 삼성전자')
    expect(webhookSymbolNameHint('')).toBe('예: 삼성전자')
    expect(webhookSymbolNameHint('무슨자산군')).toBe('예: 삼성전자')
  })
})

describe('이름 글자를 지어내지 않았다 — 저장소가 이미 쓰는 말인지 소스로 센다', () => {
  it('Apple 은 같은 앱이 ★AAPL 과 짝지어★ 적어 둔 회사명이다', () => {
    expect(readFileSync(BACKEND, 'utf-8')).toContain('예: AAPL, Apple')
  })

  it('비트코인 은 코인마켓 응답의 BTC 이름 그대로다', () => {
    expect(readFileSync(COINMARKET, 'utf-8')).toContain("name:'비트코인'")
  })

  it('KOSPI200 은 이 두 자산군을 적는 브로커 카탈로그 글자 그대로다', () => {
    expect(readFileSync(BROKER_CATALOG, 'utf-8')).toContain('국내 선물·옵션 (KOSPI200 등)')
  })
})

describe('★이 칸이 고객 눈에 남는 까닭★ — 표시용이지만 사라지지 않는다', () => {
  it('백엔드 화이트리스트에 symbol_name 이 들어 있어 발화 때 전략으로 넘어간다', () => {
    expect(readFileSync(MARKETPLACE, 'utf-8')).toContain('"symbol_name"')
  })

  it('웹훅 목록이 이 값을 코드보다 앞세워 읽는다', () => {
    expect(readFileSync(PANEL, 'utf-8')).toContain('cfg.symbol_name || cfg.symbol')
  })
})

describe('배선이 빠지면 빨강이다 — 화면이 제 상수를 다시 갖지 않는다', () => {
  const src = readFileSync(PANEL, 'utf-8')

  it('‹종목명› 칸이 이 한 벌을 부른다', () => {
    expect(src).toContain('webhookSymbolNameHint(assetClass)')
  })

  it('화면 안에 자산군을 안 보던 종전 상수가 0개다', () => {
    expect(src).not.toContain('placeholder="예: 삼성전자"')
  })
})
