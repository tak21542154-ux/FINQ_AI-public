import { describe, it, expect } from 'vitest'
import { stockPriceSource } from './stockPriceSource'
import { orderbookEmptyHint } from './orderbookFailNote'

describe('stockPriceSource — 일봉 종가에 「실시세」를 달지 않는다', () => {
  it('브리지 체결가는 실시세다', () => {
    expect(stockPriceSource('bridge')).toBe('realtime')
  })

  it('★핵심★ FDR 일봉 종가는 실시간이 아니라고 말한다', () => {
    // 이 한 줄이 뒤집히면 클라우드 고객(브리지 없음)의 화면에 어제 종가 위로
    // 초록 「실시세」 배지가 돌아온다.
    expect(stockPriceSource('fdr_daily')).toBe('delayed')
  })

  it('칸이 없는 옛 서버에는 종전대로 둔다 — 모르는 것을 단정하지 않는다(§178)', () => {
    expect(stockPriceSource(undefined)).toBe('realtime')
    expect(stockPriceSource(null)).toBe('realtime')
    expect(stockPriceSource('')).toBe('realtime')
    expect(stockPriceSource('   ')).toBe('realtime')
  })

  it('모르는 값을 「실시간 아님」으로 넓히지 않는다', () => {
    // 백엔드가 나중에 값을 늘려도(예: 'kis'), 화면이 제멋대로 경고를 달지 않는다.
    expect(stockPriceSource('kis')).toBe('realtime')
    expect(stockPriceSource('none')).toBe('realtime')
  })

  it('앞뒤 공백이 붙어 와도 가른다', () => {
    expect(stockPriceSource(' fdr_daily ')).toBe('delayed')
  })

  it('대소문자를 임의로 맞춰 주지 않는다 — 서버가 말한 그대로만 읽는다', () => {
    expect(stockPriceSource('FDR_DAILY')).toBe('realtime')
  })
})

describe('빈 호가 꼬리 — 「호가를 받지 못했다」고 하지 않는다', () => {
  it('호출이 성공한 회의 꼬리는 「실시간 값이 아닙니다」다', () => {
    // 'daily'(호가 호출 실패 → 일봉으로 대신 채운 회)의 문구를 쓰면,
    // 호가가 KIS 로 멀쩡히 온 회에 「호가를 받지 못해」라고 거짓을 말하게 된다.
    const hint = orderbookEmptyHint('stock', null, stockPriceSource('fdr_daily'))
    expect(hint).toContain('현재가는 실시간 값이 아닙니다')
    expect(hint).not.toContain('대신 표시')
  })

  it('실시세 회의 꼬리는 종전 그대로다', () => {
    const hint = orderbookEmptyHint('stock', null, stockPriceSource('bridge'))
    expect(hint).toContain('실시세')
  })
})
