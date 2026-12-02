import { describe, it, expect } from 'vitest'
import { webhookDeadBrokerNote, webhookDeadBrokerShort } from './webhookDeadBroker'
import { webhookDeadInstanceShort } from './webhookDeadInstance'
import { deadInstanceNotice } from './deadInstanceNotice'

describe('webhookDeadBroker — 이미 만들어진 웹훅 카드가 «증권사가 안 붙는 계좌» 를 말한다', () => {
  it('어댑터가 0건인 국내 증권사(유안타·KB)에 ⛔ 줄이 선다', () => {
    for (const t of ['yuanta', 'kb']) {
      const line = webhookDeadBrokerShort({ brokerType: t })
      expect(line, t).toBeTruthy()
      expect(line, t).toContain('주문이 나가지 않습니다')
      expect(line, t).toContain('발화')
    }
  })

  it('거래소로 만들어진 계좌(nxt)·해외주식(ibkr·schwab·td)도 말한다', () => {
    for (const t of ['nxt', 'ibkr', 'schwab', 'tdameritrade']) {
      expect(webhookDeadBrokerShort({ brokerType: t }), t).toBeTruthy()
    }
  })

  it('붙는 증권사는 0글자다 — 종전과 0픽셀 같다', () => {
    for (const t of ['kiwoom', 'korea', 'upbit', 'binance', 'alpaca']) {
      expect(webhookDeadBrokerShort({ brokerType: t }), t).toBeNull()
      expect(webhookDeadBrokerNote({ brokerType: t }), t).toBeNull()
    }
  })

  it('모르는 broker_type 은 근거가 없으므로 말하지 않는다 (§178)', () => {
    for (const t of ['', '  ', 'nobody-knows-this']) {
      expect(webhookDeadBrokerShort({ brokerType: t }), JSON.stringify(t)).toBeNull()
    }
    expect(webhookDeadBrokerShort(null)).toBeNull()
    expect(webhookDeadBrokerShort(undefined)).toBeNull()
    expect(webhookDeadBrokerNote(null)).toBeNull()
  })

  it('계좌를 못 찾은 회(=`webhookDeadInstance` 의 몫)에는 이 줄이 서지 않는다 — 두 줄이 겹치지 않는다', () => {
    // 카드는 못 찾으면 `null` 을 넘긴다(`deadBrokerInst`).
    expect(webhookDeadBrokerShort(null)).toBeNull()
    // 그 회에 말하는 것은 저쪽 한 줄뿐이다.
    const gone = webhookDeadInstanceShort({ found: false, loaded: true, linkedCount: 2 })
    expect(gone).toBeTruthy()
  })

  it('찾은 회에는 저쪽이 침묵한다 — 배타적임을 양쪽에서 못박는다', () => {
    const inst = { brokerType: 'yuanta', brokerName: '유안타증권' }
    expect(webhookDeadInstanceShort({ found: true, loaded: true, linkedCount: 2 })).toBeNull()
    expect(webhookDeadBrokerShort(inst)).toBeTruthy()
  })

  it('이름을 아는 회에는 그 이름으로 적고, 모르면 「이 계좌의 증권사로는」 이다', () => {
    expect(webhookDeadBrokerShort({ brokerType: 'yuanta', brokerName: '유안타증권' }))
      .toContain('유안타증권 계좌로는')
    // 표기 이름이 0글자인 id 는 없지만, 있어도 내부 id 를 지어내지 않는다.
    expect(webhookDeadBrokerShort({ brokerType: 'ibkr' })).toContain('계좌로는')
  })

  it('hover 전문은 다른 화면과 ★같은 한 벌★ 로 시작한다 — 문장을 두 벌로 짓지 않는다', () => {
    const inst = { brokerType: 'yuanta', brokerName: '유안타증권' }
    const shared = deadInstanceNotice(inst)!.text
    expect(webhookDeadBrokerNote(inst)!.startsWith(shared)).toBe(true)
  })

  it('hover 전문은 «고칠 길이 삭제 후 재등록 하나» 라는 사실을 적는다 (PATCH 는 instance_id 를 못 옮긴다)', () => {
    const note = webhookDeadBrokerNote({ brokerType: 'kb' })!
    expect(note).toContain('삭제하고')
    expect(note).toContain('passphrase')
  })

  it('OCX 가 키움 전용인 넷(삼성·미래에셋·대신·NH)도 같은 한 벌로 말한다', () => {
    for (const t of ['samsung', 'mirae', 'daishin', 'nh']) {
      const expected = deadInstanceNotice({ brokerType: t }) !== null
      expect(webhookDeadBrokerShort({ brokerType: t }) !== null, t).toBe(expected)
    }
  })
})
