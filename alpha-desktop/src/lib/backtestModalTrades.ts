/**
 * backtestModalTrades.ts — 매매화면 백테스트 모달의 '거래 내역' 탭이 읽는 값.
 *
 * 엔진(`app/engine/backtester.py`)의 `trades.append` 는 두 곳뿐이고(286·306행)
 * 둘 다 `{date, type, price, qty, profit, pnl_pct}` 를 넣는다. 라우트
 * (`app/api/routes/backtest.py`)는 요청한 줄 수(`trade_rows`)만큼 내보낸다.
 * 그런데 모달은 `action`·`round`·`profit_rate` 라는 **없는 필드**를 읽고 있었다 —
 * `t.action.toLowerCase()` 는 거래가 한 건이라도 있으면 TypeError 라 탭이 통째로
 * 터졌고, `t.round` 는 `undefined차`, `t.profit_rate` 는 언제나 `-` 였다.
 * 줄 변환은 트레이닝 시스템과 **같은 함수**(`toTrainingTrades`)를 쓴다 —
 * 두 화면이 같은 응답을 다르게 읽지 않게 한다.
 */

/**
 * 이 모달이 요청하는 거래 내역 줄 수(`/api/backtest/run` 의 `trade_rows`).
 *
 * 종전에는 라우트가 `trades[:50]` 로 고정 절단해, 거래가 50건을 넘는 회차의
 * 51번째 거래를 고객이 **눈으로 볼 방법이 아예 없었다** — 오래 돌린 회차일수록
 * 그랬다. 머리줄은 잘린 사실을 정직하게 말했지만, 말해 주는 것과 보여 주는 것은
 * 다른 일이다.
 *
 * ★500 은 잰 수다★ 엔진은 일봉 하나에 최대 한 건만 기록하고(`backtester.py` 의
 * `if 목표가 / elif 손절` 갈래), 이 모달이 고를 수 있는 가장 긴 기간은 730일
 * (기간 버튼 [30, 90, 180, 365, 730])이며 2년의 거래일은 약 494일이다.
 * 즉 **이 화면이 만들 수 있는 가장 긴 회차도 전부 담긴다.**
 *
 * ★표를 늘려도 화면이 안 깨진다 — 실측★ 모달 본문은 `flex-1 overflow-auto`
 * (`max-h-[90vh]`)로 이미 스크롤이고 표 머리줄은 `sticky top-0` 이라 줄이 늘어도
 * 헤더가 따라 붙는다. 그래서 페이지를 나누지 않았다(쪽 번호는 새 표기 규칙이다).
 *
 * ★다른 화면은 안 건드린다★ 라우트 기본값은 50 그대로라, 이 값을 안 보내는
 * 트레이닝 시스템(좁은 카드 안에 접히는 상세표)의 응답은 한 바이트도 안 바뀐다.
 */
export const BACKTEST_TRADE_ROW_LIMIT = 500

/**
 * 거래 내역 표의 머리줄.
 *
 * 엔진은 매도 한 건마다 `total_trades` 를 올리므로 자르기 전에는
 * `total_trades === len(trades)` 다. 화면에 온 줄 수가 그보다 적으면 **잘린 것**이니
 * 그렇게 적는다 — 80건을 돌린 고객에게 「총 50건」 이라고 말하지 않는다(§178).
 */
export function backtestTradeCountText(shown: number, total?: number): string {
  const s = Number.isFinite(shown) && shown > 0 ? Math.floor(shown) : 0
  const t =
    typeof total === 'number' && Number.isFinite(total) && total > 0 ? Math.floor(total) : 0

  if (s === 0) {
    // 총건수는 있는데 줄이 안 왔다 — 없는 내역을 지어내지 않고 그 사실을 적는다.
    if (t > 0) return `총 ${t}건 (거래 내역을 받지 못했습니다)`
    return '체결된 거래가 없습니다.'
  }
  if (t > s) return `총 ${t}건 중 처음 ${s}건만 표시합니다.`
  return `총 ${s}건`
}
