/**
 * coinTickChart — 코인 틱(체결) 차트가 "왜 안 그려졌는지" 를 정하는 순수 함수.
 *
 * ★고객이 겪던 일★ 틱 차트는 실패를 두 가지 방식으로 감췄다.
 *  1) `fetchCryptoTrades` 가 HTTP 실패·네트워크 오류·형식 불일치를 **전부 빈 배열**로
 *     바꿔 돌려줬다(`coinmarket.ts` — `if (!r.ok) return []` / `catch { return [] }`).
 *     화면은 그 빈 배열을 보고 「체결 데이터 없음」이라 적었다. 서버가 500 을 내도,
 *     인터넷이 끊겨도 고객은 **"이 코인은 방금 체결이 없었구나"** 로 읽었다 —
 *     실패를 시장에 대한 사실로 위장한 것이다(§178).
 *  2) 체결이 오긴 왔는데 시각·가격이 비어 그릴 점이 하나도 안 남으면
 *     (`CoinChartPanel` 의 `render()` 가 `points.length === 0` 에 조용히 return)
 *     차트도 없고 오류 문구도 없는 **빈 검은 상자**만 남았다.
 *
 * 그래서 갈래를 나눠 각각 사실만 말한다. 그릴 수 있으면 빈 문자열이다.
 * 문장을 여기서만 만들고 화면은 그대로 띄운다 — 같은 실패에 두 벌의 말이 생기지 않게.
 */

/** 체결 조회가 실패한 갈래. 성공이면 null 이다. */
export type TickFailure =
  /** 서버가 응답은 했으나 2xx 가 아니다. */
  | { kind: 'http'; status: number }
  /** 서버에 닿지 못했거나 도중에 끊겼다(타임아웃 포함). */
  | { kind: 'network'; message: string }
  /** 200 인데 배열이 아니다 — 응답 형식을 알아볼 수 없다. */
  | { kind: 'shape' }

export type TickChartInput = {
  failure: TickFailure | null
  /** 서버가 준 체결 건수. */
  tradeCount: number
  /** 그중 실제로 좌표가 된 점의 수(시각·가격이 성한 것). */
  pointCount: number
  /** 거래소 토큰(upbit / coinone …). 화면 다른 곳과 같은 표기를 쓴다. */
  exchange: string
}

/**
 * 틱 차트를 못 그리는 사유 한 줄. 그릴 수 있으면 `''`.
 *
 * ★없는 원인을 지어내지 않는다★ 실패 갈래를 모르면(=failure 가 null) 실패했다고
 * 말하지 않고, 체결이 0건이라는 사실만 말한다.
 */
export function tickChartUnavailableReason(input: TickChartInput): string {
  const { failure, tradeCount, pointCount, exchange } = input
  const where = exchange.trim() || '거래소'

  if (failure) {
    if (failure.kind === 'http') {
      return `${where} 체결 조회가 실패했습니다 (HTTP ${failure.status}) — `
        + '체결이 없다는 뜻이 아닙니다. 잠시 뒤 다시 시도해 주세요.'
    }
    if (failure.kind === 'network') {
      const why = failure.message.trim() || '서버에 닿지 못했습니다.'
      return `${where} 체결 조회에 실패했습니다 — ${why}`
    }
    return `${where} 체결 응답을 알아볼 수 없어 틱 차트를 그리지 못했습니다.`
  }

  if (tradeCount <= 0) {
    return `최근 체결이 없습니다 — ${where}가 체결 0건을 회신했습니다.`
  }
  if (pointCount <= 0) {
    return `체결 ${tradeCount}건을 받았지만 체결 시각·가격이 비어 있어 그리지 못했습니다.`
  }
  return ''
}
