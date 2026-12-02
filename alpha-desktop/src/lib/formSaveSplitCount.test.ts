// PC 「➕ 새 전략 등록」(환경설정 폼) 「분할매수/분할매도 ★회★」 두 칸 — 실리는 값 한 벌에 못 박는다 (2026-10-08)
//
// ★이 둘은 「만료」 칸과 ⟪같은 꼴⟫ 이었다★ 칸에 `min`·`max` 가 0개라 「50」·「3.5」·「-5」 를
// 적을 수 있는데 등록은 `Math.min(20, …)`·`Math.round(…)` 로 고쳐서 싣는다. 그런데
// ⑴ 깎여 실리는 사실을 적는 자리가 ★0곳★ 이었고 ⑵ 미리보기 사유가 ⟪원값⟫ 으로
// 「**분할매도 50회** 는 미리보기 엔진에 없습니다」 라고 적어 ★등록되지 않는 횟수★ 를
// 고객의 전략으로 가리켰다. 둘 다 여기서 못 박는다 — 갈라지면 다시 거짓말이 된다.

import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  FORM_SAVE_SPLIT_COUNT,
  formSentSplitCount,
  formSaveNormalizeNotes,
  formSimApproxNotes,
} from './scheduledEntry'

/** 분할 두 칸을 뺀 나머지는 ★한 글자도 경고가 안 나는★ 정상 입력으로 고정한다. */
const CLEAN = {
  targetPct: '3',
  stopLossPct: '2',
  holdQtyPct: '100',
  holdLineMode: '손절선사용',
} as const

/** 분할 두 칸을 뺀 나머지는 ★분할 줄 하나만 남는★ 정상 입력으로 고정한다. */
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
  expiresInDays: 5,
  recursive: true,
} as const

/** 고지 상자에서 ⟪분할 횟수⟫ 줄만 골라낸다. */
const splitNotes = (splitBuyCount: unknown, splitSellCount: unknown) =>
  formSaveNormalizeNotes({
    ...CLEAN,
    splitBuyCount: splitBuyCount as string,
    splitSellCount: splitSellCount as string,
  }).filter((n) => n.startsWith('**분할'))

/** 미리보기 사유 중 ⟪분할⟫ 줄 하나. */
const splitSimLine = (splitBuyCount: number, splitSellCount: number) =>
  formSimApproxNotes({ ...CLEAN_SIM, splitBuyCount, splitSellCount }).find((n) => n.includes('분할'))

describe('formSentSplitCount — `handleSave` 가 싣는 식 그대로', () => {
  // ★종전 `StrategyForm.tsx` 의 그 식★ — 한 글자도 달라지면 안 된다(실주문 전략이다).
  const old = (v: string | number) => Math.max(1, Math.min(20, Math.round(Number(v)) || 1))

  it('칸에 넣을 수 있는 값 전부에서 종전 식과 같은 수를 낸다', () => {
    for (const v of ['', '0', '1', '2', '20', '21', '50', '0.4', '1.6', '3.5', '-5', '999', 1, 50, 3.5, 0.4]) {
      expect(formSentSplitCount(v)).toBe(old(v))
    }
  })

  it('숫자로 읽히지 않는 값도 종전 식과 같다', () => {
    for (const v of ['abc', '.', '-', ' ']) {
      expect(formSentSplitCount(v)).toBe(old(v))
    }
  })

  it('화면 기본값 1(나누지 않음)은 1 그대로 실린다', () => {
    expect(formSentSplitCount('1')).toBe(1)
  })

  it('★50 은 상한에 깎여 20 으로 실린다★ — 이것이 이 조각의 결함이다', () => {
    expect(formSentSplitCount('50')).toBe(FORM_SAVE_SPLIT_COUNT.max)
  })

  it('3.5 는 반올림되어 4 로 실린다', () => {
    expect(formSentSplitCount('3.5')).toBe(4)
  })

  it('음수·0·빈칸·숫자아님은 모두 기본값 1 이 실린다', () => {
    for (const v of ['-5', '0', '', 'abc', '.']) {
      expect(formSentSplitCount(v)).toBe(FORM_SAVE_SPLIT_COUNT.min)
    }
  })

  it('서버 범위와 같은 수를 들고 있다 — `Field(ge=1, le=20)`', () => {
    expect(FORM_SAVE_SPLIT_COUNT.min).toBe(1)
    expect(FORM_SAVE_SPLIT_COUNT.max).toBe(20)
  })
})

