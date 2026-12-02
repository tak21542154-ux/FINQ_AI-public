import { describe, it, expect } from 'vitest'
import {
  TRANSFER_DAYS_CHOICES,
  TRANSFER_DAYS_DEFAULT,
  TRANSFER_DAYS_MAX,
  TRANSFER_DAYS_MIN,
  TRANSFER_LIMIT_DEFAULT,
  TRANSFER_LIMIT_MAX,
  clampTransferDays,
  transferEmptyView,
  transferMoreView,
  transferPeriodNote,
  transferTruncationView,
} from './transferHistoryState'

import {
  INSTANCE_ADD_BUTTON_LABEL,
  INSTANCE_ADD_WHERE,
  PORTFOLIO_PANEL_TITLE,
} from './instanceStartGuide'

const ok = { supported: true, error: null }
const failing = { supported: true, error: 'TimeoutError: timed out' }
const unsupported = { supported: false, error: null }

describe('transferEmptyView', () => {
  it('인스턴스가 하나도 없으면 계좌 사실을 단정하지 않는다', () => {
    const v = transferEmptyView([])
    expect(v.kind).toBe('no_accounts')
    expect(v.note).not.toContain('내역이 없습니다')
  })

  // ★이 조각의 알맹이★ 이 패널의 우측 상단은 [7일][30일][90일]·[↻ 새로고침] 넷이고,
  // 화면 전체의 우측 상단은 메인 탭줄이다 — 계좌를 만드는 버튼은 어느 쪽에도 없다.
  it('계좌를 만들러 갈 곳으로 「우측 상단」을 더는 가리키지 않는다', () => {
    const v = transferEmptyView([])
    expect(v.kind).toBe('no_accounts')
    expect(v.hint).not.toContain('우측 상단')
  })

  // 자리 이름을 손으로 적지 않고 한 벌(INSTANCE_ADD_WHERE)을 그대로 쓴다 —
  // 그 버튼 글자·표 이름이 바뀌는 날 이 시험이 같이 깨진다.
  it('계좌를 만들러 갈 곳은 한 벌(INSTANCE_ADD_WHERE)을 그대로 쓴다', () => {
    const v = transferEmptyView([])
    expect(v.hint).toContain(INSTANCE_ADD_WHERE)
    expect(v.hint).toContain(INSTANCE_ADD_BUTTON_LABEL)
    expect(v.hint).toContain(PORTFOLIO_PANEL_TITLE)
  })

  it('전부 미지원이면 "조회할 수 있는 계좌가 없다"고 말하고 개수를 밝힌다', () => {
    const v = transferEmptyView([unsupported, unsupported])
    expect(v.kind).toBe('unsupported_only')
    expect(v.hint).toContain('2개')
  })

  it('조회 가능한 계좌가 전부 실패하면 "없다"가 아니라 "못 불러왔다"고 말한다', () => {
    const v = transferEmptyView([failing, unsupported])
    expect(v.kind).toBe('unreachable')
    expect(v.note).toBe('입출금 내역을 불러오지 못했습니다.')
    // ★가장 중요한 회귀★ 실패를 '입출금이 없었다'는 계좌 사실로 말하면 안 된다.
    expect(v.note).not.toContain('내역이 없습니다')
  })

  it('일부만 실패하면 0건이 읽은 범위 안에서의 이야기임을 밝힌다', () => {
    const v = transferEmptyView([ok, failing])
    expect(v.kind).toBe('partial')
    expect(v.note).toContain('조회에 성공한 계좌')
    expect(v.hint).toContain('1개')
  })

  it('전부 성공하고 0건일 때만 종전 문장을 그대로 낸다', () => {
    const v = transferEmptyView([ok, unsupported])
    expect(v.kind).toBe('empty')
    // 수정 전 화면과 바이트 단위로 같아야 한다 — 정말 0건인 고객의 화면은 안 바뀐다.
    expect(v.note).toBe('최근 30일 입출금 내역이 없습니다.')
    expect(v.hint).toBe('')
  })

  it('기간은 화면이 보낸 값을 그대로 쓴다 — 30일이라고 지어내지 않는다', () => {
    expect(transferEmptyView([ok], 7).note).toBe('최근 7일 입출금 내역이 없습니다.')
    expect(transferEmptyView([ok, failing], 90).note).toContain('최근 90일')
  })

  it('미지원 계좌만으로는 "실패"가 되지 않는다 — 사유가 서로 다르다', () => {
    expect(transferEmptyView([unsupported]).kind).toBe('unsupported_only')
    expect(transferEmptyView([failing]).kind).toBe('unreachable')
  })
})

