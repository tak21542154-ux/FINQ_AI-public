import { describe, it, expect, beforeEach } from 'vitest'
import {
  parseChejanOrder,
  mergeLiveOrders,
  recordChejanOrder,
  getLiveOrders,
  clearLiveOrders,
} from './chejanOrders'
import type { Order } from '../types'

// 브리지가 실제로 쏘는 모양(`bridge_server.py:482`)을 그대로 쓴다.
const fill = {
  type: 'chejan',
  gubun: 'order',
  order_no: '0001234',
  orig_order_no: '',
  code: '005930',
  name: '삼성전자',
  order_type: '+매수',
  order_status: '체결',
  order_qty: 10,
  order_price: 71000,
  exec_qty: 10,
  exec_price: 70900,
  remain_qty: 0,
  timestamp: '09:31:02',
}

const polledOrder = (id: string): Order => ({
  id, code: '005930', name: '삼성전자', type: 'buy',
  quantity: 10, price: 70900, status: 'filled', time: '09:31:02',
})

describe('parseChejanOrder', () => {
  it('체결통보를 주문 한 줄로 옮긴다 — 체결가·체결량을 쓴다', () => {
    expect(parseChejanOrder(fill)).toEqual({
      id: '0001234', code: '005930', name: '삼성전자', type: 'buy',
      quantity: 10, price: 70900, status: 'filled', time: '09:31:02',
      // 미체결 탭이 쓰는 칸 — 체잔이 준 잔량·주문가·체결량 그대로.
      unfilledQty: 0, orderPrice: 71000, filledQty: 10,
    })
  })

  it('접수 단계는 아직 체결이 아니다 — 주문가·주문량을 쓰고 pending 이다', () => {
    const o = parseChejanOrder({ ...fill, order_status: '접수', exec_qty: 0, exec_price: 0 })
    expect(o).toMatchObject({ status: 'pending', quantity: 10, price: 71000 })
  })

  it('접수 통보의 잔량·주문가를 미체결 탭 칸으로 옮긴다', () => {
    const o = parseChejanOrder({ ...fill, order_status: '접수', exec_qty: 0, exec_price: 0, remain_qty: 10 })
    expect(o).toMatchObject({ unfilledQty: 10, orderPrice: 71000, filledQty: 0 })
  })

  it('★잔량 칸이 안 온 통보는 0 이 아니라 모름이다★ 0 을 적으면 취소가 0 주로 나간다', () => {
    const { remain_qty: _drop, ...noRemain } = fill
    const o = parseChejanOrder({ ...noRemain, order_status: '접수', exec_qty: 0, exec_price: 0 })
    expect(o?.unfilledQty).toBeUndefined()
  })

  it('취소 통보는 cancelled 다', () => {
    expect(parseChejanOrder({ ...fill, order_status: '확인취소' })?.status).toBe('cancelled')
  })

  it('매도는 -매도 접두에서도 읽는다', () => {
    expect(parseChejanOrder({ ...fill, order_type: '-매도' })?.type).toBe('sell')
  })

  it('★매수/매도를 못 읽으면 버린다 — 반대로 찍지 않는다★', () => {
    expect(parseChejanOrder({ ...fill, order_type: '' })).toBeNull()
    expect(parseChejanOrder({ ...fill, order_type: '기타' })).toBeNull()
  })

  it('잔고변경(gubun=balance)은 주문이 아니다', () => {
    expect(parseChejanOrder({ type: 'chejan', gubun: 'balance', code: '005930', name: '삼성전자' })).toBeNull()
  })

  it('주문번호나 종목코드가 없으면 버린다 — 폴링 결과와 짝지을 수 없다', () => {
    expect(parseChejanOrder({ ...fill, order_no: '  ' })).toBeNull()
    expect(parseChejanOrder({ ...fill, code: '' })).toBeNull()
  })

  it('문자열 숫자와 부호를 받는다', () => {
    const o = parseChejanOrder({ ...fill, exec_qty: '10', exec_price: '-70900' })
    expect(o).toMatchObject({ quantity: 10, price: 70900 })
  })

  it('종목명이 비면 코드로 대신한다', () => {
    expect(parseChejanOrder({ ...fill, name: '' })?.name).toBe('005930')
  })

  it('null/빈 메시지에 안 죽는다', () => {
    expect(parseChejanOrder(null)).toBeNull()
    expect(parseChejanOrder(undefined)).toBeNull()
    expect(parseChejanOrder({})).toBeNull()
  })
})

describe('mergeLiveOrders', () => {
  it('폴링이 아직 모르는 체결을 앞에 얹는다', () => {
    const live = parseChejanOrder(fill)!
    expect(mergeLiveOrders([], [live])).toEqual([live])
  })

  it('★증권사 값이 이긴다★ 같은 주문번호가 폴링에 있으면 실시간 쪽은 버린다', () => {
    const live = parseChejanOrder({ ...fill, exec_price: 1 })!
    const merged = mergeLiveOrders([polledOrder('0001234')], [live])
    expect(merged).toHaveLength(1)
    expect(merged[0].price).toBe(70900)
  })

  it('폴링 결과의 순서와 내용을 바꾸지 않는다', () => {
    const polled = [polledOrder('a'), polledOrder('b')]
    expect(mergeLiveOrders(polled, [])).toEqual(polled)
  })
})

describe('실시간 통보 버퍼', () => {
  beforeEach(() => clearLiveOrders())

  it('같은 주문번호는 덮어쓴다 — 접수 줄과 체결 줄이 둘 다 남지 않는다', () => {
    recordChejanOrder(parseChejanOrder({ ...fill, order_status: '접수', exec_qty: 0 })!)
    recordChejanOrder(parseChejanOrder(fill)!)
    expect(getLiveOrders()).toHaveLength(1)
    expect(getLiveOrders()[0].status).toBe('filled')
  })

  it('최신이 앞이고 50건을 넘기지 않는다', () => {
    for (let i = 0; i < 60; i++) {
      recordChejanOrder(parseChejanOrder({ ...fill, order_no: `no-${i}` })!)
    }
    expect(getLiveOrders()).toHaveLength(50)
    expect(getLiveOrders()[0].id).toBe('no-59')
  })

  it('★비운 뒤에는 어제 체결이 오늘자 목록에 다시 섞이지 않는다★ 브리지 재연결(날짜경계) 시나리오', () => {
    // 어제 들어온 chejan 주문 — 비우기 전에는 버퍼에 남아 있다.
    recordChejanOrder(parseChejanOrder({ ...fill, order_no: 'yesterday-0001', timestamp: '23:59:58' })!)
    expect(getLiveOrders()).toHaveLength(1)

    clearLiveOrders()
    expect(getLiveOrders()).toHaveLength(0)

    // 오늘자 `/executions` 폴링 결과에는 그 주문번호가 다시 나타나지 않는다(opt10076 은 당일만).
    const todaysPolled = [polledOrder('today-0002')]
    expect(mergeLiveOrders(todaysPolled, getLiveOrders())).toEqual(todaysPolled)
  })
})
