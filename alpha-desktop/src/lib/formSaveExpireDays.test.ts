// PC 「➕ 새 전략 등록」(환경설정 폼) 「만료」 칸 — 실리는 값 한 벌에 못 박는다 (2026-10-08)
//
// ★이 폼은 PC 등록 폼 둘 중 ⟪입을 다문 쪽⟫ 이었다★ 형제 폼(예약매매 패널)은
// `scheduledExpireDaysNote` 로, 폰은 `expireDaysEntryNote` 로 진작부터 말하고 있었다.
// 이 폼은 「45」 를 적으면 ★30일★ 로 깎아 등록하면서 ⑴ 그 사실을 0글자로 두었고
// ⑵ 미리보기 사유가 원값으로 「실제 전략은 등록 후 45일이 지나면 끝납니다」 라고
// ★거짓★ 을 적었다. 둘 다 여기서 못 박는다 — 갈라지면 다시 거짓말이 된다.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  FORM_SAVE_EXPIRE_DAYS,
  formSentExpiresInDays,
  formSaveNormalizeNotes,
  formSimApproxNotes,
} from './scheduledEntry'

/** 「만료」 를 뺀 나머지는 ★한 글자도 경고가 안 나는★ 정상 입력으로 고정한다. */
const CLEAN = {
  targetPct: '3',
  stopLossPct: '2',
  holdQtyPct: '100',
  holdLineMode: '손절선사용',
} as const

/** 「만료」 를 뺀 나머지는 ★만료 줄 하나만 남는★ 정상 입력으로 고정한다. */
const CLEAN_SIM = {
  targetPct: 3,
  stopLossPct: 2,
  holdLineMode: '손절선사용',
  holdLinePct: 0,
  holdQtyPct: 100,
  dcaTiers: 1,
  dcaDropPct: 0,
  splitBuyCount: 1,
  splitSellCount: 1,
  buyAtClose: false,
  sellAtClose: false,
  recursive: true,
} as const

const expireNotes = (expiresInDays: string | number | null | undefined) =>
  formSaveNormalizeNotes({ ...CLEAN, expiresInDays }).filter((n) => n.startsWith('만료'))

describe('formSentExpiresInDays — `handleSave` 가 싣는 식 그대로', () => {
  // ★종전 `StrategyForm.tsx` 의 그 식★ — 한 글자도 달라지면 안 된다(실주문 전략이다).
  const old = (v: string | number) => Math.max(1, Math.min(30, Math.round(Number(v)) || 5))

  it('칸에 넣을 수 있는 값 전부에서 종전 식과 같은 수를 낸다', () => {
    for (const v of ['', '0', '1', '5', '30', '31', '45', '0.5', '7.5', '-5', '999', 5, 45, 0.5]) {
      expect(formSentExpiresInDays(v)).toBe(old(v))
    }
  })

  it('화면 기본값 5 는 5 그대로 실린다', () => {
    expect(formSentExpiresInDays('5')).toBe(5)
  })
  it('★45 는 상한에 깎여 30 으로 실린다★ — 이것이 이 조각의 결함이다', () => {
    expect(formSentExpiresInDays('45')).toBe(30)
  })
  it('7.5 는 반올림되어 8 로 실린다 (백엔드가 `int` 다)', () => {
    expect(formSentExpiresInDays('7.5')).toBe(8)
  })
  it('빈칸·0·숫자 아님은 ★화면 기본값과 같은 5★ 로 실린다 (형제 폼은 1 이다)', () => {
    expect(formSentExpiresInDays('')).toBe(FORM_SAVE_EXPIRE_DAYS.fallback)
    expect(formSentExpiresInDays('0')).toBe(FORM_SAVE_EXPIRE_DAYS.fallback)
    expect(formSentExpiresInDays('abc')).toBe(FORM_SAVE_EXPIRE_DAYS.fallback)
  })
  it('음수는 하한에 깎여 1 로 실린다', () => {
    expect(formSentExpiresInDays('-5')).toBe(FORM_SAVE_EXPIRE_DAYS.min)
  })
  it('실린 값은 언제나 백엔드 `Field(ge=1, le=30)` 안의 정수다', () => {
    for (const v of ['', '0', '-5', '0.5', '7.5', '45', '999', 'abc']) {
      const sent = formSentExpiresInDays(v)
      expect(Number.isInteger(sent)).toBe(true)
      expect(sent).toBeGreaterThanOrEqual(FORM_SAVE_EXPIRE_DAYS.min)
      expect(sent).toBeLessThanOrEqual(FORM_SAVE_EXPIRE_DAYS.max)
    }
  })
})

