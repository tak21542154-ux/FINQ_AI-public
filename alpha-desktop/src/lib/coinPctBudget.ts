/**
 * coinPctBudget — 코인·글로벌 거래소 주문 패널 **% 버튼이 무엇의 몇 %인가** 한 벌.
 *
 * 왜 있나(2026-09-05 조각 ㋿¹⁹², BACKLOG 의 ㋿¹⁹¹′ 가 「먼저 재라」로 열어 둔 자리):
 *
 * `CoinOrderPanel` 의 % 기준은 `activeInstance.totalAsset` 이었다. 그 값은 하이드레이트가
 * `GET /api/instances/{id}/crypto-balance` 의 `total_eval_krw`(예수금 + 코인평가)로 채운
 * **총 평가금액**이다(`useInstanceHydrate.ts`). 즉 **이미 코인으로 바꿔 둔 돈과 미체결
 * 주문에 묶인 돈까지** 포함한다 — 매수에 쓸 수 있는 돈이 아니다.
 *
 * 그래서 예수금 1,000 USDT · 코인평가 9,000 USDT 인 계좌에서 [100%] 를 누르면 화면은
 * 10,000 USDT 어치 수량을 넣는다. 그 주문은 거래소가 잔고부족으로 되돌린다 — 고객은
 * 화면이 스스로 넣어 준 수량이 왜 거절당하는지 알 방법이 없다.
 *
 * ★같은 화면이 정답을 이미 들고 있었다★ 바로 아랫줄 「매매가능 (예수금)」이 같은 라우트의
 * `available_krw`(글로벌은 정산 통화의 `free`)를 이미 그리고 있다. 화면이
 * 「매매가능 1,000 USDT」를 띄우면서 [100%] 는 10,000 USDT 로 계산하던 셈이다.
 *
 * ★국내 코인도 같았다★ `totalAsset` 은 자산군을 안 보므로 업비트도 총평가였다 — 국내주식
 * `OrderPanel` 만 같은 자리에서 `deposit`(예수금)을 쓰고 있었다. 그러니 이건 글로벌 갈래가
 * 만든 병이 아니라 **코인 패널 전체의 원래 자리**이고, 고치면 국내 수량도 함께 바뀐다.
 *
 * ★못 받았으면 총평가로 조용히 갈아타지 않는다★ 그게 정확히 종전 동작이고, 고객은 그
 * 숫자가 매매가능인 줄 안다(§178). 매매가능을 모르면 **수량을 만들지 않고 사유를 낸다** —
 * 사유 문장은 이미 그 줄이 쓰는 것(`instanceAssetNote`)을 그대로 옮긴다.
 *
 * ★매도도 이제 제 기준을 쓴다(2026-09-05 조각 ㋿¹⁹³)★ 매도의 올바른 기준은 원화·USDT 가
 * 아니라 **보유 수량**이다. 직전 회차는 「이 패널에 그 값이 없다」고 적고 물러났는데,
 * 재 보니 **이미 오고 있었다** — 같은 응답의 `holdings[].balance` 다(`coinHeldQty` 참고).
 * 그래서 매도 기준은 금액이 아니라 수량이고, 이 함수는 그때 `kind:'qty'` 를 낸다.
 *
 * ★선물(`futures`)은 종전 그대로다★ 매도 = 숏 **진입**이라 보유 수량과 무관하고,
 * ccxt 선물 지갑은 `balance` 에 포지션이 담기지 않아 `holdings` 가 빈 배열이다 —
 * 여기에 보유 기준을 걸면 멀쩡한 숏 주문의 % 버튼이 죽는다.
 *
 * ★새 표기 규칙 0개★ 금액 문자열은 같은 패널이 이미 쓰는 `coinAvailableText`
 * (글로벌 2자리 USDT · 국내 0자리 KRW) 한 벌이다 — 환율은 한 번도 곱하지 않는다.
 */
import type { AssetClass } from '../types'
import { coinAvailableText } from './coinAvailableText'
import { coinHeldQty, coinSellableQty, type HeldRow } from './coinHeldQty'
import { ccxtBase } from '../api/coinmarket'

/** 「매매가능 (예수금)」 줄이 쓰는 조회 상태 — 판정을 두 벌로 만들지 않으려 그대로 받는다. */
export type CoinAvailState = 'idle' | 'disconnected' | 'loading' | 'ok' | 'error'

