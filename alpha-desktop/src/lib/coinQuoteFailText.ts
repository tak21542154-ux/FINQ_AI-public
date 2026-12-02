// 코인 **시세** 빈상태 문구 (2026-08-28)
//
// ★왜 이 파일이 생겼나★ 시세정보 패널은 코인 시세를 못 받으면 사유와 무관하게
// "코인 시세를 불러올 수 없습니다 / 잠시 후 다시 시도하세요" 한 마디만 했다.
// 그 둘째 줄은 갈래에 따라 **거짓말**이 된다 —
//   · 서버가 옛 빌드다(404)        → 기다려도 안 된다. 서버 배포가 답이다.
//   · 서버가 다른 시장을 줬다       → 기다려도 안 된다. 그 값으로 주문하면 안 된다.
//   · 인터넷이 끊겼다              → 내 네트워크를 본다.
//   · 거래소가 실시세를 안 준다     → 기다리면 된다(패널이 10초마다 다시 묻는다).
//
// ★문구를 새로 짓지 않는다★ 사유 타입도 문장 규칙도 호가(`orderbookFailText.ts`)와
// 같은 벌이다. 같은 원인에 호가창과 시세정보가 다른 말을 하면 고객은 두 개의 다른
// 문제로 읽는다. 주어만 '호가' → '시세' 로 바뀐다.
import type { GlobalQuoteFailure } from '../api/coinmarket'
import { marketLabel } from './orderbookFailText'
import { NETWORK_FAIL_CAUSE } from './apiErrorText'

export interface CoinQuoteFailText {
  title: string
  detail: string
  /** 자동 재시도로 풀릴 수 있는 사유인가 — false 면 '기다리면 된다'고 말하지 않는다. */
  retryHelps: boolean
}

/**
 * 사유 → 문구.
 *
 * `exchange` 는 **그 사유를 실제로 낸 거래소**의 표기 이름이다(물어본 id 가 아니라
 * `fetchGlobalTickerAcrossResult` 가 돌려준 것). 화면 라벨과 다른 거래소 이야기를
 * 하지 않기 위해서다.
 */
export function coinQuoteFailText(
  fail: GlobalQuoteFailure,
  exchange: string,
): CoinQuoteFailText {
  switch (fail.reason) {
    case 'not_deployed':
      return {
        title: '시세를 서버가 아직 제공하지 않습니다',
        // 호가 쪽 `not_deployed` 와 **같은 말**이다 — 같은 원인이므로.
        detail: '서버 업데이트가 필요합니다. 앱을 다시 켜도 달라지지 않습니다.',
        retryHelps: false,
      }
    case 'server_error':
      return {
        title: `시세 서버 오류 (HTTP ${fail.status})`,
        detail: '잠시 후 자동 재시도됩니다.',
        retryHelps: true,
      }
    case 'unreachable':
      return {
        title: '시세 서버에 연결하지 못했습니다',
        // ★닿지 못한 «이유» 를 고르지 않는다(§178 · 2026-09-20, 조각 ᵈʳᵛ-g⁶ᵃ¹)★
        // 이 갈래는 `timedFetch` 가 던진 회다 — 고객 인터넷인지, 우리 서버(Render)가
        // 내려간 것인지 브라우저는 구분해 주지 않는다. 「네트워크를 확인하라」고만 하면
        // **서버가 죽은 날 고객이 자기 공유기만 붙잡는다.** 어휘는 제품 한 벌을 쓴다.
        detail: `${NETWORK_FAIL_CAUSE}. 잠시 후 자동 재시도됩니다.`,
        retryHelps: true,
      }
    case 'no_source':
      return {
        title: `실시세를 ${exchange} 에서 받지 못했습니다`,
        // 백엔드가 준 사유가 있으면 그대로 전한다 — 우리가 지어내지 않는다.
        detail: fail.detail
          ? `${fail.detail} 잠시 후 자동 재시도됩니다.`
          : '거래소 공개 시세가 비어 있습니다. 잠시 후 자동 재시도됩니다.',
        retryHelps: true,
      }
    case 'market_mismatch':
      return {
        title: `${marketLabel(fail.want)} 시세를 받지 못했습니다`,
        // ★그리지 않는 이유를 말한다★ 값이 없는 게 아니라, 다른 시장 값이 왔다.
        detail: `서버가 ${marketLabel(fail.got)} 시세를 보냈습니다.`
          + ' 다른 시장 값을 이 자리에 그리지 않습니다 — 서버 업데이트가 필요합니다.',
        retryHelps: false,
      }
  }
}
