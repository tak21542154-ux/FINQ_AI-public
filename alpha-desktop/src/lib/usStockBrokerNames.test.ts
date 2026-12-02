/**
 * 해외주식 「으로 연결하실 수 있습니다」 안내가 **목록에 실재하는 이름**을 적는가.
 *
 * ★왜 못 박나(2026-09-23 실측)★ 이 안내는 두 자리(`brokerSupport.brokerSupport` ·
 * `deadInstanceNotice`)에서 나가는데, 여태 둘 다 이름을 **손수 적은 사본**이었고
 * 목록과 어긋나 있었다 — 안내는 「Alpaca」, `BROKERS` 의 그 줄은 「Alpaca (미국)」.
 * 고객은 안내가 일러 준 글자를 목록에서 그대로 찾는다.
 */
import { describe, it, expect } from 'vitest'
import { BROKERS, US_STOCK_BROKER_NAMES } from '../types'
import { brokerSupport } from './brokerSupport'
import { deadInstanceNotice } from './deadInstanceNotice'

const usNames = BROKERS.filter((b) => b.assetClass === 'us_stock').map((b) => b.name)

describe('US_STOCK_BROKER_NAMES', () => {
  it('목록의 해외주식 이름을 그대로 쓴다 — 사본이 아니다', () => {
    expect(usNames.length).toBeGreaterThan(0)
    for (const n of usNames) expect(US_STOCK_BROKER_NAMES).toContain(n)
  })

  it('목록에 없는 이름을 지어내지 않는다', () => {
    for (const part of US_STOCK_BROKER_NAMES.split(' 또는 ')) {
      expect(usNames).toContain(part)
    }
  })
})

describe('두 안내가 적는 이름이 목록에 실재한다', () => {
  it('미연동 해외 증권사 안내(brokerSupport)', () => {
    const text = brokerSupport('ibkr').text ?? ''
    expect(text).toContain('해외주식은')
    for (const n of usNames) expect(text).toContain(n)
    // 옛 사본이 다시 새지 않는다 — 목록에 그 글자로 선 줄이 없다.
    expect(usNames).not.toContain('Alpaca')
    expect(text).not.toContain('Alpaca 또는')
  })

  it('죽은 계좌 고지(deadInstanceNotice)', () => {
    const n = deadInstanceNotice({
      brokerType: 'ibkr',
      brokerName: '인터랙티브 브로커스',
      assetClass: 'us_stock',
    } as never)
    expect(n).not.toBeNull()
    for (const name of usNames) expect(n!.text).toContain(name)
    expect(n!.text).not.toContain('Alpaca 또는')
  })
})
