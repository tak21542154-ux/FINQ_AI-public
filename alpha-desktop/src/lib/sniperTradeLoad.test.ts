import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  sniperTradeLoadView,
  SNIPER_TRADES_UNREAD_HEAD,
  SNIPER_TRADES_UNREAD_ADVICE,
  SNIPER_TRADES_NEVER_TAIL,
  SNIPER_TRADES_STALE_UNKNOWN_TAIL,
} from './sniperTradeLoad'
import { sniperSectionTitle } from './sniperPriceText'

const NOW = Date.UTC(2026, 8, 24, 3, 0, 0)

describe('sniperTradeLoadView — 장부만 죽은 회', () => {
  it('잘 읽고 있으면 아무 말도 얹지 않는다', () => {
    const v = sniperTradeLoadView({ failed: false, answered: true, readAt: NOW - 1000, now: NOW })
    expect(v.note).toBeNull()
    expect(v.counted).toBe(true)
  })

  it('첫 응답 전에는 건수를 사실로 말하지 않는다', () => {
    const v = sniperTradeLoadView({ failed: false, answered: false, readAt: null, now: NOW })
    expect(v.note).toBeNull()
    expect(v.counted).toBe(false)
  })

  it('한 번도 못 읽었으면 사유를 말하고 건수를 안 센다', () => {
    const v = sniperTradeLoadView({
      failed: true, answered: false, readAt: null, now: NOW,
      failError: new Error('/api/sniper/7/trades → 404: {"detail":"인스턴스를 찾을 수 없습니다."}'),
    })
    expect(v.counted).toBe(false)
    expect(v.note).toContain(SNIPER_TRADES_UNREAD_HEAD)
    // ★사유를 해석하지 않고 그대로 옮긴다★ 「연결을 확인하세요」로 뭉개지 않는다.
    expect(v.note).toContain('인스턴스를 찾을 수 없습니다.')
    expect(v.note).not.toContain(SNIPER_TRADES_UNREAD_ADVICE)
    expect(v.note).toContain(SNIPER_TRADES_NEVER_TAIL)
  })

  it('사유를 한 마디도 못 얻으면 종전 추측 한 줄로 돌아간다', () => {
    const v = sniperTradeLoadView({ failed: true, answered: false, readAt: null, now: NOW })
    expect(v.note).toBe(
      `${SNIPER_TRADES_UNREAD_HEAD} — ${SNIPER_TRADES_UNREAD_ADVICE} ${SNIPER_TRADES_NEVER_TAIL}`,
    )
  })

  it('예전 값이 손에 있으면 지우지 않고 «언제 것인지» 를 밝힌다', () => {
    const v = sniperTradeLoadView({
      failed: true, answered: true, readAt: NOW - 7 * 60_000, now: NOW,
      failError: new Error('서버가 응답하지 않습니다(140초 대기)'),
    })
    // 값은 계속 그린다 — 지우면 깜빡이고 마지막 청산마저 못 보게 된다.
    expect(v.counted).toBe(true)
    expect(v.note).toContain('서버가 응답하지 않습니다')
    expect(v.note).toContain('기준')
    expect(v.note).toContain('그 사이 청산이 더 있었을 수 있습니다')
  })

  it('읽은 시각조차 모르면 시각을 지어내지 않는다', () => {
    const v = sniperTradeLoadView({ failed: true, answered: true, readAt: null, now: NOW })
    expect(v.note).toContain(SNIPER_TRADES_STALE_UNKNOWN_TAIL)
    expect(v.counted).toBe(true)
  })
})

describe('건수 칸 — 못 읽은 회에 «0건» 이라 적지 않는다', () => {
  it('못 읽었으면 «—» 다', () => {
    expect(sniperSectionTitle('최근 거래', undefined, null, '가격·손익')).toBe('최근 거래 (—)')
    expect(sniperSectionTitle('최근 거래', null, 'USDT', '가격·손익')).toBe(
      '최근 거래 (—) · 가격·손익 단위 USDT',
    )
  })

  it('읽었으면 종전 그대로다', () => {
    expect(sniperSectionTitle('최근 거래', 0, null, '가격·손익')).toBe('최근 거래 (0)')
    expect(sniperSectionTitle('진행 포지션', 2, 'USDT')).toBe('진행 포지션 (2) · 가격 단위 USDT')
  })
})

// ★전제를 못 박는다★ 「장부만 죽어도 봇 상태까지 통째로 가려진다」가 다시 살아나지
// 않게, 패널이 두 라우트를 **갈라 받는지**를 소스로 센다.
describe('WildSniperPanel — 두 라우트를 갈라 받는다', () => {
  const src = readFileSync(
    resolve(__dirname, '../components/trading/WildSniperPanel.tsx'),
    'utf-8',
  )

  it('`Promise.all` 로 묶지 않는다', () => {
    expect(src).toContain('Promise.allSettled')
    expect(src).not.toContain('await Promise.all([')
  })

  it('장부 실패는 봇 상태의 `failed` 를 건드리지 않는다', () => {
    // 상태 갈래가 쓰는 setter 와 장부 갈래가 쓰는 setter 가 서로 다른 이름이다.
    expect(src).toContain('setTradesFailed(true)')
    expect(src).toContain('setTradesFailError(tr.reason)')
    expect(src).toContain('setFailError(sr.reason)')
  })

  it('죽은 칸만 사유를 말한다', () => {
    expect(src).toContain('sniperTradeLoadView')
    expect(src).toContain('tradeLoad.note')
    // 못 읽은 회에 「거래 없음」을 적지 않는다.
    expect(src).toContain('tradeLoad.counted ?')
  })
})