describe('formSaveNormalizeNotes — 분할 두 칸이 ⟪고쳐져 실린다⟫ 는 사실을 말한다', () => {
  it('★1~20 정수를 적은 고객의 화면은 한 글자도 바뀌지 않는다★', () => {
    for (const v of ['1', '3', '20']) expect(splitNotes(v, v)).toEqual([])
  })

  it('★모르면 침묵한다★ 부르는 쪽이 칸을 안 넘기면 0줄이다', () => {
    expect(formSaveNormalizeNotes({ ...CLEAN })).toEqual([])
    expect(splitNotes(undefined, undefined)).toEqual([])
    expect(splitNotes(null, null)).toEqual([])
  })

  it('★50 → 20★ 깎여 실리는 수를 등록 전에 적는다', () => {
    const [line] = splitNotes('1', '50')
    expect(line).toContain('분할매도 횟수')
    expect(line).toContain('**50회**')
    expect(line).toContain('**1~20회**')
    expect(line).toContain('**20회** 가 실립니다')
  })

  it('두 칸이 다 걸리면 두 줄이고 ★어느 칸인지★ 가 각 줄에 적힌다', () => {
    const lines = splitNotes('50', '21')
    expect(lines).toHaveLength(2)
    expect(lines[0]).toContain('분할매수 횟수')
    expect(lines[1]).toContain('분할매도 횟수')
  })

  it('★깎임과 반올림을 다른 말로 적는다★ 3.5 는 ⟪한 번 단위⟫ 다', () => {
    const [line] = splitNotes('3.5', '1')
    expect(line).toContain('**4회** 가 실립니다')
    expect(line).toContain('한 번 단위로만 등록됩니다')
    expect(line).not.toContain('1~20회')
  })

  it('빈칸·0 은 ⟪무엇이 실리는가⟫ 를 말한다 — 「바뀌었다」 가 아니다', () => {
    const [line] = splitNotes('', '1')
    expect(line).toContain('**0(빈칸 포함)**')
    expect(line).toContain('기본값 **1회**')
    expect(line).toContain('나누지 않고 한 번에')
  })

  it('숫자로 읽히지 않는 값은 그렇게 말한다', () => {
    const [line] = splitNotes('.', '1')
    expect(line).toContain('숫자로 읽히지 않습니다')
    expect(line).toContain('기본값 **1회**')
  })

  it('음수는 하한에 걸려 1 이 실린다고 적는다', () => {
    const [line] = splitNotes('-5', '1')
    expect(line).toContain('**-5회**')
    expect(line).toContain('**1회** 가 실립니다')
  })

  it('★간격(초) 칸은 ‹횟수› 줄과 섞이지 않는다★ 그 칸은 현재로 다른 시험이 잰다', () => {
    // 이 상자는 2026-10-08 부터 간격 칸도 말한다(범위 안의 소수·음수 한 갈래다). 다만
    // 여기는 그 칸을 안 넘기므로 ‹횟수› 줄만 생긴다 — 섞여 나오지 않는지를 재는 자리다.
    // 간격 칸 자체는 `formSaveSplitInterval.test.ts` 가 전부 못 박는다.
    expect(splitNotes('1', '1')).toEqual([])
  })
})

describe('formSimApproxNotes — 분할 줄이 ⟪실리는 횟수⟫ 를 적는다', () => {
  it('★종전 거짓말이 사라졌다★ 50 을 넣어도 등록되는 20 을 적는다', () => {
    const line = splitSimLine(1, 50)
    expect(line).toContain('**분할매도 20회**')
    expect(line).not.toContain('50회')
  })

  it('1~20 정수를 적은 고객의 줄은 ★한 글자도 바뀌지 않는다★', () => {
    expect(splitSimLine(3, 5)).toContain('**분할매수 3회 · 분할매도 5회**')
  })

  it('1 회(나누지 않음)에서는 ★종전처럼★ 이 줄 자체가 없다 — 없던 줄을 만들지 않는다', () => {
    expect(splitSimLine(1, 1)).toBeUndefined()
    // 0·빈칸도 실리는 수가 1 이라 종전처럼 침묵한다.
    expect(splitSimLine(0, 0)).toBeUndefined()
  })

  it('음수를 넣어도 ⟪1 회⟫ 가 실리므로 줄을 만들지 않는다', () => {
    expect(splitSimLine(-5, -5)).toBeUndefined()
  })
})

