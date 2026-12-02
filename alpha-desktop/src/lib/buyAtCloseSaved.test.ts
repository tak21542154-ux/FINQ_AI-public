/**
 * 종가매수(`buy_at_close`) 고지 — PC 판정·배선 시험 (2026-10-07 · 조각 ᵈʳᵛ-ᵇᵃᶜˡˡˢᵗ)
 *
 * ★무엇을 못 박는가★ ⑴ 켜진 전략에 「위 진입조건은 평가되지 않습니다」를 적는다 ·
 * ⑵ 모르면 침묵한다 · ⑶ 국내주식이 아니면 「돌지 않습니다」로 갈라 적는다 ·
 * ⑷ 폰 파일과 **한 글자도** 다르지 않다 · ⑸ 목록이 그 판정을 실제로 불러 두었다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  BUY_AT_CLOSE_SAVED_DEFAULT_TIME,
  BUY_AT_CLOSE_SAVED_FIXED_TIME_NOTE,
  BUY_AT_CLOSE_SAVED_WINDOW_MIN,
  buyAtCloseSavedApplies,
  buyAtCloseSavedNote,
  buyAtCloseSavedVerdict,
} from './buyAtCloseSaved'
import { SELL_AT_CLOSE_SAVED_FIXED_TIME_NOTE } from './sellAtCloseSaved'

/** 종가매수로 돌고 있는 국내주식 전략 — 이 고지가 서는 유일한 꼴이다. */
const runs = {
  buyAtClose: true,
  assetClass: 'stock',
  status: 'pending_entry',
  closeTimeKst: '15:20',
} as const

describe('★켜진 전략에는 «진입조건이 평가되지 않는다»를 적는다★', () => {
  it('저장된 진입조건 글자를 그대로 인용한다 — 이 화면에 찍힌 글자만 짚는다', () => {
    const note = buyAtCloseSavedNote({ ...runs, entryConditionLabel: 'RSI 30 이하' })!
    expect(note).toContain("위 진입조건('RSI 30 이하')")
    expect(note).toContain('평가되지 않습니다')
  })

  it('라벨을 안 주면 이름을 짚지 않는다 — 없는 글자를 지어내지 않는다', () => {
    const note = buyAtCloseSavedNote(runs)!
    expect(note).toContain('위 진입조건과 진입 가격은 평가되지 않습니다')
    expect(note).not.toContain("('")
  })

  it('마감 시각과 창 길이를 적는다 — 「언제 무엇이 도는가」가 이 줄의 전부다', () => {
    const note = buyAtCloseSavedNote({ ...runs, closeTimeKst: '14:50' })!
    expect(note).toContain('14:50 부터')
    expect(note).toContain(`${BUY_AT_CLOSE_SAVED_WINDOW_MIN}분 안에 시장가로 삽니다`)
    expect(note).toContain('휴장일에는 사지 않고 다음 개장일 같은 시각에 실행됩니다.')
  })

  it('비었거나 없으면 서버 기본값으로 적는다', () => {
    expect(buyAtCloseSavedNote({ ...runs, closeTimeKst: '' })).toContain(
      BUY_AT_CLOSE_SAVED_DEFAULT_TIME,
    )
    expect(buyAtCloseSavedNote({ ...runs, closeTimeKst: undefined })).toContain(
      BUY_AT_CLOSE_SAVED_DEFAULT_TIME,
    )
  })

  it('★금액·수익을 한 글자도 말하지 않는다★', () => {
    const note = buyAtCloseSavedNote({ ...runs, entryConditionLabel: 'RSI 30 이하' })!
    for (const banned of ['원', '%', '수익', '손실', '손절', '목표']) {
      expect(note).not.toContain(banned)
    }
  })
})

describe('★모르는 것을 «아니다» 로 바꿔 적지 않는다(§178)★', () => {
  it('구버전 서버가 칸을 안 주면 침묵한다', () => {
    expect(buyAtCloseSavedVerdict({ ...runs, buyAtClose: undefined }).kind).toBe('silent')
    expect(buyAtCloseSavedNote({ ...runs, buyAtClose: null })).toBeNull()
  })

  it('꺼져 있으면 침묵한다 — 없는 매수를 예고하지 않는다', () => {
    expect(buyAtCloseSavedNote({ ...runs, buyAtClose: false })).toBeNull()
  })

  it('`true` 가 아닌 참값(1·문자열)도 켜진 것으로 세지 않는다', () => {
    for (const v of [1, 'true', {}] as unknown as boolean[]) {
      expect(buyAtCloseSavedNote({ ...runs, buyAtClose: v })).toBeNull()
    }
  })
})

