/**
 * 「다시 누르기 전에 확인하라」 가 ⟪주문 패널 셋 전부⟫ 에서 ⚠️ 줄로 선다 —
 * 배선 시험 (2026-10-16 · 조각 ᵈʳᵛ-ᵒʳᵈʳˢᵇᵒˣ)
 *
 * ★무엇이 비어 있었나(실측 · 추측 0건)★ `placeInstanceOrder` 를 부르는 주문 패널은
 *   셋이고(`grep -l` → `OrderPanel`·`CoinOrderPanel`·`DerivativesOrderPanel`),
 *   실패 문구도 셋 다 같은 한 벌(`backendOrderFailText`)로 만든다. 그런데 ⟪그린 자리⟫ 는
 *   `OrderPanel` 하나만 `orderResultParts` 를 거쳤다 — 나머지 둘은 `{feedback.msg}`
 *   ★통짜★ 였다. 그래서 코인 고객(실자금)은 타임아웃 회에 「… 이중 주문이 될 수
 *   있습니다」 를 `text-xxs` 한 덩어리 안에서 읽어야 했고, 바로 위에 다시 누를 수 있는
 *   주문 버튼이 있었다.
 *
 * ★왜 소스를 읽어 재나★ `orderResultWarning.test.ts` 는 ⟪문장이 맞게 갈리는가⟫ 만
 *   센다 — 패널이 그 함수를 안 부르고 통짜로 그려도 초록불이다. 이 파일이 세는 것은
 *   「세 패널이 ⟪같은 상자⟫ 를 쓰는가」 하나다. 형제 `autoHoldNoteVisibleWiring.test.ts`
 *   와 같은 부류.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf-8')

/** 주석을 뺀 본문 — 머리말이 근거로 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

/** `placeInstanceOrder` 를 부르고 결과를 상자로 그리는 PC 패널 전수. */
const ORDER_PANELS = [
  { name: 'OrderPanel', path: '../components/trading/OrderPanel.tsx' },
  { name: 'CoinOrderPanel', path: '../components/trading/CoinOrderPanel.tsx' },
  { name: 'DerivativesOrderPanel', path: '../components/trading/DerivativesOrderPanel.tsx' },
] as const

const BOX = '../components/trading/OrderResultBox.tsx'

describe('주문 결과 상자 — 세 패널이 한 벌을 쓴다', () => {
  it.each(ORDER_PANELS)('$name 이 `placeInstanceOrder` 를 부른다(전제)', ({ path }) => {
    expect(body(read(path))).toContain('placeInstanceOrder')
  })

  it.each(ORDER_PANELS)('$name 이 공용 상자로 결과를 그린다', ({ path }) => {
    const b = body(read(path))
    expect(b).toContain('<OrderResultBox feedback={feedback} />')
  })

  it.each(ORDER_PANELS)('$name 에 ⟪통짜⟫ 로 되돌아간 자리가 0곳이다', ({ path }) => {
    const b = body(read(path))
    //: 종전 꼴 — `}`>{feedback.msg}</div>`. 한 패널이라도 이 꼴로 돌아가면
    //  그 화면에서 ⚠️ 줄이 조용히 사라진다.
    expect(b).not.toContain('{feedback.msg}</div>')
  })

  it('그 상자가 `orderResultParts` 를 거쳐 ⚠️ 줄을 따로 세운다', () => {
    const b = body(read(BOX))
    expect(b).toContain('orderResultParts(feedback.msg)')
    //: 스크린리더에도 들리게 — 종전 `OrderPanel` 의 `role="alert"` 그대로다.
    expect(b).toContain('role="alert"')
    expect(b).toContain('{parts.warning}')
    expect(b).toContain('{parts.body}')
  })

  it('못 가른 회에는 ⚠️ 줄을 세우지 않는다(§178 · 상자 안의 빗장)', () => {
    const b = body(read(BOX))
    expect(b).toContain('{parts.warning && (')
  })
})
