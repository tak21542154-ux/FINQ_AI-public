// PC 「➕ 새 전략 등록」(환경설정 폼) 분할매수/분할매도 ★「초」(간격)★ 두 칸 —
// ⟪실리는 값⟫ 한 벌과 ⟪두 상자가 갈라지지 않는 것⟫ 을 함께 못 박는다 (2026-10-08)
//
// ★이 둘은 「회」 칸과 ⟪반쯤 다른 꼴⟫ 이다★ 칸에 `min`·`max` 가 0개라 「7.5」·「0.3」·「-5」·
// 「7200」 을 적을 수 있는데, 상한(3600초)을 넘긴 값은 `formServerRejectNotes` 가 이미
// 「서버가 거절한다」 로 말하고 `formServerRejectBlocks` 가 등록을 막는다. 그래서
// ★그 갈래에서는 이 상자가 침묵해야 한다★ — 실리지도 않는 수를 「이 값이 실립니다」 라고
// 적으면 한 화면의 두 상자가 같은 값을 다르게 말하는 거짓이 된다.
// 남는 갈래(범위 안의 소수 · 음수)만 말하는지, 그리고 두 상자가 ★동시에 말하지 않는지★
// 까지 센다.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  FORM_SERVER_RANGES,
  splitIntervalSentSec,
  formSaveNormalizeNotes,
  formServerRejectNotes,
} from './scheduledEntry'

/** 간격 두 칸을 뺀 나머지는 ★한 글자도 경고가 안 나는★ 정상 입력으로 고정한다. */
const CLEAN = {
  targetPct: '3',
  stopLossPct: '2',
  holdQtyPct: '100',
  holdLineMode: '손절선사용',
} as const

/** 고지 상자에서 ⟪간격⟫ 줄만 골라낸다. */
const secNotes = (splitBuyIntervalSec: unknown, splitSellIntervalSec: unknown) =>
  formSaveNormalizeNotes({
    ...CLEAN,
    splitBuyIntervalSec: splitBuyIntervalSec as string,
    splitSellIntervalSec: splitSellIntervalSec as string,
  }).filter((n) => n.includes('간격'))

/** 같은 입력을 ⟪서버 거절⟫ 상자에 넣었을 때의 줄. */
const rejectNotes = (splitBuyIntervalSec: unknown, splitSellIntervalSec: unknown) =>
  formServerRejectNotes({
    holdLineMode: '손절선사용',
    holdLinePct: '',
    targetPct: '3',
    holdQtyPct: '100',
    splitBuyIntervalSec: splitBuyIntervalSec as string,
    splitSellIntervalSec: splitSellIntervalSec as string,
  })

describe('splitIntervalSentSec — `handleSave` 가 싣는 식 그대로', () => {
  // ★종전 `StrategyForm.tsx` 의 그 식★ — 한 글자도 달라지면 안 된다(실주문 전략이다).
  const old = (v: string | number) => Math.max(0, Math.round(Number(v)) || 0)

  it('칸에 넣을 수 있는 값 전부에서 종전 식과 같은 수를 낸다', () => {
    for (const v of ['', '0', '1', '3', '7.5', '0.3', '0.5', '-5', '-7.5', '3600', '3600.4', '3600.6', '7200', 1, 7.5, 0.3, -5]) {
      expect(splitIntervalSentSec(v)).toBe(old(v))
    }
  })

  it('숫자로 읽히지 않는 값도 종전 식과 같다', () => {
    for (const v of ['abc', '.', '-', ' ']) {
      expect(splitIntervalSentSec(v)).toBe(old(v))
    }
  })

  it('7.5 는 반올림되어 8 로 실린다', () => {
    expect(splitIntervalSentSec('7.5')).toBe(8)
  })

  it('★0.3 은 0 으로 떨어진다 — 간격 없이 실린다★', () => {
    expect(splitIntervalSentSec('0.3')).toBe(0)
  })

  it('음수·빈칸·숫자아님은 모두 0 이 실린다', () => {
    for (const v of ['-5', '', 'abc', '.']) {
      expect(splitIntervalSentSec(v)).toBe(FORM_SERVER_RANGES.splitInterval.minSec)
    }
  })

  it('★상한은 누르지 않는다★ 7200 은 그대로 나가 서버가 거절한다', () => {
    expect(splitIntervalSentSec('7200')).toBe(7200)
    expect(7200).toBeGreaterThan(FORM_SERVER_RANGES.splitInterval.maxSec)
  })

  it('서버 범위와 같은 수를 들고 있다 — `Field(ge=0, le=3600)`', () => {
    expect(FORM_SERVER_RANGES.splitInterval.minSec).toBe(0)
    expect(FORM_SERVER_RANGES.splitInterval.maxSec).toBe(3600)
  })
})

