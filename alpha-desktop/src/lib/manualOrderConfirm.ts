/**
 * manualOrderConfirm — 브리지 직결 **수동 매수** 확인창 문구.
 *
 * ★왜 있나 — 지어낸 문제가 아니다★
 * `StrategyPanel.tsx` 의 확인창은 이렇게 물었다:
 *   `${name} 수동 매수 (${qty}주 시장가, 약 ${(perTierAmount / 10000).toFixed(0)}만원)?`
 * 그 바로 다음 줄이 `orderBuy(...)` 다 — **고객이 [확인] 을 누르면 돈이 나간다.**
 * 그런데 저 숫자는 실제로 나갈 돈이 아니었다. 두 군데가 어긋난다.
 *
 * 1. `toFixed(0)` 은 **반올림**이다. 투입금 15,000원이 「약 2만원」(실제의 1.33배),
 *    4,999원이 「약 0만원」으로 뜬다. 백테스트 표기(`backtestProfitText`)와 같은 병인데
 *    여기는 **실제 돈**이라 §178 자리다.
 * 2. 더 큰 쪽 — 물어보는 값이 **투입 한도**이지 주문 금액이 아니다. 주문 수량은
 *    `qty = Math.floor(perTierAmount / currentPrice)` 라 실제로 나가는 돈은
 *    `qty × 현재가` 다. 투입금 100,000원 · 현재가 70,000원이면 1주(70,000원)가
 *    나가는데 확인창은 「약 10만원」이라고 말한다.
 *
 * ★이 버튼은 실계좌에서도 뜬다★ `isDomesticStock` 은 인스턴스 자산군만 보고
 * `isMock` 을 보지 않는다. 그래서 계좌를 문구에 못박는다 — 모의인 줄 알고
 * 누르는 일이 없어야 한다.
 *
 * ★2026-09-07 실측(BACKLOG ⓚ) — 그 「모의계좌」가 근거 없는 말이었다★
 * 이 파일은 `const account = p.isMock ? '모의계좌' : '실계좌'` 로 확인창 첫 줄을
 * 지었다. 그런데 이 세 버튼(수동 매수·분할매도·강제손절)이 부르는 것은
 * `api/bridge.ts` 의 `orderBuy`/`orderSell` 이고, 그 요청이 `/order/buy`·`/order/sell`
 * 에 싣는 것은 `code`·`qty`·`price`·`order_type` **넷뿐**이다 — 계좌번호를 **한 번도
 * 안 보낸다.** 즉 이 주문이 어느 계좌로 나가는지는 **PC 의 키움 브리지가 로그인해 둔
 * 계좌**가 정하지, 고객이 고른 탭의 `isMock` 이 정하지 않는다. 「모의계좌」라고
 * 적어 놓고 실계좌로 **전량 강제손절**이 나갈 수 있었다.
 *
 * 그래서 판정을 새로 만들지 않고 조각 45 가 세운 `lib/orderAccountLine` 의
 * **브리지 갈래**(`route: 'bridge'`)를 그대로 쓴다 — 같은 앱의 주문 패널
 * (`OrderPanel`·`CoinOrderPanel`)과 **같은 규칙·같은 문장**이다. 그 규칙의 비대칭이
 * 여기서도 그대로다: `isMock === false` 면 실계좌 경고를 내고, `isMock === true` 면
 * **「안 나갑니다」라고 하지 않고** 브리지 로그인이 정한다고 적는다.
 *
 * ★투입금이 금액이 아닐 수 있다★ 웹훅 등록 폼은 국내주식에도 `percent_balance`
 * (잔고 %)를 열어 두고 백엔드 가드는 KRW-on-USDT 방향만 막는다. 그때
 * `entry_size_value` 는 원이 아니므로 `원` 을 붙이면 안 된다 — 단위 판정은
 * 새로 만들지 않고 `scheduledSizeText` 한 벌을 그대로 쓴다.
 *
 * ★주문 인자는 이 파일이 만들지 않는다★ 여기는 **문구만** 만든다.
 * `code`·`qty`·`order_type`·`price` 와 `orderBuy` 호출은 호출부 그대로다.
 */

