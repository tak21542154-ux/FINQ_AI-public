/**
 * symbolCandleNote — 임베드 캔들 차트(`SymbolCandleChart`)가 "왜 안 그려졌는지" 를
 * 정하는 순수 함수. (2026-09-04 조각 ㋿¹⁶⁸)
 *
 * ★고객이 겪던 일★ 이 차트는 세 화면이 함께 쓴다 — 투자분석 대시보드·조건검색
 * 결과·테마 패널. 그런데 로더가 `catch { rows = [] }` 로 예외를 **인자로 받지도
 * 않고** 버렸고, 그 뒤 `if (!rows.length) setState('error')` 가
 *   · 조회는 됐는데 캔들이 0개다   (실패가 아니다)
 *   · 세션이 끝났다(401)           (다시 눌러도 안 풀린다)
 *   · 서버가 500 을 냈다           (기다리면 풀린다)
 *   · 인터넷이 끊겼다              (내 네트워크를 봐야 한다)
 * 를 **한 상태로 합류**시켰다. 화면은 넷 다 「차트 데이터를 불러오지 못했습니다.」
 * + 「다시 시도」 버튼이었다 — 첫째·둘째 갈래에서는 눌러도 안 풀리는데 누르라고
 * 시킨 것이다(§178).
 *
 * ★새 어휘를 만들지 않는다★ 문장은 이미 있는 두 벌을 그대로 쓴다.
 *   · 코인 — `coinCandleChart.candleChartUnavailableReason` (형제 `CoinChart` 가 쓰는 그 함수)
 *   · 주식 — `infoFailNote` (재무·뉴스·공시·테마·검색이 쓰는 그 함수)
 * 같은 원인에 화면마다 다른 말을 하지 않기 위해서다.
 */
import type { TickFailure } from './coinTickChart'
import { candleChartUnavailableReason, candleRetryHelps } from './coinCandleChart'
import { infoFailNote, MARKET_CHART_ROUTE } from './infoFailNote'

export interface SymbolCandleNote {
  /** 빈상태 첫 줄. */
  head: string
  /** 빈상태 둘째 줄. 없으면 `''` — 억지로 채우지 않는다. */
  detail: string
  /** 「다시 시도」 버튼을 낼 것인가. false 면 눌러도 안 풀리는 갈래다. */
  canRetry: boolean
}

export type SymbolCandleInput =
  | {
      asset: 'stock'
      /** 로더가 던진 값. 안 던졌으면 `null` — 그때는 '조회는 됐는데 0건' 이다. */
      error: unknown
      /** 예외가 없을 때만 본다. 0 이면 서버가 캔들 0개를 회신한 것이다. */
      candleCount: number
    }
  | {
      asset: 'coin'
      /** `fetchCryptoCandlesResult` 가 준 갈래. 성공이면 `null`. */
      failure: TickFailure | null
      candleCount: number
      /** 거래소 토큰(upbit / bithumb / coinone) — 화면 다른 곳과 같은 표기. */
      exchange: string
      /** 주기 표기(1시 / 일). */
      timeframeLabel: string
      /**
       * 캔들 0개를 어느 쪽으로 읽을지(`coinCandleChart.CandleChartInput` 과 같은 뜻).
       * 이 차트는 우리 백엔드 `/api/crypto/candles` 만 거치므로 부르는 쪽이 `'no_source'` 다.
       */
      zeroMeans?: 'absent' | 'no_source'
    }

/**
 * 캔들을 못 그리는 사유. 그릴 수 있으면 `null` —
 * **성공 갈래에서는 이 함수가 화면에 한 픽셀도 더하지 않는다.**
 */
export function symbolCandleNote(input: SymbolCandleInput): SymbolCandleNote | null {
  if (input.asset === 'coin') {
    const reasonInput = {
      failure: input.failure,
      candleCount: input.candleCount,
      exchange: input.exchange,
      timeframeLabel: input.timeframeLabel,
      zeroMeans: input.zeroMeans,
    }
    const reason = candleChartUnavailableReason(reasonInput)
    if (!reason) return null
    return {
      head: reason,
      detail: '',
      /*
        ★화면에 쓴 말과 버튼을 맞춘다★ 판정은 문장을 만드는 곳과 같은 한 벌
        (`candleRetryHelps`)이다 — 종전엔 이 조건을 여기서 따로 적어 뒀고, 그 목록에
        «백엔드를 거친 0개» 가 없어서 **캔들을 못 받은 고객에게 버튼을 안 냈다.**
        형식 오류(shape)와 «거래소가 정말 0개를 준 회차» 는 그대로 버튼이 없다.
      */
      canRetry: candleRetryHelps(reasonInput),
    }
  }

  if (input.error !== null && input.error !== undefined) {
    const note = infoFailNote(MARKET_CHART_ROUTE, input.error)
    return { head: note.head, detail: note.detail, canRetry: note.retryHelps }
  }

  if (input.candleCount <= 0) {
    /*
      ★이건 실패가 아니다★ 서버가 답했고, 그 답이 «이 기간에는 캔들이 없다» 였다.
      종전 문구(「불러오지 못했습니다」)는 없는 실패를 말한 것이고, 「다시 시도」는
      눌러도 같은 답이 온다 — 대신 고객이 실제로 할 수 있는 것을 적는다.
      코인 갈래가 「캔들 없음 — …가 캔들 0개를 회신했습니다.」로 이미 쓰는 방식과 같다.
    */
    return {
      head: '캔들 없음 — 서버가 이 기간의 일봉 0개를 회신했습니다.',
      detail: '불러오지 못한 것이 아닙니다. 위 기간 탭을 바꿔 보세요.',
      canRetry: false,
    }
  }

  return null
}