export interface CoinPctBudgetInput {
  /** 매수/매도 — 매도는 종전 그대로다. */
  side: 'buy' | 'sell'
  assetClass: AssetClass | undefined
  /** 이 자산군에 매매가능을 물을 수 있는가(`hasCryptoBalanceRoute`). 아니면 종전 그대로. */
  canAsk: boolean
  availState: CoinAvailState
  /** 조회된 매매가능 잔고. 정산 통화 그대로(글로벌은 USDT) — 환율 없음. */
  avail: number | null
  /** 조회 실패 사유 — 화면 아랫줄이 이미 그리는 그 문장 그대로. 없으면 null. */
  availNote: string | null
  /** 인스턴스 총 평가금액. 비대상 자산군·선물 매도의 기준값(종전 그대로). */
  totalAsset: number
  /** 같은 응답의 보유 목록. 못 받았으면 `null`(모른다) — 매도 갈래만 읽는다. */
  holdings?: HeldRow[] | null
  /** 선택된 종목코드(`KRW-BTC`·`BTCUSDT`…). 없으면 어느 코인을 파는지 모른다. */
  code?: string | null
}

export type CoinPctBudget =
  /** 이 **금액**의 몇 % 로 수량을 계산하라(매수). */
  | { kind: 'ok'; budget: number; caption: string }
  /** 이 **수량**의 몇 % 를 그대로 넣어라(매도 — 가격으로 나누지 않는다). */
  | { kind: 'qty'; held: number; symbol: string; caption: string; basisLabel: string }
  /** 수량을 계산하지 않는다 — 왜 못 하는지. */
  | { kind: 'notice'; note: string; caption: string }

const LOADING_NOTE = '매매가능 잔고를 아직 조회하는 중입니다. 잠시 후 다시 눌러 주세요.'
const DISCONNECTED_NOTE =
  '매매가능 잔고를 받지 못했습니다 — 인스턴스가 서버에 연결되어 있지 않습니다. 연결한 뒤 다시 눌러 주세요.'
const UNKNOWN_NOTE = '매매가능 잔고를 받지 못해 주문 수량을 계산할 수 없습니다.'

/** 매도 갈래 — 사유는 매수와 같은 조회 한 벌에서 나온다(새 어휘 최소). */
const SELL_LOADING_NOTE = '보유 수량을 아직 조회하는 중입니다. 잠시 후 다시 눌러 주세요.'
const SELL_DISCONNECTED_NOTE =
  '보유 수량을 받지 못했습니다 — 인스턴스가 서버에 연결되어 있지 않습니다. 연결한 뒤 다시 눌러 주세요.'
const SELL_UNKNOWN_NOTE = '보유 수량을 받지 못해 주문 수량을 계산할 수 없습니다.'
/** 종목을 안 골랐을 때 — 매수 갈래(`coinPctQty`)가 이미 쓰는 문장 그대로. */
// 잔고와 무관한 유일한 사유다 — `lib/coinPctNoticeScope` 가 이 상수를 그대로 견준다.
export const NO_STOCK_NOTE = '종목을 먼저 선택해 주세요.'

/** 수량 표기 — 같은 패널의 `coinPctQty` 와 같은 규칙(최대 8자리). 새 규칙 0개. */
export function coinQtyText(qty: number): string {
  return qty.toLocaleString(undefined, { maximumFractionDigits: 8 })
}

/** 종전 캡션 — 글자까지 그대로 둔다(비대상 자산군·선물 매도). */
function totalCaption(totalAsset: number, ac: AssetClass | undefined): string {
  return `잔고 ${coinAvailableText(totalAsset, ac)} 기준`
}

/**
 * 매도 갈래 — 기준은 **보유 수량**이다(조각 ㋿¹⁹³).
 *
 * ★못 받았으면 금액으로 조용히 갈아타지 않는다★ 그게 정확히 종전 동작이고, 고객은
 * 그 수량이 보유 기준인 줄 안다(§178). 조회 상태는 매매가능 줄과 **같은 한 벌**을
 * 쓴다 — 둘 다 같은 응답(`crypto-balance`)에서 한 번에 온다.
 */
