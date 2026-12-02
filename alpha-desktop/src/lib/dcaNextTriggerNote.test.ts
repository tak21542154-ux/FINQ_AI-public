/**
 * 「하락폭 N%」 가 무엇에서 재는 N% 인가 — 판정·배선 시험 (2026-10-07 · 조각 ᵈʳᵛ-ᵈᶜᵃⁿˣᵗᵖˣ)
 *
 * ★무엇을 지키는 시험인가★ 엔진의 다음 차수 문(`_dca_should_add`)과 ★같은 식★ 을
 * 화면이 쓰는지다. 그 문은 「직전 차수 체결가」 에서 재는데(`engine:3125`~`:3128`)
 * 이 상세는 바로 위 상자에 「평단」 을 큰 숫자로 찍어 두고 「하락폭 5%」 다섯 글자만
 * 적었다 — 고객이 둘을 곱해 ⟪평단에서 5% 아래⟫ 로 읽는 것이 자연스러운 자리였다.
 *
 * ★순수 함수 시험만으로는 못 잡는다★ 아래 `배선` 묶음은 화면 소스를 실제로 읽어
 * 그 한 벌이 ★그 자리에 꽂혀 있는지★ 를 센다 — 함수만 멀쩡하고 화면이 안 부르면
 * 고객 화면은 종전대로 0글자다(형제 `halfSoldNote.test.ts`·`buyAtCloseWiring.test.ts`
 * 와 같은 잣대다).
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  dcaNextTriggerApplies,
  dcaNextTriggerNote,
  dcaNextTriggerPrice,
} from './dcaNextTriggerNote'

/** 2차까지 들어간 국내주식 전략 — 평단과 기준가가 ★갈라진★ 상태다. */
const tier2 = {
  status: 'entered',
  buyHalted: false,
  tiers: 3,
  currentTier: 2,
  dropPct: 5,
  lastFillPrice: 67000,
  entryFillPrice: 68500,
  assetClass: 'stock',
}

describe('dcaNextTriggerPrice — 엔진과 같은 식으로 센다', () => {
  it('기준은 「직전 차수 체결가」 이고 거기서 하락폭을 뺀다', () => {
    // 엔진: base = dca_last_fill_price or entry_fill_price → 67000 × 0.95
    expect(dcaNextTriggerPrice(tier2)).toBeCloseTo(63650, 6)
  })

  it('★평단으로 셈하지 않는다★ 평단으로 쟀다면 65,075 였다', () => {
    expect(dcaNextTriggerPrice(tier2)).not.toBeCloseTo(68500 * 0.95, 6)
  })

  it('직전 차수 체결가가 0(미확인)이면 평단으로 떨어진다 — `or` 순서까지 엔진과 같다', () => {
    expect(dcaNextTriggerPrice({ ...tier2, lastFillPrice: 0 })).toBeCloseTo(68500 * 0.95, 6)
    expect(dcaNextTriggerPrice({ ...tier2, lastFillPrice: undefined })).toBeCloseTo(68500 * 0.95, 6)
  })

  it('둘 다 못 읽으면 침묵한다 — 엔진도 `base <= 0` 에 False 다', () => {
    expect(dcaNextTriggerPrice({ ...tier2, lastFillPrice: 0, entryFillPrice: 0 })).toBeNull()
    expect(dcaNextTriggerPrice({ ...tier2, lastFillPrice: null, entryFillPrice: null })).toBeNull()
  })

  it('수가 아닌 값을 수로 세지 않는다(§178)', () => {
    for (const v of [NaN, Infinity, -1, '67000' as unknown as number, {} as unknown as number]) {
      expect(dcaNextTriggerPrice({ ...tier2, lastFillPrice: v, entryFillPrice: 0 })).toBeNull()
    }
  })
})

