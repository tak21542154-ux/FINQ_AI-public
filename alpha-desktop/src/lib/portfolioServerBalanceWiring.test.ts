// Q-180 잔여 — PC 「잔고」 탭이 서버 경로 계좌에서 그 계좌의 보유를 그리는가.
//
// 이 결함은 화면 분기 하나에서 났다: 잔고 탭이 **키움 브리지** `positions` 만 봤기 때문에
// 서버 경로(KIS·모의) 계좌를 골라도 브리지가 로그인한 **다른 계좌**의 잔고가 그려지거나,
// 브리지가 안 떠 있으면 「키움 브리지 연결을 확인해주세요」라는 거짓 안내가 나갔다(§178).
// 순수 함수는 `serverStockBalance.test.ts` 가 덮고, 여기서는 **배선**을 소스로 못박는다.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const src = readFileSync(
  join(__dirname, '..', 'components', 'trading', 'PortfolioPanel.tsx'),
  'utf8',
)

describe('PortfolioPanel 잔고 탭 — 서버 경로 배선', () => {
  it('주문이 나가는 길과 같은 판정으로 서버 경로를 가른다', () => {
    expect(src).toContain('const serverBalanceEligible')
    expect(src).toContain("pickOrderRoute(activeInstance) === 'server'")
  })

  it('그 계좌의 잔고를 직접 묻는다(브리지 positions 를 쓰지 않는다)', () => {
    expect(src).toContain('useServerPortfolio(activeInstance?.backendId, serverBalanceEligible)')
    expect(src).toContain('serverBalanceSummaryState(')
    expect(src).toContain('balanceRows.map(')
  })

  it('서버 경로에는 브리지 전용 고지를 그리지 않는다', () => {
    expect(src).toContain('!serverBalanceEligible && balanceServerKindNote')
    expect(src).toContain('!serverBalanceEligible && accountScopeNote')
    expect(src).toContain('serverAccountNote')
  })

  it('수익률 불가 안내도 계좌 종류에 맞게 고른다', () => {
    expect(src).toContain('serverBalanceEligible ? SERVER_ACCOUNT_RATE_UNAVAILABLE_NOTE')
  })
})