describe('formSaveNormalizeNotes — 만료 칸이 깎여 실리면 등록 전에 말한다', () => {
  it('★제대로 넣은 고객의 화면은 한 글자도 바뀌지 않는다★ 1·5·30 은 침묵한다', () => {
    for (const v of ['1', '5', '30', 5, 30]) {
      expect(expireNotes(v)).toEqual([])
    }
  })

  it('★모르면 침묵한다★ 칸을 안 넘기면(`undefined`·`null`) 0픽셀', () => {
    expect(expireNotes(undefined)).toEqual([])
    expect(expireNotes(null)).toEqual([])
    // 이 칸을 아예 안 쓰는 호출자(폰 쪽 재사용 등)는 종전과 같은 결과를 받는다.
    expect(formSaveNormalizeNotes({ ...CLEAN })).toEqual([])
  })

  it('45 는 「30일이 실린다」 고 적고 ★전략이 끝난다★ 는 말까지 붙인다', () => {
    const notes = expireNotes('45')
    expect(notes).toHaveLength(1)
    expect(notes[0]).toContain('**45일**')
    expect(notes[0]).toContain('**30일**')
    expect(notes[0]).toContain(`**${FORM_SAVE_EXPIRE_DAYS.min}~${FORM_SAVE_EXPIRE_DAYS.max}일**`)
    expect(notes[0]).toContain('전략이 끝납니다')
  })

  it('음수는 하한에 깎인다고 적는다', () => {
    const notes = expireNotes('-5')
    expect(notes).toHaveLength(1)
    expect(notes[0]).toContain('**-5일**')
    expect(notes[0]).toContain('**1일**')
  })

  it('소수는 ★반올림★ 이라고 적는다 — 깎인 것과 다른 말이다', () => {
    const notes = expireNotes('7.5')
    expect(notes).toHaveLength(1)
    expect(notes[0]).toContain('**7.5일**')
    expect(notes[0]).toContain('**8일**')
    expect(notes[0]).toContain('하루 단위')
    expect(notes[0]).not.toContain('~30일')
  })

  it('0.5 는 하루 단위로 올라 1일이 된다', () => {
    const notes = expireNotes('0.5')
    expect(notes).toHaveLength(1)
    expect(notes[0]).toContain('**0.5일**')
    expect(notes[0]).toContain('**1일**')
  })

  it('빈칸·0 은 「기본값 5일이 실린다」 고 적는다 (422 가 아니다)', () => {
    for (const v of ['', '0', 0]) {
      const notes = expireNotes(v)
      expect(notes).toHaveLength(1)
      expect(notes[0]).toContain('**0(빈칸 포함)**')
      expect(notes[0]).toContain('**5일**')
    }
  })

  it('숫자로 안 읽히는 값은 빈칸과 ★다른 말★ 로 적는다', () => {
    const notes = expireNotes('abc')
    expect(notes).toHaveLength(1)
    expect(notes[0]).toContain('숫자로 읽히지 않습니다')
    expect(notes[0]).toContain('**5일**')
  })

  it('만료 줄이 다른 칸의 경고를 먹지 않는다 — 목표선 경고와 ★둘 다★ 선다', () => {
    const notes = formSaveNormalizeNotes({ ...CLEAN, targetPct: '-3', expiresInDays: '45' })
    expect(notes.filter((n) => n.startsWith('목표선'))).toHaveLength(1)
    expect(notes.filter((n) => n.startsWith('만료'))).toHaveLength(1)
  })
})