describe('엔진이 그 문을 ⟪지금⟫ 평가하는 갈래에서만 적는다', () => {
  it('`entered` 하나뿐이다 — 그 문은 그 갈래 안에만 있다(`engine:4739`)', () => {
    expect(dcaNextTriggerNote(tier2)).not.toBeNull()
    for (const status of [
      'pending_entry', 'entering', 'exiting', 'paused', 'exited', 'expired', 'cancelled', '', undefined, null,
    ]) {
      expect(dcaNextTriggerNote({ ...tier2, status })).toBeNull()
    }
  })

  it('매수정지면 0픽셀 — 엔진이 그 회에 이 문을 건너뛴다(`engine:4794`)', () => {
    expect(dcaNextTriggerNote({ ...tier2, buyHalted: true })).toBeNull()
  })

  it('★`true` 그 값만 센다★ 「1」·「\'true\'」 로 말을 지우지 않는다', () => {
    for (const v of [1, 'true', {}] as unknown as (boolean | null)[]) {
      expect(dcaNextTriggerNote({ ...tier2, buyHalted: v })).not.toBeNull()
    }
  })

  it('회차 1 이하는 물타기가 아니다', () => {
    for (const tiers of [1, 0, undefined, null]) {
      expect(dcaNextTriggerNote({ ...tier2, tiers, currentTier: 0 })).toBeNull()
    }
  })

  it('하락 트리거 0 이하는 0픽셀 — 엔진도 2차 이후를 평가조차 않고(`engine:3121`) 그 사유는 게이트 줄이 말한다', () => {
    for (const dropPct of [0, -5, undefined, null]) {
      expect(dcaNextTriggerNote({ ...tier2, dropPct })).toBeNull()
    }
  })

  it('남은 차수가 없으면 0픽셀 — 「남은 차수가 없습니다」 로 바꿔 적지 않는다', () => {
    expect(dcaNextTriggerNote({ ...tier2, currentTier: 3 })).toBeNull()
    expect(dcaNextTriggerNote({ ...tier2, currentTier: 9 })).toBeNull()
  })

  it('아직 1차도 안 센 회(`0`)에는 2차가 아니라 ★1차★ 를 세지 않는다 — 다음은 1차다', () => {
    // 진입이 체결돼 `entered` 이면 엔진은 `dca_current_tier` 를 1 로 적어 두므로
    // (`engine:2413` 근처) 0 은 구버전 행이다. 그 회에도 엔진의 셈은 `0 >= 3` 이
    // 거짓이라 문이 열려 있다 — 화면도 침묵하지 않고 ★엔진이 부르는 이름★ 을 쓴다.
    expect(dcaNextTriggerNote({ ...tier2, currentTier: 0 })).toContain('다음 1차 물타기')
  })

  it('`applies` 와 `note` 는 한 글자도 엇갈리지 않는다', () => {
    for (const status of ['entered', 'entering', 'exited', 'paused']) {
      for (const currentTier of [0, 2, 3]) {
        for (const dropPct of [0, 5]) {
          const input = { ...tier2, status, currentTier, dropPct }
          expect(dcaNextTriggerApplies(input)).toBe(dcaNextTriggerNote(input) !== null)
        }
      }
    }
  })
})

