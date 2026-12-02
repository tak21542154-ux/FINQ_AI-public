// PC 「➕ 새 전략 등록」 [📊 과거 성과 미리보기] — 「최대 반복 횟수」 를 못 박는다 (2026-10-14)
//
// ★무엇이 거짓이었나(§178)★ 미리보기 엔진(`alpha-backend/app/services/backtest/`)에는
// 사이클 한도가 ★0건★ 이다(`recursive`·`cycle` grep 0건) — 조회 구간 안에서 조건을
// 만날 때마다 ⟪횟수 제한 없이⟫ 다시 진입한다. 그런데 실엔진은 청산할 때마다
// `cycle_count` 를 올리고 `cycle_count >= recursive_max_cycles` 면 ★재무장하지 않는다★
// (`scheduled_strategy_engine.py:4887`). 「반복매매 사용 · 최대 3회」 로 둔 고객은
// ⟪훨씬 많이 돈 전략⟫ 의 승률·수익률·거래수를 제 전략의 성적으로 읽었고, 그 사실을
// 적는 줄이 ★0곳★ 이었다 — 「사용안함」 갈래만 2026-09 부터 말하고 있었다.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { formSentRecursiveMaxCycles, formSimApproxNotes } from './scheduledEntry'

/** 반복 두 칸을 뺀 나머지는 ★한 줄도 사유가 안 나는★ 정상 입력으로 고정한다. */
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
  expiresInDays: 0,
  recursive: true,
} as const

const cycLine = (recursiveMaxCycles?: number | string | null, recursive = true) =>
  formSimApproxNotes({ ...CLEAN_SIM, recursive, recursiveMaxCycles }).find((n) => n.includes('반복'))

describe('formSimApproxNotes — 반복매매를 ⟪켠⟫ 회도 말한다', () => {
  it('★종전 침묵이 사라졌다★ 「3회」 로 제한한 전략에 그 사실이 적힌다', () => {
    const line = cycLine('3')
    expect(line).toContain('**최대 반복 횟수 3회**')
    expect(line).toContain('횟수 제한 없이')
    expect(line).toContain('3번째 청산에서 끝납니다')
  })

  it('★0(무제한)은 침묵한다★ 그 회에는 미리보기와 실엔진이 같은 규칙이다', () => {
    expect(cycLine('0')).toBeUndefined()
    expect(cycLine('')).toBeUndefined()
  })

  it('★모르면 침묵한다★ 부르는 쪽이 칸을 안 넘기면 0픽셀 — 종전 화면 그대로다', () => {
    expect(cycLine(undefined)).toBeUndefined()
    expect(cycLine(null)).toBeUndefined()
  })

  it('★수는 ⟪실리는 값⟫ 이다★ 상한을 넘긴 101 에도 등록되는 100 을 적는다', () => {
    const line = cycLine('101')
    expect(line).toContain('**최대 반복 횟수 100회**')
    expect(line).not.toContain('101')
    expect(formSentRecursiveMaxCycles('101')).toBe(100)
  })

  it('소수·음수도 ⟪실리는 값⟫ 으로 적거나(반올림) 무제한이면 침묵한다', () => {
    expect(cycLine('2.5')).toContain('**최대 반복 횟수 3회**')
    // 음수는 `Math.max(0, …)` 가 0 으로 눌러 ⟪무제한⟫ 이 된다 — 어긋남이 없다.
    expect(cycLine('-5')).toBeUndefined()
  })

  it('「사용안함」 갈래는 ★한 글자도 바뀌지 않았다★ — 종전 문장 그대로다', () => {
    const line = cycLine('3', false)
    expect(line).toContain('반복매매를 **사용안함** 으로 뒀지만')
    expect(line).not.toContain('최대 반복 횟수')
  })

  it('★이 조각이 없던 줄을 더하지 않는다★ 반복 줄 말고는 종전과 같은 개수다', () => {
    const before = formSimApproxNotes({ ...CLEAN_SIM }).length
    const after = formSimApproxNotes({ ...CLEAN_SIM, recursiveMaxCycles: '3' }).length
    expect(before).toBe(0)
    expect(after).toBe(1)
  })
})

/**
 * ★배선 시험 — 순수 함수만 재면 폼이 그 칸을 안 넘겨도 초록불이다★
 * 형제 `formSaveSplitCount.test.ts`·`formSaveExpireDays.test.ts` 와 같은 부류다.
 */
describe('StrategyForm — 미리보기 사유가 「최대 반복 횟수」 칸을 본다', () => {
  const src = readFileSync(resolve(__dirname, '../components/trading/StrategyForm.tsx'), 'utf-8')
  /** 주석을 뺀 본문 — 근거 주석의 인용을 «배선» 으로 세지 않는다. */
  const body = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

  it('★미리보기 사유에 그 칸을 넘긴다★', () => {
    const block = body.match(/setPreviewNotes\(formSimApproxNotes\(\{[\s\S]*?\}\)\)/)
    expect(block, 'setPreviewNotes 호출을 못 찾았다 — 이름이 바뀌었으면 이 시험을 고쳐라').toBeTruthy()
    expect(block![0]).toContain('recursiveMaxCycles: rmax')
    expect(block![0]).toContain('recursive,')
  })

  it('★등록이 보는 칸과 같은 칸이다★ `recursive_max_cycles` 도 `rmax` 에서 나온다', () => {
    expect(body).toContain('recursive_max_cycles: recursive ? formSentRecursiveMaxCycles(rmax) : 0')
  })

  it('그 한 벌을 import 한다', () => {
    //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
    //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
    expect(src).toMatch(/import \{[^}]*formSimApproxNotes[^}]*\} from '\.\.\/\.\.\/lib\/scheduledEntry'/)
  })
})