describe('formSimApproxNotes — 「실제 전략은」 다음은 ⟪실리는 값⟫ 이다', () => {
  const expireLine = (expiresInDays: number) =>
    formSimApproxNotes({ ...CLEAN_SIM, expiresInDays }).find((n) => n.startsWith('**만료'))

  it('★종전의 거짓말을 못 박는다★ 45 를 넣으면 「45일이 지나면 끝납니다」 가 아니다', () => {
    const line = expireLine(45)
    expect(line).toBeDefined()
    // 어느 칸 이야기인지 가리키는 머리말은 ★고객이 적은 수★ 그대로다.
    expect(line).toContain('**만료 45일**')
    // 그러나 ⟪실제 전략⟫ 이야기는 등록에 실리는 30일이어야 한다.
    expect(line).toContain('실제 전략은 등록 후 30일이 지나면 끝납니다')
    expect(line).not.toContain('실제 전략은 등록 후 45일')
  })

  it('범위 안의 값은 ★한 글자도 바뀌지 않는다★', () => {
    expect(expireLine(5)).toContain('실제 전략은 등록 후 5일이 지나면 끝납니다')
    expect(expireLine(5)).toContain('**만료 5일**')
    expect(expireLine(30)).toContain('실제 전략은 등록 후 30일이 지나면 끝납니다')
  })

  it('소수도 실리는 값(반올림)으로 말한다', () => {
    expect(expireLine(7.5)).toContain('실제 전략은 등록 후 8일이 지나면 끝납니다')
  })

  it('만료 0(빈칸)에서는 ★종전처럼★ 이 줄 자체가 없다 — 없던 줄을 만들지 않는다', () => {
    expect(expireLine(0)).toBeUndefined()
  })
})

/**
 * ★배선 시험 — 순수 함수만 재면 폼이 한 벌을 안 써도 초록불이다★
 * 형제 `autoHoldSentWiring.test.ts`·`scheduledExpireDaysWiring.test.ts` 와 같은 부류다.
 * 이 조각이 없앤 거짓말은 ⟪같은 화면의 두 수가 갈라진 것⟫ 이라, 갈라질 수 있는
 * 자리(등록·고지·미리보기 사유)가 전부 한 벌을 보는지 소스로 센다.
 */
describe('StrategyForm — 「만료」 칸의 「실리는 값」 한 벌을 쓴다', () => {
  const src = readFileSync(resolve(__dirname, '../components/trading/StrategyForm.tsx'), 'utf-8')
  /** 주석을 뺀 본문 — 근거 주석이 옛 식을 인용하는 것을 «배선» 으로 세지 않는다. */
  const body = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

  it('그 한 벌을 import 한다', () => {
    //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
    //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
    expect(src).toMatch(/import \{[^}]*formSentExpiresInDays[^}]*\} from '\.\.\/\.\.\/lib\/scheduledEntry'/)
  })

  it('★등록이 그 한 벌에서 수를 받는다★ 옛 인라인 식이 되살아나지 않았다', () => {
    expect(body).toContain('expires_in_days: formSentExpiresInDays(expireDays)')
    // 종전 거짓말의 모양 — 식이 폼 안에만 적혀 있어 고지가 갈라졌던 그 자리다.
    expect(body).not.toMatch(/expires_in_days:\s*Math\.max/)
  })

  it('★고지가 같은 칸을 본다★ `formSaveNormalizeNotes` 에 만료 칸을 넘긴다', () => {
    const block = body.match(/const saveNotes = formSaveNormalizeNotes\(\{[\s\S]*?\n  \}\)/)
    expect(block, 'saveNotes 선언을 못 찾았다 — 이름이 바뀌었으면 이 시험을 고쳐라').toBeTruthy()
    expect(block![0]).toContain('expiresInDays: expireDays')
  })

  it('★미리보기 사유도 같은 칸을 본다★ `formSimApproxNotes` 에 만료 칸을 넘긴다', () => {
    expect(body).toMatch(/expiresInDays:\s*Number\(expireDays\)/)
  })
})