describe('문장 — 엔진이 보는 자리를 그대로 적는다', () => {
  it('트리거 가격·기준가·하락폭 셋을 다 적는다', () => {
    const note = dcaNextTriggerNote(tier2)!
    expect(note).toContain('63,650원')       // 67,000 × 0.95
    expect(note).toContain('67,000원')       // 직전 차수 체결가
    expect(note).toContain('5% 하락')
    expect(note).toContain('직전 차수 체결가')
  })

  it('평단과 갈라진 회에는 ★그 사실★ 과 평단 수를 같이 적는다', () => {
    const note = dcaNextTriggerNote(tier2)!
    expect(note).toContain('68,500원')
    expect(note).toContain('「평단」')
    expect(note).toContain('기준이 아닙니다')
  })

  it('★1차까지는 두 칸이 같은 수다 — 갈라졌다고 적으면 거짓이다(`engine:2413`·`:2421`)★', () => {
    const note = dcaNextTriggerNote({ ...tier2, currentTier: 1, lastFillPrice: 70000, entryFillPrice: 70000 })!
    expect(note).toContain('다음 2차 물타기')
    expect(note).not.toContain('기준이 아닙니다')
  })

  it('평단을 못 잰 회(0)에는 평단 토막을 안 붙인다 — 「—」 를 수처럼 적지 않는다(§178)', () => {
    const note = dcaNextTriggerNote({ ...tier2, entryFillPrice: 0 })!
    expect(note).toContain('63,650원')
    expect(note).not.toContain('기준이 아닙니다')
    expect(note).not.toContain('—')
  })

  it('★방향을 단정하지 않는다★ 평단이 기준보다 아래인 회에는 그렇게 적는다', () => {
    const below = dcaNextTriggerNote({ ...tier2, entryFillPrice: 66000 })!
    expect(below).toContain('66,000원 이 기준보다 아래에 있습니다')
    expect(dcaNextTriggerNote(tier2)!).toContain('68,500원 이 기준보다 위에 있습니다')
  })

  // ── ★꼬리말이 가리키는 칸 이름 — 화면에 실제로 찍힌 글자만 부른다(§178)★ ──
  //    예약매매 패널에는 「평단」 이 0개이고 같은 수를 「진입 … @ 가격」 으로 찍는다.

  it('★안 넘기면 「평단」 이다★ 전략 상세·「전략」 목록은 그 글자가 화면에 서 있다', () => {
    expect(dcaNextTriggerNote(tier2)!).toContain('★위 「평단」 68,500원 기준이 아닙니다★')
  })

  it('★칸 이름을 넘기면 그 글자를 가리킨다★ 예약매매 패널의 「진입」', () => {
    const note = dcaNextTriggerNote({ ...tier2, avgLabel: '진입' })!
    expect(note).toContain('★위 「진입」 68,500원 기준이 아닙니다★')
    expect(note).not.toContain('「평단」')
  })

  it('★`null` 이면 이름을 부르지 않는다 — 화면에 없는 칸을 가리키지 않는다★', () => {
    const note = dcaNextTriggerNote({ ...tier2, avgLabel: null })!
    expect(note).toContain('★위에 찍힌 68,500원 기준이 아닙니다★')
    expect(note).not.toContain('「평단」')
    expect(note).not.toContain('「」')
  })

  it('★빈 글자·공백만 넘긴 회도 이름을 부르지 않는다★ 「위 「」」 는 아무 말도 아니다', () => {
    for (const label of ['', '   ']) {
      const note = dcaNextTriggerNote({ ...tier2, avgLabel: label })!
      expect(note).toContain('★위에 찍힌 68,500원 기준이 아닙니다★')
      expect(note).not.toContain('「」')
    }
  })

  it('★칸 이름은 머리 문장을 한 글자도 바꾸지 않는다★ 트리거·기준가·하락폭은 그대로다', () => {
    const base = dcaNextTriggerNote(tier2)!
    const head = base.split('★')[0]
    for (const avgLabel of ['진입', null, undefined]) {
      expect(dcaNextTriggerNote({ ...tier2, avgLabel })!.startsWith(head)).toBe(true)
    }
  })

  it('★자산군을 보고 찍는다★ 1원 미만 코인이 0 으로 사라지지 않는다', () => {
    const note = dcaNextTriggerNote({
      ...tier2, assetClass: 'spot', lastFillPrice: 0.00002, entryFillPrice: 0.000021,
    })!
    expect(note).toContain('$0.000019')
    expect(note).not.toContain('$0 ')
  })

  it('해외주식은 달러로, 국내 선물은 pt 로 찍는다 — 표기를 새로 만들지 않았다', () => {
    expect(dcaNextTriggerNote({ ...tier2, assetClass: 'us_stock', lastFillPrice: 200, entryFillPrice: 210 })!)
      .toContain('$190')
    expect(dcaNextTriggerNote({ ...tier2, assetClass: 'kr_futures', lastFillPrice: 400, entryFillPrice: 410 })!)
      .toContain('380.00pt')
  })

  it('새 낱말을 0글자 지었다 — 엔진이 알림에 쓰는 「물타기 N차」 그 글자다', () => {
    expect(dcaNextTriggerNote(tier2)!).toMatch(/물타기/)
    expect(dcaNextTriggerNote(tier2)!).toMatch(/3차/)
  })
})

