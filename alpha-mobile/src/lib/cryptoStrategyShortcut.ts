/**
 * 코인 홈 '전략 바로가기' 자리 — 무엇을 말할지 정하는 순수 함수.
 *
 * ★실측(2026-08-28, 조각 ㋶)★
 * `app/(tabs)/crypto-home.tsx` 의 '전략 바로가기' 는 `TouchableOpacity` 세 개
 * (그리드·DCA·변동성돌파)인데 `onPress` 가 **하나도 붙어 있지 않았다.** 눌리는
 * 것처럼 보이는 버튼을 눌러도 아무 일도 안 나니 고객은 앱이 멈췄다고 읽는다.
 *
 * ★어디로 보낼지부터 셌다 — 보낼 곳이 없었다★
 * · 서버에는 라우트가 있다: `POST /api/crypto/strategy`(`crypto.py:617`,
 *   `CoinStrategyCreate{name, strategy_type, exchange, market, settings}`).
 * · 그런데 그 라우트를 부르는 **화면이 하나도 없다.** `alpha-mobile` 전수에서
 *   `/api/crypto/strategy` 를 POST 하는 곳은 실행/중지(`/{id}/start`·`/stop`)
 *   뿐이고, `alpha-desktop` 에는 `crypto/strategy` 문자열 자체가 0건이다.
 *   `app/scheduled-new.tsx` 는 **주식** 예약전략이라 코인 전략을 못 만든다.
 * · 즉 이 버튼들이 가리킬 화면은 폰에도 PC 에도 없다. 없는 화면으로 보내는 것이
 *   아무 일도 안 나는 것보다 더 나쁘므로, 버튼을 지우고 사실을 밝힌다.
 *
 * ★§178★ '준비 중' 이라는 말만 남기면 고객은 이 탭에서 할 수 있는 일까지
 * 없다고 읽는다. 그래서 **지금 되는 것**(아래 목록의 전략을 실행/중지)과
 * **안 되는 것**(앱에서 새로 만들기)을 갈라서 말한다. 전략 조회가 실패한
 * 상태에서는 '만들 수 없다' 를 덧붙이지 않는다 — 그 고객에게 지금 필요한 말은
 * 조회가 실패했다는 사실이고, 그건 바로 위 사유 칸이 이미 말하고 있다.
 */

export type CryptoStrategyShortcutKind = 'failed' | 'none' | 'has_rows'

export interface CryptoStrategyShortcutView {
  kind: CryptoStrategyShortcutKind
  /** 자리에 그릴 한 줄. 비어 있으면 아무것도 렌더하지 않는다. */
  note: string
}

/** 앱에서 코인 전략을 새로 만들 수 없다는 사실 — 한 곳에서만 문장을 갖는다. */
export const CRYPTO_STRATEGY_NO_CREATE_NOTE =
  '코인 전략은 아직 앱에서 새로 만들 수 없습니다.'

/** 전략을 이미 가진 고객에게 이 탭에서 할 수 있는 일을 가리킨다. */
export const CRYPTO_STRATEGY_TOGGLE_NOTE =
  '아래 「전략 현황」에서 전략을 실행하거나 중지할 수 있습니다.'

/**
 * 전략 조회 성패와 줄 수로 '전략 바로가기' 자리에 쓸 문장을 고른다.
 *
 * @param load     `/api/crypto/strategies` 조회 결과. 'failed' 면 줄 수는 사실이 아니다.
 * @param rowCount 파서가 실제로 읽어 낸 전략 줄 수.
 */
export function cryptoStrategyShortcut(
  load: 'ok' | 'failed',
  rowCount: number,
): CryptoStrategyShortcutView {
  // 못 받았으면 '없다' 도 '있다' 도 말할 수 없다(§178). 위 사유 칸이 말한다.
  if (load === 'failed') return { kind: 'failed', note: '' }

  // 가진 전략이 있으면 만들기보다 먼저 알아야 할 것은 '여기서 켜고 끌 수 있다' 다.
  if (rowCount > 0) return { kind: 'has_rows', note: CRYPTO_STRATEGY_TOGGLE_NOTE }

  return { kind: 'none', note: CRYPTO_STRATEGY_NO_CREATE_NOTE }
}
