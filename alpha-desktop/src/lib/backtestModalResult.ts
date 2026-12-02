/**
 * backtestModalResult.ts — 매매화면 백테스트 모달이 '돌려 보지 못한 것'을
 * 성과로 그리지 않게 하는 판정.
 *
 * 엔진(`app/engine/backtester.py`)은 실시세를 못 받으면 난수 대신 **빈 결과 +
 * `data_source='none'` + 사유(`note`)** 를 낸다. 라우트는 그 두 필드를 이미 싣는다.
 * 그런데 모달은 그것을 한 번도 안 읽어서, 조회 실패 응답이 와도
 * 「총 수익 0원 / 총 수익률 +0.00% / MDD -0.00% / 샤프 0.00 / 총 거래수 0건」 을
 * 성과처럼 그렸다. 고객은 그것을 '이 전략은 안 먹힌다'로 읽는다 — 사실은
 * **돌려 보지도 못한 것**이다(§178).
 *
 * 판정은 트레이닝 시스템과 **같은 함수**(`hasRealResult`)를 쓴다.
 * 두 화면이 같은 응답에 다른 기준을 갖지 않게 한다.
 */
import { hasRealResult, type BacktestRunResponse } from './backtestRun'

/** 백엔드가 사유(`note`)를 안 줬을 때 쓸 말. 없는 사유를 지어내지 않는다. */
export const BACKTEST_MODAL_UNAVAILABLE =
  '실데이터를 받지 못해 백테스트 결과를 내지 못했습니다.'

/**
 * 결과 대신 사유를 그려야 하면 그 사유를, 결과를 그려도 되면 `null` 을 낸다.
 *
 * 구버전 백엔드(`data_source` 필드 자체가 없음)는 막지 않는다 — 없는 근거로
 * 고객의 결과를 지우지 않는다(`hasRealResult` 가 이미 그 규칙이다).
 */
export function backtestUnavailableReason(
  json: BacktestRunResponse | null | undefined,
): string | null {
  if (!json) return BACKTEST_MODAL_UNAVAILABLE
  if (hasRealResult(json)) return null
  const note = (json.note || '').trim()
  return note || BACKTEST_MODAL_UNAVAILABLE
}
