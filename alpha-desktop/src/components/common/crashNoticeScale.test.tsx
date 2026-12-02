import { describe, it, expect } from 'vitest'
import React from 'react'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import AppErrorBoundary from './AppErrorBoundary'

/**
 * ★조각 ᵈʳᵛ-ᶜʳˢʰˢᶜˡ — 오류(크래시) 화면의 글자가 큰글씨 배율을 따라 커진다★
 *
 * `AppErrorBoundary` 는 스타일을 **인라인**으로 둔다(「무엇이 깨졌는지 모르는
 * 상태」라 앱 CSS·클래스에 기대지 않는다 — 파일 머리주석). 그런데 글자 크기까지
 * 인라인 **px** 으로 두면 접근성 「큰글씨」(115/130/145%)를 켠 고객에게
 * ★이 화면만 한 픽셀도 안 커진다★. 배율은 `applyAccessibility()` 가
 * **html 루트의 인라인 `font-size`** 로 거는 것이므로(`store/useAccessibilityStore.ts`),
 * rem 은 앱 CSS 가 어떻든·클래스가 어떻든 따라 커진다 — 인라인 원칙과 어긋나지 않는다.
 *
 * ★이 자리가 어떻게 되돌아왔는지도 셌다(§178)★ 「`style={{ fontSize: N }}` 잔여」
 * 항목은 조각 ㋿⁶⁷(2026-09-04)에서 `grep -rn 'fontSize: *[0-9]' alpha-desktop/src`
 * = **0곳**으로 닫혔다. 이 파일은 그 **뒤**인 2026-09-10 에 생겼고(`f35061ab7`),
 * `38e918334`·`21301cb4e`·`6904fd9a6` 가 줄을 더하며 **15곳**까지 자랐다.
 * 그래서 이 시험이 ★되돌아오면 빨강★ 을 못박는다.
 */

const SRC = resolve(__dirname, 'AppErrorBoundary.tsx')
const src = readFileSync(SRC, 'utf-8')

/** 16px 기준 정확 환산 — 배율 100% 에서 바뀌는 픽셀이 0 이라는 근거. */
const EXACT: Record<string, number> = {
  '1.25rem': 20,
  '0.84375rem': 13.5,
  '0.8125rem': 13,
  '0.78125rem': 12.5,
  '0.75rem': 12,
}

type AnyEl = React.ReactElement<{ style?: React.CSSProperties; children?: unknown }>

/** 그려진 엘리먼트 트리에서 `style.fontSize` 를 전부 걷어 온다. */
function fontSizes(node: unknown, out: unknown[] = []): unknown[] {
  if (Array.isArray(node)) {
    for (const n of node) fontSizes(n, out)
    return out
  }
  if (!node || typeof node !== 'object' || !React.isValidElement(node)) return out
  const el = node as AnyEl
  const fs = el.props?.style?.fontSize
  if (fs !== undefined) out.push(fs)
  fontSizes(el.props?.children, out)
  return out
}

/** 거의 모든 갈래가 한 번에 뜨는 상태로 경계를 세운다(마운트는 하지 않는다). */
function rendered(extra: Partial<Record<string, unknown>> = {}): unknown {
  const b = new AppErrorBoundary({ children: null, authed: () => true })
  b.state = {
    error: new TypeError('x is not a function'),
    componentStack: '  at Foo',
    at: '2026-10-14T00:00:00.000Z',
    appVersion: '1.0.35',
    copied: null,
    repeatCount: 3,
    boardAsked: true,
    reloadFailed: true,
    restartFailed: false,
    submitStage: 'done',
    submitNote: '접수했습니다',
    submittedPostId: 7,
    ...extra,
  } as never
  return b.render()
}

describe('오류(크래시) 화면의 글자가 ★큰글씨 배율을 따라 커진다★', () => {
  it('16px 기준 정확 환산이다 — 배율 100% 에서 바뀌는 픽셀이 0 이다', () => {
    for (const [rem, px] of Object.entries(EXACT)) {
      expect(parseFloat(rem) * 16, rem).toBe(px)
    }
  })

  it('★그려진 트리의 글자 크기가 전부 rem 이다★ (px 숫자가 0개)', () => {
    const sizes = fontSizes(rendered())
    expect(sizes.length).toBeGreaterThan(8)
    for (const s of sizes) {
      expect(typeof s, String(s)).toBe('string')
      expect(String(s)).toMatch(/rem$/)
      expect(EXACT[String(s)], `환산표에 없는 값: ${s}`).toBeDefined()
    }
  })

  it('★복사가 막힌 갈래(원문 textarea)도 rem 이다★', () => {
    const sizes = fontSizes(rendered({ copied: false, boardAsked: false, restartFailed: true }))
    expect(sizes).toContain('0.75rem')
    for (const s of sizes) expect(String(s)).toMatch(/rem$/)
  })

  it('★종전 px 고정값이 이 파일에 0곳이다★ (되돌아오면 빨강)', () => {
    expect(src.match(/fontSize: *[0-9]/g)).toBeNull()
    expect(src.match(/fontSize: *'[0-9.]+px'/g)).toBeNull()
  })

  it('★늘어난 높이를 받는 세로 스크롤이 그대로 있다★', () => {
    expect(src).toContain("overflowY: 'auto'")
  })

  it('★일괄치환하지 않았다★ 폭·여백·textarea 높이는 일부러 px 그대로다', () => {
    // 폭까지 키우면 창보다 넓어질 수 있고, textarea 는 제 안에서 스크롤된다.
    expect(src).toContain('maxWidth: 720')
    expect(src).toContain('height: 180')
    expect(src).toContain("padding: '48px 32px'")
    expect(src).toContain('borderRadius: 12, padding: 28')
  })

  it('★색·문구는 0글자 안 건드렸다★ 인라인 팔레트가 그대로다', () => {
    expect(src).toContain("warn: '#F5A623'")
    expect(src).toContain("btnPrimary: '#2563EB'")
  })

  it('★까닭이 코드에 적혀 있다★ 다음 회차가 같은 손을 다시 쓰지 않게', () => {
    expect(src).toContain('ᵈʳᵛ-ᶜʳˢʰˢᶜˡ')
    expect(src).toContain('applyAccessibility()')
  })
})
