/**
 * ★예약매매 [취소] 를 누르기 전에 «무엇을» 끄는지, «무엇이 남는지» 말한다 (PC)★
 *
 * 왜 있나(2026-09-26 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ 의 `--locals onCancel` 쌍):
 *   PC `ScheduledStrategyPanel` 의 확인창은 「이 전략을 취소할까요?」 **한 줄**이었다.
 *   그 표는 내 **모든 계좌**의 실행중 전략을 함께 세우고 행마다 [취소] 가 붙는다 —
 *   어느 종목을 끄는지 확인창이 말하지 않으니, 누른 행과 끄는 전략이 같은지
 *   고객이 확인할 방법이 없었다. 폰(`app/(tabs)/scheduled.tsx`)은 같은 자리에서
 *   `${symbol_name || symbol} 을(를) 취소할까요?` 로 **이미 이름을 말하고 있었다.**
 *
 * ★이름만이 아니었다 — 셋 다 «보유가 남는다» 를 한 마디도 안 했다★
 *   `DELETE /api/strategies/scheduled/{id}` 는 `status='cancelled'` **만** 쓴다
 *   (`api/routes/scheduled_strategy.py:1405`). 즉 `entered` 전략을 취소하면
 *   **이미 사 둔 물량은 그대로 남고**, 그 물량을 팔아 주던 익절·손절 감시만
 *   사라진다(엔진은 `cancelled` 를 평가하지 않는다). 고객이 「취소」를 «판다»로
 *   읽으면 손절 없는 보유가 조용히 남는다 — 누르기 전에 말해야 한다.
 *
 * ★서버가 아는 것을 여기서 지어내지 않는다★ 증권사에 **이미 나간 미체결 주문**이
 *   몇 건 남는지는 원장을 센 서버만 안다 — 그것은 누른 «뒤» `open_orders_note` 가
 *   말한다(`lib/openOrdersLeft.ts`). 이 파일은 누르기 «전» 에 화면이 이미 들고 있는
 *   것(이름·상태·체결수량)만 쓴다(§178).
 *
 * ★막지 않는다 — 말한다★ 취소 자체는 고객의 판단이다.
 *
 * ★한 벌이다★ PC 에서 `cancelScheduled` 를 부르는 **세 자리**가 이 파일 하나를 쓴다
 *   (`ScheduledStrategyPanel`·`StrategyPanel`·`StrategyRunList`).
 */

import { scheduledQtyText } from '../api/backend'

export interface ScheduledCancelSubject {
  /** 종목 코드. 이름이 없을 때 이 값을 쓴다. */
  symbol?: string | null
  /** 종목명. 있으면 이것을 먼저 쓴다(폰과 같은 규칙). */
  symbolName?: string | null
  /** `pending_entry` | `entered` | … — `entered` 면 보유가 남는다. */
  status?: string | null
  /** 진입 체결 수량. 옛 서버는 안 줄 수 있다. */
  entryFillQty?: number | null
  /** 수량 단위(주·개·계약)를 가른다. */
  assetClass?: string | null
}

/** 이름이 없어 «이 전략» 이라고만 할 수밖에 없을 때의 머리말(종전 문장 그대로). */
export const SCHEDULED_CANCEL_UNNAMED_HEAD = '이 전략을 취소할까요?'

/**
 * 이미 사 둔 물량이 남는다는 사실. 취소가 «매도»가 아님을 말한다.
 * 수량을 알면 그 수량까지 적는다 — 모르면 수량 없이 사실만 적는다(§178).
 */
export function scheduledCancelHeldNote(
  entryFillQty?: number | null,
  assetClass?: string | null,
): string {
  const qty = scheduledQtyText(entryFillQty, assetClass)
  const held = qty === '—' ? '이미 사 둔 보유 물량' : `이미 사 둔 보유 물량(${qty})`
  return `${held}은 그대로 남습니다 — 취소하면 익절·손절 감시가 멈춰 엔진이 대신 팔지 않습니다.`
}

/** 이 전략이 «이미 샀는가». 상태가 `entered` 이거나 체결 수량이 잡혀 있으면 참. */
export function scheduledCancelHasPosition(s: ScheduledCancelSubject): boolean {
  if ((s.status || '').trim() === 'entered') return true
  const q = s.entryFillQty
  return typeof q === 'number' && Number.isFinite(q) && q !== 0
}

/** 확인창에 그대로 넣는 문장. */
export function scheduledCancelConfirmText(s: ScheduledCancelSubject): string {
  const name = (s.symbolName || s.symbol || '').trim()
  const head = name ? `${name} 전략을 취소할까요?` : SCHEDULED_CANCEL_UNNAMED_HEAD
  if (!scheduledCancelHasPosition(s)) return head
  return `${head}\n\n${scheduledCancelHeldNote(s.entryFillQty, s.assetClass)}`
}
