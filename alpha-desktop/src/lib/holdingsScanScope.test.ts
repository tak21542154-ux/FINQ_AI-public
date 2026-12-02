import { describe, it, expect } from 'vitest'
import {
  mergeHoldingScope, holdingScopeBreakdown, HOLDING_SOURCE_LABEL, paperHoldingsGapNotice,
  liveHoldingsUnreadReason, liveHoldingsGapNotice,
  bothHoldingsUnreadScanFail,
  liveHoldingsScanState, liveHoldingsStaleNotice, liveHoldingsStaleScopeNote,
  liveHoldingsClosedNotice, liveHoldingsClosedScopeNote,
  liveHoldingSourceWord, holdingSourceLabel, isLiveMoneyBadge,
  bridgeMockHoldings, bridgeMockScopeNote, bridgeMockScanNotice,
  unscannedKiwoomAccounts, bridgeOtherAccountHoldings,
  bridgeOtherAccountScopeNote, bridgeOtherAccountScanNotice,
  unreadLiveAccounts, unreadLiveScopeNote, unreadLiveScanNotice,
  canClaimNoHoldingsAnywhere,
  liveAccountsUnknownNote,
  liveAccountsUnknownScanNotice,
} from './holdingsScanScope'
import {
  balanceUnloadedActionNote, balanceUnloadedNote, MARKET_CLOSED_ACTION,
} from './balanceSummaryState'
import type { HoldingSymbol } from '../components/condition/conditionApi'
import type { Position } from '../types'

const paper = (code: string, market = 'stock'): HoldingSymbol => ({
  code, market, label: '국내주식', qty: 10, short: false,
})
const pos = (code: string, name: string, quantity = 10): Position => ({
  code, name, quantity, avgPrice: 1000, currentPrice: 1100, profit: 1000, profitRate: 10,
})
const nameOf = (code: string) => ({ '005930': '삼성전자' }[code] ?? code)

describe('mergeHoldingScope — 모의 보유와 실계좌 보유를 합치되 섞지 않는다', () => {
  it('브리지 미연결(실계좌 0)이면 모의 보유만 나온다 — 기존 동작 그대로', () => {
    const m = mergeHoldingScope([paper('005930'), paper('KRW-BTC', 'crypto')], [], nameOf)
    expect(m.symbols.map((s) => s.code)).toEqual(['005930', 'KRW-BTC'])
    expect(m.symbols.every((s) => s.source === 'paper')).toBe(true)
    expect(m.liveCount).toBe(0)
    expect(m.liveUnsupported).toEqual([])
  })

  it('모의 보유가 없어도 실계좌 보유만으로 스캔할 수 있다 (이게 열린 길이다)', () => {
    const m = mergeHoldingScope([], [pos('000660', 'SK하이닉스')], nameOf)
    expect(m.symbols).toEqual([{ code: '000660', name: 'SK하이닉스', source: 'live' }])
    expect(m.paperCount).toBe(0)
    expect(m.liveCount).toBe(1)
  })

  it('양쪽에서 들고 있는 종목은 한 번만 보내고 보유처는 both 가 된다', () => {
    const m = mergeHoldingScope([paper('005930')], [pos('005930', '삼성전자')], nameOf)
    expect(m.symbols).toHaveLength(1)
    expect(m.symbols[0].source).toBe('both')
    expect(m.sourceByCode['005930']).toBe('both')
    expect(HOLDING_SOURCE_LABEL.both).toBe('모의·실계좌')
    // 합치기 전 원본 수는 각각 유지된다 — 안내 문구가 계좌별로 말해야 한다.
    expect(m.paperCount).toBe(1)
    expect(m.liveCount).toBe(1)
  })

  it('실계좌 종목명이 있으면 코드표보다 증권사 실명을 쓴다', () => {
    const m = mergeHoldingScope([paper('000660')], [pos('000660', 'SK하이닉스')], nameOf)
    expect(m.symbols[0].name).toBe('SK하이닉스')
  })

  it('수량 0 잔고는 보유가 아니다 — 청산된 종목을 훑지 않는다', () => {
    const m = mergeHoldingScope([], [pos('005930', '삼성전자', 0)], nameOf)
    expect(m.symbols).toEqual([])
    expect(m.liveCount).toBe(0)
  })

  it('국내주식 코드가 아닌 실계좌 보유는 조용히 빼지 않고 사유와 함께 낸다 (§178)', () => {
    const m = mergeHoldingScope([], [pos('101S3000', 'KOSPI200 선물')], nameOf)
    expect(m.symbols).toEqual([])
    expect(m.liveUnsupported).toEqual([
      { code: '101S3000', name: 'KOSPI200 선물', reason: expect.stringContaining('일봉 소스') },
    ])
  })

  it('안내 문구는 있는 계좌만 말한다', () => {
    expect(holdingScopeBreakdown(mergeHoldingScope([paper('005930')], [], nameOf))).toBe('모의 1종목')
    expect(holdingScopeBreakdown(mergeHoldingScope([], [pos('000660', 'SK하이닉스')], nameOf)))
      .toBe('실계좌 1종목')
    expect(holdingScopeBreakdown(mergeHoldingScope([paper('005930')], [pos('000660', 'SK하이닉스')], nameOf)))
      .toBe('모의 1종목 · 실계좌 1종목')
  })
})

