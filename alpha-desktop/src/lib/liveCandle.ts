/**
 * liveCandle — 실시세 틱 하나를 캔들 차트의 «마지막 캔들» 에 반영한다(순수 함수).
 *
 * ★왜 (2026-11-14 토니: "차트가 새로고침을 해야만 실시간 반영된다")★
 * 실시간 매매 화면의 코인 차트(`CoinChartPanel`)는 캔들을 한 번 받아 그리고 끝이었다 —
 * 시세는 4초마다 들어오는데 차트는 그대로였다. 형제 모달(`CoinChart.tsx`)은 마지막
 * 캔들만 고치지만 **봉이 넘어가도 새 봉을 열지 않았다** — 1분봉을 켜 두면 한 봉이
 * 몇 분 동안 계속 자랐다. 여기서는 봉 길이가 지나면 새 봉을 연다.
 *
 * 시각 정렬: 새 봉의 시작은 «마지막 봉 시작 + 봉 길이 × k» 다. 백엔드 캔들이 이미 거래소
 * 기준(KST 정시·자정)으로 정렬돼 있으므로 그 격자를 그대로 이어 간다.
 */
export type LiveCandle = { time: number; open: number; high: number; low: number; close: number }

/** 차트 주기 → 봉 길이(초). 모르는 주기·틱 모드는 null(실시간 봉을 만들지 않는다). */
export function candleSeconds(tf: string): number | null {
  switch (tf) {
    case '1': return 60
    case '5': return 300
    case '15': return 900
    case '60': return 3600
    case 'D': return 86_400
    default: return null
  }
}

/**
 * @returns 반영한 캔들과 새 봉인지 여부. 반영할 수 없으면 null(가격 0·주기 모름).
 */
export function applyLiveTick(
  last: LiveCandle | null,
  price: number,
  nowSec: number,
  tfSec: number | null,
): { candle: LiveCandle; isNew: boolean } | null {
  if (!last || !tfSec || !(price > 0) || !Number.isFinite(price)) return null
  if (nowSec >= last.time + tfSec) {
    const k = Math.floor((nowSec - last.time) / tfSec)
    return {
      candle: { time: last.time + k * tfSec, open: price, high: price, low: price, close: price },
      isNew: true,
    }
  }
  return {
    candle: {
      time: last.time,
      open: last.open,
      high: Math.max(last.high, price),
      low: Math.min(last.low, price),
      close: price,
    },
    isNew: false,
  }
}