import { paperMoney, scheduledQtyText, scheduledSizeText } from '../api/backend'
import { fillAssetClass } from './fillAssetClass'
import { withOrderAccount, type OrderAccountInfo, type OrderRoute } from './orderAccountLine'
import type { BridgeServerKind } from './bridgeBalance'
import type { BalanceUnloadedReason } from './balanceSummaryState'

/**
 * 세 버튼이 함께 받는 **계좌** 칸. 셋 다 브리지(`orderBuy`/`orderSell`)로 나가므로
 * 계좌를 정하는 것은 브리지 로그인이다 — 판정은 `lib/orderAccountLine` 한 벌이다.
 */
export interface ManualOrderAccountInput {
  /** 지금 고른 탭(활성 인스턴스). 없으면 `null` — 짐작으로 채우지 않는다. */
  account?: OrderAccountInfo | null
  /** 브리지가 **지금 로그인해 있는** 계좌번호(`store.bridgeAccountNo`). 못 읽었으면 `null`. */
  bridgeAccountNo?: string | null
  /**
   * 브리지가 **지금 로그인해 있는 서버**(`store.bridgeServerKind`).
   *
   * ★이 세 버튼에서 가장 급한 칸이다★ 「강제손절」은 보유 **전량**을 시장가로 던진다 —
   * 모의투자 서버인 줄 알고 눌렀는데 브리지가 실서버에 로그인해 있으면 진짜 돈이 나간다.
   * 판정은 만들지 않고 `orderAccountLine` 에 그대로 넘긴다(모르면 `null` = 종전 문구).
   */
  bridgeServerKind?: BridgeServerKind
  /**
   * 같은 폴링 회의 잔고 사정(`store.balanceUnloadedReason`) — 위 `bridgeServerKind` 가
   * **지금 것인지 마지막으로 본 것인지**를 가른다(조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ). 브리지에 못 닿는
   * 동안 키움에서 **다른 서버**로 다시 로그인해 둔 채 「강제손절」을 누를 수 있다.
   * 판정은 만들지 않고 `orderAccountLine` 에 그대로 넘긴다(생략하면 종전 문구 그대로).
   */
  balanceUnloadedReason?: BalanceUnloadedReason | null
  /**
   * 모의투자 인스턴스인가.
   *
   * ★이 값만으로 「모의계좌」라고 말하지 않는다★ 브리지 갈래라 이 값은 고객이 계좌를
   * 만들 때 고른 표시일 뿐이고, 실제로 주문을 받는 계좌는 브리지 로그인이 정한다.
   * `orderAccountLine` 의 비대칭 규칙에 그대로 넘긴다.
   */
  isMock: boolean
  /**
   * ★WO-D1★ 이 주문이 나가는 길. 생략하면 `'bridge'` — 종전 문구 그대로다.
   * 서버 경로 계좌(KIS 등)는 `'backend'` 로 넘긴다(그 계좌가 곧 주문이 나가는 계좌다).
   */
  route?: OrderRoute
}

/** 계좌 칸을 `lib/orderAccountLine` 의 브리지 갈래로 넘긴다(판정을 여기서 만들지 않는다). */
function bridgeAsk(p: ManualOrderAccountInput) {
  const account: OrderAccountInfo = p.account
    ? { ...p.account, isMock: p.account.isMock ?? p.isMock }
    : { isMock: p.isMock }
  return {
    route: (p.route ?? 'bridge') as OrderRoute,
    account,
    bridgeAccountNo: p.bridgeAccountNo ?? null,
    bridgeServerKind: p.bridgeServerKind ?? null,
    balanceUnloadedReason: p.balanceUnloadedReason ?? null,
  }
}

export interface ManualBuyConfirmInput extends ManualOrderAccountInput {
  /** 종목명 */
  name: string
  /** 실제로 주문에 실릴 수량(호출부가 이미 계산해 둔 값 — 여기서 만들지 않는다) */
  qty: number
  /** 브리지 실시세. 없으면 호출부가 먼저 막는다. */
  currentPrice: number
  /** 전략의 투입 규모 단위·값 — 원일 수도, 잔고 %·계약 수일 수도 있다. */
  entrySizeType?: string | null
  entrySizeValue?: number | null
  assetClass?: string | null
}

