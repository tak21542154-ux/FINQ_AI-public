/**
 * nxtVenueLabel — 「넥스트레이드 회원인가」 경고가 **id 를 사람이 읽는 이름으로**
 * 바꿀 때 쓰는 이름표 한 벌 (순수)
 *
 * ★왜 있나 — 소스로 셌다(2026-09-26 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽ⁿˣˡ⁾ · 추측 0건)★
 * `nxtVenueNote` 의 `label` 은 **두 자리**에서 불린다 ::
 *   ⑴ `const name = label(id)` — `id` 가 **내 계좌의** `brokerType` 이다.
 *   ⑵ `nxtMemberListText(members, label)` — `id` 가 **남의 증권사들**이다
 *      (서버가 준 `nxt_member_brokers` 를 하나씩 넘긴다).
 * 그런데 PC 의 여섯 부르는 자리는 전부 `label: (id) => inst?.brokerName?.trim() || id`
 * 였다 — **`id` 를 아예 안 보고** 언제나 «내 계좌» 이름을 돌려주는 상수 함수다.
 * ⑴ 에서는 맞지만 ⑵ 에서는 회원 목록 전체가 내 증권사 이름으로 바뀐다. 게다가
 * `nxtMemberChips` 는 **이름으로 중복을 지우므로**(`seen.has(name)`) 목록이 한 칸으로
 * 접히고 `total` 이 **1** 이 된다 — 곧 「… 는 회원 목록에 없습니다」 라고 말한 바로 그
 * 문장이 「서버가 준 회원 목록 **1곳: 내 증권사**」 로 끝난다. 한 문단이 서로 반대되는
 * 말을 하고, 곳 수까지 틀린다(§178).
 * 폰은 다섯 자리 전부 `label: brokerLabel`(id→이름 함수)을 넘겨 **처음부터 옳았다** —
 * 이름이 다른 쌍둥이라 한쪽만 자란 그 부류다.
 *
 * ★새 표를 만들지 않는다★ 남의 증권사 이름은 `brokerBrand.brokerLabel` 한 벌이 쥔다
 * (`BROKERS` · `BUILTIN_BROKER_NAMES` · `NXT_MEMBER_BROKER_NAMES` 셋을 그 함수가 본다).
 * 모르는 id 는 그 함수가 **그대로** 돌려주므로 여기서도 지어내지 않는다.
 *
 * ★내 계좌 이름은 그대로 이긴다★ 고객이 붙인 표시명(「키움증권 실계좌」)을 카탈로그
 * 이름으로 덮으면 자기 계좌를 못 알아본다. 단 `brokerName` 이 **내부 id 를 그대로**
 * 담고 있는 회는 표를 본다 — `mergeInstanceRows` 가 이름을 모를 때 그렇게 채우고,
 * `deadInstanceNotice.brokerLabel` 이 이미 같은 잣대를 적어 뒀다(판정을 두 벌로
 * 만들지 않으려고 낱말까지 맞췄다).
 */

import { brokerLabel as brokerCatalogLabel } from './brokerBrand'

/** 이 이름표에 필요한 계좌 한 벌 — 스토어의 `TradingInstance` 가 그대로 들어맞는다. */
export interface NxtVenueLabelInstance {
  brokerType?: string | null
  /** 고객에게 보이는 표시명. 없거나 내부 id 그대로면 카탈로그를 본다. */
  brokerName?: string | null
}

/**
 * `nxtVenueNote`·`nxtMemberListText` 에 넘길 `label` 을 만든다.
 *
 * 돌려주는 함수는 ::
 *   · 빈 id → `''` (`nxtMemberChips` 가 「빈 id 는 셀 것이 없다」로 건너뛰는 그 값)
 *   · **내 계좌의** 증권사 id → 고객이 보는 표시명(없거나 내부 id 면 카탈로그)
 *   · 그 밖의 id → `brokerBrand.brokerLabel` (모르면 id 를 그대로)
 */
export function nxtVenueLabel(
  inst: NxtVenueLabelInstance | null | undefined,
): (id: string) => string {
  const ownType = (inst?.brokerType ?? '').trim().toLowerCase()
  const given = (inst?.brokerName ?? '').trim()
  return (id: string) => {
    const raw = (id ?? '').trim()
    if (!raw) return ''
    const isOwn = !!ownType && raw.toLowerCase() === ownType
    // 표시명이 내부 id 를 그대로 담고 있으면 이름이 아니다 — 표를 본다.
    if (isOwn && given && given.toLowerCase() !== ownType) return given
    return brokerCatalogLabel(raw)
  }
}
