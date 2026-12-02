import { describe, it, expect } from 'vitest'
import {
  derivativesOrderTarget,
  derivativesConfirmText,
  DERIV_KIND_LABEL,
  derivativesContractPick,
} from './derivativesOrderTarget'

const base = { kind: 'futures' as const, code: '101S3000', name: 'KOSPI200 선물', strike: '', expiry: '' }

describe('derivativesOrderTarget — 주문 대상', () => {
  it('종목을 골랐으면 이름과 코드를 함께 말한다', () => {
    const r = derivativesOrderTarget(base)
    expect(r.targetCode).toBe('101S3000')
    expect(r.targetNote).toBe('이 주문의 대상은 위에서 고른 종목 하나입니다 — KOSPI200 선물 (101S3000).')
  })

  it('이름이 없으면 코드만 말한다 — 빈 괄호를 만들지 않는다', () => {
    const r = derivativesOrderTarget({ ...base, name: '' })
    expect(r.targetNote).toBe('이 주문의 대상은 위에서 고른 종목 하나입니다 — 101S3000.')
  })

  it('종목을 안 골랐으면 무엇을 해야 값이 정해지는지 말한다', () => {
    const r = derivativesOrderTarget({ ...base, code: '', name: '' })
    expect(r.targetCode).toBeNull()
    expect(r.targetNote).toBe(
      '주문 대상이 정해지지 않았습니다 — 위 종목 목록에서 종목을 고르면 그 종목코드로 주문이 나갑니다.',
    )
  })

  it('공백만 있는 코드는 고른 것이 아니다', () => {
    expect(derivativesOrderTarget({ ...base, code: '   ' }).targetCode).toBeNull()
  })
})

describe('derivativesOrderTarget — 주문에 실리지 않는 칸', () => {
  it('선물 + 아무것도 안 채웠으면 아무 말도 안 한다', () => {
    const r = derivativesOrderTarget(base)
    expect(r.droppedFields).toEqual([])
    expect(r.droppedNote).toBeNull()
  })

  it('콜/풋을 고른 것은 고객이 고른 것이라 센다', () => {
    expect(derivativesOrderTarget({ ...base, kind: 'call' }).droppedFields).toEqual(['종류'])
    expect(derivativesOrderTarget({ ...base, kind: 'put' }).droppedFields).toEqual(['종류'])
  })

  it('채운 행사가·만기만 센다 — 비운 칸은 말하지 않는다', () => {
    expect(derivativesOrderTarget({ ...base, strike: '332.5' }).droppedFields).toEqual(['행사가'])
    expect(derivativesOrderTarget({ ...base, expiry: '202609' }).droppedFields).toEqual(['만기'])
    expect(derivativesOrderTarget({ ...base, strike: '  ', expiry: '  ' }).droppedFields).toEqual([])
  })

  it('셋 다면 셋 다 세고, 왜 안 실리는지와 무엇이 대신 정하는지를 말한다', () => {
    const r = derivativesOrderTarget({ ...base, kind: 'call', strike: '332.5', expiry: '202609' })
    expect(r.droppedFields).toEqual(['종류', '행사가', '만기'])
    expect(r.droppedNote).toBe(
      '종류·행사가·만기는 주문에 실리지 않습니다 — 선물옵션 계약은 종목코드 하나로 정해지고'
      + '(콜/풋·행사가·만기가 그 코드에 들어 있습니다), 이 화면은 그 코드를 위에서 고른'
      + ' 종목에서 받습니다. 지금 적어 두신 값은 확인용으로만 쓰입니다.',
    )
  })

  it('§178 — 「전송됩니다」로 읽힐 말을 쓰지 않는다', () => {
    const r = derivativesOrderTarget({ ...base, kind: 'put', strike: '300', expiry: '202612' })
    expect(r.droppedNote).toContain('실리지 않습니다')
    expect(r.droppedNote).not.toContain('전송됩니다')
  })
})

describe('derivativesConfirmText — 확인창', () => {
  const conf = {
    ...base,
    kind: 'call' as const,
    code: '201S3320',
    name: 'K200 콜 332.5',
    strike: '332.5',
    expiry: '202609',
    side: 'sell' as const,
    sideLabel: '매도 · 진입(숏, 무한손실 위험)',
    qty: 3,
    orderType: 'limit' as const,
    price: 2.5,
  }

  it('첫 줄은 종전 문구를 같은 순서로 그대로 말한다', () => {
    expect(derivativesConfirmText(conf).split('\n')[0])
      .toBe('[콜옵션] K200 콜 332.5 매도 · 진입(숏, 무한손실 위험) 3계약 · 행사가 332.5 · 만기 202609 @ 2.5')
  })

  it('실제로 전송되는 것을 종목코드까지 밝힌다', () => {
    expect(derivativesConfirmText(conf))
      .toContain('실제로 전송되는 것: 종목코드 201S3320 · 매도 · 3계약 · 지정가 2.5')
  })

  it('실리지 않는 칸을 확인창에서도 이름으로 말한다', () => {
    expect(derivativesConfirmText(conf)).toContain('실리지 않는 칸: 종류·행사가·만기')
  })

  it('시장가는 가격 대신 시장가라 적는다', () => {
    const t = derivativesConfirmText({ ...conf, orderType: 'market' })
    expect(t.split('\n')[0]).toContain('(시장가)')
    expect(t).toContain('· 시장가')
    expect(t).not.toContain('지정가')
  })

  it('선물 + 빈 칸이면 「실리지 않는 칸」 줄이 아예 없다', () => {
    const t = derivativesConfirmText({
      ...conf, kind: 'futures', code: '101S3000', name: 'KOSPI200 선물',
      strike: '', expiry: '', side: 'buy', sideLabel: '매수 · 진입',
    })
    expect(t).not.toContain('실리지 않는 칸')
    expect(t.split('\n')[0]).toBe('[선물] KOSPI200 선물 매수 · 진입 3계약 @ 2.5')
  })

  it('마지막은 늘 묻는 문장이다', () => {
    expect(derivativesConfirmText(conf).endsWith('주문하시겠습니까?')).toBe(true)
  })

  it('종류 이름표는 화면 라벨과 같은 한 벌이다', () => {
    expect(DERIV_KIND_LABEL).toEqual({ futures: '선물', call: '콜옵션', put: '풋옵션' })
  })
})

