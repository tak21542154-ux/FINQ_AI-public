/**
 * assetSupportMatrix — 표가 **판정을 새로 짓지 않는지**와, 실측한 사실을 그대로
 * 말하는지를 못박는다(BACKLOG ⓐ-3).
 */
import { describe, it, expect } from 'vitest'
import {
  assetSupportMatrix, blockedLiveSummary, withQuoteSources, delayedQuoteSummary,
  quoteColumnNotice,
} from './assetSupportMatrix'
import type { QuoteSourceRow } from '../api/backend'
import { paperModeInfo } from './paperMode'
import { CATEGORIES } from './brokerCatalog'

describe('assetSupportMatrix', () => {
  const rows = assetSupportMatrix()

  it('대분류 셋(주식·코인·선물옵션)을 모두 덮는다', () => {
    expect(new Set(rows.map((r) => r.categoryId))).toEqual(
      new Set(CATEGORIES.map((c) => c.id)),
    )
  })

  it('국내 선물·옵션은 실전 주문이 전송되지 않는다고 말한다 (_LIVE_ORDER_ENABLED=False)', () => {
    const r = rows.find((x) => x.id.startsWith('deriv_kr:'))!
    expect(r).toBeTruthy()
    expect(r.live.state).toBe('no')
    expect(r.live.text).toContain('전송되지 않습니다')
    // 모의도 마찬가지다 — 조각 2 의 paperModeInfo('no-order') 를 그대로 읽는다.
    expect(r.paper.state).toBe('no')
  })

  it('국내주식은 연결 방식마다 한 줄이고, HTS(OCX)만 내 PC 브리지다', () => {
    const ocx = rows.find((x) => x.id === 'stock_kr:stock:ocx')!
    const api = rows.find((x) => x.id === 'stock_kr:stock:openapi')!
    expect(ocx.live.state).toBe('limited')
    expect(ocx.live.text).toContain('PC')
    expect(api.live.state).toBe('ok')
    // 모의도 갈린다 — 브리지는 내장 가상체결, 앱키는 증권사 모의서버.
    expect(ocx.paper.text).toContain('핀큐AI')
    expect(api.paper.text).toContain('증권사 모의투자')
  })

  it('코인 현물은 국내 거래소와 글로벌 거래소를 갈라 적는다 (모의가 서로 다르다)', () => {
    const kr = rows.find((x) => x.id === 'coin_spot:crypto:apikey')!
    const global = rows.find((x) => x.id === 'coin_spot:spot:apikey')!
    expect(kr.paper.text).toContain('가상 체결')
    expect(global.paper.text).toContain('테스트넷')
    expect(global.paper.state).toBe('limited')
  })

  it('준비 중인 소분류는 두 칸 다 준비 중이고, 없는 지원을 주장하지 않는다', () => {
    const pending = rows.filter((r) => r.paper.state === 'pending')
    expect(pending.length).toBeGreaterThan(0)
    for (const r of pending) {
      expect(r.live.state).toBe('pending')
      expect(r.live.text).toContain('준비 중')
    }
    // 카탈로그의 ready:false 갯수와 일치해야 한다 — 표가 제 판정을 만들지 않는다.
    const notReady = CATEGORIES.flatMap((c) => c.subs).filter((s) => !s.ready)
    expect(pending.map((r) => r.id.split(':')[0])).toEqual(notReady.map((s) => s.id))
  })

  it('모의 칸은 paperModeInfo 의 kind 를 그대로 따른다 (규칙 두 벌 금지)', () => {
    const cases: Array<[string, ReturnType<typeof paperModeInfo>]> = [
      ['stock_kr:stock:ocx', paperModeInfo('stock', 'ocx')],
      ['stock_kr:stock:openapi', paperModeInfo('stock', 'openapi')],
      ['coin_futures:futures:apikey', paperModeInfo('futures', 'apikey')],
      ['deriv_kr:kr_futures:openapi', paperModeInfo('kr_futures', 'openapi')],
    ]
    for (const [id, info] of cases) {
      const row = rows.find((r) => r.id === id)!
      expect(row, id).toBeTruthy()
      const expected = info!.kind === 'no-order' ? 'no'
        : info!.kind === 'exchange-testnet' ? 'limited' : 'ok'
      expect(row.paper.state, id).toBe(expected)
    }
  })

  it('자산군 이름은 ASSET_CLASS_NAMES 를 쓰고, 내부 코드가 그대로 새지 않는다', () => {
    for (const r of rows) {
      expect(r.label).not.toMatch(/kr_futures|us_stock|\bspot\b/)
    }
    expect(rows.some((r) => r.label.startsWith('해외주식'))).toBe(true)
    expect(rows.some((r) => r.label.startsWith('코인 선물'))).toBe(true)
  })
})

