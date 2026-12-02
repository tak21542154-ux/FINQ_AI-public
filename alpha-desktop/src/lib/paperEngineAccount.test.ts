// @vitest-environment node
// ↑ 이 시험은 소스 글자만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
//   띄우면 파일당 환경 준비만 수 초가 붙어 그대로 커밋 게이트 시간이 된다
//   (2026-09-20 실측: 같은 꼴 여덟 파일 48.2s → 25.8s · environment 148.3s → 53ms).
/**
 * paperEngineAccount — 「모의 계좌」를 한 덩어리로 보지 않는 갈래의 자.
 *
 * ★이 파일이 지키는 것(조각 ᶜᵖⁿ-b⁶ᵃ⁴ʸ²ᵃ′²²ᵇ²²ᵃ² · 2026-09-18)★
 *   `isPaperEngineOnCcxt` 는 **백엔드가 어떤 어댑터를 쓰는가**에 근거한 갈래다.
 *   근거가 사라지면(예: CCXT 어댑터에 `modify_order` 가 생기면) 이 목록은 헛돈다 —
 *   그래서 아래에서 **백엔드 소스를 다시 잰다.**
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import {
  PAPER_ENGINE_ASSET_CLASSES,
  PAPER_ENGINE_CCXT_ASSET_CLASSES,
  isPaperEngineAccount,
  isPaperEngineOnCcxt,
  isPaperBrokerWithoutOpenOrdersPanel,
  US_STOCK_NO_OPEN_ORDERS_PANEL_BROKERS,
} from './paperEngineAccount'

describe('isPaperEngineOnCcxt — 「즉시 확정」 이라고 말할 근거가 없는 모의 계좌인가', () => {
  it('모의 현물·선물이면 참이다', () => {
    for (const ac of PAPER_ENGINE_CCXT_ASSET_CLASSES) {
      expect(isPaperEngineOnCcxt({ isMock: true, assetClass: ac })).toBe(true)
    }
  })

  // ★코인은 `PaperCryptoBroker`(= `MockBroker` 상속)라 그 말에 근거가 있다.★
  it('모의 코인·증권사 mock 국내주식은 거짓이다', () => {
    expect(isPaperEngineOnCcxt({ isMock: true, assetClass: 'crypto' })).toBe(false)
    expect(isPaperEngineOnCcxt({ isMock: true, assetClass: 'stock', brokerType: 'mock' })).toBe(false)
  })

  // ★모르면 «아니다» 로 둔다(§178)★ 실계좌·KIS 모의투자·자산군 모름이 다 여기다.
  it('실계좌·KIS 모의투자·모르는 회는 거짓이다', () => {
    expect(isPaperEngineOnCcxt({ isMock: false, assetClass: 'futures' })).toBe(false)
    expect(isPaperEngineOnCcxt({ isMock: null, assetClass: 'futures' })).toBe(false)
    expect(isPaperEngineOnCcxt({ isMock: true, assetClass: 'us_stock', brokerType: 'kis' })).toBe(false)
    expect(isPaperEngineOnCcxt({ isMock: true, assetClass: 'stock', brokerType: 'hantu' })).toBe(false)
    expect(isPaperEngineOnCcxt({ isMock: true })).toBe(false)
    expect(isPaperEngineOnCcxt({ isMock: true, assetClass: '  FUTURES  ' })).toBe(true)
  })

  it('CCXT 갈래는 제품 안 가상엔진의 부분집합이다', () => {
    for (const ac of PAPER_ENGINE_CCXT_ASSET_CLASSES) {
      expect(PAPER_ENGINE_ASSET_CLASSES as readonly string[]).toContain(ac)
      expect(isPaperEngineAccount({ isMock: true, assetClass: ac })).toBe(true)
    }
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// ★목록이 헛돌지 않게 자를 댄다★ 위 갈래의 근거는 전부 백엔드에 있다. 근거가
// 바뀌었는데 이 목록만 남으면, 고객 화면은 **사실이 아닌 말**을 계속 적는다.
describe('갈래의 근거를 백엔드 소스에서 다시 잰다', () => {
  const backend = (...p: string[]) =>
    readFileSync(join(__dirname, '..', '..', '..', 'alpha-backend', ...p), 'utf-8')

  const ccxt = backend('app', 'adapters', 'ccxt_adapter.py')
  const spot = backend('app', 'adapters', 'spot_ccxt_adapter.py')
  const mock = backend('app', 'adapters', 'mock_broker.py')

  it('「즉시 확정」 문장의 근거는 `MockBroker.modify_order` 하나다', () => {
    expect(mock).toContain('async def modify_order')
    expect(mock).toContain('모의투자는 접수 즉시 체결/미체결이 확정되어 정정할 주문이 없습니다.')
    // 코인 모의는 그 `MockBroker` 를 상속한다 — 그래서 코인은 종전 문장 그대로다.
    expect(mock).toContain('class PaperCryptoBroker(MockBroker)')
  })

  it('CCXT 현물·선물 어댑터에는 `modify_order` 가 없다', () => {
    expect(ccxt).not.toContain('def modify_order')
    expect(spot).not.toContain('def modify_order')
  })

  it('모의 선물의 `create_order` 는 「걸려 있는」 주문을 돌려준다', () => {
    expect(ccxt).toContain('"status": "open"')
  })

  it('모의여도 sandbox(testnet) 로 실제 주문이 나갈 수 있다', () => {
    expect(ccxt).toContain('set_sandbox_mode(True)')
  })

  it('아래 칸이 이 계좌에 거래소를 «묻지 않는» 것은 라우트가 정한다', () => {
    const openOrders = backend('app', 'services', 'instance_open_orders.py')
    expect(openOrders).toContain('PAPER_ENGINE_ASSET_CLASSES = ("crypto", "spot", "futures")')
    expect(backend('app', 'api', 'routes', 'instances.py')).toContain('return _empty("mock_adapter")')
  })

  // ★접수 문구가 «목록이 왔다 = testnet 이었다» 라고 읽는 근거(조각 ᵃ²ᵞ · 2026-09-18)★
  //   `orderManageNotice` 는 모의 현물·선물의 칸이 `ready` 인 회에 「모의투자여도
  //   거래소 testnet 으로 실제 주문이 나갑니다」 라고 말한다. 그 말이 참인 것은
  //   **라우트가 sandbox 가 아닌 모의에는 목록을 내주지 않기** 때문이다. 이 문이
  //   없어지면 그 문장은 근거 없는 말이 된다 — 그래서 여기서 잰다.
  it('모의 현물·선물은 sandbox 로 붙은 회에만 목록을 받는다', () => {
    const routes = backend('app', 'api', 'routes', 'instances.py')
    expect(routes).toContain('if is_paper and not adapter_is_sandbox(adapter):')
    const openOrders = backend('app', 'services', 'instance_open_orders.py')
    expect(openOrders).toContain('PAPER_TESTNET_ASSET_CLASSES = ("spot", "futures")')
    // 어댑터가 그 사실을 **값으로** 낸다 — 없으면 라우트의 문이 늘 닫힌다.
    expect(ccxt).toContain('self.is_sandbox')
    expect(spot).toContain('self.is_sandbox')
  })
})

// ── 조각 ᵈʳᵛ-a¹ᶜ (2026-09-20) ────────────────────────────────────────────────
//   Alpaca 모의 해외주식: 주문은 **진짜로 나가는데** 「증권사 미체결 주문」 칸은
//   영영 사유 문장만 답한다. 그 회에 「잠시 뒤 다시 보세요」라고 하면, 기다려도
//   안 뜨는 빈 칸을 본 고객이 「안 나갔구나」로 읽고 한 번 더 낸다.
describe('isPaperBrokerWithoutOpenOrdersPanel — 나가긴 하는데 볼 칸이 없는 계좌', () => {
  const backend = (...p: string[]) =>
    readFileSync(join(__dirname, '..', '..', '..', 'alpha-backend', ...p), 'utf-8')

  it('Alpaca 모의 해외주식이면 참이다', () => {
    expect(isPaperBrokerWithoutOpenOrdersPanel({
      isMock: true, assetClass: 'us_stock', brokerType: 'alpaca',
    })).toBe(true)
    // 대소문자·공백은 다른 판정과 같은 규칙으로 다듬는다.
    expect(isPaperBrokerWithoutOpenOrdersPanel({
      isMock: true, assetClass: ' US_STOCK ', brokerType: ' Alpaca ',
    })).toBe(true)
  })

  // ★그 칸이 «진짜로 답하는» 연결은 한 글자도 안 바뀐다★
  it('kis_us 모의는 거짓이다 — 그 칸은 실제로 미체결을 그린다', () => {
    expect(isPaperBrokerWithoutOpenOrdersPanel({
      isMock: true, assetClass: 'us_stock', brokerType: 'kis_us',
    })).toBe(false)
  })

  it('실계좌·모름·다른 자산군·증권사 미상은 전부 거짓이다', () => {
    for (const p of [
      { isMock: false, assetClass: 'us_stock', brokerType: 'alpaca' },
      { isMock: null, assetClass: 'us_stock', brokerType: 'alpaca' },
      { isMock: true, assetClass: 'stock', brokerType: 'alpaca' },
      { isMock: true, assetClass: 'crypto', brokerType: 'alpaca' },
      { isMock: true, assetClass: 'us_stock', brokerType: '' },
      { isMock: true, assetClass: '', brokerType: 'alpaca' },
    ]) {
      expect(isPaperBrokerWithoutOpenOrdersPanel(p)).toBe(false)
    }
  })

  // ★전제를 여기서 다시 잰다★ 아래 셋 중 하나라도 뒤집히면 위 문구가 거짓이 된다.
  it('전제 — Alpaca 어댑터에는 `get_open_orders` 가 0개이고, 라우트가 사유로 답한다', () => {
    const alpaca = backend('app', 'adapters', 'alpaca_broker.py')
    expect(alpaca).not.toContain('def get_open_orders')
    // 모의여도 paper 서버로 «진짜» 나간다 — 「안 나갔다」고 말하면 안 되는 근거다.
    expect(alpaca).toContain('PAPER_BASE = "https://paper-api.alpaca.markets"')
    const routes = backend('app', 'api', 'routes', 'instances.py')
    expect(routes).toContain('return _empty("adapter_no_open_orders")')
    // 백엔드도 같은 표를 갖는다 — `us_stock` 에 Alpaca 가 **없다**.
    const openOrders = backend('app', 'services', 'instance_open_orders.py')
    expect(openOrders).toContain('"us_stock": ("kis_us",),')
  })

  // ★폰과 같은 표인가★ 두 앱이 같은 계좌에 다른 말을 하지 않게 여기서 잰다.
  it('전제 — 폰도 같은 증권사 표를 쓴다', () => {
    const phone = readFileSync(
      join(__dirname, '..', '..', '..', 'alpha-mobile', 'src', 'lib', 'paperEngineAccount.ts'),
      'utf-8',
    )
    for (const id of US_STOCK_NO_OPEN_ORDERS_PANEL_BROKERS) {
      expect(phone).toContain(`'${id}'`)
    }
    expect(phone).toContain('US_STOCK_NO_OPEN_ORDERS_PANEL_BROKERS')
  })
})
