/**
 * templateEntryCapRow — 「PC 전략마켓 ⟪템플릿 상세⟫ 의 `1회 투입` 행이 ★그 한 번의 투입이
 * 내 매수상한을 넘는가★ 를 복제 ⟪전에⟫ 말한다」 회귀 (2026-10-16 · 조각 `ᵈʳᵛ-ᵈᶜᵃᶜᵃᵖᵗᵐᵖˡ¹ˢᵗ`)
 *
 * ★왜 있는가 — 앞 조각이 세운 줄은 ⟪1차짜리 템플릿⟫ 에 아예 안 그려졌다★
 * 바로 앞 조각(`ᵈʳᵛ-ᵈᶜᵃᶜᵃᵖᵗᵐᵖˡᶜᵃᵖ` · `5bf2efebb`)이 상한 초과 줄을 세운 자리는
 * 「차수 물타기」 행이고, 그 행은 `dca_max_tiers > 1` 일 때만 그려진다
 * (`TemplateDetailModal.tsx`) ⇒ ★물타기 없는 템플릿의 1회 투입금이 상한을 넘어도
 * 0픽셀★ 이었다. 그 템플릿을 복제하면 등록 폼이 1차부터 넘는다며 ⟪등록 자체를 거절⟫
 * 한다(`StrategyForm.tsx` `capBlocks` ← `dcaTiersUnderCap(tiers:1) === 0` →
 * `toastError` 후 `return`) — 고객은 그 토스트를 [내 것으로 복제] 를 누른 뒤에야 읽었다.
 *
 * ★이 시험이 못박는 것 넷★
 *  ⑴ 문장·셈을 ★새로 짓지 않는다★ — 등록 폼이 쓰는 `dcaCapLimitNote` 의 1차 갈래 그대로다.
 *  ⑵ 같은 경고를 ★두 행에 겹쳐 적지 않는다★ — 「차수 물타기」 행이 그려지는 템플릿
 *     (`tiers > 1`)에서는 0글자이고, 그 판정이 행을 그리는 식과 같은 꼴이다.
 *  ⑶ 모르면 말하지 않는다(§178) — 견줄 수 없는 투입·해외 정산·상한 무제한·투입금 0·상한 안.
 *  ⑷ 화면이 실제로 그 줄을 「1회 투입」 행에 싣고, ★새 서버 조회를 0회⟫ 더한다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { dcaCapLimitNote, dcaTemplateCapNote, templateEntryCapNote } from './dcaPreviewText'
import { dcaTiersExecutable, dcaTiersUnderCap } from './dcaPreview'

/** 물타기 없는(1차짜리) 국내주식 템플릿 — 1회 500,000원. */
const ONE = {
  assetClass: 'stock',
  entrySizeType: 'krw',
  entrySizeValue: 500000,
  tiers: 1,
}

describe('PC 템플릿 상세 ⟪1회 투입⟫ — 그 한 번이 내 상한을 넘는가', () => {
  it('상한 100,000원 — ★복제 전에★ 넘는다고 적는다', () => {
    expect(templateEntryCapNote({ ...ONE, capAmount: 100000 })).toBe(
      '1회 투입금이 매수상한(100,000원)을 이미 넘습니다 — 상한을 올리거나 1회 투입금을 줄여야 등록됩니다.',
    )
  })

  it('상한 안이면 0글자다 — 넉넉한 고객에게 상한 이야기를 꺼내지 않는다', () => {
    expect(templateEntryCapNote({ ...ONE, capAmount: 500000 })).toBeNull()   // 같으면 상한 안
    expect(templateEntryCapNote({ ...ONE, capAmount: 2000000 })).toBeNull()
  })

  it('★문장을 새로 짓지 않았다★ 등록 폼이 쓰는 그 한 벌과 글자까지 같다', () => {
    expect(templateEntryCapNote({ ...ONE, capAmount: 100000 })).toBe(
      dcaCapLimitNote(0, 1, 100000, 'krw', 'stock'),
    )
  })

  it('★셈이 등록 폼과 같은 두 함수다★ 1차 한 회로 견준다', () => {
    const exec = dcaTiersExecutable(1, 0)
    const fit = dcaTiersUnderCap({ perTierAmount: 500000, multiplier: 1, tiers: exec, capAmount: 100000 })
    expect(exec).toBe(1)
    expect(fit).toBe(0)
    expect(templateEntryCapNote({ ...ONE, capAmount: 100000 })).not.toBeNull()
  })

  it('물타기 칸이 없는 옛 템플릿(null·undefined)도 1차짜리로 본다', () => {
    for (const t of [null, undefined, 0, 1, NaN] as (number | null | undefined)[]) {
      expect(templateEntryCapNote({ ...ONE, tiers: t, capAmount: 100000 })).toContain('이미 넘습니다')
    }
  })

  it('코인(원화 정산)은 견준다 — 국내주식과 같은 갈래다', () => {
    expect(templateEntryCapNote({ ...ONE, assetClass: 'crypto', capAmount: 100000 })).toContain('이미 넘습니다')
  })
})