describe('paperHoldingsGapNotice — 모의 보유가 빠진 스캔을 결과칸에 남긴다 (§178)', () => {
  it('«안 걸린 것»과 «못 훑은 것»을 갈라 말한다', () => {
    const n = paperHoldingsGapNotice('서버가 응답하지 않습니다', 3)
    expect(n.title).toContain('빠졌습니다')
    expect(n.detail).toContain('실계좌 보유 3종목만 훑었습니다')
    expect(n.detail).toContain('안 걸린 것이 아니라')
  })

  it('사유를 서버 문장 그대로 싣는다 — 우리가 지어내지 않는다', () => {
    expect(paperHoldingsGapNotice('로그인 상태가 아닙니다', 2).detail)
      .toContain('로그인 상태가 아닙니다')
  })

  it('실계좌 보유 수를 모르면 수를 지어내지 않는다', () => {
    const n = paperHoldingsGapNotice('서버가 응답하지 않습니다', 0)
    expect(n.detail).toContain('실계좌 보유만 훑었습니다')
    expect(n.detail).not.toContain('0종목')
  })

  it('사유가 비어 있어도 문장이 «—» 로 끊기지 않는다', () => {
    const n = paperHoldingsGapNotice('   ', 1)
    expect(n.detail).not.toContain('—')
    expect(n.detail.endsWith('.')).toBe(true)
  })
})

// ── 실계좌 보유를 못 읽은 갈래 — 빈 배열이 «보유 0» 인지 «못 읽음» 인지 ────────
describe('liveHoldingsUnreadReason', () => {
  const base = { hasLiveStockAccount: true, reason: null, positionsLoaded: true } as const

  it('키움 실계좌가 없는 고객에게는 아무 말도 하지 않는다', () => {
    expect(liveHoldingsUnreadReason({
      ...base, hasLiveStockAccount: false, reason: 'bridge_down', positionsLoaded: false,
    })).toBeNull()
  })

  it('브리지가 안 떠 있으면 그 사유를 낸다', () => {
    expect(liveHoldingsUnreadReason({ ...base, reason: 'bridge_down', positionsLoaded: false }))
      .toBe(balanceUnloadedNote('bridge_down'))
  })

  it('키움 로그인 전·잔고 응답 대기도 «못 읽음» 이다', () => {
    expect(liveHoldingsUnreadReason({ ...base, reason: 'not_connected' }))
      .toBe(balanceUnloadedNote('not_connected'))
    expect(liveHoldingsUnreadReason({ ...base, reason: 'no_data' }))
      .toBe(balanceUnloadedNote('no_data'))
  })

  it('예수금 칸만 빠진 회는 보유를 읽은 것이므로 침묵한다', () => {
    expect(liveHoldingsUnreadReason({ ...base, reason: 'deposit_missing' })).toBeNull()
  })

  it('사정을 모르는데 이미 한 번 읽었으면 침묵한다', () => {
    expect(liveHoldingsUnreadReason({ ...base, reason: null, positionsLoaded: true })).toBeNull()
  })

  it('한 번도 못 받았고 사정도 모르면 아는 만큼만 말한다', () => {
    expect(liveHoldingsUnreadReason({ ...base, reason: null, positionsLoaded: false }))
      .toBe(balanceUnloadedNote(null))
  })

  it('문장을 새로 짓지 않는다 — 잔고 탭과 같은 한 벌', () => {
    for (const r of ['bridge_down', 'not_connected', 'no_data'] as const) {
      expect(liveHoldingsUnreadReason({ ...base, reason: r, positionsLoaded: false }))
        .toBe(balanceUnloadedNote(r))
    }
  })
})