describe('formSaveNormalizeNotes — 간격 두 칸이 ⟪고쳐져 실린다⟫ 는 사실을 말한다', () => {
  it('★정수를 적은 고객의 화면은 한 글자도 바뀌지 않는다★ 0초(간격 없이) 도 그렇다', () => {
    for (const v of ['0', '1', '30', '3600']) expect(secNotes(v, v)).toEqual([])
  })

  it('★모르면 침묵한다★ 부르는 쪽이 칸을 안 넘기면 0줄이다', () => {
    expect(formSaveNormalizeNotes({ ...CLEAN })).toEqual([])
    expect(secNotes(undefined, undefined)).toEqual([])
    expect(secNotes(null, null)).toEqual([])
  })

  it('빈칸·숫자아님은 실리는 값이 화면 기본값(0초)과 같아 침묵한다', () => {
    expect(secNotes('', '')).toEqual([])
    expect(secNotes('abc', '.')).toEqual([])
  })

  it('★7.5 → 8★ 반올림되어 실리는 수를 등록 전에 적는다', () => {
    const [line] = secNotes('1', '7.5')
    expect(line).toContain('분할매도 간격')
    expect(line).toContain('**7.5초**')
    expect(line).toContain('**8초** 가 실립니다')
    expect(line).toContain('한 초 단위로만 등록됩니다')
  })

  it('두 칸이 다 걸리면 두 줄이고 ★어느 칸인지★ 가 각 줄에 적힌다', () => {
    const lines = secNotes('7.5', '0.3')
    expect(lines).toHaveLength(2)
    expect(lines[0]).toContain('분할매수 간격')
    expect(lines[1]).toContain('분할매도 간격')
  })

  it('★0.3 은 ⟪간격 없이⟫ 라고 다른 말로 적는다★ — 나눠 받으려던 체결이 쉼 없이 나간다', () => {
    const [line] = secNotes('0.3', '0')
    expect(line).toContain('**0.3초**')
    expect(line).toContain('**0초**')
    expect(line).toContain('쉬지 않고 이어 냅니다')
    expect(line).toContain('한 초 단위로만')
  })

  it('음수는 하한에 눌려 0초가 실린다고 적는다 — 반올림과 다른 말이다', () => {
    const [line] = secNotes('-5', '0')
    expect(line).toContain('**-5초**')
    expect(line).toContain('**0초**')
    expect(line).toContain('0초 미만은 등록되지 않아')
    expect(line).not.toContain('한 초 단위로만')
  })

  it('★상한 안쪽의 소수는 말한다★ 3600.4 는 3600 으로 실린다(서버가 받는 값이다)', () => {
    const [line] = secNotes('3600.4', '0')
    expect(line).toContain('**3600초** 가 실립니다')
    expect(rejectNotes('3600.4', '0')).toEqual([])
  })
})

describe('두 상자는 ★같은 값을 두 번 다르게 말하지 않는다★', () => {
  it('상한을 넘긴 값(7200)은 이 상자가 침묵하고 ⟪서버 거절⟫ 상자만 말한다', () => {
    expect(secNotes('7200', '0')).toEqual([])
    const [reject] = rejectNotes('7200', '0')
    expect(reject).toContain('분할매수 간격')
    expect(reject).toContain('**7200초**')
    expect(reject).toContain('0~3600초')
  })

  it('반올림으로 상한을 넘기는 값(3600.6)도 ⟪서버 거절⟫ 상자의 몫이다', () => {
    expect(splitIntervalSentSec('3600.6')).toBe(3601)
    expect(secNotes('3600.6', '0')).toEqual([])
    expect(rejectNotes('3600.6', '0')).toHaveLength(1)
  })

  it('칸에 넣을 수 있는 값 전부에서 ★두 상자가 동시에 말하는 일이 0건★ 이다', () => {
    for (const v of ['', '0', '0.3', '0.5', '1', '7.5', '-5', '-7.5', '3600', '3600.4', '3600.6', '7200', '99999', 'abc']) {
      const both = secNotes(v, '0').length > 0 && rejectNotes(v, '0').length > 0
      expect(both, `값 ${v} 에서 두 상자가 함께 말했다`).toBe(false)
    }
  })
})

/**
 * ★배선 시험 — 순수 함수만 재면 폼이 한 벌을 안 써도 초록불이다★
 * 형제 `formSaveSplitCount.test.ts`·`formSaveExpireDays.test.ts` 와 같은 부류다.
 * 이 조각이 없앤 침묵은 ⟪등록이 제 식을 폼 안에만 들고 있던 것⟫ 이라, 갈라질 수 있는
 * 자리(등록·고지·서버거절)가 전부 한 벌을 보는지 소스로 센다.
 */
describe('StrategyForm — 간격 두 칸의 「실리는 값」 한 벌을 쓴다', () => {
  const src = readFileSync(resolve(__dirname, '../components/trading/StrategyForm.tsx'), 'utf-8')
  /** 주석을 뺀 본문 — 근거 주석이 옛 식을 인용하는 것을 «배선» 으로 세지 않는다. */
  const body = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

  it('그 한 벌을 import 한다', () => {
    //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
    //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
    expect(src).toMatch(/import \{[^}]*splitIntervalSentSec[^}]*\} from '\.\.\/\.\.\/lib\/scheduledEntry'/)
  })

  it('★등록이 그 한 벌에서 수를 받는다★ 옛 인라인 식이 되살아나지 않았다', () => {
    expect(body).toContain('split_buy_interval_sec: splitIntervalSentSec(bsec)')
    expect(body).toContain('split_sell_interval_sec: splitIntervalSentSec(ssec)')
    // 종전 모양 — 식이 폼 안에만 적혀 있어 고지가 갈라질 수 있던 그 자리다.
    expect(body).not.toMatch(/split_(buy|sell)_interval_sec:\s*Math\.max/)
  })

  it('★고지가 같은 칸을 본다★ `formSaveNormalizeNotes` 에 간격 두 칸을 넘긴다', () => {
    const call = body.slice(body.indexOf('formSaveNormalizeNotes({'))
    const args = call.slice(0, call.indexOf('})'))
    expect(args).toContain('splitBuyIntervalSec: bsec')
    expect(args).toContain('splitSellIntervalSec: ssec')
  })

  it('★서버 거절 상자도 같은 칸을 본다★ 두 상자가 같은 입력을 읽는다', () => {
    const call = body.slice(body.indexOf('formServerRejectNotes({'))
    const args = call.slice(0, call.indexOf('})'))
    expect(args).toContain('splitBuyIntervalSec: bsec')
    expect(args).toContain('splitSellIntervalSec: ssec')
  })
})
