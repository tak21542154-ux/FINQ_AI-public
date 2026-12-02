/**
 * paperLimitTick — 내장 모의투자(`PaperTradingPanel`)의 **지정가 호가 안내** 규칙 (순수)
 *
 * ★왜 있나 — BACKLOG ⓡ-1ᵇ¹ᵇ‴ᵃ★
 * 직전 회차가 폰(`alpha-mobile/app/paper-account.tsx`)에서 같은 구멍을 닫았다
 * (`alpha-mobile/src/lib/paperLimitTick.ts`). PC 모의투자 패널의 지정가 칸에는
 * 호가 안내가 **0곳**이었다 — 같은 백엔드·같은 `round_to_tick` 인데 기기마다
 * 다른 말을 하고 있었다. 여기 문장은 폰과 **한 글자도 다르지 않게** 맞춘다.
 *
 * ★그 자리에서 실제로 일어나는 일 — 백엔드 소스로 셌다★
 *   · `paper_fill.simulate_fill():315` 는 지정가를 받자마자
 *     `limit_price = float(tick_rule(limit_price, side))` 로 **바꿔서** 판정한다.
 *   · 마켓별 `tick_rule` 은 `paper_trading_service.py:46,56,73,84,95` 에 있다 —
 *     `kr_stock` 만 `round_to_tick`(KRX 표: 매수 내림 · 매도 올림)이고
 *     나머지 넷은 `no_tick`(넣은 값 그대로).
 *   · 그런데 대기(예약) 주문에 저장되는 값은 **고객이 넣은 원래 값**이다
 *     (`paper_account.py:569,592` — `"limit_price": limit_price`). 목록은 그 값을
 *     그리고, 체결 판정은 바뀐 값으로 한다.
 *   → 국내주식 모의에서 5,001원 매수를 내면 화면에는 5,001원이 걸려 있는데
 *     엔진은 **5,000원**으로 닿았는지를 본다. 고객은 그 1원을 모른다(§178).
 *
 * ★값을 대신 고쳐 보내지 않는다(§178)★ 여기 함수는 아무것도 반올림해 주지 않는다.
 * 전송되는 값은 고객이 칸에 둔 그대로고, 주문을 막지도 않는다 — 무슨 일이 일어나는지
 * **미리 말할 뿐**이다.
 *
 * ★모르는 마켓에는 아무 말도 하지 않는다(§178)★ 해외주식·글로벌 현물/선물은
 * 백엔드가 호가를 맞추지 않고(`no_tick`) 그쪽 실제 호가 체계를 이 레인이 잰 적이
 * 없으므로 여기서 할 말이 없다 — 표를 지어내 말하지 않는다.
 *
 * ★코인(원화)은 «다른 이유로» 말한다 — BACKLOG ⓡ-1ᵇ¹ᵇ‴ᵇᵈ★ 여기도 모의는 호가를
 * 맞추지 않는다(`no_tick`). 그래서 종전에는 침묵했다. 그런데 폰 쪽 회차(ⓡ-1ᵇ¹ᵇ‴ᵇ)가
 * 다시 재어 보니 침묵의 근거가 틀렸다 — **실전 거래소는 맞춘다.** 즉 모의에서 통하던
 * 지정가가 실계좌에서는 반려된다(우리 코인 어댑터 `upbit_adapter.py`·
 * `bithumb_adapter.py`·`coinone_adapter.py` 에 호가 정렬 0건 — 친 값이 그대로 나간다).
 * 그러니 여기서 할 말은 「모의가 어떤 값으로 판정하는가」가 아니라
 * **「이 값은 실전에서 반려될 수 있다」** 다. 폰은 이미 말하고 PC 만 침묵하고 있었다 —
 * 같은 모의 계좌를 기기마다 다르게 설명하던 자리다. 표는 `lib/cryptoKrwTick`(PC 코인
 * 주문 패널이 이미 쓰는 그 표) 한 벌을 쓴다 — 업비트 원화 마켓 기준이고, 폰 표와
 * 값이 같다.
 *
 * ★표는 새로 만들지 않았다★ 국내주식 호가는 `lib/krxTick` 한 벌을 그대로 쓴다.
 * 그 표는 폰 `alpha-mobile/src/lib/krxTick.ts`·백엔드 `paper_fill.TICK_TABLE` 과
 * 같은 사실 표다. 여기서 따로 적으면 같은 값을 화면마다 다르게 말하게 된다.
 */

