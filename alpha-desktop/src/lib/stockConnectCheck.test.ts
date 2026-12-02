import { describe, it, expect } from 'vitest'
import {
  canRecheckStockConnection,
  stockBalanceBranch,
  stockBalanceReadLine,
  recheckVerdictFromStockBalance,
  recheckVerdictFromStockBalanceError,
  STOCK_PERMISSION_NOTE,
  KR_DERIV_NO_ORDER_NOTE,
} from './stockConnectCheck'
import { canRecheckConnection } from './connectCheck'
import { NOT_LOGGED_IN_ACTION_TEXT } from './apiErrorText'
import { DEPOSIT_FIELD_UNNAMED_LABEL } from './depositFieldTrust'
import { STOCK_SAID_LABEL } from './stockBalanceLink'

describe('canRecheckStockConnection — 누를 수 있는 계좌', () => {
  it('가동 중인 국내주식 실계좌에는 버튼이 선다', () => {
    expect(canRecheckStockConnection({ assetClass: 'stock', brokerType: 'kiwoom', status: 'running' })).toBe(true)
    expect(canRecheckStockConnection({ assetClass: 'us_stock', brokerType: 'korea', status: 'running' })).toBe(true)
  })

  it('중지·일시정지 계좌에는 안 선다 — 서버가 not_running 을 줄 것이 이미 정해져 있다', () => {
    expect(canRecheckStockConnection({ assetClass: 'stock', brokerType: 'kiwoom', status: 'stopped' })).toBe(false)
    expect(canRecheckStockConnection({ assetClass: 'stock', brokerType: 'kiwoom', status: 'paused' })).toBe(false)
    expect(canRecheckStockConnection({ assetClass: 'stock', brokerType: 'kiwoom' })).toBe(false)
  })

  it('모의 계좌에는 안 선다 — MockBroker 가 답해도 「증권사에 연결된다」는 거짓이다', () => {
    expect(canRecheckStockConnection({ assetClass: 'stock', brokerType: 'kiwoom', isMock: true, status: 'running' })).toBe(false)
    expect(canRecheckStockConnection({ assetClass: 'stock', brokerType: 'mock', status: 'running' })).toBe(false)
  })

  it('코인 갈래는 이쪽이 아니다 — 한 행에 [연결 확인] 이 둘 서지 않는다', () => {
    for (const ac of ['crypto', 'spot', 'futures'] as const) {
      expect(canRecheckStockConnection({ assetClass: ac, brokerType: 'upbit', status: 'running' })).toBe(false)
      // 코인 쪽은 코인 판정이 받는다(둘 다 false 인 행은 버튼이 0픽셀).
      expect(canRecheckConnection(ac, false)).toBe(true)
    }
  })

  it('코인 실계좌와 주식 실계좌의 판정이 서로 겹치지 않는다', () => {
    const rows = [
      { assetClass: 'stock' as const, brokerType: 'kiwoom', status: 'running', isMock: false },
      { assetClass: 'crypto' as const, brokerType: 'upbit', status: 'running', isMock: false },
      { assetClass: 'kr_futures' as const, brokerType: 'korea', status: 'running', isMock: false },
    ]
    for (const r of rows) {
      const both = canRecheckStockConnection(r) && canRecheckConnection(r.assetClass, !!r.isMock)
      expect(both).toBe(false)
    }
  })
})

describe('stockBalanceBranch — 서버가 실제로 내는 사유만 가른다', () => {
  it('사유가 없으면 읽은 것이다', () => {
    expect(stockBalanceBranch({ reason: null })).toBe('ok')
    expect(stockBalanceBranch({ reason: '' })).toBe('ok')
  })
  it('알려진 사유는 제 갈래로 간다', () => {
    expect(stockBalanceBranch({ reason: 'not_running' })).toBe('not_running')
    expect(stockBalanceBranch({ reason: 'use_crypto_balance' })).toBe('other_route')
    expect(stockBalanceBranch({ reason: 'unreadable_balance' })).toBe('unreadable')
    expect(stockBalanceBranch({ reason: 'error: RuntimeError: EGW00123' })).toBe('failed')
  })
  it('응답이 없거나 모르는 사유는 지어내지 않는다', () => {
    expect(stockBalanceBranch(null)).toBe('no_response')
    expect(stockBalanceBranch(undefined)).toBe('no_response')
    expect(stockBalanceBranch({ reason: 'something_new' })).toBe('unknown')
  })
})

