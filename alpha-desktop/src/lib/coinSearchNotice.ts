/**
 * coinSearchNotice — 코인 종목 검색이 "왜 한 줄도 안 뜨는지" 를 정하는 순수 함수.
 *
 * ★고객이 겪던 일★ 코인 인스턴스에서 검색창에 `비트코인` 을 치면 아무 일도 안
 * 일어났다. 목록도, 오류도, 스피너도 없었다.
 *  - `fetchCryptoMarkets` 가 HTTP 실패·네트워크 끊김·형식 불일치를 **전부 빈 배열**로
 *    바꿔 돌려줬다(`coinmarket.ts` — `if (!r.ok) return []` / `catch { return [] }`).
 *  - 화면(`StockInfoBar`)은 그 빈 배열로 검색해 0건을 얻고,
 *    `{open && matches.length > 0 && …}` 이라 **드롭다운 자체를 안 띄웠다.**
 * 주식 검색은 번들 목록(`data/stocks.ts`)이 있어 백엔드가 죽어도 계속 찾아지지만
 * 코인 검색은 이 한 번의 호출이 **유일한 출처**다. 그래서 서버가 500 을 내면
 * 고객은 "이 거래소엔 비트코인이 없나 보다" 로 읽었다 — 실패를 시장에 대한
 * 사실(그것도 말없는 사실)로 위장한 것이다(§178).
 *
 * 그래서 갈래를 나눠 각각 사실만 말한다. 말할 것이 없으면 `null` 이고,
 * 그때 화면은 예전과 똑같다. 문장을 여기서만 만들고 화면은 그대로 띄운다 —
 * 같은 실패에 두 벌의 말이 생기지 않게(`coinTickChart.ts` 와 같은 방식).
 */

/** 코인 마켓 목록 조회가 실패한 갈래. 성공이면 null 이다. */
export type CoinMarketsFailure =
  /** 서버가 응답은 했으나 2xx 가 아니다. */
  | { kind: 'http'; status: number }
  /** 서버에 닿지 못했거나 도중에 끊겼다(타임아웃 포함). */
  | { kind: 'network'; message: string }
  /** 200 인데 목록 형식을 알아볼 수 없다. */
  | { kind: 'shape' }

export type CoinSearchNoticeInput = {
  /** 고객이 친 검색어(원문 그대로 — 다듬는 것은 이 함수가 한다). */
  query: string
  /** 마켓 목록을 아직 받는 중인가. */
  loading: boolean
  /** 조회 실패 갈래. 성공했으면 null. */
  failure: CoinMarketsFailure | null
  /** 받아 둔 마켓 종목 수. */
  marketCount: number
  /** 검색어에 걸린 종목 수. */
  matchCount: number
}

/** 검색창 아래에 띄울 안내 한 줄. 재시도 버튼을 함께 낼지도 여기서 정한다. */
export type CoinSearchNotice = {
  text: string
  /** 고객이 손으로 다시 부를 수 있는 상황인가(실패·빈 목록일 때만 true). */
  canRetry: boolean
}

/**
 * 코인 검색 결과가 비었을 때 낼 말 한 줄. 낼 말이 없으면 `null`.
 *
 * ★없는 원인을 지어내지 않는다★ 실패 갈래를 모르면(=failure 가 null) 실패했다고
 * 말하지 않고, 목록이 몇 개였고 거기서 못 찾았다는 사실만 말한다.
 */
export function coinSearchNotice(input: CoinSearchNoticeInput): CoinSearchNotice | null {
  const { loading, failure, marketCount, matchCount } = input
  const query = input.query.trim()

  // 아무것도 안 쳤으면 예전처럼 아무 말도 안 한다.
  if (!query) return null
  // 찾은 것이 있으면 목록이 곧 답이다.
  if (matchCount > 0) return null

  if (loading) {
    return { text: '코인 목록을 불러오는 중입니다...', canRetry: false }
  }

  if (failure) {
    if (failure.kind === 'http') {
      return {
        text: `코인 목록을 불러오지 못했습니다 (HTTP ${failure.status}) — `
          + '검색 결과가 없다는 뜻이 아닙니다.',
        canRetry: true,
      }
    }
    if (failure.kind === 'network') {
      const why = failure.message.trim() || '서버에 닿지 못했습니다.'
      return { text: `코인 목록을 불러오지 못했습니다 — ${why}`, canRetry: true }
    }
    return { text: '코인 목록 응답을 알아볼 수 없어 검색하지 못했습니다.', canRetry: true }
  }

  if (marketCount <= 0) {
    return { text: '거래소가 코인 목록을 0개로 회신했습니다 — 검색할 종목이 없습니다.', canRetry: true }
  }

  return { text: `'${query}' 와 일치하는 코인이 없습니다 (${marketCount}종목에서 찾음).`, canRetry: false }
}