function sellBasis(input: CoinPctBudgetInput): CoinPctBudget {
  //  ★총평가(`totalAsset`)는 읽지 않는다★ 매도 기준은 금액이 아니라 수량이다.
  const { availState, availNote, holdings, code } = input
  const base = code ? ccxtBase(code) : null

  // 값을 모르면 캡션에 수량을 적지 않는다 — 총평가를 보유인 척 보이게 하는 자리다.
  const caption = base ? `보유 ${base} 기준` : '보유 수량 기준'

  if (availState === 'loading') return { kind: 'notice', note: SELL_LOADING_NOTE, caption }
  if (availState === 'disconnected') {
    return { kind: 'notice', note: SELL_DISCONNECTED_NOTE, caption }
  }
  if (!base) return { kind: 'notice', note: NO_STOCK_NOTE, caption }

  const held = availState === 'ok' ? coinHeldQty(holdings, code) : null
  if (held === null) {
    //  사유를 얻은 갈래는 매매가능 줄이 이미 쓰는 문장을 그대로 잇는다(새 어휘 0개).
    return {
      kind: 'notice',
      note: availNote ? `${SELL_UNKNOWN_NOTE} ${availNote}` : SELL_UNKNOWN_NOTE,
      caption,
    }
  }
  if (held <= 0) {
    //  ★'못 받았다' 와 '읽어 보니 0' 은 다르다★ 0 은 팔 것이 없다는 **사실**이다.
    return {
      kind: 'notice',
      note: `${base} 보유 수량이 0 이라 매도 수량을 계산할 수 없습니다. 보유한 종목을 선택해 주세요.`,
      caption,
    }
  }

  //  ★보유가 곧 팔 수 있는 양은 아니다(조각 ㋿¹⁹³′ᵃ³)★ 미체결 매도에 묶인 수량은
  //    지금 주문에 못 넣는다 — 그대로 [100%] 를 보내면 거래소가 **통째로** 되돌린다.
  //    ★안 왔으면 종전 그대로다★ 거래소가 묶인 수량을 안 주면 서버가 키를 안 싣고,
  //    그때 0 으로 넘겨짚으면 팔 수 있는 코인을 못 팔게 막는다.
  const sellable = coinSellableQty(holdings, code)
  //  서버가 보유보다 큰 값을 줘도 보유를 넘지 않는다(수량이다).
  const basis = sellable === null ? held : Math.min(sellable, held)
  const basisLabel = sellable === null ? '보유' : '매도가능'
  if (basis <= 0) {
    //  ★§178 — 「보유 수량이 0」이라고 말하지 않는다★ 들고는 있다. 지금 못 팔 뿐이다.
    //    원인은 단정하지 않는다 — 거래소가 준 칸을 그대로 옮겨 말한다.
    return {
      kind: 'notice',
      note: `${base} 보유 ${coinQtyText(held)} 중 지금 매도할 수 있는 수량이 0 입니다(거래소가 알려준 매도가능 수량). 걸어 둔 매도 주문을 취소한 뒤 다시 눌러 주세요.`,
      caption: `매도가능 0 ${base} 기준`,
    }
  }
  return {
    kind: 'qty',
    held: basis,
    symbol: base,
    caption: `${basisLabel} ${coinQtyText(basis)} ${base} 기준`,
    basisLabel,
  }
}

/**
 * % 버튼의 기준 금액(매수) 또는 기준 수량(매도), 또는 **왜 기준을 못 잡는지**.
 * ★판정을 새로 만들지 않는다★ 호출부가 이미 들고 있는 값만 받아 고르기만 한다.
 */
export function coinPctBudget(input: CoinPctBudgetInput): CoinPctBudget {
  const { side, assetClass, canAsk, availState, avail, availNote, totalAsset } = input

  // 매매가능·보유를 물을 수 없는 자산군, 그리고 **선물 매도(=숏 진입)** — 종전 그대로.
  // 화면이 한 글자도 안 바뀐다.
  if (!canAsk || (side === 'sell' && assetClass === 'futures')) {
    return { kind: 'ok', budget: totalAsset, caption: totalCaption(totalAsset, assetClass) }
  }

  if (side === 'sell') return sellBasis(input)

  const measured = availState === 'ok' && avail != null && Number.isFinite(avail)
  //  값을 모르면 캡션에 숫자를 적지 않는다 — 총평가를 매매가능인 척 보이게 하는 자리다.
  const caption = measured
    ? `매매가능 ${coinAvailableText(avail as number, assetClass)} 기준`
    : '매매가능 잔고 기준'

  if (!measured) {
    if (availState === 'loading') return { kind: 'notice', note: LOADING_NOTE, caption }
    if (availState === 'disconnected') return { kind: 'notice', note: DISCONNECTED_NOTE, caption }
    //  사유를 얻은 갈래는 그 줄이 이미 쓰는 문장을 그대로 잇는다(새 어휘 0개).
    return { kind: 'notice', note: availNote ? `${UNKNOWN_NOTE} ${availNote}` : UNKNOWN_NOTE, caption }
  }

  const v = avail as number
  if (v <= 0) {
    //  ★'못 받았다' 와 '읽어 보니 0' 은 다르다★ 0 을 그대로 `coinPctQty` 에 실으면
    //  「아직 불러오지 못했습니다」라는 **틀린 사유**가 나간다(§178).
    return {
      kind: 'notice',
      note: `매매가능 잔고가 ${coinAvailableText(v, assetClass)} 라 주문 수량을 계산할 수 없습니다. 입금하거나 미체결 주문을 취소하면 주문에 쓸 수 있습니다.`,
      caption,
    }
  }
  return { kind: 'ok', budget: v, caption }
}
