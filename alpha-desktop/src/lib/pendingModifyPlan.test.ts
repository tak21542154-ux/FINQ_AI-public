import { describe, it, expect } from 'vitest'
import {
  pendingModifyPlan, pendingModifyPromptText, parseModifyPrice, pendingModifyConfirmText,
  MODIFY_MISSING_QTY_REASON, MODIFY_NOTHING_LEFT_REASON, MODIFY_NO_PRICE_REASON,
  pendingModifyFreshness, MODIFY_STALE_GONE_REASON,
} from './pendingModifyPlan'

describe('pendingModifyPlan', () => {
  it('남은 수량과 주문가가 둘 다 있으면 정정할 수 있다', () => {
    const p = pendingModifyPlan({ unfilledQty: 100, orderPrice: 70_000 })
    expect(p).toEqual({ canModify: true, qty: 100, currentPrice: 70_000, blockedReason: null })
  })

  it('★브리지가 남은 수량을 안 주면 막는다 — 0 으로 치지 않는다★', () => {
    const p = pendingModifyPlan({ orderPrice: 70_000 })
    expect(p.canModify).toBe(false)
    expect(p.qty).toBeNull()
    expect(p.blockedReason).toBe(MODIFY_MISSING_QTY_REASON)
  })

  it('남은 수량이 0 이면 정정할 것이 없다 — 사유가 「모른다」와 갈린다', () => {
    const p = pendingModifyPlan({ unfilledQty: 0, orderPrice: 70_000 })
    expect(p.blockedReason).toBe(MODIFY_NOTHING_LEFT_REASON)
    expect(p.blockedReason).not.toBe(MODIFY_MISSING_QTY_REASON)
  })

  it('★시장가(0)·주문가 미상은 정정을 열지 않는다★ 0원에서 얼마로 바꾼다고 말할 수 없다', () => {
    expect(pendingModifyPlan({ unfilledQty: 10, orderPrice: 0 }).blockedReason).toBe(MODIFY_NO_PRICE_REASON)
    expect(pendingModifyPlan({ unfilledQty: 10 }).blockedReason).toBe(MODIFY_NO_PRICE_REASON)
  })

  it('말이 안 되는 값은 전부 막는다', () => {
    expect(pendingModifyPlan({ unfilledQty: NaN, orderPrice: 100 }).canModify).toBe(false)
    expect(pendingModifyPlan({ unfilledQty: -3, orderPrice: 100 }).qty).toBeNull()
    expect(pendingModifyPlan({ unfilledQty: 10, orderPrice: -5 }).canModify).toBe(false)
  })

  it('소수 수량은 내림한다 — 없는 주수를 만들지 않는다', () => {
    expect(pendingModifyPlan({ unfilledQty: 10.9, orderPrice: 70_000.7 }).qty).toBe(10)
    expect(pendingModifyPlan({ unfilledQty: 10.9, orderPrice: 70_000.7 }).currentPrice).toBe(70_000)
  })
})

describe('pendingModifyPromptText', () => {
  it('지금 주문가를 같이 적는다 — 기준 없이 숫자를 넣게 두지 않는다', () => {
    const plan = pendingModifyPlan({ unfilledQty: 100, orderPrice: 70_000 })
    const t = pendingModifyPromptText({ name: '삼성전자', side: 'buy', plan })!
    expect(t).toContain('삼성전자')
    expect(t).toContain('매수')
    expect(t).toContain('남은 100주')
    expect(t).toContain('70,000원')
  })

  it('막힌 줄에는 물어보지 않는다', () => {
    const plan = pendingModifyPlan({ unfilledQty: 0, orderPrice: 70_000 })
    expect(pendingModifyPromptText({ name: '삼성전자', side: 'buy', plan })).toBeNull()
  })
})

describe('parseModifyPrice', () => {
  it('쉼표·공백이 섞여도 읽는다', () => {
    expect(parseModifyPrice(' 71,000 ', 70_000)).toEqual({ ok: true, price: 71_000, reason: null })
  })

  it('★창을 그냥 닫은 것에는 아무 말도 하지 않는다★', () => {
    expect(parseModifyPrice(null, 70_000)).toEqual({ ok: false, price: null, reason: null })
    expect(parseModifyPrice('', 70_000).reason).toBeNull()
    expect(parseModifyPrice('   ', 70_000).reason).toBeNull()
  })

  it('숫자가 아니면 되묻는다', () => {
    expect(parseModifyPrice('칠만원', 70_000).ok).toBe(false)
    expect(parseModifyPrice('7e4', 70_000).ok).toBe(false)
    expect(parseModifyPrice('-500', 70_000).ok).toBe(false)
    expect(parseModifyPrice('칠만원', 70_000).reason).toContain('숫자')
  })

  it('0 이하는 막는다', () => {
    expect(parseModifyPrice('0', 70_000).ok).toBe(false)
  })

  it('★반올림해서 대신 보내지 않는다★ 고객이 안 넣은 값으로 실계좌 주문이 나가면 안 된다', () => {
    const r = parseModifyPrice('70150.7', 70_000)
    expect(r.ok).toBe(false)
    expect(r.price).toBeNull()
    expect(r.reason).toContain('원 단위')
  })

  it('지금 주문가와 같으면 보내지 않는다', () => {
    const r = parseModifyPrice('70,000', 70_000)
    expect(r.ok).toBe(false)
    expect(r.reason).toContain('같습니다')
  })
})

