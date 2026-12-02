import { describe, it, expect } from 'vitest'
import { coinBalanceAgeNote, COIN_BALANCE_STALE_AFTER_MS } from './coinBalanceFreshness'
import { succeededOutcomeIds } from './coinBalanceStorePatch'

const NOW = new Date('2026-09-12T14:30:00+09:00').getTime()

describe('coinBalanceAgeNote', () => {
  it('방금 읽은 값에는 아무 말도 하지 않는다', () => {
    expect(coinBalanceAgeNote({
      rows: [{ id: 'a', measured: true, refreshable: true }],
      readAt: { a: NOW - 60_000 },
      now: NOW,
    })).toBeNull()
  })

  it('임계값 직전까지는 말하지 않는다 (경계)', () => {
    expect(coinBalanceAgeNote({
      rows: [{ id: 'a', measured: true, refreshable: true }],
      readAt: { a: NOW - (COIN_BALANCE_STALE_AFTER_MS - 1) },
      now: NOW,
    })).toBeNull()
    expect(coinBalanceAgeNote({
      rows: [{ id: 'a', measured: true, refreshable: true }],
      readAt: { a: NOW - COIN_BALANCE_STALE_AFTER_MS },
      now: NOW,
    })).not.toBeNull()
  })

  it('오래된 값이면 시각과 경과를 적는다', () => {
    const n = coinBalanceAgeNote({
      rows: [{ id: 'a', measured: true, refreshable: true }],
      readAt: { a: NOW - 3 * 60 * 60 * 1000 },
      now: NOW,
    })
    expect(n).not.toBeNull()
    expect(n!.text).toContain('11:30 기준')
    expect(n!.oldestRefreshable).toBe(true)
    expect(n!.text).toContain('눌러서 지금 다시 읽을 수 있습니다')
    expect(n!.text).toContain('3시간 전에 읽었습니다')
  })

  it('★가장 오래된 계좌가 기준이다★ 최근 것으로 합을 변호하지 않는다', () => {
    const n = coinBalanceAgeNote({
      rows: [{ id: 'a', measured: true, refreshable: true }, { id: 'b', measured: true, refreshable: true }],
      readAt: { a: NOW - 2 * 60 * 60 * 1000, b: NOW - 1_000 },
      now: NOW,
    })
    expect(n!.oldestAt).toBe(NOW - 2 * 60 * 60 * 1000)
    expect(n!.text).toContain('2시간 전에 읽었습니다')
  })

  it('합에 안 들어간 계좌의 나이는 말하지 않는다', () => {
    expect(coinBalanceAgeNote({
      rows: [{ id: 'a', measured: false, refreshable: true }],
      readAt: { a: NOW - 5 * 60 * 60 * 1000 },
      now: NOW,
    })).toBeNull()
  })

  it('★모르면 아무 말도 하지 않는다★ 읽은 시각이 없는 계좌는 세지 않는다', () => {
    expect(coinBalanceAgeNote({
      rows: [{ id: 'stock1', measured: true, refreshable: true }],
      readAt: {},
      now: NOW,
    })).toBeNull()
    // 읽은 적 있는 계좌가 하나라도 있으면 그것만 기준이 된다.
    const n = coinBalanceAgeNote({
      rows: [{ id: 'stock1', measured: true, refreshable: true }, { id: 'coin1', measured: true, refreshable: true }],
      readAt: { coin1: NOW - 40 * 60_000 },
      now: NOW,
    })
    expect(n!.oldestAt).toBe(NOW - 40 * 60_000)
  })

  it('목록에서 사라진 계좌의 옛 시각은 끌고 오지 않는다', () => {
    expect(coinBalanceAgeNote({
      rows: [{ id: 'a', measured: true, refreshable: true }],
      readAt: { a: NOW - 1_000, deleted: NOW - 9 * 60 * 60 * 1000 },
      now: NOW,
    })).toBeNull()
  })

  it('시계가 뒤로 간 회차를 「미래에 읽었다」로 말하지 않는다', () => {
    expect(coinBalanceAgeNote({
      rows: [{ id: 'a', measured: true, refreshable: true }],
      readAt: { a: NOW + 60 * 60 * 1000 },
      now: NOW,
    })).toBeNull()
  })

  // ★2026-09-12 조각 ᵃ²ᵇ¹ᵇ² — 주식 계좌(백엔드 스냅샷 갈래)도 같은 자로 잰다★
  it('스냅샷 갈래만 있어도 나이를 말한다 — 주식만 쓰는 고객에게도 나온다', () => {
    const n = coinBalanceAgeNote({
      rows: [{ id: 'stock1', measured: true, refreshable: false }],
      readAt: { stock1: NOW - 25 * 60_000 },
      now: NOW,
    })
    expect(n).not.toBeNull()
    expect(n!.oldestAt).toBe(NOW - 25 * 60_000)
    expect(n!.oldestRefreshable).toBe(false)
  })

  it('★없는 손잡이를 약속하지 않는다★ 스냅샷 갈래가 가장 오래되면 「눌러서」라고 안 한다', () => {
    const n = coinBalanceAgeNote({
      rows: [{ id: 'stock1', measured: true, refreshable: false }],
      readAt: { stock1: NOW - 25 * 60_000 },
      now: NOW,
    })
    expect(n!.text).not.toContain('눌러서')
    expect(n!.text).toContain('서버가 보내 주는 것이라 앱에서 다시 읽을 수 없습니다')
  })

  it('가장 오래된 쪽이 거래소 계좌면 그때는 다시 읽을 수 있다고 말한다', () => {
    const n = coinBalanceAgeNote({
      rows: [
        { id: 'coin1', measured: true, refreshable: true },
        { id: 'stock1', measured: true, refreshable: false },
      ],
      readAt: { coin1: NOW - 3 * 60 * 60 * 1000, stock1: NOW - 20 * 60_000 },
      now: NOW,
    })
    expect(n!.oldestAt).toBe(NOW - 3 * 60 * 60 * 1000)
    expect(n!.oldestRefreshable).toBe(true)
    expect(n!.text).toContain('눌러서 지금 다시 읽을 수 있습니다')
  })

  it('둘이 섞이면 «더 오래된» 쪽의 갈래가 문장을 정한다', () => {
    const n = coinBalanceAgeNote({
      rows: [
        { id: 'coin1', measured: true, refreshable: true },
        { id: 'stock1', measured: true, refreshable: false },
      ],
      readAt: { coin1: NOW - 20 * 60_000, stock1: NOW - 3 * 60 * 60 * 1000 },
      now: NOW,
    })
    expect(n!.oldestAt).toBe(NOW - 3 * 60 * 60 * 1000)
    expect(n!.oldestRefreshable).toBe(false)
    expect(n!.text).not.toContain('눌러서')
  })

  it('스냅샷 갈래도 임계값 전에는 말하지 않는다', () => {
    expect(coinBalanceAgeNote({
      rows: [{ id: 'stock1', measured: true, refreshable: false }],
      readAt: { stock1: NOW - (COIN_BALANCE_STALE_AFTER_MS - 1) },
      now: NOW,
    })).toBeNull()
  })

  it('★모르면 아무 말도 하지 않는다★ 시각이 없는 주식 계좌는 여전히 세지 않는다', () => {
    // 멈춘 계좌(`instance_sync_engine` 이 안 도는 상태)는 스냅샷을 한 번도 못 받아
    // 시각이 없다 — 그때는 나이를 지어내지 않는다.
    expect(coinBalanceAgeNote({
      rows: [{ id: 'stopped', measured: true, refreshable: false }],
      readAt: {},
      now: NOW,
    })).toBeNull()
  })
})