describe('★진입 전에만 말한다 — 종가매수는 진입에만 관여한다(`engine:4403`)★', () => {
  it('이미 산 전략·끝난 전략에는 0픽셀이다', () => {
    for (const status of ['entered', 'exited', 'expired', 'cancelled', 'paused', 'failed']) {
      expect(buyAtCloseSavedNote({ ...runs, status })).toBeNull()
    }
  })

  it('`pending_entry` 에만 선다 — 반복매매가 한 바퀴 돌아오면 다시 뜬다', () => {
    expect(buyAtCloseSavedVerdict(runs).kind).toBe('runs')
  })
})

describe('★국내주식이 아니면 «엔진이 무시한다» 로 갈라 적는다 — 지어낸 매수 0건★', () => {
  it('코인·미국주식에 저장돼 있으면 「돌지 않습니다」다', () => {
    for (const assetClass of ['crypto', 'us_stock', 'kr_futures', '']) {
      const v = buyAtCloseSavedVerdict({ ...runs, assetClass })
      expect(v.kind).toBe('ignored')
      expect(v.note).toContain('돌지 않습니다')
      //: 그 전략은 저장된 진입조건대로 돈다 — 시각·창을 적으면 거짓이다.
      expect(v.note).not.toContain(BUY_AT_CLOSE_SAVED_DEFAULT_TIME)
      expect(v.note).not.toContain('시장가로 삽니다')
    }
  })
})

describe('applies 는 note 와 어긋나지 않는다', () => {
  it('말할 것이 있을 때만 true 다', () => {
    for (const buyAtClose of [true, false, undefined]) {
      for (const assetClass of ['stock', 'crypto']) {
        for (const status of ['pending_entry', 'entered', 'exited']) {
          const input = { buyAtClose, assetClass, status, closeTimeKst: '15:20' }
          expect(buyAtCloseSavedApplies(input)).toBe(buyAtCloseSavedNote(input) !== null)
        }
      }
    }
  })
})

describe('★폰과 같은 사실을 두 말로 하지 않는다★ 두 파일을 함께 읽어 대조한다', () => {
  const phone = readFileSync(
    join(__dirname, '../../../alpha-mobile/src/lib/buyAtCloseSaved.ts'),
    'utf-8',
  )

  it('기본 마감 시각이 같다', () => {
    expect(phone).toContain(
      `BUY_AT_CLOSE_SAVED_DEFAULT_TIME = '${BUY_AT_CLOSE_SAVED_DEFAULT_TIME}'`,
    )
  })

  it('창 길이가 같다', () => {
    expect(phone).toContain(`BUY_AT_CLOSE_SAVED_WINDOW_MIN = ${BUY_AT_CLOSE_SAVED_WINDOW_MIN}`)
  })

  it('휴장일 꼬리가 한 글자도 같다', () => {
    const tail = '휴장일에는 사지 않고 다음 개장일 같은 시각에 실행됩니다.'
    expect(phone).toContain(tail)
    expect(buyAtCloseSavedNote(runs)).toContain(tail)
  })

  it('「돌지 않습니다」 갈래의 문장이 같다', () => {
    const ignored = '이 전략에는 종가매수가 저장돼 있지만 국내주식이 아니라 돌지 않습니다 — '
    expect(phone).toContain(ignored)
    expect(buyAtCloseSavedNote({ ...runs, assetClass: 'crypto' })).toContain(ignored)
  })

  it('갈래 셋의 이름이 같다', () => {
    for (const kind of ['silent', 'ignored', 'runs']) {
      expect(phone).toContain(`'${kind}'`)
    }
  })

  it('침묵하는 문(`pending_entry`)이 같다', () => {
    expect(phone).toContain("input.status !== 'pending_entry'")
  })
})