describe('derivativesContractPick — 고른 코드가 계약을 가리킬 수 있는가', () => {
  it('6자리 숫자는 KRX 주식 종목코드라고 확실하게 말한다', () => {
    const r = derivativesContractPick('005930')
    expect(r.state).toBe('stock_code')
    expect(r.note).toBe(
      '선택된 005930 는 6자리 KRX 주식 종목코드입니다 — 선물옵션 계약코드가 아닙니다.'
      + ' 이 화면의 종목 검색은 주식만 찾습니다 — 선물옵션 계약을 고르는 길이 아직 없습니다.'
      + ' 지금은 이 주문이 가리킬 계약이 정해지지 않습니다.',
    )
  })

  it('★코드 모양으로 넘겨짚지 않는다★ 6자리가 아니면 계약이라고도 아니라고도 안 한다', () => {
    const r = derivativesContractPick('201S3320')
    expect(r.state).toBe('unverified')
    expect(r.note).toContain('확인하지 못합니다')
    expect(r.note).not.toContain('주식 종목코드입니다')
    expect(r.note).not.toContain('계약코드입니다')
  })

  it('아직 안 골랐어도 «고를 길이 없다» 는 사실은 그대로 말한다', () => {
    const r = derivativesContractPick(null)
    expect(r.state).toBe('none')
    expect(r.note).toBe('이 화면의 종목 검색은 주식만 찾습니다 — 선물옵션 계약을 고르는 길이 아직 없습니다.')
  })

  it('공백만 있는 코드는 고른 것이 아니다', () => {
    expect(derivativesContractPick('   ').state).toBe('none')
  })

  it('어느 갈래든 한 줄은 늘 있다 — 침묵으로 「괜찮다」고 읽히지 않게', () => {
    for (const c of [null, '', '005930', '201S3320', 'AAPL', 'KRW-BTC']) {
      expect(derivativesContractPick(c).note.length).toBeGreaterThan(0)
    }
  })

  it('7자리 숫자·5자리 숫자는 6자리 규칙에 걸리지 않는다', () => {
    expect(derivativesContractPick('0059301').state).toBe('unverified')
    expect(derivativesContractPick('00593').state).toBe('unverified')
  })
})

describe('derivativesConfirmText — 계약 여부는 확실할 때만 올린다', () => {
  const stockConf = {
    kind: 'call' as const,
    code: '005930',
    name: '삼성전자',
    strike: '332.5',
    expiry: '202609',
    side: 'buy' as const,
    sideLabel: '매수 · 진입',
    qty: 1,
    orderType: 'limit' as const,
    price: 2.5,
  }

  it('6자리 주식코드면 누르기 직전에 그 사실을 말한다', () => {
    expect(derivativesConfirmText(stockConf)).toContain('6자리 KRX 주식 종목코드입니다')
  })

  it('종전 첫 줄과 「실제로 전송되는 것」은 한 글자도 안 바뀐다', () => {
    const t = derivativesConfirmText(stockConf)
    expect(t.split('\n')[0]).toBe('[콜옵션] 삼성전자 매수 · 진입 1계약 · 행사가 332.5 · 만기 202609 @ 2.5')
    expect(t).toContain('실제로 전송되는 것: 종목코드 005930 · 매수 · 1계약 · 지정가 2.5')
    expect(t.endsWith('주문하시겠습니까?')).toBe(true)
  })

  it('모르는 모양에는 확인창이 아무 말도 얹지 않는다', () => {
    const t = derivativesConfirmText({ ...stockConf, code: '201S3320' })
    expect(t).not.toContain('확인하지 못합니다')
    expect(t).not.toContain('주식 종목코드입니다')
  })

  it('종목을 안 골랐으면 확인창은 종전 그대로다', () => {
    const t = derivativesConfirmText({ ...stockConf, code: '', name: '' })
    expect(t).not.toContain('선물옵션 계약을 고르는 길이 아직 없습니다')
  })
})
