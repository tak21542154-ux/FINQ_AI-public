import { describe, it, expect } from 'vitest'
import {
  orderAccountLines,
  withOrderAccount,
  ORDER_ACCOUNT_LIVE_NOTE,
  ORDER_ACCOUNT_MOCK_NOTE,
  ORDER_ACCOUNT_BRIDGE_UNKNOWN_NOTE,
  ORDER_ACCOUNT_BRIDGE_MOCK_NOTE,
  ORDER_ACCOUNT_BRIDGE_REAL_NOTE,
  ORDER_ACCOUNT_BRIDGE_MOCK_TAB_REAL_SERVER_NOTE,
  ORDER_ACCOUNT_BRIDGE_LIVE_TAB_MOCK_SERVER_NOTE,
  ORDER_ACCOUNT_BRIDGE_MOCK_STALE_NOTE,
  ORDER_ACCOUNT_BRIDGE_REAL_STALE_NOTE,
  ORDER_ACCOUNT_BRIDGE_MOCK_TAB_REAL_SERVER_STALE_NOTE,
  ORDER_ACCOUNT_BRIDGE_LIVE_TAB_MOCK_SERVER_STALE_NOTE,
  ORDER_ACCOUNT_BRIDGE_DOWN_SEND_NOTE,
  ORDER_ACCOUNT_BRIDGE_NOT_CONNECTED_SEND_NOTE,
  bridgeOrderSendWarning,
} from './orderAccountLine'
import {
  ORDER_CONFIRM_LIVE_ORDER_BLOCKED_NOTE,
  isLiveOrderBlockedAssetClass,
} from './liveOrderBlockedNotice'
import { balanceUnloadedActionNote } from './balanceSummaryState'
import { derivativesConfirmText } from './derivativesOrderTarget'

describe('orderAccountLines — 백엔드 인스턴스 갈래(미국주식·코인)', () => {
  it('이름·증권사·계좌번호를 한 줄로 적고 실계좌임을 말한다', () => {
    const lines = orderAccountLines({
      route: 'backend',
      account: { name: '업비트 본계좌', brokerType: 'upbit', accountNo: '1234567890', isMock: false },
    })
    expect(lines[0]).toBe('계좌: 업비트 본계좌 · 업비트 (Upbit) · 1234567890')
    expect(lines[1]).toBe(ORDER_ACCOUNT_LIVE_NOTE)
  })

  it('모의 인스턴스는 모의라고 말한다', () => {
    const lines = orderAccountLines({
      route: 'backend',
      account: { name: '모의 계좌', brokerType: 'upbit', isMock: true },
    })
    expect(lines[1]).toBe(ORDER_ACCOUNT_MOCK_NOTE)
  })

  it('★모르면 실계좌라고도 모의라고도 하지 않는다★', () => {
    const lines = orderAccountLines({
      route: 'backend',
      account: { name: '어떤 계좌', brokerType: 'upbit' },
    })
    expect(lines).toEqual(['계좌: 어떤 계좌 · 업비트 (Upbit)'])
  })

  it('이름이 이미 증권사를 품고 있으면 증권사를 두 번 적지 않는다', () => {
    const lines = orderAccountLines({
      route: 'backend',
      account: { name: '업비트 (Upbit) 실전', brokerType: 'upbit', isMock: false },
    })
    expect(lines[0]).toBe('계좌: 업비트 (Upbit) 실전')
  })

  it('모르는 증권사 id 는 이름을 지어내지 않고 그대로 적는다', () => {
    const lines = orderAccountLines({
      route: 'backend',
      account: { name: '', brokerType: 'someexchange', isMock: false },
    })
    expect(lines[0]).toBe('계좌: someexchange')
  })

  it('적을 것이 하나도 없으면 아무 줄도 만들지 않는다', () => {
    expect(orderAccountLines({ route: 'backend', account: null })).toEqual([])
    expect(orderAccountLines({ route: 'backend', account: { name: '  ', accountNo: '' } })).toEqual([])
  })
})

