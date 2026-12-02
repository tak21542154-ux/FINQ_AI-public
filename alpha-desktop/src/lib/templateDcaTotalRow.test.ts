/**
 * templateDcaTotalRow — 「PC 전략마켓 ⟪템플릿 상세⟫ 의 `차수 물타기` 행이 ★받아쓰면
 * 얼마가 들어가는가★ 를 말한다」 회귀 (2026-10-16 · 조각 `ᵈʳᵛ-ᵈᶜᵃᶜᵃᵖᵗᵐᵖˡᵖᶜ`)
 *
 * ★왜 있는가 — 그 행은 ⟪회차·배수⟫ 만 말했다★ PC 상세는 「1회 투입 200,000 원」
 * (`:83`)과 「최대 3차 · 하락 -5% 마다 · 2배수」(`dcaTemplateSpecValue`)를 **따로**
 * 적어 두고, 그 둘을 곱해 실제로 나가는 1,400,000원은 ★0곳★ 이었다. [내 것으로
 * 복제] 를 누르기 전의 고객은 ⟪20만원짜리 전략⟫ 으로 읽었다.
 * 폰 상세는 바로 앞 조각(`ᵈʳᵛ-ᵈᶜᵃᶜᵃᵖᵐᵏᵗ` · `5ed3c5d9b`)이 같은 줄을 이미 세웠다 —
 * ★같은 템플릿을 PC 와 폰이 다르게 말하면 안 된다★.
 *
 * ★이 시험이 못박는 것 셋★
 *  ⑴ 행 값과 note 가 ⟪같은 게이트⟫ 를 쓴다 — 하락 트리거가 비면 행 값은 「2차 이후는
 *     매수되지 않습니다」 라고 적는데 `dcaPlanNote` 는 그 회에도 총액을 적는다.
 *     그대로 이으면 한 행이 서로를 부정하며 ★없는 지출을 지어낸다★(§178).
 *  ⑵ 문장이 폰 `src/lib/dcaPlan.ts` 와 ★한 글자도 다르지 않다★(소스를 읽어 잰다).
 *  ⑶ 화면이 실제로 그 note 를 행에 싣는다(순수 함수만 있고 안 부르면 초록불이 뜬다 —
 *     형제 `dcaDropGateWiring.test.ts` 와 같은 꼴).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { dcaPlanNote, dcaTemplateTotalNote, dcaTemplateSpecValue } from './dcaPreviewText'

const KRW3 = {
  assetClass: 'stock',
  entrySizeType: 'krw',
  entrySizeValue: 200000,
  tiers: 3,
  multiplier: 2,
  dropPct: 5,
}

describe('PC 템플릿 상세 ⟪차수 물타기⟫ — 받아쓰면 들어가는 총액', () => {
  it('회차·배수 아래에 설 한 줄을 만든다', () => {
    expect(dcaTemplateSpecValue(KRW3)).toBe('최대 3차 · 하락 -5% 마다 · 2배수')
    expect(dcaTemplateTotalNote(KRW3)).toBe(
      '3차까지 다 채우면 최대 1,400,000원이 들어갑니다 — 1차 200,000원 · 차수마다 ×2',
    )
  })

  it('달러 정산 자산군은 달러로 적는다 — 원을 달러에 들이밀지 않는다', () => {
    expect(
      dcaTemplateTotalNote({ ...KRW3, assetClass: 'us_stock', entrySizeType: 'usdt', entrySizeValue: 100 }),
    ).toContain('$700.00')
  })

  it('배수 1 은 「차수마다 같은 금액」 이다', () => {
    expect(dcaTemplateTotalNote({ ...KRW3, multiplier: 1 })).toBe(
      '3차까지 다 채우면 최대 600,000원이 들어갑니다 — 1차 200,000원 · 차수마다 같은 금액',
    )
  })

  it('회차는 1~10 으로 클램프한다 — 폰 `dcaPlannedTotal` 과 같은 식', () => {
    expect(dcaTemplateTotalNote({ ...KRW3, tiers: 99 })).toContain('10차까지')
  })
})

describe('★행 값과 같은 게이트로 침묵한다 — 한 행이 서로를 부정하지 않는다★', () => {
  it('하락 트리거 0 — 행 값이 「1차만 실행」 인 회에 총액을 적지 않는다', () => {
    expect(dcaTemplateSpecValue({ ...KRW3, dropPct: 0 })).toContain('1차만 실행')
    expect(dcaTemplateTotalNote({ ...KRW3, dropPct: 0 })).toBeNull()
  })

  it('★하락 트리거가 아예 없는 옛 템플릿(null)도 침묵한다★ `dcaPlanNote` 단독은 적는다', () => {
    expect(dcaTemplateSpecValue({ ...KRW3, dropPct: null })).toContain('2차 이후는 매수되지 않습니다')
    expect(dcaTemplateTotalNote({ ...KRW3, dropPct: null })).toBeNull()
    // 게이트가 없으면 어떻게 어긋나는지 — 그 함수 단독은 총액을 적는다(모르면 판단 안 함).
    expect(dcaPlanNote({ ...KRW3, dropPct: null })).toContain('1,400,000원')
  })

  it('칸이 통째로 빠진 옛 템플릿(undefined)·숫자 아님도 침묵한다', () => {
    expect(dcaTemplateTotalNote({ ...KRW3, dropPct: undefined })).toBeNull()
    expect(dcaTemplateTotalNote({ ...KRW3, dropPct: NaN })).toBeNull()
    expect(dcaTemplateTotalNote({ ...KRW3, dropPct: -1 })).toBeNull()
  })
})

describe('★모르면 말하지 않는다(§178)★ 금액이 아닌 투입·빈 투입금', () => {
  it('계약 수·잔고 비율은 금액이 아니라 총액을 못 센다', () => {
    for (const st of ['shares', 'percent_balance', '', null, undefined]) {
      expect(dcaTemplateTotalNote({ ...KRW3, entrySizeType: st })).toBeNull()
    }
  })

  it('1회 투입금이 없거나 0 이하면 침묵한다', () => {
    for (const v of [null, undefined, 0, -1]) {
      expect(dcaTemplateTotalNote({ ...KRW3, entrySizeValue: v })).toBeNull()
    }
  })

  it('1차뿐이면 총액이 곧 1차 투입금이라 새 정보가 없다 — 침묵', () => {
    expect(dcaTemplateTotalNote({ ...KRW3, tiers: 1 })).toBeNull()
  })
})

describe('★문구가 폰과 한 벌인가 — 폰 소스를 읽어 잰다★', () => {
  const phone = readFileSync(
    resolve(__dirname, '../../../alpha-mobile/src/lib/dcaPlan.ts'),
    'utf-8',
  )
  const pc = readFileSync(resolve(__dirname, './dcaPreviewText.ts'), 'utf-8')
  const SENTENCE =
    '`${tiers}차까지 다 채우면 최대 ${totalText}이 들어갑니다 — 1차 ${perTierText} · ${multText}`'

  it('총액 문장 템플릿이 두 파일에 글자 그대로 있다', () => {
    expect(phone).toContain(SENTENCE)
    expect(pc).toContain(SENTENCE)
  })

  it('배수 토막도 한 벌이다', () => {
    for (const frag of ['차수마다 ×${mult', "'차수마다 같은 금액'"]) {
      expect(phone).toContain(frag)
      expect(pc).toContain(frag)
    }
  })
})

describe('★화면이 그 note 를 행에 싣는가 — 배선★', () => {
  const src = readFileSync(
    resolve(__dirname, '../components/marketplace/TemplateDetailModal.tsx'),
    'utf-8',
  )
  /** 주석을 뺀 본문 — 머리말이 근거로 함수 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
  const body = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

  it('`dcaTemplateTotalNote` 를 import 해서 부른다', () => {
    expect(body).toContain('dcaTemplateTotalNote')
    expect(body).toMatch(/note:\s*dcaTemplateTotalNote\(/)
  })

  it('그 행의 값과 note 가 ⟪같은 spec⟫ 으로 만들어진다 — 둘이 갈리면 서로를 부정한다', () => {
    expect(body).toMatch(/value:\s*dcaTemplateSpecValue\(dcaSpec\)/)
    expect(body).toMatch(/note:\s*dcaTemplateTotalNote\(\{\s*\.\.\.dcaSpec/)
  })

  it('1회 투입금·자산군을 함께 싣는다 — 없으면 총액을 셀 수 없다', () => {
    const call = body.slice(body.indexOf('note: dcaTemplateTotalNote('))
    const seg = call.slice(0, 320)
    expect(seg).toContain('entrySizeType: p.entry_size_type')
    expect(seg).toContain('entrySizeValue: p.entry_size_value')
    expect(seg).toContain('assetClass: p.asset_class')
  })
})
