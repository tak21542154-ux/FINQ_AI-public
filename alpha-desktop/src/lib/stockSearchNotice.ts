// PC 상단 종목 검색이 "왜 한 줄도 안 뜨는지" 를 정하는 순수 함수 (2026-09-04 조각 ㋿¹⁴⁷)
//
// ★고객이 겪던 일★ 매매화면 상단 검색창에 번들 목록 밖의 종목을 치면 **아무 일도
// 일어나지 않았다.** 목록도, 오류도 없었다.
//  - 검색은 두 벌이다: 번들 95종목(`data/stocks.ts`, 즉시·오프라인) + 백엔드
//    전종목 검색(`/api/paper-trading/search`, KRX 약 2,900).
//  - 그 백엔드 호출이 `StockInfoBar.tsx` 에서 `catch { setRemoteStocks([]) }` 였다 —
//    401(세션 만료)·404(미배포)·500·타임아웃이 전부 **빈 배열 한 벌**로 합류했다.
//  - 드롭다운 조건이 `matches.length > 0` 이라, 번들에 없는 종목이면 화면에
//    **아무것도 안 떴다.** 고객은 그 침묵을 "그런 종목은 없나 보다" 로 읽는다.
//    번들 95개는 KRX 의 3% 남짓이라 이 오해가 나머지 97% 에서 일어난다(§178).
//  - 서버는 이미 «못 물어봤다»(`available:false` + 사유)와 «물어봤는데 0건»
//    (`available:true`)을 갈라서 준다(`kr_stock_search.py:147·173`). 화면은
//    `items` 만 읽고 그 구분을 통째로 버렸다.
//
// 코인 검색은 같은 병을 `coinSearchNotice` 로 이미 고쳤다 — 반환 모양(`{text, canRetry}`)
// 도 렌더 자리도 그대로 쓴다. 같은 실패에 두 벌의 말이 생기지 않게, 예외 갈래의
// 문구는 짓지 않고 `infoFailNote()` 가 지은 것을 그대로 옮긴다.
import { infoFailNote, STOCK_SEARCH_ROUTE } from './infoFailNote'
import type { CoinSearchNotice } from './coinSearchNotice'

export type StockSearchNoticeInput = {
  /** 고객이 지금 쳐 놓은 검색어(원문 그대로 — 다듬는 것은 이 함수가 한다). */
  query: string
  /**
   * 아래 `failure`·`available`·`reason` 이 **어느 검색어의 결과인지.**
   * 지금 검색어와 다르면 아직 안 온 것이다 — 앞 검색어의 실패를 새 검색어에
   * 옮겨 붙이지 않는다.
   */
  settledQuery: string | null
  /** 백엔드 검색이 던진 예외. 성공했으면 null. */
  failure: unknown
  /** 서버가 "물어볼 수 있었는가" 로 답한 값. 예외 갈래면 의미 없다. */
  available: boolean
  /** 서버가 준 사유. 물어봤는데 0건이면 빈 문자열이다. */
  reason: string
  /** 화면에 실제로 뜬 줄 수(번들 + 백엔드 머지 결과). */
  matchCount: number
}

/**
 * 검색 결과가 비었을 때 낼 말 한 줄. 낼 말이 없으면 `null`(화면은 종전 그대로).
 *
 * ★없는 원인을 지어내지 않는다★ 실패한 적이 없으면 실패했다고 말하지 않는다.
 * 서버가 «물어봤는데 0건» 이라고 답한 갈래도 종전대로 침묵한다 — 그건 참이고,
 * 이 함수가 고치려는 것은 **실패가 0건처럼 보이는 것**이다.
 */
