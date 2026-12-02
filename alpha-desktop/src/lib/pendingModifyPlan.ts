/**
 * pendingModifyPlan — 미체결 주문 **정정**의 판정 (순수 · PC)
 *
 * ★왜 있나 — 2026-09-07 실측(BACKLOG ⓡ-1 「PC 정정/취소 화면에도 같은 단정이
 * 있는지 안 셌다 — 폰만 봤다」)★ 세어 보니 단정이 아니라 **기능이 통째로 없었다.**
 * 추측 0건, 소스로 셌다:
 *   · 폰은 정정이 된다 — `alpha-mobile/app/order.tsx:290` 이 `api.modifyOrder()` 를
 *     부르고, 판정은 `src/lib/modifyPendingOrder.ts` 가 갖는다.
 *   · PC 는 `api/bridge.ts:137` 에 `orderModify()` 가 **있는데 부르는 곳이 0곳**이다
 *     (`grep -rn "modifyOrder" alpha-desktop/src alpha-desktop/electron` → 0건).
 *     미체결 표(`PortfolioPanel.tsx:455`)의 마지막 칸은 [취소] 하나뿐이었다.
 *   · 브리지는 이미 그 경로를 서비스한다 — `broker_bridge/bridge_server.py:1173`
 *     `POST /order/modify` → `order_modify()`(`:923`, 키움 `SendOrder` 주문유형 5).
 * → 즉 **배선만 없었다.** PC 고객이 지정가를 고치려면 취소하고 다시 내야 했고,
 *   그 사이 호가가 지나가면 체결을 놓친다(부분체결된 주문은 남은 몫의 순번도 잃는다).
 *
 * ★모르는 값으로 실계좌 정정을 내보내지 않는다★ 취소 쪽에서 한 번 겪은 자리다
 * (`pendingOrderRow` 의 `BRIDGE_MISSING_QTY_REASON` 참고 — 옛 브리지는 남은 수량·
 * 주문가 칸을 안 준다). 정정은 **수량과 가격 둘 다** 있어야 말이 되므로,
 * 하나라도 모르면 버튼을 막고 왜 막혔는지 적는다.
 *
 * ★시장가 주문은 정정 대상이 아니다★ 브리지가 주문가로 0 을 주면 그것은 금액이
 * 아니다. 「0원에서 얼마로 바꿉니다」라고 말할 수 없으므로 정정을 열지 않는다(§178).
 *
 * ★이 파일은 주문을 만들지 않는다★ 여기는 **판정과 문구만** 만든다. 실제 전송
 * (`orderModify`)과 그 인자는 호출부에 그대로 있다.
 */

/** 표의 한 줄에서 이 판정이 실제로 읽는 칸. `pendingOrderRowView` 와 같은 입력이다. */
export interface PendingModifyInput {
  /** 브리지가 준 남은(미체결) 수량. 모르면 undefined — 0 과 다르다. */
  unfilledQty?: number
  /** 주문 낼 때의 지정가. 시장가면 0, 모르면 undefined. */
  orderPrice?: number
}

export interface PendingModifyPlan {
  canModify: boolean
  /** 정정으로 보낼 수량 = 남은 수량. 못 보내면 null. */
  qty: number | null
  /** 지금 주문가. 모르면 null. */
  currentPrice: number | null
  /** 못 누르는 이유. 누를 수 있으면 null. */
  blockedReason: string | null
}

export const MODIFY_MISSING_QTY_REASON =
  '연동된 키움 브리지가 이 주문의 남은 수량을 알려 주지 않습니다 — ' +
  '브리지를 최신 버전으로 올리거나 키움 HTS 에서 정정해 주세요.'

export const MODIFY_NOTHING_LEFT_REASON = '남은 수량이 0 입니다 — 정정할 것이 없습니다.'

export const MODIFY_NO_PRICE_REASON =
  '이 주문의 주문가를 알 수 없어 정정할 수 없습니다 — 시장가 주문이거나, ' +
  '브리지가 주문가를 알려 주지 않았습니다. 취소하고 다시 주문해 주세요.'

function isCount(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0
}

