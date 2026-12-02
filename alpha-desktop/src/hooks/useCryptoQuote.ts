// 심볼당 공유 폴러(`lib/cryptoQuoteHub.ts`)를 구독하는 훅 (2026-11-02, 토니 지시)
//
// 컴포넌트는 이 훅만 부르면 된다 — 실제로 네트워크를 두드리는 인터벌은 같은 심볼을
// 보는 다른 컴포넌트와 공유한다(ref-count, 허브 쪽 설명 참고). 훅은 구독/해지와
// "심볼이 바뀌면 지난 심볼의 값을 들고 있지 않는다" 만 책임진다.
//
// ★심볼이 바뀌면 렌더 중에 즉시 지운다★ `useEffect` 안에서 지우면 한 프레임 동안
// (커밋은 되지만 effect 가 아직 안 돈) **이전 심볼의 값이 새 심볼 이름 아래 그대로
// 남는다** — 특히 `StockInfoBar` 처럼 로딩 상태로 가리지 않고 값을 바로 그리는
// 화면에서는 실제로 보이는 거짓 숫자가 된다(§178). React 가 공식으로 권하는 "props
// 변화에 맞춰 state 를 되돌리는" 패턴(렌더 중 `setState` 호출)을 그대로 쓴다 —
// 렌더 중 호출은 다음 커밋 전에 한 번 더 렌더해 화면에는 한 번도 안 보인다.
import { useEffect, useState } from 'react'
import {
  subscribeKrOrderbook, subscribeGlobalOrderbook, subscribeKrTicker, subscribeGlobalTicker,
} from '../lib/cryptoQuoteHub'
import type {
  KrOrderbookResult, GlobalOrderbookResult, KrTickerResult, GlobalTickerAcrossResult,
} from '../api/coinmarket'

type Subscriber<T> = (symbol: string, exchange: string, listener: (result: T) => void) => () => void

function useSharedQuote<T>(subscribe: Subscriber<T>, symbol: string | null, exchange: string): T | null {
  const key = symbol ? `${symbol}::${exchange}` : null
  const [trackedKey, setTrackedKey] = useState(key)
  const [result, setResult] = useState<T | null>(null)
  if (key !== trackedKey) {
    setTrackedKey(key)
    setResult(null)
  }

  // ★`subscribe` 를 의존성에 넣어도 안전하다★ 네 구독 함수는 모듈 레벨 상수라
  // 참조가 매 렌더 바뀌지 않는다 — effect 가 불필요하게 재생성되지 않는다.
  useEffect(() => {
    if (!symbol) return
    return subscribe(symbol, exchange, (res) => setResult(res))
  }, [subscribe, symbol, exchange])

  return result
}

/** 국내(KRW) 코인 호가. `symbol` 이 `null` 이면 구독하지 않는다(다른 자산군·종목 미선택). */
export function useKrOrderbook(symbol: string | null, exchange: string): KrOrderbookResult | null {
  return useSharedQuote(subscribeKrOrderbook, symbol, exchange)
}

/** 글로벌(USDT) 코인 호가. */
export function useGlobalOrderbook(symbol: string | null, exchange: string): GlobalOrderbookResult | null {
  return useSharedQuote(subscribeGlobalOrderbook, symbol, exchange)
}

/** 국내(KRW) 코인 시세. */
export function useKrTicker(symbol: string | null, exchange: string): KrTickerResult | null {
  return useSharedQuote(subscribeKrTicker, symbol, exchange)
}

/** 글로벌(USDT) 코인 시세(후보 거래소 순회는 허브 안에서 그대로 일어난다). */
export function useGlobalTicker(symbol: string | null, exchange: string): GlobalTickerAcrossResult | null {
  return useSharedQuote(subscribeGlobalTicker, symbol, exchange)
}
