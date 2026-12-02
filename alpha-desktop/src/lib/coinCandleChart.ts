/**
 * coinCandleChart — 코인 캔들 차트가 "왜 안 그려졌는지" 를 정하는 순수 함수.
 *
 * ★고객이 겪던 일★ KR 코인 캔들은 실패를 시장 사실로 위장했다.
 *  `fetchCryptoCandles` 가 HTTP 오류·네트워크 오류·형식 불일치를 **전부 빈 배열**로
 *  바꿔 돌려줬고(`coinmarket.ts` — `if (!r.ok) return []` / `catch { return [] }`),
 *  `CoinChartPanel` 은 그 빈 배열을 보고 `캔들 없음 (upbit)` 이라고만 적었다.
 *  서버가 500 을 내도, 인터넷이 끊겨도 고객은 **"이 코인은 이 주기 캔들이 없구나"** 로
 *  읽고 새로고침도 안 했다 — 없는 시장 사실을 말한 것이다(§178).
 *
 * 체결(틱) 쪽에서 이미 같은 병을 고쳤다(`coinTickChart.ts`). 갈래 타입(`TickFailure`)을
 * 그대로 쓰고 문장만 캔들 말로 만든다 — 같은 실패에 두 벌의 말이 생기지 않게.
 *
 * ★0개가 «시장 사실» 인 회차와 «못 받았다» 인 회차가 갈린다(2026-09-26 실측 · 백엔드
 * 소스로 셌다 · 추측 0건)★ 우리 백엔드 `/api/crypto/candles/{market}` 은 거래소 조회가
 * **실패해도 200 + 빈 목록**을 준다 — 업비트 갈래 `_fetch_upbit_candles` 가 예외·비200 에
 * `return []`(`crypto.py:1346`), 코인원 갈래 `_fetch_coinone_candles` 가 예외·비200·
 * `result != "success"` 에 `return []`(`:1462`), 빗썸 갈래 `_fetch_bithumb_candles` 도
 * 같다. `get_candles` 에는 예외를 내는 갈래가 **한 곳도 없다**(`:1469~1526`).
 * 그래서 이 경로로 온 0개를 「{거래소}가 캔들 0개를 회신했습니다」라고 적으면
 * **거래소가 한 적 없는 말을 거래소의 말로 옮기는 것**이고(§178), 「눌러도 같은 답이
 * 온다」며 재시도 버튼까지 치웠으므로 고객은 돌아올 길도 없었다.
 * 거래소 공개 API 를 **직접** 두드리는 화면(`CoinChart` — `api.upbit.com`)에서는 같은
 * 0개가 진짜 시장 사실이다. 그래서 «0개를 어느 쪽으로 읽을지» 를 부르는 쪽이 말한다
 * (`zeroMeans`). 폰이 같은 갈림을 `chartFailNote.chartEmptyMeaning` 으로 이미 갈라 놨다.
 */
import type { TickFailure } from './coinTickChart'

export type CandleChartInput = {
  /** 조회 실패 갈래. 성공이면 null. */
  failure: TickFailure | null
  /** 서버가 준 캔들 개수. */
  candleCount: number
  /** 거래소 토큰(upbit / bithumb / coinone …). 화면 다른 곳과 같은 표기를 쓴다. */
  exchange: string
  /** 주기 표기(1분 / 1일 …). 없으면 주기를 말하지 않는다. */
  timeframeLabel?: string
  /**
   * **캔들 0개**를 어느 쪽으로 읽을지. 위 머리말이 그 근거다.
   *   · `'absent'`(기본) — 거래소 공개 API 를 직접 두드렸다. 0개는 시장 사실이다.
   *   · `'no_source'`   — 우리 백엔드 `/api/crypto/candles` 를 거쳤다. 그 경로는
   *                        조회 실패도 200+빈 목록으로 주므로 0개가 «못 받았다» 일 수 있다.
   */
  zeroMeans?: 'absent' | 'no_source'
}

/**
 * 캔들 차트를 못 그리는 사유 한 줄. 그릴 수 있으면 `''`.
 *
 * ★없는 원인을 지어내지 않는다★ 실패 갈래를 모르면(=failure 가 null) 실패했다고
 * 말하지 않고, 서버가 캔들 0개를 회신했다는 사실만 말한다.
 */