export function stockSearchNotice(input: StockSearchNoticeInput): CoinSearchNotice | null {
  const { settledQuery, failure, available, reason, matchCount } = input
  const query = input.query.trim()

  // 아무것도 안 쳤으면 예전처럼 아무 말도 안 한다.
  if (!query) return null
  // 찾은 것이 있으면 목록이 곧 답이다(번들만으로 찾아진 경우 포함).
  if (matchCount > 0) return null
  // 아직 이 검색어의 답이 안 왔다 — 모르는 것을 말하지 않는다.
  if (settledQuery === null || settledQuery.trim() !== query) return null

  if (failure !== null && failure !== undefined) {
    const note = infoFailNote(STOCK_SEARCH_ROUTE, failure)
    return {
      // 침묵을 «없다» 로 읽던 그 오해를 여기서 못박는다.
      text: `${note.head} — 검색 결과가 없다는 뜻이 아닙니다. ${note.detail}`,
      canRetry: note.retryHelps,
    }
  }

  if (!available) {
    // 서버가 왜 못 물어봤는지 이미 말해 준다(예: 상장목록 미수신). 고쳐 쓰지 않는다.
    const why = reason.trim() || '서버가 종목 목록을 가지고 있지 않습니다.'
    return { text: `${why} — 검색 결과가 없다는 뜻이 아닙니다.`, canRetry: true }
  }

  // 물어봤는데 정말 0건 — 종전대로 침묵한다.
  return null
}

/**
 * 조각 ㋿¹⁴⁷′ — **번들에서 몇 개는 찾아졌는데 백엔드 전종목 검색이 실패한 경우.**
 *
 * ★위 `stockSearchNotice` 는 이 갈래에서 `null` 이다(찾은 줄이 있으면 목록이 답이다).
 * 그런데 그때 뜬 줄은 번들 95종목에서만 고른 것이라 **KRX 약 2,900 의 3% 남짓**인데,
 * 화면은 그냥 정상 목록으로 보인다.★ 「삼성」을 친 고객은 뜬 몇 줄을 **그게 전부**로
 * 읽는다 — 못 물어본 것을 물어본 것처럼 보이게 하는 것이다(§178).
 *
 * ★자리★ 이 말은 결과 **아래(footer)** 에 둔다. 드롭다운(`ul`)은 `max-h-72 overflow-auto`
 * 라 스크롤되는 목록이고, 위쪽 안내 `<li>` 자리에 넣으면 결과 줄이 밀린다. 아래에 두면
 * 이미 뜬 줄은 **한 픽셀도 안 움직인다.**
 *
 * ★뜬 줄이 번들뿐임은 소스가 보장한다★ 백엔드가 던지면 `StockInfoBar` 가
 * `setRemoteStocks([])` 로 비우므로, 실패 갈래에서 `matchCount > 0` 이면 그 줄은
 * 전부 번들에서 온 것이다. 번들을 안 섞는 자산군(해외주식 — `useBundle:false`)은
 * 실패하면 0건이라 위 `stockSearchNotice` 가 맡는다. 그래서 `bundleUsed` 를 받아
 * **번들이 실제로 섞인 경우에만** 말한다(모르는 것을 말하지 않는다).
 */
export function stockSearchPartialNotice(
  input: StockSearchNoticeInput & { bundleUsed: boolean },
): CoinSearchNotice | null {
  const { settledQuery, failure, available, reason, matchCount, bundleUsed } = input
  const query = input.query.trim()

  if (!query) return null
  // 뜬 줄이 없으면 이 말이 아니라 `stockSearchNotice` 의 0건 안내가 맡는다.
  if (matchCount <= 0) return null
  // 번들이 안 섞였으면 지금 목록의 출처를 «앱에 담긴 종목» 이라고 말할 수 없다.
  if (!bundleUsed) return null
  // 아직 이 검색어의 답이 안 왔다 — 앞 검색어의 실패를 옮겨 붙이지 않는다.
  if (settledQuery === null || settledQuery.trim() !== query) return null

  /** 관측사실 먼저 — 지금 보고 있는 목록이 무엇인지. */
  const observed = '지금 목록은 앱에 담긴 주요 종목뿐입니다(전체 종목 검색 실패).'

  if (failure !== null && failure !== undefined) {
    const note = infoFailNote(STOCK_SEARCH_ROUTE, failure)
    return { text: `${observed} ${note.head} — ${note.detail}`, canRetry: note.retryHelps }
  }

  if (!available) {
    // 서버가 왜 못 물어봤는지 이미 말해 준다. 고쳐 쓰지 않는다.
    const why = reason.trim() || '서버가 종목 목록을 가지고 있지 않습니다.'
    return { text: `${observed} ${why}`, canRetry: true }
  }

  // 백엔드도 성공했다 — 목록이 온전하다. 종전대로 아무 말도 하지 않는다.
  return null
}
