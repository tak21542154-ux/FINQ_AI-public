/**
 * 멀티호가 그리드의 **글로벌(USDT) 셀**이 무엇을 물어야 하고 무엇이라고 적어야 하는지.
 *
 * ★왜 파일을 따로 두는가★ `MultiOrderbook.tsx` 는 컴포넌트라 단위 테스트로 못 박기
 * 어렵다. 이 셀이 틀리면 고객은 **다른 시장의 호가벽**을 보고 지정가를 정한다
 * (콜론 하나가 현물과 무기한 선물을 가른다 — `coinmarket.ts:toCcxtSymbol`).
 * 그래서 판단만 순수 함수로 떼어 테스트로 고정한다.
 */
import { exchangeDisplayName } from './quoteExchange'

/**
 * 이 셀이 물어야 할 시장 — **현물이냐 무기한 선물이냐.**
 *
 * ★인스턴스가 최우선이다★ 고객이 붙여 둔 인스턴스가 선물이면 선물 호가를 봐야 한다.
 * 인스턴스 정보가 없을 때만 코드 모양으로 본다 — ccxt 통일 심볼에서 콜론은
 * `BASE/QUOTE:SETTLE`(무기한)의 형식 자체이므로 그것만 근거로 삼는다.
 * ★모르면 현물이다 — 그리고 그 추측은 안전하다★ 백엔드 응답의 `market_type` 을
 * `marketTypeAgrees` 가 대조하므로, 틀리게 짚으면 값이 그려지는 대신
 * `market_mismatch` 사유가 뜬다. 추측이 값으로 둔갑하지 않는다(§178).
 */
export function globalCellMarket(
  fromInstance: string | undefined,
  code: string,
): 'spot' | 'futures' {
  if (fromInstance === 'futures') return 'futures'
  if (fromInstance === 'spot') return 'spot'
  return (code ?? '').includes(':') ? 'futures' : 'spot'
}

/**
 * 셀 헤더에 적을 이름 — **어느 심볼의, 어느 거래소 호가인지.**
 *
 * 국내 코인 셀(`BTC/KRW · 업비트`)과 같은 규칙이다. 글로벌도 거래소마다 호가가
 * 갈리므로 거래소를 안 적으면 고객은 자기 거래소의 호가로 읽는다.
 * 거래소를 모르면(빈 문자열) 심볼만 적는다 — 지어내지 않는다.
 */
export function globalCellName(ccxtSymbol: string, exchangeLabel: string | null): string {
  const sym = ccxtSymbol.trim()
  const ex = (exchangeLabel ?? '').trim()
  return ex ? `${sym} · ${ex}` : sym
}

/**
 * 호가를 못 받았을 때, **시세 라우트가 준 현재가를 셀에 쓸 수 있는가**(백로그 조각 ㊿).
 *
 * ★왜 필요한가★ 글로벌 셀의 현재가는 최우선 매수/매도의 중간값이라, 호가가 실패하면
 * 현재가까지 같이 사라졌다(`price: 0` → 셀 헤더가 `-`). 그런데 시세는 **다른 라우트**
 * (`/api/futures/ticker` → `fetchGlobalTickerAcross`)로 살아 있는 경우가 있다 —
 * 실제로 그런 시각이 있었다(`coinmarket.ts` 의 실측: binance 500 · okx 200).
 * 호가가 없다고 현재가까지 지우면, 있는 값을 없다고 말하는 것이다(§178).
 *
 * ★그래서 '둘을 구분해 말할 수 있는가' 를 여기서 정한다★
 * ① `last` 가 실제 양수일 때만 값으로 친다. `0`·`null`·`NaN` 은 값이 아니다 —
 *    시세가 없으면 예전 그대로 빈 상태와 사유다.
 * ② 시세는 거래소를 바꿔 가며 두드리므로(`globalExchangeTryOrder`) **호가를 물은
 *    거래소와 다른 곳**이 값을 줄 수 있다. 그러면 셀 헤더(`BTC/USDT · Binance`)와
 *    값의 출처가 갈린다 — 그때는 `fromLabel` 로 어디 값인지 화면이 밝히게 한다.
 *    같은 거래소면 `null` — 헤더가 이미 적고 있으므로 두 번 말하지 않는다.
 *    비교는 표기 이름으로 한다(`binance`·`binanceusdm` 은 둘 다 'Binance' 다).
 */
