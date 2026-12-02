import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  pendingOrderRowView, pendingCancelConfirmText, pendingCancelFreshness,
  BRIDGE_MISSING_QTY_REASON, BRIDGE_MISSING_QTY_NOTE, CANCEL_STALE_GONE_REASON,
  pendingPartialFillNote, PENDING_PARTIAL_FILL_TAG,
} from './pendingOrderRow'

describe('pendingOrderRowView', () => {
  it('아직 한 주도 안 붙은 지정가 주문 — 체결량 0 이 아니라 남은 수량과 주문가를 적는다', () => {
    const v = pendingOrderRowView({ unfilledQty: 100, orderPrice: 70_000, filledQty: 0 })
    expect(v.qtyText).toBe('100')
    expect(v.priceText).toBe('70,000')
    expect(v.canCancel).toBe(true)
    expect(v.cancelQty).toBe(100)
    expect(v.note).toBeNull()
  })

  it('부분체결 — 체결된 30 이 아니라 남은 70 을 적고 70 으로 취소한다', () => {
    const v = pendingOrderRowView({ unfilledQty: 70, orderPrice: 70_000, filledQty: 30 })
    expect(v.qtyText).toBe('70')
    expect(v.cancelQty).toBe(70)
  })

  it('옛 브리지(칸 없음) — 0 을 지어내지 않고 비우고, 취소를 막고 사유를 준다', () => {
    const v = pendingOrderRowView({})
    expect(v.qtyText).toBe('—')
    expect(v.priceText).toBe('—')
    expect(v.canCancel).toBe(false)
    expect(v.cancelQty).toBeNull()
    expect(v.blockedReason).toBe(BRIDGE_MISSING_QTY_REASON)
    expect(v.note).toBe(BRIDGE_MISSING_QTY_NOTE)
  })

  it('시장가(주문가 0) — 금액을 지어내지 않지만 수량은 알고 취소는 된다', () => {
    const v = pendingOrderRowView({ unfilledQty: 5, orderPrice: 0 })
    expect(v.priceText).toBe('—')
    expect(v.qtyText).toBe('5')
    expect(v.canCancel).toBe(true)
    expect(v.note).toBe(BRIDGE_MISSING_QTY_NOTE)
  })

  it('남은 수량 0 — 취소할 것이 없다고 말하고 사유를 브리지 탓으로 돌리지 않는다', () => {
    const v = pendingOrderRowView({ unfilledQty: 0, orderPrice: 100 })
    expect(v.canCancel).toBe(false)
    expect(v.cancelQty).toBeNull()
    expect(v.blockedReason).not.toBe(BRIDGE_MISSING_QTY_REASON)
    expect(v.blockedReason).toContain('취소할 것이 없습니다')
  })

  it('망가진 값(NaN·음수)은 모름으로 다룬다 — 음수 주수로 실계좌 취소가 나가지 않는다', () => {
    expect(pendingOrderRowView({ unfilledQty: NaN }).canCancel).toBe(false)
    expect(pendingOrderRowView({ unfilledQty: -3 }).cancelQty).toBeNull()
    expect(pendingOrderRowView({ unfilledQty: 10, orderPrice: -5 }).priceText).toBe('—')
  })

  it('천단위 구분 — 수량도 가격도 읽을 수 있게 적는다', () => {
    const v = pendingOrderRowView({ unfilledQty: 12_345, orderPrice: 1_234_500 })
    expect(v.qtyText).toBe('12,345')
    expect(v.priceText).toBe('1,234,500')
  })
})

describe('pendingCancelConfirmText', () => {
  it('실제로 나갈 수량을 그대로 말한다', () => {
    const view = pendingOrderRowView({ unfilledQty: 100, orderPrice: 70_000 })
    const t = pendingCancelConfirmText({ name: '삼성전자', side: 'buy', view, filledQty: 0 })
    expect(t).toContain('삼성전자 매수')
    expect(t).toContain('남은 100주')
    expect(t).not.toContain('이미 체결된')
  })

  it('부분체결이면 체결분은 안 물린다는 것을 갈라 적는다', () => {
    const view = pendingOrderRowView({ unfilledQty: 70, orderPrice: 70_000 })
    const t = pendingCancelConfirmText({ name: '삼성전자', side: 'sell', view, filledQty: 30 })
    expect(t).toContain('남은 70주')
    expect(t).toContain('이미 체결된 30주는 취소되지 않습니다')
    expect(t).toContain('매도')
  })

  it('못 누르는 줄에는 확인창 문구 자체가 없다 — 눌릴 수 없는 것을 물어보지 않는다', () => {
    const view = pendingOrderRowView({})
    expect(pendingCancelConfirmText({ name: 'X', side: 'buy', view })).toBeNull()
  })
})

