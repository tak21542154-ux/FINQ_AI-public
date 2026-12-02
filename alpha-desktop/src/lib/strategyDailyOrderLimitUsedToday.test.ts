/**
 * ★«오늘 이미 쓴 금액» 으로 몇 차부터 막히는지 말한다 (조각 `ᵈʳᵛ-ᵈˡʸˡⁱᵐᶜᵘᵐ` ㊀)★
 *
 * 앞 조각(`a9258a911`)의 한 줄은 서버에 그 칸이 ★0개★ 여서 늘 ⟪바닥⟫ 에서만
 * 말했다 — 「오늘 다른 주문이 0원이어도 3차부터 …」. 그런데 오늘 이미 80만원을
 * 쓴 체험판 고객은 ★1차부터★ 막힌다(일일 100만). 즉 종전 문장은 ⟪막히는 차수⟫ 를
 * 틀리게 말했다(항상 ⟪늦게⟫ 말하는 쪽으로).
 *
 * 서버는 이제 `limits.order_limits.used_today` 를 내려준다 — 그 수는 엔진이 막을
 * 때 세는 `used` 와 **같은 함수**에서 온다(`services/daily_buy_usage`).
 *
 * ★0 과 «모름» 을 섞지 않는다★ 「오늘 0원 썼다」는 ⟪재 본 사실⟫ 이고 `null` 은
 * ⟪못 쟀다⟫ 다. 머리말이 둘을 다르게 적어야 고객이 ⟪몰라서 0으로 둔 것⟫ 과
 * ⟪재 보니 0원이었던 것⟫ 을 가릴 수 있다(§178).
 *
 * 배선 시험이 함께 있는 이유: 폼이 그 칸을 ⟪실제로 읽어 넘기지⟫ 않으면 고객에게는
 * 0픽셀이고 문장은 종전 그대로다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { strategyDailyOrderLimitNote } from './strategyOrderLimitNote'

/** 줄바꿈 한 글자. 문자열 escape 없이 쓰려고 상수로 둔다. */
const NEWLINE = String.fromCharCode(10)

const PER_STOCK = 500_000   // 체험판 종목당 (`middleware/order_validator.DEFAULT_LIMITS`)
const DAILY = 1_000_000     // 체험판 일일

/** 40만원 × 3차수 — 차수별로는 종목당(50만)을 한 번도 안 넘는다. */
const base = {
  tierAmounts: [400_000, 400_000, 400_000],
  amountKnown: true,
  sizeType: 'krw' as const,
  perStockLimit: PER_STOCK,
  dailyLimit: DAILY,
  isMock: false,
}