describe('liveHoldingsGapNotice', () => {
  it('«안 걸림» 과 «못 훑음» 을 갈라 적는다', () => {
    const n = liveHoldingsGapNotice(balanceUnloadedNote('bridge_down'), 3)
    expect(n.title).toContain('실계좌 보유가 이번 스캔에서 빠졌습니다')
    expect(n.detail).toContain('모의투자 보유 3종목만 훑었습니다')
    expect(n.detail).toContain('안 걸린 것이 아니라')
    expect(n.detail).toContain(balanceUnloadedNote('bridge_down'))
  })

  it('모의 보유 수를 모르면 수를 지어내지 않는다', () => {
    const n = liveHoldingsGapNotice('브리지가 응답하지 않습니다', 0)
    expect(n.detail).toContain('모의투자 보유만 훑었습니다')
    expect(n.detail).not.toContain('0종목')
  })

  it('사유가 비어 있어도 문장이 «—» 로 끊기지 않는다', () => {
    const n = liveHoldingsGapNotice('   ', 1)
    expect(n.detail).not.toContain('—')
    expect(n.detail.endsWith('.')).toBe(true)
  })

  it('모의 갈래와 뒤바뀌지 않는다 — 두 문장이 서로 다른 계좌를 가리킨다', () => {
    const live = liveHoldingsGapNotice('사유', 2)
    const paperGap = paperHoldingsGapNotice('사유', 2)
    expect(live.title).not.toBe(paperGap.title)
    expect(live.detail).toContain('실계좌 보유는')
    expect(paperGap.detail).toContain('모의 보유는')
  })
})

describe('liveHoldingsScanState — «못 읽었다» 와 «옛 것으로 훑었다» 를 가른다', () => {
  it('사유가 없으면 지금 읽고 있는 회다', () => {
    expect(liveHoldingsScanState(null, 0)).toBe('ok')
    expect(liveHoldingsScanState(null, 5)).toBe('ok')
  })

  it('훑을 실계좌 보유가 하나도 없으면 «빠졌다» 갈래다', () => {
    expect(liveHoldingsScanState('사유', 0)).toBe('unread')
  })

  it('옛 보유가 남아 스캔에 실렸으면 «지금 것이 아니다» 갈래다', () => {
    expect(liveHoldingsScanState('사유', 1)).toBe('stale')
  })
})

describe('liveHoldingsScanState — 장 마감 갈래 (조각 ⓐ-3…⁵ᵉ′¹ᵃ²²²²¹ᵃ)', () => {
  it('마감 표식이 있고 훑은 실계좌 보유가 있으면 «장중 마지막으로 읽은 것» 갈래다', () => {
    expect(liveHoldingsScanState(null, 3, true)).toBe('closed')
  })

  it('★훑을 실계좌 보유가 0이면 마감을 말하지 않는다★ 그건 정말로 보유가 없는 것이다', () => {
    expect(liveHoldingsScanState(null, 0, true)).toBe('ok')
  })

  it('★옛 브리지(null)를 «장중» 으로 단정하지 않는다★ 표식이 없으면 종전 그대로다', () => {
    expect(liveHoldingsScanState(null, 3, null)).toBe('ok')
    expect(liveHoldingsScanState(null, 3)).toBe('ok')
  })

  it('장중이면 종전 그대로다', () => {
    expect(liveHoldingsScanState(null, 3, false)).toBe('ok')
  })

  it('★못 읽는 회가 먼저다★ 마감 표식이 남아 있어도 사유가 있으면 그 말을 한다', () => {
    // 마감 표식은 «마지막으로 성공한 응답» 의 것이라 브리지가 끊긴 뒤에도 true 로 남는다.
    // 그때 고객이 할 일은 「다음 장을 기다리기」가 아니라 「연결 확인」이다.
    expect(liveHoldingsScanState('사유', 3, true)).toBe('stale')
    expect(liveHoldingsScanState('사유', 0, true)).toBe('unread')
  })
})

describe('liveHoldingsClosedNotice / ScopeNote — 마감 뒤에는 시각을 말하지 않는다', () => {
  it('훑은 실계좌 종목 수를 적는다', () => {
    expect(liveHoldingsClosedNotice(4).detail).toContain('실계좌 보유 4종목')
    expect(liveHoldingsClosedScopeNote(4)).toContain('실계좌 보유 4종목')
  })

  it('★시각을 찍지 않는다★ 마감 뒤에도 setPositions 가 매초 돌아 기준시각이 갱신된다', () => {
    for (const t of [liveHoldingsClosedNotice(4).detail, liveHoldingsClosedScopeNote(4)]) {
      expect(t).not.toMatch(/\d{1,2}:\d{2}/)
      expect(t).not.toContain('기준')
    }
  })

  it('★빠졌다고 하지 않는다★ 실제로 훑었다 — 「빠졌다」갈래와 섞이면 안 된다', () => {
    const n = liveHoldingsClosedNotice(4)
    expect(n.title).not.toContain('빠졌습니다')
    expect(n.detail).not.toContain('빠졌습니다')
    expect(liveHoldingsClosedScopeNote(4)).not.toContain('빠졌습니다')
  })

  it('★「이 결과가 틀렸다」·「주문이 막혔다」로 넓히지 않는다★', () => {
    for (const t of [liveHoldingsClosedNotice(4).detail, liveHoldingsClosedScopeNote(4)]) {
      expect(t).not.toContain('틀렸')
      expect(t).not.toContain('주문')
    }
  })

  it('조치 문구는 잔고 탭과 한 벌이다 — 두 벌로 두면 같은 사정이 다른 말이 된다', () => {
    expect(liveHoldingsClosedNotice(4).detail).toContain(MARKET_CLOSED_ACTION)
    expect(liveHoldingsClosedScopeNote(4)).toContain(MARKET_CLOSED_ACTION)
  })

  it('★못 읽은 회의 문구를 재활용하지 않는다★ 여기는 연결이 멀쩡한 회다', () => {
    expect(liveHoldingsClosedNotice(4).detail).not.toContain('다시 읽지 못')
    expect(liveHoldingsClosedScopeNote(4)).not.toContain('다시 읽지 못')
  })

  it('무엇이 반영 안 됐을 수 있는지를 적는다 — 시간외거래·다른 경로', () => {
    expect(liveHoldingsClosedNotice(4).detail).toContain('시간외거래')
  })
})