describe('★목록이 이 판정을 실제로 배선해 두었다★ 지워지면 빨개진다', () => {
  const runList = readFileSync(
    join(__dirname, '../components/trading/StrategyRunList.tsx'),
    'utf-8',
  )
  /** 주석을 뺀 본문 — 머리말이 근거로 함수 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
  const body = runList.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

  it('그 한 벌을 부른다', () => {
    //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
    //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
    expect(runList).toContain("/lib/buyAtCloseSaved'")
    expect(body).toContain('buyAtCloseSavedNote(')
  })

  it('그 줄의 칸 넷을 **그대로** 넘긴다 — 남의 전략을 적지 않는다', () => {
    expect(body).toContain('buyAtClose: s.buy_at_close')
    expect(body).toContain('assetClass: s.asset_class')
    expect(body).toContain('status: s.status')
    expect(body).toContain('closeTimeKst: s.close_time_kst')
  })

  it('「위 진입조건」이 가리킬 글자를 이 화면에 **실제로 찍힌 라벨**로 넘긴다', () => {
    expect(body).toContain('entryConditionLabel: entryLabel')
    expect(body).toContain('finqConditionSavedLabel(')
    expect(body).toContain('scheduledEntryLabel(s.entry_condition_type')
  })

  it('★자리가 진입조건 줄 «아래» 이고 회차 진행률 «위» 다★ 거짓말이 되는 글자 바로 밑이다', () => {
    const i = body.indexOf('buyAtCloseSavedNote(')
    expect(i).toBeGreaterThan(-1)
    //: 위: 「감시중」 옆 진입조건을 찍는 자리(`finqConditionSavedLabel` 첫 등장).
    expect(body.indexOf('finqConditionSavedLabel(')).toBeLessThan(i)
    //: 아래: 회차 진행률 바. 그 라벨이 이 고지 **뒤에** 서 있어야 한다.
    expect(body.slice(i)).toContain('>회차<')
  })

  it('목록이 문구를 스스로 짓지 않는다', () => {
    expect(body).not.toContain('시장가로 삽니다')
    expect(body).not.toContain('평가되지 않습니다')
    expect(body).not.toContain(BUY_AT_CLOSE_SAVED_DEFAULT_TIME)
  })

  it('목록이 «모름» 을 «아니다» 로 바꿔 적지 않는다', () => {
    expect(body).not.toMatch(/buy_at_close\s*===\s*false/)
    expect(body).not.toMatch(/!\s*s\.buy_at_close/)
  })
})

describe('★마감이 평소와 다른 거래일 — 매수 창이 여는 시각은 바뀌지 않는다★', () => {
  const engine = readFileSync(
    join(__dirname, '../../../alpha-backend/app/engine/scheduled_strategy_engine.py'),
    'utf-8',
  )

  it('★엔진이 ⟪그 날 시간표⟫ 를 부르는 자리가 0곳이다 — 이 고지의 근거다★', () => {
    // 이 수가 0 이 아니게 되면(엔진이 그 날 마감을 보게 되면) 이 고지는 거짓이 된다.
    expect(engine.split('special_hours').length - 1).toBe(0)
    // 발동은 시각만 본다 — 그 두 함수가 그대로 있어야 이 문장이 사실이다.
    expect(engine).toContain('def _within_close_window')
    expect(engine).toContain('_within_close_time_only')
  })

  it('돌고 있는 갈래가 이 꼬리로 끝난다', () => {
    expect(buyAtCloseSavedNote(runs)!.endsWith(BUY_AT_CLOSE_SAVED_FIXED_TIME_NOTE)).toBe(true)
    expect(
      buyAtCloseSavedNote({ ...runs, entryConditionLabel: 'RSI 30 이하' })!.endsWith(
        BUY_AT_CLOSE_SAVED_FIXED_TIME_NOTE,
      ),
    ).toBe(true)
  })

  it('★글자를 못 박는다★ 비워 두면 위 `endsWith` 가 늘 참이 되어 눈이 먼다', () => {
    expect(BUY_AT_CLOSE_SAVED_FIXED_TIME_NOTE).toBe(
      '정규장 마감이 평소와 다른 날에도 이 시각은 그대로입니다 — 그 날 실제 마감에 맞춰 바뀌지 않습니다.',
    )
  })

  it('★청산 쪽과 한 글자도 다르지 않다★ 같은 사실을 두 말로 하면 상담이 갈라진다', () => {
    expect(BUY_AT_CLOSE_SAVED_FIXED_TIME_NOTE).toBe(SELL_AT_CLOSE_SAVED_FIXED_TIME_NOTE)
  })

  it('★달력을 화면에 베끼지 않는다(§178)★ 날짜·시각 숫자가 0개다', () => {
    expect(BUY_AT_CLOSE_SAVED_FIXED_TIME_NOTE).not.toMatch(/[0-9]/)
    for (const word of ['수능', '한글날', '설날', '추석', '공휴일']) {
      expect(BUY_AT_CLOSE_SAVED_FIXED_TIME_NOTE).not.toContain(word)
    }
  })

  it('★엔진이 무시하는 전략에는 안 붙인다★ 시각을 안 적는 갈래다', () => {
    const ignored = buyAtCloseSavedNote({ ...runs, assetClass: 'crypto' })!
    expect(ignored).not.toContain(BUY_AT_CLOSE_SAVED_FIXED_TIME_NOTE)
    expect(ignored).not.toContain('마감')
  })

  it('★폰과 한 글자도 같다★ 두 기기가 같은 사실을 다르게 말하지 않는다', () => {
    const phone = readFileSync(
      join(__dirname, '../../../alpha-mobile/src/lib/buyAtCloseSaved.ts'),
      'utf-8',
    )
    expect(phone).toContain(BUY_AT_CLOSE_SAVED_FIXED_TIME_NOTE)
    expect(phone).toContain('BUY_AT_CLOSE_SAVED_FIXED_TIME_NOTE')
  })
})