export function candleChartUnavailableReason(input: CandleChartInput): string {
  const { failure, candleCount, exchange, timeframeLabel, zeroMeans = 'absent' } = input
  const where = exchange.trim() || '거래소'
  const tf = (timeframeLabel ?? '').trim()

  if (failure) {
    if (failure.kind === 'http') {
      return `${where} 캔들 조회가 실패했습니다 (HTTP ${failure.status}) — `
        + '캔들이 없다는 뜻이 아닙니다. 잠시 뒤 다시 시도해 주세요.'
    }
    if (failure.kind === 'network') {
      const why = failure.message.trim() || '서버에 닿지 못했습니다.'
      return `${where} 캔들 조회에 실패했습니다 — ${why}`
    }
    return `${where} 캔들 응답을 알아볼 수 없어 차트를 그리지 못했습니다.`
  }

  if (candleCount <= 0) {
    // ★백엔드를 거친 0개는 «거래소가 0개를 줬다» 가 아니다★ 그 경로는 조회 실패도
    // 200+빈 목록으로 덮으므로 두 회차를 구분할 수 없다 — 구분되지 않는다는 사실을
    // 그대로 말하고, 다시 눌러 볼 값이 있다는 것까지 적는다(머리말의 실측 근거).
    if (zeroMeans === 'no_source') {
      return tf
        ? `${where} ${tf} 캔들을 한 개도 받지 못했습니다 — 캔들이 없는 것이 아니라 받지 못한 것일 수 있습니다. 잠시 뒤 다시 시도해 주세요.`
        : `${where} 캔들을 한 개도 받지 못했습니다 — 캔들이 없는 것이 아니라 받지 못한 것일 수 있습니다. 잠시 뒤 다시 시도해 주세요.`
    }
    return tf
      ? `캔들 없음 — ${where}가 ${tf} 캔들 0개를 회신했습니다.`
      : `캔들 없음 — ${where}가 캔들 0개를 회신했습니다.`
  }
  return ''
}

/**
 * 「다시 시도」 버튼을 낼 것인가 — **화면에 쓴 말과 버튼을 맞추는 한 벌**이다.
 *
 * ★두 벌로 두지 않는다★ 종전에는 `symbolCandleNote` 가 이 조건을 제 손으로 적어 뒀고
 * (`failure?.kind === 'http' || 'network'`), 그 목록에 «백엔드를 거친 0개» 가 없어서
 * 못 받은 고객에게 버튼을 안 냈다. 문장을 만드는 곳에서 같이 정한다.
 */
export function candleRetryHelps(input: CandleChartInput): boolean {
  if (input.failure) return input.failure.kind === 'http' || input.failure.kind === 'network'
  return input.candleCount <= 0 && input.zeroMeans === 'no_source'
}

/**
 * 외부 거래소 공개 API 를 **직접** 부를 때의 상한(ms).
 *
 * ★백엔드의 상한을 빌려 오지 않는다★ `API_TIMEOUT_MS`(20초)·`COLD_START_TIMEOUT_MS`(120초)는
 * 우리 백엔드가 Render 콜드스타트(2026-08-23 실측 64.6초)에서 깨어나는 시간을 견디려고 잡은
 * 값이다. 업비트 공개 API 는 잠들지 않으므로 그 값을 쓰면 고객만 오래 기다린다.
 * 같은 이유로 `timedFetch` 도 쓰지 않는다 — 그것은 `BACKEND_BASE` 와 콜드스타트 재시도가 전제다.
 */
export const EXCHANGE_CANDLE_TIMEOUT_MS = 15_000

/**
 * 상한에 걸렸을 때 `network` 갈래(`TickFailure`)의 `message` 에 실을 말.
 *
 * ★기본 문장("서버에 닿지 못했습니다")을 그대로 쓰지 않는 이유★ 상한은 "못 닿았다" 가 아니라
 * "닿았는지는 몰라도 답이 안 왔다" 이다. 닿지 못했다고 말하면 원인을 지어내는 것이다(§178).
 * 갈래 자체는 이미 타임아웃을 포함하므로(`coinTickChart.ts` — "끊겼다(타임아웃 포함)")
 * 새 갈래도 새 함수 갈래도 만들지 않고 이 슬롯만 채운다.
 */
export function candleTimeoutMessage(timeoutMs: number = EXCHANGE_CANDLE_TIMEOUT_MS): string {
  const sec = Math.max(1, Math.round(timeoutMs / 1000))
  return `${sec}초 안에 응답이 오지 않았습니다. 잠시 뒤 다시 시도해 주세요.`
}
