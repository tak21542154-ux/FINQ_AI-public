// @vitest-environment node
// ↑ 이 시험은 소스 글자와 순수 함수만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  bridgeOrderAcceptedText, BRIDGE_ORDER_WHERE_TEXT,
  bridgeMarketOrderAcceptedText, BRIDGE_MARKET_ORDER_WHERE_TEXT,
} from './bridgeOrderAcceptedText'
import { toastReadMs, TOAST_MAX_MS } from './toastReadMs'
import { ORDER_LIST_TAB_LABEL } from './orderListState'
import { manualOrderFailText, MANUAL_ORDER_KIND_LABEL } from './manualOrderFailText'

const src = (rel: string) => readFileSync(join(__dirname, '..', rel), 'utf-8')

describe('bridgeOrderAcceptedText — 접수된 브리지 주문이 «어디서 다뤄지는가»', () => {
  it('종전 문장을 한 글자도 안 바꾸고 그 뒤에만 붙인다', () => {
    const t = bridgeOrderAcceptedText({ kind: 'buy', code: '005930', qty: 10 })
    expect(t.startsWith('매수 주문 전송됨 (코드 005930, 10주)')).toBe(true)
  })

  it('매도도 같은 모양이다', () => {
    expect(bridgeOrderAcceptedText({ kind: 'sell', code: '000660', qty: 3 }))
      .toBe(`매도 주문 전송됨 (코드 000660, 3주) — ${BRIDGE_ORDER_WHERE_TEXT}`)
  })

  it('★이 회차의 알맹이★ 정정·취소할 표를 가리킨다 — 종전엔 한 글자도 없었다', () => {
    const t = bridgeOrderAcceptedText({ kind: 'buy', code: '005930', qty: 10 })
    expect(t).toContain(`「${ORDER_LIST_TAB_LABEL.pending}」 표`)
    expect(t).toContain('정정·취소')
  })

  it('★체결된 주문이 그 표에 없다는 것까지 말한다(§178)★ 안 적으면 「없네 = 안 나갔네」가 된다', () => {
    const t = bridgeOrderAcceptedText({ kind: 'sell', code: '005930', qty: 1 })
    expect(t).toContain('체결된 주문은 그 표에 없습니다')
    expect(t).toContain(`「${ORDER_LIST_TAB_LABEL.filled}」 표`)
  })

  it('첫머리 라벨은 실패 문구와 **같은 한 벌**이다 — 한 화면에서 갈리지 않는다', () => {
    for (const kind of ['buy', 'sell'] as const) {
      const ok = bridgeOrderAcceptedText({ kind, code: '005930', qty: 1 })
      const fail = manualOrderFailText({ kind, result: null, error: new Error('/order/buy → 400') })
      expect(ok.startsWith(MANUAL_ORDER_KIND_LABEL[kind])).toBe(true)
      expect(fail.startsWith(MANUAL_ORDER_KIND_LABEL[kind])).toBe(true)
    }
  })

  it('★안 나갔다고도 다 됐다고도 말하지 않는다★ 「전송됨」 말고 다른 단정을 더하지 않았다', () => {
    const t = bridgeOrderAcceptedText({ kind: 'buy', code: '005930', qty: 10 })
    expect(t).not.toContain('체결됐습니다')
    expect(t).not.toContain('실패')
  })
})

