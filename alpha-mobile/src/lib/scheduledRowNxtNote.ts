/**
 * scheduledRowNxtNote — **이미 돌고 있는** 예약 전략 한 줄이, 넥스트레이드 회원
 * 목록에 없는 증권사 계좌로 15:30 이후까지 주문을 내고 있는지 그 줄이 스스로
 * 말하게 한다 (순수)
 *
 * ★2026-09-11 실측(BACKLOG ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵇ²ᵃ¹)★ 추측 0건, 소스로 셌다.
 * 직전 조각들은 **새로 만드는 자리**(폰·PC 등록 폼 `e2583475b`·`b29b4f1cf`)와
 * **PC 의 목록 카드**(`b0778c9b6`)를 갈랐다. 폰의 «진행 중» 목록만 남아 있었다 —
 * `alpha-mobile` 전수 grep 으로 `nxtVenueNote` 는 `app/scheduled-new.tsx` 한 곳,
 * `app/(tabs)/scheduled.tsx` 에는 `venue` 가 **0건**이었다. 즉 폰의 목록은
 * 그 전략이 몇 시까지 주문을 내는 설정인지도, 그 시간대가 이 계좌로 통하는지도
 * 한 글자도 말하지 않았다.
 *
 * 그 줄이 실제로 무슨 일을 하는지:
 *   엔진은 전략마다 `venue` 로 **주문 접수 시간대**를 가른다
 *   (`scheduled_strategy_engine.py` `_kr_offhours_note` → `app/core/venues.py`):
 *   krx 09:00~15:30 · nxt/auto(SOR) 08:00~20:00. 즉 `auto` 전략은 국내장이 닫힌
 *   15:30 뒤에도 20:00 까지 조건을 보고 주문을 낸다. 그 계좌의 증권사가 NXT
 *   회원이 아니면 그 구간의 주문은 거절되고, 거절이 **3연속** 쌓이면
 *   서킷브레이커가 전략을 **영구 정지**시킨다 — 자동 재개가 없다.
 *
 * ★판정을 두 벌로 만들지 않는다★ 「이 증권사로 그 시간대가 통하는가」 는
 * `nxtVenueNote` 한 벌이다(등록 폼과 같은 것). 여기서는 **줄마다 제 계좌를
 * 찾아 주는 일**만 한다 — `scheduledRowDeadNotice` 와 같은 꼴이다.
 *
 * ★목록은 계좌를 가리지 않는다★ `GET /api/strategies/scheduled` 는 `user_id` 로만
 * 필터되어 내려오므로, 폰에서 지금 다른 계좌를 보고 있어도 비회원 증권사로 걸어 둔
 * 줄이 함께 그려진다. 그래서 줄마다 제 `instance_id` 로 따로 센다.
 *
 * ★모르면 말하지 않는다(§178)★
 *   · `venue` 필드가 없는 응답(구버전 서버)이면 `undefined` — 한 글자도 안 적는다.
 *   · 표에 없는 `venue` 값이면 시간대를 모르는 것이므로 안 적는다.
 *   · `instance_id` 가 받아 온 계좌 목록의 어느 것과도 안 맞으면(아직 못 읽음 ·
 *     다른 기기에서 지운 계좌) `null` 이다.
 *   · 회원 목록을 아직 못 받았으면 `nxtVenueNote` 가 `null` 을 돌려준다.
 *
 * (PC 쪽 같은 규약: `alpha-desktop/src/lib/scheduledRowNxtNote.ts`.
 *  다른 것은 계좌 한 벌의 **필드 이름**뿐이다 — 폰은 백엔드 DTO 를 그대로 써서
 *  `id`·`broker_type`, PC 는 스토어 모델이라 `backendId`·`brokerType` 이다.
 *  이름표도 폰은 `brokerLabel` 한 벌을 화면에서 넘긴다.)
 */

import { nxtVenueNote, type NxtVenueNote } from './nxtVenueNote';
import { scheduledRowDeadNotice, type DeadRowInstance } from './scheduledRowDead';

/** 이 판정에 필요한 계좌 한 벌 — `InstanceDto` 가 그대로 들어맞는다. */
export interface NxtRowInstance {
  id?: number;
  broker_type?: string | null;
}

/** `alpha-backend` 의 `venue` 패턴(`^(krx|nxt|auto)$`)과 같은 세 값. */
const KNOWN_VENUES = ['krx', 'nxt', 'auto'] as const;
type KnownVenue = (typeof KNOWN_VENUES)[number];

