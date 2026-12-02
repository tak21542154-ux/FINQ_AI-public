/**
 * ★「내 라이선스」가 ⟪오늘 얼마 썼고 얼마 남았는가⟫ 를 말하는지 잰다 (2026-10-09)★
 *
 * ★고객이 겪던 일★ 등록 전 경고(`lib/strategyOrderLimitNote`)는 「오늘 이미 매수에
 * N원을 썼으므로 …」 까지 말한 뒤 마지막 문장으로 ★「한도는 「🔑 내 라이선스」에서
 * 볼 수 있습니다.」★ 라고 이 창을 가리킨다. 그런데 이 창은 한도 네 줄만 그렸고
 * `used_today` 는 ★grep 0건★ 이었다 — 「일일 매수 한도 초과」로 막힌 고객이 그
 * 문장이 가리킨 자리로 와도 ⟪남은 금액⟫ 이 0글자라, 금액을 줄여 다시 걸지
 * 내일로 미룰지를 정할 근거가 없었다.
 *
 * ★§178★ 서버가 안 준 칸은 줄을 만들지 않는다. `null` 은 «못 쟀다» 이고
 * `0` 은 «오늘 0원 썼다» 는 사실이다 — 둘을 섞지 않는다.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it, expect } from 'vitest'
import {
  licenseDailyBuyUsedNote, LICENSE_DAILY_BUY_SCOPE_NOTE,
  type MyLicenseViewDto,
} from './myLicenseView'
import { DAILY_ORDER_LIMIT_BLOCK_REASON } from './strategyOrderLimitNote'

/** 서버(`account.py`)가 실제로 보내는 꼴. 이 시험이 지어낸 모양이 아니다. */
const dto = (orderLimits: Record<string, unknown> | null | undefined): MyLicenseViewDto => ({
  ok: true,
  has_license: true,
  license_type: 'trial',
  limits: { max_instances: 1, order_limits: orderLimits as never },
})

/** 체험판 한도(`middleware/order_validator.DEFAULT_LIMITS['trial']`) 그대로. */
const trial = (extra: Record<string, unknown> = {}) =>
  dto({ per_stock: 500_000, daily: 1_000_000, max_stocks: 3, daily_loss: 100_000, ...extra })

describe('licenseDailyBuyUsedNote — 오늘 쓴 금액과 남은 금액', () => {
  it('오늘 80만원을 썼으면 남은 20만원을 적는다', () => {
    const note = licenseDailyBuyUsedNote(trial({ used_today: 800_000 }))
    expect(note).toBe(
      '오늘 이미 매수에 800,000원을 썼습니다 — 남은 일일 매수 한도는 200,000원입니다. ' +
      `한도는 날마다 다시 셉니다. ${LICENSE_DAILY_BUY_SCOPE_NOTE}`,
    )
  })

  it('오늘 0원이면 ⟪못 쟀다⟫ 가 아니라 ⟪0원 썼다⟫ 로 말하고 한도를 그대로 남긴다', () => {
    const note = licenseDailyBuyUsedNote(trial({ used_today: 0 }))
    expect(note).toBe(
      '오늘 아직 매수에 쓴 금액이 없습니다 — 남은 일일 매수 한도는 1,000,000원입니다. ' +
      `한도는 날마다 다시 셉니다. ${LICENSE_DAILY_BUY_SCOPE_NOTE}`,
    )
  })

  it('한도를 다 썼으면 남은 금액을 0원으로 적고 ★엔진이 막는 그 낱말★ 을 쓴다', () => {
    const note = licenseDailyBuyUsedNote(trial({ used_today: 1_000_000 }))
    expect(note).toContain('남은 일일 매수 한도는 0원이라')
    expect(note).toContain(`「${DAILY_ORDER_LIMIT_BLOCK_REASON}」로 전송되지 않습니다`)
  })

  it('★이미 넘긴 회를 음수로 적지 않는다★', () => {
    const note = licenseDailyBuyUsedNote(trial({ used_today: 1_500_000 }))
    expect(note).toContain('오늘 이미 매수에 1,500,000원을 썼습니다')
    expect(note).toContain('남은 일일 매수 한도는 0원이라')
    expect(note).not.toContain('-')
  })

  it('남은 금액은 ★서버가 준 두 수로만★ 뺀다 — 등급이 바뀌면 그대로 따라간다', () => {
    const note = licenseDailyBuyUsedNote(
      dto({ per_stock: 5_000_000, daily: 10_000_000, used_today: 2_500_000 }),
    )
    expect(note).toContain('남은 일일 매수 한도는 7,500,000원입니다')
  })
})