describe('orderAccountLines — 키움 브리지 갈래(국내주식)', () => {
  const kiwoom = { name: '키움 실전', brokerType: 'kiwoom', accountNo: '8012345611', isMock: false }

  it('브리지가 밝힌 번호와 탭의 번호가 같으면 그 계좌라고 말한다', () => {
    const lines = orderAccountLines({ route: 'bridge', account: kiwoom, bridgeAccountNo: '8012345611' })
    expect(lines[0]).toBe('계좌: 키움 실전 · 키움증권 · 8012345611')
    expect(lines[1]).toBe('키움 브리지가 로그인해 있는 그 계좌(8012345611)로 나갑니다.')
    expect(lines[2]).toBe(ORDER_ACCOUNT_LIVE_NOTE)
  })

  it('★번호가 다르면 브리지 계좌로 나간다고 경고한다★ — 탭이 계좌를 정하지 않는다', () => {
    const lines = orderAccountLines({
      route: 'bridge',
      account: { ...kiwoom, name: '키움 모의', accountNo: '8099998811', isMock: true },
      bridgeAccountNo: '8012345611',
    })
    expect(lines[0]).toBe('계좌: 키움 브리지가 로그인해 있는 계좌 8012345611')
    expect(lines[1]).toContain('«키움 모의»')
    expect(lines[1]).toContain('8099998811')
    expect(lines[1]).toContain('8012345611')
  })

  it('★모의 인스턴스라도 브리지 갈래에서는 «안 나갑니다» 라고 하지 않는다★', () => {
    const lines = orderAccountLines({
      route: 'bridge',
      account: { ...kiwoom, isMock: true },
      bridgeAccountNo: '8012345611',
    })
    expect(lines).not.toContain(ORDER_ACCOUNT_MOCK_NOTE)
    expect(lines[lines.length - 1]).toBe(ORDER_ACCOUNT_BRIDGE_UNKNOWN_NOTE)
  })

  it('실계좌라고 적힌 계좌면 실계좌 경고는 그대로 낸다', () => {
    const lines = orderAccountLines({ route: 'bridge', account: kiwoom, bridgeAccountNo: '8012345611' })
    expect(lines[lines.length - 1]).toBe(ORDER_ACCOUNT_LIVE_NOTE)
  })

  it('계좌번호를 못 읽었으면 짐작하지 않고 무엇이 계좌를 정하는지 적는다', () => {
    const lines = orderAccountLines({ route: 'bridge', account: kiwoom, bridgeAccountNo: null })
    expect(lines[0]).toBe('계좌: PC 의 키움 브리지가 로그인해 있는 계좌 (계좌번호를 아직 읽지 못했습니다)')
    expect(lines[1]).toBe('지금 고른 탭: 키움 실전 · 키움증권 · 8012345611')
  })

  it('탭에 계좌번호가 없으면 같은 계좌인지 확인할 수 없다고 말한다', () => {
    const lines = orderAccountLines({
      route: 'bridge',
      account: { name: '키움 계좌', brokerType: 'kiwoom', accountNo: '', isMock: null },
      bridgeAccountNo: '8012345611',
    })
    expect(lines[0]).toBe('계좌: 키움 브리지가 로그인해 있는 계좌 8012345611')
    expect(lines[1]).toBe('지금 고른 탭 «키움 계좌» 에는 계좌번호가 적혀 있지 않아 같은 계좌인지 확인할 수 없습니다.')
    expect(lines[2]).toBe(ORDER_ACCOUNT_BRIDGE_UNKNOWN_NOTE)
  })

  it('활성 인스턴스가 없어도 브리지로는 주문이 나가므로 그 사실을 적는다', () => {
    const lines = orderAccountLines({ route: 'bridge', account: null, bridgeAccountNo: '8012345611' })
    expect(lines[0]).toBe('계좌: 키움 브리지가 로그인해 있는 계좌 8012345611')
    expect(lines[1]).toBe(ORDER_ACCOUNT_BRIDGE_UNKNOWN_NOTE)
  })

  it('6자리 미만 쓰레기 값은 계좌번호로 보지 않는다', () => {
    const lines = orderAccountLines({ route: 'bridge', account: kiwoom, bridgeAccountNo: '-' })
    expect(lines[0]).toContain('아직 읽지 못했습니다')
  })
})

