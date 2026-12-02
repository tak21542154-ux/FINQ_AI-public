/**
 * 미체결 탭의 한 줄 — **수량·가격 칸에 무엇을 적고, 취소를 몇 주로 보낼지**의 판정.
 * 화면과 분리한 순수 함수.
 *
 * ★고쳐진 결함 — 미체결 표가 「0주 @ 0원」을 적고, 취소 버튼이 늘 실패했다★
 * 이 표를 채우는 폴링(`useBridgePortfolio` → 브리지 `/executions` → 키움 `opt10076`)은
 * 줄마다 **`체결량`·`체결가`** 를 읽어 `quantity`·`price` 에 그대로 실었다
 * (`bridge_server.py` opt10076 처리). 그 둘은 *이 주문에서 이미 체결된 만큼*이라
 * **아직 안 붙은 지정가 주문은 둘 다 0** 이다. 그래서
 *   · 미체결 탭의 수량 칸은 `0`, 가격 칸은 `0` 이었고(§178 — 없는 값을 적었다),
 *   · 확인창은 「… 주문 0주 @ 0원을 취소하시겠습니까?」 였으며,
 *   · 취소는 `qty: 0` 으로 나가 브리지 라우트의
 *     `if not b.get("qty"): 400 "orig_order_no, code, qty 필수"`(파이썬에서 `not 0` 은 참)
 *     에 걸려 **주문 한 건도 취소되지 않았다.** PC 고객은 키움 HTS 를 따로 열어야 했다.
 * 부분체결 줄은 더 조용히 틀렸다 — 100주 중 30주가 붙은 주문이 「30주」로 떠서
 * 남은 70주를 30주로만 취소했다.
 *
 * ★여기서 고른 값★ 미체결 탭이 말해야 하는 수량은 **남은 수량**이고, 가격은
 * **주문가**다. 둘 다 브리지가 새로 실어 주는 칸(`unfilled_qty`·`order_price`)에서
 * 온다. 옛 브리지는 그 칸을 안 준다 — 그때는 **지어내지 않고** 칸을 `—` 로 두고
 * 취소도 막는다(모르는 수량으로 실계좌 취소를 내보내지 않는다).
 */

/** 화면이 넘겨 주는 한 줄. `Order` 에서 필요한 칸만 받는다. */
export interface PendingOrderInput {
  /** 브리지가 준 남은(미체결) 수량. 모르면 undefined — 0 과 다르다. */
  unfilledQty?: number
  /** 주문 낼 때의 지정가. 시장가면 0, 모르면 undefined. */
  orderPrice?: number
  /** 이 주문에서 이미 체결된 수량. 모르면 undefined. */
  filledQty?: number
}

export interface PendingOrderRowView {
  /** 수량 칸. 모르면 `'—'`. */
  qtyText: string
  /** 가격 칸. 모르면 `'—'`. */
  priceText: string
  /** 취소 버튼을 누를 수 있는가. */
  canCancel: boolean
  /** 취소로 보낼 수량. 못 누르면 null — 화면은 이 값이 null 이면 요청을 만들지 않는다. */
  cancelQty: number | null
  /** 못 누르는 이유. 누를 수 있으면 null. */
  blockedReason: string | null
  /** 표 밑 한 줄. 적을 게 없으면 null. */
  note: string | null
}

const UNKNOWN = '—'

/** 옛 브리지가 칸을 안 줄 때의 사유. 고객이 할 수 있는 일까지 적는다. */
export const BRIDGE_MISSING_QTY_REASON =
  '연동된 키움 브리지가 이 주문의 남은 수량을 알려 주지 않습니다 — ' +
  '브리지를 최신 버전으로 올리거나 키움 HTS 에서 취소해 주세요.'

export const BRIDGE_MISSING_QTY_NOTE =
  '남은 수량·주문가를 알려 주지 않는 브리지라 일부 칸이 비어 있고 취소 버튼이 막혀 있습니다 — ' +
  '브리지를 최신 버전으로 올리면 그대로 뜹니다.'