/**
 * ★배선 시험 — 순수 함수만 재면 폼이 한 벌을 안 써도 초록불이다★
 * 형제 `formSaveExpireDays.test.ts`·`autoHoldSentWiring.test.ts` 와 같은 부류다.
 * 이 조각이 없앤 거짓말은 ⟪같은 화면의 두 수가 갈라진 것⟫ 이라, 갈라질 수 있는
 * 자리(등록·고지·미리보기 사유)가 전부 한 벌을 보는지 소스로 센다.
 */
describe('StrategyForm — 분할 「회」 두 칸의 「실리는 값」 한 벌을 쓴다', () => {
  const src = readFileSync(resolve(__dirname, '../components/trading/StrategyForm.tsx'), 'utf-8')
  /** 주석을 뺀 본문 — 근거 주석이 옛 식을 인용하는 것을 «배선» 으로 세지 않는다. */
  const body = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

  it('그 한 벌을 import 한다', () => {
    //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
    //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
    expect(src).toMatch(/import \{[^}]*formSentSplitCount[^}]*\} from '\.\.\/\.\.\/lib\/scheduledEntry'/)
  })

  it('★등록이 그 한 벌에서 수를 받는다★ 옛 인라인 식이 되살아나지 않았다', () => {
    expect(body).toContain('split_buy_count: formSentSplitCount(bcnt)')
    expect(body).toContain('split_sell_count: formSentSplitCount(scnt)')
    // 종전 거짓말의 모양 — 식이 폼 안에만 적혀 있어 고지가 갈라졌던 그 자리다.
    expect(body).not.toMatch(/split_(buy|sell)_count:\s*Math\.max/)
  })

  it('★고지가 같은 칸을 본다★ `formSaveNormalizeNotes` 에 분할 두 칸을 넘긴다', () => {
    const block = body.match(/const saveNotes = formSaveNormalizeNotes\(\{[\s\S]*?\n  \}\)/)
    expect(block, 'saveNotes 선언을 못 찾았다 — 이름이 바뀌었으면 이 시험을 고쳐라').toBeTruthy()
    expect(block![0]).toContain('splitBuyCount: bcnt')
    expect(block![0]).toContain('splitSellCount: scnt')
  })

  it('★미리보기 사유도 같은 칸을 본다★ `formSimApproxNotes` 에 분할 두 칸을 넘긴다', () => {
    expect(body).toMatch(/splitBuyCount:\s*Number\(bcnt\)/)
    expect(body).toMatch(/splitSellCount:\s*Number\(scnt\)/)
  })

  it('★간격(초) 두 칸도 제 한 벌을 쓴다 — 보내는 수는 그대로다★', () => {
    // 이 줄은 ⟪횟수 조각⟫ 의 범위 가드였다(그 회차는 간격을 일부러 안 건드렸다).
    // 다음 조각이 간격 두 칸을 같은 꼴로 묶었으므로 식의 ⟪자리⟫ 는 옮겨졌다 —
    // 옮겨진 뒤에도 ★보내는 수가 같은지★ 는 `formSaveSplitInterval.test.ts` 가
    // 종전 식과 값별로 대조해 못 박는다. 여기서는 옛 인라인 식이 되살아나
    // ⟪두 자리에 두 식⟫ 이 되지 않는 것만 센다.
    expect(body).toContain('split_buy_interval_sec: splitIntervalSentSec(bsec)')
    expect(body).toContain('split_sell_interval_sec: splitIntervalSentSec(ssec)')
    expect(body).not.toMatch(/split_(buy|sell)_interval_sec:\s*Math\.max/)
  })
})