describe('orderAccountLines — 브리지가 밝힌 «서버 종류»(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ)', () => {
  const kiwoom = { name: '키움 실전', brokerType: 'kiwoom', accountNo: '8012345611', isMock: false }
  const mockTab = { ...kiwoom, name: '키움 모의', isMock: true }

  it('★실서버면 실제 자금이 나간다고 못박는다★ — 탭이 «모의» 라고 적혀 있어도', () => {
    const lines = orderAccountLines({
      route: 'bridge',
      account: mockTab,
      bridgeAccountNo: '8012345611',
      bridgeServerKind: 'real',
    })
    expect(lines).toContain(ORDER_ACCOUNT_BRIDGE_REAL_NOTE)
    // 탭 표시와 어긋난 것을 그냥 넘기지 않는다 — 「안 나가는 줄 알고」 누르는 자리다.
    expect(lines).toContain(ORDER_ACCOUNT_BRIDGE_MOCK_TAB_REAL_SERVER_NOTE)
    expect(lines).not.toContain(ORDER_ACCOUNT_BRIDGE_UNKNOWN_NOTE)
    expect(lines).not.toContain(ORDER_ACCOUNT_MOCK_NOTE)
  })

  it('모의투자 서버면 그 서버로 나간다고 말한다', () => {
    const lines = orderAccountLines({
      route: 'bridge',
      account: mockTab,
      bridgeAccountNo: '8012345611',
      bridgeServerKind: 'mock',
    })
    expect(lines).toContain(ORDER_ACCOUNT_BRIDGE_MOCK_NOTE)
    expect(lines).not.toContain(ORDER_ACCOUNT_BRIDGE_UNKNOWN_NOTE)
    // 탭도 모의라 어긋남 경고는 없다.
    expect(lines).not.toContain(ORDER_ACCOUNT_BRIDGE_LIVE_TAB_MOCK_SERVER_NOTE)
  })

  it('탭은 실계좌인데 브리지가 모의투자 서버면 어긋났다고 적는다', () => {
    const lines = orderAccountLines({
      route: 'bridge',
      account: kiwoom,
      bridgeAccountNo: '8012345611',
      bridgeServerKind: 'mock',
    })
    expect(lines).toContain(ORDER_ACCOUNT_BRIDGE_MOCK_NOTE)
    expect(lines).toContain(ORDER_ACCOUNT_BRIDGE_LIVE_TAB_MOCK_SERVER_NOTE)
    // 같은 화면이 「실제 자금으로 나갑니다」 와 「안 나갑니다」 를 동시에 말하지 않는다.
    expect(lines).not.toContain(ORDER_ACCOUNT_LIVE_NOTE)
  })

  it('★모르면(옛 브리지·빈 원문) 종전 문구와 한 글자도 다르지 않다★', () => {
    for (const kind of [null, undefined]) {
      const withKind = orderAccountLines({
        route: 'bridge',
        account: mockTab,
        bridgeAccountNo: '8012345611',
        bridgeServerKind: kind,
      })
      const without = orderAccountLines({
        route: 'bridge',
        account: mockTab,
        bridgeAccountNo: '8012345611',
      })
      expect(withKind).toEqual(without)
      expect(withKind[withKind.length - 1]).toBe(ORDER_ACCOUNT_BRIDGE_UNKNOWN_NOTE)
    }
  })

  it('활성 인스턴스가 없어도 서버 종류는 말할 수 있다(계좌를 정하는 것은 브리지다)', () => {
    const lines = orderAccountLines({
      route: 'bridge',
      account: null,
      bridgeAccountNo: '8012345611',
      bridgeServerKind: 'real',
    })
    expect(lines[lines.length - 1]).toBe(ORDER_ACCOUNT_BRIDGE_REAL_NOTE)
  })

  it('백엔드 갈래(미국주식·코인)는 이 값을 보지 않는다 — 브리지로 안 나간다', () => {
    const lines = orderAccountLines({
      route: 'backend',
      account: { name: '알파카 실전', brokerType: 'alpaca', isMock: false },
      bridgeServerKind: 'mock',
    })
    expect(lines[1]).toBe(ORDER_ACCOUNT_LIVE_NOTE)
    expect(lines).not.toContain(ORDER_ACCOUNT_BRIDGE_MOCK_NOTE)
  })
})

