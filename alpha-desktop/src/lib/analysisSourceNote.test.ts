import { describe, it, expect } from 'vitest'
import { analysisSourceNote } from './analysisSourceNote'

describe('analysisSourceNote', () => {
  it('주식은 계좌와 같은 KRX 실데이터라 아무 말도 안 한다', () => {
    expect(analysisSourceNote({ asset: 'stock', assetClass: 'kr_stock' })).toEqual({ kind: 'none' })
  })

  it('업비트 원화 계좌는 분석 소스와 같은 시장이라 안 적는다', () => {
    expect(analysisSourceNote({ asset: 'coin', assetClass: 'crypto', accountLabel: '업비트' }))
      .toEqual({ kind: 'none' })
  })

  it('빗썸 원화 계좌에는 소스가 업비트임을 적는다', () => {
    expect(analysisSourceNote({ asset: 'coin', assetClass: 'crypto', accountLabel: '빗썸' })).toEqual({
      kind: 'info',
      text: '이 분석은 업비트 원화(KRW) 마켓 실데이터입니다. 지금 계좌는 빗썸입니다 — 거래소마다 가격·호가가 다릅니다.',
    })
  })

  it('글로벌 현물 계좌에는 통화가 다르다고 경고한다', () => {
    expect(analysisSourceNote({ asset: 'coin', assetClass: 'spot', accountLabel: '바이낸스' })).toEqual({
      kind: 'warn',
      text: '이 분석은 업비트 원화(KRW) 마켓 실데이터입니다. 지금 계좌는 바이낸스 USDT 마켓입니다 — 가격·호가가 다릅니다.',
    })
  })

  it('글로벌 선물도 같다', () => {
    const r = analysisSourceNote({ asset: 'coin', assetClass: 'futures', accountLabel: '바이비트' })
    expect(r.kind).toBe('warn')
    expect(r.kind !== 'none' && r.text).toContain('바이비트 USDT 마켓')
  })

  it('거래소 이름을 모르면 지어내지 않는다', () => {
    expect(analysisSourceNote({ asset: 'coin', assetClass: 'spot' })).toEqual({
      kind: 'warn',
      text: '이 분석은 업비트 원화(KRW) 마켓 실데이터입니다. 지금 계좌는 USDT 마켓입니다 — 가격·호가가 다릅니다.',
    })
  })

  it('원화 계좌인데 거래소를 모르면 조용히 둔다 — 없는 사실을 만들지 않는다', () => {
    expect(analysisSourceNote({ asset: 'coin', assetClass: 'crypto' })).toEqual({ kind: 'none' })
  })
  // ── 백엔드가 실제로 본 시장(`source_market`)이 오면 그것을 따른다 — 조각 ㋿¹⁸ ──
  it('글로벌 계좌가 자기 USDT 마켓을 분석받았으면 경고가 사라진다', () => {
    expect(analysisSourceNote({
      asset: 'coin', assetClass: 'spot', accountLabel: '바이낸스',
      sourceMarket: { exchange: 'binance', symbol: 'BTC/USDT', quote: 'USDT', market_type: 'spot' },
    })).toEqual({ kind: 'none' })
  })

  it('글로벌 선물 계좌도 같다 — 자기 무기한 시장을 분석받았다', () => {
    expect(analysisSourceNote({
      asset: 'coin', assetClass: 'futures', accountLabel: '바이비트',
      sourceMarket: { exchange: 'bybit', symbol: 'BTC/USDT:USDT', quote: 'USDT', market_type: 'future' },
    })).toEqual({ kind: 'none' })
  })

  it('백엔드가 업비트 KRW 를 봤다고 말하면 종전 문구 그대로다', () => {
    expect(analysisSourceNote({
      asset: 'coin', assetClass: 'spot', accountLabel: '바이낸스',
      sourceMarket: { exchange: 'upbit', symbol: 'KRW-BTC', quote: 'KRW', market_type: 'spot' },
    })).toEqual({
      kind: 'warn',
      text: '이 분석은 업비트 원화(KRW) 마켓 실데이터입니다. 지금 계좌는 바이낸스 USDT 마켓입니다 — 가격·호가가 다릅니다.',
    })
  })

  it('원화 계좌인데 USDT 소스가 오면 통화가 다르다고 적는다', () => {
    expect(analysisSourceNote({
      asset: 'coin', assetClass: 'crypto', accountLabel: '업비트',
      sourceMarket: { quote: 'USDT' },
    })).toEqual({
      kind: 'warn',
      text: '이 분석은 USDT 마켓 실데이터입니다. 지금 계좌는 업비트입니다 — 통화·가격이 다릅니다.',
    })
  })

  it('구버전 백엔드(source_market 없음)는 종전 판정 그대로다', () => {
    expect(analysisSourceNote({ asset: 'coin', assetClass: 'spot', accountLabel: '바이낸스', sourceMarket: null }))
      .toEqual({
        kind: 'warn',
        text: '이 분석은 업비트 원화(KRW) 마켓 실데이터입니다. 지금 계좌는 바이낸스 USDT 마켓입니다 — 가격·호가가 다릅니다.',
      })
  })
})