describe('liveHoldingsStaleNotice — 값을 지우지 않고 언제 기준인지 말한다', () => {
  const at = new Date(2026, 8, 9, 9, 5).getTime()

  it('훑은 실계좌 종목 수와 기준 시각을 함께 적는다', () => {
    const n = liveHoldingsStaleNotice('bridge_down', 4, at)
    expect(n.detail).toContain('실계좌 보유 4종목')
    expect(n.detail).toContain('09:05 기준')
  })

  it('★빠졌다고 말하지 않는다★ 실제로 훑었다 — 두 번 거짓이던 자리다', () => {
    const n = liveHoldingsStaleNotice('bridge_down', 4, at)
    expect(n.title).not.toContain('빠졌습니다')
    expect(n.detail).not.toContain('빠졌습니다')
    expect(n.detail).not.toContain('훑지 못했습니다')
    expect(n.detail).not.toContain('모의투자 보유만')
  })

  it('«빠졌다» 갈래와 제목이 다르다 — 두 문장이 서로 다른 사정을 가리킨다', () => {
    expect(liveHoldingsStaleNotice('bridge_down', 4, at).title)
      .not.toBe(liveHoldingsGapNotice(balanceUnloadedNote('bridge_down'), 4).title)
  })

  it('시각을 모르면 지어내지 않는다', () => {
    const n = liveHoldingsStaleNotice('bridge_down', 2, null)
    expect(n.detail).toContain('마지막으로 읽은')
    expect(n.detail).not.toMatch(/\d\d:\d\d/)
  })

  it('조치 문구를 새로 짓지 않는다 — 잔고 탭의 뒤 토막 그대로', () => {
    for (const r of ['bridge_down', 'not_connected', 'no_data'] as const) {
      expect(liveHoldingsStaleNotice(r, 1, at).detail).toContain(balanceUnloadedActionNote(r))
    }
    expect(liveHoldingsStaleNotice(null, 1, at).detail).toContain(balanceUnloadedActionNote(null))
  })

  it('★진단을 두 번 말하지 않는다★ 앞 토막(「잔고를 아직 읽지 못했습니다」)은 안 붙인다', () => {
    expect(liveHoldingsStaleNotice('bridge_down', 1, at).detail)
      .not.toContain('잔고를 아직 읽지 못했습니다')
  })

  it('★넓혀 말하지 않는다★ 주문이 막혔다거나 결과가 틀렸다고 하지 않는다', () => {
    const d = liveHoldingsStaleNotice('bridge_down', 3, at).detail
    expect(d).not.toContain('주문')
    expect(d).not.toContain('틀렸')
  })
})

describe('liveHoldingsStaleScopeNote — 칩 아래 한 줄', () => {
  const at = new Date(2026, 8, 9, 14, 30).getTime()

  it('훑을 수 있는 종목 수와 기준 시각을 적는다', () => {
    const s = liveHoldingsStaleScopeNote('not_connected', 7, at)
    expect(s).toContain('실계좌 보유 7종목')
    expect(s).toContain('14:30 기준')
    expect(s).toContain(balanceUnloadedActionNote('not_connected'))
  })

  it('★「모의만 훑을 수 있습니다」로 읽히지 않는다★', () => {
    expect(liveHoldingsStaleScopeNote('bridge_down', 7, at)).not.toContain('모의')
  })

  it('결과칸 문장을 그대로 되풀이하지 않는다', () => {
    expect(liveHoldingsStaleScopeNote('bridge_down', 7, at))
      .not.toBe(liveHoldingsStaleNotice('bridge_down', 7, at).detail)
  })
})


// ── 브리지가 모의투자 서버에 로그인해 있는 회(조각 ᵃ²′) ─────────────────────