describe('orderAccountLines — 브리지에 못 닿는 동안은 «지금» 이라 하지 않는다(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ)', () => {
  const kiwoom = { name: '키움 실전', brokerType: 'kiwoom', accountNo: '8012345611', isMock: false }
  const mockTab = { ...kiwoom, name: '키움 모의', isMock: true }
  const ask = (over: Record<string, unknown>) => orderAccountLines({
    route: 'bridge' as const,
    account: kiwoom,
    bridgeAccountNo: '8012345611',
    ...over,
  })

  // ★확인창은 표보다 위험하다★ 다음 줄이 orderBuy/orderSell 이다.
  it.each(['bridge_down', 'not_connected'] as const)(
    '%s — 실서버 단언을 과거형으로 바꾼다',
    (reason) => {
      const lines = ask({ bridgeServerKind: 'real', balanceUnloadedReason: reason })
      expect(lines).toContain(ORDER_ACCOUNT_BRIDGE_REAL_STALE_NOTE)
      expect(lines).not.toContain(ORDER_ACCOUNT_BRIDGE_REAL_NOTE)
    },
  )

  it.each(['bridge_down', 'not_connected'] as const)(
    '%s — 모의투자 서버 단언도 과거형으로 바꾼다(안심시키는 쪽이 더 위험하다)',
    (reason) => {
      const lines = ask({ bridgeServerKind: 'mock', balanceUnloadedReason: reason })
      expect(lines).toContain(ORDER_ACCOUNT_BRIDGE_MOCK_STALE_NOTE)
      expect(lines).not.toContain(ORDER_ACCOUNT_BRIDGE_MOCK_NOTE)
    },
  )

  it('★어긋남 경고는 지우지 않는다★ 탭은 모의 · 마지막으로 본 브리지는 실서버', () => {
    const lines = ask({ account: mockTab, bridgeServerKind: 'real', balanceUnloadedReason: 'not_connected' })
    expect(lines).toContain(ORDER_ACCOUNT_BRIDGE_REAL_STALE_NOTE)
    expect(lines).toContain(ORDER_ACCOUNT_BRIDGE_MOCK_TAB_REAL_SERVER_STALE_NOTE)
    expect(lines).not.toContain(ORDER_ACCOUNT_BRIDGE_MOCK_TAB_REAL_SERVER_NOTE)
  })

  it('탭은 실계좌 · 마지막으로 본 브리지는 모의투자 서버 — 이쪽도 과거형이다', () => {
    const lines = ask({ bridgeServerKind: 'mock', balanceUnloadedReason: 'bridge_down' })
    expect(lines).toContain(ORDER_ACCOUNT_BRIDGE_LIVE_TAB_MOCK_SERVER_STALE_NOTE)
    expect(lines).not.toContain(ORDER_ACCOUNT_BRIDGE_LIVE_TAB_MOCK_SERVER_NOTE)
  })

  // ★브리지가 `ok` 로 답한 회는 종전 그대로다★ 서버 종류가 방금 갱신된 회라
  // 「기다리는 중」을 「끊겼다」로 만들지 않는다(표 셋과 같은 판정 한 벌이다).
  it.each([null, undefined, 'no_data', 'deposit_missing'] as const)(
    '%s — 종전 문구와 한 글자도 다르지 않다',
    (reason) => {
      const lines = ask({ bridgeServerKind: 'real', balanceUnloadedReason: reason })
      expect(lines).toEqual(ask({ bridgeServerKind: 'real' }))
      expect(lines).toContain(ORDER_ACCOUNT_BRIDGE_REAL_NOTE)
    },
  )

  // ★계좌번호 줄은 이 판정과 별개다(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ′)★ 옛 브리지도 `account_no` 는
  // 실어 주므로, 서버 종류를 모른다고 해서 계좌번호가 «지금 것» 이 되지는 않는다.
  it('서버 종류를 모르면(옛 브리지) 끊겨도 «서버» 에 대해서는 아무 말도 하지 않는다', () => {
    const lines = ask({ bridgeServerKind: null, balanceUnloadedReason: 'bridge_down' })
    // ★조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ″ 로 계약을 좁혔다★ 종전엔 「끝겨도 마지막 줄이 실계좌 고지」였는데, 이젠 그 아래에
    // 「주문이 나가지 않을 수 있다」가 한 줄 더 붙는다 — 서버 종류를 아는지와 무관하다.
    expect(lines).toContain(ORDER_ACCOUNT_LIVE_NOTE)
    expect(lines).not.toContain(ORDER_ACCOUNT_BRIDGE_REAL_STALE_NOTE)
    expect(lines).not.toContain(ORDER_ACCOUNT_BRIDGE_MOCK_STALE_NOTE)
    expect(lines.join('\n')).not.toContain('서버가 바뀌었는지')
  })

  it('백엔드 갈래(미국주식·코인)는 이 값을 보지 않는다 — 브리지로 안 나간다', () => {
    const lines = orderAccountLines({
      route: 'backend',
      account: { name: '알파카 실전', brokerType: 'alpaca', isMock: false },
      bridgeServerKind: 'real',
      balanceUnloadedReason: 'bridge_down',
    })
    expect(lines[1]).toBe(ORDER_ACCOUNT_LIVE_NOTE)
    expect(lines).not.toContain(ORDER_ACCOUNT_BRIDGE_REAL_STALE_NOTE)
  })
})

