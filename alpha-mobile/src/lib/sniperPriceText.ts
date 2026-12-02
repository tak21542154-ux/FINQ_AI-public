/**
 * WILD_SNIPER 화면의 **가격 표기**.
 *
 * ★2026-09-06 실측(BACKLOG ⓐ-2‴ᵖᶜ⁷‴) — 추측 0건, 화면과 백엔드 소스로 셌다★
 * 스나이퍼 패널은 포지션·체결의 가격을 전부 `toFixed(4)` 한 벌로 찍었다
 * (`WildSniperPanel.tsx` 진입가·TP·SL·HIGH·체결 진입/청산 — 폰 `sniper.tsx` 도 같다).
 * 그런데 이 봇이 고르는 종목은 **가격이 아니라 24h 거래량**으로 정해진다
 * (`wild_sniper.SniperConfig.min_24h_volume_usdt = 50_000_000`,
 *  `scan_top_n = 20`). 거래량 상위 20개에는 1개당 0.00001 USDT 대의 코인이
 * 늘 들어온다. 그 종목에 붙으면 화면이 이렇게 됐다:
 *   · 진입가 `0.00004509` → **`0.0000`**  (값이 있는데 없다고 말한다 §178)
 *   · TP `0.00004735` · SL `0.00004283` → **셋 다 `0.0000`**
 *     → 익절선과 손절선이 같은 값으로 보여 포지션이 어디로 가는지 읽을 수 없다.
 *   · 반대로 `109.18` 은 `109.1800` 으로 없는 자리를 채웠다.
 * 통화도 한 글자도 없었다 — `82150.5` 와 `0.0000` 이 나란히 서 있을 뿐이었다.
 *
 * 자릿수 규칙은 이미 있는 글로벌 마켓 한 벌(`coinPriceText.formatCoinPriceIn`,
 * 유효숫자 6자리)을 그대로 쓴다. 표를 새로 만들면 같은 값이 화면마다 갈린다.
 */
import { formatCoinPriceIn, formatCoinQty } from './coinPriceText'

/**
 * 스나이퍼 가격 한 칸.
 *
 * ★0 이 아닌 가격을 「0」이라 쓰지 않는다(§178)★ 소수 8자리(거래소 정밀도 상한)로도
 * 0 이 되는 값은 숫자를 지어내지 않고 `<0.00000001` 로 '있긴 하다' 만 말한다 —
 * `coinPriceText.formatCoinQty` 가 잔량에 쓰는 것과 같은 문장이다.
 */
export function sniperPriceText(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '-'
  if (value === 0) return '0'
  const text = formatCoinPriceIn(value, 'USDT')
  if (Number(text.replace(/,/g, '')) === 0) {
    return value > 0 ? '<0.00000001' : '>-0.00000001'
  }
  return text
}

/**
 * 이 봇이 쓰는 **견적 통화** — 스냅샷이 실제로 알려 준 값만 쓴다.
 *
 * ★모르면 지어내지 않는다(§178)★ `quote_currency` 는 봇 설정값이고
 * (`models.SniperBotConfig.quote_currency`, 기본 `USDT`) 고객이 바꿀 수 있다.
 * 스냅샷은 `config`(= `SniperConfig.to_dict()`)에 그 값을 담아 준다. 봇이 멈춰
 * 있으면 스냅샷 자체가 `null` 이라 알 방법이 없다 — 그럴 땐 단위를 안 적는다.
 * 틀린 통화를 적는 것보다 안 적는 것이 낫다.
 */
export function sniperQuoteCurrency(
  snap: { config?: { quote_currency?: string | null } | null } | null | undefined,
): string | null {
  const raw = snap?.config?.quote_currency
  if (typeof raw !== 'string') return null
  const q = raw.trim().toUpperCase()
  return q ? q : null
}

/**
 * 스나이퍼 **수량** 한 칸.
 *
 * ★2026-09-06 실측(BACKLOG ⓐ-2‴ᵖᶜ⁷⁗) — 조각 21 이 세고 안 고친 자리다★
 * 가격 여섯 칸을 고치는 동안 같은 줄의 수량은 `qty.toFixed(6)` 그대로였다
 * (`WildSniperPanel.tsx` · 폰 `sniper.tsx`, 각 한 곳). 이 봇은 **금액**으로
 * 진입하므로(`SniperConfig.initial_position_usdt = 50` · `min_position_usdt = 30`)
 * 수량은 그 금액을 단가로 나눈 값이다 — 종목 단가가 0.00001 USDT 대면 수량이
 * 백만 단위로 나온다. `node` 로 재현했다:
 *   · PEPE  `3000000.000000`  (자릿수 구분이 없어 0 을 세어야 자릿수를 안다)
 *   · SHIB  `4000000.000000`
 *   · BTC   `0.000365`         (이쪽은 맞다 — 자릿수가 값 크기와 우연히 맞았다)
 * 즉 **없는 값을 말하지는 않았지만**, 몇 개를 들고 있는지 읽으려면 세어야 했다.
 *
 * 자릿수는 새 표를 만들지 않고 이미 있는 잔량 한 벌(`coinPriceText.formatCoinQty`,
 * 유효숫자 4자리·상한 8자리)을 그대로 쓴다. 호가창·보유잔고가 쓰는 그 표다 —
 * 표를 새로 만들면 같은 코인 수량이 화면마다 갈린다.
 *
 * ★0 이 아닌 수량을 「0」이라 쓰지 않는다(§178)★ 그 가드도 `formatCoinQty` 것을
 * 그대로 물려받는다(`<0.00000001`).
 */
export function sniperQtyText(value: number | null | undefined): string {
  return formatCoinQty(value)
}

/**
 * 섹션 제목에 단위를 한 번만 적는다 — 「진행 포지션 (2) · 가격 단위 USDT」.
 *
 * 줄마다 붙이면 `0.00004509 USDT @ ...` 처럼 좁은 폭에서 줄바꿈이 난다(폰은 더하다).
 * 조각 20 이 폰 백테스트 체결 목록에 쓴 것과 같은 자리·같은 말이다.
 *
 * ★2026-09-06(ⓐ-2‴ᵖᶜ⁷⁵) — 무엇의 단위인지도 갈라 적는다★ 「최근 거래」 칸에는
 * 가격만 있는 게 아니라 **손익**(`pnl_usdt`)도 같은 통화로 서 있다. 종전에는
 * 그 숫자에 단위가 한 글자도 없어 `+1.35` 가 통화인지 %인지 바로 아래 줄의
 * `+2.70%` 와 견주기 전에는 읽히지 않았다. `unitOf` 로 그 칸이 무엇의 단위인지
 * 적는다 — 기본값은 종전 그대로 「가격」이라 다른 호출부는 한 글자도 안 바뀐다.
 */
export function sniperSectionTitle(
  base: string,
  count: number | null | undefined,
  quote: string | null,
  unitOf: string = '가격',
): string {
  // ★못 읽었으면 건수를 지어내지 않는다(§178)★ `(0)` 은 측정값이 아니다 — 그 회에는
  //   «—» 를 적고, 왜 모르는지는 그 칸이 따로 말한다(`sniperTradeLoadView`).
  const head = `${base} (${typeof count === 'number' && Number.isFinite(count) ? count : '—'})`
  return quote ? `${head} · ${unitOf} 단위 ${quote}` : head
}
