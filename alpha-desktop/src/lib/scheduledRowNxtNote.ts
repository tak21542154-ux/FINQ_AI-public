/**
 * scheduledRowNxtNote — **이미 돌고 있는** 예약 전략 한 줄이, 넥스트레이드 회원
 * 목록에 없는 증권사 계좌로 15:30 이후까지 주문을 내고 있는지 그 줄이 스스로
 * 말하게 한다 (순수)
 *
 * ★2026-09-11 실측(BACKLOG ㋐-2ᵃ¹ᵃᵛ³ᵃ¹ᵇ²ᵃ)★ 추측 0건, 소스로 셌다.
 * 직전 조각(`b29b4f1cf`·`e2583475b`)은 **새로 만드는 자리만** 고쳤다 — PC·폰의
 * 예약 전략 «등록 폼» 이 「주문 접수」 칸 아래에 이 대조를 적게 한 것이다.
 * 그런데 그 경고가 붙기 전에 등록해 둔 전략은 그대로 돌고 있고,
 * 같은 패널의 «진행 중» 목록은 `scheduledVenueText` 로 **거래소 이름 한 줄만**
 * 그린다(`ScheduledStrategyPanel.tsx:988`). 그 전략이 비회원 증권사 + `auto` 인지는
 * 아무도 말하지 않는다 — 등록 화면에서 경고를 못 본 채 이미 만든 전략이
 * 고객에게 있다.
 *
 * 그 줄이 실제로 무슨 일을 하는지:
 *   엔진은 전략마다 `venue` 로 **접수 시간대**를 가른다
 *   (`scheduled_strategy_engine.py:2044` `_kr_offhours_note` → `app/core/venues.py`):
 *   krx 09:00~15:30 · nxt/auto(SOR) 08:00~20:00. 즉 `auto` 전략은 국내장이 닫힌
 *   15:30 뒤에도 20:00 까지 조건을 보고 주문을 낸다. 그 계좌의 증권사가 NXT
 *   회원이 아니면 그 구간의 주문은 거절되고, 거절이 **3연속** 쌓이면
 *   서킷브레이커가 전략을 **영구 정지**시킨다 — 자동 재개가 없다
 *   (`_kr_offhours_note` docstring ㉡).
 *
 * ★판정을 두 벌로 만들지 않는다★ 「이 증권사로 그 시간대가 통하는가」 는
 * `nxtVenueNote` 한 벌이다(등록 폼과 같은 것). 여기서는 **줄마다 제 계좌를
 * 찾아 주는 일**만 한다 — `scheduledRowDeadNotice` 와 같은 꼴이다.
 *
 * ★패널이 이미 보는 활성 계좌로는 못 잡는다★ 목록은
 * `GET /api/strategies/scheduled` 가 그 고객의 예약을 **계좌와 무관하게**
 * 내려주므로(필터는 `user_id`), 지금 다른 계좌를 보고 있어도 비회원 증권사로
 * 걸어 둔 줄이 함께 그려진다. 그래서 줄마다 제 `instance_id` 로 따로 센다.
 *
 * ★모르면 말하지 않는다(§178)★
 *   · `venue` 필드가 없는 응답(구버전 서버)이면 `undefined` — 한 글자도 안 적는다.
 *     `scheduledVenueText` 와 **같은 규칙**이다(화면 두 줄이 갈리면 안 된다).
 *   · 표에 없는 `venue` 값이면 시간대를 모르는 것이므로 안 적는다.
 *   · `instance_id` 가 스토어의 어느 계좌와도 안 맞으면(다른 PC 에서 만든 계좌 ·
 *     아직 동기화 전 · 지워진 계좌) `null` 이다.
 *   · 회원 목록을 아직 못 받았으면 `nxtVenueNote` 가 `null` 을 돌려준다.
 */

import { nxtVenueNote, type NxtVenueNote } from './nxtVenueNote'
import { nxtVenueLabel } from './nxtVenueLabel'
import { scheduledRowDeadNotice, type DeadRowInstance } from './scheduledRowDead'