describe('orderAccountLines — 계좌번호도 «마지막으로 본 것» 이다(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ′)', () => {
  const kiwoom = { name: '키움 실전', brokerType: 'kiwoom', accountNo: '8012345611', isMock: false }
  const otherTab = { ...kiwoom, name: '키움 모의', accountNo: '8099998811', isMock: true }

  // `useBridgePortfolio` 는 `/balance` 가 `ok` 인 회에만 `setBridgeAccountNo` 를 부른다 —
  // 서버 종류와 같은 갈래다. 못 닿는 동안 이 번호는 그때 값이 아니다.
  it.each(['bridge_down', 'not_connected'] as const)(
    '%s — 번호가 같은 계좌라도 «로그인해 있는» 이 아니라 «있었습니다» 로 말한다',
    (reason) => {
      const lines = orderAccountLines({
        route: 'bridge',
        account: kiwoom,
        bridgeAccountNo: '8012345611',
        balanceUnloadedReason: reason,
      })
      expect(lines[1]).toBe(
        '마지막으로 확인했을 때 키움 브리지는 그 계좌(8012345611)에 로그인해 있었습니다 —'
        + ' 지금은 브리지에 닿지 못해 계좌가 바뀌었는지 알 수 없습니다.',
      )
      expect(lines[1]).not.toContain('로 나갑니다.')
    },
  )

  it.each(['bridge_down', 'not_connected'] as const)(
    '%s — 계좌 칸 머리글도 과거형이다',
    (reason) => {
      const lines = orderAccountLines({
        route: 'bridge',
        account: otherTab,
        bridgeAccountNo: '8012345611',
        balanceUnloadedReason: reason,
      })
      expect(lines[0]).toBe('계좌: 마지막으로 확인했을 때 키움 브리지가 로그인해 있던 계좌 8012345611')
    },
  )

  // ★어긋남 경고는 지우지 않는다★ 브리지가 그대로 붙어 있으면 주문은 여전히
  // 탭이 아닌 그 계좌로 나간다.
  it('탭과 다른 계좌라는 경고는 못 닿는 중에도 남는다 — 다만 번호를 단언하지 않는다', () => {
    const lines = orderAccountLines({
      route: 'bridge',
      account: otherTab,
      bridgeAccountNo: '8012345611',
      balanceUnloadedReason: 'bridge_down',
    })
    expect(lines[1]).toContain('«키움 모의»')
    expect(lines[1]).toContain('8099998811')
    expect(lines[1]).toContain('다른 계좌였습니다')
    expect(lines[1]).toContain('그 계좌가 바뀌었는지 알 수 없습니다')
    expect(lines[1]).not.toContain('8012345611 로 나갑니다')
  })

  it('번호를 못 읽은 채 끊겼으면 «아직» 이라 하지 않는다(기다리면 온다는 말이 된다)', () => {
    const lines = orderAccountLines({
      route: 'bridge',
      account: kiwoom,
      bridgeAccountNo: null,
      balanceUnloadedReason: 'not_connected',
    })
    expect(lines[0]).toBe(
      '계좌: PC 의 키움 브리지가 로그인해 있는 계좌 (지금은 브리지에 닿지 못해 계좌번호를 읽지 못했습니다)',
    )
    expect(lines[1]).toBe('지금 고른 탭: 키움 실전 · 키움증권 · 8012345611')
  })

  // ★브리지가 `ok` 로 답한 회는 종전 그대로다★ 계좌번호가 방금 갱신된 회다.
  it.each([null, undefined, 'no_data', 'deposit_missing'] as const)(
    '%s — 계좌 줄이 종전과 한 글자도 다르지 않다',
    (reason) => {
      const base = { route: 'bridge' as const, account: kiwoom, bridgeAccountNo: '8012345611' }
      expect(orderAccountLines({ ...base, balanceUnloadedReason: reason }))
        .toEqual(orderAccountLines(base))
    },
  )

  it('백엔드 갈래(미국주식·코인)의 계좌 줄은 이 값을 보지 않는다', () => {
    const base = {
      route: 'backend' as const,
      account: { name: '알파카 실전', brokerType: 'alpaca', accountNo: '9012345611', isMock: false },
    }
    expect(orderAccountLines({ ...base, balanceUnloadedReason: 'bridge_down' }))
      .toEqual(orderAccountLines(base))
  })
})