const NOTHING_LEFT_REASON = '남은 수량이 0 입니다 — 취소할 것이 없습니다.'

function isCount(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0
}

export function pendingOrderRowView(o: PendingOrderInput): PendingOrderRowView {
  const remain = isCount(o.unfilledQty) ? Math.floor(o.unfilledQty) : null
  // 주문가는 지정가일 때만 값이 있다. 시장가(0)는 금액이 아니므로 적지 않는다 —
  // '시장가' 라고 쓰는 것도 브리지가 말한 적 없는 단정이다(§178).
  const price = isCount(o.orderPrice) && o.orderPrice > 0 ? Math.floor(o.orderPrice) : null

  const canCancel = remain !== null && remain > 0
  return {
    qtyText: remain === null ? UNKNOWN : remain.toLocaleString(),
    priceText: price === null ? UNKNOWN : price.toLocaleString(),
    canCancel,
    cancelQty: canCancel ? remain : null,
    blockedReason: canCancel ? null : remain === null ? BRIDGE_MISSING_QTY_REASON : NOTHING_LEFT_REASON,
    // ★못 읽은 칸이 하나라도 있을 때만 말한다★ 다 읽은 표에 안내를 덧대지 않는다.
    note: remain === null || price === null ? BRIDGE_MISSING_QTY_NOTE : null,
  }
}

/**
 * 취소 확인창 문구. **실제로 나갈 수량 그대로** 말한다.
 *
 * ★이미 체결된 몫은 취소되지 않는다★ 100주 중 30주가 붙은 주문에서 「주문을
 * 취소합니다」라고만 하면 고객은 30주도 물린다고 읽는다. 그 30주는 이미 내 돈이
 * 나간 체결이다 — 갈라서 적는다.
 */
export function pendingCancelConfirmText(args: {
  name: string
  side: 'buy' | 'sell'
  view: PendingOrderRowView
  filledQty?: number
}): string | null {
  const { name, side, view, filledQty } = args
  if (!view.canCancel || view.cancelQty === null) return null
  const sideText = side === 'buy' ? '매수' : '매도'
  const head =
    `${name} ${sideText} 주문의 남은 ${view.cancelQty.toLocaleString()}주를 취소하시겠습니까?`
  if (isCount(filledQty) && filledQty > 0) {
    return `${head}\n\n이미 체결된 ${Math.floor(filledQty).toLocaleString()}주는 취소되지 않습니다.`
  }
  return head
}

/* ────────────────────────────────────────────────────────────────────────────
 * 확인창을 띄워 둔 사이에 그 주문이 «바뀌었는가»  (조각 ⓡ-1ᵃ′ᶜ)
 *
 * ★왜 있나 — 2026-09-09 실측(추측 0건, 소스로 셌다)★
 *   · 미체결 표는 1초 폴링으로 계속 새로 온다(`useBridgePortfolio` → `setOrders`).
 *   · 그런데 [취소] 는 누른 순간의 `view.cancelQty` 를 든 채 **네이티브 `confirm`**
 *     을 띄우고, 고객이 [확인] 을 누르면 그 언 값을 그대로 실계좌로 보냈다
 *     (`PortfolioPanel.tsx` — `orderCancel({ qty: view.cancelQty })`).
 *   · 네이티브 `confirm` 은 렌더러 스레드를 **막는다**. 창이 떠 있는 동안 폴링이
 *     멈추므로, 고객이 머뭇거린 시간만큼 그 수는 낡는다. 정정 쪽(ⓡ-1ᵃ′)에서
 *     고친 것과 **같은 결함**이고, 여기는 다시 잴 기회조차 없었다.
 *   → 100주 중 60주가 붙은 사이 [확인] 을 누르면 잔량 40주인 주문에 `qty=100` 이
 *     나간다. 증권사가 반려하면 취소가 안 되고, 받아 주면 고객이 확인창에서 본
 *     것과 다른 수량이 실계좌에서 처리된다.
 *
 * ★대신 고쳐 보내지 않는다(§178)★ 새 잔량으로 슬쩍 바꿔 보내면 고객이 확인창에서
 *   본 것과 다른 주문이 나간다. 여기서는 «달라졌다» 는 사실만 말하고 막는다.
 *
 * ★모르는 것으로 막지도 않는다(§178)★ 목록을 아직 못 읽었으면(`listKnown=false`)
 *   「사라졌다」고 말할 근거가 없다 — 그때는 막지 않고 서버가 판정하게 둔다.
 *   `pendingOrderRowView` 가 이미 쓰는 규약과 같다.
 *
 * ★주문가는 보지 않는다★ 취소는 수량만 보내고 확인창도 수량만 말한다. 우리가
 *   보내는 값과 무관한 변화로 고객의 취소를 막지 않는다(정정과 갈리는 자리다).
 */

