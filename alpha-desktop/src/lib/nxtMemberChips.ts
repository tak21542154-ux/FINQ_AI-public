/**
 * 서버가 준 넥스트레이드 회원 증권사 id 목록을 **화면에 세울 이름**으로 바꾸는 한 벌.
 * 폰 `alpha-mobile/src/lib/venuesState.ts` 의 `nxtMemberChips` 와 **같은 규칙**이다
 * (두 벌로 갈리지 않게 상수·이름까지 맞췄다).
 *
 * ★왜 PC 에 생겼나 — 소스로 쟀다(BACKLOG ᵈʳᵛ-o¹ᵈ)★
 *   · 폰에는 「🏛 거래소 정보」 화면(`app/venues.tsx`)이 있어 회원 목록을 칩으로 세운다.
 *   · PC 는 같은 목록을 **받기만 하고**(`backend.ts` `fetchNxtMemberBrokers`) 「내 계좌
 *     하나가 회원인가」 예/아니오에만 썼다 — 목록을 **그리는 자리가 0곳**이었다.
 *   · 그래서 PC 의 붉은 경고(`nxtVenueNote` `unlisted`)는 「목록에 없습니다 … 증권사에
 *     확인하세요」 로 끝났고, 고객은 **어디가 회원인지 모른 채** 「KRX 를 고를지,
 *     증권사를 옮길지」 를 판단해야 했다.
 *
 * ★지어내지 않는다(§178)★ 여기서 하는 일은 「받은 것을 말없이 줄이지 않는다」 까지다.
 * 이름표는 `brokerBrand.brokerLabel` 한 벌이 쥐고, 그 함수는 모르는 id 를 **그대로**
 * 돌려준다. 그래서 이름을 모르는 곳은 내부 id 로 서지만 **사라지지는 않는다.**
 */

/** 한 번에 적는 이름 수. 넘으면 나머지를 「외 N곳」 으로 **세어서** 적는다. */
export const NXT_MEMBER_CHIP_CAP = 12

export interface NxtMemberChips {
  /** 화면에 세울 이름들 (최대 `NXT_MEMBER_CHIP_CAP` 개) */
  chips: string[]
  /** 못 세운 나머지 곳 수. 0 이면 「외 N곳」 을 그리지 않는다 */
  moreCount: number
  /** 서버가 알려 준 회원 수 (같은 회사의 별칭은 한 번만 센다) */
  total: number
}

/**
 * ★같은 회사는 한 번만★ 이름이 같으면 별칭이다(`daishin`·`cybos` 처럼). 두 번 세면
 * 회원 수가 부풀어 고객에게 틀린 수가 나간다 — 폰과 같은 규칙이다.
 */
export function nxtMemberChips(
  members: ReadonlyArray<string> | null | undefined,
  label: (id: string) => string,
): NxtMemberChips {
  const names: string[] = []
  const seen = new Set<string>()
  for (const id of members ?? []) {
    const name = label(id ?? '').trim()
    if (!name || seen.has(name)) continue          // 빈 id 는 셀 것이 없다
    seen.add(name)
    names.push(name)
  }
  return {
    chips: names.slice(0, NXT_MEMBER_CHIP_CAP),
    moreCount: Math.max(0, names.length - NXT_MEMBER_CHIP_CAP),
    total: names.length,
  }
}

/** 「외 N곳」 — 못 세운 나머지. 0 이면 그릴 말이 없다. */
export function nxtMemberMoreText(moreCount: number): string {
  return moreCount > 0 ? `외 ${moreCount}곳` : ''
}

/**
 * 붉은 경고 끝에 붙일 **회원 목록 한 줄**. 목록이 비었으면 `''`(붙일 말이 없다).
 *
 * ★서버가 준 것만 적는다★ 곳 수도 문장도 위 `nxtMemberChips` 가 센 값 그대로다.
 */
export function nxtMemberListText(
  members: ReadonlyArray<string> | null | undefined,
  label: (id: string) => string,
): string {
  const view = nxtMemberChips(members, label)
  if (view.total === 0) return ''
  const more = nxtMemberMoreText(view.moreCount)
  const listed = view.chips.join(' · ') + (more ? ` ${more}` : '')
  return `서버가 준 회원 목록 ${view.total}곳: ${listed}.`
}