describe('liveHoldingSourceWord — 브리지 보유를 뭐라 부르나', () => {
  it("모의투자 서버면 '실계좌' 라 부르지 않는다", () => {
    expect(liveHoldingSourceWord('mock')).toBe('키움 모의투자')
    expect(liveHoldingSourceWord('mock')).not.toContain('실계좌')
  })

  it('★모르면 종전 그대로다★ — 실서버와 못 읽음이 같은 값이라 모의라고 부르지 않는다', () => {
    expect(liveHoldingSourceWord(null)).toBe('실계좌')
    expect(liveHoldingSourceWord('real')).toBe('실계좌')
  })
})

describe('holdingScopeBreakdown — 서버 종류를 반영한다', () => {
  const m = mergeHoldingScope([paper('005930')], [pos('000660', 'SK하이닉스')], nameOf)

  it('모의투자 서버면 「실계좌 N종목」이라 세지 않는다', () => {
    const s = holdingScopeBreakdown(m, 'mock')
    expect(s).toBe('모의 1종목 · 키움 모의투자 1종목')
  })

  it('실서버·모름이면 한 글자도 안 바뀐다(기존 호출부 그대로)', () => {
    expect(holdingScopeBreakdown(m)).toBe('모의 1종목 · 실계좌 1종목')
    expect(holdingScopeBreakdown(m, 'real')).toBe(holdingScopeBreakdown(m))
    expect(holdingScopeBreakdown(m, null)).toBe(holdingScopeBreakdown(m))
  })
})

describe('holdingSourceLabel — 결과 행 뱃지', () => {
  it('실서버·모름은 기존 뱃지 그대로다', () => {
    for (const kind of ['real', null] as const) {
      expect(holdingSourceLabel('paper', kind)).toBe(HOLDING_SOURCE_LABEL.paper)
      expect(holdingSourceLabel('live', kind)).toBe(HOLDING_SOURCE_LABEL.live)
      expect(holdingSourceLabel('both', kind)).toBe(HOLDING_SOURCE_LABEL.both)
    }
  })

  it('모의투자 서버면 「실계좌」 뱃지를 달지 않는다', () => {
    expect(holdingSourceLabel('live', 'mock')).not.toContain('실계좌')
    expect(holdingSourceLabel('both', 'mock')).not.toContain('실계좌')
    expect(holdingSourceLabel('live', 'mock')).toContain('모의')
    expect(holdingSourceLabel('both', 'mock')).toContain('모의')
  })

  it('모의투자 서버라도 앱 모의 보유 뱃지는 그대로다', () => {
    expect(holdingSourceLabel('paper', 'mock')).toBe(HOLDING_SOURCE_LABEL.paper)
  })
})

describe('isLiveMoneyBadge — 빨간 뱃지를 줄 근거', () => {
  it('모의투자 서버면 실계좌 색을 주지 않는다', () => {
    expect(isLiveMoneyBadge('live', 'mock')).toBe(false)
    expect(isLiveMoneyBadge('both', 'mock')).toBe(false)
  })

  it('실서버·모름은 종전대로 실계좌 색이다', () => {
    expect(isLiveMoneyBadge('live', 'real')).toBe(true)
    expect(isLiveMoneyBadge('both', null)).toBe(true)
  })

  it('앱 모의 보유는 어느 서버에서도 실계좌 색이 아니다', () => {
    expect(isLiveMoneyBadge('paper', 'real')).toBe(false)
    expect(isLiveMoneyBadge('paper', 'mock')).toBe(false)
  })
})

describe('bridgeMockHoldings — 말해야 하는 회인가', () => {
  it('모의투자 서버이고 훑은 보유가 있을 때만 말한다', () => {
    expect(bridgeMockHoldings('mock', 3)).toBe(true)
  })

  it('★훑은 것이 없으면 말하지 않는다★ 이 고지는 그 보유에 대한 말이다', () => {
    expect(bridgeMockHoldings('mock', 0)).toBe(false)
  })

  it('실서버·모름이면 아무 말도 하지 않는다', () => {
    expect(bridgeMockHoldings('real', 3)).toBe(false)
    expect(bridgeMockHoldings(null, 3)).toBe(false)
  })
})

