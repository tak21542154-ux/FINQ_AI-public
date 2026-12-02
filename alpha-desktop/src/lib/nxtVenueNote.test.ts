import { describe, it, expect } from 'vitest'
import { nxtMemberVerdict, nxtVenueNote } from './nxtVenueNote'
import { SCHEDULED_VENUE_DEFAULT, scheduledVenueChoiceLabel, scheduledVenueFormChoices } from './scheduledVenue'
import { brokerLabel } from './brokerBrand'

/** 백엔드 `app/core/venues.py:171` 의 목록에서 이 테스트가 쓰는 만큼만. */
const MEMBERS = ['kiwoom', 'korea', 'ebest', 'nh', 'daishin']
const label = (id: string) => ({ kiwoom: '키움증권', korea: '한국투자증권', db: 'DB증권' } as Record<string, string>)[id] ?? id

describe('nxtMemberVerdict', () => {
  it('목록을 못 받았으면 unknown 이다 — 「비회원」이 아니다', () => {
    expect(nxtMemberVerdict('db', null)).toBe('unknown')
    expect(nxtMemberVerdict('db', undefined)).toBe('unknown')
  })
  it('빈 id 는 잴 것이 없다', () => {
    expect(nxtMemberVerdict('', MEMBERS)).toBe('unknown')
    expect(nxtMemberVerdict(null, MEMBERS)).toBe('unknown')
  })
  it('대소문자·공백이 달라도 같은 id 로 센다', () => {
    expect(nxtMemberVerdict(' KIWOOM ', MEMBERS)).toBe('member')
  })
  it('목록에 없으면 unlisted', () => {
    expect(nxtMemberVerdict('db', MEMBERS)).toBe('unlisted')
  })
})

describe('nxtVenueNote', () => {
  const base = { members: MEMBERS, label } as const

  it('국내주식이 아니면 한 글자도 안 그린다', () => {
    for (const ac of ['crypto', 'futures', 'us_stock', 'spot', 'kr_futures', null, undefined]) {
      expect(nxtVenueNote({ ...base, assetClass: ac, venue: 'nxt', brokerType: 'db' })).toBeNull()
    }
  })

  it('KRX 를 고르면 아무 말도 안 한다 — 넓히는 구간이 없다', () => {
    expect(nxtVenueNote({ ...base, assetClass: 'stock', venue: 'krx', brokerType: 'db' })).toBeNull()
  })

  it('모의투자 계좌에는 안 그린다 — 실주문도 거절도 없다', () => {
    expect(nxtVenueNote({ ...base, assetClass: 'stock', venue: 'nxt', brokerType: 'mock' })).toBeNull()
    expect(nxtVenueNote({ ...base, assetClass: 'stock', venue: 'auto', brokerType: 'mock' })).toBeNull()
  })

  it('목록을 못 받았으면 안 그린다 (§178 — 모르면 안 적는다)', () => {
    expect(nxtVenueNote({ ...base, members: null, assetClass: 'stock', venue: 'auto', brokerType: 'db' })).toBeNull()
  })

  it('빈 배열은 「회원이 없다」 가 아니라 전부 unlisted 다 — 그래서 API 는 못 받으면 null 을 준다', () => {
    // 이 갈래를 못박아 두는 이유: `fetchNxtMemberBrokers` 가 실패 시 `[]` 를 돌려주면
    // 모든 증권사에 경고가 붙는다. 그래서 그쪽은 `null` 을 돌려주게 되어 있다.
    expect(nxtVenueNote({ ...base, members: [], assetClass: 'stock', venue: 'auto', brokerType: 'kiwoom' })?.tone).toBe('warn')
  })

  it('회원 증권사 + NXT 를 직접 고르면 확인해 준다', () => {
    const n = nxtVenueNote({ ...base, assetClass: 'stock', venue: 'nxt', brokerType: 'kiwoom' })
    expect(n?.tone).toBe('ok')
    expect(n?.text).toContain('키움증권')
    expect(n?.text).toContain('08:00~20:00')
  })

  it('회원 증권사 + 기본값(auto)에는 줄을 늘리지 않는다', () => {
    expect(nxtVenueNote({ ...base, assetClass: 'stock', venue: 'auto', brokerType: 'kiwoom' })).toBeNull()
  })

  it('목록에 없는 증권사 + auto — 기본값에도 경고한다(auto 도 20:00까지다)', () => {
    const n = nxtVenueNote({ ...base, assetClass: 'stock', venue: 'auto', brokerType: 'db' })
    expect(n?.tone).toBe('warn')
    expect(n?.text).toContain('DB증권')
    expect(n?.text).toContain('15:30')
  })

  it('목록에 없는 증권사 + NXT — 무엇을 고른 것인지 그대로 적는다', () => {
    const n = nxtVenueNote({ ...base, assetClass: 'stock', venue: 'nxt', brokerType: 'db' })
    expect(n?.tone).toBe('warn')
    expect(n?.text).toContain('「NXT」')
  })

  it('「회원이 아니다」 라고 단정하지 않는다 — 목록에 없다고만 적는다', () => {
    const n = nxtVenueNote({ ...base, assetClass: 'stock', venue: 'auto', brokerType: 'db' })
    expect(n!.text).toContain('목록에 없습니다')
    expect(n!.text).not.toContain('회원이 아닙니다')
    expect(n!.text).toContain('빠져 있을 수 있습니다')
  })

  it('이름을 모르는 id 는 지어내지 않고 그대로 적는다', () => {
    const n = nxtVenueNote({ ...base, assetClass: 'stock', venue: 'auto', brokerType: 'toss' })
    expect(n!.text.startsWith('toss ')).toBe(true)
  })
})

