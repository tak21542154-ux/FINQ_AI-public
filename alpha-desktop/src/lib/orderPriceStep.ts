/**
 * orderPriceStep — «처음 주문을 낼 때» 가격 칸의 규칙 (순수 · PC)
 *
 * ★왜 있나 — BACKLOG ⓡ-1ᵇ¹ᵇ 「주문을 «처음 낼 때»는 PC 에 이 안내가 없다」★
 * 호가 단위 안내와 [▲]/[▼] 「한 칸」은 여태 **정정 창**(`PortfolioPanel`)과
 * **폰 주문 화면**(`alpha-mobile/app/order.tsx`)에만 있었다. 정작 훨씬 잦은
 * «신규 주문»(`OrderPanel`)에는 없었고, 그 자리에는 세 번째 호가표
 * (`getKrxTick`/`snapToTick`)가 따로 적혀 있었다.
 *
 * ★그 세 번째 표의 [▼] 는 대역 경계에서 칸을 건너뛰었다★ 지금 가격의 단위로
 * 빼고 나서 올림했기 때문이다:
 *   · 20,000원 → `snapToTick(20000-50,'up')` = **19,950**  (맞는 값은 19,990 — 네 칸)
 *   ·  5,000원 → 4,990  (맞는 값은 4,995 — 두 칸)
 *   ·  2,000원 → 1,995  (맞는 값은 1,999 — 네 칸)
 *   · 50,000원 → 49,900 (맞는 값은 49,950) · 200,000원 → 199,500 (맞는 값은 199,900)
 *   · 500,000원 → 499,000 (맞는 값은 499,500)
 * 매도 지정가라면 고객이 의도한 것보다 **아래**에 주문이 선다.
 *
 * ★표를 새로 만들지 않았다★ 정정 창·폰과 **같은 표**(`lib/krxTick` — 백엔드
 * 모의체결 `paper_fill.py:55 TICK_TABLE` 과 같은 사실)를 쓴다. 네 곳이 다른
 * 호가 단위를 말하면 모의와 실전이, 기기끼리도, 신규와 정정도 어긋난다.
 *
 * ★몰래 고쳐 보내지 않는다(§178)★ 여기 함수는 아무것도 반올림해 주지 않는다.
 * 전송되는 값은 고객이 칸에 둔 값 그대로다(`OrderPanel` 의 전송 코드 0줄 안 바꿨다).
 *
 * ★경고는 하되 막지는 않는다(§178)★ 이 표는 일반 주식 기준이고 ETF·ETN·ELW 는
 * 체계가 다르다 — 우리가 안다고 말할 근거가 없는 것으로 정상인 주문을 거부하지 않는다.
 *
 * ★미국주식은 KRX 호가가 아니다★ $0.01 자유 입력이라 호가 단위를 말하지 않는다.
 */
import { stepKrxPrice, krxTickHintText, krxOffTickWarningText } from './krxTick'

export interface OrderPriceCtx {
  /** 미국주식이면 KRX 호가 체계가 아니다($0.01 단위). */
  isUsStock: boolean
  /** 칸이 비었을 때 기준으로 삼을 현재가. 없으면 null — 지어내지 않는다. */
  fallback?: number | null
}

/** 칸의 문자열을 숫자로. 못 읽으면 `null`(0 으로 때우지 않는다). */
export function parseOrderPriceInput(raw: string): number | null {
  const s = (raw ?? '').replace(/[,\s]/g, '')
  if (!/^\d+(\.\d+)?$/.test(s)) return null
  const n = Number(s)
  return Number.isFinite(n) && n > 0 ? n : null
}

/** [▲]/[▼] 가 삼을 기준값. 칸을 못 읽으면 현재가, 그것도 없으면 null. */
function basisOf(raw: string, ctx: OrderPriceCtx): number | null {
  const typed = parseOrderPriceInput(raw)
  if (typed !== null) return typed
  const f = ctx.fallback
  return typeof f === 'number' && Number.isFinite(f) && f > 0 ? f : null
}

/**
 * [▲]/[▼] 한 번 = 국내주식은 **호가 한 칸**, 미국주식은 $0.01.
 * ★기준을 못 읽으면 칸을 그대로 둔다★ 종전에는 빈 칸에서 [▲] 를 누르면 「1」이
 * 만들어졌다 — 아무 근거 없는 주문가다.
 */
export function stepOrderPrice(raw: string, dir: 1 | -1, ctx: OrderPriceCtx): string {
  const base = basisOf(raw, ctx)
  if (base === null) return raw
  if (ctx.isUsStock) {
    const next = dir > 0 ? base + 0.01 : base - 0.01
    return (next > 0 ? next : 0.01).toFixed(2)
  }
  return String(stepKrxPrice(base, dir))
}

/** 입력칸 아래 한 줄(「이 가격대의 호가 단위: …」). 미국주식·기준 없음이면 `null`. */
export function orderTickHint(raw: string, ctx: OrderPriceCtx): string | null {
  if (ctx.isUsStock) return null
  const basis = basisOf(raw, ctx)
  return basis === null ? null : krxTickHintText(basis)
}

/** 타이핑한 값이 호가에 안 맞을 때의 경고. 맞거나 못 읽으면 `null`. */
export function orderOffTickWarning(raw: string, ctx: OrderPriceCtx): string | null {
  if (ctx.isUsStock) return null
  const typed = parseOrderPriceInput(raw)
  return typed === null ? null : krxOffTickWarningText(typed)
}