describe('usedTodayKrw — 실제 누계로 ⟪몇 차부터⟫ 를 말한다', () => {
  it('★오늘 이미 80만원을 쓰면 1차부터 막힌다★ (종전 문장은 「3차」였다)', () => {
    const note = strategyDailyOrderLimitNote({ ...base, usedTodayKrw: 800_000 })
    expect(note).toContain('오늘 이미 매수에 800,000원을 썼으므로')
    expect(note).toContain('1차(400,000원)')
    expect(note).toContain('누계가 1,200,000원')
    // ★종전의 가정법은 사라진다★ 재 본 수를 들고 있으면 그렇게 말하지 않는다.
    expect(note).not.toContain('오늘 다른 주문이 0원이어도')
  })

  it('누계가 한도를 이미 넘겼으면 1차에서 막힌다 — 「차수를 줄이면 된다」로 읽히지 않는다', () => {
    const note = strategyDailyOrderLimitNote({
      ...base, tierAmounts: [100_000], usedTodayKrw: 1_000_000,
    })
    expect(note).toContain('1차(100,000원)')
    expect(note).toContain('누계가 1,100,000원')
  })

  it('★중간 차수에서 막히는 회도 그 차수를 집는다★ 20만을 쓰면 3차가 아니라 3차 그대로', () => {
    // 20만 + 40만 + 40만 = 100만 (딱 한도 · 엔진은 `>` 로 막으므로 통과) →
    // 3차에서 140만이 되어 막힌다.
    const note = strategyDailyOrderLimitNote({ ...base, usedTodayKrw: 200_000 })
    expect(note).toContain('3차(400,000원)')
    expect(note).toContain('누계가 1,400,000원')
  })

  it('★2차에서 막히는 회★ 40만을 쓰면 2차에서 120만이 된다', () => {
    const note = strategyDailyOrderLimitNote({ ...base, usedTodayKrw: 400_000 })
    expect(note).toContain('2차(400,000원)')
    expect(note).toContain('누계가 1,200,000원')
  })

  it('★0 은 «재 본 사실» 이다★ 「0원이어도」라는 가정법으로 적지 않는다', () => {
    const note = strategyDailyOrderLimitNote({ ...base, usedTodayKrw: 0 })
    expect(note).toContain('오늘 아직 매수에 쓴 금액이 없지만')
    expect(note).not.toContain('오늘 다른 주문이 0원이어도')
    expect(note).toContain('3차(400,000원)')
  })

  it('★«못 쟀다» 는 종전 그대로 바닥에서 말한다★ `null`', () => {
    expect(strategyDailyOrderLimitNote({ ...base, usedTodayKrw: null }))
      .toContain('오늘 다른 주문이 0원이어도')
  })

  it('★칸이 아예 없어도(낡은 백엔드) 종전 그대로다★', () => {
    expect(strategyDailyOrderLimitNote(base)).toContain('오늘 다른 주문이 0원이어도')
  })

  it('수로 읽히지 않는 값·음수는 «모름» 이다 — 서버가 고장난 수를 고객 글자로 옮기지 않는다', () => {
    for (const bad of [NaN, Infinity, -1, '800000' as unknown as number]) {
      expect(strategyDailyOrderLimitNote({ ...base, usedTodayKrw: bad }))
        .toContain('오늘 다른 주문이 0원이어도')
    }
  })

  it('★누계를 받아도 한도 안이면 0픽셀★ — 「안전하다」로 바꿔 적지 않는다', () => {
    expect(strategyDailyOrderLimitNote({
      ...base, tierAmounts: [100_000, 100_000], usedTodayKrw: 100_000,
    })).toBeNull()
  })

  it('★종목당에 막히는 차수는 누계에 쌓지 않는다★ 누계를 받은 회도 같다', () => {
    // 1차 60만은 종목당(50만)에서 먼저 막혀 **보내지지 않는다** → 누계를 쓰지 못한다.
    // 남는 것은 오늘 쓴 30만 + 2차 40만 = 70만 → 한도 안이므로 이 줄은 0픽셀이다.
    expect(strategyDailyOrderLimitNote({
      ...base, tierAmounts: [600_000, 400_000], usedTodayKrw: 300_000,
    })).toBeNull()
  })

  it('★모의계좌·금액 모름·달러는 누계를 받아도 0픽셀★ (엔진이 면제하거나 견줄 수 없다)', () => {
    const u = { usedTodayKrw: 900_000 }
    expect(strategyDailyOrderLimitNote({ ...base, ...u, isMock: true })).toBeNull()
    expect(strategyDailyOrderLimitNote({ ...base, ...u, isMock: null })).toBeNull()
    expect(strategyDailyOrderLimitNote({ ...base, ...u, amountKnown: false })).toBeNull()
    expect(strategyDailyOrderLimitNote({ ...base, ...u, sizeType: 'usdt' })).toBeNull()
    expect(strategyDailyOrderLimitNote({ ...base, ...u, sizeType: 'shares' })).toBeNull()
  })

  it('★한도 칸을 모르면 누계만으로는 말하지 않는다★ 종목당·일일 둘 다 있어야 한다', () => {
    const u = { usedTodayKrw: 900_000 }
    expect(strategyDailyOrderLimitNote({ ...base, ...u, dailyLimit: null })).toBeNull()
    expect(strategyDailyOrderLimitNote({ ...base, ...u, perStockLimit: null })).toBeNull()
  })

  it('★날마다 다시 선다는 사실은 누계를 받은 회에도 적는다★ (「영영 못 산다」 방지)', () => {
    expect(strategyDailyOrderLimitNote({ ...base, usedTodayKrw: 800_000 }))
      .toContain('날마다 다시 셉니다')
  })

  it('★「올려·상향·업그레이드」는 0글자다★ (등급 상향은 사람이 정할 몫 · `ᵈʳᵛ-ᵖᵈᵍʳᵈˡⁱᵐ²¹`)', () => {
    const note = strategyDailyOrderLimitNote({ ...base, usedTodayKrw: 800_000 }) ?? ''
    for (const w of ['올리', '상향', '업그레이드', '결제']) expect(note).not.toContain(w)
  })
})

