import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'fs'
import { join } from 'path'
import { toastOrderFail } from './orderFailToast'
import { manualOrderFailText } from './manualOrderFailText'

/**
 * 토스트는 `window` 이벤트로 나간다 — 가짜를 세우지 않고 **실제로 나가는 것**을 듣는다.
 * (`Toast.tsx` 의 `ToastContainer` 가 이 이벤트를 받아 그린다.)
 */
interface Detail { kind?: string; text: string; warning?: string | null }

let seen: Detail[] = []
const listen = (ev: Event) => { seen.push((ev as CustomEvent<Detail>).detail) }

beforeEach(() => { seen = []; window.addEventListener('alpha:toast', listen as EventListener) })
afterEach(() => { window.removeEventListener('alpha:toast', listen as EventListener) })

describe('toastOrderFail — 접수됐는지 «모르는» 회에만 한 줄을 갈라 강조한다', () => {
  it('취소 타임아웃 — 「목록을 먼저 확인하라」가 본문에서 빠져 경고로 실린다', () => {
    toastOrderFail(manualOrderFailText({ kind: 'cancel', result: null, error: new Error('브리지가 5초 안에 응답하지 않았습니다') }))

    expect(seen).toHaveLength(1)
    expect(seen[0].kind).toBe('error')
    expect(seen[0].warning).toBe('「미체결」 표에 그 주문이 남아 있는지 먼저 확인해주세요(이미 취소됐을 수 있습니다)')
    expect(seen[0].text).not.toContain('먼저 확인해주세요')
    expect(seen[0].text).toContain('취소가 접수됐는지 알 수 없습니다')
  })

  it('정정 타임아웃 — 같은 모양이다', () => {
    toastOrderFail(manualOrderFailText({ kind: 'modify', result: null, error: new Error('브리지가 5초 안에 응답하지 않았습니다') }))

    expect(seen[0].warning).toBe('「미체결」 표에서 주문가가 바뀌었는지 먼저 확인해주세요(이미 정정됐을 수 있습니다)')
    expect(seen[0].text).not.toContain('먼저 확인해주세요')
  })

  it('글자는 하나도 사라지지 않는다 — 자리만 갈린다', () => {
    const msg = manualOrderFailText({ kind: 'cancel', result: null, error: new Error('응답하지 않았습니다') })
    toastOrderFail(msg)
    expect(`${seen[0].text} ${seen[0].warning}`.replace(/\s+/g, '')).toBe(msg.replace(/\s+/g, ''))
  })

  it('★§178★ 키움이 분명히 거절한 회에는 아무것도 강조하지 않는다', () => {
    const msg = manualOrderFailText({ kind: 'cancel', result: { ok: false, result: -308 } })
    toastOrderFail(msg)
    expect(seen[0].warning).toBeNull()
    expect(seen[0].text).toBe(msg)
  })

  /**
   * ★2026-09-24 · 조각 ᵈʳᵛ-a³ᵃ★ 종전 이 시험의 이름은 「결과가 없는 것이 **확실한** 회」였다.
   * 실측이 그 전제를 뒤집었다 — Chromium 은 「브리지가 받은 뒤 끊긴 회」도 같은
   * `Failed to fetch` 로 준다. 그래서 이제 이 갈래도 «모름»이고, 확인 한 줄이 강조된다.
   */
  it('브리지와 연결이 끊긴 회는 «모름»이라 확인 한 줄을 강조한다', () => {
    const msg = manualOrderFailText({ kind: 'modify', result: null, error: new Error('Failed to fetch') })
    toastOrderFail(msg)
    expect(seen[0].warning).toContain('먼저 확인해주세요')
    expect(`${seen[0].text} ${seen[0].warning}`.replace(/\s+/g, '')).toBe(msg.replace(/\s+/g, ''))
  })
})

/**
 * ★2026-09-09 — 조각 ⓐ-3ᵖ³⁸ᵈ³ˣ¹ᶜ⁵ᵉ⁗¹★ 같은 위험이 `StrategyPanel` 의 세 버튼
 * (수동 매수·분할매도·강제손절)에도 있었는데 거기만 `toastError` 로 통짜였다.
 * 그 셋은 「다시 누르기 전에 …」 꼴이라 판정(`orderResultParts`)은 이미 갈라
 * 주는데, 실어 나르는 자리가 안 갈랐다 — 그래서 아무것도 강조되지 않았다.
 */