export function scheduledRowNxtNote(args: {
  assetClass: string | null | undefined;
  /** 서버가 준 `venue`. 필드 자체가 없으면 `undefined`. */
  venue: string | null | undefined;
  instanceId: number | null | undefined;
  instances: ReadonlyArray<NxtRowInstance> | null | undefined;
  /** `GET /api/venues` 의 `nxt_member_brokers`. 아직 못 받았으면 `null`. */
  members: ReadonlyArray<string> | null | undefined;
  /** 이름표 한 벌. 모르는 id 는 **그대로** 돌려주는 것이어야 한다(`brokerLabel`). */
  label: (id: string) => string;
  /**
   * 그 조회가 **실패로 끝났는가**. 안 넘기면 종전과 한 글자도 다르지 않다.
   * 줄 목록에서는 같은 글자가 줄마다 서지 않도록 `scheduledRowNxtFailureRowIds`
   * 가 고른 줄에만 `true` 를 넘긴다.
   */
  membersFailed?: boolean;
}): NxtVenueNote | null {
  const { assetClass, venue, instanceId, instances, members, label, membersFailed } = args;
  if (venue === undefined) return null;             // 구버전 서버 — 모르면 안 적는다
  // null·빈 값 = auto (백엔드 `_to_dict` 의 기본값과 같은 규칙)
  const key = (venue ?? '').trim() || 'auto';
  if (!(KNOWN_VENUES as ReadonlyArray<string>).includes(key)) return null;
  if (typeof instanceId !== 'number' || !Number.isFinite(instanceId)) return null;
  const hit = (instances || []).find((i) => i.id === instanceId);
  if (!hit) return null;                            // 어느 계좌인지 모르면 단정하지 않는다
  return nxtVenueNote({
    assetClass,
    venue: key as KnownVenue,
    brokerType: hit.broker_type,
    members,
    membersFailed,
    label,
  });
}

/**
 * 회원 목록 조회가 **실패로 끝난** 회에, 그 「확인하지 못했습니다」 경고를
 * **어느 줄에 세울지**를 고른다 (순수).
 *
 * ★왜 줄마다 세우지 않는가 (2026-09-26 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ ⑴ᵛ)★
 * 실패 갈래의 문장은 **증권사 이름 하나만** 다르다. 같은 계좌로 걸어 둔 국내주식
 * `auto` 전략이 N개인 고객 화면에는 **한 글자도 다르지 않은 붉은 상자가 N개** 선다 —
 * 그러면 고객은 그것을 읽지 않는다. 그래서 **같은 문장은 첫 줄에만** 세운다.
 * 증권사가 여럿이면 문장이 실제로 다르므로 **증권사마다 한 번씩** 선다(하나로
 * 뭉쳐 「일부 계좌」 라고 적으면 어느 계좌인지 못 말한다 · §178).
 *
 * ★안 세는 줄★ 붙을 수 없는 계좌(⛔ 줄)는 주문이 한 건도 안 나가 거절도 3연속
 * 정지도 없다 — 화면이 그리지 않는 그 줄을 여기서도 똑같이 뺀다
 * (`scheduledRowDeadNotice` 한 벌 · 판정을 두 벌로 만들지 않는다).
 *
 * ★`membersFailed` 가 `false` 면 빈 집합이다★ 안 넘기면 종전과 한 칸도 다르지 않다.
 *
 * (PC 쪽 같은 규약: `alpha-desktop/src/lib/scheduledRowNxtNote.ts`.)
 */
export function scheduledRowNxtFailureRowIds(args: {
  /** **실제로 그리는** 줄만 순서대로 넘긴다(「종료」 목록에는 이 경고가 0곳이다). */
  rows: ReadonlyArray<{
    id: number;
    asset_class?: string | null;
    venue?: string | null;
    instance_id?: number | null;
  }> | null | undefined;
  instances: ReadonlyArray<NxtRowInstance & DeadRowInstance> | null | undefined;
  label: (id: string) => string;
  membersFailed: boolean;
}): ReadonlySet<number> {
  const picked = new Set<number>();
  if (!args.membersFailed) return picked;
  const seen = new Set<string>();
  for (const row of args.rows || []) {
    if (scheduledRowDeadNotice(row.instance_id, args.instances)) continue;
    const note = scheduledRowNxtNote({
      assetClass: row.asset_class,
      venue: row.venue,
      instanceId: row.instance_id,
      instances: args.instances,
      // 실패로 끝났으므로 손에 든 목록이 없다 — 이 갈래를 그대로 재현한다.
      members: null,
      membersFailed: true,
      label: args.label,
    });
    if (!note) continue;
    if (seen.has(note.text)) continue;
    seen.add(note.text);
    picked.add(row.id);
  }
  return picked;
}

/**
 * 이 목록을 그리려면 넥스트레이드 회원 목록을 읽어야 하는가.
 *
 * ★저사양 폰에서 쓸데없는 호출을 늘리지 않는다★ 국내주식 전략이 한 줄도 없으면
 * `GET /api/venues` 를 **한 번도** 부르지 않는다 — 코인만 쓰는 고객의 화면에서는
 * 읽어도 화면이 안 바뀐다(`nxtVenueNote` 가 `assetClass !== 'stock'` 에서 `null`).
 * `scheduledRowsNeedInstances` 와 같은 꼴이다.
 */
export function scheduledRowsNeedNxtMembers(
  rows: ReadonlyArray<{ asset_class?: string | null }> | null | undefined,
): boolean {
  return (rows || []).some((r) => r.asset_class === 'stock');
}