describe('pendingCancelFreshness — 확인창을 열어 둔 사이에 그 주문이 바뀌었는가', () => {
  const opened = pendingOrderRowView({ unfilledQty: 100, orderPrice: 70_000 })

  it('그대로면 아무 말도 하지 않는다', () => {
    const f = pendingCancelFreshness({
      view: opened, live: { unfilledQty: 100, orderPrice: 70_000 }, listKnown: true,
    })
    expect(f.fresh).toBe(true)
    expect(f.note).toBeNull()
  })

  it('★일부가 체결돼 잔량이 줄었으면 막는다 — 언 수량으로 실계좌 취소를 내보내지 않는다★', () => {
    const f = pendingCancelFreshness({
      view: opened, live: { unfilledQty: 40, orderPrice: 70_000 }, listKnown: true,
    })
    expect(f.fresh).toBe(false)
    expect(f.note).toContain('100주 → 40주')
    expect(f.note).toContain('일부가 체결됐습니다')
  })

  it('잔량이 늘어난 회(다른 데서 정정됐다)도 막는다 — 방향을 가리지 않는다', () => {
    const f = pendingCancelFreshness({
      view: opened, live: { unfilledQty: 120, orderPrice: 70_000 }, listKnown: true,
    })
    expect(f.fresh).toBe(false)
    expect(f.note).toContain('100주 → 120주')
  })

  it('★주문가만 바뀐 것으로는 막지 않는다★ 취소는 수량만 보내고 확인창도 수량만 말한다', () => {
    const f = pendingCancelFreshness({
      view: opened, live: { unfilledQty: 100, orderPrice: 70_500 }, listKnown: true,
    })
    expect(f.fresh).toBe(true)
    expect(f.note).toBeNull()
  })

  it('목록을 읽었는데 그 줄이 없으면 막고, 사라졌다고 적는다', () => {
    const f = pendingCancelFreshness({ view: opened, live: null, listKnown: true })
    expect(f.fresh).toBe(false)
    expect(f.note).toBe(CANCEL_STALE_GONE_REASON)
  })

  it('★못 읽은 목록으로는 「사라졌다」고 말하지 않는다(§178)★', () => {
    const f = pendingCancelFreshness({ view: opened, live: null, listKnown: false })
    expect(f.fresh).toBe(true)
    expect(f.note).toBeNull()
  })

  it('지금은 취소할 수 없는 상태가 됐으면 그 사유를 그대로 옮긴다(새 문구를 짓지 않는다)', () => {
    const filled = pendingCancelFreshness({
      view: opened, live: { unfilledQty: 0, orderPrice: 70_000 }, listKnown: true,
    })
    expect(filled.fresh).toBe(false)
    expect(filled.note).toBe('남은 수량이 0 입니다 — 취소할 것이 없습니다.')

    const unknown = pendingCancelFreshness({
      view: opened, live: { orderPrice: 70_000 }, listKnown: true,
    })
    expect(unknown.fresh).toBe(false)
    expect(unknown.note).toBe(BRIDGE_MISSING_QTY_REASON)
  })

  it('애초에 못 누르는 줄이면 여기서 더 말하지 않는다(막는 말은 blockedReason 이 한다)', () => {
    const blocked = pendingOrderRowView({})
    const f = pendingCancelFreshness({ view: blocked, live: null, listKnown: true })
    expect(f.fresh).toBe(true)
    expect(f.note).toBeNull()
  })
})

/**
 * 「이 주문은 부분체결됐다」 — 표가 그 사실을 적는가 (2026-10-08 · 조각 ᵈʳᵛ-ᵖⁿᵈᵖᵃʳᵗ)
 *
 * 위 `pendingOrderRowView` 가 「수량」 칸을 **남은 수량**으로 바로잡은 뒤로, 100주 중
 * 60주가 붙은 주문은 그 칸에 「40」 하나만 섰다 — 고객은 그 줄을 처음부터 40주 주문으로
 * 읽는다. 체결량은 이 파일이 이미 손에 들고 있었고(`filledQty`) 취소 확인창만 그것을
 * 적었다(확인창을 연 고객만 본다).
 */
