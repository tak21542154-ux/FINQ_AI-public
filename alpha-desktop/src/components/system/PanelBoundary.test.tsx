import { describe, it, expect, vi, afterEach } from 'vitest'
import React from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { act } from 'react-dom/test-utils'
import PanelBoundary from './PanelBoundary'
import { createRecentErrorLog } from '../../lib/recentErrors'

/**
 * ★렌더 단위 시험은 직접 인스턴스를 세워 본다★ `AppErrorBoundary.test.tsx` 와 같은
 * 자리의 시험(`getDerivedStateFromError`·`componentDidCatch`·`render()` 를 마운트 없이
 * 직접 부른다)은 그대로 아래에 둔다. 다만 Q-193 수용기준 ③(한 패널의 예외가 **다른
 * 패널**에 번지지 않는다)은 형제 경계가 실제로 트리에서 분리돼 있는지를 재는 것이라
 * 인스턴스 하나만으로는 못 잰다 — `react-dom/client` 로 실제 DOM 에 마운트한다
 * (`@testing-library/react` 는 이 저장소에 없다 — `vitest.config.ts` 가 미리 깔아 둔
 * `happy-dom` 환경 + 이미 있는 `react-dom` 만으로 충분하다).
 */

function Boom(): React.ReactElement {
  throw new Error('boom in panel')
}

function Alive({ testid }: { testid: string }): React.ReactElement {
  return <div data-testid={testid}>살아있음</div>
}

function OrderButtonFake(): React.ReactElement {
  return <button data-testid="fake_order_submit">매수</button>
}

describe('PanelBoundary — 경계를 직접 세워 본다(마운트 없음)', () => {
  it('getDerivedStateFromError 가 오류를 상태에 넣는다(= children 대신 안내문)', () => {
    const e = new TypeError('boom')
    const next = PanelBoundary.getDerivedStateFromError(e)
    expect(next.error).toBe(e)
  })

  it('오류가 없으면 children 을 그대로 돌려준다(래퍼 DOM 을 더하지 않는다)', () => {
    const children = <div data-testid="x">x</div>
    const b = new PanelBoundary({ children, name: '호가' })
    expect(b.render()).toBe(children)
  })

  it('componentDidCatch 가 패널 이름을 recentErrors 에 담는다', () => {
    const log = createRecentErrorLog()
    const b = new PanelBoundary({ children: null, name: '주문창', log })
    b.componentDidCatch(new TypeError('x is not a function'))
    const items = log.list()
    expect(items).toHaveLength(1)
    expect(items[0].text).toContain('주문창')
    expect(items[0].text).toContain('x is not a function')
    expect(items[0].key).toBe('panel:주문창')
  })

  it('사유를 못 뽑아도 패널 이름은 그대로 담는다', () => {
    const log = createRecentErrorLog()
    const b = new PanelBoundary({ children: null, name: '차트', log })
    b.componentDidCatch(null)
    expect(log.list()[0].text).toBe('패널 오류 — 차트')
  })

  it('같은 패널이 되풀이 터지면 줄을 늘리지 않고 횟수만 올린다', () => {
    const log = createRecentErrorLog()
    const b = new PanelBoundary({ children: null, name: '포트폴리오', log })
    b.componentDidCatch(new TypeError('boom'))
    b.componentDidCatch(new TypeError('boom'))
    expect(log.list()).toHaveLength(1)
    expect(log.list()[0].count).toBe(2)
  })

  it('담다가 터져도(log 가 던지면) render() 는 그대로 안내문을 돌려준다', () => {
    const throwingLog = {
      record: () => { throw new Error('store down') },
      list: () => [],
      clear: () => {},
    }
    const b = new PanelBoundary({ children: null, name: '전략', log: throwingLog })
    expect(() => b.componentDidCatch(new Error('boom'))).not.toThrow()
    b.state = { error: new Error('boom') }
    const el = b.render() as React.ReactElement
    expect(el.props['data-testid']).toBe('panel_boundary_fallback')
  })

  it('다시 시도를 누르면(핸들러 호출) 상태가 비워진다', () => {
    const b = new PanelBoundary({ children: null, name: '전략' })
    b.state = { error: new Error('boom') }
    b.setState = ((patch: Partial<{ error: unknown }>) => Object.assign(b.state, patch)) as never
    ;(b as unknown as { handleRetry: () => void }).handleRetry()
    expect(b.state.error).toBeNull()
  })

  it('안내문이 패널 이름을 담아 그려진다("이 영역을 표시하지 못했습니다" + 이름 + 버튼)', () => {
    const b = new PanelBoundary({ children: null, name: '호가' })
    b.state = { error: new Error('boom') }
    const el = b.render() as React.ReactElement
    const text = JSON.stringify(el)
    expect(text).toContain('이 영역을 표시하지 못했습니다')
    expect(text).toContain('호가')
    expect(text).toContain('다시 불러오기')
  })
})

