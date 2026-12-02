/**
 * scheduledRowDead — **이미 등록되어 있는** 예약매매 한 줄이, 붙을 수 없는 계좌로
 * 걸려 있는 것이면 그 줄이 스스로 말하게 한다 (순수)
 *
 * ★2026-09-10 실측(BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ²)★ 추측 0건, 소스로 셌다.
 * 직전 조각들(`a39deadfa`·`f4afffe15`·`fe73636bd`)은 **새로 만드는 것만** 막았다 —
 * 폰·PC 의 예약매매 등록 폼과 전략마켓 복제가 죽은 계좌를 못 고르게 한 것이다.
 * 그런데 그 게이트 이전에 등록해 둔 `ScheduledStrategy` 행은 그대로 남아 있고,
 * 같은 패널의 «진행 중» 목록은 그것을 여느 예약과 똑같이 그린다.
 *
 * 그 줄이 실제로 무슨 일을 하는지 백엔드에서 따라갔다:
 *   `_evaluate_one()` → `broker` 를 못 만들면
 *   `_record_check("증권사/거래소 연결이 없어 점검할 수 없습니다.")` 만 남기고 끝난다
 *   (`scheduled_strategy_engine.py:2859`). 상태(`status`)는 `pending`·`pending_entry`
 *   그대로다 — 즉 배지는 영원히 「진행 중」이고, 조건이 도달해도 주문은 한 건도
 *   안 나간다. 사유는 🔍 줄에 오지만(조각 `fe73636bd` 가 확인), **그건 눌러야 보이고
 *   「일시적 연결 실패」처럼 읽힌다.** 목록을 훑는 눈에는 초록 「진행 중」뿐이다(§178).
 *
 * ★패널이 이미 보는 `deadActive` 로는 못 잡는다★ `ScheduledStrategyPanel` 의
 * `deadInstanceNotice(active)` 는 **지금 고른 계좌** 하나만 본다. 목록은
 * `GET /api/strategies/scheduled` 가 그 고객의 예약을 **계좌와 무관하게** 내려주므로
 * (`routes/scheduled_strategy.py` — 필터는 `user_id`), 지금 다른 계좌를 보고 있어도
 * 죽은 계좌로 걸어 둔 줄이 함께 그려진다. 그래서 줄마다 제 `instance_id` 로 따로 센다.
 *
 * ★판정을 두 벌로 만들지 않는다★ "붙을 수 있는가" 는 `deadInstanceNotice` →
 * `brokerSupport` 한 벌이다. 백엔드에 어댑터가 생겨 그 목록에서 빠지면 이 줄의
 * 고지도 같이 사라진다.
 *
 * ★모르면 말하지 않는다(§178)★ `instance_id` 가 스토어의 어느 계좌와도 안 맞으면
 * (다른 PC 에서 만든 계좌 · 아직 동기화 전 · 지워진 계좌) `null` 이다. 근거 없이
 * "이 예약은 안 나간다" 고 단정하면 그 자체가 거짓말이다.
 */

import { deadInstanceNotice, type DeadInstanceNotice } from './deadInstanceNotice'

/** 이 판정에 필요한 계좌 한 벌 — 스토어의 `TradingInstance` 가 그대로 들어맞는다. */
export interface DeadRowInstance {
  backendId?: number
  brokerType?: string | null
  brokerName?: string | null
}

/**
 * 예약 한 줄의 고지. 붙을 수 있는 계좌거나, 어느 계좌인지 모르면 `null`.
 */
export function scheduledRowDeadNotice(
  instanceId: number | null | undefined,
  instances: ReadonlyArray<DeadRowInstance> | null | undefined,
): DeadInstanceNotice | null {
  if (typeof instanceId !== 'number' || !Number.isFinite(instanceId)) return null
  const hit = (instances || []).find((i) => i.backendId === instanceId)
  if (!hit) return null
  return deadInstanceNotice(hit)
}
