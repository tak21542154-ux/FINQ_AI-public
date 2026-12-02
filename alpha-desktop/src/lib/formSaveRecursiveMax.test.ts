// PC 「➕ 새 전략 등록」(환경설정 폼) ★최대 반복 횟수★ 칸 — 칸이 ⟪0개⟫ 였던 것을 세운 회 (2026-10-08 · 조각 `ᵈʳᵛ-ʳᶜʸᶜᵖᶜ`)
//
// ★무엇이 결함이었나(소스 실측 · 추측 0건)★
// 이 폼은 `recursive`(반복매매 ON/OFF) 만 보내고 `recursive_max_cycles` 는 ★한 번도
// 보내지 않았다★ — `lib/scheduledEntry.ts` 의 `FORM_SERVER_RANGES` 주석이 「이 폼이
// 아예 안 보낸다」 고 적어 두고 있었고 `api/backend.ts` 의 `ScheduledStrategyCreateBody`
// 에는 그 칸이 ⟪타입에조차⟫ 없었다. 백엔드 기본값은
// `recursive_max_cycles: Field(default=0, ge=0, le=100)` 이고, 엔진은
// `if s.recursive_max_cycles and s.cycle_count >= s.recursive_max_cycles: return`
// (`scheduled_strategy_engine.py:4898`) 라 ★0 을 falsy 로 보아 한도 비교를 아예
// 하지 않는다★ ⟹ PC 로 등록한 반복 전략은 전부 ⟪청산할 때마다 만료일까지 끝없이
// 다시 진입⟫ 이었고, 고객이 그것을 「3회만」 으로 줄일 길이 ★화면에 0곳★ 이었다.
// 같은 칸은 폰 등록 화면(`alpha-mobile/app/scheduled-new.tsx`)에 진작부터 있었다.
//
// ★복제도 같은 자리에서 한도를 버렸다★ 백엔드 공유 화이트리스트
// (`marketplace.py` 의 `STRATEGY_SETTING_FIELDS:79`)는 `recursive_max_cycles` 를
// 진작부터 내려 주는데 PC 타입에 칸이 없어 **읽을 수조차 없었다** — ⟪반복 3회⟫ 로
// 걸어 공유한 전략을 복제하면 PC 는 그 한도를 버리고 ★무제한★ 으로 등록했다.
//
// ★아무것도 안 만진 고객의 등록은 어제와 ⟪한 바이트도⟫ 같다★ 화면 기본값이 빈칸이고
// 빈칸은 0 으로 실리는데, 그 0 이 종전에 백엔드가 넣던 기본값과 같은 수다. 이 시험이
// 그 사실을 값별로 못 박는다 — 갈라지면 ⟪되던 고객의 전략⟫ 이 바뀐다.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  FORM_SAVE_RECURSIVE_MAX,
  formSentRecursiveMaxCycles,
  formSaveNormalizeNotes,
} from './scheduledEntry'

/** 이 칸을 뺀 나머지는 ★한 글자도 경고가 안 나는★ 정상 입력으로 고정한다. */
const CLEAN = {
  targetPct: '3',
  stopLossPct: '2',
  holdQtyPct: '100',
  holdLineMode: '손절선사용',
} as const

/** 고지 상자에서 ⟪최대 반복 횟수⟫ 줄만 골라낸다. */
const cycNotes = (recursiveMaxCycles: unknown, recursive = true) =>
  formSaveNormalizeNotes({
    ...CLEAN,
    recursive,
    recursiveMaxCycles: recursiveMaxCycles as string,
  }).filter((n) => n.startsWith('**최대 반복 횟수'))