/** 목록을 실제로 읽었는데 그 주문이 없을 때. */
export const CANCEL_STALE_GONE_REASON =
  '이 주문이 미체결 목록에서 사라졌습니다 — 체결됐거나 취소된 것으로 보입니다. ' +
  '창을 닫고 표를 다시 확인해 주세요.'

export interface CancelFreshness {
  /** 창이 든 값이 지금 표와 같은가. 다르면 보내지 않는다. */
  fresh: boolean
  /** 무엇이 달라졌는지. 아무 말도 하지 않아야 하면 null. */
  note: string | null
}

const CANCEL_FRESH: CancelFreshness = { fresh: true, note: null }

/**
 * 확인창이 열려 있는 동안 그 주문이 바뀌었는지 본다.
 *
 * @param view  확인창을 열 때 잰 것(`cancelTarget.view`).
 * @param live  **지금** 미체결 표에 있는 그 줄. 목록에 없으면 null.
 * @param listKnown  미체결 목록을 실제로 읽었는가(`ordersLoaded`).
 */
export function pendingCancelFreshness(args: {
  view: PendingOrderRowView
  live: PendingOrderInput | null
  listKnown: boolean
}): CancelFreshness {
  const { view, live, listKnown } = args
  // 애초에 못 누르는 창이면 여기서 더 할 말이 없다(막는 말은 `blockedReason` 이 한다).
  if (!view.canCancel || view.cancelQty === null) return CANCEL_FRESH
  // 못 읽은 목록으로는 「없다」고 말하지 않는다.
  if (!listKnown) return CANCEL_FRESH
  if (live === null) return { fresh: false, note: CANCEL_STALE_GONE_REASON }

  const now = pendingOrderRowView(live)
  // 지금은 취소할 수 없는 상태가 됐다면, 그 이유를 그대로 옮긴다(새 문구를 짓지 않는다).
  if (!now.canCancel || now.cancelQty === null) {
    return { fresh: false, note: now.blockedReason ?? CANCEL_STALE_GONE_REASON }
  }
  if (now.cancelQty !== view.cancelQty) {
    return {
      fresh: false,
      note:
        `남은 수량이 ${view.cancelQty.toLocaleString()}주 → ${now.cancelQty.toLocaleString()}주로 ` +
        '바뀌었습니다(일부가 체결됐습니다). 창을 닫고 다시 열어 주세요.',
    }
  }
  return CANCEL_FRESH
}