// ── 표가 서버 `limit=100` 에서 잘렸는지 ─────────────────────────
// 근거: `alpha-backend/app/api/routes/transfers.py:158` 이 최신순 정렬 뒤
// `transfers[:limit]` 로 자르고, 인스턴스별 `count` 는 **자르기 전** 건수다.
describe('transferTruncationView', () => {
  const okN = (count: number) => ({ supported: true, error: null, count })

  it('자르기 전 합이 표 건수보다 크면 몇 건이 빠졌는지 정확히 말한다', () => {
    const v = transferTruncationView([okN(80), okN(63)], 100)
    expect(v).not.toBeNull()
    expect(v!.fetched).toBe(143)
    expect(v!.hidden).toBe(43)
    expect(v!.note).toContain('143건')
    expect(v!.note).toContain('43건')
  })

  it('잘리지 않았으면 아무 말도 하지 않는다 — 정상 화면은 안 바뀐다', () => {
    expect(transferTruncationView([okN(12), okN(3)], 15)).toBeNull()
    expect(transferTruncationView([okN(4)], 4)).toBeNull()
  })

  it('실패·미지원 계좌의 count 는 안 섬는다 — 읽은 적이 없는 것을 조회됐다고 하면 거짓이다', () => {
    // 서버가 실패 인스턴스에 count 를 실어 보내더라도 합에 섞이면 안 된다.
    const v = transferTruncationView(
      [okN(100), { supported: true, error: 'TimeoutError', count: 999 }, { supported: false, error: null, count: 5 }],
      100,
    )
    expect(v).toBeNull()
  })

  it('셀 근거가 없으면(count 미수신) 잘렸다고 지어내지 않는다', () => {
    expect(transferTruncationView([{ supported: true, error: null }], 100)).toBeNull()
  })

  it('표가 비었으면 잘림을 말하지 않는다 — 그쪽은 빈 상태 갈래다', () => {
    expect(transferTruncationView([okN(7)], 0)).toBeNull()
  })
})

describe('transferMoreView', () => {
  it('잘린 만큼을 정확히 더 달라고 한다 — 100건 표시 / 143건 조회', () => {
    const v = transferMoreView(TRANSFER_LIMIT_DEFAULT, 143, 100)
    expect(v).toEqual({ kind: 'more', nextLimit: 143, gain: 43, label: '43건 더 보기' })
  })

  it('잘리지 않았으면 버튼도 사유도 내지 않는다', () => {
    expect(transferMoreView(TRANSFER_LIMIT_DEFAULT, 100, 100)).toBeNull()
    expect(transferMoreView(TRANSFER_LIMIT_DEFAULT, 7, 7)).toBeNull()
  })

  it('서버 상한을 넘겨 달라고 하지 않는다 — 라우트가 le=500 이라 422 가 된다', () => {
    const v = transferMoreView(TRANSFER_LIMIT_DEFAULT, 1200, 100)
    expect(v).toEqual({
      kind: 'more',
      nextLimit: TRANSFER_LIMIT_MAX,
      gain: 400,
      label: '400건 더 보기',
    })
  })

  it('상한까지 받고도 남았으면 버튼 대신 왜 더는 못 보는지 말한다', () => {
    const v = transferMoreView(TRANSFER_LIMIT_MAX, 1200, 500)
    expect(v?.kind).toBe('at_server_max')
    if (v?.kind !== 'at_server_max') throw new Error('at_server_max 여야 한다')
    expect(v.hidden).toBe(700)
    expect(v.note).toContain('500건')
    expect(v.note).toContain('700건')
  })

  it('상한까지 받았고 남은 것도 없으면 아무 말도 안 한다', () => {
    expect(transferMoreView(TRANSFER_LIMIT_MAX, 500, 500)).toBeNull()
  })

  it('라우트 상수는 백엔드 계약 그대로다(transfers.py:110 Query(100, ge=1, le=500))', () => {
    expect(TRANSFER_LIMIT_DEFAULT).toBe(100)
    expect(TRANSFER_LIMIT_MAX).toBe(500)
  })

  it('두 함수는 한 벌이다 — 잘림 배너가 뜨는 상황이면 반드시 다음 행동이 있다', () => {
    const t = transferTruncationView([{ supported: true, error: null, count: 143 }], 100)
    expect(t).not.toBeNull()
    expect(transferMoreView(TRANSFER_LIMIT_DEFAULT, t!.fetched, t!.shown)).not.toBeNull()
  })
})

