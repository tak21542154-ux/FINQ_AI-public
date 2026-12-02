import { describe, it, expect } from 'vitest'
import { cryptoPnlAfterToggle, cryptoStrategyPnlTotal, type CryptoPnlRow } from './cryptoStrategyPnlTotal'

/** 도는 전략 한 줄. */
const live = (pnl: number | null): CryptoPnlRow => ({ enabled: true, pnl, engineLost: false })
/** 켜 뒀지만 러너가 사라진 줄 — 카드 한 줄에서는 손익이 안 그려진다. */
const lost = (pnl: number | null): CryptoPnlRow => ({ enabled: true, pnl, engineLost: true })

describe('cryptoStrategyPnlTotal', () => {
  it('흔한 경우 — 전부 돌고 손익도 다 왔으면 아무 말도 안 붙는다', () => {
    const r = cryptoStrategyPnlTotal([live(1000), live(-250), live(0)])
    expect(r.counted).toBe(3)
    expect(r.total).toBe(750)
    expect(r.note).toBeNull()
  })

  it('꺼 둔 전략은 세지도 빼지도 않는다 — 합계의 대상이 아니다', () => {
    const r = cryptoStrategyPnlTotal([live(500), { enabled: false, pnl: 9_999_999, engineLost: false }])
    expect(r.counted).toBe(1)
    expect(r.stale).toBe(0)
    expect(r.unknown).toBe(0)
    expect(r.total).toBe(500)
    expect(r.note).toBeNull()
  })

  it('★이 조각의 핵심★ 멈춘 전략의 손익은 합계에서 빠지고, 뺐다고 말한다', () => {
    const r = cryptoStrategyPnlTotal([live(1000), lost(4_000_000), lost(-30)])
    expect(r.counted).toBe(1)
    expect(r.stale).toBe(2)
    expect(r.total).toBe(1000) // 4,000,970 이 아니다
    expect(r.note).toContain('멈춰 있는 2개')
  })

  it('서버가 손익을 안 준 줄도 빠지고, 뺐다고 말한다', () => {
    const r = cryptoStrategyPnlTotal([live(700), live(null)])
    expect(r.counted).toBe(1)
    expect(r.unknown).toBe(1)
    expect(r.total).toBe(700)
    expect(r.note).toContain('손익을 받지 못한 1개')
  })

  it('둘 다 있으면 한 문장이 둘 다 짚는다', () => {
    const r = cryptoStrategyPnlTotal([live(700), lost(100), live(null)])
    expect(r.counted).toBe(1)
    expect(r.stale).toBe(1)
    expect(r.unknown).toBe(1)
    expect(r.note).toContain('멈춰 있는 1개')
    expect(r.note).toContain('손익을 받지 못한 1개')
  })

  it('셀 것이 하나도 없으면 «왜 비었는지» 를 말한다 — 전부 멈춤', () => {
    const r = cryptoStrategyPnlTotal([lost(100), lost(200)])
    expect(r.counted).toBe(0)
    expect(r.note).toBe('켜 두신 전략 2개가 모두 멈춰 있어 더할 손익이 없습니다.')
  })

  it('셀 것이 하나도 없으면 «왜 비었는지» 를 말한다 — 전부 손익 미수신', () => {
    const r = cryptoStrategyPnlTotal([live(null)])
    expect(r.counted).toBe(0)
    expect(r.note).toBe('켜 두신 전략 1개의 손익을 서버가 주지 않아 합계를 낼 수 없습니다.')
  })

  it('셀 것이 하나도 없고 사유가 둘이면 둘 다 적는다', () => {
    const r = cryptoStrategyPnlTotal([lost(100), live(null)])
    expect(r.counted).toBe(0)
    expect(r.note).toContain('1개는 멈춰 있고')
    expect(r.note).toContain('1개는 손익을 받지 못해')
  })

  it('★모르면 빼지 않는다★ 옛 백엔드(engineLost=null)는 종전대로 더한다', () => {
    const r = cryptoStrategyPnlTotal([{ enabled: true, pnl: 1200, engineLost: null }])
    expect(r.counted).toBe(1)
    expect(r.stale).toBe(0)
    expect(r.total).toBe(1200)
    expect(r.note).toBeNull()
  })

  it('빈 목록 — 아무 말도 안 한다', () => {
    const r = cryptoStrategyPnlTotal([])
    expect(r).toEqual({ counted: 0, stale: 0, unknown: 0, total: 0, note: null })
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// cryptoPnlAfterToggle — 토글 성공 «직후» 그 줄의 pnl
// (BACKLOG ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹ᵃ²ᵇ¹ᵇ³ᵇ¹ᵃ¹)
// ─────────────────────────────────────────────────────────────────────────────

describe('cryptoPnlAfterToggle', () => {
  it('§178 — 시작 라우트는 pnl 을 안 주므로 「모름」이다(0 으로 지어내지 않는다)', () => {
    expect(cryptoPnlAfterToggle()).toBeNull()
  })

  it('★이 조각이 고치는 거짓말★ [시작] 직후 지난 회차의 손익이 「지금 벌고 있는 돈」으로 서지 않는다', () => {
    // 꺼 둔 전략 한 줄 — `pnl` 은 지난 [중지] 때 DB 에 적힌 옛 값이다.
    const off: CryptoPnlRow = { enabled: false, pnl: 12_340, engineLost: null }
    // 꺼져 있는 동안에는 합계에도 안 들어간다(= 화면에 안 보인다).
    expect(cryptoStrategyPnlTotal([off]).counted).toBe(0)

    // ① 종전 동작 — `enabled`·`engineLost` 만 갈고 `pnl` 은 옛 값 그대로 들고 간다.
    const before: CryptoPnlRow = { ...off, enabled: true, engineLost: false }
    expect(cryptoStrategyPnlTotal([before]).total).toBe(12_340) // ← 방금 12,340원을 번 것처럼 섰다

    // ② 이제 — 아는 값이 없으므로 「모름」으로 되돌린다.
    const after: CryptoPnlRow = { ...before, pnl: cryptoPnlAfterToggle() }
    const r = cryptoStrategyPnlTotal([after])
    expect(r.counted).toBe(0)
    expect(r.total).toBe(0)
    // 빈 상태로 끝내지 않는다 — 왜 셀 수 없는지까지 말한다(§178).
    expect(r.note).toBe('켜 두신 전략 1개의 손익을 서버가 주지 않아 합계를 낼 수 없습니다.')
  })

  it('여러 줄이 돌고 있으면 방금 시작한 줄만 빠지고, 뺐다고 말한다', () => {
    const r = cryptoStrategyPnlTotal([
      live(700),
      { enabled: true, pnl: cryptoPnlAfterToggle(), engineLost: false },
    ])
    expect(r.counted).toBe(1)
    expect(r.total).toBe(700)
    expect(r.note).toContain('손익을 받지 못한 1개')
  })

  it('화면이 이 한 벌을 실제로 부른다 — 옛 손익을 그대로 들고 가지 않는다', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const fs = require('fs') as typeof import('fs')
    const path = require('path') as typeof import('path')
    const src = fs.readFileSync(
      path.join(__dirname, '..', '..', 'app', '(tabs)', 'crypto-home.tsx'),
      'utf8',
    )
    expect(src).toContain('pnl: cryptoPnlAfterToggle()')
    // 직전 조각이 남긴 「engineLost 만 되돌리기」가 남아 있으면 안 된다.
    expect(src).not.toContain('engineLost: cryptoEngineLostAfterToggle(enabled) }')
  })
})
