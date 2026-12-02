import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  SELL_AT_CLOSE_SAVED_DEFAULT_CUT_LABEL,
  SELL_AT_CLOSE_SAVED_DEFAULT_TIME,
  SELL_AT_CLOSE_SAVED_FIXED_TIME_NOTE,
  sellAtCloseSavedApplies,
  sellAtCloseSavedNote,
  sellAtCloseSavedVerdict,
} from './sellAtCloseSaved'

const held = { sellAtClose: true, assetClass: 'stock', status: 'entered', closeTimeKst: '15:20' }
const pending = { ...held, status: 'pending_entry' }

describe('침묵해야 하는 경우 — 목록이 한 글자도 안 바뀐다', () => {
  it('꺼져 있으면 침묵한다', () => {
    expect(sellAtCloseSavedVerdict({ ...held, sellAtClose: false }).kind).toBe('silent')
    expect(sellAtCloseSavedNote({ ...held, sellAtClose: false })).toBeNull()
  })

  it('구버전 서버가 칸을 안 주면 침묵한다 — 모르는 것을 단정하지 않는다(§178)', () => {
    expect(sellAtCloseSavedVerdict({ ...held, sellAtClose: undefined }).kind).toBe('silent')
    expect(sellAtCloseSavedVerdict({ ...held, sellAtClose: null }).kind).toBe('silent')
    expect(sellAtCloseSavedApplies({ assetClass: 'stock', status: 'entered' })).toBe(false)
  })

  it('참처럼 생긴 값은 참이 아니다 — 없는 청산을 예고하지 않는다', () => {
    for (const v of ['true', 1, {}, [], 'Y']) {
      expect(sellAtCloseSavedApplies({ ...held, sellAtClose: v as never })).toBe(false)
    }
  })

  it('이미 끝난 전략에는 침묵한다 — 지난 이야기다', () => {
    for (const status of ['exited', 'paused', 'expired', 'cancelled', '']) {
      expect(sellAtCloseSavedVerdict({ ...held, status }).kind).toBe('silent')
    }
  })
})

describe('국내주식이 아니면 — 엔진이 무시한다', () => {
  it('저장돼 있어도 "돌지 않습니다" 로 적는다', () => {
    for (const assetClass of ['crypto', 'us_stock', 'futures', 'spot']) {
      const v = sellAtCloseSavedVerdict({ ...held, assetClass })
      expect(v.kind).toBe('ignored')
      expect(v.note).toContain('돌지 않습니다')
    }
  })

  it('★사지도 팔지도 않는데 청산 시각을 적으면 거짓말이다★ 시각을 적지 않는다', () => {
    const note = sellAtCloseSavedNote({ ...held, assetClass: 'crypto' })!
    expect(note).not.toContain('15:20')
  })

  it('진입 전이어도 자산군이 먼저다', () => {
    expect(sellAtCloseSavedVerdict({ ...pending, assetClass: 'crypto' }).kind).toBe('ignored')
  })
})

describe('보유 중(entered) — 지금 돌고 있다', () => {
  it('현재 시제로 적고 청산 시각을 적는다', () => {
    const v = sellAtCloseSavedVerdict(held)
    expect(v.kind).toBe('runs')
    expect(v.note).toContain('돌고 있습니다')
    expect(v.note).toContain('15:20')
  })

  it('저장된 두 선에 닿지 않아도 판다는 것을 말한다 — 이것이 고객이 모르던 사실이다', () => {
    expect(sellAtCloseSavedNote(held)).toContain('닿지 않아도')
  })

  it('전량 시장가라는 것을 말한다', () => {
    const note = sellAtCloseSavedNote(held)!
    expect(note).toContain('전량')
    expect(note).toContain('시장가')
  })

  it('휴장일에는 안 판다는 것을 말한다', () => {
    expect(sellAtCloseSavedNote(held)).toContain('휴장일')
  })
})

describe('진입 전(pending_entry) — 사면 이렇게 된다', () => {
  it('미래 시제로 적는다 — 아직 돌고 있는 것이 아니다', () => {
    const v = sellAtCloseSavedVerdict(pending)
    expect(v.kind).toBe('pending')
    expect(v.note).toContain('진입한 뒤')
    expect(v.note).not.toContain('돌고 있습니다')
  })

  it('보유 중 문구와 다른 문장이다', () => {
    expect(sellAtCloseSavedNote(pending)).not.toBe(sellAtCloseSavedNote(held))
  })
})

