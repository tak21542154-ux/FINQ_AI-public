/**
 * templateDcaCapRow — 「PC 전략마켓 ⟪템플릿 상세⟫ 의 `차수 물타기` 행이 ★그 총액이
 * 내 매수상한을 넘는가★ 를 복제 ⟪전에⟫ 말한다」 회귀 (2026-10-16 · 조각 `ᵈʳᵛ-ᵈᶜᵃᶜᵃᵖᵗᵐᵖˡᶜᵃᵖ`)
 *
 * ★왜 있는가 — 복제를 누른 ⟪뒤에야⟫ 알았다★ 바로 앞 조각(`ᵈʳᵛ-ᵈᶜᵃᶜᵃᵖᵗᵐᵖˡᵖᶜ` ·
 * `a0bee3d45`)이 이 행에 「3차까지 다 채우면 최대 1,400,000원이 들어갑니다」 를 세웠지만,
 * 그 금액이 ⟪고객이 환경설정에 적어 둔 「종목당 매수금액 제한」⟫ 을 넘는가는 ★0글자★
 * 였다. 넘는 템플릿을 복제하면 등록 폼이 ⑴ 조용히 회차를 깎거나
 * (`StrategyForm.tsx:728` `dcaTiersUnderCap` → `effectiveTiers`) ⑵ 1차부터 넘으면
 * ★등록 자체를 거절한다★(`:1145` `capBlocks` → `toastError` 후 `return`) ⇒
 * 고객은 ⟪3차 물타기 전략⟫ 을 골랐는데 1차짜리를 받거나 아무것도 못 받았고,
 * 그 사유를 [내 것으로 복제] 를 누른 뒤에야 읽었다.
 *
 * ★이 시험이 못박는 것 넷★
 *  ⑴ 문장을 ★새로 짓지 않는다★ — 등록 폼이 같은 사실에 쓰는 `dcaCapLimitNote` 그대로다.
 *  ⑵ 셈이 등록 폼과 ★같은 두 함수⟫(`dcaTiersExecutable`·`dcaTiersUnderCap`)다 —
 *     갈리면 상세가 「3회차 중 1회차」 라 적고 폼이 2회차를 등록한다.
 *  ⑶ 하락 트리거가 0/빈값인 회에 ★없는 지출로 없는 경고⟫ 를 만들지 않는다(§178) —
 *     다만 그 회에도 ⟪1차가 상한을 넘는 사실⟫ 은 적는다(등록이 거절되는 까닭이다).
 *  ⑷ 화면이 실제로 그 줄을 행에 싣고, ★새 서버 조회를 0회⟫ 더한다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { dcaCapLimitNote, dcaTemplateCapNote, dcaTemplateSpecValue, dcaTemplateTotalNote } from './dcaPreviewText'
import { dcaTiersExecutable, dcaTiersUnderCap } from './dcaPreview'

/** 상세에서 1,400,000원이 되는 그 템플릿(총액 줄 시험과 같은 입력). */
const KRW3 = {
  assetClass: 'stock',
  entrySizeType: 'krw',
  entrySizeValue: 200000,
  tiers: 3,
  multiplier: 2,
  dropPct: 5,
}