export function pendingModifyPlan(o: PendingModifyInput): PendingModifyPlan {
  const remain = isCount(o.unfilledQty) ? Math.floor(o.unfilledQty) : null
  const price = isCount(o.orderPrice) && o.orderPrice > 0 ? Math.floor(o.orderPrice) : null

  if (remain === null) {
    return { canModify: false, qty: null, currentPrice: price, blockedReason: MODIFY_MISSING_QTY_REASON }
  }
  if (remain <= 0) {
    return { canModify: false, qty: null, currentPrice: price, blockedReason: MODIFY_NOTHING_LEFT_REASON }
  }
  if (price === null) {
    return { canModify: false, qty: null, currentPrice: null, blockedReason: MODIFY_NO_PRICE_REASON }
  }
  return { canModify: true, qty: remain, currentPrice: price, blockedReason: null }
}

/** 새 주문가를 물어보는 말. **지금 주문가를 같이 적는다** — 안 적으면 기준 없이 숫자를 넣게 된다. */
export function pendingModifyPromptText(args: {
  name: string
  side: 'buy' | 'sell'
  plan: PendingModifyPlan
}): string | null {
  const { name, side, plan } = args
  if (!plan.canModify || plan.qty === null || plan.currentPrice === null) return null
  const sideText = side === 'buy' ? '매수' : '매도'
  return (
    `${name} ${sideText} 주문 — 남은 ${plan.qty.toLocaleString()}주의 새 주문가를 원 단위로 넣어 주세요.\n` +
    `지금 주문가: ${plan.currentPrice.toLocaleString()}원`
  )
}

export interface ModifyPriceParse {
  ok: boolean
  /** 실제로 보낼 가격. 못 읽었으면 null. */
  price: number | null
  /** 고객에게 띄울 사유. 아무 말도 하지 않아야 하면 null. */
  reason: string | null
}

/**
 * 고객이 넣은 새 주문가를 읽는다.
 *
 * ★넣지 않은 것과 잘못 넣은 것을 가른다★ 창을 그냥 닫은 것(취소)에 오류를 띄우면
 * 고객은 무언가 잘못한 줄 안다 — 그때는 `reason` 이 `null` 이라 화면이 침묵한다.
 *
 * ★반올림해서 대신 보내지 않는다★ 70,150.7 을 70,151 로 고쳐 보내면 고객이 넣지
 * 않은 값으로 실계좌 주문이 나간다. 되묻는 것이 맞다(§178).
 */
export function parseModifyPrice(
  input: string | null | undefined,
  currentPrice: number,
): ModifyPriceParse {
  if (input === null || input === undefined) return { ok: false, price: null, reason: null }
  const raw = input.replace(/[,\s]/g, '')
  if (!raw) return { ok: false, price: null, reason: null }
  if (!/^\d+(\.\d+)?$/.test(raw)) {
    return { ok: false, price: null, reason: '새 주문가는 숫자만 넣어 주세요.' }
  }
  const n = Number(raw)
  if (!Number.isFinite(n) || n <= 0) {
    return { ok: false, price: null, reason: '새 주문가는 0원보다 커야 합니다.' }
  }
  if (!Number.isInteger(n)) {
    return { ok: false, price: null, reason: '국내주식 주문가는 원 단위 정수입니다 — 소수점 없이 넣어 주세요.' }
  }
  if (n === currentPrice) {
    return { ok: false, price: null, reason: '지금 주문가와 같습니다 — 정정할 것이 없습니다.' }
  }
  return { ok: true, price: n, reason: null }
}

/**
 * 정정 확인창 문구. **실제로 나갈 수량·가격 그대로** 말한다.
 *
 * ★이미 체결된 몫은 정정되지 않는다★ 100주 중 30주가 붙은 주문에서 「주문을
 * 정정합니다」라고만 하면 고객은 30주도 새 가격으로 바뀐다고 읽는다. 그 30주는
 * 이미 체결된 거래다 — 갈라서 적는다(취소 확인창과 같은 규약).
 */
export function pendingModifyConfirmText(args: {
  name: string
  side: 'buy' | 'sell'
  plan: PendingModifyPlan
  newPrice: number
  filledQty?: number
}): string | null {
  const { name, side, plan, newPrice, filledQty } = args
  if (!plan.canModify || plan.qty === null || plan.currentPrice === null) return null
  const sideText = side === 'buy' ? '매수' : '매도'
  const head =
    `${name} ${sideText} 주문의 남은 ${plan.qty.toLocaleString()}주를 ` +
    `${plan.currentPrice.toLocaleString()}원 → ${newPrice.toLocaleString()}원으로 정정하시겠습니까?`
  if (isCount(filledQty) && filledQty > 0) {
    return `${head}\n\n이미 체결된 ${Math.floor(filledQty).toLocaleString()}주는 그대로 남습니다.`
  }
  return head
}