describe('PanelBoundary — 실제로 마운트해 형제 패널 격리를 잰다 (Q-193 ①②③)', () => {
  let container: HTMLDivElement | null = null
  let root: Root | null = null
  let errSpy: ReturnType<typeof vi.spyOn> | null = null

  afterEach(() => {
    if (root) act(() => { root!.unmount() })
    if (container) container.remove()
    root = null
    container = null
    errSpy?.mockRestore()
    errSpy = null
  })

  it('①③ 한 패널이 렌더 중 터져도 ★다른 패널은 그대로★ 산다', () => {
    // React 가 경계 미스 시 콘솔에 찍는 에러 로그를 시험 출력에서 가린다 — 여기서 재는
    // 것은 "경계가 잡았는가" 이지 "콘솔이 조용한가" 가 아니다.
    errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    const log = createRecentErrorLog()

    act(() => {
      root!.render(
        <div>
          <PanelBoundary name="주문창" log={log}>
            <Boom />
          </PanelBoundary>
          <PanelBoundary name="호가" log={log}>
            <Alive testid="orderbook_alive" />
          </PanelBoundary>
        </div>
      )
    })

    // 터진 패널만 안내문으로 바뀐다.
    const fallback = container.querySelector('[data-testid="panel_boundary_fallback"]')
    expect(fallback).not.toBeNull()
    expect(fallback?.getAttribute('data-panel-name')).toBe('주문창')

    // ★다른 패널은 안 지워졌다★ — 이것이 Q-193 의 핵심이다.
    expect(container.querySelector('[data-testid="orderbook_alive"]')).not.toBeNull()

    // 기록도 「주문창」으로 담겼다.
    expect(log.list()).toHaveLength(1)
    expect(log.list()[0].text).toContain('주문창')
  })

  it('② 주문창이 오류로 대체되면 실제 주문 버튼이 트리에서 사라진다(눌릴 수 없다)', () => {
    errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    // 정상일 때는 주문 버튼이 있다.
    act(() => {
      root!.render(
        <PanelBoundary name="주문창">
          <OrderButtonFake />
        </PanelBoundary>
      )
    })
    expect(container.querySelector('[data-testid="fake_order_submit"]')).not.toBeNull()

    // 같은 경계 아래가 터지면 — 주문 버튼은 사라지고 안내문만 남는다.
    act(() => {
      root!.render(
        <PanelBoundary name="주문창">
          <Boom />
        </PanelBoundary>
      )
    })
    expect(container.querySelector('[data-testid="fake_order_submit"]')).toBeNull()
    expect(container.querySelector('[data-testid="panel_boundary_fallback"]')).not.toBeNull()
  })

  it('[다시 불러오기] 를 누르면 이 패널만 다시 그려진다(형제는 안 건드린다)', () => {
    errSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)

    let shouldThrow = true
    function Flaky(): React.ReactElement {
      if (shouldThrow) throw new Error('once')
      return <div data-testid="order_recovered">복구됨</div>
    }

    act(() => {
      root!.render(
        <div>
          <PanelBoundary name="주문창">
            <Flaky />
          </PanelBoundary>
          <PanelBoundary name="호가">
            <Alive testid="orderbook_alive_2" />
          </PanelBoundary>
        </div>
      )
    })
    expect(container.querySelector('[data-testid="panel_boundary_fallback"]')).not.toBeNull()

    shouldThrow = false
    const retryBtn = container.querySelector<HTMLButtonElement>('[data-testid="panel_boundary_retry"]')
    expect(retryBtn).not.toBeNull()
    act(() => { retryBtn!.click() })

    expect(container.querySelector('[data-testid="order_recovered"]')).not.toBeNull()
    // 다시 그려지는 동안에도 형제 패널은 계속 그 자리에 있었다.
    expect(container.querySelector('[data-testid="orderbook_alive_2"]')).not.toBeNull()
  })
})
