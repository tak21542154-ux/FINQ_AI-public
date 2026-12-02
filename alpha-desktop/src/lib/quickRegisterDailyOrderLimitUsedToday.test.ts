/**
 * ★PC 간편등록 두 창이 «오늘 이미 쓴 금액» 에서 셈한다 (조각 `ᵈʳᵛ-ᵈˡʸˡⁱᵐᶜᵘᵐ` ㊀′)★
 *
 * 두 창은 ⟪조건검색 간편등록⟫(`RegisterConfirmModal`)과 ⟪🎯 AI 포착종목⟫
 * (`AIRecommendations`) 이다. ㊁(`c7ab75b89`)이 두 창에 일일 한도 줄을 세웠지만,
 * 그 줄은 `used_today` 를 ★0건★ 읽어 늘 ⟪바닥⟫(「오늘 다른 주문이 0원이어도」)
 * 에서만 말했다 — 등록 폼은 ㊀(`7565956d6`)부터 실제 누계에서 셈한다.
 *
 * ★두 창은 ⟪고객이 금액을 치지 않는⟫ 자리라 틀린 차수를 더 믿는다★ 환경설정과
 * 서버 제안으로 1회 투입·차수·배수를 스스로 정해 등록하므로, 고객은 화면이 적어 준
 * 차수 말고는 셈할 근거가 없다. 바닥 문장이 틀리는 방향은 ★늘 늦게 말하는 쪽★
 * (`used ≥ 0`) — 즉 고객은 실제보다 ⟪뒤 차수⟫ 를 안전하다고 읽었다.
 *
 * 배선 시험이 함께 있는 이유: 판정은 `strategyOrderLimitNote` 한 벌에 이미 있다.
 * 이 조각의 산출은 ⟪두 창이 그 칸을 실제로 읽어 같은 입력 객체에 넘긴다⟫ 하나다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { dcaTierAmounts } from './dcaPreview'
import { strategyDailyOrderLimitNote } from './strategyOrderLimitNote'

const PER_STOCK = 500_000   // 체험판 종목당 (`middleware/order_validator.DEFAULT_LIMITS`)
const DAILY = 1_000_000     // 체험판 일일

/** 두 창이 실제로 등록하는 세 수로 그 줄을 셈한다 — `usedTodayKrw` 만 달리 준다. */
const judge = (
  plan: { entrySize: number; multiplier: number; tiers: number },
  usedTodayKrw: number | null | undefined,
) =>
  strategyDailyOrderLimitNote({
    tierAmounts: dcaTierAmounts({
      perTierAmount: plan.entrySize, multiplier: plan.multiplier, tiers: plan.tiers,
    }),
    amountKnown: true,
    sizeType: 'krw',
    perStockLimit: PER_STOCK,
    dailyLimit: DAILY,
    usedTodayKrw,
    isMock: false,
  })

/* ─────────────────────────────────────────────────────────────────────────────
   판정 — 두 창의 ⟪실제 기본값⟫ 으로 센다
   ───────────────────────────────────────────────────────────────────────────── */

describe('두 창의 기본 계획 — 오늘 쓴 금액에 따라 차수가 달라진다', () => {
  // 이 창들의 기본 1회 투입 50만원 · 차수 3 (`RegisterConfirmModal:203`).
  const DEFAULT_PLAN = { entrySize: 500_000, multiplier: 1, tiers: 3 }

  it('★오늘 80만원을 쓴 고객은 1차부터 막힌다★ 바닥 문장은 「3차」라고 적었다', () => {
    const note = judge(DEFAULT_PLAN, 800_000)
    expect(note).toContain('오늘 이미 매수에 800,000원을 썼으므로')
    expect(note).toContain('1차(500,000원)')
    expect(note).toContain('누계가 1,300,000원')
    // 종전(바닥)에는 같은 고객에게 3차라고 적었다 — 그 차이가 이 조각이다.
    expect(judge(DEFAULT_PLAN, null)).toContain('3차(500,000원)')
  })

  it('★쓴 금액이 줄면 막히는 차수가 뒤로 밀린다★ 60만 → 1차 · 40만 → 2차', () => {
    // 60만 + 50만 = 110만 > 100만 → 1차에서 이미 막힌다.
    expect(judge(DEFAULT_PLAN, 600_000)).toContain('1차(500,000원)')
    // 40만을 썼으면 1차(누계 90만)는 통과하고 2차(누계 140만)에서 막힌다.
    const note = judge(DEFAULT_PLAN, 400_000)
    expect(note).toContain('2차(500,000원)')
    expect(note).toContain('누계가 1,400,000원')
  })

  it('★오늘 0원을 쓴 회는 ⟪받은 것⟫ 으로 적는다★ 「0원이어도」라는 가정법이 아니다', () => {
    const note = judge(DEFAULT_PLAN, 0)
    expect(note).toContain('오늘 아직 매수에 쓴 금액이 없지만')
    expect(note).not.toContain('오늘 다른 주문이 0원이어도')
    expect(note).toContain('3차(500,000원)')
  })

  it('★못 쟀으면 종전 문장 그대로다★ 낡은 백엔드·조회 실패 → 바닥에서 말한다', () => {
    for (const bad of [null, undefined, NaN, -1, '800000' as unknown as number]) {
      expect(judge(DEFAULT_PLAN, bad as number | null))
        .toContain('오늘 다른 주문이 0원이어도')
    }
  })

  it('★한도 안이면 여전히 0픽셀이다★ 누계를 받았다고 없던 경고를 세우지 않는다', () => {
    // 1회 투입 20만 · 2차수 → 누계 40만. 오늘 0원이면 넘지 않는다.
    expect(judge({ entrySize: 200_000, multiplier: 1, tiers: 2 }, 0)).toBeNull()
    // 그런데 오늘 이미 70만을 썼으면 2차에서 넘는다 — ⟪이것이 바닥이 놓친 회다⟫.
    expect(judge({ entrySize: 200_000, multiplier: 1, tiers: 2 }, 700_000))
      .toContain('2차(200,000원)')
  })

  it('★종목당에 막히는 차수는 누계에 쌓지 않는다★ 누계를 받아도 그 규율은 같다', () => {
    // 1회 투입 60만(>종목당 50만) · 2차수 1배수 → 두 차수 다 종목당에서 먼저 막힌다.
    expect(judge({ entrySize: 600_000, multiplier: 1, tiers: 2 }, 900_000)).toBeNull()
  })
})

