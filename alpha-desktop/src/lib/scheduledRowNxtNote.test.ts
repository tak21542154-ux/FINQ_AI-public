import { describe, it, expect } from 'vitest'
import { scheduledRowNxtNote, scheduledRowNxtFailureRowIds } from './scheduledRowNxtNote'

// 서버가 준 회원 목록의 일부(`app/core/venues.py` 의 `NXT_MEMBER_BROKERS`).
const MEMBERS = ['kiwoom', 'ls', 'samsung']

const KIWOOM = { backendId: 3, brokerType: 'kiwoom', brokerName: '키움증권 실계좌' }
const DB = { backendId: 7, brokerType: 'db', brokerName: 'DB증권' }
const NONAME = { backendId: 8, brokerType: 'toss', brokerName: '  ' }
const INSTS = [KIWOOM, DB, NONAME]

const base = { assetClass: 'stock', instances: INSTS, members: MEMBERS }

describe('scheduledRowNxtNote', () => {
  it('비회원 증권사 + auto(기본값) 면 무엇이 일어날 수 있는지 적는다', () => {
    const n = scheduledRowNxtNote({ ...base, venue: 'auto', instanceId: 7 })
    expect(n).not.toBeNull()
    expect(n!.tone).toBe('warn')
    expect(n!.text).toContain('DB증권')
    expect(n!.text).toContain('3회 연속')
    expect(n!.text).toContain('한국거래소(KRX)')
  })

  it('★null·빈 venue 는 auto 로 읽는다★ — 엔진과 같은 규칙', () => {
    expect(scheduledRowNxtNote({ ...base, venue: null, instanceId: 7 })?.tone).toBe('warn')
    expect(scheduledRowNxtNote({ ...base, venue: '', instanceId: 7 })?.tone).toBe('warn')
    expect(scheduledRowNxtNote({ ...base, venue: ' ', instanceId: 7 })?.tone).toBe('warn')
  })

  it('★구버전 서버(venue 필드 없음)에는 한 글자도 안 적는다★', () => {
    expect(scheduledRowNxtNote({ ...base, venue: undefined, instanceId: 7 })).toBeNull()
  })

  it('표에 없는 venue 값이면 시간대를 모르므로 안 적는다', () => {
    expect(scheduledRowNxtNote({ ...base, venue: 'nyse', instanceId: 7 })).toBeNull()
  })

  it('krx 전략에는 아무 말도 안 한다 — 15:30 이후 접수 자체가 없다', () => {
    expect(scheduledRowNxtNote({ ...base, venue: 'krx', instanceId: 7 })).toBeNull()
  })

  it('회원 증권사 + auto 는 조용하다 — 아무 일도 없는 카드에 줄만 늘리지 않는다', () => {
    expect(scheduledRowNxtNote({ ...base, venue: 'auto', instanceId: 3 })).toBeNull()
  })

  it('폰에서 nxt 로 걸어 둔 전략이 회원 증권사면 확인해 준다', () => {
    const n = scheduledRowNxtNote({ ...base, venue: 'nxt', instanceId: 3 })
    expect(n!.tone).toBe('ok')
    expect(n!.text).toContain('키움증권 실계좌')
  })

  it('폰에서 nxt 로 걸어 둔 전략이 비회원 증권사면 경고한다', () => {
    const n = scheduledRowNxtNote({ ...base, venue: 'nxt', instanceId: 7 })
    expect(n!.tone).toBe('warn')
    expect(n!.text).toContain('NXT')
  })

  it('국내주식이 아니면 안 적는다 — KRX·NXT 시간표는 국내주식의 것이다', () => {
    for (const ac of ['coin', 'us_stock', 'kr_futures', 'coin_spot']) {
      expect(scheduledRowNxtNote({ ...base, assetClass: ac, venue: 'auto', instanceId: 7 })).toBeNull()
    }
  })

  it('★모르는 계좌는 단정하지 않는다★ — 목록에 없는 instance_id 는 null', () => {
    expect(scheduledRowNxtNote({ ...base, venue: 'auto', instanceId: 999 })).toBeNull()
  })

  it('instance_id 가 없거나 숫자가 아니면 null', () => {
    expect(scheduledRowNxtNote({ ...base, venue: 'auto', instanceId: undefined })).toBeNull()
    expect(scheduledRowNxtNote({ ...base, venue: 'auto', instanceId: null })).toBeNull()
    expect(scheduledRowNxtNote({ ...base, venue: 'auto', instanceId: NaN })).toBeNull()
  })

  it('계좌 목록이 비었거나 없으면 null — 동기화 전에 겁주지 않는다', () => {
    expect(scheduledRowNxtNote({ ...base, instances: [], venue: 'auto', instanceId: 7 })).toBeNull()
    expect(scheduledRowNxtNote({ ...base, instances: null, venue: 'auto', instanceId: 7 })).toBeNull()
  })

  it('★회원 목록을 아직 못 받았으면 한 글자도 안 적는다★', () => {
    expect(scheduledRowNxtNote({ ...base, members: null, venue: 'auto', instanceId: 7 })).toBeNull()
  })

  it('★조회 실패를 []로 돌려주면 안 되는 이유를 못박는다★ — []는 「회원이 0곳」이 된다', () => {
    expect(scheduledRowNxtNote({ ...base, members: [], venue: 'auto', instanceId: 3 })?.tone).toBe('warn')
  })

  it('모의투자 계좌에는 안 적는다 — 실주문이 없으니 거절도 정지도 없다', () => {
    const mock = [{ backendId: 1, brokerType: 'mock', brokerName: '모의투자' }]
    expect(scheduledRowNxtNote({ ...base, instances: mock, venue: 'auto', instanceId: 1 })).toBeNull()
  })

  it('이름이 비어 있으면 id 를 그대로 적는다 — 지어내지 않는다', () => {
    const n = scheduledRowNxtNote({ ...base, venue: 'auto', instanceId: 8 })
    expect(n!.text).toContain('toss')
  })
})

