import { describe, it, expect } from 'vitest'
import { symbolCandleNote } from './symbolCandleNote'

describe('symbolCandleNote — 주식(국내·해외 공용 일봉)', () => {
  it('캔들이 있으면 아무 말도 하지 않는다 (성공 화면 0픽셀)', () => {
    expect(symbolCandleNote({ asset: 'stock', error: null, candleCount: 120 })).toBeNull()
  })

  it('세션이 끝났으면(401) 「다시 시도」를 내지 않는다 — 눌러도 안 풀린다', () => {
    const n = symbolCandleNote({
      asset: 'stock',
      error: new Error('/api/market/chart/005930 → 401: {"detail":"Not authenticated"}'),
      candleCount: 0,
    })
    expect(n?.head).toBe('로그인이 만료되었습니다')
    expect(n?.canRetry).toBe(false)
    // 어느 요청이 막혔는지 남긴다 — 문의가 오면 이 한 줄로 갈린다.
    expect(n?.detail).toContain('/api/market/chart/{code}')
  })

  it('서버 오류(500)는 사유를 전하고 재시도를 낸다', () => {
    const n = symbolCandleNote({
      asset: 'stock',
      error: new Error('/api/market/chart/005930 → 500: {"detail":"FDR down"}'),
      candleCount: 0,
    })
    expect(n?.head).toBe('차트 서버 오류 (HTTP 500)')
    expect(n?.detail).toContain('FDR down')
    expect(n?.canRetry).toBe(true)
  })

  it('서버가 아직 제공하지 않으면(404) 기다리라고 말하지 않는다', () => {
    const n = symbolCandleNote({
      asset: 'stock',
      error: new Error('/api/market/chart/AAPL → 404: {"detail":"Not Found"}'),
      candleCount: 0,
    })
    expect(n?.head).toBe('차트를 서버가 제공하지 않습니다')
    expect(n?.canRetry).toBe(false)
  })

  it('네트워크가 끊기면 내 연결을 보라고 말하고 재시도를 낸다', () => {
    const n = symbolCandleNote({
      asset: 'stock', error: new TypeError('Failed to fetch'), candleCount: 0,
    })
    expect(n?.head).toBe('서버에 연결하지 못했습니다')
    expect(n?.canRetry).toBe(true)
  })

  it('★조회는 됐는데 0건이면 실패라고 말하지 않는다★ 재시도도 안 낸다', () => {
    const n = symbolCandleNote({ asset: 'stock', error: null, candleCount: 0 })
    expect(n?.head).toBe('캔들 없음 — 서버가 이 기간의 일봉 0개를 회신했습니다.')
    expect(n?.head).not.toContain('불러오지 못')
    expect(n?.detail).toContain('기간 탭')
    expect(n?.canRetry).toBe(false)
  })
})

describe('symbolCandleNote — 코인', () => {
  const base = { asset: 'coin' as const, exchange: 'upbit', timeframeLabel: '일' }

  it('캔들이 있으면 아무 말도 하지 않는다', () => {
    expect(symbolCandleNote({ ...base, failure: null, candleCount: 120 })).toBeNull()
  })

  it('HTTP 오류는 「캔들이 없다는 뜻이 아니다」라고 말하고 재시도를 낸다', () => {
    const n = symbolCandleNote({ ...base, failure: { kind: 'http', status: 500 }, candleCount: 0 })
    expect(n?.head).toContain('HTTP 500')
    expect(n?.head).toContain('캔들이 없다는 뜻이 아닙니다')
    expect(n?.canRetry).toBe(true)
  })

  it('네트워크 갈래는 받은 말을 그대로 전한다', () => {
    const n = symbolCandleNote({
      ...base, failure: { kind: 'network', message: '서버에 닿지 못했습니다.' }, candleCount: 0,
    })
    expect(n?.head).toContain('서버에 닿지 못했습니다.')
    expect(n?.canRetry).toBe(true)
  })

  it('형식 오류는 재시도를 내지 않는다 — 문장도 기다리라고 하지 않는다', () => {
    const n = symbolCandleNote({ ...base, failure: { kind: 'shape' }, candleCount: 0 })
    expect(n?.head).toContain('알아볼 수 없어')
    expect(n?.head).not.toContain('다시 시도')
    expect(n?.canRetry).toBe(false)
  })

  it('★거래소가 0개를 회신한 것은 실패가 아니다★ 주기까지 적고 재시도는 안 낸다', () => {
    const n = symbolCandleNote({ ...base, exchange: 'bithumb', failure: null, candleCount: 0 })
    expect(n?.head).toBe('캔들 없음 — bithumb가 일 캔들 0개를 회신했습니다.')
    expect(n?.canRetry).toBe(false)
  })

  // 이 차트는 우리 백엔드 `/api/crypto/candles` 만 거친다 — 그 경로의 0개는 조회 실패를
  // 덮은 것일 수 있다(`coinCandleChart` 머리말의 백엔드 실측). 그때는 돌아올 길을 낸다.
  it('★백엔드를 거친 0개는 «못 받았다» 로 말하고 재시도 버튼을 낸다★', () => {
    const n = symbolCandleNote({ ...base, exchange: 'bithumb', failure: null, candleCount: 0, zeroMeans: 'no_source' })
    expect(n?.head).toContain('받지 못한 것일 수 있습니다')
    expect(n?.head).not.toContain('회신')
    expect(n?.canRetry).toBe(true)
  })

  it('형식 오류는 그 갈래에서도 버튼이 없다 — 눌러도 같은 답이 온다', () => {
    const n = symbolCandleNote({ ...base, failure: { kind: 'shape' }, candleCount: 0, zeroMeans: 'no_source' })
    expect(n?.canRetry).toBe(false)
  })

  it('문장은 형제 화면(CoinChart)이 쓰는 그 함수 그대로다 — 새 어휘 0개', async () => {
    const { candleChartUnavailableReason } = await import('./coinCandleChart')
    const input = { failure: { kind: 'http' as const, status: 502 }, candleCount: 0, exchange: 'coinone', timeframeLabel: '1시' }
    expect(symbolCandleNote({ asset: 'coin', ...input })?.head)
      .toBe(candleChartUnavailableReason(input))
  })
})
