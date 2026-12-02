// leverageEntryNote — 전략 등록 폼의 증거금(레버리지) 고지 회귀
//
// ★왜 있는가★ 랜딩(`trial.php:1418` · 서버 `trial.py:243`)은 가입 전부터
// 「레버리지 자산군 — 이익도 손실도 배로 커짐」 을 말하는데, 정작 전략을 거는
// 등록 폼은 그 사실을 0글자로 두었다. 엔진은 레버리지를 모르고
// (`scheduled_strategy_engine.py` 에 `leverage`·`liquidat` 0건) 하방 보호가
// 손절선 하나인데, 거래소는 그 선에 닿기 전에 강제청산할 수 있다.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { resolve } from 'path'
import { leverageEntryNote, leveragedAssetClass, LEVERAGED_ASSET_CLASSES } from './leverageEntryNote'

describe('leveragedAssetClass', () => {
  it('글로벌 선물만 참이다 — 서버 `MARKETS` 가 `leverage` 를 싣는 자산군이 그 하나다', () => {
    expect(leveragedAssetClass('futures')).toBe(true)
    for (const ac of ['stock', 'us_stock', 'crypto', 'spot', 'kr_futures', 'kr_options']) {
      expect(leveragedAssetClass(ac)).toBe(false)
    }
  })

  it('모르는 값·빈값은 참이 아니다 — 모르는 것을 위험하다고 단정하지 않는다(§178)', () => {
    expect(leveragedAssetClass(null)).toBe(false)
    expect(leveragedAssetClass(undefined)).toBe(false)
    expect(leveragedAssetClass('')).toBe(false)
    expect(leveragedAssetClass('일어날 수 없는 자산군')).toBe(false)
  })
})

describe('leverageEntryNote', () => {
  it('레버리지 자산군이 아니면 `null` — 그 폼은 한 글자도 안 바뀐다', () => {
    for (const ac of ['stock', 'us_stock', 'crypto', 'spot', 'kr_futures', 'kr_options', null, undefined]) {
      expect(leverageEntryNote(ac)).toBeNull()
    }
  })

  it('글로벌 선물에서는 ⟪강제청산⟫ 과 ⟪배수를 정하는 자리⟫ 를 같이 말한다', () => {
    const note = leverageEntryNote('futures')
    expect(note).not.toBeNull()
    expect(note).toContain('글로벌 선물')
    expect(note).toContain('증거금(레버리지) 거래')
    // ★이 줄이 있는 이유다★ 손절선이 한 번도 안 쓰일 수 있다는 사실.
    expect(note).toContain('손절선에 닿기 전에 거래소가 강제청산')
    // 막힌다는 말로 끝내지 않는다 — 배수를 어디서 정하는지까지 말한다.
    expect(note).toContain('[코인 선물] 주문 화면')
  })

  it('★배수를 숫자로 단정하지 않는다(§178)★ 체험 3배와 실계좌 설정값이 다르다', () => {
    const note = leverageEntryNote('futures') as string
    // 「3배」·「10배」 같은 수를 적으면 모의투자 값을 실계좌 사실로 말하는 것이 된다.
    expect(note).not.toMatch(/\d+\s*배/)
  })

  it('굵게 다는 꼴이 형제 고지들과 같다 — `**…**` 쌍이 맞아야 `splitBoldParts` 가 가른다', () => {
    const note = leverageEntryNote('futures') as string
    expect((note.match(/\*\*/g) ?? []).length % 2).toBe(0)
    expect((note.match(/\*\*/g) ?? []).length).toBeGreaterThan(0)
  })
})

describe('배선 — 등록 폼이 이 판정을 그대로 쓴다', () => {
  const src = readFileSync(
    resolve(__dirname, '../components/trading/StrategyForm.tsx'),
    'utf-8',
  )

  it('폼이 `leverageEntryNote(assetClass)` 를 부른다 — 자기 식을 따로 세우지 않는다', () => {
    expect(src).toContain("import { leverageEntryNote } from '../../lib/leverageEntryNote'")
    expect(src).toContain('leverageEntryNote(assetClass)')
  })

  it('그 줄이 ★형제 고지 상자에 실제로 실린다★ — 만들고 안 그리면 0픽셀이다', () => {
    // 그 상자는 판정 목록을 두 번 펼친다(조건 + 렌더). 둘 다에 있어야 뜬다.
    expect(src.split('...leverageNotes]').length - 1).toBe(2)
  })

  it('서버가 레버리지를 싣는 자산군이 늘면 상수 한 곳만 고치면 된다', () => {
    expect([...LEVERAGED_ASSET_CLASSES]).toEqual(['futures'])
  })
})
