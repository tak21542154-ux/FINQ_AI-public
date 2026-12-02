/**
 * 매매화면 메인 주식 차트(`components/trading/ChartPanel.tsx`)의 '캔들이 없다' 갈래.
 *
 * 왜 필요한가(2026-09-04 실측, 수정 전 소스):
 * 조회 코드는 두 상황을 **이미 구분해서** 지나간다 —
 *   · `fetchMarketChart()` 가 **던졌다**(`:243` `catch { rows = [] }`) → 서버에 못 닿았거나
 *     인증이 끊겼다. 사유는 예외 안에 살아 있는데 `catch` 가 통째로 버렸다.
 *   · 응답은 **정상인데 배열이 0건**이다 → 신규 상장·거래정지·그 기간에 거래가 없던 종목.
 *     이건 실패가 아니다.
 * 그런데 `if (!rows.length) setState('error')` 한 줄이 둘을 한 값으로 접어, 화면이 둘 다
 *   「차트 데이터를 불러오지 못했습니다.」 + [다시 시도]
 * 로 그렸다. 두 번째 경우 고객은 **일어나지 않은 장애**를 읽고, [다시 시도] 를 눌러도
 * 영원히 같은 화면을 본다 — 눌러서 될 일이 아니기 때문이다(§178: 없는 것을 있는 것처럼
 * 말하지 않는다. 여기서는 없는 **실패**를 있는 것처럼 말했다).
 *
 * 형제 `lib/moversEmptyState.ts` 가 같은 병을 같은 방식으로 이미 갈라 놨다 —
 * "응답을 받았으면 미연결이라고 말하지 않는다". 그 규칙을 차트에 그대로 쓴다.
 *
 * ★사유를 지어내지 않는다★ 실패 갈래의 `hint` 는 `lib/apiErrorText` 가 서버 응답에서
 * 뽑은 문장이다. 서버가 사유를 안 주면 상태코드만 괄호로 남는다(그 한 벌이 하는 일).
 */
import { apiErrorText } from './apiErrorText'

export type ChartEmpty =
  /** 조회가 실패했다 — 다시 눌러 볼 값이 있다 */
  | { kind: 'failed'; note: string; hint: string; canRetry: true }
  /** 응답은 정상이었고 캔들이 0건이었다 — 다시 눌러도 같다 */
  | { kind: 'no_candles'; note: string; hint: string; canRetry: false }

/**
 * 그릴 캔들이 없을 때 화면이 할 말.
 *
 * @param err 조회가 던진 예외. 던지지 않았으면(=응답 정상, 0건) `null`.
 */
export function chartEmptyView(err: unknown): ChartEmpty {
  if (err != null) {
    return {
      kind: 'failed',
      note: '차트 데이터를 불러오지 못했습니다.',
      // 종전에는 이 사유가 `catch` 에서 통째로 사라졌다. 형제 화면들과 같은 한 벌을 쓴다.
      hint: apiErrorText(err, '잠시 후 다시 시도해주세요'),
      canRetry: true,
    }
  }
  return {
    kind: 'no_candles',
    note: '이 기간에 표시할 캔들이 없습니다.',
    // 응답은 정상이다. 연결이나 장애를 의심하게 만들지 않고, 다음에 할 일만 말한다.
    hint: '신규 상장·거래정지 종목이거나 이 기간에 거래가 없었습니다 — 기간을 바꿔보세요.',
    canRetry: false,
  }
}
