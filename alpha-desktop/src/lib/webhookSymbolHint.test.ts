import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { WEBHOOK_SYMBOL_HINT, webhookSymbolHint } from './webhookSymbolHint'
import type { AssetClass } from '../types'

const PANEL = resolve(__dirname, '../components/webhooks/WebhookPanel.tsx')
const SCHEDULED = resolve(__dirname, '../components/trading/ScheduledStrategyPanel.tsx')
const BACKTEST_RUN = resolve(__dirname, './backtestRun.ts')
const KIS_DERIV = resolve(
  __dirname,
  '../../../alpha-backend/app/adapters/kis_derivatives_broker.py',
)

const ALL: AssetClass[] = [
  'stock', 'us_stock', 'crypto', 'spot', 'futures', 'kr_futures', 'kr_options',
]

describe('국내주식이 아닌 계좌의 ‹종목 코드› 예시가 ★국내주식 코드가 아니다★', () => {
  it('해외주식·글로벌·국내파생 어디에도 005930 이 0글자다 — 종전에는 다섯 다 그것이었다', () => {
    for (const ac of ['us_stock', 'spot', 'futures', 'kr_futures', 'kr_options'] as AssetClass[]) {
      expect(webhookSymbolHint(ac)).not.toContain('005930')
    }
  })

  it('해외주식은 티커다', () => {
    expect(webhookSymbolHint('us_stock')).toBe('예: AAPL')
  })

  it('글로벌 현물·선물은 ccxt 심볼이다', () => {
    expect(webhookSymbolHint('spot')).toBe('예: BTC/USDT')
    expect(webhookSymbolHint('futures')).toBe('예: BTC/USDT')
  })

  it('국내 선물·옵션은 KRX 파생 단축코드이고 ★둘이 서로 다르다★(선물 101·옵션 201)', () => {
    expect(webhookSymbolHint('kr_futures')).toBe('예: 101S3000')
    expect(webhookSymbolHint('kr_options')).toBe('예: 201S3320')
    expect(webhookSymbolHint('kr_futures')).not.toBe(webhookSymbolHint('kr_options'))
  })

  it('국내 파생 예시 둘 다 백엔드의 단축코드 규칙(3자리+영문1+4자리)에 맞는다', () => {
    const re = /^\d{3}[A-Z]\d{4}$/
    for (const ac of ['kr_futures', 'kr_options'] as AssetClass[]) {
      const code = webhookSymbolHint(ac).replace('예: ', '')
      expect(re.test(code)).toBe(true)
    }
  })
})

describe('국내주식·코인 고객 화면은 ★한 글자도 안 바뀐다★', () => {
  it('종전 두 갈래 글자 그대로다', () => {
    expect(webhookSymbolHint('stock')).toBe('예: 005930')
    expect(webhookSymbolHint('crypto')).toBe('예: KRW-BTC 또는 BTC')
  })

  it('자산군을 못 읽은 회에 해외 티커라고 단정하지 않는다(§178) — 종전 기본값으로 남는다', () => {
    expect(webhookSymbolHint(null)).toBe('예: 005930')
    expect(webhookSymbolHint(undefined)).toBe('예: 005930')
    expect(webhookSymbolHint('')).toBe('예: 005930')
    expect(webhookSymbolHint('무슨자산군')).toBe('예: 005930')
  })
})

describe('일곱 자산군 전부 말이 있다 — 기본값으로 떨어지는 자산군이 0개다', () => {
  it('표에 빈 글자가 0개이고 전 자산군이 예시를 갖는다', () => {
    for (const ac of ALL) {
      expect(WEBHOOK_SYMBOL_HINT[ac]).toBeTruthy()
      expect(webhookSymbolHint(ac)).toBe(WEBHOOK_SYMBOL_HINT[ac])
    }
  })
})

describe('예시 글자를 지어내지 않았다 — 저장소가 이미 쓰는 말인지 소스로 센다', () => {
  it('BTC/USDT 는 형제 경로(예약매매 등록 폼) 종목칸 placeholder 그대로다', () => {
    expect(readFileSync(SCHEDULED, 'utf-8')).toContain("'BTC/USDT'")
  })

  it('AAPL 은 같은 앱이 해외 종목 예시로 이미 쓰는 티커다', () => {
    expect(readFileSync(BACKTEST_RUN, 'utf-8')).toContain('예: AAPL')
  })

  it('101S3000·201S3320 은 백엔드 어댑터가 적어 둔 예시 그대로다', () => {
    const src = readFileSync(KIS_DERIV, 'utf-8')
    expect(src).toContain('101S3000')
    expect(src).toContain('201S3320')
  })
})

describe('배선이 빠지면 빨강이다 — 화면이 제 표를 다시 갖지 않는다', () => {
  const src = readFileSync(PANEL, 'utf-8')

  it('‹종목 코드› 칸이 이 한 벌을 부른다', () => {
    expect(src).toContain('webhookSymbolHint(assetClass)')
  })

  it('화면 안에 자산군 둘만 보는 종전 삼항식이 0개다', () => {
    expect(src).not.toContain("assetClass === 'crypto' ? '예: KRW-BTC")
  })
})