describe('formSentRecursiveMaxCycles — 서버 범위 안으로만 싣는다', () => {
  it('서버 범위와 같은 수를 들고 있다 — `Field(default=0, ge=0, le=100)`', () => {
    expect(FORM_SAVE_RECURSIVE_MAX.min).toBe(0)
    expect(FORM_SAVE_RECURSIVE_MAX.max).toBe(100)
    expect(FORM_SAVE_RECURSIVE_MAX.fallback).toBe(0)
  })

  it('★빈칸은 0 — 이 칸이 없던 어제의 등록과 같은 수다★', () => {
    // 종전에는 폼이 이 칸을 아예 안 보내 백엔드 기본값 0 이 들어갔다.
    // 빈칸이 0 이 아니게 되는 순간 ⟪아무것도 안 만진 고객의 전략⟫ 이 바뀐다.
    for (const v of ['', '   ', 'abc', '.', '-', null, undefined]) {
      expect(formSentRecursiveMaxCycles(v)).toBe(0)
    }
  })

  it('정수 1~100 은 그대로 실린다', () => {
    for (const v of ['1', '3', '7', '99', '100', 1, 100]) {
      expect(formSentRecursiveMaxCycles(v)).toBe(Number(v))
    }
  })

  it('★상한을 넘긴 값은 100 으로 깎인다 — 폰처럼 422 를 내지 않는다★', () => {
    // 폰은 `Math.max(0, …)` 만 해서 101 이 그대로 나가 422 가 되고, 그래서 폰에는
    // ⟪누르기 전에 말하는⟫ 게이트(`splitRecursiveEntry.ts`)가 따로 있다. PC 의
    // 형제 칸들은 `Math.min` 으로 범위 안에 넣고 고지로 말하는 꼴이다.
    for (const v of ['101', '999', 101]) {
      expect(formSentRecursiveMaxCycles(v)).toBe(FORM_SAVE_RECURSIVE_MAX.max)
    }
  })

  it('소수는 한 회 단위로 반올림된다', () => {
    expect(formSentRecursiveMaxCycles('2.5')).toBe(3)
    expect(formSentRecursiveMaxCycles('3.4')).toBe(3)
    expect(formSentRecursiveMaxCycles('0.6')).toBe(1)
  })

  it('★음수·0 미만 소수는 0(= 만료까지 무제한) 이 된다★', () => {
    for (const v of ['-5', '-0.4', '0.4', '-100']) {
      expect(formSentRecursiveMaxCycles(v)).toBe(0)
    }
  })

  it('서버가 거절할 값을 ★한 값도★ 만들지 않는다 — 언제나 0~100 정수다', () => {
    for (const v of ['', 'abc', '-999', '0.4', '2.5', '100.6', '101', '99999', -5, 1e9]) {
      const sent = formSentRecursiveMaxCycles(v)
      expect(Number.isInteger(sent)).toBe(true)
      expect(sent).toBeGreaterThanOrEqual(FORM_SAVE_RECURSIVE_MAX.min)
      expect(sent).toBeLessThanOrEqual(FORM_SAVE_RECURSIVE_MAX.max)
    }
  })
})