describe('bridgeMockScopeNote / bridgeMockScanNotice — 문구', () => {
  it('실계좌가 아니라는 사실과 종목 수를 적는다', () => {
    const s = bridgeMockScopeNote(4, false)
    expect(s).toContain('키움 모의투자 서버')
    expect(s).toContain('4종목')
    expect(s).toContain('실계좌 보유가 아닙니다')
  })

  it('★브리지가 끊긴 회는 「지금」이라 단언하지 않는다★', () => {
    const now = bridgeMockScopeNote(4, false)
    const stale = bridgeMockScopeNote(4, true)
    expect(now).toContain('지금 브리지는')
    expect(stale).not.toContain('지금 브리지는')
    expect(stale).toContain('마지막으로 확인했을 때')
    expect(stale).toContain('서버가 바뀌었는지 알 수 없습니다')
  })

  it('결과칸 고지는 다른 갈래와 같은 꼴이고, 칩 줄을 그대로 되풀이하지 않는다', () => {
    const n = bridgeMockScanNotice(4, false)
    expect(n.title).toContain('실계좌가 아니라')
    expect(n.detail).toContain('4종목')
    expect(n.detail).toContain('실제 돈이 들어간 보유가 아닙니다')
    expect(n.detail).not.toBe(bridgeMockScopeNote(4, false))
  })

  it('끊긴 회의 결과칸도 현재형으로 단언하지 않는다', () => {
    const n = bridgeMockScanNotice(2, true)
    expect(n.detail).toContain('마지막으로 로그인해 있던')
    expect(n.detail).toContain('서버가 바뀌었는지 알 수 없습니다')
  })
})

// ── 조각 ᵃ²′² — 브리지는 키움 계좌 «하나» 에만 로그인한다 ──────────────────────
//
// 근거(실측): `bridge_server.py:332~337` 이 `GetLoginInfo("ACCNO")` 를 `;` 로 갈라
// `accounts` 에 담고, 그 중 `PREFERRED_ACCOUNT` 또는 `accounts[0]` 하나만 쓴다.
// `/balance` 가 주는 보유는 그 한 계좌 몫인데 화면은 「지금 들고 있는 N종목」이라 불렀다.
describe('unscannedKiwoomAccounts — 훑지 않은 계좌 세기', () => {
  it('계좌가 둘이면 로그인한 것 말고 하나가 남는다', () => {
    expect(unscannedKiwoomAccounts(['8012345611', '8012345622'], '8012345611')).toBe(1)
  })

  it('★목록을 못 읽었으면 0 — 「하나뿐」과 「모른다」는 다른 말이다(§178)★', () => {
    expect(unscannedKiwoomAccounts(null, '8012345611')).toBe(0)
    expect(bridgeOtherAccountHoldings(null, '8012345611')).toBe(false)
  })

  it('로그인한 계좌번호를 모르면 0 — 무엇이 빠졌는지 셀 근거가 없다', () => {
    expect(unscannedKiwoomAccounts(['8012345611', '8012345622'], null)).toBe(0)
  })

  it('계좌가 하나뿐이면 0 — 종전 화면이 한 글자도 안 바뀐다', () => {
    expect(unscannedKiwoomAccounts(['8012345611'], '8012345611')).toBe(0)
    expect(bridgeOtherAccountHoldings(['8012345611'], '8012345611')).toBe(false)
  })

  it('하이픈 표기가 섞여도 같은 계좌를 둘로 세지 않는다', () => {
    expect(unscannedKiwoomAccounts(['8012345611', '80123456-11'], '8012345611')).toBe(0)
    expect(unscannedKiwoomAccounts(['80123456-11', '8012345622'], '8012345611')).toBe(1)
  })

  it('로그인 전(빈 목록)에는 아무 말도 하지 않는다', () => {
    expect(unscannedKiwoomAccounts([], '8012345611')).toBe(0)
  })

  it('계좌가 셋이면 둘이 남는다', () => {
    expect(unscannedKiwoomAccounts(['1', '8012345611', '8012345622', '8012345633'], '8012345611'))
      .toBe(2)  // '1' 은 계좌번호로 보기엔 너무 짧다 — 세지 않는다
  })
})

