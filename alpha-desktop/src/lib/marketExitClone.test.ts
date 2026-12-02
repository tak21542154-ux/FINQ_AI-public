/**
 * PC '내 것으로 복제' 의 «청산 주문(`use_market_exit`)» — 데스크톱 (2026-10-14)
 *
 * 폼의 등록 본문이 `use_market_exit: true` 를 못박고 프리필에 이 칸이 0줄이어서,
 * ⟪지정가 청산⟫ 으로 공유된 템플릿을 PC 로 복제하면 **시장가 전략**이 등록됐다
 * (폰은 `marketplacePrefill.ts` 가 같은 값을 살린다). 마켓 상세의 설정 표는
 * 2026-10-14 부터 그 템플릿을 「지정가 (체결되지 않을 수 있음)」 라고 적는다 —
 * 표가 지정가라 적어 두고 복제는 시장가로 하는 어긋남을 이 판정이 닫는다.
 */
import { describe, it, expect } from 'vitest'
import {
  marketExitTemplateClone,
  marketExitTemplateCloneShort,
  MARKET_EXIT_CLONE_FALLBACK,
  MARKET_EXIT_FORM_CHOICES,
  MARKET_EXIT_LIMIT_FIELD_NOTE,
  marketExitFieldNote,
} from './marketExitClone'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { marketExitRowVerdict } from './marketplaceMarketExitRow'

describe('marketExitClone', () => {
  it('지정가 템플릿은 복제한 값을 지킨다 — 종전에는 시장가로 바뀌었다', () => {
    const r = marketExitTemplateClone({ useMarketExit: false })
    expect(r.outcome).toBe('limit')
    expect(r.sent).toBe(false)
  })

  it('지정가 템플릿에는 토스트·폼 두 자리에 글자가 선다(몰래 지키지 않는다)', () => {
    const r = marketExitTemplateClone({ useMarketExit: false })
    expect(r.short).toBeTruthy()
    expect(r.short).toContain('지정가')
    expect(r.note).toBeTruthy()
    expect(r.note).toContain('지정가')
    // ★바꿀 수 있는 자리를 적는다 — 그 자리는 이제 이 앱 안이다★ 2026-10-14 까지는
    // 「이 폼에는 칸이 없어 … 모바일 앱으로」 였다(그때는 그것이 사실이었다).
    expect(r.note).toContain('상세설정')
    expect(r.note).toContain('청산 주문')
    // 가리키는 글자는 폼 칸에 실제로 서는 그 글자다(없는 선택지를 가리키지 않는다).
    expect(r.note).toContain(MARKET_EXIT_FORM_CHOICES[0].label)
    // 더는 모바일 앱으로 보내지 않는다.
    expect(r.note).not.toContain('모바일 앱')
    // 금액·수익률은 한 글자도 말하지 않는다(§178).
    expect(r.note).not.toMatch(/원|％|%|수익률/)
  })

  it('시장가 템플릿은 종전과 한 글자도 다르지 않다(침묵 · 폼이 보내던 값 그대로)', () => {
    const r = marketExitTemplateClone({ useMarketExit: true })
    expect(r.outcome).toBe('market')
    expect(r.sent).toBe(true)
    expect(r.short).toBeNull()
    expect(r.note).toBeNull()
  })

  it('칸이 없는 옛 게시본은 종전대로 등록하고 침묵한다(§178 — 서버 기본값으로 단정하지 않는다)', () => {
    for (const v of [undefined, null]) {
      const r = marketExitTemplateClone({ useMarketExit: v as never })
      expect(r.outcome).toBe('absent')
      expect(r.sent).toBe(MARKET_EXIT_CLONE_FALLBACK)
      expect(r.sent).toBe(true)
      expect(r.short).toBeNull()
      expect(r.note).toBeNull()
    }
  })

  it('말하는 회는 상세 표가 행을 세우는 회와 어긋나지 않는다', () => {
    // 표가 「지정가」 라 적는 회에만 복제 고지가 선다 — 두 화면이 같은 값을 본다.
    for (const v of [true, false, undefined]) {
      const row = marketExitRowVerdict({ useMarketExit: v as never })
      const clone = marketExitTemplateClone({ useMarketExit: v as never })
      expect(clone.short !== null).toBe(row.kind === 'limit')
    }
  })

  it('폼 칸의 두 갈래는 상세 표가 쓰는 그 글자다(어휘가 두 벌로 갈라지지 않는다)', () => {
    expect(MARKET_EXIT_FORM_CHOICES).toHaveLength(2)
    // 권장하는 쪽(시장가 · 폼 기본값)이 먼저 선다.
    expect(MARKET_EXIT_FORM_CHOICES[0].sent).toBe(MARKET_EXIT_CLONE_FALLBACK)
    expect(MARKET_EXIT_FORM_CHOICES[1].sent).toBe(false)
    for (const c of MARKET_EXIT_FORM_CHOICES) {
      expect(c.label).toBe(marketExitRowVerdict({ useMarketExit: c.sent }).value)
      expect(c.label).toBeTruthy()
    }
    // 금액·수익률은 한 글자도 없다(§178).
    for (const c of MARKET_EXIT_FORM_CHOICES) expect(c.label).not.toMatch(/원|%|수익률/)
  })

  it('short 는 판정의 그 한 줄이다(두 벌로 갈라지지 않는다)', () => {
    for (const v of [true, false, undefined]) {
      expect(marketExitTemplateCloneShort({ useMarketExit: v as never }))
        .toBe(marketExitTemplateClone({ useMarketExit: v as never }).short)
    }
  })
})

