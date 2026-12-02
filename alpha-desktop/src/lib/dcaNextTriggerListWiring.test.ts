/**
 * 「다음 차수 물타기는 어떤 가격에서 나가는가」 — ★PC 매매화면 「전략」 목록★ 배선 시험
 * (2026-10-07 · 조각 ᵈʳᵛ-ᵈᶜᵃⁿˣᵗᵖˣ² · 형제 조각 `1e54a7ca3` 가 전략 상세를 닫은 그 한 벌)
 *
 * ★무엇을 지키는 시험인가★ 목록이 바로 위에 「평단」 을 찍어 두고(`:972`)
 * ⟪다음 물타기가 어떤 가격에서 나가는가⟫ 를 ★0글자★ 로 두는 일이 다시 생기지
 * 않게 하는 것이다. 판정·식·문장은 전략 상세와 ★같은 한 벌★(`lib/dcaNextTriggerNote`)
 * 이고 — 순수 함수 시험은 `dcaNextTriggerNote.test.ts` 가 이미 29건으로 고정한다 —
 * 이 파일은 ★그 한 벌이 목록 화면의 그 자리에 꽂혀 있는지★ 만 센다.
 * (형제 `dcaDropGateWiring.test.ts`·`halfSoldNote.test.ts` 와 같은 잣대다.)
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const LIST = join(__dirname, '../components/trading/StrategyRunList.tsx')
const read = () => readFileSync(LIST, 'utf8')
/** 주석(JSX 주석·블록·줄 주석)을 걷어낸 본문 — 주석에 적힌 이름에 속지 않는다. */
const body = (src: string) =>
  src.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('배선 — 그 한 벌이 PC 「전략」 목록에 실제로 꽂혀 있는가', () => {
  it('목록이 그 한 벌을 import 해서 부른다', () => {
    const src = read()
    expect(src).toContain("/lib/dcaNextTriggerNote'")
    expect(body(src)).toContain('dcaNextTriggerNote({')
  })

  it('★서버 칸을 그대로 넘긴다★ 화면이 기준을 다시 짓지 않는다', () => {
    const b = body(read())
    for (const pair of [
      'status: s.status',
      'buyHalted: s.buy_halted',
      'tiers: s.dca_max_tiers',
      'currentTier: s.dca_current_tier',
      'dropPct: s.dca_drop_pct',
      'lastFillPrice: s.dca_last_fill_price',
      'entryFillPrice: s.entry_fill_price',
      'assetClass: s.asset_class',
    ]) {
      expect(b).toContain(pair)
    }
  })

  it('★판정을 화면이 다시 세지 않는다★ 트리거 식이 손으로 적혀 있으면 두 벌이다', () => {
    const b = body(read())
    expect(b).not.toMatch(/dca_drop_pct\s*\/\s*100/)
    expect(b).not.toMatch(/dca_last_fill_price\s*\*/)
    // `dca_last_fill_price` 를 읽는 자리는 이 한 벌에 넘기는 그 한 줄뿐이다.
    expect((b.match(/dca_last_fill_price/g) ?? []).length).toBe(1)
  })

  it('★자리는 「평단」 바로 아래다★ 문장의 「위 「평단」」 이 가리킬 글자가 위에 선다', () => {
    const b = body(read())
    const avg = b.indexOf('>평단<')
    const note = b.indexOf('dcaNextTriggerNote({')
    expect(avg).toBeGreaterThan(-1)
    expect(note).toBeGreaterThan(avg)
    // 「등록일」 칸보다는 위다 — 같은 「전략 파라미터」 상자 안에 선다.
    expect(b.indexOf('>등록일<')).toBeGreaterThan(note)
  })

  it('★0픽셀 문을 화면이 지킨다★ `note` 가 null 이면 아무것도 안 그린다', () => {
    const b = body(read())
    const i = b.indexOf('dcaNextTriggerNote({')
    expect(b.slice(i, i + 700)).toContain('if (!note) return null')
  })

  it('★새 색 0개★ 이 목록이 이미 쓰는 그 색(`text-sky-300`)이다', () => {
    const b = body(read())
    const i = b.indexOf('dcaNextTriggerNote({')
    expect(b.slice(i, i + 900)).toContain('text-sky-300')
  })

  it('★두 벌이 되지 않게 부르는 자리는 하나다★', () => {
    const b = body(read())
    expect((b.match(/dcaNextTriggerNote\(/g) ?? []).length).toBe(1)
  })

  it('★금지표현 0건★ 이 줄 주변에 자동매매·보장 표현이 끼지 않는다', () => {
    const src = read()
    const i = src.indexOf('dcaNextTriggerNote({')
    const around = src.slice(Math.max(0, i - 2500), i + 1500)
    for (const bad of ['자동매매', '수익 보장', '원금 보장', '일임', '투자자문']) {
      expect(around).not.toContain(bad)
    }
  })
})