describe('마감 시각 표기', () => {
  it('저장된 시각을 그대로 쓴다', () => {
    const note = sellAtCloseSavedNote({ ...held, closeTimeKst: '14:00' })!
    expect(note).toContain('14:00')
    expect(note).not.toContain('15:20')
  })

  it('비었거나 없으면 서버 기본값으로 적는다', () => {
    expect(sellAtCloseSavedNote({ ...held, closeTimeKst: '' })).toContain(SELL_AT_CLOSE_SAVED_DEFAULT_TIME)
    expect(sellAtCloseSavedNote({ ...held, closeTimeKst: undefined })).toContain(SELL_AT_CLOSE_SAVED_DEFAULT_TIME)
  })
})

describe('★「위」는 이 화면에 실제로 서 있는 이름만 짚는다 — 새 어휘 0글자★', () => {
  const runList = readFileSync(join(__dirname, '../components/trading/StrategyRunList.tsx'), 'utf-8')

  it('목록이 찍는 두 칸의 이름을 그대로 쓴다', () => {
    expect(sellAtCloseSavedNote(held)).toContain('위 목표선·손절선')
    expect(runList).toContain('>목표선<')
  })

  it('보유선으로 돌고 있는 전략에는 「보유선」이라고 적는다 — 없는 손절선을 짚지 않는다', () => {
    const note = sellAtCloseSavedNote({ ...held, cutLabel: '보유선' })!
    expect(note).toContain('위 목표선·보유선')
    expect(note).not.toContain('손절선')
  })

  it('이름을 안 넘기면 기본값으로 적는다', () => {
    expect(sellAtCloseSavedNote({ ...held, cutLabel: '' })).toContain(
      '위 목표선·' + SELL_AT_CLOSE_SAVED_DEFAULT_CUT_LABEL,
    )
  })

  it('★목록이 이 판정을 실제로 배선해 두었다★ 지워지면 빨개진다', () => {
    expect(runList).toContain('sellAtCloseSavedApplies')
    expect(runList).toContain('sellAtCloseSavedNote')
    // 이름은 목록이 찍는 글자를 그대로 넘긴다 — 두 말이 되지 않게.
    expect(runList).toContain('cutLabel: exitSavedCutLabel(')
  })

  it('★자동보유선 배지보다 «위» 다★ 엔진이 종가청산을 먼저 본다(`:4595` < `:4618`)', () => {
    expect(runList.indexOf('sellAtCloseSavedApplies')).toBeLessThan(
      runList.indexOf('<AutoHoldBadge'),
    )
  })
})

describe('★폰과 같은 사실을 두 말로 하지 않는다★ 두 파일을 함께 읽어 대조한다', () => {
  const phone = readFileSync(
    join(__dirname, '../../../alpha-mobile/src/lib/sellAtCloseSaved.ts'),
    'utf-8',
  )

  it('기본 마감 시각이 같다', () => {
    expect(phone).toContain(`SELL_AT_CLOSE_SAVED_DEFAULT_TIME = '${SELL_AT_CLOSE_SAVED_DEFAULT_TIME}'`)
  })

  it('휴장일 꼬리가 한 글자도 같다', () => {
    const tail = '휴장일에는 청산하지 않고 다음 개장일 같은 시각에 실행됩니다.'
    expect(phone).toContain(tail)
    expect(sellAtCloseSavedNote(held)).toContain(tail)
    expect(sellAtCloseSavedNote(pending)).toContain(tail)
  })

  it('갈래 넷의 이름이 같다', () => {
    for (const kind of ['silent', 'ignored', 'pending', 'runs']) {
      expect(phone).toContain(`'${kind}'`)
    }
  })

  it('살아 있는 전략의 문(`pending_entry`·`entered`)이 같다', () => {
    expect(phone).toContain("input.status !== 'pending_entry' && input.status !== 'entered'")
  })
})