describe('★같은 경고를 두 행에 겹쳐 적지 않는다★ 「차수 물타기」 행이 그려지는 템플릿', () => {
  it('tiers > 1 이면 0글자다 — 그 행의 꼬리말이 같은 사실을 이미 말한다', () => {
    for (const t of [2, 3, 1.5, 10, 99]) {
      expect(templateEntryCapNote({ ...ONE, tiers: t, capAmount: 100000 })).toBeNull()
    }
  })

  it('그 회의 말은 ⟪차수 물타기⟫ 쪽이 한다 — 같은 1차 초과 문장이 그 행에 선다', () => {
    const dca = { ...ONE, tiers: 3, multiplier: 2, dropPct: 5, capAmount: 100000 }
    expect(dcaTemplateCapNote(dca)).toContain('1회 투입금이 매수상한(100,000원)을 이미 넘습니다')
    // 하락 트리거가 0 인 회(=2차 이후 미실행)에도 그 행이 1차 초과를 적는다
    expect(dcaTemplateCapNote({ ...dca, dropPct: 0 })).toContain('이미 넘습니다')
    expect(templateEntryCapNote({ ...ONE, tiers: 3, capAmount: 100000 })).toBeNull()
  })

  it('판정이 ★행을 그리는 식과 같은 꼴★ 이다 — 갈리면 두 줄이 동시에 서거나 사라진다', () => {
    const body = readFileSync(
      resolve(__dirname, '../components/marketplace/TemplateDetailModal.tsx'),
      'utf-8',
    ).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
    // 「차수 물타기」 행의 게이트
    expect(body).toMatch(/Number\(p\.dca_max_tiers\)\s*>\s*1/)
    // 이 꼬리말의 게이트(`templateEntryCapNote` 안) — 같은 `> 1` 잣대
    const lib = readFileSync(resolve(__dirname, './dcaPreviewText.ts'), 'utf-8')
    const fn = lib.slice(lib.indexOf('export function templateEntryCapNote'))
    expect(fn).toMatch(/Number\(input\.tiers\)\s*>\s*1/)
  })
})

describe('★모르면 말하지 않는다(§178)★ 견줄 수 없는 투입·통화·빈 상한', () => {
  it('상한이 무제한(0·빈칸·숫자 아님)이면 0글자다', () => {
    for (const c of [0, Number(''), Number('x'), -1]) {
      expect(templateEntryCapNote({ ...ONE, capAmount: c })).toBeNull()
    }
  })

  it('★원 상한을 달러에 들이밀지 않는다★ 해외 정산 자산군은 전부 침묵', () => {
    for (const ac of ['us_stock', 'spot', 'futures']) {
      expect(templateEntryCapNote({ ...ONE, assetClass: ac, entrySizeType: 'usdt', entrySizeValue: 1000, capAmount: 100000 })).toBeNull()
    }
  })

  it('계약 수·잔고 비율·빈 타입은 금액이 아니라 견줄 수 없다', () => {
    for (const st of ['shares', 'percent_balance', '', null, undefined]) {
      expect(templateEntryCapNote({ ...ONE, entrySizeType: st, capAmount: 100000 })).toBeNull()
    }
  })

  it('1회 투입금이 없거나 0 이하면 침묵한다', () => {
    for (const v of [null, undefined, 0, -1]) {
      expect(templateEntryCapNote({ ...ONE, entrySizeValue: v, capAmount: 100000 })).toBeNull()
    }
  })
})

describe('★화면이 그 줄을 「1회 투입」 행에 싣는가 — 배선★', () => {
  const src = readFileSync(
    resolve(__dirname, '../components/marketplace/TemplateDetailModal.tsx'),
    'utf-8',
  )
  /** 주석을 뺀 본문 — 머리말이 근거로 함수 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
  const body = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

  it('`templateEntryCapNote` 를 그 행의 꼬리말로 싣는다', () => {
    expect(body).toMatch(/label:\s*'1회 투입'/)
    const seg = body.slice(body.indexOf("label: '1회 투입'")).slice(0, 420)
    expect(seg).toContain('note: templateEntryCapNote({')
  })

  it('견줄 네 값을 그 호출에 함께 싣는다 — 하나라도 빠지면 견줄 수 없다', () => {
    const seg = body.slice(body.indexOf('note: templateEntryCapNote(')).slice(0, 420)
    expect(seg).toContain('entrySizeType: p.entry_size_type')
    expect(seg).toContain('entrySizeValue: p.entry_size_value')
    expect(seg).toContain('tiers: p.dca_max_tiers')
    expect(seg).toContain('assetClass: p.asset_class')
    expect(seg).toContain('capAmount: buyCapKrw')
  })

  it('그 꼬리말이 ★실제로 그려진다★ — 표에 `note` 가 선다', () => {
    expect(body).toMatch(/\{r\.note && \(/)
    expect(body).toContain('⚠ {r.note}')
  })

  it('★새 서버 조회가 0회다★ 상한은 localStorage 영속 스토어 선택자 하나로 읽는다', () => {
    expect(body).toContain("useEnvSettingsStore((st) => st.settings.perStockBuyLimit)")
    expect(body).toContain('strategyRows(stratPayload, Number(perStockBuyLimit) || 0)')
    // 이 조각이 새 API 를 부르지 않았다 — 상한을 받으려고 라우트를 추가하지 않았다
    expect(body).not.toContain('getUserSettings')
  })
})
