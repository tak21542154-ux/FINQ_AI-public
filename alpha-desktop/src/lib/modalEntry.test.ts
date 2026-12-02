import { describe, expect, it, vi } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'fs'
import { join, resolve } from 'path'
import {
  MODAL_ENTRY_EXEMPT,
  modalMounts,
  modalsWithoutEntry,
  openerCount,
  setterName,
} from './modalEntry'

// 이 파일의 시험 하나는 `src/` 트리를 통째로 읽어 한 덩이로 잇는다 — 폰의 같은 부류
// 걸개(`screenEntry.test.ts`)와 같은 이유로 문턱을 넉넉히 준다(전역은 안 건드린다).
vi.setConfig({ testTimeout: 60000 })

const ROOT = resolve(__dirname, '..')

/** `src/` 아래 모든 소스를 한 덩이로 잇는다. 시험 파일은 뺀다 — 시험이 문이 될 수는 없다. */
function allSource(): string {
  const parts: string[] = []
  const walk = (dir: string) => {
    for (const e of readdirSync(dir)) {
      const p = join(dir, e)
      if (statSync(p).isDirectory()) walk(p)
      else if (/\.tsx?$/.test(e) && !/\.test\.tsx?$/.test(e)) parts.push(readFileSync(p, 'utf-8'))
    }
  }
  walk(ROOT)
  return parts.join('\n')
}

describe('modalMounts', () => {
  it('`{깃발 && <무엇Modal` 을 집는다', () => {
    expect(modalMounts(`{showLayoutModal && <LayoutModal />}`)).toEqual([
      { modal: 'LayoutModal', flag: 'showLayoutModal' },
    ])
  })

  it('깃발과 모달 사이에 조건이 더 끼어도 집는다 — 맨 앞 식별자가 깃발이다', () => {
    expect(modalMounts(`{aiOpen && stock && (\n  <AIStockAnalysisModal code={stock.code} />\n)}`)).toEqual([
      { modal: 'AIStockAnalysisModal', flag: 'aiOpen' },
    ])
  })

  it('같은 모달을 두 자리에서 달아도 한 쌍으로 센다', () => {
    const src = `{showPaymentModal && <PaymentModal />}\n{showPaymentModal && <PaymentModal />}`
    expect(modalMounts(src)).toHaveLength(1)
  })

  it('모달이 아닌 컴포넌트는 안 집는다 — 이 걸개는 모달만 잰다', () => {
    expect(modalMounts(`{open && <SomePanel />}`)).toEqual([])
  })

  it('주석 속 마운트는 화면이 아니다 — 세면 「문 없는 모달」을 지어낸다', () => {
    expect(modalMounts(`// {showOld && <OldModal />}`)).toEqual([])
    expect(modalMounts(`/* {showOld && <OldModal />} */`)).toEqual([])
  })
})

describe('openerCount', () => {
  it('`false`·`null`·`undefined` 로 닫는 자리는 문이 아니다', () => {
    const corpus = `
      onClose={() => setShowBacktestModal(false)}
      setShowBacktestModal(null)
      setShowBacktestModal(undefined)
    `
    expect(openerCount('showBacktestModal', corpus)).toBe(0)
  })

  it('`true` 로 여는 자리는 문이다', () => {
    expect(openerCount('showBacktestModal', `onClick={() => setShowBacktestModal(true)}`)).toBe(1)
  })

  it('객체를 넘겨 여는 자리도 문이다 — 깃발이 꼭 boolean 은 아니다', () => {
    // `RegisterConfirmModal` 이 실제로 이 꼴이다: `setConfirmItem(it)` 이 문이고
    // `setConfirmItem(null)` 이 닫는 자리다. `true` 만 세면 멀쩡한 문이 0건이 된다.
    const corpus = `setConfirmItem(it)\nsetConfirmItem(null)`
    expect(openerCount('confirmItem', corpus)).toBe(1)
  })

  it('★주석에 적어 둔 setter 는 문이 아니다★ — 이 걸개를 만들며 실제로 당한 자리다', () => {
    const corpus = `
      // 종전에는 setShowBacktestModal(true) 가 없었다
      /* setShowBacktestModal(true) 를 부르는 자리가 0건이었다 */
      onClose={() => setShowBacktestModal(false)}
    `
    expect(openerCount('showBacktestModal', corpus)).toBe(0)
  })

  it('setter 이름은 깃발 앞글자만 올린다', () => {
    expect(setterName('showBacktestModal')).toBe('setShowBacktestModal')
    expect(setterName('aiOpen')).toBe('setAiOpen')
  })
})

describe('modalsWithoutEntry', () => {
  it('닫는 자리만 있고 여는 자리가 없으면 잡는다 — 이 걸개가 잡으려는 바로 그 꼴', () => {
    const mount = `{showBacktestModal && <BacktestModal />}`
    const corpus = `${mount}\nonClick={() => setShowBacktestModal(false)}`
    expect(modalsWithoutEntry(mount, corpus)).toEqual(['BacktestModal'])
  })

  it('여는 자리가 하나라도 있으면 안 잡는다', () => {
    const mount = `{showBacktestModal && <BacktestModal />}`
    const corpus = `${mount}\nonClick={() => setShowBacktestModal(true)}`
    expect(modalsWithoutEntry(mount, corpus)).toEqual([])
  })

  it('면제 목록에 있으면 빼준다', () => {
    const mount = `{showX && <XModal />}`
    try {
      MODAL_ENTRY_EXEMPT.XModal = '시험용'
      expect(modalsWithoutEntry(mount, mount)).toEqual([])
    } finally {
      delete MODAL_ENTRY_EXEMPT.XModal
    }
  })
})

describe('PC 전수 — 달아 놓고 여는 자리가 없는 모달', () => {
  it('0건이어야 한다', () => {
    const corpus = allSource()
    expect(modalsWithoutEntry(corpus, corpus)).toEqual([])
  })

  it('★면제 목록은 비어 있어야 한다★ 여기 넣는 순간 그 화면은 아무도 안 재는 자리가 된다', () => {
    expect(Object.keys(MODAL_ENTRY_EXEMPT)).toEqual([])
  })

  it('`BacktestModal` 의 문이 실제로 살아 있다 — 이 걸개가 태어난 이유다', () => {
    const corpus = allSource()
    expect(openerCount('showBacktestModal', corpus)).toBeGreaterThan(0)
  })
})