describe('blockedLiveSummary', () => {
  it('실전 주문이 막힌 자산군이 있으면 이름을 적어 말한다', () => {
    const note = blockedLiveSummary(assetSupportMatrix())
    expect(note).toBeTruthy()
    expect(note).toContain('국내 선물')
    expect(note).toContain('전송되지 않습니다')
  })

  it('막힌 것이 하나도 없으면 아무 말도 하지 않는다 (없는 경고를 만들지 않는다)', () => {
    const rows = assetSupportMatrix().map((r) => ({
      ...r, live: { state: 'ok' as const, text: '전송됩니다' },
    }))
    expect(blockedLiveSummary(rows)).toBeNull()
  })
})


describe('withQuoteSources — 시세 칸 (BACKLOG ⓐ-3″)', () => {
  const src = (asset_class: string, state: QuoteSourceRow['state'], text: string): QuoteSourceRow => ({
    asset_class, state, text, source: 'x', needs_server_key: false, server_key_configured: true,
  })

  it('서버를 못 부르면 어느 줄에도 시세 칸이 생기지 않는다 (§178)', () => {
    for (const rows of [withQuoteSources(assetSupportMatrix(), null),
                        withQuoteSources(assetSupportMatrix(), [])]) {
      expect(rows.every((r) => r.quote === undefined)).toBe(true)
    }
  })

  it('서버가 아는 자산군에만 칸이 붙는다 — 국내 선물·옵션은 빈 칸으로 남는다', () => {
    const rows = withQuoteSources(assetSupportMatrix(), [
      src('stock', 'delayed', '전일 종가(일봉)'),
      src('crypto', 'realtime', '업비트 실시간'),
    ])
    expect(rows.filter((r) => r.assetClass === 'stock').every((r) => r.quote)).toBe(true)
    expect(rows.find((r) => r.assetClass === 'crypto')?.quote?.text).toBe('업비트 실시간')
    // 서버가 답하지 않은 자산군은 지어내지 않는다.
    expect(rows.find((r) => r.assetClass === 'kr_futures')?.quote).toBeUndefined()
    expect(rows.find((r) => r.assetClass === 'us_stock')?.quote).toBeUndefined()
  })

  it('국내주식 두 줄(HTS·앱키)에 같은 시세 칸이 붙는다 — 시세는 연결방식과 무관하다', () => {
    const rows = withQuoteSources(assetSupportMatrix(), [src('stock', 'delayed', '전일 종가')])
    const kr = rows.filter((r) => r.assetClass === 'stock')
    expect(kr.length).toBe(2)
    expect(kr.every((r) => r.quote?.text === '전일 종가')).toBe(true)
  })

  it('준비 중인 줄에는 붙이지 않는다 — 줄 자체가 아직 없는 것이다', () => {
    const base = assetSupportMatrix().map((r) => ({
      ...r,
      paper: { state: 'pending' as const, text: '준비 중입니다' },
      live: { state: 'pending' as const, text: '준비 중입니다' },
    }))
    const rows = withQuoteSources(base, [src('stock', 'realtime', '실시간')])
    expect(rows.every((r) => r.quote === undefined)).toBe(true)
  })

  it('실시간성이 그대로 색으로 옮겨진다 (near = 조건부)', () => {
    const rows = withQuoteSources(assetSupportMatrix(), [
      src('stock', 'delayed', 'a'), src('crypto', 'realtime', 'b'), src('us_stock', 'near', 'c'),
    ])
    expect(rows.find((r) => r.assetClass === 'stock')?.quote?.state).toBe('no')
    expect(rows.find((r) => r.assetClass === 'crypto')?.quote?.state).toBe('ok')
    expect(rows.find((r) => r.assetClass === 'us_stock')?.quote?.state).toBe('limited')
  })

  it('모의·실전 칸은 서버 응답에 흔들리지 않는다 (판정이 두 벌이 되지 않는다)', () => {
    const base = assetSupportMatrix()
    const rows = withQuoteSources(base, [src('stock', 'delayed', 'a')])
    for (let i = 0; i < base.length; i += 1) {
      expect(rows[i].paper).toEqual(base[i].paper)
      expect(rows[i].live).toEqual(base[i].live)
    }
  })
})