/** 이 판정에 필요한 계좌 한 벌 — 스토어의 `TradingInstance` 가 그대로 들어맞는다. */
export interface NxtRowInstance {
  backendId?: number
  brokerType?: string | null
  brokerName?: string | null
}

/** `lib/scheduledVenue.ts` 의 표와 같은 세 값. 그 밖은 시간대를 모르는 값이다. */
const KNOWN_VENUES = ['krx', 'nxt', 'auto'] as const
type KnownVenue = (typeof KNOWN_VENUES)[number]

export function scheduledRowNxtNote(args: {
  assetClass: string | null | undefined
  /** 서버가 준 `venue`. 필드 자체가 없으면 `undefined`. */
  venue: string | null | undefined
  instanceId: number | null | undefined
  instances: ReadonlyArray<NxtRowInstance> | null | undefined
  /** `GET /api/venues` 의 `nxt_member_brokers`. 아직 못 받았으면 `null`. */
  members: ReadonlyArray<string> | null | undefined
  /**
   * 그 조회가 **실패로 끝났는가**. 안 넘기면 종전과 한 글자도 다르지 않다.
   * 줄 목록에서는 같은 글자가 줄마다 서지 않도록 `scheduledRowNxtFailureRowIds`
   * 가 고른 줄에만 `true` 를 넘긴다.
   */
  membersFailed?: boolean
}): NxtVenueNote | null {
  const { assetClass, venue, instanceId, instances, members, membersFailed } = args
  if (venue === undefined) return null              // 구버전 서버 — 모르면 안 적는다
  // null·빈 값 = auto (엔진과 같은 규칙 — `scheduledVenue.ts` 와 한 벌로 읽는다)
  const key = (venue ?? '').trim() || 'auto'
  if (!(KNOWN_VENUES as ReadonlyArray<string>).includes(key)) return null
  if (typeof instanceId !== 'number' || !Number.isFinite(instanceId)) return null
  const hit = (instances || []).find((i) => i.backendId === instanceId)
  if (!hit) return null                             // 어느 계좌인지 모르면 단정하지 않는다
  return nxtVenueNote({
    assetClass,
    venue: key as KnownVenue,
    brokerType: hit.brokerType,
    members,
    membersFailed,
    // ★내 계좌와 «회원 목록의 남들» 을 같은 함수가 가른다★ 여기서 상수를 넘기면
    //   경고 끝의 회원 목록이 통째로 내 증권사 이름이 된다(`nxtVenueLabel` 머리말).
    //   이름을 모르는 id 는 그 한 벌이 **그대로** 돌려준다 — 지어내지 않는다.
    label: nxtVenueLabel(hit),
  })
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
 * 정지도 없다 — `NxtRowNote` 가 그리지 않는 그 줄을 여기서도 똑같이 뺀다
 * (`scheduledRowDeadNotice` 한 벌 · 판정을 두 벌로 만들지 않는다).
 *
 * ★`membersFailed` 가 `false` 면 빈 집합이다★ 안 넘기면 종전과 한 칸도 다르지 않다.
 */
export function scheduledRowNxtFailureRowIds(args: {
  /** **실제로 그리는** 줄만 순서대로 넘긴다(「종료」 목록에는 이 경고가 0곳이다). */
  rows: ReadonlyArray<{
    id: number
    asset_class?: string | null
    venue?: string | null
    instance_id?: number | null
  }> | null | undefined
  instances: ReadonlyArray<NxtRowInstance & DeadRowInstance> | null | undefined
  membersFailed: boolean
}): ReadonlySet<number> {
  const picked = new Set<number>()
  if (!args.membersFailed) return picked
  const seen = new Set<string>()
  for (const row of args.rows || []) {
    if (scheduledRowDeadNotice(row.instance_id, args.instances)) continue
    const note = scheduledRowNxtNote({
      assetClass: row.asset_class,
      venue: row.venue,
      instanceId: row.instance_id,
      instances: args.instances,
      // 실패로 끝났으므로 손에 든 목록이 없다 — 이 갈래를 그대로 재현한다.
      members: null,
      membersFailed: true,
    })
    if (!note) continue
    if (seen.has(note.text)) continue
    seen.add(note.text)
    picked.add(row.id)
  }
  return picked
}
