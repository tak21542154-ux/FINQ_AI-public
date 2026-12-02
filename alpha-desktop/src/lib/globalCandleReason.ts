/**
 * globalCandleReason — **글로벌(선물) 코인 캔들** 차트가 "왜 안 그려졌는지" 를 정하는 순수 함수.
 *
 * ★고객이 겪던 일(2026-09-04 실측, 수정 전 소스)★
 * `coinmarket.ts` 의 `fetchFuturesCandlesFrom` 이 서로 다른 다섯 가지를 **전부 `null` 한 값**으로
 * 접어 돌려줬다 —
 *   · `!r.ok` (서버가 500/404 를 냈다)
 *   · `catch` (인터넷이 끊겼거나 타임아웃)
 *   · `source !== 'public'` (백엔드가 거래소 공개 데이터를 못 얻었다 — `source:"none"`)
 *   · `marketTypeAgrees` 불일치 (선물을 물었는데 현물이 왔다)
 *   · `candles.length === 0` (거래소가 **정상 응답으로** 캔들 0개를 회신했다)
 * 그러면 `CoinChartPanel` 은 그 빈 배열을 보고 `캔들 없음 (바이낸스·바이비트·OKX 공개 API)` 를
 * 던졌다. 앞의 넷은 **캔들이 없다는 뜻이 아닌데** 고객은 "이 코인은 이 주기 캔들이 없구나" 로
 * 읽고 새로고침조차 안 했다 — 일어난 적 없는 **시장 사실**을 말한 것이다(§178).
 *
 * KR 갈래는 형제 `coinCandleChart.ts` 가 같은 병을 이미 갈라 놨다(그 전에 틱 갈래
 * `coinTickChart.ts` 가 먼저 갈랐다). 글로벌만 안 갈라져 있었다 — 그래서 **문장 어휘를
 * 그 두 벌에 맞춘다**(같은 실패에 세 벌의 말이 생기지 않게).
 *
 * ★없는 원인을 지어내지 않는다★ 실패 갈래를 모르면(=`failure` 가 null) 실패했다고 말하지 않고,
 * 공개 API 가 캔들 0개를 회신했다는 **관측한 사실만** 말한다.
 */

/** 후보 거래소 한 곳을 두드려 캔들을 못 얻은 사유. */
export type GlobalCandleFailure = {
  /** 두드린 거래소 id(binance / bybit / okx …). */
  exchange: string
  reason:
    /** 서버가 응답은 했으나 2xx 가 아니다. */
    | { kind: 'http'; status: number }
    /** 서버에 닿지 못했거나 도중에 끊겼다(타임아웃 포함). */
    | { kind: 'network'; message: string }
    /** 2xx 인데 candles 가 배열이 아니다 — 응답 형식을 알아볼 수 없다. */
    | { kind: 'shape' }
    /** 2xx 인데 `source !== 'public'` — 백엔드가 거래소 공개 데이터를 못 얻었다. */
    | { kind: 'no_source' }
    /** 요청한 시장(현물/선물)과 다른 캔들이 왔다 — 한 화면이 두 시장을 말하지 않게 버린다. */
    | { kind: 'market_mismatch' }
}

export type GlobalCandleInput = {
  /**
   * 두드린 거래소 중 **처음 만난 실패**. 전부 "공개 응답인데 0건" 이었으면 null.
   *
   * ★한 곳이라도 답을 못 받았으면 「캔들 없음」이라고 말하지 않는다★ 그건 확인한 적 없는
   * 시장 사실이다. 안전한 쪽으로 틀리는 방향은 "실패했다" 쪽이다 — 고객이 다시 눌러 볼 수 있다.
   */
  failure: GlobalCandleFailure | null
  /** 실제로 두드려 본 거래소들의 표기(예: `바이낸스·바이비트·OKX`). 비면 '거래소'. */
  triedLabel: string
}

export type GlobalCandleView = {
  /** true = 조회가 실패했다(다시 눌러 볼 값이 있다). false = 응답은 정상이었고 캔들이 0건이다. */
  failed: boolean
  /** 화면에 그대로 적을 한 줄. */
  text: string
}

/**
 * 그릴 캔들이 없을 때 화면이 할 말. **캔들이 0건일 때만 부른다.**
 */
export function globalCandleUnavailable(input: GlobalCandleInput): GlobalCandleView {
  const { failure, triedLabel } = input
  const where = triedLabel.trim() || '거래소'

  if (failure) {
    const r = failure.reason
    if (r.kind === 'http') {
      return {
        failed: true,
        text: `${where} 캔들 조회가 실패했습니다 (HTTP ${r.status}) — `
          + '캔들이 없다는 뜻이 아닙니다. 잠시 뒤 다시 시도해 주세요.',
      }
    }
    if (r.kind === 'network') {
      const why = r.message.trim() || '서버에 닿지 못했습니다.'
      return { failed: true, text: `${where} 캔들 조회에 실패했습니다 — ${why}` }
    }
    if (r.kind === 'no_source') {
      return {
        failed: true,
        text: `${where} 공개 시세를 받지 못했습니다 — `
          + '캔들이 없다는 뜻이 아닙니다. 잠시 뒤 다시 시도해 주세요.',
      }
    }
    if (r.kind === 'market_mismatch') {
      return {
        failed: true,
        text: `${where}가 요청한 시장과 다른 캔들을 회신해 그리지 않았습니다 — `
          + '캔들이 없다는 뜻이 아닙니다.',
      }
    }
    return { failed: true, text: `${where} 캔들 응답을 알아볼 수 없어 차트를 그리지 못했습니다.` }
  }

  // 여기까지 왔다는 것은 두드린 곳이 **전부 정상 응답으로 0개**를 준 것이다.
  // 이때만 시장 사실을 말한다 — 실패라는 말을 쓰지 않고, 다시 누르라고도 하지 않는다.
  return { failed: false, text: `캔들 없음 — ${where} 공개 API가 캔들 0개를 회신했습니다.` }
}

/**
 * 차트에 그릴 것이 없다는 것을 화면까지 **갈래를 유지한 채** 전달하는 예외.
 *
 * 조회 코드는 갈래를 알지만(위 판정) 그 사이에 `throw` 가 한 번 끼어 있어, 평범한 `Error` 로
 * 던지면 `catch` 에서 **문자열만 남고 갈래가 사라진다** — 종전에 화면이 전부
 * "차트 로딩 실패:" 빨강으로 그린 이유가 이것이다. KR 갈래도 같은 자리를 쓴다.
 */
export class CandlesUnavailable extends Error {
  /** true = 실패. false = 응답 정상·캔들 0건(시장 사실). */
  readonly failed: boolean

  constructor(text: string, failed: boolean) {
    super(text)
    this.name = 'CandlesUnavailable'
    this.failed = failed
  }
}