describe('pendingModifyConfirmText', () => {
  it('무엇이 무엇으로 바뀌는지 그대로 적는다', () => {
    const plan = pendingModifyPlan({ unfilledQty: 100, orderPrice: 70_000 })
    const t = pendingModifyConfirmText({ name: '삼성전자', side: 'sell', plan, newPrice: 71_000 })!
    expect(t).toContain('매도')
    expect(t).toContain('남은 100주')
    expect(t).toContain('70,000원 → 71,000원')
  })

  it('★이미 체결된 몫은 정정되지 않는다고 갈라 적는다★', () => {
    const plan = pendingModifyPlan({ unfilledQty: 70, orderPrice: 70_000 })
    const t = pendingModifyConfirmText({ name: '삼성전자', side: 'buy', plan, newPrice: 71_000, filledQty: 30 })!
    expect(t).toContain('이미 체결된 30주는 그대로 남습니다')
  })

  it('체결이 없으면 그 줄을 붙이지 않는다', () => {
    const plan = pendingModifyPlan({ unfilledQty: 100, orderPrice: 70_000 })
    const t = pendingModifyConfirmText({ name: '삼성전자', side: 'buy', plan, newPrice: 71_000, filledQty: 0 })!
    expect(t).not.toContain('이미 체결된')
  })

  it('막힌 줄에는 확인창을 만들지 않는다', () => {
    const plan = pendingModifyPlan({ unfilledQty: 10, orderPrice: 0 })
    expect(pendingModifyConfirmText({ name: 'A', side: 'buy', plan, newPrice: 100 })).toBeNull()
  })
})

describe('pendingModifyFreshness — 창을 열어 둔 사이에 그 주문이 바뀌었는가', () => {
  const opened = pendingModifyPlan({ unfilledQty: 100, orderPrice: 70_000 })

  it('그대로면 아무 말도 하지 않는다', () => {
    const f = pendingModifyFreshness({
      plan: opened, live: { unfilledQty: 100, orderPrice: 70_000 }, listKnown: true,
    })
    expect(f.fresh).toBe(true)
    expect(f.note).toBeNull()
  })

  it('★일부가 체결돼 남은 수량이 줄면 막고, 얼마에서 얼마로 바뀌었는지 적는다★', () => {
    const f = pendingModifyFreshness({
      plan: opened, live: { unfilledQty: 40, orderPrice: 70_000 }, listKnown: true,
    })
    expect(f.fresh).toBe(false)
    expect(f.note).toContain('100주 → 40주')
    expect(f.note).toContain('일부가 체결됐습니다')
  })

  it('남은 수량이 늘어난 회도 막는다(창이 든 수가 틀린 것은 같다)', () => {
    const f = pendingModifyFreshness({
      plan: opened, live: { unfilledQty: 120, orderPrice: 70_000 }, listKnown: true,
    })
    expect(f.fresh).toBe(false)
    expect(f.note).toContain('100주 → 120주')
  })

  it('주문가가 바뀌었으면 막는다(확인창의 «지금 주문가» 가 틀린 값이 된다)', () => {
    const f = pendingModifyFreshness({
      plan: opened, live: { unfilledQty: 100, orderPrice: 70_500 }, listKnown: true,
    })
    expect(f.fresh).toBe(false)
    expect(f.note).toContain('70,000원 → 70,500원')
  })

  it('목록을 읽었는데 그 줄이 없으면 사라졌다고 말한다', () => {
    const f = pendingModifyFreshness({ plan: opened, live: null, listKnown: true })
    expect(f.fresh).toBe(false)
    expect(f.note).toBe(MODIFY_STALE_GONE_REASON)
  })

  it('★못 읽은 목록으로는 「사라졌다」고 말하지 않는다(§178)★', () => {
    const f = pendingModifyFreshness({ plan: opened, live: null, listKnown: false })
    expect(f.fresh).toBe(true)
    expect(f.note).toBeNull()
  })

  it('지금은 정정할 수 없는 상태가 됐으면 그 사유를 그대로 옮긴다(새 문구를 짓지 않는다)', () => {
    const gone = pendingModifyFreshness({
      plan: opened, live: { unfilledQty: 0, orderPrice: 70_000 }, listKnown: true,
    })
    expect(gone.note).toBe(MODIFY_NOTHING_LEFT_REASON)
    const noQty = pendingModifyFreshness({
      plan: opened, live: { orderPrice: 70_000 }, listKnown: true,
    })
    expect(noQty.note).toBe(MODIFY_MISSING_QTY_REASON)
  })

  it('애초에 막힌 창에는 이 판정이 더 말을 얹지 않는다', () => {
    const blocked = pendingModifyPlan({ unfilledQty: 10, orderPrice: 0 })
    const f = pendingModifyFreshness({ plan: blocked, live: null, listKnown: true })
    expect(f.fresh).toBe(true)
    expect(f.note).toBeNull()
  })

  it('소수 잔량은 판정과 같은 규칙(내림)으로 견준다 — 100.9 와 100 은 같은 수다', () => {
    const f = pendingModifyFreshness({
      plan: opened, live: { unfilledQty: 100.9, orderPrice: 70_000.7 }, listKnown: true,
    })
    expect(f.fresh).toBe(true)
  })
})
