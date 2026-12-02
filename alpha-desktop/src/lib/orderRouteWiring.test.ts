/**
 * WO-D1 배선 시험 - 국내주식 수동주문이 OCX 가 아닌 계좌(KIS 등)에서 브리지로 새지 않는다.
 *
 * 순수 판정(`orderRoute.test.ts`)이 맞아도 패널이 그 함수를 안 부르고 `orderBuy`/`orderSell` 을
 * 곧장 부르면 초록불이다. 이 파일은 소스를 읽어 4개 컴포넌트가 (1) 같은 헬퍼를 import 하고
 * (2) 브리지 호출(`orderBuy(`/`orderSell(`/`orderCancel(`/`orderModify(`) 앞에 OCX 가드가
 * 있는지 센다. 형제 `orderResultWarningWiring.test.ts` 와 같은 부류.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const dir = resolve(__dirname, '../components/trading')
function code(name: string): string {
  const raw = readFileSync(resolve(dir, name), 'utf8').replace(/\r\n/g, '\n')
  // 주석 줄(// · * · /* · {/* ... */})은 센다 대상이 아니다 - 설명문 속 `orderBuy(` 를 호출로 세지 않는다.
  return raw
    .split('\n')
    .filter((l) => {
      const t = l.trim()
      return !(t.startsWith('//') || t.startsWith('*') || t.startsWith('/*') || t.startsWith('{/*'))
    })
    .join('\n')
}
const CALL = /\b(orderBuy|orderSell|orderCancel|orderModify)\(/g
function calls(src: string): { name: string; at: number }[] {
  const out: { name: string; at: number }[] = []
  for (const m of src.matchAll(CALL)) out.push({ name: m[1], at: m.index ?? 0 })
  return out
}
const IMPORT_ROUTE = /from '\.\.\/\.\.\/lib\/orderRoute'/

describe('WO-D1 - 4개 컴포넌트가 같은 헬퍼를 쓴다', () => {
  for (const f of ['OrderPanel.tsx', 'QuickActions.tsx', 'StrategyPanel.tsx', 'PortfolioPanel.tsx']) {
    it(`${f} 가 lib/orderRoute 를 import 한다`, () => {
      expect(code(f)).toMatch(IMPORT_ROUTE)
    })
  }
})

describe('OrderPanel - isUsStock || server 분기, 브리지는 그 뒤 OCX 갈래', () => {
  const src = code('OrderPanel.tsx')
  it('서버 분기가 있고 placeInstanceOrder 가 그 안에 있다', () => {
    const branch = src.indexOf("if (isUsStock || orderPlan.route === 'server')")
    const place = src.indexOf('placeInstanceOrder(backendId')
    expect(branch).toBeGreaterThan(-1)
    expect(place).toBeGreaterThan(branch)
  })
  it('브리지 호출(orderBuy/orderSell 선택)은 서버 분기의 return 뒤에만 있다', () => {
    const branch = src.indexOf("if (isUsStock || orderPlan.route === 'server')")
    const bridgeFlag = src.indexOf('usedBridge = true')
    const pick = src.indexOf('side === \'buy\' ? orderBuy : orderSell')
    expect(bridgeFlag).toBeGreaterThan(branch)
    expect(pick).toBeGreaterThan(bridgeFlag)
    // 파일 안의 orderBuy/orderSell 참조는 이 한 줄뿐(직접 호출 0건)
    expect(calls(src).filter((c) => c.name === 'orderBuy' || c.name === 'orderSell')).toHaveLength(0)
  })
  it('모의 탭 + 실서버 브리지 차단이 확인창 앞에 있다', () => {
    const block = src.indexOf('orderPlan.blockReason')
    const confirmAt = src.indexOf('confirm(askText)')
    expect(block).toBeGreaterThan(-1)
    expect(block).toBeLessThan(confirmAt)
  })
  it('확인창 계좌 칸이 길을 따라간다', () => {
    expect(src).toContain("route: useServerRoute ? 'backend' : 'bridge'")
  })
})

describe('QuickActions - 브리지 호출 앞에 OCX 가드', () => {
  const src = code('QuickActions.tsx')
  const cs = calls(src)
  it('orderBuy/orderSell 이 각각 한 번씩', () => {
    expect(cs.map((c) => c.name).sort()).toEqual(['orderBuy', 'orderSell'])
  })
  it('각 핸들러가 호출 전에 route !== bridge 로 돌려보내고 blockReason 을 본다', () => {
    for (const [handler, fn] of [['const handleBuyAll', 'orderBuy'], ['const handleSellAll', 'orderSell']] as const) {
      const from = src.indexOf(handler)
      const at = cs.find((c) => c.name === fn)!.at
      const head = src.slice(from, at)
      expect(head).toContain("orderPlan.route !== 'bridge'")
      expect(head).toContain('orderPlan.blockReason')
    }
  })
  it('서버 갈래는 버튼을 닫고 사유를 말한다', () => {
    expect(src).toContain("orderPlan.route === 'server'")
    expect(src).toContain('SERVER_ROUTE_NO_QUICK_ACTION_TEXT')
  })
})

describe('StrategyPanel - 수동 3버튼', () => {
  const src = code('StrategyPanel.tsx')
  const cs = calls(src).filter((c) => c.name === 'orderBuy' || c.name === 'orderSell')
  it('브리지 호출은 셋(매수·분할매도·강제손절)', () => {
    expect(cs.map((c) => c.name)).toEqual(['orderBuy', 'orderSell', 'orderSell'])
  })
  it('각 호출 앞(같은 onClick)에 서버 분기 return 과 모의+실서버 차단이 있다', () => {
    for (const c of cs) {
      const from = src.lastIndexOf('onClick={async () => {', c.at)
      const head = src.slice(from, c.at)
      expect(head).toContain("orderPlan.route === 'server'")
      expect(head).toContain('sendServerManualOrder(')
      expect(head).toContain('return')
      expect(head).toContain('orderPlan.blockReason')
    }
  })
  it('서버 갈래는 placeInstanceOrder 로 시장가 주문을 보낸다', () => {
    expect(src).toContain('placeInstanceOrder(backendId')
    expect(src).toContain("order_type: 'market'")
  })
})

describe('PortfolioPanel - 정정/취소', () => {
  const src = code('PortfolioPanel.tsx')
  it('orderModify/orderCancel 호출 앞에 서버 경로 가드가 있다', () => {
    for (const [handler, fn] of [['const submitModify', 'orderModify'], ['const submitCancel', 'orderCancel']] as const) {
      const from = src.indexOf(handler)
      const at = calls(src).find((c) => c.name === fn)!.at
      const head = src.slice(from, at)
      expect(head).toContain('serverRouteNoCancel')
      expect(head).toContain('SERVER_ROUTE_NO_CANCEL_TEXT')
    }
  })
  it('버튼이 막히고 화면에 이유가 적힌다(성공 위장 금지)', () => {
    expect(src).toContain('disabled={!mplan.canModify || serverRouteNoCancel}')
    expect(src).toContain('disabled={!view.canCancel || serverRouteNoCancel}')
    expect(src).toContain('{serverRouteNoCancel && (')
  })
})