describe('orderAccountLines — 이 주문이 «나가기는 하는가»(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ″)', () => {
  const kiwoom = { name: '키움 실전', brokerType: 'kiwoom', accountNo: '8012345611', isMock: false }
  const bridge = (extra: Record<string, unknown> = {}) =>
    orderAccountLines({
      route: 'bridge' as const,
      account: kiwoom,
      bridgeAccountNo: '8012345611',
      ...extra,
    })

  // 국내주식 주문은 `orderBuy`/`orderSell` 이 **같은 `BRIDGE_BASE`** 로 보낸다 —
  // 잔고를 못 읽게 만든 사정이 주문 요청에도 그대로 걸린다.
  it('bridge_down — 주문도 같은 브리지로 간다는 것과, 프로그램 실행 확인을 함께 적는다', () => {
    const lines = bridge({ balanceUnloadedReason: 'bridge_down' })
    expect(lines[lines.length - 1]).toBe(
      `${ORDER_ACCOUNT_BRIDGE_DOWN_SEND_NOTE} 키움 브리지 프로그램이 실행 중인지 확인해주세요.`,
    )
  })

  // 브리지는 살아 있다 — 「프로그램을 켜라」고 하면 틀린 안내다.
  it('not_connected — 할 일이 다르다(브리지 창에서 로그인)', () => {
    const lines = bridge({ balanceUnloadedReason: 'not_connected' })
    expect(lines[lines.length - 1]).toBe(
      `${ORDER_ACCOUNT_BRIDGE_NOT_CONNECTED_SEND_NOTE} 브리지 창에서 로그인해주세요.`,
    )
    expect(lines[lines.length - 1]).not.toContain('실행 중인지 확인')
  })

  // ★단언하지 않는다(§178)★ 근거는 마지막 폴링 회다 — 그 사이 다시 떴을 수 있다.
  it.each(['bridge_down', 'not_connected'] as const)('%s — «나가지 않습니다» 라고 단언하지 않는다', (reason) => {
    const last = bridge({ balanceUnloadedReason: reason }).join('\n')
    expect(last).toContain('나가지 않을 수 있습니다')
    expect(last).not.toContain('주문이 나가지 않습니다')
  })

  // ★옛 브리지도 주문은 같은 주소로 나간다★ 서버 종류를 아는지와 무관한 줄이다.
  it.each([null, 'mock', 'real'] as const)('서버 종류가 %s 여도 이 줄은 붙는다', (kind) => {
    const lines = bridge({ bridgeServerKind: kind, balanceUnloadedReason: 'bridge_down' })
    expect(lines[lines.length - 1]).toContain('주문도 같은 키움 브리지로 나갑니다')
  })

  // 브리지가 `ok` 로 답한 회는 종전과 한 글자도 다르지 않다.
  it.each([null, undefined, 'no_data', 'deposit_missing'] as const)(
    '%s — 이 줄을 붙이지 않는다(종전 그대로)',
    (reason) => {
      expect(bridge({ bridgeServerKind: 'real', balanceUnloadedReason: reason }))
        .toEqual(bridge({ bridgeServerKind: 'real' }))
    },
  )

  // 백엔드 갈래(미국주식·코인)는 브리지로 안 나간다 — 이 값과 무관하다.
  it('백엔드 갈래에는 붙지 않는다', () => {
    const lines = orderAccountLines({
      route: 'backend',
      account: { name: '알파카 실전', brokerType: 'alpaca', isMock: false },
      balanceUnloadedReason: 'bridge_down',
    })
    expect(lines.join('\n')).not.toContain('주문도 같은 키움 브리지로')
  })

  it('bridgeOrderSendWarning — 닿아 있는 회는 null 이다', () => {
    expect(bridgeOrderSendWarning(null)).toBeNull()
    expect(bridgeOrderSendWarning(undefined)).toBeNull()
    expect(bridgeOrderSendWarning('no_data')).toBeNull()
    expect(bridgeOrderSendWarning('deposit_missing')).toBeNull()
    expect(bridgeOrderSendWarning('bridge_down')).not.toBeNull()
    expect(bridgeOrderSendWarning('not_connected')).not.toBeNull()
  })

  // ★조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⑷ᶜᵏ(2026-09-26) — 정정·취소 갈래★
  describe('bridgeOrderSendWarning(kind) — 정정·취소도 같은 브리지로 나간다', () => {
    it('주문 갈래는 종전과 **한 글자도** 안 바뀐다(기본값도 주문이다)', () => {
      expect(bridgeOrderSendWarning('bridge_down')).toBe(
        `${ORDER_ACCOUNT_BRIDGE_DOWN_SEND_NOTE} ${balanceUnloadedActionNote('bridge_down')}`,
      )
      expect(bridgeOrderSendWarning('bridge_down', 'order')).toBe(bridgeOrderSendWarning('bridge_down'))
      expect(bridgeOrderSendWarning('not_connected')).toBe(
        `${ORDER_ACCOUNT_BRIDGE_NOT_CONNECTED_SEND_NOTE} ${balanceUnloadedActionNote('not_connected')}`,
      )
    })

    it('닿아 있는 회는 갈래와 무관하게 null 이다(없는 경고를 띄우지 않는다)', () => {
      for (const kind of ['order', 'modify', 'cancel'] as const) {
        expect(bridgeOrderSendWarning(null, kind)).toBeNull()
        expect(bridgeOrderSendWarning('no_data', kind)).toBeNull()
        expect(bridgeOrderSendWarning('deposit_missing', kind)).toBeNull()
      }
    })

    it('앞 토막이 갈래의 말을 쓴다 — 「주문하면」을 정정·취소 칸에 쓰지 않는다', () => {
      const m = bridgeOrderSendWarning('bridge_down', 'modify')!
      const c = bridgeOrderSendWarning('bridge_down', 'cancel')!
      expect(m).toContain('정정 요청도 같은 키움 브리지로 나갑니다')
      expect(m).toContain('지금 정정해도 나가지 않을 수 있습니다')
      expect(c).toContain('취소 요청도 같은 키움 브리지로 나갑니다')
      expect(c).toContain('지금 취소해도 나가지 않을 수 있습니다')
      expect(m).not.toContain('주문하면')
      expect(c).not.toContain('주문하면')
    })

    it('사정 둘을 가려 말한다 — 로그인이 없는 회는 「닿지 못했다」고 하지 않는다', () => {
      const c = bridgeOrderSendWarning('not_connected', 'cancel')!
      expect(c).toContain('브리지는 실행 중이지만 증권사에 로그인되어 있지 않아')
      expect(c).not.toContain('브리지에 닿지 못했으니')
      expect(c).toContain(balanceUnloadedActionNote('not_connected'))
    })

    it('★뒤 토막이 갈래마다 다르다 — 취소 칸에 「이중 주문」을 적으면 정반대의 거짓이다★', () => {
      const m = bridgeOrderSendWarning('bridge_down', 'modify')!
      const c = bridgeOrderSendWarning('bridge_down', 'cancel')!
      expect(c).toContain('취소가 나가지 않았으면 주문은 그대로 살아 있어 체결될 수 있습니다')
      expect(m).toContain('정정이 나가지 않았으면 원래 주문이 원래 가격·수량 그대로 살아 있습니다')
      expect(c).not.toContain('이중 주문')
      expect(m).not.toContain('이중 주문')
    })

    it('「다시 시도」라고 하지 않는다 — 접수됐는지 모르는 회다', () => {
      for (const kind of ['modify', 'cancel'] as const) {
        for (const reason of ['bridge_down', 'not_connected'] as const) {
          const out = bridgeOrderSendWarning(reason, kind)!
          expect(out).not.toContain('다시 시도')
          expect(out).not.toContain('다시 눌러')
        }
      }
    })

    it('PC 에 없는 버튼을 가리키지 않는다 — 미체결 표는 1초 폴링이라 [다시 조회] 가 없다', () => {
      for (const kind of ['modify', 'cancel'] as const) {
        expect(bridgeOrderSendWarning('bridge_down', kind)!).not.toContain('다시 조회')
      }
    })

    it('단정하지 않는다(§178) — 「나가지 않습니다」라고 못 박지 않는다', () => {
      for (const kind of ['order', 'modify', 'cancel'] as const) {
        for (const reason of ['bridge_down', 'not_connected'] as const) {
          const out = bridgeOrderSendWarning(reason, kind)!
          expect(out).toContain('나가지 않을 수 있습니다')
          expect(out).not.toContain('나가지 않습니다.')
        }
      }
    })
  })
})

