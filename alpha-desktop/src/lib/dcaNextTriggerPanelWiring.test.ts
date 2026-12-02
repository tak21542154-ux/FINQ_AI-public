/**
 * 「다음 차수 물타기는 어떤 가격에서 나가는가」 — ★PC 예약매매 패널★ 배선 시험
 * (2026-10-07 · 조각 ᵈʳᵛ-ᵈᶜᵃⁿˣᵗᵖˣ³ · 형제 `1e54a7ca3`(전략 상세)·`fed02d2b6`(「전략」 목록))
 *
 * ★무엇을 지키는 시험인가★ 이 카드는 「진입 50주 @ 68,500」 을 찍어 두고
 * ⟪다음 물타기가 어떤 가격에서 나가는가⟫ 를 ★0글자★ 로 두었다
 * (`dca_last_fill_price` grep 0건 · 2026-10-07). 판정·식·문장은 상세·목록과
 * ★같은 한 벌★(`lib/dcaNextTriggerNote`)이고 — 순수 함수 시험은
 * `dcaNextTriggerNote.test.ts` 가 고정한다 — 이 파일은 ★그 한 벌이 이 패널의 그
 * 자리에 꽂혀 있는지★ 와 ★꼬리말이 가리키는 칸 이름이 화면에 실제로 찍힌
 * 글자인지★ 만 센다.
 *
 * ★이 패널에는 「평단」 이 0개다★ 그래서 기본 칸 이름을 그대로 쓰면 ⟪가리킬 글자가
 * 없는 「위」⟫ 가 된다 — 거짓이다(§178). 이 시험이 그 함정을 막는다.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { dcaNextTriggerNote } from './dcaNextTriggerNote'

const PANEL = join(__dirname, '../components/trading/ScheduledStrategyPanel.tsx')
const read = () => readFileSync(PANEL, 'utf8')
/** 주석(JSX 주석·블록·줄 주석)을 걷어낸 본문 — 주석에 적힌 이름에 속지 않는다. */
const body = (src: string) =>
  src.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('배선 — 그 한 벌이 PC 예약매매 패널에 실제로 꽂혀 있는가', () => {
  it('패널이 그 한 벌을 import 해서 부른다', () => {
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

  it('★이 패널에 「평단」 이라는 글자는 0개다 — 그래서 칸 이름을 넘긴다★', () => {
    const b = body(read())
    expect(b).not.toContain('평단')
    //: ★2026-10-09(조각 ᵈʳᵛ-ᶠⁱˡˡˢʳᶜ) — 가르는 잣대가 ⟪출처까지⟫ 본다★ 체결이 확정되고
    //:   가격만 미상인 회는 위 줄이 「진입 … @ 약 …」 을 찍는다 — 그 회엔 「진입」 이
    //:   화면에 있으므로 칸 이름을 넘긴다(화면에 없는 이름을 가리키지 않는다 · §178).
    expect(b).toContain(
      "avgLabel: entryFillQtyPending(s.entry_fill_confirmed, s.entry_fill_source) ? null : '진입'",
    )
  })

  it('★그 「진입」 은 바로 위 줄이 실제로 찍는 글자다★', () => {
    const b = body(read())
    const label = b.indexOf('진입 {scheduledQtyText(s.entry_fill_qty')
    const note = b.indexOf('dcaNextTriggerNote({')
    expect(label).toBeGreaterThan(-1)
    expect(note).toBeGreaterThan(label)
  })

  it('★접수만 된 회엔 이름을 안 부른다★ 그 글자는 「접수됨」 이고 가격은 가정값이다', () => {
    // 화면이 넘기는 두 갈래를 그대로 재현한다 — 꼬리말이 가리키는 글자가 갈린다.
    const s = {
      status: 'entered', tiers: 3, currentTier: 2, dropPct: 5,
      lastFillPrice: 67000, entryFillPrice: 68500,
    }
    expect(dcaNextTriggerNote({ ...s, avgLabel: '진입' })!).toContain('위 「진입」 68,500원')
    expect(dcaNextTriggerNote({ ...s, avgLabel: null })!).toContain('위에 찍힌 68,500원')
    expect(dcaNextTriggerNote({ ...s, avgLabel: null })!).not.toContain('「평단」')
  })

  it('★0픽셀 문을 화면이 지킨다★ `note` 가 null 이면 아무것도 안 그린다', () => {
    const b = body(read())
    const i = b.indexOf('dcaNextTriggerNote({')
    expect(b.slice(i, i + 700)).toContain('if (!note) return null')
  })

  it('★체결가가 0 인 회엔 자리를 열지도 않는다★ 위 줄이 안 서는 회다', () => {
    const b = body(read())
    const i = b.indexOf('dcaNextTriggerNote({')
    expect(b.slice(Math.max(0, i - 200), i)).toContain('s.entry_fill_price > 0')
  })

  it('★새 색 0개★ 이 패널이 이미 쓰는 그 색(`text-sky-300`)이다', () => {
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