describe('transferDays — 조회 기간(조각 ㋠)', () => {
  it('라우트 상수는 백엔드 계약 그대로다(transfers.py:108 Query(30, ge=1, le=90))', () => {
    expect(TRANSFER_DAYS_DEFAULT).toBe(30)
    expect(TRANSFER_DAYS_MIN).toBe(1)
    expect(TRANSFER_DAYS_MAX).toBe(90)
  })

  it('★선택지가 전부 라우트 범위 안이다★ 밖이면 422 라 고객에겐 그냥 조회 실패다', () => {
    expect(TRANSFER_DAYS_CHOICES.length).toBeGreaterThan(1)
    for (const d of TRANSFER_DAYS_CHOICES) {
      expect(Number.isInteger(d)).toBe(true)
      expect(d).toBeGreaterThanOrEqual(TRANSFER_DAYS_MIN)
      expect(d).toBeLessThanOrEqual(TRANSFER_DAYS_MAX)
    }
  })

  it('기본값이 선택지에 있다 — 첫 화면의 기간에 해당하는 버튼이 없으면 안 된다', () => {
    expect(TRANSFER_DAYS_CHOICES).toContain(TRANSFER_DAYS_DEFAULT)
  })

  it('거래소 상한 90일이 선택지에 있다 — 이 조각이 하려는 일 자체다', () => {
    expect(TRANSFER_DAYS_CHOICES).toContain(TRANSFER_DAYS_MAX)
  })

  it('범위 밖 값은 라우트 범위로 잘린다(화면이 422 를 만들 수 없다)', () => {
    expect(clampTransferDays(120)).toBe(TRANSFER_DAYS_MAX)
    expect(clampTransferDays(0)).toBe(TRANSFER_DAYS_MIN)
    expect(clampTransferDays(-5)).toBe(TRANSFER_DAYS_MIN)
    expect(clampTransferDays(45.7)).toBe(45)
  })

  it('숫자가 아니면 기본값으로 돌아간다 — 요청을 못 보내는 것보다 30일이 낫다', () => {
    expect(clampTransferDays(Number.NaN)).toBe(TRANSFER_DAYS_DEFAULT)
    expect(clampTransferDays(Number.POSITIVE_INFINITY)).toBe(TRANSFER_DAYS_DEFAULT)
  })

  it('상한 아래에서는 아무 말도 안 한다 — 고객이 더 넓힐 수 있으므로 할 말이 없다', () => {
    expect(transferPeriodNote(30)).toBeNull()
    expect(transferPeriodNote(60)).toBeNull()
    expect(transferPeriodNote(89)).toBeNull()
  })

  it('★상한에서는 상한이라고 말한다(§178)★ 표를 전체 내역으로 읽으면 그 이전을 없다고 단정한다', () => {
    const note = transferPeriodNote(TRANSFER_DAYS_MAX)
    expect(note).not.toBeNull()
    expect(note).toContain('90일')
  })

  it('상한을 넘겨 부르면 상한과 같게 취급한다(clamp 와 한 벌)', () => {
    expect(transferPeriodNote(365)).toBe(transferPeriodNote(TRANSFER_DAYS_MAX))
  })

  it('빈 상태 문구는 화면이 실제로 보낸 기간을 그대로 말한다 — 30일이 박혀 있지 않다', () => {
    const v = transferEmptyView([{ supported: true, error: null }], 90)
    expect(v.kind).toBe('empty')
    expect(v.note).toContain('90일')
    expect(v.note).not.toContain('30일')
  })
})