/* ─────────────────────────────────────────────────────────────────────────────
   배선 — 두 창이 그 칸을 실제로 읽어 같은 입력 객체에 넘기는가
   ───────────────────────────────────────────────────────────────────────────── */

/**
 * ★`toContain('usedTodayKrw')` 만으로는 못 잡는다★ `useState` 분해
 * (`const [usedTodayKrw, setUsedTodayKrw] = …`)가 같은 낱말을 들고 있어, 입력
 * 객체에서 그 줄을 지워도 초록이 된다(등록 폼 조각이 그 함정에 한 번 걸렸다).
 * 그래서 ⟪`limitNoteInput` 객체 리터럴 안⟫ 만 떼어 내 센다 — 중괄호를 짝지어
 * 자른다(`dcaTierAmounts({…})` 가 안에 있어 첫 `}` 로 자르면 끊긴다).
 */
const limitNoteInputLiteral = (src: string): string => {
  const at = src.indexOf('const limitNoteInput = {')
  expect(at).toBeGreaterThan(0)
  const open = src.indexOf('{', at)
  let depth = 0
  for (let i = open; i < src.length; i += 1) {
    if (src[i] === '{') depth += 1
    else if (src[i] === '}') {
      depth -= 1
      if (depth === 0) return src.slice(open, i + 1)
    }
  }
  throw new Error('limitNoteInput 객체 리터럴의 닫는 중괄호를 못 찾았다')
}

const WINDOWS: ReadonlyArray<{ name: string; path: readonly string[] }> = [
  { name: '조건검색 간편등록', path: ['components', 'condition', 'RegisterConfirmModal.tsx'] },
  { name: '🎯 AI 포착종목', path: ['components', 'trading', 'AIRecommendations.tsx'] },
]

describe.each(WINDOWS)('배선 — $name 창이 «오늘 쓴 금액» 을 읽는다', ({ path }) => {
  const src = readFileSync(join(__dirname, '..', ...path), 'utf-8')

  it('★같은 응답에서 함께 읽는다 — 새 요청을 더 내지 않는다★', () => {
    expect(src).toContain('order_limits?.used_today')
    expect(src.match(/fetchMyLicense\(\)/g)?.length).toBe(1)
  })

  it('★`0` 으로 떨어뜨리지 않는다★ 「못 쟀다」와 「재 보니 0원」은 다른 일이다', () => {
    expect(src).toContain('used_today ?? null')
    expect(src).not.toContain('used_today ?? 0')
  })

  it('★조회가 실패하면 `null` 로 되돌린다★ 앞선 값이 남아 거짓을 말하지 않는다', () => {
    expect(src).toContain('setUsedTodayKrw(null)')
  })

  it('★그 칸이 같은 입력 객체에 들어간다★ (두 줄이 갈라지지 않는다)', () => {
    expect(limitNoteInputLiteral(src)).toContain('usedTodayKrw')
  })

  it('막지 않는다 — 제출 경로·요청 본문에 이 칸이 0건이다', () => {
    const body = src.slice(src.indexOf('const handleRegister'))
    const upToCreate = body.slice(0, body.indexOf('createScheduled') + 400)
    expect(upToCreate).not.toContain('usedTodayKrw')
  })
})
