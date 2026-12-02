/**
 * paperMirrorsMainBook — 모의투자 패널이 지금 보여주는 종목이 메인 화면(좌측
 * 호가창·차트)과 같은 종목인가.
 *
 * ★호가창을 두 번 그리지 않는다(2026-11-02 토니 지시)★ 같은 종목이면 좌측
 * 호가창을 눌러도 이미 같은 자리로 값이 온다(`strategyEntryPrice` →
 * `paperMainBookPick`, `PaperTradingPanel.tsx`) — 같은 호가를 이 패널 안에
 * 또 그릴 이유가 없다. 종목검색(코인·해외주식·글로벌 현물/선물)으로 메인과
 * **다른** 종목을 고른 회에는 좌측 호가창이 그 종목을 모르므로, 이 패널 자신의
 * 호가가 여전히 필요하다 — 그때만 `false`(=그린다).
 */
export function paperMirrorsMainBook(
  code: string,
  selectedStockCode: string | null | undefined,
): boolean {
  return !!code && code === selectedStockCode
}