/**
 * 회원 목록 조회가 **실패로 끝난** 회 (BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ ⑴ᵛ · 2026-09-26)
 *
 * 종전에는 이 갈래가 줄 목록에 **한 글자도** 안 섰다 — `nxtMembers === null` 하나가
 * 「아직 오는 중」과 「받기 실패」를 겹쳐 쥐고 있었고 재시도가 없어 그 침묵이 패널을
 * 떠날 때까지 이어졌다. 그동안 `auto`(SOR) 전략은 20:00 까지 주문을 낸다.
 */
describe('scheduledRowNxtFailureRowIds — 실패 고지를 세울 줄을 고른다', () => {
  const ROW = (id: number, instanceId: number, extra: Record<string, unknown> = {}) => ({
    id, instance_id: instanceId, asset_class: 'stock', venue: 'auto', ...extra,
  })

  it('★안 넘기면 종전과 한 칸도 다르지 않다★ — membersFailed:false 면 빈 집합', () => {
    const picked = scheduledRowNxtFailureRowIds({
      rows: [ROW(1, 7), ROW(2, 7)], instances: INSTS, membersFailed: false,
    })
    expect(picked.size).toBe(0)
  })

  it('★같은 계좌의 줄이 여럿이면 첫 줄에만 선다★ — 같은 붉은 상자가 N개 서지 않는다', () => {
    const picked = scheduledRowNxtFailureRowIds({
      rows: [ROW(1, 7), ROW(2, 7), ROW(3, 7)], instances: INSTS, membersFailed: true,
    })
    expect([...picked]).toEqual([1])
  })

  it('★증권사가 여럿이면 증권사마다 한 번씩 선다★ — 어느 계좌인지 뭉개지 않는다', () => {
    const picked = scheduledRowNxtFailureRowIds({
      rows: [ROW(1, 7), ROW(2, 8), ROW(3, 7), ROW(4, 8)], instances: INSTS, membersFailed: true,
    })
    expect([...picked].sort()).toEqual([1, 2])
  })

  it('경고가 설 수 없는 줄은 안 센다 — 코인·krx·구버전 서버·모르는 계좌', () => {
    const picked = scheduledRowNxtFailureRowIds({
      rows: [
        ROW(1, 7, { asset_class: 'coin' }),
        ROW(2, 7, { venue: 'krx' }),
        ROW(3, 7, { venue: undefined }),
        ROW(4, 999),
      ],
      instances: INSTS,
      membersFailed: true,
    })
    expect(picked.size).toBe(0)
  })

  it('★붙을 수 없는 계좌(⛔ 줄)에는 겹쳐 적지 않는다★ — 주문이 한 건도 안 나간다', () => {
    const dead = [{ backendId: 11, brokerType: 'yuanta', brokerName: '유안타증권' }]
    const picked = scheduledRowNxtFailureRowIds({
      rows: [ROW(1, 11)], instances: dead, membersFailed: true,
    })
    expect(picked.size).toBe(0)
  })

  it('뽑힌 줄은 실제로 「확인하지 못했습니다」 를 낸다 — 회원 여부는 단정하지 않는다', () => {
    const picked = scheduledRowNxtFailureRowIds({
      rows: [ROW(1, 7)], instances: INSTS, membersFailed: true,
    })
    expect(picked.has(1)).toBe(true)
    const n = scheduledRowNxtNote({
      assetClass: 'stock', venue: 'auto', instanceId: 7,
      instances: INSTS, members: null, membersFailed: true,
    })
    expect(n!.tone).toBe('warn')
    expect(n!.text).toContain('확인하지 못했습니다')
    expect(n!.text).toContain('한국거래소(KRX)')
    expect(n!.text).not.toContain('목록에 없습니다')
  })

  it('★뽑히지 않은 줄은 종전 그대로 침묵이다★', () => {
    expect(scheduledRowNxtNote({
      assetClass: 'stock', venue: 'auto', instanceId: 7,
      instances: INSTS, members: null,
    })).toBeNull()
  })
})