/** 국내주식 브리지 주문이라 정산 통화는 원이다. */
function won(v: number): string {
  return Number.isFinite(v) ? paperMoney(v, 'kr_stock') : '—'
}

/**
 * 확인창에 띄울 여러 줄 문구.
 *
 * - 맨 위: **어느 계좌로 나가는가**(`orderAccountLine` 브리지 갈래) — 계좌를 잘못
 *   고른 것은 수량·금액을 아무리 확인해도 여기서만 잡힌다
 * - 1줄: 무엇을
 * - 2줄: **실제로 나갈 돈** = 현재가 × 수량 (반올림하지 않는다)
 * - 3줄: 전략 투입 한도 — 2줄과 다른 값이므로 따로 적는다
 * - 4줄: 시장가라 체결가가 다를 수 있다는 사실
 */
export function manualBuyConfirmText(p: ManualBuyConfirmInput): string {
  const estimate = p.qty * p.currentPrice
  const limit = scheduledSizeText(p.entrySizeType, p.entrySizeValue, p.assetClass)

  const lines = [
    `${p.name} 수동 매수`,
    `${p.qty.toLocaleString('ko-KR')}주 시장가 · 약 ${won(estimate)} (현재가 ${won(p.currentPrice)} × ${p.qty.toLocaleString('ko-KR')}주)`,
  ]
  if (limit !== '—') lines.push(`전략 투입 한도 ${limit}`)
  lines.push('', '시장가 주문이라 체결가는 달라질 수 있습니다. 주문할까요?')
  return withOrderAccount(lines.join('\n'), bridgeAsk(p))
}

/**
 * 투입금으로 1주도 못 사는 경우의 사유.
 *
 * ★기존 문구는 금액이 아닌 갈래에서 틀린 말을 했다★ 「투입금이 현재가보다
 * 작습니다」는 잔고 20%·3계약을 '금액' 이라고 부르는 말이다. 그 갈래에서는
 * 이 화면이 그 단위로 주문 수량을 못 낸다는 사실을 그대로 말한다.
 */
export function manualBuyTooSmallText(p: {
  entrySizeType?: string | null
  entrySizeValue?: number | null
  assetClass?: string | null
  currentPrice: number
}): string {
  const st = (p.entrySizeType || '').toLowerCase()
  const size = scheduledSizeText(p.entrySizeType, p.entrySizeValue, p.assetClass)
  if (st === 'percent_balance' || st === 'shares') {
    return `이 전략의 투입 규모는 «${size}» 라 수동 매수 금액을 계산할 수 없습니다 — 예약매매 엔진에 맡기거나 주문 화면에서 직접 수량을 넣어주세요`
  }
  return `투입금 ${size} 이 현재가 ${won(p.currentPrice)} 보다 작아 1주도 살 수 없습니다`
}

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * 전략과 인스턴스의 **자산군이 어긋나는 경우**의 문구.
 *
 * ★왜 있나 — 이것도 지어낸 문제가 아니다★
 * 전략 목록(`GET /api/scheduled`)은 **계정 전체**를 준다. 백엔드
 * `scheduled_strategy.py:1148` 의 `list_scheduled` 는 `user_id` 로만 거르고
 * 인스턴스로는 안 거른다. 그런데 이 패널의 수동 주문 버튼은 **활성 인스턴스**가
 * 국내주식일 때 켜진다(`isDomesticStock`). 즉 국내주식 인스턴스가 켜진 채
 * 코인·미국주식 전략 행을 고르면 버튼이 그대로 떠 있다.
 *
 * ★브리지가 그 심볼에 무엇을 주는지 실제로 셌다★ 브리지의 `get_quote`
 * (`broker_bridge/bridge_server.py:621`)는 opt10001 TR 응답이 채운
 * `_cache["quotes"]` 만 돌려준다 — 키움에 없는 `KRW-BTC`·`AAPL` 은 응답이 없으니
 * `{ok:false, error:"no data"}` 다(mock 모드도 `--mock-code` 한 종목만 채운다).
 * 그래서 **수동 매수는 `currentPrice === null` 에서 먼저 막힌다.**
 *
 * 남는 것은 **틀린 사유**였다. 그때 뜨던 토스트는
 * 「현재가 조회 불가 — 키움 브리지 연결을 확인해주세요」다. 브리지는 멀쩡한데
 * 고객은 브리지를 껐다 켜고 재로그인하며 헤맨다 — 원인이 브리지가 아니라
 * **고른 전략이 키움 종목이 아니라는 것**이기 때문이다.
 *
 * ★모르면 어긋났다고 말하지 않는다(§178)★ 자산군 판정은 새로 만들지 않고
 * `fillAssetClass` 한 벌을 쓴다. 그쪽이 `null`(구 백엔드 + 판별 불가 심볼)이면
 * 여기도 `null` 을 내고, 부르는 쪽은 지금까지의 브리지 문구를 그대로 쓴다.
 *
 * ★주문 경로는 이 파일이 건드리지 않는다★ 여기는 **문구만** 만든다. 버튼을
 * 자산군으로 거는 것은 실행 경로 변경이라 이 조각이 하지 않는다.
 */