describe('가리키는 표가 화면에 **실제로 있는가** — 소스로 맞대어 잰다', () => {
  it('두 탭 이름은 `PortfolioPanel` 이 그리는 그 값이다(두 곳이 갈리지 않는다)', () => {
    const panel = src('components/trading/PortfolioPanel.tsx')
    expect(panel).toContain("{ id: 'pending', label: ORDER_LIST_TAB_LABEL.pending }")
    expect(panel).toContain("{ id: 'filled', label: ORDER_LIST_TAB_LABEL.filled }")
  })

  it('미체결 탭은 정말로 `pending` 만 거른다 — 체결된 줄이 빠진다는 말의 근거', () => {
    expect(src('components/trading/PortfolioPanel.tsx'))
      .toContain("orders.filter((o) => o.status === 'pending')")
  })

  it('국내주식 주문은 브리지로 나간다 — 이 문구가 브리지 장부를 가리켜도 되는 근거', () => {
    const panel = src('components/trading/OrderPanel.tsx')
    // WO-D1: 브리지 갈래는 OCX 인스턴스뿐이다 - 길은 `useServerRoute`(해외주식 + 비 OCX 국내주식)가 가른다.
    expect(panel).toContain("route: useServerRoute ? 'backend' : 'bridge'")
    // 접수 갈래가 이 한 벌을 쓴다(종전 인라인 문자열이 남아 있으면 깨진다).
    expect(panel).toContain('bridgeOrderAcceptedText({ kind: side, code: selectedStock.code, qty: q })')
    expect(panel).not.toContain("주문 전송됨 (코드 ${selectedStock.code}")
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// 조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ³ᵃ¹ᵃ — 시장가로 나가는 네 자리(2026-09-19)
// ─────────────────────────────────────────────────────────────────────────────

describe('bridgeMarketOrderAcceptedText — 시장가 접수는 «체결» 표를 먼저 가리킨다', () => {
  const HEADS = [
    '매수 주문 전송됨: 3주 시장가',
    '매수 주문 전송됨 — 삼성전자 10주',
    '분할매도 주문 전송됨 — 5주',
    '강제손절 주문 전송됨 — 1234주 전량',
  ]

  it('종전 문장을 한 글자도 안 바꾸고 그 뒤에만 붙인다', () => {
    for (const head of HEADS) {
      expect(bridgeMarketOrderAcceptedText(head)).toBe(`${head} — ${BRIDGE_MARKET_ORDER_WHERE_TEXT}`)
      expect(bridgeMarketOrderAcceptedText(head).startsWith(head)).toBe(true)
    }
  })

  it('★이 조각의 알맹이★ 「체결」 표를 **먼저** 가리킨다 — 지정가 문구와 순서가 반대다', () => {
    const t = bridgeMarketOrderAcceptedText(HEADS[0])
    const filled = t.indexOf(`「${ORDER_LIST_TAB_LABEL.filled}」 표에 서고`)
    const pendingFix = t.indexOf('정정·취소합니다')
    expect(filled).toBeGreaterThan(-1)
    expect(pendingFix).toBeGreaterThan(filled)
    // 지정가 갈래는 거꾸로다 — 「미체결」 에서 정정·취소하라가 먼저다.
    const limit = bridgeOrderAcceptedText({ kind: 'buy', code: '005930', qty: 1 })
    expect(limit.indexOf('정정·취소')).toBeLessThan(limit.indexOf(`「${ORDER_LIST_TAB_LABEL.filled}」 표`))
  })

  it('★«체결됐다» 고 단정하지 않는다(§178)★ 안 나간 수량이 남는 갈래를 같이 적는다', () => {
    const t = bridgeMarketOrderAcceptedText(HEADS[1])
    expect(t).not.toContain('체결됐습니다')
    expect(t).not.toContain('체결 완료')
    expect(t).toContain('안 나간 몫')
    expect(t).toContain(`「${ORDER_LIST_TAB_LABEL.pending}」 표에 남아`)
  })

  it('★위 항목이 «먼저 재라» 한 것 ⑴ — 네 자리 전부 10초 상한에 안 걸린다(=잘리지 않는다)', () => {
    for (const head of HEADS) {
      const text = bridgeMarketOrderAcceptedText(head)
      const ms = toastReadMs(text, 3500) // toastSuccess 의 하한
      expect(ms).toBeGreaterThan(3500)   // 종전 3.5초보다 반드시 길게 선다
      expect(ms).toBeLessThan(TOAST_MAX_MS) // 상한에 눌리면 뒤가 못 읽힌다
    }
  })
})

describe('시장가라고 말해도 되는가 — 네 자리를 소스로 맞대어 잰다', () => {
  it('네 자리 전부 `order_type: \'03\'`(=시장가) 로 나간다', () => {
    const quick = src('components/trading/QuickActions.tsx')
    const strat = src('components/trading/StrategyPanel.tsx')
    // QuickActions 동시매입 1곳 + StrategyPanel 수동매수·분할매도·강제손절 3곳.
    expect(quick).toContain("order_type: '03', price: 0")
    expect((strat.match(/order_type: '03', price: 0/g) ?? []).length).toBeGreaterThanOrEqual(3)
  })

  it('네 자리가 이 한 벌을 쓴다 — 종전 인라인 문자열이 남아 있으면 깨진다', () => {
    const quick = src('components/trading/QuickActions.tsx')
    const strat = src('components/trading/StrategyPanel.tsx')
    expect(quick).toContain('say(bridgeMarketOrderAcceptedText(`매수 주문 전송됨: ${qty}주 시장가`))')
    for (const head of [
      '`매수 주문 전송됨 — ${name} ${qty}주`',
      '`분할매도 주문 전송됨 — ${halfQty}주`',
      '`강제손절 주문 전송됨 — ${holdingQty}주 전량`',
    ]) {
      expect(strat).toContain(`toastSuccess(bridgeMarketOrderAcceptedText(${head}))`)
      expect(strat).not.toContain(`toastSuccess(${head})`)
    }
  })

  it('★위 항목이 «먼저 재라» 한 것 ⑵ — 토스트 상자는 자르지 않는다(줄로 흐른다)', () => {
    const toast = src('components/Toast.tsx')
    // 상자는 `max-w-sm`, 본문 span 은 `text-xs leading-snug` — 잘림(`truncate`)이 없다.
    expect(toast).toContain('max-w-sm')
    expect(toast).toContain('`${s.text} text-xs leading-snug`')
    expect(toast).not.toContain('truncate ')
    // 자동닫힘이 글자 수를 본다는 근거 — 안 보면 긴 문장이 3.5초에 잘린다.
    expect(toast).toContain('toastReadMs(')
  })

  it('★QuickActions 는 토스트가 아니다 — 다음 동작까지 남는 결과 상자다★', () => {
    const quick = src('components/trading/QuickActions.tsx')
    expect(quick).toContain('const say = (text: string) => setMsg(quickActionResultParts(text))')
    // 그 상자도 자르지 않는다 — 앞 회차가 `truncate` 를 걷어 두 줄로 흐르게 고쳤다
    // (남은 `truncate` 는 그 사정을 적은 주석뿐이라 className 쪽을 직접 본다).
    expect(quick).toContain('className="text-xxs text-slate-400 ml-2 max-w-xs leading-snug"')
  })
})