describe('toastOrderFail — 수동 매수·분할매도·강제손절도 같은 벌로 갈린다', () => {
  const cases: Array<{ kind: 'buy' | 'half' | 'all'; where: string }> = [
    { kind: 'buy', where: '「미체결」 표와 「체결」 표' },
    { kind: 'half', where: '「미체결」 표와 「체결」 표' },
    { kind: 'all', where: '「미체결」 표와 「체결」 표' },
  ]

  for (const c of cases) {
    it(`${c.kind} 타임아웃 — 「다시 누르기 전에 …」가 본문에서 빠져 경고로 실린다`, () => {
      const msg = manualOrderFailText({ kind: c.kind, result: null, error: new Error('브리지가 5초 안에 응답하지 않았습니다') })
      toastOrderFail(msg)

      expect(seen).toHaveLength(1)
      expect(seen[0].kind).toBe('error')
      expect(seen[0].warning).toBe(`다시 누르기 전에 ${c.where}를 먼저 확인해주세요(이중 주문이 될 수 있습니다)`)
      expect(seen[0].text).not.toContain('다시 누르기 전에')
      expect(seen[0].text).toContain('실패인지 접수인지 알 수 없습니다')
      // ★글자는 하나도 안 사라진다★ 자리만 갈린다.
      expect(`${seen[0].text} ${seen[0].warning}`.replace(/\s+/g, '')).toBe(msg.replace(/\s+/g, ''))
    })
  }

  it('★§178★ 키움이 분명히 거절한 회에는 세 자리 모두 종전과 글자 하나 다르지 않다', () => {
    for (const c of cases) {
      seen = []
      const msg = manualOrderFailText({ kind: c.kind, result: { ok: false, result: -308 } })
      toastOrderFail(msg)
      expect(seen[0].warning).toBeNull()
      expect(seen[0].text).toBe(msg)
    }
  })
})

/**
 * 실패 문구를 **토스트로** 띄우는 자리는 전부 이 한 벌을 거쳐야 한다.
 *
 * ★왜 세는가★ 새 주문 버튼이 늘 때마다 `toastError(manualOrderFailText(…))` 를
 * 그대로 베껴 쓰기 쉽다. 그러면 그 자리만 조용히 「다시 누르기 전에 …」를 본문에
 * 묻어 두고, 고객은 그 줄을 못 읽은 채 버튼을 한 번 더 누른다(실자금 이중주문).
 * 화면 테스트가 없는 자리라 소스에서 직접 센다(`noElectronPrompt.test.ts` 와 같은 꼴).
 *
 * ★`setMsg(manualOrderFailText(…))` 는 대상이 아니다★ `QuickActions` 는 토스트가
 * 아니라 제 상자에 그리고, 일괄 매도는 종목별 오류를 한 문자열로 이어 붙여
 * (`errors.push`) 한 줄만 떼는 이 판정을 그대로 못 쓴다 — 별 조각이다.
 */
describe('실패 문구를 토스트로 띄우는 자리에 통짜 toastError 가 남아 있지 않다', () => {
  const SRC = join(__dirname, '..')

  function sourceFiles(dir: string): string[] {
    const out: string[] = []
    for (const name of readdirSync(dir)) {
      const full = join(dir, name)
      if (statSync(full).isDirectory()) { out.push(...sourceFiles(full)); continue }
      if (!/\.tsx?$/.test(name)) continue
      if (/\.test\.tsx?$/.test(name)) continue // 테스트 자신은 센 대상이 아니다
      out.push(full)
    }
    return out
  }

  it('toastError(manualOrderFailText(…)) 를 쓰는 파일이 없다', () => {
    const offenders = sourceFiles(SRC)
      .filter((f) => /toastError\(\s*manualOrderFailText\(/.test(readFileSync(f, 'utf-8')))
      .map((f) => f.slice(SRC.length + 1).split(String.fromCharCode(92)).join('/'))

    expect(offenders).toEqual([])
  })
})