describe('licenseDailyBuyUsedNote — 모르면 아무 말도 하지 않는다(§178)', () => {
  it('`used_today` 칸이 없는 낡은 백엔드는 0픽셀', () => {
    expect(licenseDailyBuyUsedNote(trial())).toBeNull()
  })

  it('`used_today: null`(못 쟀다)은 0픽셀 — 0 으로 채우지 않는다', () => {
    expect(licenseDailyBuyUsedNote(trial({ used_today: null }))).toBeNull()
  })

  it('수가 아닌 값·음수·NaN 은 0픽셀', () => {
    for (const bad of ['800000', -1, Number.NaN, Number.POSITIVE_INFINITY, {}, []]) {
      expect(licenseDailyBuyUsedNote(trial({ used_today: bad }))).toBeNull()
    }
  })

  it('`daily` 를 모르거나 0 이하면 0픽셀 — 분모 없이 ⟪남은 금액⟫ 을 말할 수 없다', () => {
    expect(licenseDailyBuyUsedNote(dto({ used_today: 800_000 }))).toBeNull()
    expect(licenseDailyBuyUsedNote(dto({ daily: 0, used_today: 0 }))).toBeNull()
    expect(licenseDailyBuyUsedNote(dto({ daily: null, used_today: 0 }))).toBeNull()
  })

  it('`order_limits` 자체가 없거나 응답이 없으면 0픽셀', () => {
    expect(licenseDailyBuyUsedNote(dto(null))).toBeNull()
    expect(licenseDailyBuyUsedNote(dto(undefined))).toBeNull()
    expect(licenseDailyBuyUsedNote(null)).toBeNull()
    expect(licenseDailyBuyUsedNote(undefined)).toBeNull()
  })
})

describe('화면 배선 — 그 줄이 ⟪주문 한도⟫ 상자 안에 실제로 선다', () => {
  const SCREEN = readFileSync(
    join(__dirname, '..', 'components', 'modals', 'MyLicenseModal.tsx'), 'utf-8',
  )

  it('이 판정을 부르고 그 결과만 그린다(화면이 제 나름대로 셈하지 않는다)', () => {
    expect(SCREEN).toContain('licenseDailyBuyUsedNote')
    expect(SCREEN).toContain('const dailyBuyUsedNote = licenseDailyBuyUsedNote(license)')
    expect(SCREEN).toContain('{dailyBuyUsedNote}')
    // 화면이 그 칸을 직접 읽어 제 나름대로 빼면 엔진·경고와 수가 갈라진다.
    expect(SCREEN).not.toContain('order_limits?.used_today')
    expect(SCREEN).not.toContain('used_today ??')
  })

  it('자리는 ⟪한도 네 줄 뒤 · 등급 미확인 줄 앞⟫ 이다', () => {
    const rows = SCREEN.indexOf('{orderLimits.map(')
    const used = SCREEN.indexOf('{dailyBuyUsedNote && (')
    const unknown = SCREEN.indexOf('{unknownGradeNote && (')
    expect(rows).toBeGreaterThan(-1)
    expect(used).toBeGreaterThan(rows)
    expect(unknown).toBeGreaterThan(used)
  })

  it('긴 문장이 창(`max-w-*`) 밖으로 나가지 않게 접히는 한 벌을 쓴다', () => {
    const line = SCREEN.slice(SCREEN.indexOf('{dailyBuyUsedNote && ('))
    const head = line.slice(0, line.indexOf('</p>'))
    expect(head).toContain('leading-relaxed')
    expect(head).toContain('break-words')
  })
})

describe('새 어휘를 짓지 않는다', () => {
  const LIB = readFileSync(join(__dirname, 'myLicenseView.ts'), 'utf-8')

  it('차단 사유 낱말은 엔진이 쓰는 그 한 벌을 읽는다(글자를 다시 적지 않는다)', () => {
    expect(LIB).toContain("import { DAILY_ORDER_LIMIT_BLOCK_REASON } from './strategyOrderLimitNote'")
    expect(LIB).not.toContain("'일일 매수 한도 초과'")
  })

  it('한도 숫자를 앱이 들고 있지 않다 — 체험판 수가 소스에 0곳', () => {
    expect(LIB).not.toContain('500_000')
    expect(LIB).not.toContain('1_000_000')
  })

  it('「상향·업그레이드」는 0글자다', () => {
    const note = licenseDailyBuyUsedNote(trial({ used_today: 1_000_000 })) ?? ''
    expect(note).not.toContain('상향')
    expect(note).not.toContain('업그레이드')
  })
})

