/**
 * scheduledRowDead — **이미 등록되어 있는** 예약매매 한 줄이, 붙을 수 없는 계좌로
 * 걸려 있는 것이면 그 줄이 스스로 말하게 한다 (순수)
 *
 * ★2026-09-10 실측(BACKLOG ㋐-3′ᵃ¹ᵖ¹ˢ¹ᵈ²¹)★ 추측 0건, 소스로 셌다.
 * PC 는 직전 조각(`52ce8a232`)이 갈랐고 **폰만 남아 있었다** — `alpha-mobile` 전체에
 * `scheduledRowDead` 에 해당하는 것이 0건이라, 폰의 «진행 중» 목록은 죽은 계좌로
 * 걸어 둔 예약을 여느 예약과 **똑같이** 그렸다.
 *
 * 그 줄이 실제로 무슨 일을 하는지 백엔드에서 따라갔다(PC 조각이 센 것과 같은 자리):
 *   `_evaluate_one()` → `broker` 를 못 만들면
 *   `_record_check(...)` 만 남기고 끝난다(`scheduled_strategy_engine.py:2859`).
 *   상태(`status`)는 `pending`·`pending_entry` 그대로다 — 즉 배지는 영원히
 *   「진행 중」이고, 조건이 도달해도 주문은 한 건도 안 나간다.
 *
 * ★목록은 계좌를 가리지 않는다★ `GET /api/strategies/scheduled` 는 `user_id` 로만
 * 필터되어 내려온다 — 지금 폰에서 다른 계좌를 보고 있어도 죽은 계좌로 걸어 둔 줄이
 * 함께 그려진다. 그래서 줄마다 제 `instance_id` 로 따로 센다.
 *
 * ★판정을 두 벌로 만들지 않는다★ "붙을 수 있는가" 는 `deadInstanceNotice` →
 * `brokerSupport` 한 벌이다. 백엔드에 어댑터가 생겨 그 목록에서 빠지면 이 줄의
 * 고지도 같이 사라진다.
 *
 * ★모르면 말하지 않는다(§178)★ `instance_id` 가 받아 온 계좌 목록의 어느 것과도
 * 안 맞으면(아직 못 읽음 · 다른 기기에서 지운 계좌) `null` 이다. 근거 없이
 * "이 예약은 안 나간다" 고 단정하면 그 자체가 거짓말이다.
 *
 * (PC 쪽 같은 규약: `alpha-desktop/src/lib/scheduledRowDead.ts`.
 *  다른 것은 계좌 한 벌의 **필드 이름**뿐이다 — 폰은 백엔드 DTO 를 그대로 써서
 *  `id`·`broker_type`, PC 는 스토어 모델이라 `backendId`·`brokerType` 이다.)
 */

import { deadInstanceNotice, type DeadInstanceNotice } from './deadInstanceNotice';

/** 이 판정에 필요한 계좌 한 벌 — `InstanceDto` 가 그대로 들어맞는다. */
export interface DeadRowInstance {
  id?: number;
  broker_type?: string | null;
}

/**
 * 예약 한 줄의 고지. 붙을 수 있는 계좌거나, 어느 계좌인지 모르면 `null`.
 */
export function scheduledRowDeadNotice(
  instanceId: number | null | undefined,
  instances: ReadonlyArray<DeadRowInstance> | null | undefined,
): DeadInstanceNotice | null {
  if (typeof instanceId !== 'number' || !Number.isFinite(instanceId)) return null;
  const hit = (instances || []).find((i) => i.id === instanceId);
  if (!hit) return null;
  return deadInstanceNotice(hit);
}

/**
 * 이 목록을 그리려면 계좌 목록을 읽어야 하는가.
 *
 * ★저사양 폰에서 쓸데없는 호출을 늘리지 않는다★ 화면에 «진행 중» 줄이 하나도
 * 없으면 계좌를 안 읽는다 — 판정할 대상이 0건이라 읽어도 화면이 안 바뀐다.
 */
export function scheduledRowsNeedInstances(
  rows: ReadonlyArray<{ instance_id?: number | null }> | null | undefined,
): boolean {
  return (rows || []).some((r) => typeof r.instance_id === 'number' && Number.isFinite(r.instance_id));
}