export interface CellTickerPrice {
  /** 시세 라우트가 준 현재가. 항상 양수다. */
  price: number
  /** 호가를 물은 거래소와 **다른** 곳이 준 값이면 그 표기 이름. 같으면 null. */
  fromLabel: string | null
}

export function cellPriceFromTicker(
  hit: { ticker?: { last?: number } | null; exchange?: string } | null | undefined,
  requestedExchange: string,
): CellTickerPrice | null {
  const last = hit?.ticker?.last
  if (typeof last !== 'number' || !Number.isFinite(last) || last <= 0) return null

  const gotLabel = exchangeDisplayName(hit?.exchange)
  const reqLabel = exchangeDisplayName(requestedExchange)
  // 응답이 거래소를 안 밝혔으면 물어본 곳으로 본다(`fetchFuturesTickerFrom` 규약).
  const sameExchange = !gotLabel || gotLabel === reqLabel
  return { price: last, fromLabel: sameExchange ? null : gotLabel }
}

/**
 * 그리드 전체가 **같은 거래소**를 보고 있는가 — 그러면 거래소는 셀마다가 아니라
 * 패널 상단에 한 번만 적는다(백로그 조각 ㋵‴).
 *
 * ★왜 필요한가 — 셀 헤더가 구조적으로 모자라기 때문이다★ `globalCellName` 은
 * `BTC/USDT:USDT · OKX` 처럼 심볼 + 거래소를 한 줄로 잇는다(19자·127.1px 실측).
 * 4×2 배치의 셀폭 121px 에서 헤더가 이름에 줄 수 있는 최대가 109px 이라
 * **헤더를 통째로 줘도 안 들어간다** — 조각 ㋵″ 가 헤더의 중복 현재가를 빼고도
 * 남은 1건이 이것이었다. 폭을 더 짜낼 자리가 없으니 **자리를 옮긴다.**
 *
 * ★옮겨도 되는 근거★ 호가를 물을 거래소(`exchangeIdFor`)는 **활성 인스턴스 하나**로
 * 정해져 그리드 전체가 같은 값이다(`MultiOrderbook.tsx` 의 `globalExchange`).
 * 셀마다 다시 적는 것은 같은 말을 8번 하는 것이고, 그 중복이 이름의 몫을 먹는다.
 *
 * ★거짓말하지 않는 조건을 여기서 못 박는다(§178)★
 * ① 인스턴스가 없으면 셀 모드가 코드 모양으로 갈려(`resolveMode`) 국내 코인·주식이
 *    섞일 수 있다. 그때 상단에 거래소 하나를 적으면 **주식·업비트 셀까지 그 거래소로
 *    읽힌다** — 보이는 셀이 전부 글로벌일 때만 적는다.
 * ② 거래소를 모르면(빈 문자열) 적지 않는다. 셀도 예전처럼 심볼만 적는다.
 * ③ 셀이 하나도 없으면 적을 대상이 없다.
 * 셋 중 하나라도 걸리면 `null` — 그러면 화면은 예전 그대로 셀마다 거래소를 적는다.
 */
export function globalGridExchangeLabel(
  modes: readonly string[],
  exchangeLabel: string | null,
): string | null {
  const ex = (exchangeLabel ?? '').trim()
  if (!ex) return null
  if (modes.length === 0) return null
  if (!modes.every((m) => m === 'coin_global')) return null
  return ex
}