describe('licenseDailyBuyUsedNote — ★이 수가 센 범위★ (조각 `ᵈʳᵛ-ˡᵛᵐⁿᵏᵐᵗ` ⑹ · §178)', () => {
  // ★왜 이 짝이 필요한가★ `daily_buy_used_krw` 가 합산하는 원장 둘 중 ② `orders` 는
  //   ⟪만드는 자리 한 곳 · 부르는 클라이언트 0곳⟫ 이라 영영 비어 있다. 그래서 이 수는
  //   예약매매(전략)가 낸 매수만 세는데, 꼬리말이 없으면 PC 매매화면에서 손으로
  //   5천만원을 산 당일에도 「오늘 아직 매수에 쓴 금액이 없습니다」 가 선다 — 거짓이다.

  it('★「오늘 0원」 이라 말하는 회에도 범위를 함께 적는다 — 그 회가 거짓이 될 수 있던 회다★', () => {
    const note = licenseDailyBuyUsedNote(trial({ used_today: 0 })) ?? ''
    expect(note).toContain('오늘 아직 매수에 쓴 금액이 없습니다')
    expect(note).toContain('예약매매(전략)가 낸 매수만 셉니다')
    expect(note).toContain('손으로 낸 주문은 이 셈에 없습니다')
  })

  it('★상수가 비면 위 두 짝이 ⟪늘 참⟫ 이 된다 — 글자를 못박아 그 자리를 막는다★', () => {
    expect(LICENSE_DAILY_BUY_SCOPE_NOTE).toBe(
      '이 수는 예약매매(전략)가 낸 매수만 셉니다 — 손으로 낸 주문은 이 셈에 없습니다.')
  })

  it('쓴 금액이 있는 회·한도를 다 쓴 회 ★세 갈래 모두★ 꼬리말이 선다', () => {
    for (const used of [0, 800_000, 1_000_000, 1_500_000]) {
      expect(licenseDailyBuyUsedNote(trial({ used_today: used })))
        .toContain(LICENSE_DAILY_BUY_SCOPE_NOTE)
    }
  })

  it('★「한도가 없습니다」는 0글자다★ — 손으로 낸 주문에 한도를 걸 것인가는 사람이 정할 몫이다', () => {
    for (const frag of ['한도가 없', '제한이 없', '무제한']) {
      expect(LICENSE_DAILY_BUY_SCOPE_NOTE).not.toContain(frag)
    }
  })

  it('★새 낱말 0단어 — 이 제품이 쓰는 글자 그대로다★', () => {
    // 「예약매매(전략)」·「손으로 낸 주문」 은 `instanceFills` 꼬리말이 2026-09 부터
    // 쓰는 글자다. 같은 사실을 두 자리가 다른 말로 하면 상담이 갈라진다.
    const fills = readFileSync(join(__dirname, 'instanceFills.ts'), 'utf8')
    expect(fills).toContain('예약매매(전략)')
    expect(fills).toContain('손으로 낸 주문')
    expect(LICENSE_DAILY_BUY_SCOPE_NOTE).toContain('예약매매(전략)')
    expect(LICENSE_DAILY_BUY_SCOPE_NOTE).toContain('손으로 낸 주문')
  })

  it('★머리말은 한 글자도 안 바뀌었다★ — 등록 전 경고가 같은 머리말을 쓴다', () => {
    const warn = readFileSync(join(__dirname, 'strategyOrderLimitNote.ts'), 'utf8')
    expect(warn).toContain('오늘 아직 매수에 쓴 금액이 없지만')
    expect(warn).toContain('오늘 이미 매수에 ')
    const note = licenseDailyBuyUsedNote(trial({ used_today: 800_000 })) ?? ''
    expect(note.startsWith('오늘 이미 매수에 800,000원을 썼습니다 —')).toBe(true)
  })

  it('★꼬리말은 맨 끝에 선다★ — 남은 금액·차단 사유를 가리지 않는다', () => {
    for (const used of [0, 1_000_000]) {
      const note = licenseDailyBuyUsedNote(trial({ used_today: used })) ?? ''
      expect(note.endsWith(LICENSE_DAILY_BUY_SCOPE_NOTE)).toBe(true)
    }
  })

  it('★못 쟀으면 꼬리말도 0글자다★ — 없는 수의 범위를 말하지 않는다', () => {
    expect(licenseDailyBuyUsedNote(trial({}))).toBeNull()
    expect(licenseDailyBuyUsedNote(trial({ used_today: -1 }))).toBeNull()
  })
})