describe('applies 는 note 와 어긋나지 않는다', () => {
  it('말할 것이 있을 때만 true 다', () => {
    for (const sellAtClose of [true, false, undefined]) {
      for (const assetClass of ['stock', 'crypto']) {
        for (const status of ['pending_entry', 'entered', 'exited']) {
          const input = { sellAtClose, assetClass, status, closeTimeKst: '15:20' }
          expect(sellAtCloseSavedApplies(input)).toBe(sellAtCloseSavedNote(input) !== null)
        }
      }
    }
  })
})

describe('금액·수익을 말하지 않는다(§178)', () => {
  it('숫자는 시각뿐이다', () => {
    for (const note of [sellAtCloseSavedNote(held), sellAtCloseSavedNote(pending)]) {
      expect(note).not.toMatch(/원|％|%|수익|손실/)
    }
  })

  it('이자·수수료·세금을 0글자 쓴다 — 백엔드가 한 칸도 싣지 않는다', () => {
    for (const note of [sellAtCloseSavedNote(held), sellAtCloseSavedNote(pending), sellAtCloseSavedNote({ ...held, assetClass: 'crypto' })]) {
      expect(note).not.toMatch(/이자|수수료|세금|슬리피지/)
    }
  })
})

describe('★마감 시각이 평소와 다른 거래일 — 저장된 시각은 바뀌지 않는다★', () => {
  const engine = readFileSync(
    join(__dirname, '../../../alpha-backend/app/engine/scheduled_strategy_engine.py'),
    'utf-8',
  )

  it('★엔진이 ⟪그 날 시간표⟫ 를 부르는 자리가 0곳이다 — 이 고지의 근거다★', () => {
    // 이 수가 0 이 아니게 되면(엔진이 그 날 마감을 보게 되면) 이 고지는 거짓이 된다.
    expect(engine.split('special_hours').length - 1).toBe(0)
    // 발동은 시각만 본다 — 그 두 함수가 그대로 있어야 이 문장이 사실이다.
    expect(engine).toContain('_past_close_time_only')
    expect(engine).toContain('def _is_past_close_kst')
  })

  it('살아 있는 두 갈래가 이 꼬리로 끝난다', () => {
    expect(sellAtCloseSavedNote(held)!.endsWith(SELL_AT_CLOSE_SAVED_FIXED_TIME_NOTE)).toBe(true)
    expect(sellAtCloseSavedNote(pending)!.endsWith(SELL_AT_CLOSE_SAVED_FIXED_TIME_NOTE)).toBe(true)
  })

  it('★글자를 못 박는다★ 비워 두면 위 `endsWith` 가 늘 참이 되어 눈이 먼다', () => {
    expect(SELL_AT_CLOSE_SAVED_FIXED_TIME_NOTE).toBe(
      '정규장 마감이 평소와 다른 날에도 이 시각은 그대로입니다 — 그 날 실제 마감에 맞춰 바뀌지 않습니다.',
    )
  })

  it('★달력을 화면에 베끼지 않는다(§178)★ 날짜·시각 숫자가 0개다', () => {
    expect(SELL_AT_CLOSE_SAVED_FIXED_TIME_NOTE).not.toMatch(/[0-9]/)
    for (const word of ['수능', '한글날', '설날', '추석', '공휴일']) {
      expect(SELL_AT_CLOSE_SAVED_FIXED_TIME_NOTE).not.toContain(word)
    }
  })

  it('★엔진이 무시하는 전략에는 안 붙인다★ 시각을 안 적는 갈래다', () => {
    const ignored = sellAtCloseSavedNote({ ...held, assetClass: 'crypto' })!
    expect(ignored).not.toContain(SELL_AT_CLOSE_SAVED_FIXED_TIME_NOTE)
    expect(ignored).not.toContain('마감')
  })

  it('★폰과 한 글자도 같다★ 두 기기가 같은 사실을 다르게 말하지 않는다', () => {
    const phone = readFileSync(
      join(__dirname, '../../../alpha-mobile/src/lib/sellAtCloseSaved.ts'),
      'utf-8',
    )
    expect(phone).toContain(SELL_AT_CLOSE_SAVED_FIXED_TIME_NOTE)
    expect(phone).toContain('SELL_AT_CLOSE_SAVED_FIXED_TIME_NOTE')
  })
})
describe('★자동보유선을 켠 전략 — 「위 목표선」 이라는 이름을 짚지 않는다(조각 ᵈʳᵛ-ˢᵃᶜˡᵃᵘᵗᵒʰˡᵈ)★', () => {
  const autoHold = { ...held, autoHoldEnabled: true }

  it('엔진이 그 가지에 한 번도 닿지 않는다 — 소스로 못 박는다', () => {
    const engine = readFileSync(
      join(__dirname, '../../../alpha-backend/app/engine/scheduled_strategy_engine.py'),
      'utf-8',
    )
    // 자동보유선 블록이 열리고, 그 블록의 마지막이 «정규 매도 로직 스킵» 이다.
    expect(engine).toContain('auto_hold_enabled')
    expect(engine).toContain('자동보유선 관리 중 — 정규 매도 로직 스킵')
    // 종가청산 분기는 그 블록 **위** 에 있다 — 그래서 본문은 그 회에도 참이다.
    const close = engine.indexOf('exit_reason = "close_time"')
    const auto = engine.indexOf('# 1.5) #8 자동보유선')
    expect(close).toBeGreaterThan(0)
    expect(auto).toBeGreaterThan(close)
  })

  it('보유 중 — 「위 목표선」 이 0글자다', () => {
    const note = sellAtCloseSavedNote(autoHold)!
    expect(note).not.toContain('목표선')
    expect(note).not.toContain('닿지 않아도')
  })

  it('★본문은 한 글자도 안 바뀐다★ 마감 시각 전량 청산은 그 회에도 참이다', () => {
    const note = sellAtCloseSavedNote(autoHold)!
    expect(note).toContain('종가청산으로 돌고 있습니다')
    expect(note).toContain('15:20 이 지나면 보유분 전량을 시장가로 청산합니다')
    expect(note.endsWith(SELL_AT_CLOSE_SAVED_FIXED_TIME_NOTE)).toBe(true)
    expect(sellAtCloseSavedVerdict(autoHold).kind).toBe('runs')
  })

  it('진입 전 — 같은 한 마디만 빠지고 나머지는 그대로다', () => {
    const note = sellAtCloseSavedNote({ ...pending, autoHoldEnabled: true })!
    expect(note).not.toContain('목표선')
    expect(note).toContain('종가청산이 켜져 있습니다 — 진입한 뒤 15:20 이 지나면 보유분 전량을 시장가로 청산합니다')
    expect(sellAtCloseSavedVerdict({ ...pending, autoHoldEnabled: true }).kind).toBe('pending')
  })

  it('국내주식이 아닌 갈래 — 「대로만 청산합니다」 를 빼고, 앞머리는 그대로 남긴다', () => {
    const note = sellAtCloseSavedNote({ ...autoHold, assetClass: 'crypto' })!
    expect(note).toBe('이 전략에는 종가청산이 저장돼 있지만 국내주식이 아니라 돌지 않습니다.')
    expect(note).not.toContain('목표선')
    // ★통째로 침묵하지 않는다★ 그 사실이 다시 0픽셀이 되면 종전 결함이 되살아난다.
    expect(sellAtCloseSavedVerdict({ ...autoHold, assetClass: 'crypto' }).kind).toBe('ignored')
  })

  it('★`true` 그 값만 센다★ 꺼진 전략·구버전 서버는 종전과 한 글자도 다르지 않다', () => {
    const was = sellAtCloseSavedNote(held)
    for (const v of [undefined, null, false, 0, '', 'true', 1]) {
      expect(sellAtCloseSavedNote({ ...held, autoHoldEnabled: v as never })).toBe(was)
    }
    expect(was).toContain('위 목표선·' + SELL_AT_CLOSE_SAVED_DEFAULT_CUT_LABEL)
  })

  it('★침묵 판정은 한 글자도 안 바뀐다★ 자동보유선은 이 줄을 없애지 않는다', () => {
    expect(sellAtCloseSavedApplies(autoHold)).toBe(true)
    expect(sellAtCloseSavedApplies({ ...autoHold, sellAtClose: false })).toBe(false)
    expect(sellAtCloseSavedApplies({ ...autoHold, status: 'exited' })).toBe(false)
  })
})
