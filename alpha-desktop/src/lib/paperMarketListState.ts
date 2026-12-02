/**
 * 모의투자 패널(`components/trading/PaperTradingPanel.tsx`)의 자산군별 종목 드롭다운이
 * '고를 것이 없을 때' 할 말.
 *
 * 왜 필요한가(2026-09-04 실측, 수정 전 소스):
 * 그 자리는 `items.length > 0` **한 줄**로 서로 다른 세 상태를 접었다 —
 *   ① **첫 조회가 아직 안 끝났다.** `items` 초기값이 `[]` 이고(`:93`) 자산군을 바꾸면
 *      `useEffect` 가 그때부터 조회한다. 즉 코인·해외주식·글로벌로 전환한 **직후
 *      왕복 동안** 고객이 「가져오지 못했습니다」를 읽는다 — 잠시 뒤 정상으로 채워진다.
 *   ② **요청이 던졌다.** `catch { setItems([]) }` 가 사유를 통째로 버렸다
 *      (로그인 만료·백엔드 무응답·타임아웃).
 *   ③ **응답은 정상인데 목록이 0건이다.** 백엔드(`paper_trading.py:405~435`)는 거래소
 *      조회가 실패하면 목록을 지어내지 않고 `available:false` + 빈 목록을 준다.
 * 그런데 문구는 원인을 **단정했다** — 「종목 목록을 가져오지 못했습니다 (거래소 공개 API
 * 응답 없음)」. ①에서는 실패한 적이 없고, ②에서는 거래소가 아니라 우리 서버·세션이
 * 끊긴 것일 수 있다. 둘 다 §178 위반이다(없는 원인을 있는 것처럼 말한 것).
 *
 * ★형제가 같은 파일 안에 이미 있다★ 같은 패널의 **검색** 갈래(`:203~213`)는 응답이 온
 * 경우는 서버가 준 `reason`, 던진 경우는 `apiErrorText(e, …)` 로 사유를 싣는다.
 * 드롭다운만 그걸 안 했다 — 같은 규칙을 그대로 쓴다.
 *
 * ★사유를 지어내지 않는다★ 실패 갈래의 문장은 `lib/apiErrorText` 가 서버 응답에서 뽑은
 * 것이고, 서버가 사유를 안 주면 상태코드만 괄호로 남는다(그 한 벌이 하는 일).
 *
 * ★조각 ㋿¹²⁷(2026-09-04)★ ③ 이 두 갈래였다는 것이 뒤에 드러났다 — 서버는 **거래소에
 * 물었다가 못 받은 것**과 **물어봤는데 0건인 것**을 같은 모양(`available:false` + 빈 목록)
 * 으로 접고 있었다. 백엔드가 앞의 것에만 `reason` 을 싣게 고쳤으므로(`paper_market_crypto`
 * ·`paper_market_global` 의 `list_*_result`), 이제 이 함수가 그 둘을 가른다.
 */
import { apiErrorText } from './apiErrorText'

export type PaperMarketListState =
  /** 고를 종목이 있다 — 드롭다운을 그린다 */
  | { kind: 'list' }
  /** 첫 조회가 아직 안 끝났다 — 실패라고 말하지 않는다 */
  | { kind: 'loading'; note: string }
  /** 조회가 던졌다 — 사유를 싣는다 */
  | { kind: 'failed'; note: string }
  /** 응답은 정상이었고 목록이 0건이었다 — 원인을 거래소로 단정하지 않는다 */
  | { kind: 'empty'; note: string }

export interface PaperMarketListInput {
  /** 이 자산군의 조회가 한 번이라도 끝났는가(성공이든 실패든) */
  settled: boolean
  /** 조회가 던진 예외. 던지지 않았으면 `null` */
  error: unknown
  /** 서버가 준 목록의 길이 */
  count: number
  /** 이 자산군에 검색창이 있는가 — 있으면 다음에 할 일을 말할 수 있다 */
  searchable: boolean
  /**
   * 서버가 준 사유(`reason`). 응답이 왔을 때만 의미가 있다.
   *
   * ★조각 ㋿¹²⁷★ 종전에는 서버가 `available: bool(rows)` 로만 답해서
   * **'거래소에 못 물어봤다'** 와 **'물어봤는데 0건'** 이 화면에서 같은 모양이었다.
   * 이제 앞의 것만 사유가 실려 온다(뒤의 것은 빈 문자열) — 그 둘을 여기서 가른다.
   * 사유는 서버가 고른 고정 문장이다(예외 문자열이 아니다 — URL 이 새지 않는다).
   */
  serverReason?: string
}

export function paperMarketListState(input: PaperMarketListInput): PaperMarketListState {
  if (input.count > 0) return { kind: 'list' }

  // ★아직 안 물어본 것을 '못 받았다' 고 하지 않는다★ 이 갈래가 종전에 실패로 보였다.
  if (!input.settled) {
    return { kind: 'loading', note: '종목 목록을 불러오는 중입니다…' }
  }

  // 검색창이 있는 자산군에서는 드롭다운이 비어도 고객이 갈 곳이 있다.
  const fallback = input.searchable ? ' 위 검색창으로 종목을 직접 찾을 수 있습니다.' : ''

  if (input.error != null) {
    return {
      kind: 'failed',
      // 사유는 서버·네트워크가 준 것이다. 거래소를 지목하지 않는다 —
      // 여기서 실패하는 것은 우리 서버 호출이고, 로그인 만료도 이 갈래로 온다.
      note: `종목 목록을 가져오지 못했습니다 — ${apiErrorText(input.error, '잠시 후 다시 시도해주세요.')}${fallback}`,
    }
  }

  // 서버가 **왜** 비었는지 말해 주면 그것을 그대로 옮긴다(조각 ㋿¹²⁷).
  // 우리가 원인을 지어내지 않는다 — 이 문장은 거래소에 물었다가 못 받은 갈래에서만 온다.
  const reason = (input.serverReason || '').trim()
  if (reason) {
    return { kind: 'failed', note: `${reason}${fallback}` }
  }

  return {
    kind: 'empty',
    // 응답도 정상이었고 사유도 없다 — 거래소에 그런 종목이 없다는 뜻이다.
    // 장애를 의심하게 만들지 않고 사실만 말한다.
    note: `지금 이 자산군에서 거래 가능한 종목이 없습니다.${fallback}`,
  }
}
