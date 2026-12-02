// 모의투자 패널의 세 조회가 **따로 실패하는** 회에 할 말 한 벌.
//
// ★종전에는 셋을 `Promise.all` 로 묶어 하나만 죽어도 통째로 죽었다★
//   `PaperTradingPanel.reload` 는 `/api/paper-trading/portfolio` ·
//   `/api/paper-trading/trades` · `/api/paper-trading/performance` 셋을 같이 냈는데,
//   `Promise.all` 은 **하나라도 거절되면** 통째로 throw 한다. 그 catch 가
//   `setPortfolio(null)`·`setPerf(null)` 을 해서, 성과 조회만 늦은 회에도
//   예수금·보유·미체결이 화면에서 **함께 사라졌다.** 게다가 그때 뜨는 말은
//   「계좌를 불러오지 못했습니다」 한 줄이라, 계좌는 멀쩡히 받았는데도 고객이
//   그 문장을 읽었다(§178 — 사실이 아닌 말).
//   ★체결 내역은 더 나빴다★ 그 갈래가 `setTrades` 를 **안 건드려서**, 지난 회에
//   받아 둔 체결 줄이 「계좌를 불러오지 못했습니다」 밑에 그대로 남았다.
//
// ★새 어휘를 짓지 않는다★ 주어는 세 칸이 이미 그리는 글자이고(「계좌」 —
//   위 종전 문장 · 「모의투자 성과」 — `PaperEquityChart:91` · 「체결 내역」 —
//   `PaperTradingPanel` 의 그 머리글), 서술도 종전 문장
//   「…을 불러오지 못했습니다 — {사유}」 를 한 글자도 안 바꾸고 나눠 쓴다.

import { apiErrorText } from './apiErrorText'

export type PaperAccountSection = 'portfolio' | 'performance' | 'trades'

/** 화면이 이미 그리는 이름 + 조사. 이름을 고치면 안내도 같이 따라온다. */
export const PAPER_SECTION_SUBJECT: Record<PaperAccountSection, string> = {
  portfolio: '계좌를',
  performance: '모의투자 성과를',
  trades: '체결 내역을',
}

/** 사유를 못 받은 회에 쓰는 말 — 종전 `reload` 가 쓰던 그것이다. */
export const PAPER_LOAD_FALLBACK_REASON = '알 수 없는 오류'

/** 못 불러온 칸을 다시 부르는 버튼 글자(`CommunityPanel` 이 쓰는 그 글자). */
export const PAPER_RELOAD_ACTION_LABEL = '다시 시도'

/**
 * 잔고를 못 받은 회에만 덧붙이는 한 마디.
 *
 * ★지어낸 문제가 아니다(2026-09-26 · 소스로 셌다 · 추측 0건)★ 이 패널은
 * **주문을 넣는 자리**인데, `portfolio` 가 `null` 이면 예수금·주문가능금액·총자산
 * 블록이 통째로 사라지고(`PaperTradingPanel.tsx:613` 의 `{portfolio && …}`)
 * 주문 버튼은 **그대로 눌린다**(`:848` 의 `disabled={submitting || !code}` —
 * 잔고를 보는 칸이 0개다). 그래서 고객은 얼마가 있는지 모르는 채 수량을 쳐 넣고
 * 거절당했다. 폰의 같은 화면은 이 회에 「금액을 확인할 수 없는 동안에는 주문을
 * 넣지 말고 다시 시도해 주세요.」 라고 말한다(`alpha-mobile/src/lib/
 * paperAccountLoadState.ts:155`) — PC 에만 그 말이 0곳이었다.
 *
 * ★새 어휘를 짓지 않는다★ 폰의 그 문장을 **한 글자도 안 바꾸고** 가져온다.
 * ★막지는 않는다★ 폰도 버튼을 막지 않는다 — 화면이 모르는 것을 근거로 주문을
 * 차단하면 멀쩡한 주문까지 못 넣는다(이 패널이 장 상태에 대해 적어 둔 그 규약).
 */
export const PAPER_PORTFOLIO_FAIL_TAIL =
  '금액을 확인할 수 없는 동안에는 주문을 넣지 말고 다시 시도해 주세요.'

export type PaperSectionResult = {
  section: PaperAccountSection
  result: PromiseSettledResult<unknown>
}

/**
 * 한 칸이 못 불러온 회에 그 칸 몫으로 할 말.
 *
 * 잔고 칸만 뒤에 한 마디가 더 붙는다 — 그 칸이 빠지면 **주문 폼이 눈먼 채 열려
 * 있기** 때문이다(`PAPER_PORTFOLIO_FAIL_TAIL` 의 머리말 참고). 성과·체결은
 * 주문에 쓰는 수가 아니라 종전 그대로 한 문장이다.
 */
export function paperSectionFailText(section: PaperAccountSection, reason: unknown): string {
  const head = `${PAPER_SECTION_SUBJECT[section]} 불러오지 못했습니다 — ${apiErrorText(reason, PAPER_LOAD_FALLBACK_REASON)}`
  return section === 'portfolio' ? `${head} ${PAPER_PORTFOLIO_FAIL_TAIL}` : head
}

/**
 * 셋 중 **못 불러온 것만** 한 줄씩. 다 받은 회는 빈 배열이라 화면이 아무것도 안 그린다.
 *
 * ★«다 죽었을 때만» 이 아니다★ 하나만 죽은 회에도 그 한 줄이 나온다 — 그것이
 * 이 한 벌을 만든 이유다(폰 홈 요약이 같은 병을 앓았다 · 조각 `ᵈʳᵛ-o¹ᵇ¹⁵ᵃ¹ᵃ¹`).
 */
export function paperAccountFailLines(entries: readonly PaperSectionResult[]): string[] {
  const lines: string[] = []
  for (const e of entries) {
    if (e.result.status === 'rejected') lines.push(paperSectionFailText(e.section, e.result.reason))
  }
  return lines
}