describe('succeededOutcomeIds', () => {
  it('★실패한 회차는 시각을 갱신하지 않는다★ 0원은 읽은 값이다', () => {
    expect(succeededOutcomeIds([
      { id: 'ok', total: 1234, reason: null },
      { id: 'zero', total: 0, reason: null },
      { id: 'fail', total: null, reason: 'no_keys' },
      { id: 'threw', total: null, reason: null },
    ])).toEqual(['ok', 'zero'])
  })

  it('빈 목록은 빈 목록', () => {
    expect(succeededOutcomeIds([])).toEqual([])
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// 2026-09-12 조각 ᵃ²ᵇ¹ᵇ²ᶜ — 같은 판정을 통합 대시보드 「총 평가금액」 타일도 쓴다.
// 그 화면에는 누를 것이 없다(탭줄과 달리 표시가 버튼이 아니다) — 대신 화면이 떠 있는
// 동안 스스로 다시 읽는다. 문장이 «그 화면이 실제로 하는 일»만 말하는지 못박는다.
// ─────────────────────────────────────────────────────────────────────────────
describe('coinBalanceAgeNote — refreshBy', () => {
  const NOW = 1_757_000_000_000
  const OLD = NOW - 3 * 60 * 60 * 1000

  it("★없는 버튼을 약속하지 않는다★ refreshBy:'auto' 면 「눌러서」가 한 글자도 없다", () => {
    const n = coinBalanceAgeNote({
      rows: [{ id: 'coin1', measured: true, refreshable: true }],
      readAt: { coin1: OLD },
      now: NOW,
      refreshBy: 'auto',
    })
    expect(n).not.toBeNull()
    expect(n!.text).not.toContain('눌러서')
    expect(n!.text).toContain('이 화면이 보이는 동안 스스로 다시 읽습니다')
    expect(n!.text).toContain('창이 가려져 있으면 멈춥니다')
  })

  it('안 주면 종전 그대로다 — 탭줄 문장이 한 글자도 안 바뀐다', () => {
    const base = { rows: [{ id: 'coin1', measured: true, refreshable: true }], readAt: { coin1: OLD }, now: NOW }
    expect(coinBalanceAgeNote(base)!.text).toBe(
      coinBalanceAgeNote({ ...base, refreshBy: 'button' })!.text,
    )
    expect(coinBalanceAgeNote(base)!.text).toContain('눌러서 지금 다시 읽을 수 있습니다')
  })

  it('★다시 물을 수 없는 갈래는 화면과 무관하게 같은 말을 한다★ 주식은 어디서도 못 읽는다', () => {
    const rows = [{ id: 'stock1', measured: true, refreshable: false }]
    const a = coinBalanceAgeNote({ rows, readAt: { stock1: OLD }, now: NOW, refreshBy: 'auto' })!
    const b = coinBalanceAgeNote({ rows, readAt: { stock1: OLD }, now: NOW, refreshBy: 'button' })!
    expect(a.text).toBe(b.text)
    expect(a.text).toContain('서버가 보내 주는 것이라 앱에서 다시 읽을 수 없습니다')
    expect(a.text).not.toContain('스스로 다시 읽습니다')
  })

  it("'auto' 도 임계값 전에는 말하지 않는다 — 30초 폴링이 도는 정상 화면은 종전과 같다", () => {
    expect(coinBalanceAgeNote({
      rows: [{ id: 'coin1', measured: true, refreshable: true }],
      readAt: { coin1: NOW - (COIN_BALANCE_STALE_AFTER_MS - 1) },
      now: NOW,
      refreshBy: 'auto',
    })).toBeNull()
  })

  it('★합에 안 든 계좌의 나이는 말하지 않는다★ 대시보드도 같은 규칙이다', () => {
    expect(coinBalanceAgeNote({
      rows: [{ id: 'notmeasured', measured: false, refreshable: true }],
      readAt: { notmeasured: OLD },
      now: NOW,
      refreshBy: 'auto',
    })).toBeNull()
  })

  it('둘이 섞이면 더 오래된 쪽이 문장을 정한다 — 화면이 바뀌어도 그 규칙은 같다', () => {
    const n = coinBalanceAgeNote({
      rows: [
        { id: 'coin1', measured: true, refreshable: true },
        { id: 'stock1', measured: true, refreshable: false },
      ],
      readAt: { coin1: NOW - 20 * 60_000, stock1: OLD },
      now: NOW,
      refreshBy: 'auto',
    })!
    expect(n.oldestAt).toBe(OLD)
    expect(n.oldestRefreshable).toBe(false)
    expect(n.text).toContain('서버가 보내 주는 것이라')
  })
})