/* ────────────────────────────────────────────────────────────────────────────
 * 창을 열어 둔 사이에 그 주문이 «바뀌었는가»  (조각 ⓡ-1ᵃ′)
 *
 * ★왜 있나 — 2026-09-09 실측(추측 0건, 소스로 셌다)★
 *   · 미체결 표는 1초 폴링으로 계속 새로 온다(`useBridgePortfolio` → `setOrders`).
 *   · 그런데 [정정] 창은 **누른 순간의 `pendingModifyPlan(o)` 을 통째로 얼려** 들고
 *     있었다(`PortfolioPanel.tsx` 의 `setModifyTarget({ …, plan: mplan })`).
 *   · 확인창 문구(`pendingModifyConfirmText`)도, 실제로 나가는 수량
 *     (`orderModify({ qty: t.plan.qty })`)도 **그 언 값**을 쓴다.
 *   → 가격을 고민하는 동안 일부가 체결되면(장중에 정확히 그때 붙는다) 앱은
 *     「남은 100주를 …원으로 정정하시겠습니까」라고 **이미 틀린 수를 말하고**,
 *     잔량이 40주뿐인 주문에 `qty=100` 을 실어 보낸다.
 *
 * ★대신 고쳐 보내지 않는다(§178)★ 새 잔량으로 슬쩍 바꿔 보내면 고객이 **확인창에서
 *   본 것과 다른 주문**이 실계좌로 나간다. 여기서는 «달라졌다» 는 사실만 말하고 막는다.
 *
 * ★모르는 것으로 막지도 않는다(§178)★ 목록을 아직 못 읽었으면(`listKnown=false`)
 *   「사라졌다」고 말할 근거가 없다 — 그때는 막지 않고 서버가 판정하게 둔다.
 *   `pendingModifyPlan` 이 이미 쓰는 규약과 같다.
 */

/** 목록을 실제로 읽었는데 그 주문이 없을 때. */
export const MODIFY_STALE_GONE_REASON =
  '이 주문이 미체결 목록에서 사라졌습니다 — 체결됐거나 취소된 것으로 보입니다. ' +
  '창을 닫고 표를 다시 확인해 주세요.'

export interface ModifyFreshness {
  /** 창이 든 값이 지금 표와 같은가. 다르면 보내지 않는다. */
  fresh: boolean
  /** 무엇이 달라졌는지. 아무 말도 하지 않아야 하면 null. */
  note: string | null
}

const FRESH: ModifyFreshness = { fresh: true, note: null }

/**
 * 창이 열려 있는 동안 그 주문이 바뀌었는지 본다.
 *
 * @param plan  창을 열 때 잰 것(`modifyTarget.plan`).
 * @param live  **지금** 미체결 표에 있는 그 줄. 목록에 없으면 null.
 * @param listKnown  미체결 목록을 실제로 읽었는가(`ordersLoaded`).
 */
export function pendingModifyFreshness(args: {
  plan: PendingModifyPlan
  live: PendingModifyInput | null
  listKnown: boolean
}): ModifyFreshness {
  const { plan, live, listKnown } = args
  // 애초에 못 누르는 창이면 여기서 더 할 말이 없다(막는 말은 `blockedReason` 이 한다).
  if (!plan.canModify || plan.qty === null || plan.currentPrice === null) return FRESH
  // 못 읽은 목록으로는 「없다」고 말하지 않는다.
  if (!listKnown) return FRESH
  if (live === null) return { fresh: false, note: MODIFY_STALE_GONE_REASON }

  const now = pendingModifyPlan(live)
  // 지금은 정정할 수 없는 상태가 됐다면, 그 이유를 그대로 옮긴다(새 문구를 짓지 않는다).
  if (!now.canModify || now.qty === null || now.currentPrice === null) {
    return { fresh: false, note: now.blockedReason ?? MODIFY_STALE_GONE_REASON }
  }
  if (now.qty !== plan.qty) {
    return {
      fresh: false,
      note:
        `남은 수량이 ${plan.qty.toLocaleString()}주 → ${now.qty.toLocaleString()}주로 ` +
        '바뀌었습니다(일부가 체결됐습니다). 창을 닫고 다시 열어 주세요.',
    }
  }
  if (now.currentPrice !== plan.currentPrice) {
    return {
      fresh: false,
      note:
        `이 주문의 주문가가 ${plan.currentPrice.toLocaleString()}원 → ` +
        `${now.currentPrice.toLocaleString()}원으로 바뀌었습니다. 창을 닫고 다시 열어 주세요.`,
    }
  }
  return FRESH
}