describe('★배선 — PC 폼·마켓 상세가 이 판정을 실제로 쓴다★', () => {
  const form = readFileSync(join(__dirname, '../components/trading/StrategyForm.tsx'), 'utf-8')
  const modal = readFileSync(join(__dirname, '../components/marketplace/TemplateDetailModal.tsx'), 'utf-8')

  it('등록 본문이 `true` 를 못박지 않는다 — 복제한 값을 싣는다', () => {
    // 이 줄이 되살아나면 지정가 템플릿이 다시 말없이 시장가로 등록된다.
    expect(form).not.toContain('use_market_exit: true')
    expect(form).toContain('use_market_exit: marketExit')
  })

  it('프리필이 이 판정으로 폼 값을 정한다(칸이 0개라 여기서만 정해진다)', () => {
    expect(form).toContain('marketExitTemplateClone({ useMarketExit: t.use_market_exit })')
    expect(form).toContain('setMarketExit(mktExit.sent)')
  })

  it('지정가로 등록되는 회에는 폼에 글자가 선다(몰래 등록하지 않는다 · §178)', () => {
    expect(form).toContain('setMarketExitNote(mktExit.note)')
    expect(form).toContain('{marketExitNote}')
  })

  it('마켓 상세의 복제 토스트도 같은 벌로 말한다', () => {
    expect(modal).toContain('marketExitTemplateCloneShort')
  })

  /* ★조각 ㊀ — 폼에 ⟪고칠 칸⟫ 이 섰다(2026-10-14)★ 순수함수 시험만으로는 칸이
     다시 빠져도 초록이므로, 그 칸이 ⒜ 이 상태를 쥐고 ⒝ 글자를 다시 짓지 않고
     ⒞ 매도 칸 줄들 사이에 서고 ⒟ 기본값을 바꾸지 않는가 를 소스로 센다. */
  it('「청산 주문」 칸이 폼에 선다 — 고객이 이 앱에서 고칠 수 있다', () => {
    expect(form).toContain('<Row label="청산 주문"')
    // 그 칸이 바로 이 상태를 쥔다(읽기 전용 표시가 아니다).
    expect(form).toMatch(/value=\{marketExit \? '1' : '0'\}/)
    expect(form).toContain("setMarketExit(e.target.value === '1')")
  })

  it('칸의 두 갈래를 폼이 다시 짓지 않는다(상세 표와 같은 한 벌을 돌린다)', () => {
    expect(form).toContain('MARKET_EXIT_FORM_CHOICES.map')
    // 폼 안에 글자 사본을 만들면 상세 표와 갈라진다.
    expect(form).not.toContain('체결 우선')
    expect(form).not.toContain('체결되지 않을 수 있음')
  })

  it('자리는 ⟪어느 선에서 파는가⟫ 줄들 다음, 반복매매 앞이다', () => {
    const cut = form.indexOf('<Row label="손절선"')
    const mk = form.indexOf('<Row label="청산 주문"')
    const rec = form.indexOf('<Row label="반복매매"')
    expect(cut).toBeGreaterThan(0)
    expect(mk).toBeGreaterThan(cut)
    expect(rec).toBeGreaterThan(mk)
  })

  it('기본값은 종전 그 값이다 — 이 칸을 안 건드린 등록의 요청 본문이 어제와 같다', () => {
    expect(form).toContain('useState(MARKET_EXIT_CLONE_FALLBACK)')
    expect(MARKET_EXIT_CLONE_FALLBACK).toBe(true)
  })

  it('칸을 직접 고치면 복제 고지를 지운다(읽고 판단한 뒤의 줄은 남기지 않는다)', () => {
    expect(form).toContain("setMarketExit(e.target.value === '1'); setMarketExitNote(null)")
  })

  /* ★조각 ㊂ — 픽셀로 쟀다(`_measure_mktexitsel.cjs`)★ 두 가지가 났다 ::
     ⑴ 라벨이 위로 올라간 회(주문열은 전부 그렇다)의 `.finq-row` 는 column flex +
       `items-start` 라 컨트롤칸의 가로가 shrink-to-fit 이다 ⟹ 칸이 ⟪가장 긴 선택지⟫
       폭으로 벌어져 ★행 밖으로 7~150px 삐져나갔다★(24회 전부). `fill` 이 그것을 닫는다.
     ⑵ 닫은 뒤에도 글말은 잘린다(최악 18자 중 6자) — 잘려 나가는 것이 ⟪왜 위험한가⟫
       를 적은 괄호라, 그 말을 칸 아래 한 줄로 되돌려 놓는다. */
  it('기본값(시장가)에서는 칸 아래가 0픽셀이다 — 평소 등록 화면이 안 바뀐다', () => {
    expect(marketExitFieldNote(true)).toBeNull()
  })

  it('지정가를 고른 회에는 잘려 나간 그 말이 칸 아래에 선다', () => {
    const n = marketExitFieldNote(false)
    expect(n).toBe(MARKET_EXIT_LIMIT_FIELD_NOTE)
    // 잘리는 괄호가 말하던 바로 그 사실 — 체결되지 않을 수 있다는 것.
    expect(n).toContain('체결되지 않')
    // 되돌릴 길도 같은 줄에서 말한다(글자는 선택지 글말과 같은 한 벌이다).
    expect(n).toContain(MARKET_EXIT_FORM_CHOICES[0].label)
  })

  it('그 줄을 폼이 그린다 — 칸 값으로만 갈린다(새 상태를 만들지 않았다)', () => {
    expect(form).toContain('marketExitFieldNote(marketExit)')
    // 글자 사본을 폼에 두면 선택지 글말과 갈린다.
    expect(form).not.toContain(MARKET_EXIT_LIMIT_FIELD_NOTE)
  })

  it('「청산 주문」 행이 `fill` 을 쓴다 — 칸이 행 밖으로 안 나간다', () => {
    // `Row` 가 그 손잡이를 갖는가(없으면 `fill` 이 조용히 무시된다).
    expect(form).toContain("fill ? ' w-full' : ''")
    expect(form).toContain('<Row label="청산 주문" fill')
    // 번진 범위를 센다 — 이 행과 「보유선」 행 ★둘★ 이다(보유선은 조각
    // ᵈʳᵛ-ʰˡᵈˢᵉˡʷⁱᵈᵉ 에서 같은 병으로 재서 같이 닫았다 · `holdLineSelectWidth.test.ts`).
    expect(form.match(/<Row label="[^"]*" fill/g)).toHaveLength(2)
  })
})
