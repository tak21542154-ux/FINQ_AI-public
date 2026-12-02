/**
 * selectedQuoteAge — 투자분석 대시보드에서 **선택한 종목의 현재가가 언제 것인지**.
 *
 * ★왜 있나(조각 ㋿¹⁷⁰″)★ 그 화면의 현재가·등락률은 두 군데서 온다.
 *   1. `GET /api/market/quote` — 45초 폴링. 성공하면 그 값이 지금 값이다.
 *   2. 실패하면 **등락 상위 리스트가 준 값**으로 폴백한다(`quote?.price ?? selected.item.price`).
 * 폴백 자체는 옳다 — 값은 언제나 이름과 같은 종목의 것이다. 없던 것은 **그 값이
 * 45초 폴링의 최신값이 아니라 리스트 시점의 값**이라는 사실이고, 화면은 그것을
 * 한 마디도 하지 않았다. 고객은 얼어붙은 숫자를 지금 시세로 읽는다(§178).
 *
 * ★서버 시각은 없다 — 소스로 확인했다★ movers 응답은
 * `{asset, items, notice}` 뿐이고 `updated_at` 이 없다
 * (`alpha-backend/app/api/routes/market_dashboard.py` 의 `market_movers`.
 *  `MarketOverview` 만 `updated_at` 을 싣는다). 그래서 여기서 쓰는 시각은
 * **클라이언트가 그 응답을 받은 시각**이다 — `dataFreshness` 의 `updatedAt` 과 같은 뜻.
 * ★그 시각은 서버가 값을 만든 시각보다 늦다★ movers 는 20초 TTL 캐시라
 * (`_MOVERS_TTL = 20.0`) 실제 값은 최대 그만큼 더 오래됐을 수 있다. 그러니
 * 이 줄은 「이 값을 언제 받았나」를 말하지 「시세가 언제 것인가」를 말하지 않는다.
 *
 * ★표기는 새로 만들지 않는다★ `dataFreshness.ts` 가 「새 시각 표기를 또 만들지
 * 마라 — 한 패널에서 두 말이 갈린다」 고 명시한다. `hhmm`·`elapsedText` 를 그대로 쓴다.
 */
import { hhmm, elapsedText } from './dataFreshness'

/**
 * 이만큼 지나도록 리스트가 새 값을 못 주면 '멈췄다' 고 말한다.
 *
 * 근거: 등락 상위·선택 종목 시세 둘 다 `POLL_MS = 45_000` 으로 폴링한다. 정상이면
 * 45초마다 값이 갱신된다. 그 두 배(90초)를 넘겨야 '멈췄다' 고 하므로 응답 한 번
 * 늦은 것을 끊김으로 단정하지 않는다.
 */
export const SELECTED_QUOTE_STALE_AFTER_MS = 90_000

export interface SelectedQuoteAgeNote {
  /** 화면에 그대로 낼 한 줄. 말할 것이 없으면 `null` — 그때는 줄 자체를 그리지 않는다. */
  text: string | null
  /** 갱신이 멈춘 값인가 — 호출부가 색을 바꾼다. */
  stale: boolean
}

/**
 * 선택 종목 가격 밑에 낼 한 줄을 만든다.
 *
 * @param live   실시간 시세(`/api/market/quote`)의 **값을 실제로 그리는 중**인가.
 *               ★`quote !== null` 이 아니다★ 백엔드는 시세를 못 구하면
 *               `price: null` + `notice` 를 싣는다(가짜 시세 금지). 그 갈래도
 *               화면은 리스트 값으로 폴백하므로 `quote?.price != null` 로 판정한다.
 * @param listAt 지금 그리는 리스트 값을 **받은 시각**(ms). 모르면 `null`.
 * @param now    지금(ms).
 */
export function selectedQuoteAgeNote(args: {
  live: boolean
  listAt: number | null
  now: number
  staleAfterMs?: number
}): SelectedQuoteAgeNote {
  const { live, listAt, now, staleAfterMs = SELECTED_QUOTE_STALE_AFTER_MS } = args

  // 실시간 값을 그리는 중이면 할 말이 없다. 출처·지연 안내는 이미 `quote.notice` 줄이 한다.
  if (live) return { text: null, stale: false }

  // ★없는 시각을 지어내지 않는다★ 받은 시각을 모르면 침묵한다 — '언제인지 모른다' 는
  // 줄을 대신 넣으면 그 자체가 새 문구인데다, 값이 방금 것일 때도 겁을 준다.
  if (listAt === null || !Number.isFinite(listAt)) return { text: null, stale: false }

  // 시스템 시계가 뒤로 간 경우(절전 복귀·시간 동기화)에도 미래를 말하지 않는다.
  const elapsed = Math.max(0, now - listAt)

  if (elapsed < staleAfterMs) {
    return { text: `${hhmm(listAt)} 기준 · 목록에서 받은 값`, stale: false }
  }
  return {
    text: `${hhmm(listAt)} 기준 · 목록에서 받은 값 — 그 뒤로 ${elapsedText(elapsed)} 동안 새 값이 오지 않았습니다`,
    stale: true,
  }
}