import type { PaperMarket } from '../api/backend'
import {
  ceilToCryptoKrwTick,
  cryptoKrwAmountLabel,
  cryptoKrwTickSize,
  floorToCryptoKrwTick,
  isOnCryptoKrwTick,
} from './cryptoKrwTick'
import {
  floorToKrxTick,
  ceilToKrxTick,
  isOnKrxTick,
  krxTickHintText,
  krxTickSize,
} from './krxTick'

/** 이 마켓의 모의체결이 지정가를 호가에 맞춰 **바꾸는가**. */
export function paperMarketSnapsToTick(market: PaperMarket | string): boolean {
  // 백엔드 `paper_trading_service.py` 의 `tick_rule` 과 한 벌이다.
  // kr_stock → round_to_tick · 나머지 → no_tick.
  return market === 'kr_stock'
}

/**
 * 이 마켓이 **실전 거래소에서** 호가 단위를 강제하는 원화 코인인가.
 *
 * ★모의가 맞추는가(`paperMarketSnapsToTick`)와 다른 물음이다★ 코인(원화)은
 * 모의는 안 맞추고 실전은 맞춘다 — 그 어긋남이 이 화면이 말해야 할 것이다.
 */
export function paperMarketIsKrwCrypto(market: PaperMarket | string): boolean {
  // 백엔드 `paper_trading_service.MARKETS['crypto']` = 업비트 **원화마켓**
  // (수수료 0.05% · 최소주문 5,000원). 글로벌 현물/선물은 USDT 라 해당 없음.
  return market === 'crypto'
}

/** 입력칸 아래 한 줄 — 「이 가격대의 호가 단위」. 할 말이 없으면 `null`. */
export function paperTickHint(market: PaperMarket | string, priceText: string): string | null {
  const p = Number(priceText)
  if (!Number.isFinite(p) || p <= 0) return null
  if (paperMarketSnapsToTick(market)) return krxTickHintText(p)
  // ★모의가 맞추지 않는다는 것까지 같은 줄에 적는다★ 「호가 단위: 1원」만 적으면
  // 모의가 그 단위로 맞춰 준다는 뜻으로 읽힌다 — 여기서는 안 맞춘다(§178).
  if (paperMarketIsKrwCrypto(market)) {
    return (
      `이 가격대의 원화 마켓 호가 단위: ${cryptoKrwAmountLabel(cryptoKrwTickSize(p))}원 ` +
      '— 모의체결은 이 단위를 맞추지 않습니다'
    )
  }
  return null
}

/**
 * 호가에 안 맞는 지정가일 때의 경고. 맞으면 `null`(아무 말도 하지 않는다).
 *
 * ★어느 쪽으로 바뀌는지 «이 주문 기준으로» 적는다★ 매수는 내림, 매도는 올림이라
 * 방향이 갈린다(`paper_fill.round_to_tick`). 둘 다 적으면 고객은 자기 주문이 어느
 * 값으로 판정되는지 여전히 모른다.
 */