describe('delayedQuoteSummary', () => {
  it('실시간이 아닌 자산군이 있을 때만, 그 이름을 적어 말한다', () => {
    const rows = withQuoteSources(assetSupportMatrix(), [{
      asset_class: 'stock', state: 'delayed', text: '전일 종가(일봉)',
      source: 'fdr_daily', needs_server_key: true, server_key_configured: false,
    }])
    const note = delayedQuoteSummary(rows)
    expect(note).toBeTruthy()
    expect(note).toContain('국내주식')
    expect(note).toContain('실시간이 아닌')
  })

  it('전부 실시간이면 아무 말도 하지 않는다 (없는 경고를 만들지 않는다)', () => {
    const rows = withQuoteSources(assetSupportMatrix(), [{
      asset_class: 'stock', state: 'realtime', text: '장중 실시간',
      source: 'kis_rest', needs_server_key: true, server_key_configured: true,
    }])
    expect(delayedQuoteSummary(rows)).toBeNull()
  })

  it('시세 칸이 아예 없으면(서버 못 부름) 아무 말도 하지 않는다', () => {
    expect(delayedQuoteSummary(assetSupportMatrix())).toBeNull()
  })
})


describe('quoteColumnNotice — 「시세」 열이 없는 이유 (BACKLOG ①ᶜ)', () => {
  const realtimeRows = () => withQuoteSources(assetSupportMatrix(), [{
    asset_class: 'stock', state: 'realtime', text: 'KIS 실시간',
    source: 'kis_rest', needs_server_key: true, server_key_configured: true,
  }])

  it('서버를 못 불렀으면 조용히 넘어가지 않고, 모른다고 말한다', () => {
    const n = quoteColumnNotice('failed', withQuoteSources(assetSupportMatrix(), null))
    expect(n).toBeTruthy()
    expect(n!.tone).toBe('warn')
    expect(n!.text).toContain('불러오지 못했습니다')
    expect(n!.retry).toBe(true)
  })

  it('실패해도 값을 지어내지 않는다 — 「실시간」·「지연」 이라 단정하지 않는다', () => {
    const n = quoteColumnNotice('failed', withQuoteSources(assetSupportMatrix(), null))!
    expect(n.text).not.toMatch(/실시간입니다|지연됩니다|전일 종가로 돕니다/)
  })

  it('물어보는 중에는 기다리라고만 하고 다시 시도를 권하지 않는다', () => {
    const n = quoteColumnNotice('loading', assetSupportMatrix())!
    expect(n.tone).toBe('info')
    expect(n.retry).toBe(false)
  })

  it('열이 그려졌으면 덧붙이지 않는다 — 표가 스스로 말한다', () => {
    expect(quoteColumnNotice('ok', realtimeRows())).toBeNull()
  })

  it('서버가 답했지만 아는 자산군이 하나도 없으면 그 사실을 적는다', () => {
    const n = quoteColumnNotice('ok', withQuoteSources(assetSupportMatrix(), [{
      asset_class: 'no_such_asset', state: 'realtime', text: 'x',
      source: 'x', needs_server_key: false, server_key_configured: true,
    }]))
    expect(n).toBeTruthy()
    expect(n!.retry).toBe(true)
  })

  it('안내는 표의 판정을 건드리지 않는다 — 모의·실전 칸은 그대로다', () => {
    const base = assetSupportMatrix()
    quoteColumnNotice('failed', base)
    expect(assetSupportMatrix()).toEqual(base)
  })
})