describe('withOrderAccount — 종전 문구 앞에 계좌를 붙인다', () => {
  it('계좌가 **먼저** 오고 종전 문구는 한 글자도 안 바뀐다', () => {
    const out = withOrderAccount('매수 주문을 10주 (시장가) 실행할까요?', {
      route: 'backend',
      account: { name: '키움 실전', brokerType: 'kiwoom', isMock: false },
    })
    const lines = out.split('\n')
    expect(lines[0]).toBe('계좌: 키움 실전 · 키움증권')
    expect(lines[lines.length - 1]).toBe('매수 주문을 10주 (시장가) 실행할까요?')
  })

  it('적을 것이 없으면 종전 문구 그대로다(하위호환)', () => {
    expect(withOrderAccount('그대로', { route: 'backend', account: null })).toBe('그대로')
  })
})

/* ────────────────────────────────────────────────────────────────────────────
 * `orderBlocked` — 주문이 전송되지 않는 자산군(국내 선물·옵션)
 * 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹ᵒᵃ¹`(2026-09-25). 파생 주문 확인창이 겨누는 계좌를 말하게 하면서,
 * 그 자리의 «실제 자금» 두 문장이 **둘 다 틀리는** 것을 같이 막는다.
 * ──────────────────────────────────────────────────────────────────────── */