describe('pendingPartialFillNote', () => {
  it('부분체결 — 이미 붙은 수와 남은 수를 둘 다 적는다(「수량」 칸이 가리키는 것까지)', () => {
    const note = pendingPartialFillNote({ unfilledQty: 40, orderPrice: 70_000, filledQty: 60 })
    expect(note).toBe('부분체결 — 이미 체결된 60주가 있습니다. 위 「수량」 40주는 아직 안 붙은 남은 수량입니다.')
    // 머리말은 이 앱이 이미 쓰는 낱말이다(`lib/tradeLogView` 「부분체결」) — 새 낱말 0글자.
    expect(note!.startsWith(PENDING_PARTIAL_FILL_TAG)).toBe(true)
  })

  it('천 단위는 표의 다른 칸과 같은 자로 찍는다', () => {
    expect(pendingPartialFillNote({ unfilledQty: 1_500, filledQty: 2_500 }))
      .toBe('부분체결 — 이미 체결된 2,500주가 있습니다. 위 「수량」 1,500주는 아직 안 붙은 남은 수량입니다.')
  })

  it('한 주도 안 붙은 주문 — 0픽셀이다(「0주 체결」 이라고 적지 않는다)', () => {
    expect(pendingPartialFillNote({ unfilledQty: 100, orderPrice: 70_000, filledQty: 0 })).toBeNull()
  })

  it('★모르면 침묵한다★ 옛 브리지는 체결량 칸을 안 준다 — 0 으로 치지 않는다', () => {
    expect(pendingPartialFillNote({})).toBeNull()
    expect(pendingPartialFillNote({ unfilledQty: 40 })).toBeNull()
    expect(pendingPartialFillNote({ filledQty: Number.NaN })).toBeNull()
  })

  it('남은 수량을 못 읽은 회에는 뒷문장을 안 붙인다 — 그 칸은 「—」 다', () => {
    const v = pendingOrderRowView({ filledQty: 60 })
    expect(v.qtyText).toBe('—')
    expect(pendingPartialFillNote({ filledQty: 60 })).toBe('부분체결 — 이미 체결된 60주가 있습니다.')
  })

  it('이미 다 붙어 남은 것이 0 인 줄도 말한다 — 취소는 막히지만 사실은 사실이다', () => {
    expect(pendingPartialFillNote({ unfilledQty: 0, filledQty: 100 }))
      .toBe('부분체결 — 이미 체결된 100주가 있습니다. 위 「수량」 0주는 아직 안 붙은 남은 수량입니다.')
  })

  it('소수로 온 수는 내려 맞춘다 — 취소 수량과 같은 자(`Math.floor`)다', () => {
    expect(pendingPartialFillNote({ unfilledQty: 40.9, filledQty: 60.7 }))
      .toBe('부분체결 — 이미 체결된 60주가 있습니다. 위 「수량」 40주는 아직 안 붙은 남은 수량입니다.')
  })
})

/**
 * 배선 시험 — **표가 실제로 그 줄을 그리는가** (판정만 맞고 화면이 안 부르면 0픽셀이다)
 *
 * ★왜 소스를 읽어 재나★ 이 결함은 「판정이 틀렸다」가 아니라 **「그 값을 표에 안 적었다」**
 * 였다. `filledQty` 는 확인창(`pendingCancelConfirmText`)·정정창에만 넘어가 있었고 표에는
 * 0건이었다 — 순수 시험은 「안 부르는 화면」을 영원히 못 잡는다.
 */
describe('PortfolioPanel 배선 — 미체결 표가 부분체결 줄을 그린다', () => {
  const src = readFileSync(
    resolve(__dirname, '../components/trading/PortfolioPanel.tsx'), 'utf-8',
  )
  /** 주석을 뺀 본문 — 머리말이 함수 이름을 근거로 인용하는 것을 «배선» 으로 세지 않는다. */
  const body = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

  it('표가 판정을 제 손으로 부른다(사본을 짓지 않는다)', () => {
    expect(body).toContain('pendingPartialFillNote(o)')
  })

  it('칸을 늘리지 않는다 — 전폭 한 줄(`colSpan={5}`)로 적는다', () => {
    expect(body).toContain('colSpan={5}')
  })

  it('문장을 화면이 다시 짜지 않는다 — 판정이 낸 글자를 그대로 그린다', () => {
    expect(body).toContain('{partialNote}')
    // 화면에 손박음 사본이 생기면 한쪽만 고쳐지는 날이 온다.
    expect(body).not.toContain('이미 체결된 ')
  })
})
