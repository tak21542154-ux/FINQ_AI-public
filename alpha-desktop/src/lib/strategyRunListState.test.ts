import { describe, it, expect } from 'vitest'
import { strategyRunListView } from './strategyRunListState'

describe('strategyRunListView', () => {
  it('첫 조회 전에는 요약 숫자도 빈 상태 문구도 내지 않는다', () => {
    const v = strategyRunListView({ attempted: false, fetched: false, itemCount: 0 })
    expect(v.tone).toBe('loading')
    expect(v.showStats).toBe(false)
    expect(v.showEmptyBox).toBe(false)
    expect(v.notice).toBeNull()
  })

  it('★고치기 전의 결함★ 첫 조회가 실패하면 「전략이 없습니다」를 내지 않는다', () => {
    const v = strategyRunListView({ attempted: true, fetched: false, itemCount: 0 })
    expect(v.tone).toBe('failed')
    expect(v.showEmptyBox).toBe(false)
    expect(v.showStats).toBe(false)
    expect(v.notice).toContain('불러오지 못했습니다')
  })

  it('실패 사유가 있으면 서버 문장을 그대로 덧붙인다', () => {
    const v = strategyRunListView({ attempted: true, fetched: false, itemCount: 0, errorText: '502 Bad Gateway' })
    expect(v.notice).toContain('502 Bad Gateway')
  })

  it('사유가 비면 빈 괄호를 지어내지 않는다', () => {
    const v = strategyRunListView({ attempted: true, fetched: false, itemCount: 0, errorText: '   ' })
    expect(v.notice).not.toContain('(')
  })

  it('조회에 성공했고 정말 0건이면 계좌 사실로 빈 상태를 낸다', () => {
    const v = strategyRunListView({ attempted: true, fetched: true, itemCount: 0 })
    expect(v.tone).toBe('empty')
    expect(v.showEmptyBox).toBe(true)
    expect(v.notice).toBeNull()
  })

  it('미인증은 「전략이 없습니다」가 아니라 로그인 안내다', () => {
    const v = strategyRunListView({ attempted: true, fetched: false, authed: false, itemCount: 0 })
    expect(v.tone).toBe('unauthed')
    expect(v.showEmptyBox).toBe(false)
    expect(v.notice).toContain('로그인')
  })

  it('★데이터가 플래그보다 우선★ 폴링이 끊겨도 손에 든 전략을 숨기지 않는다', () => {
    const v = strategyRunListView({ attempted: true, fetched: false, itemCount: 3 })
    expect(v.tone).toBe('stale')
    expect(v.showStats).toBe(true)
    expect(v.showEmptyBox).toBe(false)
    expect(v.staleHint).toContain('최신 목록을 받지 못했습니다')
  })

  it('낡음 표시에도 서버 사유를 붙인다', () => {
    const v = strategyRunListView({ attempted: true, fetched: false, itemCount: 1, errorText: 'timeout' })
    expect(v.staleHint).toContain('timeout')
  })

  it('정상 조회면 낡음 표시가 없다', () => {
    const v = strategyRunListView({ attempted: true, fetched: true, itemCount: 2 })
    expect(v.tone).toBe('ready')
    expect(v.showStats).toBe(true)
    expect(v.staleHint).toBeNull()
  })

  it('미인증이어도 손에 든 목록이 있으면 숨기지 않는다', () => {
    const v = strategyRunListView({ attempted: true, fetched: true, authed: false, itemCount: 2 })
    expect(v.tone).toBe('ready')
    expect(v.showStats).toBe(true)
  })

  it('건수가 이상해도(음수·소수·NaN) 0건으로 다룬다', () => {
    expect(strategyRunListView({ attempted: true, fetched: true, itemCount: -3 }).tone).toBe('empty')
    expect(strategyRunListView({ attempted: true, fetched: true, itemCount: Number.NaN }).tone).toBe('empty')
    expect(strategyRunListView({ attempted: true, fetched: true, itemCount: 1.7 }).tone).toBe('ready')
  })

  it('입력이 비어 있으면 로딩으로 본다(기본값이 막는 쪽으로 틀리지 않는다)', () => {
    const v = strategyRunListView({})
    expect(v.tone).toBe('loading')
    expect(v.showEmptyBox).toBe(false)
  })

  // ── 조각 ㋿ — 목록이 **언제 기준인지** ────────────────────────────────────
  //   근거: 이 탭은 `usePolling(load, 5000)` 이라 창이 가려지면 폴링이 멈춘다.
  //   실패한 적이 없어도(`fetched: true`) 목록만 몇 시간 낡을 수 있다.
  describe('freshLine — 언제 받은 목록인지', () => {
    const at = new Date(2026, 7, 28, 13, 52, 40).getTime()

    it('받은 적이 없으면 줄 자체를 안 만든다(못 읽었다는 말을 두 번 하지 않는다)', () => {
      const v = strategyRunListView({ attempted: true, fetched: false, now: at })
      expect(v.freshLine).toBeNull()
      expect(v.freshStale).toBe(false)
      // 그 화면은 이미 notice 로 사유를 말하고 있다
      expect(v.notice).not.toBeNull()
    })

    it('방금 받았으면 시각만 말한다 — 초는 버린다', () => {
      const v = strategyRunListView({
        attempted: true, fetched: true, itemCount: 2, updatedAt: at, now: at + 5_000,
      })
      expect(v.freshLine).toBe('13:52 기준')
      expect(v.freshStale).toBe(false)
    })

    it('★조회는 성공한 채로 낡는 구간을 잡는다★ 가려진 동안 폴링이 멈춘 경우', () => {
      const v = strategyRunListView({
        attempted: true, fetched: true, itemCount: 2, updatedAt: at, now: at + 3 * 3_600_000,
      })
      expect(v.tone).toBe('ready')            // 실패한 적이 없다
      expect(v.freshLine).toBe('13:52 기준 · 3시간 전')
      expect(v.freshStale).toBe(true)
    })

    it('경과는 올림하지 않는다(90초는 1분 — 지나지 않은 시간을 말하지 않는다)', () => {
      const v = strategyRunListView({
        attempted: true, fetched: true, itemCount: 1, updatedAt: at, now: at + 90_000,
      })
      expect(v.freshLine).toBe('13:52 기준 · 1분 전')
    })

    it('60초 미만은 경과를 안 붙인다(일시적 지연을 낡음으로 단정하지 않는다)', () => {
      const v = strategyRunListView({
        attempted: true, fetched: true, itemCount: 1, updatedAt: at, now: at + 59_000,
      })
      expect(v.freshLine).toBe('13:52 기준')
      expect(v.freshStale).toBe(false)
    })

    it('now 가 없거나 시계가 뒤로 갔으면 경과를 지어내지 않는다', () => {
      expect(strategyRunListView({ attempted: true, fetched: true, itemCount: 1, updatedAt: at }).freshLine)
        .toBe('13:52 기준')
      const back = strategyRunListView({
        attempted: true, fetched: true, itemCount: 1, updatedAt: at, now: at - 600_000,
      })
      expect(back.freshLine).toBe('13:52 기준')
      expect(back.freshStale).toBe(false)
    })

    it('조회가 실패한 stale 구간에서도 시각과 경과를 함께 말한다', () => {
      const v = strategyRunListView({
        attempted: true, fetched: false, itemCount: 2, errorText: 'Failed to fetch',
        updatedAt: at, now: at + 180_000,
      })
      expect(v.tone).toBe('stale')
      expect(v.staleHint).toContain('Failed to fetch')   // 왜 못 받았는지
      expect(v.freshLine).toBe('13:52 기준 · 3분 전')     // 언제 것인지
      expect(v.freshStale).toBe(true)
    })

    it('신선도를 붙여도 기존 판정은 한 칸도 안 바뀐다', () => {
      const base = { attempted: true, fetched: true, itemCount: 0 }
      const withAt = strategyRunListView({ ...base, updatedAt: at, now: at })
      expect(withAt.tone).toBe('empty')
      expect(withAt.showEmptyBox).toBe(true)
      expect(withAt.showStats).toBe(true)
      expect(withAt.notice).toBeNull()
      expect(withAt.staleHint).toBeNull()
    })
  })
})
