import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'fs'
import { join } from 'path'
import {
  openOrdersLeftNote,
  toastOpenOrdersLeft,
  SCHEDULED_CANCEL_ORDERS_LEFT_TITLE,
} from './openOrdersLeft'

/**
 * 토스트는 `window` 이벤트로 나간다 — 가짜를 세우지 않고 **실제로 나가는 것**을 듣는다.
 * (`orderFailToast.test.ts` 와 같은 꼴이다.)
 */
interface Detail { kind?: string; text: string; warning?: string | null }

let seen: Detail[] = []
const listen = (ev: Event) => { seen.push((ev as CustomEvent<Detail>).detail) }

beforeEach(() => { seen = []; window.addEventListener('alpha:toast', listen as EventListener) })
afterEach(() => { window.removeEventListener('alpha:toast', listen as EventListener) })

const NOTE = '전략은 취소됐지만 증권사에 낸 주문 2건이 아직 체결되지 않았습니다 — 예약 취소는 이미 낸 주문을 취소하지 않습니다. 증권사 앱에서 직접 취소해 주세요.'

describe('openOrdersLeftNote — 서버가 준 문장만 꺼낸다(여기서 지어내지 않는다)', () => {
  it('취소 응답의 open_orders_note 를 그대로 꺼낸다', () => {
    expect(openOrdersLeftNote({ id: 7, status: 'cancelled', open_orders_note: NOTE })).toBe(NOTE)
  })

  it('★옛 서버★ 칸이 아예 없으면 null — 「0건」으로도 「모른다」로도 바꿔 읽지 않는다', () => {
    expect(openOrdersLeftNote({ id: 7, status: 'cancelled' })).toBeNull()
  })

  it('할 말이 없는 회(null·빈 문자열·공백)도 null 이다', () => {
    expect(openOrdersLeftNote({ open_orders_note: null })).toBeNull()
    expect(openOrdersLeftNote({ open_orders_note: '' })).toBeNull()
    expect(openOrdersLeftNote({ open_orders_note: '   ' })).toBeNull()
  })

  it('문자열이 아닌 것·응답이 아닌 것은 null 이다', () => {
    expect(openOrdersLeftNote({ open_orders_note: 2 })).toBeNull()
    expect(openOrdersLeftNote(null)).toBeNull()
    expect(openOrdersLeftNote(undefined)).toBeNull()
    expect(openOrdersLeftNote('취소됨')).toBeNull()
  })
})

describe('toastOpenOrdersLeft — 남은 주문이 있을 때만, 그 한 줄을 «갈라» 띄운다', () => {
  it('제목은 「실패」가 아니다 — 취소 자체는 됐다. 서버 문장은 경고 칸으로 간다', () => {
    expect(toastOpenOrdersLeft({ status: 'cancelled', open_orders_note: NOTE })).toBe(true)

    expect(seen).toHaveLength(1)
    expect(seen[0].kind).toBe('warn')
    expect(seen[0].text).toBe(SCHEDULED_CANCEL_ORDERS_LEFT_TITLE)
    expect(seen[0].text).not.toContain('실패')
    // ★가장 중요한 한 줄이 본문에 섞이지 않는다★ (`Toast.tsx` 의 ⚠️ 블록)
    expect(seen[0].warning).toBe(NOTE)
  })

  it('★§178★ 할 말이 없으면 아무것도 안 띄우고 false — 부르는 쪽이 종전 성공 토스트를 띄운다', () => {
    expect(toastOpenOrdersLeft({ id: 7, status: 'cancelled' })).toBe(false)
    expect(seen).toEqual([])
  })
})

/**
 * ★[취소] 자리가 응답을 버리지 않는지 소스에서 센다★
 *
 * 왜 세는가(2026-09-14 실측, BACKLOG ㋐-2ᵃ⁵ᵃ′ᵃ¹ᵇ²ᵃ¹ᶜ¹): 서버가 `open_orders_note` 를
 * 주기 시작한 뒤에도 PC 의 세 자리(`ScheduledStrategyPanel`·`StrategyPanel`·
 * `StrategyRunList`)는 `await cancelScheduled(id)` 로 **반환값을 받지도 않았다.**
 * 전략은 껐는데 증권사에 실돈 지정가 주문이 살아 있는 것을 PC 고객만 몰랐다.
 * 취소 버튼이 하나 더 붙을 때 그 꼴을 그대로 베끼면 그 자리만 다시 조용해진다 —
 * 화면 테스트가 없는 자리라 소스에서 직접 센다.
 */
describe('cancelScheduled 를 부르면서 응답을 버리는 자리가 없다', () => {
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

  it('`await cancelScheduled(…)` 를 변수에 받지 않는 파일이 없다', () => {
    const offenders = sourceFiles(SRC)
      .filter((f) => /(^|[^=]\s)await cancelScheduled\(/m.test(readFileSync(f, 'utf-8')))
      .map((f) => f.slice(SRC.length + 1).split(String.fromCharCode(92)).join('/'))

    expect(offenders).toEqual([])
  })

  it('그 응답을 받는 세 자리는 전부 toastOpenOrdersLeft 한 벌을 쓴다', () => {
    const callers = sourceFiles(SRC).filter((f) => /await cancelScheduled\(/.test(readFileSync(f, 'utf-8')))
    expect(callers.length).toBeGreaterThanOrEqual(3)
    for (const f of callers) {
      expect(readFileSync(f, 'utf-8')).toContain('toastOpenOrdersLeft')
    }
  })
})
