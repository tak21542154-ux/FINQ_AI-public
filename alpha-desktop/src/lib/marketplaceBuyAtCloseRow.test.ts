import { describe, it, expect } from 'vitest'
import {
  BUY_AT_CLOSE_ROW_FIXED_TIME_NOTE,
  BUY_AT_CLOSE_ROW_REGISTERED_DEFAULT,
  buyAtCloseRowApplies,
  buyAtCloseRowNote,
  buyAtCloseRowValue,
  buyAtCloseRowVerdict,
} from './marketplaceBuyAtCloseRow'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { BUY_AT_CLOSE_SAVED_FIXED_TIME_NOTE } from './buyAtCloseSaved'

describe('전략마켓 상세 · 종가매수 행', () => {
  it('꺼졌거나 옛 게시본(칸 없음)이면 한 글자도 말하지 않는다(§178)', () => {
    for (const buyAtClose of [undefined, null, false]) {
      const v = buyAtCloseRowVerdict({ buyAtClose, assetClass: 'stock', closeTimeKst: '15:20' })
      expect(v.kind).toBe('silent')
      expect(v.value).toBeNull()
      expect(v.note).toBeNull()
      expect(buyAtCloseRowApplies({ buyAtClose, assetClass: 'stock' })).toBe(false)
    }
  })

  it('국내주식 + 마감 시각이 있으면 그 시각과 창 길이를 그대로 적는다', () => {
    const v = buyAtCloseRowVerdict({ buyAtClose: true, assetClass: 'stock', closeTimeKst: '20:00' })
    expect(v.kind).toBe('runs')
    expect(v.value).toBe('사용 (20:00 부터 15분 안에 시장가 매수)')
    expect(v.note).toContain('평가되지 않습니다')
    expect(v.note).toContain('휴장일')
    // 시각을 아는 경우에는 「기본값으로 등록된다」를 말하지 않는다.
    expect(v.note).not.toContain(BUY_AT_CLOSE_ROW_REGISTERED_DEFAULT)
  })

  it('KRX 15:20 도 NXT 20:00 과 같은 모양으로 적는다', () => {
    expect(buyAtCloseRowValue({ buyAtClose: true, assetClass: 'stock', closeTimeKst: '15:20' }))
      .toBe('사용 (15:20 부터 15분 안에 시장가 매수)')
  })

  it('게시본에 마감 시각이 없으면 몇 시인지 단정하지 않고, 복제 결과만 말한다(§178)', () => {
    for (const closeTimeKst of [undefined, null, '', '   ', '25:99', '9:5', 'abc']) {
      const v = buyAtCloseRowVerdict({ buyAtClose: true, assetClass: 'stock', closeTimeKst })
      expect(v.kind).toBe('runs')
      expect(v.value).toBe('사용 (장 마감 시각부터 15분 안에 시장가 매수)')
      expect(v.note).toContain('가릴 수 없습니다')
      expect(v.note).toContain(`${BUY_AT_CLOSE_ROW_REGISTERED_DEFAULT} 으로 등록됩니다`)
    }
  })

  it('국내주식이 아니면 «돌지 않는다» 를 말한다 — 켜졌다고 팔지 않는다', () => {
    for (const assetClass of ['crypto', 'us_stock', 'futures', 'kr_futures']) {
      const v = buyAtCloseRowVerdict({ buyAtClose: true, assetClass, closeTimeKst: '15:20' })
      expect(v.kind).toBe('ignored')
      expect(v.value).toBe('담겨 있으나 국내주식이 아니라 돌지 않음')
      expect(v.note).toContain('무시합니다')
      expect(v.note).toContain('복제해도 같습니다')
    }
  })

  it('게시본에 자산군이 없으면 도는지 가릴 수 없다고 말한다', () => {
    for (const assetClass of [undefined, null, '', '  ']) {
      const v = buyAtCloseRowVerdict({ buyAtClose: true, assetClass, closeTimeKst: '15:20' })
      expect(v.kind).toBe('unknown')
      expect(v.value).toBe('사용 (장 마감 시각에 시장가 매수)')
      expect(v.note).toContain('가릴 수 없습니다')
      expect(v.note).toContain('국내주식에서만')
    }
  })

  it('상세의 «진입» 행 라벨을 받으면 무엇이 무시되는지 이름으로 적는다', () => {
    const note = buyAtCloseRowNote({
      buyAtClose: true, assetClass: 'stock', closeTimeKst: '15:20', entryLabel: 'RSI 30 이하',
    })!
    expect(note).toContain("위 «진입» 행('RSI 30 이하')과 진입 가격은")
    const bare = buyAtCloseRowNote({ buyAtClose: true, assetClass: 'stock', closeTimeKst: '15:20' })!
    expect(bare).toContain('위 «진입» 행의 조건과 진입 가격은')
  })

  it('금액·수익을 한 글자도 말하지 않는다(§178 · 컴플라이언스)', () => {
    const texts = [
      buyAtCloseRowNote({ buyAtClose: true, assetClass: 'stock', closeTimeKst: '20:00' })!,
      buyAtCloseRowNote({ buyAtClose: true, assetClass: 'stock' })!,
      buyAtCloseRowNote({ buyAtClose: true, assetClass: 'crypto' })!,
      buyAtCloseRowNote({ buyAtClose: true })!,
    ]
    for (const t of texts) {
      expect(t).not.toMatch(/수익|이익|손실|보장|자동매매/)
      expect(t).not.toMatch(/\d+\s*원/)
    }
  })
})

