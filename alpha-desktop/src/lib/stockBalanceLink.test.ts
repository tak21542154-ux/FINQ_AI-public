import { describe, it, expect } from 'vitest'
import {
  hasStockBalanceRoute,
  stockBalanceTargets,
  stockStaleLinkNote,
  STOCK_STALE_LINK_HEAD,
  STOCK_STALE_LINK_WHAT_TO_DO,
  STOCK_SAID_LABEL,
} from './stockBalanceLink'

describe('hasStockBalanceRoute — 백엔드가 답하는 자산군만', () => {
  it('주식·해외주식·선물옵션은 이 라우트가 답한다', () => {
    expect(hasStockBalanceRoute('stock')).toBe(true)
    expect(hasStockBalanceRoute('us_stock')).toBe(true)
  })
  it('코인 갈래는 아니다 — 서버가 use_crypto_balance 로 되돌린다', () => {
    expect(hasStockBalanceRoute('crypto')).toBe(false)
    expect(hasStockBalanceRoute('spot')).toBe(false)
    expect(hasStockBalanceRoute('futures')).toBe(false)
  })
})

describe('stockBalanceTargets — 누구에게 묻는가', () => {
  const row = (o: Partial<Parameters<typeof stockBalanceTargets>[0][number]>) => ({
    backendId: 1, assetClass: 'stock' as const, brokerType: 'kiwoom', status: 'running', ...o,
  })

  it('가동 중인 주식 계좌에만 묻는다', () => {
    expect(stockBalanceTargets([row({})]).length).toBe(1)
  })
  it('중지·일시정지 계좌에는 묻지 않는다 — 서버가 not_running 을 줄 뿐이다', () => {
    expect(stockBalanceTargets([row({ status: 'stopped' })]).length).toBe(0)
    expect(stockBalanceTargets([row({ status: 'paused' })]).length).toBe(0)
  })
  it('백엔드 id 가 없으면 물을 자리가 없다', () => {
    expect(stockBalanceTargets([row({ backendId: null })]).length).toBe(0)
  })
  it('코인 계좌는 crypto-balance 갈래다 — 여기서 겹치지 않는다', () => {
    expect(stockBalanceTargets([row({ assetClass: 'crypto', brokerType: 'upbit' })]).length).toBe(0)
  })
  it('assetClass 가 비어 있으면 브로커에서 추론한다 (옛 행이 조용히 빠지지 않게)', () => {
    expect(stockBalanceTargets([row({ assetClass: undefined })]).length).toBe(1)
    expect(stockBalanceTargets([row({ assetClass: undefined, brokerType: 'upbit' })]).length).toBe(0)
  })
})

describe('stockStaleLinkNote — 이 금액이 지금 값인가', () => {
  const base = { isCoin: false, shownAsset: 1_000_000 }

  it('증권사가 잔고를 안 주면 「지금 값이 아니다」를 말한다', () => {
    const note = stockStaleLinkNote({ ...base, outcome: { kind: 'server', reason: 'error: TimeoutError' } })
    expect(note).toContain(STOCK_STALE_LINK_HEAD)
  })

  it('★예외 이름은 고객에게 안 보인다★ 증권사가 말한 것만 적는다', () => {
    const note = stockStaleLinkNote({
      ...base,
      outcome: { kind: 'server', reason: 'error: RuntimeError: EGW00123 기간이 만료된 token 입니다' },
    }) ?? ''
    expect(note).toContain(`${STOCK_SAID_LABEL}EGW00123 기간이 만료된 token 입니다`)
    expect(note).not.toContain('RuntimeError')
    expect(note).not.toContain('error:')
  })

  it('★꺼낼 원문이 없으면 사유 자리를 통째로 뺀다★ 「RuntimeError」만 남기지 않는다', () => {
    const note = stockStaleLinkNote({ ...base, outcome: { kind: 'server', reason: 'error: TimeoutError' } }) ?? ''
    expect(note).toBe(`${STOCK_STALE_LINK_HEAD} ${STOCK_STALE_LINK_WHAT_TO_DO}`)
    expect(note).not.toContain('TimeoutError')
  })

  it('폰과 같은 말로 세운다 — 같은 거절이 기기마다 다른 글자로 서면 안 된다', () => {
    expect(STOCK_SAID_LABEL).toBe('증권사가 알려 온 사유: ')
  })

  it('읽지 못한 잔고도 같은 갈래다', () => {
    expect(stockStaleLinkNote({ ...base, outcome: { kind: 'server', reason: 'unreadable_balance' } }))
      .toContain('unreadable_balance')
  })

  it('★중지된 계좌에는 경고를 달지 않는다★ 장애가 아니라 안 돌고 있는 것이다', () => {
    expect(stockStaleLinkNote({ ...base, outcome: { kind: 'server', reason: 'not_running' } })).toBeNull()
  })

  it('갈래가 다른 계좌(use_crypto_balance)에도 달지 않는다', () => {
    expect(stockStaleLinkNote({ ...base, outcome: { kind: 'server', reason: 'use_crypto_balance' } })).toBeNull()
  })

  it('정상(reason=null)이면 아무 말도 하지 않는다 — 화면이 종전과 같다', () => {
    expect(stockStaleLinkNote({ ...base, outcome: { kind: 'server', reason: null } })).toBeNull()
    expect(stockStaleLinkNote({ ...base, outcome: { kind: 'server', reason: '  ' } })).toBeNull()
  })

  it('아직 안 물어본 계좌도 침묵한다 — 못 물어본 것은 실패가 아니다', () => {
    expect(stockStaleLinkNote({ ...base, outcome: null })).toBeNull()
    expect(stockStaleLinkNote({ ...base })).toBeNull()
  })

  it('던져진 예외는 서버 사유를 지어내지 않는다 — 우리 서버에 못 물었다까지만', () => {
    const note = stockStaleLinkNote({ ...base, outcome: { kind: 'thrown' } })
    expect(note).toContain(STOCK_STALE_LINK_HEAD)
    expect(note).toContain('핀큐AI 서버')
    expect(note).not.toContain('error:')
  })

  it('칸에 금액이 없으면 이 갈래가 아니다 (그때는 instanceAssetNote 가 말한다)', () => {
    expect(stockStaleLinkNote({ ...base, shownAsset: 0, outcome: { kind: 'server', reason: 'error: X' } })).toBeNull()
  })

  it('코인 계좌는 이 함수가 답하지 않는다 — 판정을 두 벌로 만들지 않는다', () => {
    expect(stockStaleLinkNote({ ...base, isCoin: true, outcome: { kind: 'server', reason: 'error: X' } })).toBeNull()
  })

  it('주문이 막혔다고 넓혀 말하지 않는다', () => {
    const note = stockStaleLinkNote({ ...base, outcome: { kind: 'server', reason: 'error: X' } }) ?? ''
    expect(note).not.toContain('주문')
  })
})
