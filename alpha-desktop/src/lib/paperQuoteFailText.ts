/**
 * paperQuoteFailText — PC 모의투자 패널의 **시세를 못 받은 회**에 적을 한 줄.
 *
 * ★지어낸 문제가 아니다 — 소스로 셌다(2026-09-22). 추측 0건.★
 * `PaperTradingPanel` 의 종목 바꾸기 effect 는 `fetchPaperQuote`·`fetchPaperOrderbook`
 * 를 `Promise.all` 로 부르고, 그 `catch` 가 **예외를 인자로 받지도 않고** 버린 뒤
 * 늘 같은 한 줄을 세웠다(`setQuote({ …, reason: '시세를 불러오지 못했습니다.' })`).
 * 그래서 세션이 끝난 회에도 화면은 「시세를 불러오지 못했습니다.」 뿐이었다.
 *
 * ★같은 패널의 «위 칸» 은 이미 사유를 말하고 있었다★ 바로 30줄 위 종목검색
 * `catch` 는 `apiErrorText(e, '종목을 검색하지 못했습니다.')` 로 사유를 싣는다
 * (`PaperTradingPanel` 의 `setSymNote`). 즉 한 패널의 위아래가 같은 실패에 서로 다른
 * 할 일을 시켰다 — 위는 「다시 로그인해주세요」, 아래는 아무 말도 없었다.
 *
 * ★새 어휘를 0줄 짓지 않는다(§178)★ 사유를 뽑는 것도, 닿지 못한 회의 한국어도
 * 제품 한 벌(`apiErrorText`)이 이미 정해 두었다. 이 파일이 더하는 것은 **사유가
 * 없는 회에 쓸 종전 문장** 하나뿐이고, 그 글자는 화면이 여태 쓰던 것 그대로다.
 */
import { apiErrorText } from './apiErrorText'

/**
 * 사유를 못 얻은 회에 그대로 쓰는 종전 문장.
 * ★한 글자도 안 바꾼다★ 고객이 이미 읽어 온 줄이고, 이 조각이 바꾸는 것은
 * 「사유를 아는 회」뿐이다.
 */
export const PAPER_QUOTE_FAIL_FALLBACK = '시세를 불러오지 못했습니다.'

/**
 * 시세·호가 조회가 던진 예외 → 고객에게 할 말.
 *
 * · 서버가 사유를 말한 회(401 「세션이 만료되었습니다…」 등) → **그 한국어 사유**.
 * · 서버에 닿지도 못한 회 → `apiErrorText` 가 정해 둔 한국어(영어를 안 싣는다).
 * · 사유를 못 얻은 회 → 위 종전 문장 **글자 그대로**.
 */
export function paperQuoteFailReason(error: unknown): string {
  return apiErrorText(error, PAPER_QUOTE_FAIL_FALLBACK)
}
