// 주식(KRX·미국) 호가 **조회 실패** 문구 — 사유별로 갈라 말한다. (2026-09-04)
//
// ★왜 이 파일이 생겼나★ 멀티호가(`MultiOrderbook.tsx`)의 주식 갈래는 `catch` 에서
// 예외를 통째로 버리고 `state:'error'` 만 냈고, 셀은 원인과 무관하게
// **「시세 연결 안 됨」 한 마디만** 했다. 바로 옆 코인 셀은 같은 자리에서
// `orderbookFailCellText` 로 not_deployed·server_error·unreachable·no_source 를
// 갈라 말한다 — 한 화면 안에서 주식만 원인을 삼키고 있었다.
// 고객이 할 수 있는 조치가 사유마다 다르다(로그인 만료 / 서버 배포 / 네트워크 /
// 기다리면 됨). '연결 안 됨' 이라고만 하면 앞의 셋에서 **엉뚱한 곳을 뒤진다.**
//
// ★코인 문구(`orderbookFailText`)를 그대로 쓰지 않는 이유★ 그쪽 `no_source` 는
// 「호가를 {거래소} 에서 받지 못했습니다」라 거래소 이름을 요구한다. 주식 호가의
// 출처는 거래소가 아니라 **백엔드(+키움 브리지)** 다 — 없는 거래소 이름을 지어내
// 넣느니 이 자리의 사실만 말한다. `retryHelps` 의 뜻·색 규칙은 **같은 한 벌**이다.
import type { StockOrderbookFailure } from '../api/backend'
import type { OrderbookFailText } from './orderbookFailText'
import { NETWORK_FAIL_CAUSE } from './apiErrorText'

/**
 * 사유 → 문구. `title` 은 **종목명을 뺀** 제목이다 — 멀티호가 셀은 헤더가 이미
 * 종목명을 보여주고, 최소 폭(85px)에서는 그 중복이 사유를 화면 밖으로 밀어낸다.
 * (코인 쪽 `orderbookFailCellText` 와 같은 판단이다.)
 */
export function stockOrderbookFailCellText(fail: StockOrderbookFailure): OrderbookFailText {
  switch (fail.reason) {
    case 'auth':
      return {
        title: '로그인이 만료되었습니다',
        // ★여기서 '브리지를 확인하라' 고 하면 안 된다★ 브리지를 아무리 켜도 안 풀린다.
        detail: '다시 로그인하면 호가가 표시됩니다.',
        retryHelps: false,
      }
    case 'not_deployed':
      return {
        title: '호가를 서버가 아직 제공하지 않습니다',
        detail: '서버 업데이트가 필요합니다. 앱을 다시 켜도 달라지지 않습니다.',
        retryHelps: false,
      }
    case 'server_error':
      return {
        title: `호가 서버 오류 (HTTP ${fail.status})`,
        detail: '잠시 후 자동 재시도됩니다.',
        retryHelps: true,
      }
    case 'unreachable':
      return {
        title: '호가 서버에 연결하지 못했습니다',
        // 서버가 만든 사유(콜드스타트 타임아웃 안내 등)가 있으면 그대로 전한다.
        detail: fail.detail
          ? `${fail.detail} 잠시 후 자동 재시도됩니다.`
          // ★닿지 못한 «이유» 를 고르지 않는다(§178 · 2026-09-20, 조각 ᵈʳᵛ-g⁶ᵃ¹)★
          // 서버가 사유를 줬으면 위에서 그것을 쓴다. 사유가 없을 때만 이 말이다 —
          // 그때 우리가 아는 것은 「요청이 서버까지 가지 못했다」 하나뿐이다.
          : `${NETWORK_FAIL_CAUSE}. 잠시 후 자동 재시도됩니다.`,
        retryHelps: true,
      }
    case 'no_source':
      return {
        title: '현재가를 받지 못했습니다',
        detail: fail.detail
          ? `${fail.detail} 잠시 후 자동 재시도됩니다.`
          : '서버가 시세를 받지 못했습니다. 잠시 후 자동 재시도됩니다.',
        retryHelps: true,
      }
  }
}