describe('orderAccountLines — orderBlocked(모의든 실전이든 주문이 안 나가는 자산군)', () => {
  const live = { name: 'KIS 선물옵션', brokerType: 'kis', accountNo: '5012345601', isMock: false }
  const mock = { ...live, name: 'KIS 선물옵션 모의', isMock: true }

  it('실계좌로 적힌 계좌라도 「실제 자금으로 주문이 나갑니다」라고 하지 않는다', () => {
    const lines = orderAccountLines({ route: 'backend', account: live, orderBlocked: true })
    expect(lines[0]).toBe('계좌: KIS 선물옵션 · 한국투자 선물옵션(KIS) · 5012345601')
    expect(lines).toContain(ORDER_CONFIRM_LIVE_ORDER_BLOCKED_NOTE)
    expect(lines).not.toContain(ORDER_ACCOUNT_LIVE_NOTE)
  })

  it('모의 계좌라도 「실제 자금은 나가지 않습니다」라고 하지 않는다 — 가상체결도 안 된다', () => {
    const lines = orderAccountLines({ route: 'backend', account: mock, orderBlocked: true })
    expect(lines).toContain(ORDER_CONFIRM_LIVE_ORDER_BLOCKED_NOTE)
    expect(lines).not.toContain(ORDER_ACCOUNT_MOCK_NOTE)
  })

  it('계좌를 모르는 회에도 «전송되지 않는다» 는 참이라 그것만은 말한다', () => {
    expect(orderAccountLines({ route: 'backend', account: null, orderBlocked: true }))
      .toEqual([ORDER_CONFIRM_LIVE_ORDER_BLOCKED_NOTE])
    // 적을 이름·증권사·계좌번호가 하나도 없는 계좌도 같다.
    expect(orderAccountLines({ route: 'backend', account: { isMock: false }, orderBlocked: true }))
      .toEqual([ORDER_CONFIRM_LIVE_ORDER_BLOCKED_NOTE])
  })

  it('★생략하면 종전과 한 글자도 다르지 않다★(기존 호출부 셋)', () => {
    expect(orderAccountLines({ route: 'backend', account: live }))
      .toEqual(orderAccountLines({ route: 'backend', account: live, orderBlocked: false }))
    expect(orderAccountLines({ route: 'backend', account: live }))
      .toContain(ORDER_ACCOUNT_LIVE_NOTE)
    expect(orderAccountLines({ route: 'backend', account: mock }))
      .toContain(ORDER_ACCOUNT_MOCK_NOTE)
    expect(orderAccountLines({ route: 'backend', account: null })).toEqual([])
  })

  it('판정은 새로 만들지 않는다 — 국내 선물·옵션만 참이다', () => {
    expect(isLiveOrderBlockedAssetClass('kr_futures')).toBe(true)
    expect(isLiveOrderBlockedAssetClass('kr_options')).toBe(true)
    expect(isLiveOrderBlockedAssetClass('stock')).toBe(false)
    expect(isLiveOrderBlockedAssetClass('crypto')).toBe(false)
  })
})

describe('파생 주문 확인창 — 계좌가 먼저 오고 종전 문장은 그대로다', () => {
  const body = derivativesConfirmText({
    kind: 'futures', code: '101W09', name: 'KOSPI200 선물', side: 'buy',
    sideLabel: '매수 · 진입', qty: 1, orderType: 'market', price: 0,
    strike: '', expiry: '',
  })

  it('계좌 줄이 맨 위 · 「주문하시겠습니까?」가 맨 아래 · 본문은 한 글자도 안 바뀐다', () => {
    const out = withOrderAccount(body, {
      route: 'backend',
      account: { name: 'KIS 선물옵션', brokerType: 'kis', accountNo: '5012345601', isMock: false },
      orderBlocked: true,
    })
    const lines = out.split('\n')
    expect(lines[0]).toBe('계좌: KIS 선물옵션 · 한국투자 선물옵션(KIS) · 5012345601')
    expect(lines[1]).toBe(ORDER_CONFIRM_LIVE_ORDER_BLOCKED_NOTE)
    expect(lines[lines.length - 1]).toBe('주문하시겠습니까?')
    // 종전 본문은 그대로 뒤에 붙어 있다.
    expect(out.endsWith(body)).toBe(true)
    // 나가지 않는 돈이 나간다고 말하지 않는다(§178).
    expect(out).not.toContain(ORDER_ACCOUNT_LIVE_NOTE)
  })
})
