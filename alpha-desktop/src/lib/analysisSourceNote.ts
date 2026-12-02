/**
 * analysisSourceNote — 「AI 종합분석」이 어느 시장의 숫자인지(순수 모듈)
 *
 * ★백엔드는 코인이면 업비트 원화(KRW) 마켓만 본다★
 * `app/ai/stock_analysis_ai.py` 의 캔들(`_fetch_coin_candles`)도 호가
 * (`build_orderbook_section_coin`)도 전부 `UPBIT_BASE` 한 곳이다. 그런데 이 창은
 * 글로벌(USDT) 계좌·빗썸/코인원 계좌에서도 똑같이 열리고(`StockInfoBar.tsx:532`),
 * 창 안에는 통화도 거래소도 한 글자가 없다 — 바이낸스 USDT 계좌 고객이
 * 「현재가 158,000,000」을 자기 시장 값으로 읽는다.
 *
 * ★이 규칙은 이 코드베이스가 이미 못박아 둔 것이다★ `coinmarket.ts:90` 주석 —
 * 「글로벌 인스턴스의 거래 대상은 USDT 마켓 … 업비트 KRW 시세로 표시하지 않음」.
 * 시세 바는 그 규칙대로 값 옆에 통화·거래소를 적는다(`StockInfoBar.tsx:427`).
 * 이 창만 안 적고 있었다.
 *
 * ★분석 소스를 바꾸지 않는다★ 그건 백엔드 일이다. 여기서는 **있는 사실만 적는다** —
 * 지금 보는 숫자가 어디 것이고, 지금 계좌가 어디인가. 지어내지 않고(§178),
 * 얼마나 차이 나는지도 말하지 않는다(모르는 값이다).
 *
 * ★2026-09-03 조각 ㋿¹⁸ — 백엔드가 소스를 고쳤다★ 이제 글로벌(USDT) 계좌는 그 거래소
 * 공개 실데이터를 본다(`stock_analysis_ai.analyze(symbol, exchange)`). 그래서 위
 * 「업비트 KRW」는 **더 이상 짐작으로 적으면 안 된다** — 짐작이 곧 거짓이 된다.
 * 응답의 `source_market`(백엔드가 실제로 본 시장)이 오면 그것을 따르고, 안 오면
 * (구버전 백엔드·심볼 미탑재) 종전 판정을 그대로 쓴다.
 *
 * ★주식은 아무 말도 안 한다★ 이 바의 종목 검색은 KRX 뿐이고(`paper_trading.py:360`)
 * 백엔드도 같은 KRX 실데이터를 본다 — 고객이 새로 읽을 것이 0이면 안 적는다.
 */
export type AnalysisSourceNote =
  | { kind: 'none' }
  | { kind: 'info' | 'warn'; text: string }

/** 백엔드 응답의 `source_market` — 이 분석이 **실제로 본** 시장. */
export interface AnalysisSourceMarket {
  exchange?: string | null
  symbol?: string | null
  /** 정산통화. 'KRW' | 'USDT' … */
  quote?: string | null
  market_type?: string | null
}

const UPBIT_SOURCE = '이 분석은 업비트 원화(KRW) 마켓 실데이터입니다.'

export function analysisSourceNote(input: {
  asset: 'stock' | 'coin'
  assetClass?: string | null
  /** 지금 계좌가 보는 거래소 표시명(`krExchangeLabel`·`exchangeDisplayName` 한 벌). */
  accountLabel?: string | null
  /** 백엔드가 실제로 본 시장. 없으면(구버전 백엔드) 종전 판정으로 떨어진다. */
  sourceMarket?: AnalysisSourceMarket | null
}): AnalysisSourceNote {
  if (input.asset !== 'coin') return { kind: 'none' }
  const label = (input.accountLabel ?? '').trim()
  const isGlobal = input.assetClass === 'spot' || input.assetClass === 'futures'

  // ── 백엔드가 본 시장이 실려 왔으면 그것이 사실이다(짐작보다 앞선다) ──────────
  const quote = (input.sourceMarket?.quote ?? '').trim().toUpperCase()
  if (quote === 'USDT') {
    // 글로벌 계좌 = 분석 소스와 같은 시장. 고객이 새로 읽을 것이 0이면 안 적는다.
    if (isGlobal) return { kind: 'none' }
    // 원화 계좌인데 USDT 소스가 왔다 — 통화가 다르다는 사실만 적는다.
    const who = label ? `지금 계좌는 ${label}` : '지금 계좌는 원화(KRW) 마켓'
    return { kind: 'warn', text: `이 분석은 USDT 마켓 실데이터입니다. ${who}입니다 — 통화·가격이 다릅니다.` }
  }

  // 글로벌(USDT) — 통화부터 다르다. 숫자를 그대로 읽으면 자릿수가 통째로 틀린다.
  if (isGlobal) {
    const who = label ? `지금 계좌는 ${label} USDT 마켓입니다` : '지금 계좌는 USDT 마켓입니다'
    return { kind: 'warn', text: `${UPBIT_SOURCE} ${who} — 가격·호가가 다릅니다.` }
  }

  // 국내 원화 계좌 — 통화는 같지만 거래소가 다르면 호가가 다르다.
  if (label && label !== '업비트') {
    return { kind: 'info', text: `${UPBIT_SOURCE} 지금 계좌는 ${label}입니다 — 거래소마다 가격·호가가 다릅니다.` }
  }

  // 업비트 원화 계좌 = 분석 소스와 같은 시장. 새로 읽을 것이 없다.
  return { kind: 'none' }
}