describe('PC 템플릿 상세 ⟪차수 물타기⟫ — 내 상한을 넘는가', () => {
  it('상한 500,000원 — 3차 중 1차까지만 등록된다고 ★복제 전에★ 적는다', () => {
    expect(dcaTemplateTotalNote(KRW3)).toContain('1,400,000원')
    expect(dcaTemplateCapNote({ ...KRW3, capAmount: 500000 })).toBe(
      '매수상한 500,000원 에 걸려 3회차 중 1회차까지만 등록됩니다 — 나머지 차수는 실행되지 않습니다. 더 받으려면 상한을 올리세요.',
    )
  })

  it('1차부터 넘으면 ★등록이 거절된다★ 는 쪽 문장을 쓴다', () => {
    expect(dcaTemplateCapNote({ ...KRW3, capAmount: 100000 })).toBe(
      '1회 투입금이 매수상한(100,000원)을 이미 넘습니다 — 상한을 올리거나 1회 투입금을 줄여야 등록됩니다.',
    )
  })

  it('상한 안이면 0글자다 — 넉넉한 고객에게 상한 이야기를 꺼내지 않는다', () => {
    expect(dcaTemplateCapNote({ ...KRW3, capAmount: 2000000 })).toBeNull()
    expect(dcaTemplateCapNote({ ...KRW3, capAmount: 1400000 })).toBeNull()
  })

  it('★문장을 새로 짓지 않았다★ 등록 폼이 쓰는 그 한 벌과 글자까지 같다', () => {
    expect(dcaTemplateCapNote({ ...KRW3, capAmount: 500000 })).toBe(
      dcaCapLimitNote(1, 3, 500000, 'krw', 'stock'),
    )
    expect(dcaTemplateCapNote({ ...KRW3, capAmount: 100000 })).toBe(
      dcaCapLimitNote(0, 1, 100000, 'krw', 'stock'),
    )
  })

  it('★셈이 등록 폼과 같은 두 함수다★ 회차가 갈리면 상세와 폼이 다른 말을 한다', () => {
    const exec = dcaTiersExecutable(3, 5)
    const fit = dcaTiersUnderCap({ perTierAmount: 200000, multiplier: 2, tiers: exec, capAmount: 500000 })
    expect(exec).toBe(3)
    expect(fit).toBe(1)
    expect(dcaTemplateCapNote({ ...KRW3, capAmount: 500000 })).toContain(`${exec}회차 중 ${fit}회차`)
  })

  it('배수 1 · 회차 클램프(1~10)도 폼과 같은 식으로 센다', () => {
    // 1차 200,000 × 3차(배수 1) = 600,000 > 상한 500,000 ⇒ 2차까지가 상한 안
    expect(dcaTemplateCapNote({ ...KRW3, multiplier: 1, capAmount: 500000 })).toContain('3회차 중 2회차')
    // 회차 99 → 10 으로 클램프. 배수 2 · 1차 200,000 ⇒ 1차(20만)·2차(40만) 누계 60만 > 50만
    expect(dcaTemplateCapNote({ ...KRW3, tiers: 99, capAmount: 500000 })).toContain('10회차 중 1회차')
  })
})

describe('★하락 트리거 게이트 — 없는 지출로 없는 경고를 만들지 않는다(§178)★', () => {
  it('하락 0 — 실행되는 것은 1차뿐이라 1,400,000원으로 상한을 견주지 않는다', () => {
    expect(dcaTemplateSpecValue({ ...KRW3, dropPct: 0 })).toContain('1차만 실행')
    // 상한 1,000,000원: 총액 1,400,000원으로 견주면 「초과」 지만 실제 지출은 1차 200,000원뿐이다
    expect(dcaTemplateCapNote({ ...KRW3, dropPct: 0, capAmount: 1000000 })).toBeNull()
  })

  it('옛 템플릿(null·undefined·숫자 아님)도 같은 잣대로 1차만 본다', () => {
    for (const d of [null, undefined, NaN, -1]) {
      expect(dcaTemplateCapNote({ ...KRW3, dropPct: d, capAmount: 1000000 })).toBeNull()
    }
  })

  it('★그 회에도 ⟪1차가 상한을 넘는 사실⟫ 은 적는다★ — 등록이 거절되는 까닭이다', () => {
    const note = dcaTemplateCapNote({ ...KRW3, dropPct: 0, capAmount: 100000 })
    expect(note).toContain('1회 투입금이 매수상한(100,000원)을 이미 넘습니다')
    // 같은 행의 총액 줄은 이 회에 침묵한다 — 두 줄이 서로를 부정하지 않는다
    expect(dcaTemplateTotalNote({ ...KRW3, dropPct: 0 })).toBeNull()
  })
})