/* ────────────────────────────────────────────────────────────────────────────
 * 「이 주문은 부분체결됐다」 — 미체결 표가 그 사실을 한 글자도 안 적었다
 *
 * ★왜 붙었나(2026-10-08 · 조각 ᵈʳᵛ-ᵖⁿᵈᵖᵃʳᵗ · 소스로 셌다 · 추측 0건)★
 * 위 `pendingOrderRowView` 가 「수량」 칸을 **남은 수량**으로 바로잡은 뒤로, 100주
 * 중 60주가 붙은 주문은 그 칸에 「40」 하나만 섰다. 그런데 이 표에는 ⟪원래 몇 주를
 * 주문했는가⟫ 도 ⟪몇 주가 이미 붙었는가⟫ 도 적을 자리가 **0곳**이다 — 칸 전수가
 * 다섯이다(종목/시간 · 구분 · 수량 · 가격 · 정정/취소 · `PortfolioPanel` thead).
 * 그래서 고객은 그 줄을 **처음부터 40주 주문**으로 읽는다 — 이미 돈이 나간 60주를
 * 모른 채로 보유수량·평단을 셈하고, 같은 수량을 한 번 더 주문한다.
 *
 * ★그 사실은 이 파일이 이미 손에 들고 있었다★ `filledQty` 는 브리지 폴링
 * (`hooks/useBridgePortfolio.ts:192` — 키움 `체결량`)과 실시간 체결통보
 * (`lib/chejanOrders.ts:82` — `exec_qty`) 양쪽에서 실려 오고, 바로 위
 * `pendingCancelConfirmText` 가 「이미 체결된 N주는 취소되지 않습니다.」 로 **이미
 * 적고 있다**. 다만 그 글자는 [취소] 를 눌러 확인창을 연 고객만 본다 — 표를
 * 들여다보기만 하는 고객에게는 0픽셀이었다.
 *
 * ★폰은 적고 있었다 — 한쪽이 이미 고친 자국이다★ 폰 「주문」 › 정정/취소 탭의
 * 미체결 표는 수량 칸이 **둘**이다 — 「미체결」과 「주문량」
 * (`alpha-mobile/app/order.tsx:1677`·`:1679` · `lib/pendingOrdersView` 가
 * `order_quantity`·`executed_quantity` 를 둘 다 낸다). PC 만 0곳이었다.
 *
 * ★칸을 늘리지 않는다★ 이 표는 이미 44px 넘쳐 여섯 칸에서 다섯 칸으로 줄여 본
 * 자리다(`PortfolioPanel.tsx` thead 주석). 그래서 **줄 밑 전폭 한 줄**로 말한다 —
 * 어느 칸의 폭도 1px 안 바뀐다.
 *
 * ★새 낱말 0글자★ 「부분체결」은 이 앱이 「내 기록 › 매매로그」에서 이미 쓰는 말이고
 * (`lib/tradeLogView.ts:51`), 「이미 체결된 N주」는 바로 위 취소 확인창의 글자다.
 *
 * ★모르면 침묵한다★ `filledQty` 가 숫자가 아니거나 0 이면 **0픽셀**이다 — 옛 브리지는
 * 그 칸을 안 주고, 0 으로 치면 「하나도 안 붙었다」는 **없는 사실**이 생긴다(§178).
 * 남은 수량을 못 읽은 회에는 뒷문장을 **안 붙인다**(그 칸이 「—」 인데 「남은 40주」
 * 라고 적을 수 없다).
 */

/** 부분체결 줄의 머리말. 이 앱이 이미 쓰는 낱말이다(`lib/tradeLogView` 「부분체결」). */
export const PENDING_PARTIAL_FILL_TAG = '부분체결'

/**
 * 「이 주문은 이미 일부가 붙었다」를 표 밑에 적을 한 줄.
 * 체결량을 모르거나 0 이면 `null` — 아무 말도 하지 않는다.
 */
export function pendingPartialFillNote(o: PendingOrderInput): string | null {
  const filled = isCount(o.filledQty) ? Math.floor(o.filledQty) : null
  if (filled === null || filled <= 0) return null
  const remain = isCount(o.unfilledQty) ? Math.floor(o.unfilledQty) : null
  const head = `${PENDING_PARTIAL_FILL_TAG} — 이미 체결된 ${filled.toLocaleString()}주가 있습니다`
  return remain === null
    ? `${head}.`
    : `${head}. 위 「수량」 ${remain.toLocaleString()}주는 아직 안 붙은 남은 수량입니다.`
}
