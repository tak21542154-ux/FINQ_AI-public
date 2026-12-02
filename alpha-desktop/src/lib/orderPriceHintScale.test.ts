import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * ★조각 ㋿⁴³ᵇ — 주문 가격 칸의 세 줄을 큰글씨 배율에 태웠다★
 *
 * `OrderPanel` 의 ⟪호가 단위 힌트 · 호가 어긋남 경고 · 직전 시드가 경고⟫ 세 줄은
 * `text-[11px]` 이라 접근성 배율(115/130/145%)을 끝까지 올려도 11px 에 멈춰 있었다.
 * 같은 칸의 라벨(`text-xxs`)·가격 입력(`text-xs`)은 rem 이라 같이 커진다 —
 * 즉 배율을 켠 고객에게는 ⟪얼마에 나가는가⟫ 를 말하는 줄만 상대적으로 더 작아졌다.
 *
 * 11px = 0.6875rem 이라 ★배율 100% 에서는 한 픽셀도 안 바뀐다★.
 */

const ORDER_PANEL = resolve(__dirname, '../components/trading/OrderPanel.tsx')
const PORTFOLIO_PANEL = resolve(__dirname, '../components/trading/PortfolioPanel.tsx')

const src = readFileSync(ORDER_PANEL, 'utf-8')

/** 그 줄을 그리는 JSX 블록만 떼어 낸다(주석은 뺀다 — 주석에는 종전 값이 적혀 있다). */
function renderBlock(marker: string): string {
  const at = src.indexOf(`{${marker} && (`)
  expect(at, `${marker} 블록을 찾지 못했다`).toBeGreaterThan(-1)
  return src.slice(at, src.indexOf(')}', at))
}

const MARKERS = ['priceTickHint', 'priceOffTickWarning', 'priceSeedNote'] as const

describe('주문 가격 칸의 세 줄이 ★큰글씨 배율을 따라 커진다★', () => {
  it('11px = 0.6875rem — 배율 100% 에서 바뀌는 픽셀이 0 이다', () => {
    expect(0.6875 * 16).toBe(11)
  })

  it('세 줄 모두 rem 글자 크기를 쓴다', () => {
    for (const m of MARKERS) {
      expect(renderBlock(m), m).toContain('text-[0.6875rem]')
    }
  })

  it('★종전 px 고정값이 이 파일에 0글자다★', () => {
    expect(src).not.toContain('text-[11px]')
    expect(src.match(/text-\[\d+px\]/g)).toBeNull()
  })

  it('★값을 자르지 않는다(§178)★ 세 줄에 truncate·nowrap·line-clamp 가 0개다', () => {
    for (const m of MARKERS) {
      const block = renderBlock(m)
      expect(block, m).not.toContain('truncate')
      expect(block, m).not.toContain('whitespace-nowrap')
      expect(block, m).not.toContain('line-clamp')
    }
  })

  it('★늘어난 높이를 흡수하는 세로 스크롤이 그대로 있다★', () => {
    expect(src).toContain('flex-1 min-h-0 overflow-y-auto p-3')
  })

  it('★일괄치환하지 않았다★ 형제 라벨·입력칸의 종전 글자 크기는 0글자 안 바뀐다', () => {
    expect(src).toContain('text-xxs text-slate-500 mb-1 block')
    expect(src).toContain('text-xs font-mono text-slate-100')
  })
})

describe('미체결 «취소»·«정정» 창의 경고 여섯 줄도 ★배율을 따라 커진다★ (조각 ᵈʳᵛ-ᵖᶠᵏᵏᵐᵈˡ⑵)', () => {
  /**
   * `PortfolioPanel` 의 같은 꼴 여섯 줄 — 취소 확인 창 2(사라짐 · 브리지) ·
   * 정정 창 4(호가 단위 · 호가 어긋남 · 사라짐 · 브리지). 직전 회차(`4ab6c37d2`)가
   * `OrderPanel` 세 줄을 올릴 때 ★일부러 남겨 둔★ 자리다 — 창에 세로 스크롤이 0개라
   * 「글자를 키우면 단추가 화면 밖으로 나가는지」를 먼저 재야 했다.
   *
   * ★재고 나서 올렸다★ `_measure_pfmodal.cjs`(미추적) 144조합 — 창높이 720/800/900 ×
   * 배율 100/115/130/145 × 네 갈래(취소 0줄·취소 최악·정정 1단계 최악·정정 2단계 최악)
   * × 세 후보(현행 px · rem · rem+`max-h-[90vh] overflow-y-auto`).
   *   · 올린 뒤 최악 상자 **456.45px** (창 최소높이 **720**) — 잘린 픽셀 **0/48**
   *   · [정정 보내기]·[주문 취소] 가 화면 밖인 조합 **0/48**
   *   · 경고 줄 수가 늘지도 않았다(정정 1단계 **5줄 → 5줄**)
   *   · 배율 100% 는 전·후 **0픽셀** 차이(상자높이·단추 위치 전부 동일)
   * ⟹ `max-h-*`·`overflow-y-auto` 는 ★주지 않았다★ — 오늘 내용으로 잘리는 조합이
   *   0건이라, 없는 문제를 고치면 규칙(「이미 되는 것을 다시 쓰기」)에 걸린다.
   */
  const pf = readFileSync(PORTFOLIO_PANEL, 'utf-8')

  /** 두 창의 JSX 를 각각 떼어 낸다(바깥 `fixed inset-0` 부터 창 끝까지). */
  function modalBlocks(): string[] {
    const parts = pf.split('bg-navy-900 border border-navy-600 rounded-lg shadow-xl w-[22rem]')
    expect(parts.length, '취소 확인 창 · 정정 창 둘을 찾지 못했다').toBe(3)
    return parts.slice(1)
  }

  it('여섯 줄이 모두 rem 글자 크기다', () => {
    expect(pf.match(/text-\[0\.6875rem\]/g)?.length).toBe(6)
  })

  it('★종전 px 고정값이 이 파일에 0글자다★', () => {
    expect(pf).not.toContain('text-[11px]')
    expect(pf.match(/className="[^"]*text-\[\d+px\]/g)).toBeNull()
  })

  it('★값을 자르지 않는다(§178)★ 여섯 줄에 truncate·nowrap·line-clamp 가 0개다', () => {
    for (const block of modalBlocks()) {
      for (const line of block.split(/\r?\n/)) {
        if (!line.includes('text-[0.6875rem]')) continue
        expect(line).not.toContain('truncate')
        expect(line).not.toContain('whitespace-nowrap')
        expect(line).not.toContain('line-clamp')
      }
    }
  })

  it('★일괄치환하지 않았다★ 같은 창의 본문·단추는 종전 글자 크기 그대로다', () => {
    expect(pf).toContain('text-xs text-slate-200 whitespace-pre-line leading-relaxed')
    expect(pf).toContain("{modifySending ? '전송 중…' : modifyConfirm ? '정정 보내기' : '정정'}")
  })

  it('★실측대로 창에 세로 스크롤을 주지 않았다★ (잘린 조합 0/48 이었다)', () => {
    for (const block of modalBlocks()) {
      const head = block.slice(0, 200)
      expect(head).not.toContain('max-h-')
      expect(head).not.toContain('overflow-y-auto')
    }
  })

  it('★왜 안 줬는지가 코드에 적혀 있다★ 다음 회차가 다시 재게 한다', () => {
    expect(pf).toContain('_measure_pfmodal.cjs')
    expect(pf).toContain('456.45px')
  })
})
