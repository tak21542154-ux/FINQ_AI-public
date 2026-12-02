/**
 * 「청산 시각」을 **청산된 전략을 그리는 화면들**이 적는지 — 배선 시험
 * (2026-10-15 · 조각 ᵈʳᵛ-ᵉˣᵗᶠˡᵈᵃᵗ)
 *
 * ★왜 소스를 읽어 재나★ 이 결함은 형제 `scheduledExpiresWiring.test.ts` 와 **같은
 * 부류**다 — 「사실은 진작부터 서버가 내려주고 있었고 부르는 곳이 0곳이었다」.
 * 서버는 `exit_filled_at` 을 조회마다 함께 내려주는데
 * (`routes/scheduled_strategy.py` `_to_dict`:290 · 스키마 :182), 그 값을 그리는
 * 자리가 PC·폰 통틀어 **0곳** 이었다. 순수 함수 시험
 * (`scheduledExitFilledAt.test.ts`)만으로는 화면에서 그 줄이 다시 빠져도 초록불이 뜬다.
 *
 * ★왜 이 둘인가★ 청산된 전략(`status='exited'` 등)을 **줄로 그리는** PC 화면은
 * 이 둘이다 — 매매화면 「전략」 목록(`StrategyRunList`)과 전략매매 탭의 전략 상세
 * (`StrategyPanel`). 예약매매 패널(`ScheduledStrategyPanel`)의 그 자리는
 * `RUNNING_STATUSES` 넷만 도는 map 이라 청산된 줄이 애초에 안 들어온다 ⇒
 * 그 화면에 이 줄을 달면 **영영 0픽셀** 이라 달지 않았다(§178).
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

describe('청산 시각 — 청산된 전략을 그리는 화면들이 같은 한 벌을 쓴다', () => {
  for (const { name, path, recv } of SCREENS) {
    it(`${name} 은 공통 한 벌로 그 시각을 적는다`, () => {
      //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
      //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
      expect(read(path)).toContain("/lib/scheduledFailAt'")
      const b = body(read(path))
      expect(b).toContain(`scheduledExitFilledAtLabel(${recv}.exit_filled_at)`)
    })

    it(`${name} 은 ★모르면 침묵한다★ — 값이 있을 때만 줄을 그린다`, () => {
      const b = body(read(path))
      expect(b).toContain(`{!!scheduledExitFilledAtLabel(${recv}.exit_filled_at) && (`)
    })

    it(`${name} 은 「청산」 라벨을 **진입 바로 다음**에 세운다 — 짝이 흩어지면 안 된다`, () => {
      const b = body(read(path))
      const entry = b.indexOf(`scheduledFilledAtLabel(${recv}.entry_filled_at)`)
      const exit = b.indexOf(`scheduledExitFilledAtLabel(${recv}.exit_filled_at)`)
      expect(entry).toBeGreaterThan(-1)
      expect(exit).toBeGreaterThan(entry)
    })

    it(`${name} 은 ★상태로 거르지 않는다★ — 청산된 줄에서 사라지면 뜻이 없다`, () => {
      const b = body(read(path))
      const i = b.indexOf(`{!!scheduledExitFilledAtLabel(${recv}.exit_filled_at) && (`)
      expect(i).toBeGreaterThan(-1)
      // 그 줄의 조건에 `scheduledGroup`·`TERMINAL_STATUS` 같은 상태 게이트가 끼면
      // 청산된 전략에서 되레 0픽셀이 된다(바로 위 「만료」 줄과 다른 점이다).
      const head = b.slice(Math.max(0, i - 120), i)
      expect(head).not.toContain('scheduledGroup')
      expect(head).not.toContain('TERMINAL_STATUS')
    })

    it(`${name} 은 꼴을 제 손으로 짓지 않는다 — 날짜 포맷 사본 0개`, () => {
      const b = body(read(path))
      expect(b).not.toMatch(/exit_filled_at[^\n]*toLocale/)
      expect(b).not.toMatch(/new Date\([^)]*exit_filled_at/)
    })
  }

  it('예약매매 패널에는 달지 않았다 — 그 map 은 돌고 있는 전략만 든다(영영 0픽셀)', () => {
    const b = body(read('../components/trading/ScheduledStrategyPanel.tsx'))
    expect(b).not.toContain('scheduledExitFilledAtLabel(')
  })

  it('서버가 그 칸을 싣는다 — 라우트가 바뀌면 이 줄이 조용히 빈다', () => {
    const route = readFileSync(
      resolve(__dirname, '../../../alpha-backend/app/api/routes/scheduled_strategy.py'),
      'utf-8',
    )
    expect(route).toContain('"exit_filled_at"')
  })
})
