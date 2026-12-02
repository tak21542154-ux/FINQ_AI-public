import { describe, it, expect } from 'vitest'
import { scanPanelView, type ScanFailure } from './conditionScanFailure'

const fail = (text: string, retryable = true): ScanFailure => ({ text, retryable })

describe('scanPanelView', () => {
  it('아무것도 안 했으면 idle', () => {
    expect(scanPanelView({ fail: null, result: null })).toBe('idle')
  })

  it('결과가 비었으면 no_match', () => {
    expect(scanPanelView({ fail: null, result: { items: [] } })).toBe('no_match')
  })

  it('결과가 있으면 items', () => {
    expect(scanPanelView({ fail: null, result: { items: [{}, {}] } })).toBe('items')
  })

  it('실패하면 failed', () => {
    expect(scanPanelView({ fail: fail('조건검색 데이터를 받지 못했습니다.'), result: null })).toBe('failed')
  })

  /*
    ★이 테스트가 이번 결함을 못박는다★ 첫 스캔이 성공한 뒤 두 번째가 실패하면
    화면에 옛 결과가 남아 있다. 그때 결과칸은 «결과» 가 아니라 «실패» 를 말해야
    한다 — 그러지 않으면 고객이 옛 결과를 방금 누른 스캔의 결과로 읽는다(§178).
  */
  it('옛 결과가 남아 있어도 실패가 앞선다', () => {
    expect(scanPanelView({
      fail: fail('시세 데이터를 받지 못했습니다.'),
      result: { items: [{ code: '005930' }] },
    })).toBe('failed')
  })

  it('옛 결과가 빈 결과였어도 실패가 앞선다', () => {
    expect(scanPanelView({ fail: fail('연결이 끊겼습니다.'), result: { items: [] } })).toBe('failed')
  })

  /* 사유가 빈 문자열이면 실패라 부르지 않는다 — 빈 상자를 띄우느니 idle 이 낫다. */
  it('사유가 비면 failed 로 치지 않는다', () => {
    expect(scanPanelView({ fail: fail(''), result: null })).toBe('idle')
    expect(scanPanelView({ fail: fail('   '), result: null })).toBe('idle')
    expect(scanPanelView({ fail: fail(''), result: { items: [{}] } })).toBe('items')
  })

  /* retryable 은 판정에 끼지 않는다 — 무엇을 그릴지와 누를 수 있는지는 다른 문제다. */
  it('retryable 여부는 판정을 바꾸지 않는다', () => {
    expect(scanPanelView({ fail: fail('보유종목을 불러오지 못했습니다.', false), result: null })).toBe('failed')
    expect(scanPanelView({ fail: fail('보유종목을 불러오지 못했습니다.', true), result: null })).toBe('failed')
  })
})