describe('formSaveNormalizeNotes — 이 칸이 ⟪고쳐져 실린다⟫ 는 사실을 말한다', () => {
  it('★모르면 침묵한다★ 부르는 쪽이 칸을 안 넘기면 0줄이다', () => {
    expect(formSaveNormalizeNotes({ ...CLEAN })).toEqual([])
    expect(cycNotes(undefined)).toEqual([])
    expect(cycNotes(null)).toEqual([])
  })

  it('★반복매매가 꺼져 있으면 0픽셀★ 등록이 그때는 0 을 고정으로 싣는다', () => {
    for (const v of ['-5', '101', '2.5', 'abc']) expect(cycNotes(v, false)).toEqual([])
  })

  it('★빈칸·0 은 침묵한다 — placeholder 와 help 가 이미 그 수를 말한다★', () => {
    for (const v of ['', '0', 0]) expect(cycNotes(v)).toEqual([])
  })

  it('★1~100 정수를 적은 고객의 화면은 한 글자도 바뀌지 않는다★', () => {
    for (const v of ['1', '3', '100']) expect(cycNotes(v)).toEqual([])
  })

  it('★음수 → 0★ 「반복 안 함」이 아니라 ⟪무제한⟫ 이라고 적는다', () => {
    const [line] = cycNotes('-5')
    expect(line).toContain('**-5회**')
    expect(line).toContain('**0회**(청산 후 만료까지 **무제한** 반복)')
    expect(line).toContain('1~100')
  })

  it('★0 으로 반올림되는 소수도 ⟪무제한⟫ 을 함께 적는다★', () => {
    for (const v of ['0.4', '-0.4']) {
      const [line] = cycNotes(v)
      expect(line).toContain(`**${Number(v)}회**`)
      expect(line).toContain('**0회**(청산 후 만료까지 **무제한** 반복)')
    }
  })

  it('숫자로 읽히지 않으면 그것도 ⟪무제한⟫ 이 실린다고 적는다', () => {
    const [line] = cycNotes('abc')
    expect(line).toContain('숫자로 읽히지 않습니다')
    expect(line).toContain('**0회**(청산 후 만료까지 **무제한** 반복)')
  })

  it('★101 → 100★ 깎여 실리는 수를 등록 전에 적는다', () => {
    const [line] = cycNotes('101')
    expect(line).toContain('**101회**')
    expect(line).toContain('**0~100회**')
    expect(line).toContain('**100회** 가 실립니다')
    // 깎여도 ⟪한도가 남아 있는⟫ 값이라 「무제한」 을 붙이면 거짓이다.
    expect(line).not.toContain('무제한')
  })

  it('범위 안의 소수는 반올림만 적는다 — ⟪무제한⟫ 을 붙이지 않는다', () => {
    const [line] = cycNotes('2.5')
    expect(line).toContain('**2.5회**')
    expect(line).toContain('**3회** 가 실립니다')
    expect(line).not.toContain('무제한')
  })

  it('★문구에 찍히는 수 = 실리는 수★ — 한 줄만 나오고 두 말이 겹치지 않는다', () => {
    for (const v of ['-5', '0.4', 'abc', '2.5', '101', '100.6']) {
      const lines = cycNotes(v)
      expect(lines, `값 ${v} 에서 줄 수가 1이 아니다`).toHaveLength(1)
      expect(lines[0]).toContain(`**${formSentRecursiveMaxCycles(v)}회**`)
    }
  })
})

describe('StrategyForm 배선 — 등록·고지·칸이 ★한 벌★ 을 쓴다', () => {
  const src = readFileSync(resolve(__dirname, '../components/trading/StrategyForm.tsx'), 'utf-8')
  /** 주석을 뺀 본문 — 근거 주석이 식을 인용하는 것을 «배선» 으로 세지 않는다. */
  const body = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

  it('그 한 벌을 import 한다', () => {
    //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
    //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
    expect(src).toMatch(/import \{[^}]*formSentRecursiveMaxCycles[^}]*\} from '\.\.\/\.\.\/lib\/scheduledEntry'/)
  })

  it('★등록이 그 한 벌에서 수를 받는다★ 인라인 식이 아니다', () => {
    expect(body).toContain('recursive_max_cycles: recursive ? formSentRecursiveMaxCycles(rmax) : 0')
    expect(body).not.toMatch(/recursive_max_cycles:\s*Math\.(max|min)/)
  })

  it('★칸이 화면에 선다★ 「최대 반복 횟수」 입력칸과 ⟪실릴 수⟫ 가 둘 다 있다', () => {
    expect(body).toContain('최대 반복 횟수')
    // 비워 둔 화면이 ⟪실리는 수⟫ 를 직접 보여 준다 — 폰 칸과 같은 약속이다.
    expect(body).toMatch(/placeholder="0"/)
    // 반복매매를 켠 고객에게만 보인다(끈 고객 화면은 0픽셀).
    expect(body).toMatch(/\{recursive && \(/)
  })

  it('★고지가 같은 칸을 본다★ `formSaveNormalizeNotes` 에 두 칸을 넘긴다', () => {
    const block = body.match(/const saveNotes = formSaveNormalizeNotes\(\{[\s\S]*?\n  \}\)/)
    expect(block, 'saveNotes 선언을 못 찾았다 — 이름이 바뀌었으면 이 시험을 고쳐라').toBeTruthy()
    expect(block![0]).toContain('recursive,')
    expect(block![0]).toContain('recursiveMaxCycles: rmax')
  })

  it('★복제 프리필이 템플릿의 한도를 버리지 않는다★', () => {
    expect(body).toContain('if (t.recursive_max_cycles != null) setRmax(String(t.recursive_max_cycles))')
  })
})
