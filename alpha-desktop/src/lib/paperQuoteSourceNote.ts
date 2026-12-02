/**
 * paperQuoteSourceNote — PC 모의투자 시세 줄이 **그 값이 무엇인지** 말하게 한다 (순수)
 *
 * ★왜 있나(2026-09-23 · 소스로 셌다 · 추측 0건)★
 * 백엔드는 모의투자 시세·호가 응답에 **화면이 그대로 띄울 수 있는 출처 문구**를
 * 실어 보낸다(`routes/paper_trading._quote_impl` → `source_label`, 값은
 * `paper_market.describe_source` + `paper_orderbook_notice.source_label` 이 만든다):
 *
 *   · `실시간 호가 기준`                  — 실호가를 받아 체결까지 그 위에서 판정한다
 *   · `지연 시세(전일 종가 기준)`          — ★오늘 값이 아니다★
 *   · `실시간 현재가 기준(호가 미연동)`
 *   · `실시간 현재가 기준(정규장 밖)`
 *
 * 폰은 이 칸을 **이미 현재가 옆에 그대로 적는다**(`app/paper-account.tsx:699`).
 * 그런데 PC `PaperTradingPanel` 은 이 칸을 읽지도 않았다 —
 * `source_label` 을 부르는 PC 자리 **0곳**이었고(`git grep`), `PaperQuote` 타입에
 * 그 칸이 **선언조차 없었다**. PC 가 그 자리에 띄운 것은 「지연」 **두 글자**뿐이다.
 *
 * ★그래서 고객에게 무슨 일이 일어났나★ 운영에 KIS 시세 키가 없으면 국내주식
 * 시세가 실제로 지연으로 온다(`fdr_daily` — 아래 `paperFillBasis.ts` 가 같은 것을
 * 이미 적어 두었다). 그 회에 PC 고객이 본 것은 가격 옆의 「지연」 두 글자여서,
 * 그 값이 **전일 종가**라는 것을 알 길이 없었다 — 그 값을 보고 지정가를 정한다.
 *
 * ★새 어휘를 0줄 지었다(§178)★ 문구는 서버가 짓고 이 함수는 그대로 옮긴다.
 * 화면 규약도 새로 안 지었다 — 폰이 세운 「현재가 옆에 한 칸」을 그대로 쓴다.
 * ★모르는 것은 말하지 않는다★ 옛 서버는 이 칸을 안 주므로 그때는 `null` 이고,
 * 화면은 칸을 안 그린다(종전 그대로 「지연」 배지만 선다).
 * ★두 말 하지 않는다★ 시세를 못 받은 회(`available !== true`)는 바로 그 자리에
 * `quote.reason` 한 줄이 이미 서므로 출처 문구를 덧붙이지 않는다.
 */

/** 시세·호가 응답 중 **출처에 해당하는 칸만**. `PaperQuote`·`PaperOrderbook` 둘 다 맞는다. */
export interface PaperQuoteSourceFields {
  available?: boolean | null
  source_label?: string | null
}

/**
 * 시세 줄에 덧붙일 서버 출처 문구. 덧붙일 것이 없으면 `null`.
 */
export function paperQuoteSourceNote(
  q: PaperQuoteSourceFields | null | undefined,
): string | null {
  if (!q || q.available !== true) return null
  const label = typeof q.source_label === 'string' ? q.source_label.trim() : ''
  return label ? label : null
}

/**
 * 그 문구가 **지연 시세라고 이미 말하고 있는가.** 참이면 화면은 그 문구를
 * 주의색으로 그리고 「지연」 배지를 **따로 세우지 않는다** — 같은 말을 두 번 하는 것이고,
 * 이 패널은 폭이 170px 까지 줄어든다(`useLayoutStore.ts:59·61·79`).
 * ★배지를 지우는 것이 아니다★ 문구가 없는 회(옛 서버)에는 배지가 종전 그대로 선다.
 */
export function paperQuoteSourceIsDelayed(note: string | null): boolean {
  return note !== null && note.includes('지연')
}
