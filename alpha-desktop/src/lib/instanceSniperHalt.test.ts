import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { SNIPER_SCREEN_NAME, sniperOf, sniperStillRunning, sniperText } from './instanceSniperHalt'

// 계좌를 멈출 때 코인 봇에게 무슨 일이 있었는지를 «사실만» 말하는지 못박는다.
// (2026-09-06 조각 ⓠ-1ᵖ″ — 예전에는 화면이 이 칸을 한 곳도 읽지 않았다.)
describe('sniperText', () => {
  it('서버가 봇 얘기를 안 하면 아무 말도 하지 않는다(옛 서버)', () => {
    expect(sniperText({})).toBe('')
    expect(sniperText(undefined)).toBe('')
    expect(sniperText({ sniper: null })).toBe('')
    expect(sniperText({ sniper: 'stopped' })).toBe('')
    expect(sniperText({ sniper: ['BTCUSDT'] })).toBe('')
  })

  it('이 계좌에 뜬 봇이 없었으면 멈췄다고도 돈다고도 하지 않는다', () => {
    const t = sniperText({
      sniper: { checked: true, was_running: false, stopped: false, still_running: false, open_positions: [] },
    })
    expect(t).toBe('')
  })

  it('봇을 세웠으면 «자동으로 다시 켜지지 않는다» 까지 말한다', () => {
    const t = sniperText({
      sniper: { checked: true, was_running: true, stopped: true, still_running: false, open_positions: [] },
    })
    expect(t).toContain('함께 멈췄습니다')
    expect(t).toContain('자동으로 켜지지 않으니')
  })

  it('★거래소에 남은 포지션은 반드시 말한다 — 멈춤은 청산이 아니다★', () => {
    const t = sniperText({
      sniper: { checked: true, was_running: true, stopped: true, still_running: false, open_positions: ['BTCUSDT', 'ETHUSDT'] },
    })
    expect(t).toContain('포지션 2건')
    expect(t).toContain('BTCUSDT, ETHUSDT')
    expect(t).toContain('청산하지 않았습니다')
  })

  it('포지션이 많으면 앞 3건만 적고 나머지는 건수로 센다', () => {
    const t = sniperText({
      sniper: { checked: true, stopped: true, open_positions: ['A', 'B', 'C', 'D', 'E'] },
    })
    expect(t).toContain('포지션 5건')
    expect(t).toContain('(A, B, C 외 2건)')
  })

  it('심볼이 아닌 값은 세지도 적지도 않는다', () => {
    expect(sniperText({ sniper: { checked: true, stopped: true, open_positions: [1, null, '  ', {}] } }))
      .not.toContain('포지션')
    const t = sniperText({ sniper: { checked: true, stopped: true, open_positions: [' BTCUSDT ', 7] } })
    expect(t).toContain('포지션 1건이 그대로 남아 있습니다(BTCUSDT)')
  })

  it('아직 도는 갈래는 «멈췄다» 고 하지 않고 남은 포지션을 보탠다', () => {
    const t = sniperText({
      sniper: { checked: true, was_running: true, stopped: false, still_running: true, open_positions: ['BTCUSDT'] },
    })
    expect(t).not.toContain('함께 멈췄습니다')
    expect(t).toContain('포지션 1건')
  })

  // ── ★봇만 못 멈춘 회에 화면이 침묵했다(2026-09-25 · 조각 `ᵈʳᵛ-h⁴ᵐ⁶¹ˢⁿ`)★ ────────
  // `stop_instance` 는 엔진과 봇을 따로 재고, 엔진이 멈추면 `status:'stopped'` 를 낸다.
  // 그 회에 「봇이 아직 돈다」를 말하는 곳은 **여기뿐**이다(라우트 `reason` 은 엔진 것이다).
  it('★계좌는 멈췄는데 봇만 도는 회에 그 사실을 반드시 말한다 — 실자금이 계속 움직인다★', () => {
    const t = sniperText({
      sniper: { checked: true, was_running: true, stopped: false, still_running: true, open_positions: [] },
    })
    expect(t).toContain('멈추지 않았습니다')
    expect(t).toContain('계속 주문이 나갈 수 있습니다')
    expect(t).toContain('[정지] 를 눌러 직접 멈춰 주세요')
  })

  it('호출부가 이미 그 말을 앞세운 회(`stop_failed`)에는 겹쳐 말하지 않는다', () => {
    const t = sniperText(
      { sniper: { checked: true, was_running: true, stopped: false, still_running: true } },
      { ledWithStillRunning: true },
    )
    expect(t).not.toContain('계속 주문이 나갈 수 있습니다')
    expect(t).toContain('[정지] 를 눌러 직접 멈춰 주세요')
  })

  it('아직 도는 회의 포지션을 «그대로 남았다» 고 하지 않는다 — 더 늘 수 있다', () => {
    const t = sniperText({
      sniper: { checked: true, still_running: true, open_positions: ['BTCUSDT'] },
    })
    expect(t).toContain('포지션 1건이 남아 있습니다(BTCUSDT)')
    expect(t).toContain('더 늘거나 바뀔 수 있습니다')
    expect(t).not.toContain('멈추기만 했을 뿐')
  })

  // ── ★서버가 실은 사유를 버리지 않는다★ ──────────────────────────────────────
  // `halt_sniper_for_instance` 는 `error` 에 실패 사유를 담는데, 종전에는 PC·폰 어느
  // 화면도 그 칸을 읽지 않았다(선언만 해 두고 grep 0건).
  it('못 멈춘 사유(`error`)를 그대로 싣는다 — 아직 도는 회', () => {
    const t = sniperText({
      sniper: { checked: true, was_running: true, still_running: true, error: 'ccxt close timeout' },
    })
    expect(t).toContain('(사유: ccxt close timeout)')
  })

  it('레지스트리를 못 본 사유도 싣는다', () => {
    expect(sniperText({ sniper: { checked: false, error: 'sniper_registry 로드 실패: X' } }))
      .toContain('(사유: sniper_registry 로드 실패: X)')
  })

  it('멈추기는 했는데 오류가 있었으면 그것도 말한다 — 성공 문구로 덮지 않는다', () => {
    const t = sniperText({
      sniper: { checked: true, was_running: true, stopped: true, still_running: false, error: 'cleanup 실패' },
    })
    expect(t).toContain('함께 멈췄습니다')
    expect(t).toContain('정지 과정에서 오류가 있었습니다 (사유: cleanup 실패)')
  })

  it('봇이 떠 있지도 않았는데 예외가 났으면 침묵하지 않는다', () => {
    const t = sniperText({
      sniper: { checked: true, was_running: false, stopped: false, still_running: false, error: 'stop() 실패' },
    })
    expect(t).toContain('멈추는 중 오류가 있었습니다 (사유: stop() 실패)')
  })

  it('사유 칸이 빈 문자열·문자열이 아니면 없는 말을 만들지 않는다(§178)', () => {
    for (const bad of ['', '   ', 0, null, {}, ['x']]) {
      const t = sniperText({
        sniper: { checked: true, was_running: false, stopped: false, still_running: false, error: bad },
      })
      expect(t).toBe('')
    }
  })

  it('레지스트리를 못 봤으면 «확인하지 못했다» 고 한다(§178)', () => {
    const t = sniperText({ sniper: { checked: false, error: 'import 실패' } })
    expect(t).toContain('확인하지 못했습니다')
    expect(t).not.toContain('함께 멈췄습니다')
  })
})