describe('stockBalanceReadLine — 서버가 준 숫자만 적는다', () => {
  it('현금·총평가를 그대로 적는다', () => {
    const line = stockBalanceReadLine({ available_cash: 1_234_567, total_asset: 9_800_000, reason: null })
    expect(line).toContain('현금 1,234,567원')
    expect(line).toContain('총 평가금액 9,800,000원')
  })

  it('숫자가 없으면 0 으로 넘겨짚지 않는다', () => {
    expect(stockBalanceReadLine({ reason: null })).toBe('증권사가 잔고를 돌려줬습니다.')
    expect(stockBalanceReadLine({ available_cash: null, total_asset: 'x', reason: null }))
      .toBe('증권사가 잔고를 돌려줬습니다.')
  })

  it('이름표를 못 받은 현금은 「현금」이라 부르지 않는다 — 매수 화면과 같은 라벨', () => {
    const line = stockBalanceReadLine({
      available_cash: 5_000_000,
      cash_field: null,
      cash_field_expected: true,
      reason: null,
    })
    expect(line).toContain(`${DEPOSIT_FIELD_UNNAMED_LABEL} 5,000,000원`)
    expect(line).not.toContain('현금 5,000,000원')
    expect(line.length).toBeGreaterThan(40) // 왜 그렇게 부르는지 한 줄이 뒤에 붙는다
  })

  it('이름표가 확인된 값은 종전대로 「현금」이다', () => {
    const line = stockBalanceReadLine({
      available_cash: 5_000_000,
      cash_field: '주문가능금액',
      cash_field_expected: true,
      reason: null,
    })
    expect(line).toContain('현금 5,000,000원')
    expect(line).not.toContain(DEPOSIT_FIELD_UNNAMED_LABEL)
  })
})

describe('recheckVerdictFromStockBalance — 고객에게 할 말', () => {
  it('읽었으면 verified 이고, 확인된 범위를 넓혀 말하지 않는다', () => {
    const v = recheckVerdictFromStockBalance({ available_cash: 100, total_asset: 100, reason: null }, 'stock')
    expect(v.kind).toBe('verified')
    expect(v.title).toBe('지금도 증권사에 연결됩니다.')
    expect(v.detail).toContain(STOCK_PERMISSION_NOTE)
    expect(v.detail).not.toContain(KR_DERIV_NO_ORDER_NOTE)
  })

  it('국내 선물·옵션은 잔고가 읽혀도 «주문은 안 나간다»를 숨기지 않는다', () => {
    for (const ac of ['kr_futures', 'kr_options'] as const) {
      const v = recheckVerdictFromStockBalance({ total_asset: 1, reason: null }, ac)
      expect(v.detail).toContain(KR_DERIV_NO_ORDER_NOTE)
    }
  })

  it('가동 중이 아니면 «장애» 로 말하지 않는다', () => {
    const v = recheckVerdictFromStockBalance({ reason: 'not_running' }, 'stock')
    expect(v.kind).toBe('unverified')
    expect(v.title).not.toContain('끊')
    expect(v.detail).toContain('[시작]')
  })

  it('조회 실패는 무엇을 고치면 되는지까지 적고, 증권사 원문을 예외 이름 없이 옮긴다', () => {
    const v = recheckVerdictFromStockBalance(
      { reason: 'error: RuntimeError: EGW00123 접근토큰이 만료되었습니다' },
      'stock',
    )
    expect(v.kind).toBe('unreachable')
    expect(v.detail).toContain('IP 허용')
    expect(v.detail).toContain('접근토큰이 만료되었습니다')
    expect(v.detail).not.toContain('RuntimeError')
  })

  it('원문이 없는 거절은 빈 「사유:」 를 만들지 않는다(§178)', () => {
    const v = recheckVerdictFromStockBalance({ reason: 'error: RuntimeError' }, 'stock')
    expect(v.detail).not.toContain('사유:')
  })

  it('못 물어본 것과 거절당한 것을 섞지 않는다 — 계좌를 탓하지 않는다', () => {
    const v = recheckVerdictFromStockBalance(null, 'stock')
    expect(v.kind).toBe('unreachable')
    expect(v.detail).toContain('계좌 설정은 그대로입니다')
    expect(v.detail).not.toContain('IP 허용')
  })

  it('어느 갈래든 «계좌를 바꿨다» 고 말하지 않는다', () => {
    const resps = [null, { reason: null }, { reason: 'not_running' }, { reason: 'use_crypto_balance' },
      { reason: 'unreadable_balance' }, { reason: 'error: RuntimeError: x' }, { reason: 'zzz' }]
    for (const r of resps) {
      const v = recheckVerdictFromStockBalance(r, 'stock')
      expect(v.detail).not.toContain('등록됐습니다')
      expect(v.detail).not.toContain('삭제')
    }
  })
})

