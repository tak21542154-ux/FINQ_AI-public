// 조각 `ᵈʳᵛ-ᵉˣᵉᶜʳˢⁿ` — 체결내역(`/executions`)을 못 읽은 회에 **그 사정**을 말하는가.
//
// ★무엇이 틀렸었나★ `useBridgePortfolio` 는 한 틱에 두 라우트를 두드린다
// (`/balance`·`/executions`) 면서 사유 칸은 `balanceUnloadedReason` **하나**였다.
// 체결내역 쪽은 `catch {}` 와 **없는 else** 가 사정을 통째로 버려, 수익현황·체결·
// 미체결 세 자리가 늘 「… 키움 브리지 연결을 확인해주세요」만 했다 — 브리지가 이미
// **실행 중**인데 키움 로그인만 안 된 회에도 그랬다(그 회의 할 일은 로그인이다).
import { describe, it, expect } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import {
  profitSummaryState, executionsUnloadedNote, EXECUTIONS_UNLOADED_NOTE,
} from './profitSummaryState'
import { orderListState } from './orderListState'
import { balanceUnloadedActionNote } from './balanceSummaryState'

const read = (p: string) => fs.readFileSync(path.join(__dirname, p), 'utf-8')

describe('사정을 아는 회에는 그 사정을 말한다', () => {
  it('브리지 미실행 — 프로그램을 켜라고 말한다', () => {
    const n = executionsUnloadedNote('bridge_down')
    expect(n).toContain('체결내역을 아직 읽지 못했습니다')
    expect(n).toBe(`체결내역을 아직 읽지 못했습니다 — ${balanceUnloadedActionNote('bridge_down')}`)
    expect(n).toContain('실행 중인지 확인')
  })

  it('★키움 미로그인 — 연결을 확인하라고 말하지 않는다(브리지는 떠 있다)★', () => {
    const n = executionsUnloadedNote('not_connected')
    expect(n).toContain('브리지 창에서 로그인')
    // 종전 문장(연결 확인)이 이 회에 서면 그것이 틀린 안내다.
    expect(n).not.toBe(EXECUTIONS_UNLOADED_NOTE)
    expect(n).not.toContain('브리지 연결을 확인')
  })

  it('두 사정이 서로 다른 글자다 — 한 마디로 뭉개지 않는다', () => {
    expect(executionsUnloadedNote('bridge_down')).not.toBe(executionsUnloadedNote('not_connected'))
  })

  it('사정을 모르는 회는 종전 문장과 한 글자도 다르지 않다', () => {
    expect(executionsUnloadedNote(null)).toBe(EXECUTIONS_UNLOADED_NOTE)
  })
})

describe('세 자리가 같은 한 벌을 쓴다', () => {
  it('수익현황 타일', () => {
    const s = profitSummaryState({ loaded: false, orderCount: 0, unloadedReason: 'not_connected' })
    expect(s.kind).toBe('unloaded')
    expect(s.showStats).toBe(false)
    expect(s.note).toBe(executionsUnloadedNote('not_connected'))
  })

  it('체결 탭 · 미체결 탭', () => {
    for (const tab of ['filled', 'pending'] as const) {
      const s = orderListState({
        tab, loaded: false, orderCount: 0, visibleCount: 0, unloadedReason: 'bridge_down',
      })
      expect(s.kind).toBe('unloaded')
      expect(s.note).toBe(executionsUnloadedNote('bridge_down'))
      // 못 읽은 회에는 「무엇을 재었는가」 범위를 붙이지 않는다(종전 규칙 그대로).
      expect(s.scopeNote).toBeNull()
    }
  })

  it('사정 인자를 안 넘긴 자리는 종전과 똑같이 움직인다', () => {
    expect(profitSummaryState({ loaded: false, orderCount: 0 }).note).toBe(EXECUTIONS_UNLOADED_NOTE)
    expect(orderListState({ tab: 'filled', loaded: false, orderCount: 0, visibleCount: 0 }).note)
      .toBe(EXECUTIONS_UNLOADED_NOTE)
  })

  it('★읽은 회에는 사정을 적지 않는다★ — 철 지난 사유가 남지 않는다', () => {
    const s = profitSummaryState({ loaded: true, orderCount: 0, unloadedReason: 'bridge_down' })
    expect(s.kind).toBe('empty')
    expect(s.note).not.toContain('브리지')
    // 체결이 실제로 들어와 있으면 사정이 뭐든 그린다(플래그보다 데이터가 우선).
    expect(profitSummaryState({ loaded: false, orderCount: 3, unloadedReason: 'bridge_down' }).kind)
      .toBe('ready')
  })
})

describe('사정이 ⟪어디서⟫ 오는가 — 소스로 센다', () => {
  const hook = read('../hooks/useBridgePortfolio.ts')

  it('체결내역 폴링이 더 이상 사유를 버리지 않는다', () => {
    // 종전의 `} catch {}` 한 줄이 사라졌는가.
    expect(hook).not.toMatch(/setOrdersHasMore\([^)]*\)\s*\n\s*\}\s*\n\s*\}\s*catch\s*\{\}/)
    expect(hook).toContain("setExecutionsUnloadedReason('bridge_down')")
    expect(hook).toContain("setExecutionsUnloadedReason('not_connected')")
  })

  it('★잔고의 사유 칸과 ⟪따로⟫ 쥔다 — 남의 사유를 적지 않는다★', () => {
    // 같은 틱에 두 라우트를 두드리므로 사유 칸도 둘이어야 한다.
    expect(hook).toContain('setBalanceUnloadedReason')
    expect(hook).toContain('setExecutionsUnloadedReason')
    const panel = read('../components/trading/PortfolioPanel.tsx')
    // 세 자리 모두 체결내역 쪽 칸을 넘긴다(잔고 쪽 칸이 아니다).
    expect(panel.match(/unloadedReason: executionsUnloadedReason/g)?.length).toBe(3)
    expect(panel).not.toContain('unloadedReason: balanceUnloadedReason,\n    orderCount')
  })

  it('브릿지 소스가 그 두 사정을 실제로 구분해 준다', () => {
    const bridge = fs.readFileSync(
      path.join(__dirname, '../../../broker_bridge/bridge_server.py'), 'utf-8')
    // `/executions` 는 키움 미로그인 회를 `ok:false`+`not connected` 로 알려 준다.
    expect(bridge).toMatch(/p == "\/executions":\s*\n\s*if not connected: return self\._j\(\{"ok": False, "error": "not connected"\}\)/)
    // 그리고 `ok:true` 회는 **항상** 배열을 싣는다 — 빈 배열은 정말 0건이다.
    expect(bridge).toContain('"executions": _cache.get("executions", [])')
  })
})

describe('컴플라이언스 · 실자금', () => {
  it('금지표현이 0건이다', () => {
    const texts = [
      executionsUnloadedNote(null),
      executionsUnloadedNote('bridge_down'),
      executionsUnloadedNote('not_connected'),
    ].join(' ')
    for (const w of ['자동매매', '수익보장', '원금', '투자자문', '일임', '추천', '안전', '공증']) {
      expect(texts).not.toContain(w)
    }
  })

  it('실자금 주문 경로를 한 줄도 건드리지 않았다', () => {
    const hook = read('../hooks/useBridgePortfolio.ts')
    expect(hook).not.toContain('_LIVE_ORDER_ENABLED')
    expect(hook).not.toContain('/order')
  })
})