describe('★마감이 평소와 다른 거래일 — 이 행이 적은 매수 창이 여는 시각은 바뀌지 않는다★', () => {
  const runs = { buyAtClose: true, assetClass: 'stock', closeTimeKst: '20:00' }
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

  it('도는 갈래가 이 꼬리로 끝난다 — 시각을 아는 회·모르는 회 둘 다', () => {
    expect(buyAtCloseRowNote(runs)!.endsWith(BUY_AT_CLOSE_ROW_FIXED_TIME_NOTE)).toBe(true)
    expect(buyAtCloseRowNote({ ...runs, closeTimeKst: null })!.endsWith(BUY_AT_CLOSE_ROW_FIXED_TIME_NOTE)).toBe(true)
  })

  it('★글자를 못 박는다★ 비워 두면 위 `endsWith` 가 늘 참이 되어 눈이 먼다', () => {
    expect(BUY_AT_CLOSE_ROW_FIXED_TIME_NOTE).toBe(
      '정규장 마감이 평소와 다른 날에도 이 시각은 그대로입니다 — 그 날 실제 마감에 맞춰 바뀌지 않습니다.',
    )
  })

  it('★내 전략 목록 쪽과 한 글자도 다르지 않다★ 같은 사실을 두 말로 하면 상담이 갈라진다', () => {
    expect(BUY_AT_CLOSE_ROW_FIXED_TIME_NOTE).toBe(BUY_AT_CLOSE_SAVED_FIXED_TIME_NOTE)
  })

  it('★달력을 화면에 베끼지 않는다(§178)★ 날짜·시각 숫자가 0개다', () => {
    expect(BUY_AT_CLOSE_ROW_FIXED_TIME_NOTE).not.toMatch(/[0-9]/)
    for (const word of ['수능', '한글날', '설날', '추석', '공휴일']) {
      expect(BUY_AT_CLOSE_ROW_FIXED_TIME_NOTE).not.toContain(word)
    }
  })

  it('★엔진이 무시하는 갈래·도는지 못 가리는 갈래에는 안 붙인다★', () => {
    expect(buyAtCloseRowNote({ ...runs, assetClass: 'crypto' })!).not.toContain(BUY_AT_CLOSE_ROW_FIXED_TIME_NOTE)
    expect(buyAtCloseRowNote({ ...runs, assetClass: null })!).not.toContain(BUY_AT_CLOSE_ROW_FIXED_TIME_NOTE)
  })

  it('★폰과 한 글자도 같다★ 두 기기가 같은 사실을 다르게 말하지 않는다', () => {
    const phone = readFileSync(
      join(__dirname, '../../../alpha-mobile/src/lib/marketplaceBuyAtCloseRow.ts'),
      'utf-8',
    )
    expect(phone).toContain(BUY_AT_CLOSE_ROW_FIXED_TIME_NOTE)
    expect(phone).toContain('BUY_AT_CLOSE_ROW_FIXED_TIME_NOTE')
  })
})