describe('PC 폼과 어긋나지 않는가 — 경고가 가리키는 빠져나갈 길이 실제로 고를 수 있는 칸인가', () => {
  it('경고가 붙는 두 값(auto·nxt)이 실제로 고를 수 있는 칸이고, 기본값은 auto 다', () => {
    // 「auto 에도 경고한다」 가 유의미한 전제 — 기본값이 20:00 까지 주문을 낸다.
    // `nxt` 도 이제 누구에게나 서므로(BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹) 그 칸에 경고가 닿아야 한다.
    expect(scheduledVenueFormChoices()).toEqual(['auto', 'krx', 'nxt'])
    expect(SCHEDULED_VENUE_DEFAULT).toBe('auto')
  })

  it('경고문이 가리키는 「한국거래소(KRX)」 는 셀렉트에 실제로 적혀 있는 글자다', () => {
    const n = nxtVenueNote({ members: MEMBERS, label, assetClass: 'stock', venue: 'auto', brokerType: 'db' })
    expect(n!.text).toContain('한국거래소(KRX)')
    expect(scheduledVenueChoiceLabel('krx')).toContain('한국거래소(KRX)')
  })
})

// ── 붉은 경고가 «어디가 회원인지» 도 적는다 (2026-09-23 · BACKLOG ᵈʳᵛ-o¹ᵈ) ──────
//
// 종전에는 「목록에 없습니다 … 증권사에 확인하세요」 로 끝나, PC 고객은 회원이
// 어디인지 모른 채 「KRX 를 고를지, 증권사를 옮길지」 를 판단해야 했다(폰에는
// 「🏛 거래소 정보」 화면이 있지만 PC 에는 목록을 그리는 자리가 0곳이었다).
describe('nxtVenueNote — unlisted 경고에 회원 목록을 같이 적는다', () => {
  it('회원 이름을 그대로 적는다 — 새로 조회하지 않고 받은 목록 그대로다', () => {
    const n = nxtVenueNote({ members: MEMBERS, label, assetClass: 'stock', venue: 'auto', brokerType: 'db' })
    expect(n?.tone).toBe('warn')
    expect(n?.text).toContain('서버가 준 회원 목록')
    expect(n?.text).toContain('키움증권')
    expect(n?.text).toContain('한국투자증권')
  })

  it('같은 회사의 별칭은 한 번만 센다 — 곳 수가 부풀지 않는다', () => {
    // `daishin`·`cybos` 는 둘 다 「대신증권」이다(brokerBrand BUILTIN_BROKER_NAMES).
    const n = nxtVenueNote({
      members: ['kiwoom', 'daishin', 'cybos'],
      label: (id) => ({ kiwoom: '키움증권', daishin: '대신증권', cybos: '대신증권' } as Record<string, string>)[id] ?? id,
      assetClass: 'stock', venue: 'auto', brokerType: 'db',
    })
    expect(n?.text).toContain('회원 목록 2곳')
    expect(n?.text?.match(/대신증권/g)?.length).toBe(1)
  })

  it('열둘을 넘으면 나머지를 「외 N곳」 으로 **세어서** 적는다 — 말없이 버리지 않는다', () => {
    const many = Array.from({ length: 15 }, (_, i) => `b${i}`)
    const n = nxtVenueNote({
      members: many, label: (id) => id, assetClass: 'stock', venue: 'auto', brokerType: 'db',
    })
    expect(n?.text).toContain('회원 목록 15곳')
    expect(n?.text).toContain('외 3곳')
  })

  it('목록이 비었으면 한 글자도 안 붙인다 — 「회원이 0곳」 이라고 말하지 않는다(§178)', () => {
    const n = nxtVenueNote({ members: [], label, assetClass: 'stock', venue: 'auto', brokerType: 'db' })
    expect(n?.tone).toBe('warn')
    expect(n?.text).not.toContain('회원 목록 0곳')
    expect(n?.text).not.toContain('서버가 준 회원 목록')
  })

  it('회원 계좌(ok 갈래)에는 목록을 안 붙인다 — 경고할 것이 없는 자리다', () => {
    const n = nxtVenueNote({ members: MEMBERS, label, assetClass: 'stock', venue: 'nxt', brokerType: 'kiwoom' })
    expect(n?.tone).toBe('ok')
    expect(n?.text).not.toContain('서버가 준 회원 목록')
  })

  it('★전제 자체 — NXT 회원 아홉 곳이 PC 에 이름표로 실재한다(내부 id 가 그대로 서지 않는다)★', () => {
    // 이 아홉은 폰 `EXTRA_BROKER_NAMES` 에만 있었고 PC 에는 0건이라, 목록을 그리면
    // 「shinhan」·「hana」 같은 내부 id 가 한글 화면에 그대로 섰다.
    const ids = ['shinhan', 'hana', 'ibk', 'hyundai', 'kyobo', 'hi', 'meritz', 'sk', 'daol']
    for (const id of ids) {
      expect(brokerLabel(id)).not.toBe(id)
      expect(brokerLabel(id)).toMatch(/[가-힣]/)
    }
  })
})