describe('화면 배선 — 대시보드가 이 판정을 실제로 쓴다', () => {
  it('UnifiedDashboard 가 주식 갈래를 부른다', async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    const src = fs.readFileSync(
      path.resolve(__dirname, '../components/trading/UnifiedDashboard.tsx'),
      'utf-8',
    )
    // 이름이 스쳐 지나가는 것으로는 안 된다 — 실제로 «부르는» 자리를 센다.
    expect(src).toMatch(/canRecheckStockConnection\(\{/)
    expect(src).toMatch(/recheckVerdictFromStockBalance\(await getStockBalance\(/)
    // 판정이 없으면 버튼도 없다 — 주식 행의 버튼은 이 판정 뒤에만 선다.
    expect(src).toMatch(/handleRecheckStock\(inst\.id, inst\.backendId, inst\.name, ac\)/)
  })
})

describe('주식 확인이 예외로 끝난 회 — 서버가 적어 보낸 사유를 버리지 않는다 (ᵈʳᵛ-h⁴ᵐ¹ᵍ′¹)', () => {
  // `getStockBalance` 는 `apiFetch` 라 2xx 가 아닌 모든 응답을 이 꼴로 던진다.
  const thrown = (status: number, body: string) =>
    new Error(`/api/instances/7/stock-balance → ${status}: ${body}`)

  it('404 의 한국어를 앞에 세운다 — 종전에는 한 글자도 안 갔다', () => {
    const v = recheckVerdictFromStockBalanceError(
      thrown(404, JSON.stringify({ detail: '인스턴스를 찾을 수 없습니다.' })),
      'stock',
    )
    expect(v.kind).toBe('unreachable')
    expect(v.detail.startsWith('인스턴스를 찾을 수 없습니다.')).toBe(true)
    // 종전 문장은 한 글자도 안 바꾼 채 뒤에 남는다.
    expect(v.detail).toContain(recheckVerdictFromStockBalance(null, 'stock').detail)
    expect(v.title).toBe(recheckVerdictFromStockBalance(null, 'stock').title)
  })

  it('DB 가 죽은 회의 503 한국어도 그대로 간다 (`db_outage_text`)', () => {
    const said = '요청을 처리하지 못했습니다. 서버가 데이터베이스 작업을 끝내지 못했습니다.'
    const v = recheckVerdictFromStockBalanceError(thrown(503, JSON.stringify({ detail: said })))
    expect(v.detail.startsWith(said)).toBe(true)
    expect(v.detail).toContain(recheckVerdictFromStockBalance(null).detail)
  })

  // ★2026-09-24 조각 ᵈʳᵛ-h⁴ᵐ¹ᵍ′² — 바로 위 조각이 남긴 자리다★
  // 종전에는 사유를 앞에 세우고 뒤 문장을 그대로 두어서, 인증이 끊긴 회에
  // 「다시 로그인한 뒤 시도해 주세요. … 잠시 후 다시 확인해 주세요.」라는
  // **서로 반대인 두 문장**이 갔다. 기다려도 세션은 안 풀린다.
  it('★인증이 끊긴 401 에는 「잠시 후 다시」를 안 붙인다 — 기다려도 안 풀린다★', () => {
    const v = recheckVerdictFromStockBalanceError(
      thrown(401, JSON.stringify({ detail: '인증이 만료되었습니다. 다시 로그인해 주세요.' })),
    )
    expect(v.detail).toContain(NOT_LOGGED_IN_ACTION_TEXT)
    expect(v.detail).toContain('계좌 설정은 그대로입니다')
    expect(v.detail).not.toContain('잠시 후 다시')
    // 거래소·증권사에 물어보지도 못한 회라 「응답을 받지 못했습니다」라 말하지 않는다.
    expect(v.title).toBe('로그인이 필요해 확인하지 못했습니다.')
    expect(v.kind).toBe(recheckVerdictFromStockBalance(null).kind)
  })

  it('토큰이 아예 없어 403 으로 막힌 회도 같은 말이다 — PC 는 헤더를 안 붙인다', () => {
    const v = recheckVerdictFromStockBalanceError(
      thrown(403, JSON.stringify({ detail: 'Not authenticated' })),
    )
    expect(v.detail).toContain(NOT_LOGGED_IN_ACTION_TEXT)
    expect(v.detail).not.toContain('잠시 후 다시')
    // 영어 원문은 한 글자도 안 나간다.
    expect(v.detail).not.toContain('Not authenticated')
  })

  it('★증권사가 한 말이 아니다★ 서버 사유에 STOCK_SAID_LABEL 을 붙이지 않는다', () => {
    const v = recheckVerdictFromStockBalanceError(
      thrown(401, JSON.stringify({ detail: '인증이 만료되었습니다.' })),
    )
    expect(v.detail).not.toContain(STOCK_SAID_LABEL)
  })

  it('닿지 못한 회는 종전과 한 글자도 같다 — 지어내지 않는다(§178)', () => {
    const v = recheckVerdictFromStockBalanceError(new TypeError('Failed to fetch'), 'stock')
    expect(v).toEqual(recheckVerdictFromStockBalance(null, 'stock'))
  })

  it('본문이 빈 상태코드·앞단 HTML·타임아웃은 사유가 없다 — 종전 그대로', () => {
    const base = recheckVerdictFromStockBalance(null)
    expect(recheckVerdictFromStockBalanceError(thrown(500, ''))).toEqual(base)
    expect(recheckVerdictFromStockBalanceError(thrown(500, 'Internal Server Error'))).toEqual(base)
    expect(recheckVerdictFromStockBalanceError(
      thrown(502, '<html><head><title>502 Bad Gateway</title></head></html>'),
    )).toEqual(base)
    expect(recheckVerdictFromStockBalanceError(
      new Error('서버가 응답하지 않습니다(140초 대기). 잠시 후 다시 시도해 주세요.'),
    )).toEqual(base)
  })

  it('자산군 꼬리(국내 파생 안내)는 예외 갈래에서도 그대로 붙는다', () => {
    const v = recheckVerdictFromStockBalanceError(
      thrown(404, JSON.stringify({ detail: '인스턴스를 찾을 수 없습니다.' })),
      'kr_futures',
    )
    expect(v.detail).toContain(recheckVerdictFromStockBalance(null, 'kr_futures').detail)
  })

  it('[연결 확인] 이 `catch {` 로 예외를 버리지 않는다 — 부르는 자리를 못 박는다', async () => {
    const fs = await import('node:fs')
    const path = await import('node:path')
    const src = fs.readFileSync(
      path.resolve(__dirname, '../components/trading/UnifiedDashboard.tsx'),
      'utf-8',
    )
    expect(src).toMatch(/recheckVerdictFromStockBalanceError\(e, assetClass\)/)
  })
})
