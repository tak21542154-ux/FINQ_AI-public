/**
 * 「청산가」를 **청산된 전략을 그리는 화면들**이 적는지 — 배선 시험
 * (2026-10-15 · 조각 `ᵈʳᵛ-ᵉˣᵗᶠˡᵖʳᶜ`)
 *
 * ★왜 소스를 읽어 재나★ 형제 `scheduledExitFilledAtWiring.test.ts` 와 **같은 부류**다 —
 * 「서버는 진작부터 내려주는데 부르는 곳이 0곳이었다」. 순수 함수 시험
 * (`scheduledExitFillPrice.test.ts`)만으로는 화면에서 그 줄이 다시 빠져도 초록불이 뜬다.
 *
 * ★왜 이 둘인가★ 청산된 전략(`status='exited'` 등)을 **줄로 그리는** PC 화면은 이 둘이다
 * (바로 위 ⟪청산 시각⟫ 줄을 세운 그 두 화면). 예약매매 패널의 map 은
 * `RUNNING_STATUSES` 넷만 들어 청산된 줄이 애초에 안 들어온다 ⇒ 달면 영영 0픽셀이다(§178).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/** `recv` 는 그 화면이 줄을 쥔 이름이다 — 목록은 `s`, 전략 상세는 `selected` 다. */
const SCREENS = [
  { name: 'StrategyRunList', path: '../components/trading/StrategyRunList.tsx', recv: 's' },
  { name: 'StrategyPanel', path: '../components/trading/StrategyPanel.tsx', recv: 'selected' },
] as const

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf-8')

/** 주석을 뺀 본문 — 머리말이 근거로 칸 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('청산가 — 청산된 전략을 그리는 화면들이 같은 한 벌을 쓴다', () => {
  for (const { name, path, recv } of SCREENS) {
    it(`${name} 은 공통 한 벌로 그 값을 적는다`, () => {
      //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
      //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
      expect(read(path)).toContain("/lib/scheduledExitFillPrice'")
      const b = body(read(path))
      expect(b).toContain(`scheduledPriceText(${recv}.exit_fill_price, ${recv}.asset_class)`)
    })

    it(`${name} 은 ★값이 0 이면 그리지 않는다★ — 「약 —」 을 막는 그 문이다`, () => {
      const b = body(read(path))
      expect(b).toContain(`{exitFillPriceShown(${recv}.exit_fill_price) && (`)
    })

    it(`${name} 은 접수만 된 회에 「약 」 을 끼운다 — 가정값을 단정하지 않는다`, () => {
      const b = body(read(path))
      const i = b.indexOf(`{exitFillPriceShown(${recv}.exit_fill_price) && (`)
      expect(i).toBeGreaterThan(-1)
      const block = b.slice(i, i + 1400)
      expect(block).toContain('exitFillPricePrefix(')
      expect(block).toContain(`exitFillConfirmed: ${recv}.exit_fill_confirmed`)
      expect(block).toContain('exitFillPriceNote(')
    })

    it(`${name} 은 「청산가」 를 **청산 시각 바로 다음**에 세운다 — 짝이 흩어지면 안 된다`, () => {
      const b = body(read(path))
      const at = b.indexOf(`scheduledExitFilledAtLabel(${recv}.exit_filled_at)`)
      const px = b.indexOf(`exitFillPriceShown(${recv}.exit_fill_price)`)
      expect(at).toBeGreaterThan(-1)
      expect(px).toBeGreaterThan(at)
    })

    it(`${name} 은 ★상태로 거르지 않는다★ — 청산된 줄에서 사라지면 뜻이 없다`, () => {
      const b = body(read(path))
      const i = b.indexOf(`{exitFillPriceShown(${recv}.exit_fill_price) && (`)
      expect(i).toBeGreaterThan(-1)
      const head = b.slice(Math.max(0, i - 120), i)
      expect(head).not.toContain('scheduledGroup')
      expect(head).not.toContain('TERMINAL_STATUS')
    })

    it(`${name} 은 「약 」 을 제 손으로 적지 않는다 — 글자 사본 0개`, () => {
      const b = body(read(path))
      expect(b).not.toMatch(/exit_fill_price[^\n]*'약 '/)
    })
  }

  it('예약매매 패널에는 달지 않았다 — 그 map 은 돌고 있는 전략만 든다(영영 0픽셀)', () => {
    const b = body(read('../components/trading/ScheduledStrategyPanel.tsx'))
    expect(b).not.toContain('exitFillPriceShown(')
  })

  it('서버가 그 칸을 싣는다 — 라우트가 바뀌면 이 줄이 조용히 빈다', () => {
    const route = readFileSync(
      resolve(__dirname, '../../../alpha-backend/app/api/routes/scheduled_strategy.py'),
      'utf-8',
    )
    expect(route).toContain('"exit_fill_price"')
    expect(route).toContain('"exit_fill_confirmed"')
  })
})
