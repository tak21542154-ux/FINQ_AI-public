/**
 * 예약매매 [취소] 확인창이 **세 화면 전부**에서 그 문장을 부르는지 — 배선 시험
 * (2026-09-26 · 조각 ᵈʳᵛ-h⁴ᵐ⁶¹ᵐⁱˢ⑸ᵒᶜ)
 *
 * ★왜 소스를 읽어 재나★ 이 결함은 「문구는 있는데 부르는 곳이 모자랐다」 부류다 —
 * `StrategyPanel`·`StrategyRunList` 는 이름을 말했는데 `ScheduledStrategyPanel`
 * 하나만 「이 전략을」 이었다. 순수 함수 시험만으로는 그 한 자리가 다시 빠져도
 * 초록불이 뜬다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const FILES = ['ScheduledStrategyPanel', 'StrategyPanel', 'StrategyRunList'] as const

const read = (n: string) =>
  readFileSync(resolve(__dirname, `../components/trading/${n}.tsx`), 'utf-8')

/** 주석을 뺀 본문 — 머리말이 판정의 근거로 옛 문장을 인용하는 것을 «두 벌» 로 세지 않는다. */
const body = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('예약매매 취소 확인창 — 세 화면이 한 벌을 쓴다', () => {
  for (const n of FILES) {
    it(`${n} 은 그 문장을 부른다`, () => {
      const src = read(n)
      //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
      //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 세어
      //:   게이트에 거짓 빨강을 하나 더 만든다(`ᵍᵃᵗᵉ-ᶜᵏ¹` 과 같은 부류).
      expect(src).toContain("/lib/scheduledCancelConfirm'")
      expect(src).toContain('confirm(scheduledCancelConfirmText({')
    })

    it(`${n} 은 확인창 문장을 여기서 다시 짓지 않는다`, () => {
      const b = body(read(n))
      expect(b).not.toContain('전략을 취소할까요?')
      expect(b).not.toContain('그대로 남습니다')
    })

    it(`${n} 은 «어느 전략인가» 를 실제로 넘긴다 — 빈 인자로 부르면 이름이 안 선다`, () => {
      const src = read(n)
      expect(src).toContain('symbolName: s.symbol_name')
      expect(src).toContain('status: s.status')
      expect(src).toContain('entryFillQty: s.entry_fill_qty')
    })
  }
})
