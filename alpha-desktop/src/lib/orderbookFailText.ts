// 코인 호가창 빈상태 문구 (2026-08-28)
//
// ★왜 이 파일이 생겼나★ 호가를 못 받으면 화면은 사유와 무관하게
// "{심볼} 호가 연결 안 됨 (binance) / 잠시 후 자동 재시도됩니다." 한 마디만 했다.
// 고객이 할 수 있는 조치는 사유마다 다르다 —
//   · 서버가 옛 빌드다        → 기다려도 안 된다(서버 배포가 답이다)
//   · 인터넷이 끊겼다          → 내 네트워크를 본다
//   · 거래소가 호가를 안 준다  → 기다리면 된다
//   · 서버가 다른 시장을 줬다  → 그 값으로 주문하면 안 된다
// '잠시 후 자동 재시도' 라고만 말하면 첫 번째·마지막 경우에 **거짓말**이 된다.
import type { GlobalOrderbookFailure } from '../api/coinmarket'
import { NETWORK_FAIL_CAUSE } from './apiErrorText'

export interface OrderbookFailText {
  title: string
  detail: string
  /** 자동 재시도로 풀릴 수 있는 사유인가 — false 면 '기다리면 된다'고 말하지 않는다. */
  retryHelps: boolean
}

const MARKET_LABEL: Record<string, string> = { spot: '현물', future: '무기한 선물' }

/** 시장 라벨은 시세 빈상태(`coinQuoteFailText`)도 같은 것을 쓴다 — 한 화면에서 두 말을 하지 않는다. */
export function marketLabel(v?: string | null): string {
  if (!v) return '알 수 없는 시장'
  return MARKET_LABEL[v] ?? v
}

/**
 * 사유 → 문구의 본체. `head` 는 **종목명을 뺀** 제목이다.
 * 넓은 화면은 앞에 심볼을 붙여 쓰고(`orderbookFailText`), 셀이 좁은 멀티호가는
 * 심볼이 이미 셀 헤더에 있으므로 붙이지 않는다(`orderbookFailCellText`).
 */
function failParts(
  fail: GlobalOrderbookFailure,
  exchange: string,
): { head: string; detail: string; retryHelps: boolean } {
  switch (fail.reason) {
    case 'not_deployed':
      return {
        head: '호가를 서버가 아직 제공하지 않습니다',
        // 기다려도 풀리지 않는다 — 서버가 갱신되어야 한다. 정직하게 그렇게 적는다.
        detail: '서버 업데이트가 필요합니다. 앱을 다시 켜도 달라지지 않습니다.',
        retryHelps: false,
      }
    case 'server_error':
      return {
        head: `호가 서버 오류 (HTTP ${fail.status})`,
        detail: '잠시 후 자동 재시도됩니다.',
        retryHelps: true,
      }
    case 'unreachable':
      return {
        head: '호가 서버에 연결하지 못했습니다',
        // ★닿지 못한 «이유» 를 고르지 않는다(§178 · 2026-09-20, 조각 ᵈʳᵛ-g⁶ᵃ¹)★
        // 시세(`coinQuoteFailText`)와 **같은 말**이다 — 같은 원인이므로.
        detail: `${NETWORK_FAIL_CAUSE}. 잠시 후 자동 재시도됩니다.`,
        retryHelps: true,
      }
    case 'no_source':
      return {
        head: `호가를 ${exchange} 에서 받지 못했습니다`,
        // 백엔드가 준 사유가 있으면 그대로 전한다 — 우리가 지어내지 않는다.
        detail: fail.detail
          ? `${fail.detail} 잠시 후 자동 재시도됩니다.`
          : '거래소 공개 호가가 비어 있습니다. 잠시 후 자동 재시도됩니다.',
        retryHelps: true,
      }
    case 'market_mismatch':
      return {
        head: `${marketLabel(fail.want)} 호가를 받지 못했습니다`,
        // ★합성하지 않는 이유를 말한다★ 값이 없는 게 아니라, 다른 시장 값이 왔다.
        detail: `서버가 ${marketLabel(fail.got)} 호가를 보냈습니다.`
          + ' 다른 시장 값을 이 자리에 그리지 않습니다 — 서버 업데이트가 필요합니다.',
        retryHelps: false,
      }
  }
}

export function orderbookFailText(
  fail: GlobalOrderbookFailure,
  symbol: string,
  exchange: string,
): OrderbookFailText {
  const p = failParts(fail, exchange)
  return { title: `${symbol} ${p.head}`, detail: p.detail, retryHelps: p.retryHelps }
}

/**
 * 멀티호가 셀처럼 **폭이 좁은 자리**용 — 같은 사유·같은 판단(`retryHelps`)에
 * 제목에서 종목명만 뗀다. 셀 헤더가 이미 종목명을 보여주므로 중복이고,
 * 창을 최소(360px)까지 줄이면 한 줄에 다섯 자밖에 안 들어가 그 중복이
 * **사유를 화면 밖으로 밀어낸다**.
 * ★문구를 새로 짓지 않는다★ 넓은 화면과 같은 말을 해야 같은 사유로 읽힌다.
 */
export function orderbookFailCellText(
  fail: GlobalOrderbookFailure,
  exchange: string,
): OrderbookFailText {
  const p = failParts(fail, exchange)
  return { title: p.head, detail: p.detail, retryHelps: p.retryHelps }
}
