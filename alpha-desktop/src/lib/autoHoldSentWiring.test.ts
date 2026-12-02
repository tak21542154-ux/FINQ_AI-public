/**
 * PC 「➕ 새 전략 등록」 자동보유선 세 칸 — 배선 시험 (2026-10-08 · 조각 ᵈʳᵛ-ᵃʰˢⁿᵗ)
 *
 * ★왜 소스를 읽어 재나★ 이 조각이 없앤 거짓말은 ⟪같은 화면의 두 수가 갈라진 것⟫ 이다 —
 * `handleSave` 는 세 칸을 `Math.max(하한, Math.abs(..) || 기본값)` 으로 **고쳐서** 싣고,
 * 바로 아래 ⚠ 고지(되밀림 전량청산선)는 ⟪입력칸 원값⟫ 으로 셈했다. 그래서 `-5` 를
 * 적은 고객에게 고지는 「첫 목표 +3% · 선은 본전(0%)」 이라 적는데 등록되는 전략은
 * 「첫 목표 +5% · 선은 +2%」 였다. 그 줄은 ★남은 전량이 청산되는 수익률★ 을 말한다.
 *
 * 식을 한 벌(`scheduledEntry.autoHoldSentPct`·`autoHoldSentScalePct`)로 묶어 고쳤는데,
 * 순수 함수 시험만으로는 ★폼이 그 한 벌을 쓰기를 그만둬도 초록불★ 이 뜬다 —
 * 형제 `scheduledExpireDaysWiring.test.ts`·`splitNextAtWiring.test.ts` 와 같은 부류다.
 * 그래서 ⑴ 폼이 그 한 벌을 부르는지 ⑵ 고지·등록·경고 셋이 **같은 한 벌**에서
 * 수를 받는지 ⑶ 옛 인라인 식이 되살아나지 않았는지 를 센다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const src = readFileSync(resolve(__dirname, '../components/trading/StrategyForm.tsx'), 'utf-8')

/** 주석을 뺀 본문 — 머리말·근거 주석이 함수 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const body = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('StrategyForm — 자동보유선 세 칸의 「실리는 값」 한 벌을 쓴다', () => {
  it('그 한 벌을 import 한다', () => {
    //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
    //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
    expect(src).toMatch(/import \{[^}]*autoHoldSentPct[^}]*\} from '\.\.\/\.\.\/lib\/scheduledEntry'/)
    expect(src).toMatch(/import \{[^}]*autoHoldSentScalePct[^}]*\} from '\.\.\/\.\.\/lib\/scheduledEntry'/)
  })

  it('★고지가 등록에 실리는 값으로 셈한다★ `autoHoldFloorIn` 이 원값을 안 쓴다', () => {
    const block = body.match(/const autoHoldFloorIn = \{[\s\S]*?\n  \}/)
    expect(block, 'autoHoldFloorIn 선언을 못 찾았다 — 이름이 바뀌었으면 이 시험을 고쳐라').toBeTruthy()
    const decl = block![0]
    expect(decl).toContain('autoHoldSentPct(autoFirst')
    expect(decl).toContain('autoHoldSentPct(autoStep')
    // 종전 거짓말의 모양 — 입력칸을 그대로 넘기던 두 자리가 되살아나면 빨강이다.
    expect(decl).not.toContain('Number(autoFirst)')
    expect(decl).not.toContain('Number(autoStep)')
    // 「첫 목표에 닿은 직후」의 선을 말하는 줄이다 — level 1 이 아니면 다른 선이 된다.
    expect(decl).toContain('level: 1')
  })

  it('★등록도 같은 한 벌을 쓴다★ 세 칸의 인라인 식이 남아 있지 않다', () => {
    expect(body).toContain('auto_hold_first_pct: autoHoldSentPct(autoFirst')
    expect(body).toContain('auto_hold_step_pct: autoHoldSentPct(autoStep')
    expect(body).toContain('auto_hold_scale_pct: autoHoldSentScalePct(autoScale)')
    // 식이 두 곳으로 갈라지면 고지와 등록이 다시 다른 수를 말한다.
    expect(body).not.toContain('Math.abs(num(autoFirst))')
    expect(body).not.toContain('Math.abs(num(autoStep))')
    expect(body).not.toContain('Math.abs(num(autoScale))')
  })

  it('★값이 바뀌어 실린다는 사실을 말하는 경고에 세 칸을 넘긴다★', () => {
    const block = body.match(/const saveNotes = formSaveNormalizeNotes\(\{[\s\S]*?\n  \}\)/)
    expect(block, 'saveNotes 선언을 못 찾았다 — 이름이 바뀌었으면 이 시험을 고쳐라').toBeTruthy()
    const decl = block![0]
    expect(decl).toContain('autoHoldFirstPct: autoFirst')
    expect(decl).toContain('autoHoldStepPct: autoStep')
    expect(decl).toContain('autoHoldScalePct: autoScale')
    // 모드를 넘기지 않으면 자동보유선이 아닌 고객에게도 경고가 뜬다.
    expect(decl).toContain('holdLineMode')
  })

  it('⚠ 고지 줄은 그대로 그려진다 — 이 조각은 그릴 자리를 없애지 않았다', () => {
    expect(body).toContain('autoHoldFirstFloorNote(autoHoldFloorIn)')
    expect(body).toContain('autoHoldFloorPct(autoHoldFloorIn)')
  })
})