describe('bridgeOtherAccountScopeNote / ScanNotice', () => {
  it('전체 계좌 수와 빠진 계좌 수를 함께 적는다', () => {
    const s = bridgeOtherAccountScopeNote(2, '8012345611', false)
    expect(s).toContain('키움 계좌가 3개')
    expect(s).toContain('8012345611')
    expect(s).toContain('나머지 2개')
  })

  it('★브리지가 끊긴 회는 「지금」이라 단언하지 않는다★', () => {
    expect(bridgeOtherAccountScopeNote(1, '8012345611', true)).toContain('마지막으로 확인했을 때')
    expect(bridgeOtherAccountScanNotice(1, '8012345611', true).detail).toContain('마지막으로')
  })

  it('계좌번호를 모르면 번호를 지어내지 않는다(§178)', () => {
    const s = bridgeOtherAccountScopeNote(1, null, false)
    expect(s).toContain('나머지 1개')
    expect(s).not.toContain('null')
    expect(s).not.toContain('undefined')
  })

  it('★결과칸은 「안 걸렸다」와 「안 봤다」를 갈라 적는다★', () => {
    const n = bridgeOtherAccountScanNotice(1, '8012345611', false)
    expect(n.title).toContain('하나만 훑었습니다')
    expect(n.detail).toContain('아예 보지 않았다는 뜻')
    expect(n.detail).not.toBe(bridgeOtherAccountScopeNote(1, '8012345611', false))
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// 이 화면이 «읽을 길 자체가 없는» 실계좌
//
// ★잰 것★ 이 화면의 실계좌 보유는 키움 HTS 브리지 한 곳에서만 온다. 키움이 아닌
//   실계좌(한국투자·업비트…)를 쓰는 고객에게 「모의투자·실계좌 모두 보유종목이
//   없습니다」는 세어 본 적 없는 것을 단언하는 말이다(§178).
// ─────────────────────────────────────────────────────────────────────────────

describe('unreadLiveAccounts — 이 화면이 보유를 읽지 못하는 실계좌', () => {
  const inst = (over: Record<string, unknown>) => ({
    id: '1', name: '한투 실계좌', brokerType: 'korea', brokerName: '한국투자증권', isMock: false,
    ...over,
  })

  it('키움이 아닌 실계좌를 집는다', () => {
    const rows = unreadLiveAccounts([inst({})])
    expect(rows).toHaveLength(1)
    expect(rows[0].name).toBe('한투 실계좌')
  })

  it('키움 실계좌는 세지 않는다 — 브리지가 읽고, 못 읽는 회는 다른 줄이 말한다', () => {
    expect(unreadLiveAccounts([inst({ brokerType: 'kiwoom' })])).toHaveLength(0)
  })

  it('모의 계좌는 세지 않는다', () => {
    expect(unreadLiveAccounts([inst({ isMock: true })])).toHaveLength(0)
  })

  it('★실계좌인지 모르면 세지 않는다(§178)★ 없는 걱정을 만들지 않는다', () => {
    expect(unreadLiveAccounts([inst({ isMock: null })])).toHaveLength(0)
    expect(unreadLiveAccounts([inst({ isMock: undefined })])).toHaveLength(0)
  })

  it('★목록을 아직 못 읽었으면 아무 말도 하지 않는다★', () => {
    expect(unreadLiveAccounts(null)).toHaveLength(0)
    expect(unreadLiveAccounts(undefined)).toHaveLength(0)
  })

  it('이름이 없으면 지어내지 않고 증권사 이름·번호로 부른다', () => {
    expect(unreadLiveAccounts([inst({ name: '  ' })])[0].name).toBe('한국투자증권')
    expect(unreadLiveAccounts([inst({ name: '', brokerName: '' })])[0].name).toBe('계좌 #1')
  })
})

describe('canClaimNoHoldingsAnywhere — 「어느 쪽에도 없다」고 말해도 되는가', () => {
  it('읽지 못한 실계좌가 하나라도 있으면 그 말은 거짓이다', () => {
    expect(canClaimNoHoldingsAnywhere([])).toBe(true)
    expect(canClaimNoHoldingsAnywhere([{ id: '1', name: '한투 실계좌' }])).toBe(false)
  })

  it('★계좌 목록을 못 읽은 회에는 「없다」고 말할 수 없다★ 빈 배열이 근거가 못 된다', () => {
    // 부팅 직후·조회 실패 뒤 스토어의 `instances` 는 둘 다 `[]` 다.
    expect(canClaimNoHoldingsAnywhere([], false)).toBe(false)
    expect(canClaimNoHoldingsAnywhere([{ id: '1', name: '한투 실계좌' }], false)).toBe(false)
  })

  it('넘기지 않으면 종전과 같은 판정이다', () => {
    expect(canClaimNoHoldingsAnywhere([], true)).toBe(true)
    expect(canClaimNoHoldingsAnywhere([], true, 0)).toBe(true)
  })

  it('★훑지 않은 키움 계좌가 남아 있으면 「없다」고 말할 수 없다★ 물어본 적이 없다', () => {
    // 브리지는 키움 계좌 하나에만 로그인한다 — 나머지 계좌 보유는 아예 안 봤다.
    expect(canClaimNoHoldingsAnywhere([], true, 1)).toBe(false)
    expect(canClaimNoHoldingsAnywhere([], true, 3)).toBe(false)
  })

  it('계좌 목록을 못 읽은 회는 키움 수와 무관하게 거짓이다', () => {
    expect(canClaimNoHoldingsAnywhere([], false, 0)).toBe(false)
    expect(canClaimNoHoldingsAnywhere([], false, 2)).toBe(false)
  })
})

describe('liveAccountsUnknownNote / liveAccountsUnknownScanNotice', () => {
  it('목록을 읽었으면 0픽셀이다', () => {
    expect(liveAccountsUnknownNote(true, null)).toBeNull()
    expect(liveAccountsUnknownNote(true, '백엔드에 닿지 못했습니다')).toBeNull()
    expect(liveAccountsUnknownScanNotice(true, null)).toBeNull()
  })

  it('★넓혀 말하지 않는다★ 「실계좌 보유가 빠졌다」가 아니라 「알 수 없다」다', () => {
    const note = liveAccountsUnknownNote(false, null)
    expect(note).toContain('계좌 목록을 아직 읽지 못했습니다')
    expect(note).toContain('알 수 없습니다')
    expect(note).not.toContain('빠져')
  })

  it('사유가 있으면 그대로 싣고, 없으면 지어내지 않는다(§178)', () => {
    expect(liveAccountsUnknownNote(false, '백엔드에 닿지 못했습니다'))
      .toContain('백엔드에 닿지 못했습니다')
    // 부팅 직후처럼 «아직» 인 회에는 사유가 없다 — 대시를 붙여 비워 두지 않는다.
    expect(liveAccountsUnknownNote(false, null)).not.toContain('—  ')
    expect(liveAccountsUnknownNote(false, '   ')).toBe(liveAccountsUnknownNote(false, null))
  })

  it('결과칸 고지도 「조건에 안 걸린 것이 아니다」를 말한다', () => {
    const gap = liveAccountsUnknownScanNotice(false, '백엔드에 닿지 못했습니다')
    expect(gap?.title).toContain('계좌 목록을 읽지 못한 채')
    expect(gap?.detail).toContain('백엔드에 닿지 못했습니다')
    expect(gap?.detail).toContain('조건에 걸리지 않았다는 뜻이 아닙니다')
  })
})

describe('unreadLiveScopeNote / unreadLiveScanNotice', () => {
  const one = [{ id: '1', name: '한투 실계좌' }]
  const two = [{ id: '1', name: '한투 실계좌' }, { id: '2', name: '업비트' }]

  it('없으면 0픽셀이다', () => {
    expect(unreadLiveScopeNote([])).toBeNull()
    expect(unreadLiveScanNotice([])).toBeNull()
  })

  it('★넓혀 말하지 않는다★ 「보유가 빠졌다」가 아니라 「알 수 없다」다', () => {
    const s = unreadLiveScopeNote(one)!
    expect(s).toContain('한투 실계좌')
    expect(s).toContain('있는지 없는지는 알 수 없습니다')
    expect(s).not.toContain('보유가 빠졌')
  })

  it('둘 이상이면 개수와 이름을 함께 적는다', () => {
    const s = unreadLiveScopeNote(two)!
    expect(s).toContain('실계좌 2개')
    expect(s).toContain('업비트')
  })

  it('★결과칸은 「안 걸렸다」와 「안 봤다」를 갈라 적는다★', () => {
    const n = unreadLiveScanNotice(one)!
    expect(n.title).toContain('훑지 못한 실계좌')
    expect(n.detail).toContain('아예 보지 않았다는 뜻')
    expect(n.detail).not.toBe(unreadLiveScopeNote(one))
  })
})

describe('bothHoldingsUnreadScanFail — 아는 사유를 버리고 원인을 단정하지 않는다', () => {
  it('서버가 준 사유를 그대로 싣는다 — 「로그인 상태를 확인해 주세요」로 뭉개지 않는다', () => {
    const t = bothHoldingsUnreadScanFail('서버에 연결하지 못했습니다 — 인터넷 연결이 끊겼거나 서버가 잠시 내려가 있습니다. 잠시 후 다시 시도해 주세요.', null)
    expect(t).toContain('서버에 연결하지 못했습니다')
    expect(t).not.toContain('로그인 상태를 확인')
  })

  it('500 처럼 사유를 모르는 회도 로그인 탓으로 단정하지 않는다', () => {
    const t = bothHoldingsUnreadScanFail('알 수 없는 오류 (500)', null)
    expect(t).toBe('보유종목을 불러오지 못해 이번 스캔을 실행하지 않았습니다 — 알 수 없는 오류 (500)')
    expect(t).not.toContain('로그인')
  })

  it('정말 로그인이 아닌 회에는 그 사유가 그대로 실린다', () => {
    expect(bothHoldingsUnreadScanFail('로그인 상태가 아닙니다', null))
      .toContain('로그인 상태가 아닙니다')
  })

  it('사유가 비면 지어내지 않고 못 읽었다는 사실만 적는다', () => {
    expect(bothHoldingsUnreadScanFail('   ', null))
      .toBe('보유종목을 불러오지 못해 이번 스캔을 실행하지 않았습니다.')
  })

  it('실계좌 쪽 사정은 형제 갈래와 같은 꼴로 뒤에 붙는다', () => {
    const t = bothHoldingsUnreadScanFail('알 수 없는 오류 (500)', '키움 브리지가 실행 중이 아닙니다')
    expect(t).toContain('실계좌 보유도 읽지 못했습니다 — 키움 브리지가 실행 중이 아닙니다')
    expect(t.startsWith('보유종목을 불러오지 못해 이번 스캔을 실행하지 않았습니다 — 알 수 없는 오류 (500)')).toBe(true)
  })
})