describe('★모르면 말하지 않는다(§178)★ 견줄 수 없는 투입·통화·빈 상한', () => {
  it('상한이 무제한(0·빈칸·숫자 아님)이면 0글자다', () => {
    for (const c of [0, Number(''), Number('x'), -1]) {
      expect(dcaTemplateCapNote({ ...KRW3, capAmount: c })).toBeNull()
    }
  })

  it('★원 상한을 달러에 들이밀지 않는다★ 해외 정산 자산군은 전부 침묵', () => {
    for (const ac of ['us_stock', 'spot', 'futures']) {
      expect(dcaTemplateCapNote({ ...KRW3, assetClass: ac, entrySizeType: 'usdt', entrySizeValue: 1000, capAmount: 500000 })).toBeNull()
    }
  })

  it('계약 수·잔고 비율·빈 타입은 금액이 아니라 견줄 수 없다', () => {
    for (const st of ['shares', 'percent_balance', '', null, undefined]) {
      expect(dcaTemplateCapNote({ ...KRW3, entrySizeType: st, capAmount: 500000 })).toBeNull()
    }
  })

  it('1회 투입금이 없거나 0 이하면 침묵한다', () => {
    for (const v of [null, undefined, 0, -1]) {
      expect(dcaTemplateCapNote({ ...KRW3, entrySizeValue: v, capAmount: 500000 })).toBeNull()
    }
  })

  it('코인(원화 정산)은 견준다 — 국내주식과 같은 갈래다', () => {
    expect(dcaTemplateCapNote({ ...KRW3, assetClass: 'crypto', capAmount: 500000 })).toContain('3회차 중 1회차')
  })
})

describe('★화면이 그 줄을 행에 싣는가 — 배선★', () => {
  const src = readFileSync(
    resolve(__dirname, '../components/marketplace/TemplateDetailModal.tsx'),
    'utf-8',
  )
  /** 주석을 뺀 본문 — 머리말이 근거로 함수 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
  const body = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

  it('`dcaTemplateCapNote` 를 그 행의 두 번째 꼬리말로 싣는다', () => {
    expect(body).toMatch(/note2:\s*dcaTemplateCapNote\(\{\s*\.\.\.dcaSpec/)
  })

  it('행 값·총액 줄과 ⟪같은 spec⟫ 으로 만들어진다 — 셋이 갈리면 서로를 부정한다', () => {
    expect(body).toMatch(/value:\s*dcaTemplateSpecValue\(dcaSpec\)/)
    expect(body).toMatch(/note:\s*dcaTemplateTotalNote\(\{\s*\.\.\.dcaSpec/)
  })

  it('상한을 그 호출에 함께 싣는다 — 없으면 견줄 수 없다', () => {
    const seg = body.slice(body.indexOf('note2: dcaTemplateCapNote(')).slice(0, 320)
    expect(seg).toContain('entrySizeType: p.entry_size_type')
    expect(seg).toContain('entrySizeValue: p.entry_size_value')
    expect(seg).toContain('assetClass: p.asset_class')
    expect(seg).toContain('capAmount: buyCapKrw')
  })

  it('그 두 번째 꼬리말이 ★실제로 그려진다★ — 표에 `note2` 가 선다', () => {
    expect(body).toMatch(/\{r\.note2 && \(/)
    expect(body).toContain('⚠ {r.note2}')
  })

  it('★새 서버 조회가 0회다★ 상한은 localStorage 영속 스토어 선택자 하나로 읽는다', () => {
    expect(body).toContain("useEnvSettingsStore((st) => st.settings.perStockBuyLimit)")
    expect(body).toContain('strategyRows(stratPayload, Number(perStockBuyLimit) || 0)')
    // 이 조각이 새 API 를 부르지 않았다 — 상한을 받으려고 라우트를 추가하지 않았다
    expect(body).not.toContain('getUserSettings')
  })
})