/** 화면에 적을 자산군 이름. 모르면 `null`. */
const SCOPE_LABEL: Record<string, string> = {
  stock: '국내주식',
  us_stock: '미국주식',
  crypto: '코인(원화)',
  spot: '코인(현물)',
  futures: '코인 선물',
  kr_futures: '국내 선물',
  kr_options: '국내 옵션',
}

/**
 * 고른 전략이 **키움 브리지가 다루지 못하는 자산군**이면 그 이름을 낸다.
 * 국내주식이거나 판단 근거가 없으면 `null`(= 어긋났다고 말하지 않는다).
 */
export function manualOrderScopeLabel(p: {
  assetClass?: string | null
  symbol?: string | null
}): string | null {
  const ac = fillAssetClass(p.assetClass, p.symbol)
  if (!ac || ac === 'stock') return null
  return SCOPE_LABEL[ac] ?? null
}

/**
 * 버튼 위에 상시로 띄울 한 줄. 어긋나지 않으면 `null`(아무것도 안 띄운다).
 *
 * 버튼을 막지는 않는다 — 막는 것은 실행 경로다. 대신 **어디로 나가는 주문인지**
 * 를 누르기 전에 말해 준다.
 */
export function manualOrderScopeNote(p: {
  assetClass?: string | null
  symbol?: string | null
}): string | null {
  const label = manualOrderScopeLabel(p)
  if (!label) return null
  return `선택한 전략은 ${label} 입니다 — 아래 수동 주문은 활성 인스턴스(국내주식·키움 브리지)로 나갑니다`
}

/**
 * 현재가를 못 받았을 때의 사유.
 *
 * 자산군이 어긋난 것이 원인이면 **그렇게 말한다.** 아니면 지금까지대로
 * 브리지 연결을 물어본다(그때는 실제로 브리지 문제다).
 */
export function manualBuyNoPriceText(p: {
  name: string
  assetClass?: string | null
  symbol?: string | null
}): string {
  const label = manualOrderScopeLabel(p)
  if (!label) return '현재가 조회 불가 — 키움 브리지 연결을 확인해주세요'
  return `«${p.name}» 는 ${label} 전략이라 키움 브리지가 현재가를 주지 않습니다 — 브리지 문제가 아닙니다. 이 화면의 수동 주문은 국내주식 전용이고, 이 전략은 예약매매 엔진이 처리합니다`
}