describe('배선 — 이 한 벌이 PC 전략 상세의 「하락폭」 상자에 실제로 꽂혀 있는가', () => {
  const PANEL = join(__dirname, '../components/trading/StrategyPanel.tsx')
  const read = (p: string) => readFileSync(p, 'utf8')
  /** 주석(JSX 주석·줄 주석)을 걷어낸 본문 — 주석에 적힌 이름에 속지 않는다. */
  const body = (src: string) =>
    src.replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

  it('상세가 그 한 벌을 import 해서 부른다', () => {
    const src = read(PANEL)
    expect(src).toContain("/lib/dcaNextTriggerNote'")
    expect(body(src)).toContain('dcaNextTriggerNote(')
  })

  it('★서버 칸을 그대로 넘긴다★ 화면이 기준을 다시 짓지 않는다', () => {
    const b = body(read(PANEL))
    for (const pair of [
      'status: selected.status',
      'buyHalted: selected.buy_halted',
      'tiers: selected.dca_max_tiers',
      'currentTier: selected.dca_current_tier',
      'dropPct: selected.dca_drop_pct',
      'lastFillPrice: selected.dca_last_fill_price',
      'entryFillPrice: selected.entry_fill_price',
      'assetClass: selected.asset_class',
    ]) {
      expect(b).toContain(pair)
    }
  })

  it('★판정을 화면이 다시 세지 않는다★ 트리거 식이 화면에 손으로 적혀 있으면 두 벌이다', () => {
    const b = body(read(PANEL))
    expect(b).not.toMatch(/dca_drop_pct\s*\/\s*100/)
    expect(b).not.toMatch(/dca_last_fill_price\s*\*/)
    // `dca_last_fill_price` 를 읽는 자리는 이 한 벌에 넘기는 그 한 줄뿐이다.
    expect((b.match(/dca_last_fill_price/g) ?? []).length).toBe(1)
  })

  it('★같은 상자 안이다★ 「하락폭」 칸과 같은 「전략 파라미터」 상자에 선다', () => {
    const src = read(PANEL)
    const box = src.indexOf('전략 파라미터')
    const drop = src.indexOf("label: '하락폭'", box)
    const note = src.indexOf('dcaNextTriggerNote({', drop)
    expect(box).toBeGreaterThan(-1)
    expect(drop).toBeGreaterThan(box)
    expect(note).toBeGreaterThan(drop)
  })

  it('★0픽셀 문을 화면이 지킨다★ `note` 가 null 이면 아무것도 안 그린다', () => {
    const b = body(read(PANEL))
    const i = b.indexOf('dcaNextTriggerNote({')
    expect(b.slice(i, i + 700)).toContain('if (!note) return null')
  })

  it('★이 줄의 색은 이 패널이 이미 쓰는 그 색이다★ 새 색 0개', () => {
    const b = body(read(PANEL))
    const i = b.indexOf('dcaNextTriggerNote({')
    expect(b.slice(i, i + 900)).toContain('text-sky-300')
  })

  it('★엔진의 식이 바뀌면 이 시험이 빨개진다★ 백엔드 소스를 직접 읽어 대조한다', () => {
    const engine = read(join(__dirname, '../../../alpha-backend/app/engine/scheduled_strategy_engine.py'))
    // 기준가의 `or` 순서와 트리거 식 — 이 한 벌이 베낀 바로 그 두 줄이다.
    expect(engine).toContain('base = strategy.dca_last_fill_price or strategy.entry_fill_price')
    expect(engine).toContain('trigger = base * (1 - strategy.dca_drop_pct / 100.0)')
    expect(engine).toContain('return current_price <= trigger')
    // 그 문을 건너뛰는 매수정지 갈래 — 화면의 `buyHalted` 문이 베낀 그 줄이다.
    expect(engine).toContain('if not buy_halted and _dca_should_add(strategy, current_price)')
  })

  it('★서버가 그 칸을 내려주고 있다★ 라우트 소스를 직접 읽어 센다', () => {
    const route = read(join(__dirname, '../../../alpha-backend/app/api/routes/scheduled_strategy.py'))
    expect(route).toContain('"dca_last_fill_price"')
    expect(route).toContain('"dca_current_tier"')
  })
})