describe('배선 — 폼이 그 칸을 실제로 읽어 넘긴다', () => {
  const form = readFileSync(
    join(__dirname, '..', 'components', 'trading', 'StrategyForm.tsx'), 'utf-8')

  it('`used_today` 를 같은 응답에서 읽는다 — 새 요청을 더 내지 않는다', () => {
    expect(form).toContain('order_limits?.used_today')
    // `fetchMyLicense()` 호출은 ★그대로 한 번★ 이다(한도 둘 + 누계를 한 응답에서 읽는다).
    expect(form.match(/fetchMyLicense\(\)/g)?.length).toBe(1)
  })

  it('두 줄이 ⟪같은 입력 객체⟫ 를 본다 — 갈라지면 한 화면이 서로 다른 말을 한다', () => {
    expect(form).toContain('strategyDailyOrderLimitNote(limitNoteInput)')
    expect(form).toContain('strategyOrderLimitNote(limitNoteInput)')
  })

  it('★그 칸이 ⟪입력 객체 안⟫ 에 실린다★ (읽어만 두고 안 넘기면 0픽셀이다)', () => {
    // ★`toContain('usedTodayKrw')` 만으로는 못 잡는다★ `useState` 분해
    //   (`const [usedTodayKrw, setUsedTodayKrw] = …`)가 같은 낱말을 들고 있어,
    //   입력 객체에서 그 줄만 지워도 초록이었다(이 시험을 되돌려 깨뜨려 확인했다).
    //   그래서 ⟪`limitNoteInput` 객체 리터럴 안⟫ 을 집어서 잰다.
    const open = form.indexOf('const limitNoteInput = {')
    expect(open).toBeGreaterThan(-1)
    const close = form.indexOf(NEWLINE + '  }', open)
    expect(close).toBeGreaterThan(open)
    const literal = form.slice(open, close)
    expect(literal).toContain('usedTodayKrw')
    // 두 한도 칸도 같은 객체에 그대로 있어야 한다(이 조각이 떨어뜨리지 않았다).
    expect(literal).toContain('perStockLimit')
    expect(literal).toContain('dailyLimit')
  })

  it('★못 쟀으면 `null` 이다★ 0 으로 떨어뜨리지 않는다(거짓이 된다)', () => {
    expect(form).toContain('used_today ?? null')
    expect(form).not.toContain('used_today ?? 0')
  })
})

describe('배선 — 백엔드가 그 칸을 내려주고, 엔진과 ⟪같은 식⟫ 을 쓴다', () => {
  const root = join(__dirname, '..', '..', '..', 'alpha-backend')
  const route = readFileSync(join(root, 'app', 'api', 'routes', 'account.py'), 'utf-8')
  const engine = readFileSync(
    join(root, 'app', 'engine', 'scheduled_strategy_engine.py'), 'utf-8')

  it('라우트가 `used_today` 를 내려준다', () => {
    expect(route).toContain('"used_today": _used_today')
  })

  it('★식은 한 벌이다★ 라우트와 엔진이 같은 함수를 읽는다', () => {
    expect(route).toContain('daily_buy_used_krw')
    expect(engine).toContain('daily_buy_used_krw')
    // 엔진 안에 두 원장 합산이 ⟪다시⟫ 인라인으로 남아 있으면 두 수가 갈라진다.
    expect(engine).not.toContain('exec_total + manual_total')
  })

  it('★못 쟀으면 칸을 비운다★ 0 을 내려주면 화면이 ⟪0원 썼다⟫ 로 읽는다', () => {
    expect(route).toContain('_used_today = None')
  })
})