/**
 * ─────────────────────────────────────────────────────────────────────────────
 * **분할매도 · 강제손절** 확인창 문구.
 *
 * ★왜 있나 — 지어낸 문제가 아니다★
 * 이 두 버튼의 확인창은 이랬다:
 *   `${name} 분할매도 (${halfQty}주 시장가)?`
 *   `${name} 전량 강제손절 (${holdingQty}주 시장가)?\n이 작업은 되돌릴 수 없습니다.`
 * 바로 다음 줄이 `orderSell(...)` 다 — [확인] 을 누르면 **보유가 시장가로 나간다.**
 * 그런데 이 문구는 두 가지를 말하지 않는다.
 *
 * 1. **어느 계좌인가.** 이 버튼들은 `isDomesticStock` 으로만 켜지고 `isMock` 을
 *    보지 않는다 — 수동 매수와 똑같이 **실계좌에서도 뜬다**. 모의인 줄 알고
 *    전량 손절을 누르는 일이 없어야 한다. ★그런데 그 계좌를 정하는 것은 탭의
 *    `isMock` 이 아니라 브리지 로그인이다(맨 위 ⓚ 주석)★ — `orderSell` 은
 *    계좌번호를 안 싣는다. 그래서 「모의계좌」라고 단정하지 않고
 *    `lib/orderAccountLine` 의 브리지 갈래를 그대로 쓴다.
 * 2. **어느 자산군 전략인가.** 전략 목록은 계정 전체라(`list_scheduled` 는
 *    `user_id` 로만 거른다) 국내주식 인스턴스가 켜진 채 코인·미국주식 행을 고를 수
 *    있다. 수동 매수는 `currentPrice === null` 가드에 먼저 걸리지만 **이 두 버튼은
 *    `currentPrice` 를 아예 안 본다** — 거는 것은 `holdingQty` 하나다.
 *
 * ★브리지가 그 심볼을 거르는지 실제로 셌다 — 거르지 않는다★
 * `bridge_server.py:995~1006` 의 `/order/sell` 은 `code`·`qty` 유무와 `qty > 0`,
 * 지정가일 때 `price > 0` 만 본다. 심볼은 한 번도 안 본다. `order_sell`(`:741`)은
 * 그 `code` 를 그대로 `SendOrder` 에 넘긴다. 거절 여부는 키움 OCX 가 정한다.
 *
 * ★그래서 이 파일은 막지 않는다★ 버튼을 자산군으로 거는 것은 **실행 경로**다.
 * 여기는 **문구만** 만든다 — `code`·`qty`·`order_type`·`price` 와 `orderSell`
 * 호출은 호출부 그대로다. 되돌릴 수 없는 주문 앞에서 고객이 스스로 멈출 수 있게
 * **무엇이 · 어디로** 나가는지만 말한다.
 *
 * ★수량 단위를 여기서 만들지 않는다★ `scheduledQtyText` 한 벌을 그대로 쓴다
 * (0.0031 BTC 를 '0.003주' 라고 부르던 병은 `fillAssetClass` 주석에 남아 있다).
 * 자산군을 모르면(`fillAssetClass` 가 `null`) 어긋났다고 **말하지 않는다**(§178).
 */
export function manualSellConfirmText(p: ManualOrderAccountInput & {
  name: string
  /** 실제로 주문에 실릴 수량(호출부가 이미 계산해 둔 값 — 여기서 만들지 않는다) */
  qty: number
  /** 절반인가 전량인가 */
  kind: 'half' | 'all'
  assetClass?: string | null
  symbol?: string | null
}): string {
  const action = p.kind === 'all' ? '전량 강제손절' : '분할매도'
  const ac = fillAssetClass(p.assetClass, p.symbol)
  const qty = scheduledQtyText(p.qty, ac)
  const label = manualOrderScopeLabel({ assetClass: p.assetClass, symbol: p.symbol })

  const lines = [
    `${p.name} ${action}`,
    qty === '—' ? '시장가' : `${qty} 시장가`,
  ]
  if (label) {
    lines.push(
      `«${p.name}» 는 ${label} 전략인데 이 주문은 활성 인스턴스(국내주식·키움 브리지)로 나갑니다`,
    )
  }
  if (p.kind === 'all') lines.push('이 작업은 되돌릴 수 없습니다.')
  lines.push('', '시장가 주문이라 체결가는 달라질 수 있습니다. 주문할까요?')
  return withOrderAccount(lines.join('\n'), bridgeAsk(p))
}
