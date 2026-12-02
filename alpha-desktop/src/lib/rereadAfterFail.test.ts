// @vitest-environment node
/**
 * `shouldRereadAfterFail` — 「한 번 읽고 마는 목록」이 실패한 회에 다시 나가는가.
 * (BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⁽ᶠᵒᶜ⁾ 의 남은 조각 · 2026-09-26)
 *
 * ★되짚개★ 아래 「옛 가드」 묶음이 결함 그 자체를 못 박는다 — 실패해서 손이 빈
 * 회에 `false` 를 돌려주면 고객은 이 패널을 떠날 때까지 회원인지 알 수 없다.
 */
import { describe, it, expect } from 'vitest'
import { shouldRereadAfterFail } from './rereadAfterFail'

const MIN = 60_000
const base = { need: true, have: false, lastAttemptAt: 0, now: 1_000_000, minRetryMs: MIN }

describe('shouldRereadAfterFail — 읽을 이유가 없으면 호출 0회', () => {
  it('`need` 가 거짓이면 언제나 안 읽는다 (코인만 쓰는 고객)', () => {
    expect(shouldRereadAfterFail({ ...base, need: false })).toBe(false)
    expect(shouldRereadAfterFail({ ...base, need: false, lastAttemptAt: 1 })).toBe(false)
  })

  it('한 번 받아 둔 값이 있으면 다시 안 묻는다 — 호출이 늘지 않는다', () => {
    expect(shouldRereadAfterFail({ ...base, have: true })).toBe(false)
    expect(shouldRereadAfterFail({ ...base, have: true, lastAttemptAt: 1, now: 1e12 })).toBe(false)
  })
})

describe('shouldRereadAfterFail — 처음과 실패한 뒤', () => {
  it('아직 한 번도 안 읽었으면 곧바로 읽는다', () => {
    expect(shouldRereadAfterFail(base)).toBe(true)
  })

  it('★실패해서 손이 빈 회에는 다시 읽는다 — 옛 가드가 막던 바로 그 갈래★', () => {
    // 옛 `if (nxtMembers !== null) return` 은 여기서 영영 false 였다.
    expect(shouldRereadAfterFail({ ...base, lastAttemptAt: 1_000_000 - MIN })).toBe(true)
  })

  it('날아가 있는 동안에는 두 번 안 나간다 (시작할 때 시각을 올린다)', () => {
    expect(shouldRereadAfterFail({ ...base, lastAttemptAt: 1_000_000 })).toBe(false)
  })

  it('간격 안에서는 주기 조회가 몇 번 돌아도 안 나간다 (15초 × 3)', () => {
    for (const dt of [15_000, 30_000, 45_000, MIN - 1]) {
      expect(shouldRereadAfterFail({ ...base, lastAttemptAt: 1_000_000 - dt })).toBe(false)
    }
  })

  it('간격을 넘기면 정확히 그 틱부터 나간다 (경계 포함)', () => {
    expect(shouldRereadAfterFail({ ...base, lastAttemptAt: 1_000_000 - MIN + 1 })).toBe(false)
    expect(shouldRereadAfterFail({ ...base, lastAttemptAt: 1_000_000 - MIN })).toBe(true)
    expect(shouldRereadAfterFail({ ...base, lastAttemptAt: 1_000_000 - MIN - 1 })).toBe(true)
  })

  // `Date.now()` 는 0 이 아니다 — 0 은 「아직 안 읽음」 표시다. 아래 두 시험은 실제
  // 시각처럼 0 이 아닌 기준점에서 15초 주기 조회를 그대로 돌려 본다.
  const T0 = 1_700_000_000_000

  it('실패가 이어져도 1분에 한 번씩만 — 15초 주기가 4배로 늘지 않는다', () => {
    let last = 0
    let calls = 0
    for (let t = T0; t <= T0 + 300_000; t += 15_000) {
      if (shouldRereadAfterFail({ ...base, lastAttemptAt: last, now: t })) { last = t; calls += 1 }
    }
    // 0s 에 한 번 + 60·120·180·240·300s 에 한 번씩 = 6회 (5분 동안 주기조회는 21회)
    expect(calls).toBe(6)
  })

  it('성공한 순간부터는 한 번도 안 나간다', () => {
    let last = 0
    let calls = 0
    let got = false
    for (let t = T0; t <= T0 + 300_000; t += 15_000) {
      if (shouldRereadAfterFail({ ...base, have: got, lastAttemptAt: last, now: t })) {
        last = t; calls += 1
        if (t >= T0 + 60_000) got = true   // 두 번째 시도에서 통신이 돌아왔다
      }
    }
    expect(calls).toBe(2)
  })
})