describe('nxtVenueNote — 회원 목록 조회가 **실패로 끝났을 때**(`membersFailed`)', () => {
  // ★왜 이 갈래가 생겼나 — 소스로 쟀다(2026-09-24)★ `fetchNxtMemberBrokers()` 는
  //   실패를 전부 `null` 로 삼키고, 폼은 그 `null` 을 버렸다(`if (rows) setNxtMembers`).
  //   그래서 「아직 오는 중」과 「받기 실패」가 한 값이었고, 조회 재시도가 없으므로
  //   (`useEffect` deps 가 `nxtMembers`) 실패한 회에는 폼이 닫힐 때까지 **한 글자도**
  //   안 그렸다. 그동안 기본값 `auto`(SOR)로 등록된 전략은 20:00 까지 주문을 낸다.
  it('아직 오는 중이면 종전 그대로 한 글자도 안 그린다 — 깜빡이지 않게', () => {
    expect(nxtVenueNote({ members: null, label, assetClass: 'stock', venue: 'auto', brokerType: 'db' })).toBeNull()
    expect(nxtVenueNote({ members: null, label, assetClass: 'stock', venue: 'auto', brokerType: 'db', membersFailed: false })).toBeNull()
  })

  it('실패로 끝났으면 「확인하지 못했습니다」 라고 적는다 — 시간대와 빠져나갈 길도 함께', () => {
    const n = nxtVenueNote({ members: null, label, assetClass: 'stock', venue: 'auto', brokerType: 'db', membersFailed: true })
    expect(n?.tone).toBe('warn')
    expect(n?.text).toContain('확인하지 못했습니다')
    expect(n?.text).toContain('DB증권')
    expect(n?.text).toContain('자동 라우팅(SOR)')
    expect(n?.text).toContain('20:00')
    expect(n?.text).toContain('한국거래소(KRX)')
  })

  it('★회원인지 아닌지는 한 글자도 단정하지 않는다(§178)★', () => {
    const n = nxtVenueNote({ members: null, label, assetClass: 'stock', venue: 'nxt', brokerType: 'db', membersFailed: true })
    expect(n?.text).not.toContain('목록에 없습니다')
    expect(n?.text).not.toContain('회원 목록에 있습니다')
    expect(n?.text).toContain('NXT')
  })

  it('`krx` 를 고른 회에는 실패해도 아무 말 안 한다 — 09:00~15:30 은 잴 것이 없다', () => {
    expect(nxtVenueNote({ members: null, label, assetClass: 'stock', venue: 'krx', brokerType: 'db', membersFailed: true })).toBeNull()
  })

  it('모의투자·국내주식 아닌 자산군·증권사 미상에는 실패해도 안 붙인다', () => {
    const base = { members: null, label, membersFailed: true } as const
    expect(nxtVenueNote({ ...base, assetClass: 'stock', venue: 'auto', brokerType: 'mock' })).toBeNull()
    expect(nxtVenueNote({ ...base, assetClass: 'coin', venue: 'auto', brokerType: 'db' })).toBeNull()
    expect(nxtVenueNote({ ...base, assetClass: 'stock', venue: 'auto', brokerType: '' })).toBeNull()
  })

  it('목록이 온 뒤에는 실패 문구가 서지 않는다 — 판정이 있으면 그 판정이 말한다', () => {
    const listed = nxtVenueNote({ members: MEMBERS, label, assetClass: 'stock', venue: 'auto', brokerType: 'db', membersFailed: true })
    expect(listed?.text).toContain('목록에 없습니다')
    expect(listed?.text).not.toContain('확인하지 못했습니다')
    const member = nxtVenueNote({ members: MEMBERS, label, assetClass: 'stock', venue: 'nxt', brokerType: 'kiwoom', membersFailed: true })
    expect(member?.tone).toBe('ok')
    expect(member?.text).not.toContain('확인하지 못했습니다')
  })
})