export function paperOffTickWarning(
  market: PaperMarket | string,
  priceText: string,
  side: 'buy' | 'sell',
): string | null {
  const p = Number(priceText)
  if (!Number.isFinite(p) || p <= 0) return null
  if (paperMarketIsKrwCrypto(market)) return krwCryptoRealTickWarning(p)
  if (!paperMarketSnapsToTick(market)) return null
  if (isOnKrxTick(p)) return null
  const fitted = side === 'buy' ? floorToKrxTick(p) : ceilToKrxTick(p)
  // 내림해서 0원이 되는 값(1원 미만)은 주문가가 아니다 — 백엔드도 그때는 거절한다
  // (`simulate_fill`: `if limit_price <= 0: REJECTED`). 그 사실을 그대로 적는다.
  if (fitted <= 0) {
    return (
      `${priceLabel(p)}원은 호가 단위(${krxTickSize(p).toLocaleString()}원)에 맞지 않습니다. ` +
      '모의체결은 이 값을 호가에 맞추면 0원이 되어 주문을 거절합니다.'
    )
  }
  return (
    `${priceLabel(p)}원은 호가 단위(${krxTickSize(p).toLocaleString()}원)에 맞지 않습니다. ` +
    `모의체결은 ${side === 'buy' ? '매수라 내림해' : '매도라 올림해'} ` +
    `${fitted.toLocaleString()}원으로 판정합니다 — 대기 목록에는 넣으신 값이 그대로 남습니다.`
  )
}

/**
 * 코인(원화) 지정가가 **실전 거래소** 호가에 안 맞을 때의 한 줄. 맞으면 `null`.
 *
 * ★모의가 어떻게 판정하는지와 섞지 않는다★ 모의는 이 값을 **그대로** 판정한다
 * (`no_tick`) — 그러니 「N원으로 판정합니다」라 말하면 거짓이다. 여기서 말할 것은
 * 「지금은 그대로 통하지만 실계좌에서는 반려될 수 있다」 하나다.
 *
 * ★가까운 호가를 «둘 다» 적는다★ 하나만 적으면 우리가 고른 쪽으로 유도하는 것이
 * 된다. 매수·매도 어느 쪽이 유리한지는 고객이 정할 일이다(코인 주문 패널의
 * `cryptoKrwOffTickWarningText` 와 같은 규약).
 *
 * ★막지 않는다(§178)★ 이 표는 업비트 원화 마켓 기준이고 거래소마다 다를 수 있다 —
 * 「반려될 수 있습니다」까지만 말하고 모의 주문 전송은 그대로 둔다.
 */
function krwCryptoRealTickWarning(price: number): string | null {
  if (isOnCryptoKrwTick(price)) return null
  const t = cryptoKrwTickSize(price)
  const lo = floorToCryptoKrwTick(price)
  const hi = ceilToCryptoKrwTick(price)
  const near =
    lo > 0
      ? `${cryptoKrwAmountLabel(lo)}원 또는 ${cryptoKrwAmountLabel(hi)}원이 가까운 호가입니다. `
      : `${cryptoKrwAmountLabel(hi)}원이 가장 가까운 호가입니다. `
  return (
    `${cryptoKrwAmountLabel(price)}원은 원화 마켓 호가 단위(${cryptoKrwAmountLabel(t)}원)에 ` +
    '맞지 않습니다 — 모의투자는 이 값 그대로 체결 판정하지만, 실계좌에서는 거래소가 ' +
    `반려할 수 있습니다. ${near}` +
    '(거래소마다 호가 단위가 달라 모의 주문을 막지는 않습니다.)'
  )
}

/**
 * 화면에 적을 가격 글자. ★소수부를 반올림해 되읽지 않는다(§178)★
 * `toLocaleString()` 에 맡기면 5,000.5678 이 「5,000.568」로 돌아와, 고객이 넣지 않은
 * 숫자를 우리가 지어내 보여 준다.
 */
function priceLabel(price: number): string {
  const s = String(price)
  if (s.includes('e') || s.includes('E')) return s
  const dot = s.indexOf('.')
  if (dot === -1) return price.toLocaleString()
  return `${Number(s.slice(0, dot)).toLocaleString()}${s.slice(dot)}`
}