describe('sniperStillRunning / sniperOf', () => {
  it('서버가 «그렇다» 고 할 때만 true — 모르면 true 라고 하지 않는다', () => {
    expect(sniperStillRunning({ sniper: { still_running: true } })).toBe(true)
    expect(sniperStillRunning({ sniper: { still_running: 'true' } })).toBe(false)
    expect(sniperStillRunning({ sniper: {} })).toBe(false)
    expect(sniperStillRunning({})).toBe(false)
    expect(sniperStillRunning(undefined)).toBe(false)
  })

  it('배열·문자열·null 은 봇 정보로 읽지 않는다', () => {
    expect(sniperOf({ sniper: [] })).toBeNull()
    expect(sniperOf({ sniper: null })).toBeNull()
    expect(sniperOf({ sniper: 1 })).toBeNull()
    expect(sniperOf({ sniper: { checked: true } })).toEqual({ checked: true })
  })
})

// ── 가리키는 이름이 «화면에 실재하는가» ──────────────────────────────────────
// ★2026-09-20 — 여기 적힌 이름이 PC 어디에도 없었다★ 종전 문구는 「스나이퍼 화면에서
//   직접 확인해 주세요」·「실시간매매 화면의 스나이퍼」였는데, PC 에 렌더되는 글자는
//   「WILD_SNIPER」와 탭 이름뿐이다. 고객은 안내대로 「스나이퍼」를 찾다가 그 자리를
//   못 찾았다.
// ★2026-09-23 — 그때 «고른 탭» 이 틀려 있었다★ 위 회차는 「실시간매매」를 띄어 쓰는
//   것까지만 쟀고 그 탭이 맞는 탭인지는 안 쟀다. `WildSniperPanel` 은
//   `mainTab === 'sniper'` 안에서만 그려진다 — 「실시간 매매」 탭에는 0곳이다.
//   그래서 이 시험은 이름 글자뿐 아니라 **그 패널이 그 탭 안에서 그려지는가** 까지 잰다.
describe('SNIPER_SCREEN_NAME — PC 화면에 실재하는 이름만 짚는다', () => {
  const ROOT = resolve(__dirname, '..')
  const read = (p: string) => readFileSync(resolve(ROOT, p), 'utf-8')

  it('「WILD_SNIPER」는 그 패널에 실제로 그려진다', () => {
    expect(read('components/trading/WildSniperPanel.tsx')).toContain('>WILD_SNIPER<')
  })

  it('가리킨 탭 이름이 `MAIN_TABS` 에 그려지는 글자다', () => {
    expect(read('screens/TradingScreen.tsx')).toContain("label: 'SNIPER 시그널'")
    expect(SNIPER_SCREEN_NAME).toContain('SNIPER 시그널')
  })

  // ★이 시험이 이 회차의 핵심이다★ 이름이 실재해도 «그 탭에 그 패널이 없으면» 고객은
  //   가서 못 찾는다(`ᵈʳᵛ-o¹ᵇ⁵` 가 폰에서 배운 그 걸개).
  it('그 패널은 가리킨 탭(`sniper`) 안에서만 그려진다 — 「실시간 매매」 탭에는 0곳이다', () => {
    const screen = read('screens/TradingScreen.tsx')
    // 렌더는 한 곳뿐이고, 그 앞의 가장 가까운 탭 게이트가 `sniper` 다.
    const uses = screen.split('<WildSniperPanel').length - 1
    expect(uses).toBe(1)
    const before = screen.split('<WildSniperPanel')[0]
    const lastGate = before.lastIndexOf("mainTab === '")
    expect(before.slice(lastGate, lastGate + 24)).toContain("mainTab === 'sniper'")
    // 「실시간 매매」 탭 블록(trading 게이트 ~ 다음 게이트) 안에는 그 패널이 없다.
    const tradingStart = screen.indexOf("mainTab === 'trading'")
    const tradingEnd = screen.indexOf("mainTab === '", tradingStart + 10)
    expect(screen.slice(tradingStart, tradingEnd)).not.toContain('WildSniperPanel')
  })

  it('안내문이 화면에 없는 이름(「스나이퍼」·옛 탭)을 다시 쓰지 않는다', () => {
    expect(SNIPER_SCREEN_NAME).toContain('WILD_SNIPER')
    expect(SNIPER_SCREEN_NAME).not.toContain('실시간')
    for (const t of [
      sniperText({ sniper: { checked: false } }),
      sniperText({ sniper: { checked: true, stopped: true, open_positions: [] } }),
    ]) {
      expect(t).toContain('「WILD_SNIPER」')
      expect(t).toContain('「SNIPER 시그널」 탭')
      expect(t).not.toContain('스나이퍼')
      expect(t).not.toContain('실시간')
    }
  })
})
