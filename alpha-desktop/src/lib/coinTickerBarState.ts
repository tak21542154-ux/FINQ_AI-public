// 코인 시세바(`CoinTicker`) 빈상태 문구 (2026-08-28)
//
// ★왜 이 파일이 생겼나★ 시세바는 `tickers.length === 0` 이면 `return null` 로
// **바를 통째로 지웠다.** 그런데 백엔드는 업비트 공개 API 가 실패하면 — 가짜 시세
// 금지 원칙대로 — 빈 리스트를 200 으로 돌려준다(`crypto.py:337`). 그러니 사라진 바를
// 본 고객은 **원래 없는 자리인지, 시세를 못 받은 것인지 구별할 수 없었다.**
// 없는 것처럼 보이는 것도 거짓말이다(§178) — 못 받았으면 못 받았다고 말한다.
//
// ★문구를 새로 짓지 않는다★ 사유 갈래와 '기다리면 되는가'(`retryHelps`) 의 판단은
// 코인 호가 빈상태(`orderbookFailText.ts`)와 같은 기준을 쓴다 — 한 화면에서 두 말을
// 하지 않기 위해서다. 다만 시세바는 **한 줄짜리 가로 바**라 호가창의 두 줄 상자를
// 그대로 넣을 수 없다. 그래서 제목·사유를 그대로 두되 화면에는 한 줄로 이어 붙인다.
//
// ★어느 거래소를 탓하는가(2026-09-11 · BACKLOG ᵃ⁴-①′ᵐ¹ᶜ³ᵇ⁵ᵃ²ᵃ²¹ᵃ¹′)★
// `no_source` 의 사유가 「업비트 공개 시세가 비어 있습니다」로 **못 박혀** 있었다.
// 그런데 이 바는 더 이상 언제나 업비트가 아니다 — 조각 ᵃ²ᵃ² 이후 `CoinTicker` 는
// 활성 계좌의 거래소(`krExchangeFor`)를 물어보고, 백엔드도 빗썸·코인원 어댑터로
// 갈라 읽는다(`crypto.py get_tickers` → `_fetch_adapter_tickers`). 그 갈래도 실패하면
// 똑같이 **빈 리스트**를 주므로, 빗썸만 연결한 고객이 빗썸 시세를 못 받았을 때
// 앱이 **자기가 쓰지도 않는 거래소**를 탓하고 있었다. 그 고객은 업비트 공지를
// 보러 간다 — 거기엔 아무 일도 없다.
// 그래서 `exchange`(이미 사람이 읽는 이름)를 **필수**로 받아 제목에 싣는다.
// 옵션으로 두면 안 넘기는 호출부가 조용히 옛 문구로 돌아가므로 tsc 가 잡게 한다.
// ★꼴은 호가와 같다★ `orderbookFailText.ts` 의 `no_source` 가 이미
// 「호가를 {거래소} 에서 받지 못했습니다 / 거래소 공개 호가가 비어 있습니다」이므로,
// 이름을 **제목**에 싣고 사유 줄은 거래소를 안 지목하는 그 꼴을 그대로 쓴다.
// 이름은 `krExchangeLabel` 한 벌에서 온다(호가창·차트가 쓰는 그것) — 두 벌로 두면
// 같은 화면이 같은 거래소를 다르게 부른다.
import type { CoinTickersResult, CoinTicker } from '../api/backend'
import { NETWORK_FAIL_CAUSE } from './apiErrorText'

export interface CoinTickerBarFailText {
  title: string
  detail: string
  /** 자동 재시도(5초 주기)로 풀릴 수 있는 사유인가 — false 면 '잠시 후' 라고 말하지 않는다. */
  retryHelps: boolean
}

export type CoinTickerBarState =
  /** 첫 응답 전. 아직 아무것도 확인하지 못했으므로 실패라고 말하지 않는다. */
  | { kind: 'loading' }
  | { kind: 'ok'; tickers: CoinTicker[] }
  | { kind: 'fail'; text: CoinTickerBarFailText }

/**
 * @param exchange 지금 바가 **묻고 있는** 거래소의 표시명(`krExchangeLabel('bithumb')` → `빗썸`).
 *   id 가 아니라 이름이다 — 호가(`orderbookFailText`)와 같은 계약이라 한 화면에서
 *   두 벌이 되지 않는다.
 */
export function coinTickerBarFailText(
  fail: Extract<CoinTickersResult, { ok: false }>,
  exchange: string,
): CoinTickerBarFailText {
  switch (fail.reason) {
    case 'not_deployed':
      // 기다려도 풀리지 않는다 — 서버가 갱신되어야 한다. 정직하게 그렇게 적는다.
      return {
        title: '코인 시세를 서버가 아직 제공하지 않습니다',
        detail: '서버 업데이트가 필요합니다. 앱을 다시 켜도 달라지지 않습니다.',
        retryHelps: false,
      }
    case 'unreachable':
      return {
        title: '코인 시세 서버에 연결하지 못했습니다',
        // ★닿지 못한 «이유» 를 고르지 않는다(§178 · 2026-09-20, 조각 ᵈʳᵛ-g⁶ᵃ¹)★
        // 호가·시세와 **같은 말**이다. 재시도 주기만 이 바의 것(5초)이다.
        detail: `${NETWORK_FAIL_CAUSE}. 5초마다 자동 재시도됩니다.`,
        retryHelps: true,
      }
    case 'server_error':
      return {
        title: `코인 시세 서버 오류 (HTTP ${fail.status})`,
        detail: '5초마다 자동 재시도됩니다.',
        retryHelps: true,
      }
    case 'no_source':
      // ★값을 지어내지 않는다★ 백엔드가 빈 리스트를 준 경우다 — 거래소에서 시세를
      // 못 받았다는 뜻이지, 코인이 없다는 뜻이 아니다(`crypto.py:337`).
      // ★어느 거래소인지 말한다★ 빗썸만 연결한 고객에게 업비트를 탓하면
      // 그 고객은 엄한 곳을 보러 간다. 사유 줄은 거래소를 지목하지 않는다 —
      // 이름은 제목에 한 번만 싣는다(호가와 같은 꼴).
      return {
        title: `코인 시세를 ${exchange} 에서 받지 못했습니다`,
        detail: '거래소 공개 시세가 비어 있습니다. 5초마다 자동 재시도됩니다.',
        retryHelps: true,
      }
  }
}

/**
 * 폴링 결과 하나를 화면 상태로 옮긴다.
 * ★한 번 받은 값을 실패 위에 계속 그리지 않는다★ 실패하면 실패라고 말한다 —
 * 낡은 가격을 지금 값처럼 두면 그 가격으로 판단하게 된다(§178).
 * `null`(첫 응답 전)은 실패가 아니라 `loading` 이다.
 */
export function coinTickerBarState(
  r: CoinTickersResult | null,
  exchange: string,
): CoinTickerBarState {
  if (r === null) return { kind: 'loading' }
  if (r.ok) return { kind: 'ok', tickers: r.tickers }
  return { kind: 'fail', text: coinTickerBarFailText(r, exchange) }
}