/**
 * **이미 걸려 있는** 대기 주문 한 건이 어느 값으로 판정되는지. 맞으면 `null`.
 *
 * ★왜 따로 있나 — BACKLOG ⓡ-1ᵇ¹ᵇ‴ᵃ¹★ 위의 `paperOffTickWarning` 은 «주문을 내기
 * 전»에만 뜬다. 주문을 내고 나면 화면에 남는 것은 미체결 목록뿐인데, 그 목록은
 * 고객이 넣은 원래 값만 적는다(`paper_account.py:569`). 5,001원짜리 매수를 걸어 둔
 * 고객은 목록에서 5,001원만 보고, 엔진은 계속 5,000원에 닿았는지를 본다
 * (`paper_account.py:717` → `simulate_fill` → `tick_rule`) — 배너를 놓쳤거나 앱을
 * 다시 켠 고객에게는 그 사실을 말해 주는 곳이 **한 곳도 없었다**.
 *
 * ★목록 값을 바꿔 그리지 않는다(§178)★ 실제로 저장된 주문가는 넣은 값 그대로다.
 * 그 값을 판정가로 **덮어쓰면** 취소·재주문 때 고객이 다른 값을 기억하게 된다.
 * 원래 값은 그대로 두고 판정가를 **한 줄 덧붙일 뿐**이다.
 *
 * ★폰과 한 글자도 다르지 않다★ 문장은 `alpha-mobile/src/lib/paperLimitTick.ts`
 * 의 같은 이름 함수와 한 벌이다 — 같은 주문을 기기마다 다르게 말하지 않는다.
 */
export function paperPendingTickNote(
  market: PaperMarket | string,
  limitPrice: number,
  side: 'buy' | 'sell',
): string | null {
  if (!Number.isFinite(limitPrice) || limitPrice <= 0) return null
  // ★코인(원화)은 배너와 같은 이유로 여기서도 말한다(ⓡ-1ᵇ¹ᵇ‴ᵇᵈ)★ 주문 칸의 배너는
  // 내기 «전»에만 뜬다. 걸어 둔 주문을 목록에서 보는 고객(앱을 다시 켠 고객 포함)이
  // 실전에서 반려될 값인지 알 곳이 없으면, 그 습관은 실계좌에 그대로 간다.
  // ★말이 짧아야 한다★ 목록 한 줄이라 「무엇이 문제인가」만 적고, 가까운 호가와
  // 「막지 않는다」는 주문 칸 배너가 말한다.
  if (paperMarketIsKrwCrypto(market)) {
    if (isOnCryptoKrwTick(limitPrice)) return null
    return (
      `원화 마켓 호가 단위(${cryptoKrwAmountLabel(cryptoKrwTickSize(limitPrice))}원)에 ` +
      '맞지 않는 값입니다 — 모의는 이 값 그대로 판정하지만 실계좌에서는 반려될 수 있습니다.'
    )
  }
  if (!paperMarketSnapsToTick(market)) return null
  if (isOnKrxTick(limitPrice)) return null
  const fitted = side === 'buy' ? floorToKrxTick(limitPrice) : ceilToKrxTick(limitPrice)
  // 내림해서 0원이 되는 주문은 영영 체결되지 않는다 — `simulate_fill` 이 매번
  // 거절하고(`limit_price <= 0`) 이 주문은 대기 목록에 그대로 남는다. 「곧 채워질
  // 주문」인 척하지 않는다.
  if (fitted <= 0) {
    return (
      `호가 단위(${krxTickSize(limitPrice).toLocaleString()}원)에 맞추면 0원이 되어 ` +
      '체결되지 않습니다.'
    )
  }
  return (
    `체결 판정은 ${fitted.toLocaleString()}원 기준입니다 — ` +
    `${side === 'buy' ? '매수라' : '매도라'} 호가 단위(${krxTickSize(limitPrice).toLocaleString()}원)에 ` +
    `맞춰 ${side === 'buy' ? '내림' : '올림'}합니다.`
  )
}
