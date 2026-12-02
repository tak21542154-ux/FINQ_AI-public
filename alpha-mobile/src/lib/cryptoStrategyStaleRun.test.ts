import { describe, it, expect } from 'vitest'
import { cryptoEngineLostAfterToggle, cryptoStrategyStaleRun, CRYPTO_STALE_RUN_MARK } from './cryptoStrategyStaleRun'

describe('cryptoStrategyStaleRun', () => {
  it('켜 뒀는데 러너가 확실히 사라졌으면 ⛔ 와 사유를 준다', () => {
    const n = cryptoStrategyStaleRun(true, true)
    expect(n).not.toBeNull()
    expect(n!.mark).toBe(CRYPTO_STALE_RUN_MARK)
    expect(n!.text).toContain('돌고 있지 않습니다')
    // 「기다리면 되는 줄」 오해를 막는 문장이 반드시 들어 있어야 한다.
    expect(n!.text).toContain('기다려도 주문이 나가지 않습니다')
    // 버튼이 「실행중」이라고 말하면 안 된다 — 그게 이 조각이 고치는 거짓말이다.
    expect(n!.buttonLabel).not.toContain('실행중')
  })

  it('★반대쪽 거짓말 금지★ 사라졌다고 증명 안 된 전략에는 아무 말도 안 붙인다', () => {
    // 워커가 둘이라 이 워커에 러너가 안 보일 뿐인 경우가 여기로 온다.
    expect(cryptoStrategyStaleRun(true, false)).toBeNull()
  })

  it('꺼 둔 전략은 어긋난 것이 아니다', () => {
    expect(cryptoStrategyStaleRun(false, false)).toBeNull()
    expect(cryptoStrategyStaleRun(false, true)).toBeNull()
  })

  it('§178 — 서버가 그 칸을 안 주면(null) 「멈췄다」고 단정하지 않는다', () => {
    expect(cryptoStrategyStaleRun(true, null)).toBeNull()
    expect(cryptoStrategyStaleRun(false, null)).toBeNull()
  })
})

// ─────────────────────────────────────────────────────────────────────────────
// cryptoEngineLostAfterToggle — 토글 성공 «직후» 그 줄의 engineLost
// (BACKLOG ⓐ-2ᵐᵒᵇ²ᵇ¹ᵃ¹″ᵃ³ᵃ¹ᵃ¹ᵃ²ᵇ¹ᵇ³ᵇ¹ᵃ)
// ─────────────────────────────────────────────────────────────────────────────

describe('cryptoEngineLostAfterToggle', () => {
  it('★이 조각이 고치는 고리★ 안내가 시킨 [중지]→[시작] 을 마치면 ⛔ 가 사라진다', () => {
    // 재시작으로 러너가 사라진 줄 — 카드는 ⛔ 를 켜고 있다.
    let enabled = true
    let engineLost: boolean | null = true
    expect(cryptoStrategyStaleRun(enabled, engineLost)).not.toBeNull()

    // ① 안내대로 [멈춰 있음] 을 눌러 중지한다.
    engineLost = cryptoEngineLostAfterToggle(enabled)
    enabled = !enabled
    expect(cryptoStrategyStaleRun(enabled, engineLost)).toBeNull()

    // ② 다시 눌러 시작한다 — 여기서 종전에는 옛 `true` 가 남아 ⛔ 가 «되살아났다».
    engineLost = cryptoEngineLostAfterToggle(enabled)
    enabled = !enabled
    expect(enabled).toBe(true)
    expect(cryptoStrategyStaleRun(enabled, engineLost)).toBeNull()
  })

  it('[시작] 이 성공한 회차는 «증명된» false — started_at 이 지금이라 어느 워커도 lost 로 안 센다', () => {
    expect(cryptoEngineLostAfterToggle(false)).toBe(false)
  })

  it('§178 — [중지] 쪽은 잰 것이 없으므로 「모름」(null)으로 되돌린다', () => {
    expect(cryptoEngineLostAfterToggle(true)).toBeNull()
    // 「모름」이면 판정은 어느 쪽으로도 단정하지 않는다.
    expect(cryptoStrategyStaleRun(true, cryptoEngineLostAfterToggle(true))).toBeNull()
  })

  it('화면이 이 한 벌을 실제로 부른다 — 옛 값을 그대로 들고 가지 않는다', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const fs = require('fs') as typeof import('fs')
    const path = require('path') as typeof import('path')
    const src = fs.readFileSync(
      path.join(__dirname, '..', '..', 'app', '(tabs)', 'crypto-home.tsx'),
      'utf8',
    )
    expect(src).toContain('cryptoEngineLostAfterToggle(enabled)')
    // 종전의 「enabled 만 뒤집기」가 남아 있으면 안 된다.
    expect(src).not.toContain('{ ...s, enabled: !s.enabled }')
  })
})
