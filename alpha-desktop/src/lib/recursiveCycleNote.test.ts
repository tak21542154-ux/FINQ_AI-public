// @vitest-environment node
// ↑ 소스 글자와 순수 함수만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
/**
 * 반복매매 진행·한도 한 줄(`recursiveCycleNote`)과 그 배선을 못박는다.
 * (BACKLOG ᵈʳᵛ-ʳᶜʸᶜ — 2026-09-28)
 *
 * ★왜 소스도 같이 읽나★ `StrategyPanel.tsx` 는 vitest 렌더 대상이 아니다.
 * 판정만 초록이고 **그리는 자리가 조용히 빠지는** 꼴을 잡으려면 이 방법뿐이다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { recursiveCycleExhausted, recursiveCycleNote, recursiveTemplateRowVerdict } from './recursiveCycleNote'

describe('recursiveCycleNote — 침묵해야 하는 자리(§178)', () => {
  it('반복매매를 안 쓰는 전략에는 한 글자도 안 적는다', () => {
    expect(recursiveCycleNote({ recursive: false, maxCycles: 3, cycleCount: 2 })).toBeNull()
    expect(recursiveCycleNote({ maxCycles: 3, cycleCount: 2 })).toBeNull()
    expect(recursiveCycleNote({ recursive: null, maxCycles: 3, cycleCount: 2 })).toBeNull()
  })

  it('`cycle_count` 를 모르는 회(구버전 서버)는 0 으로 가정하지 않는다', () => {
    expect(recursiveCycleNote({ recursive: true, maxCycles: 3 })).toBeNull()
    expect(recursiveCycleNote({ recursive: true, maxCycles: 3, cycleCount: null })).toBeNull()
  })

  it('서버가 낼 수 없는 값(음수·소수·NaN)은 반올림해서 있는 척하지 않는다', () => {
    expect(recursiveCycleNote({ recursive: true, maxCycles: 3, cycleCount: -1 })).toBeNull()
    expect(recursiveCycleNote({ recursive: true, maxCycles: 3, cycleCount: 1.5 })).toBeNull()
    expect(recursiveCycleNote({ recursive: true, maxCycles: 3, cycleCount: Number.NaN })).toBeNull()
    expect(recursiveCycleNote({ recursive: true, maxCycles: 1.5, cycleCount: 1 })).toBeNull()
    expect(recursiveCycleNote({ recursive: true, maxCycles: 101, cycleCount: 1 })).toBeNull()
    expect(recursiveCycleNote({ recursive: true, maxCycles: -1, cycleCount: 1 })).toBeNull()
  })

  it('한도 0(무제한)에 재진입이 0회면 침묵한다 — 「반복 ON」 칸이 이미 하는 말이다', () => {
    expect(recursiveCycleNote({ recursive: true, maxCycles: 0, cycleCount: 0 })).toBeNull()
  })
})

describe('recursiveCycleNote — 적어야 하는 말', () => {
  it('한도 0(무제한)에 재진입이 있었으면 누적 회차를 적는다', () => {
    expect(recursiveCycleNote({ recursive: true, maxCycles: 0, cycleCount: 4 })).toBe(
      '반복매매 재진입 누적 4회 — 만료 전까지 횟수 제한이 없습니다',
    )
  })

  it('한도가 남았으면 몇 회 더 도는지 적는다', () => {
    expect(recursiveCycleNote({ recursive: true, maxCycles: 3, cycleCount: 0 })).toBe(
      '반복매매 3회 중 0회 끝 — 3회 더 재진입합니다',
    )
    expect(recursiveCycleNote({ recursive: true, maxCycles: 3, cycleCount: 2 })).toBe(
      '반복매매 3회 중 2회 끝 — 1회 더 재진입합니다',
    )
  })

  it('★한도를 다 채운 전략은 «더 안 돈다» 고 적는다 — 이 결함의 고갱이다★', () => {
    // 엔진: `if s.recursive_max_cycles and s.cycle_count >= s.recursive_max_cycles: return`
    expect(recursiveCycleNote({ recursive: true, maxCycles: 3, cycleCount: 3 })).toBe(
      '반복매매 3회를 다 채웠습니다 — 청산해도 다시 진입하지 않습니다',
    )
    // 엔진이 마지막 증가를 커밋한 뒤 한 번 더 세어도 같은 말이어야 한다.
    expect(recursiveCycleNote({ recursive: true, maxCycles: 3, cycleCount: 5 })).toBe(
      '반복매매 3회를 다 채웠습니다 — 청산해도 다시 진입하지 않습니다',
    )
  })

  it('투자자문·수익보장으로 읽히는 말을 안 쓴다(컴플라이언스)', () => {
    const all = [
      recursiveCycleNote({ recursive: true, maxCycles: 0, cycleCount: 4 }),
      recursiveCycleNote({ recursive: true, maxCycles: 3, cycleCount: 1 }),
      recursiveCycleNote({ recursive: true, maxCycles: 3, cycleCount: 3 }),
    ].join('\n')
    for (const bad of ['자동매매', '수익보장', '보장', '추천', '일임', '자문']) {
      expect(all).not.toContain(bad)
    }
  })
})

describe('recursiveCycleExhausted — 색을 고르는 판정', () => {
  it('한도를 다 채운 전략만 참이다', () => {
    expect(recursiveCycleExhausted({ recursive: true, maxCycles: 3, cycleCount: 3 })).toBe(true)
    expect(recursiveCycleExhausted({ recursive: true, maxCycles: 3, cycleCount: 2 })).toBe(false)
  })

  it('무제한·반복 꺼짐·모르는 회는 거짓이다', () => {
    expect(recursiveCycleExhausted({ recursive: true, maxCycles: 0, cycleCount: 9 })).toBe(false)
    expect(recursiveCycleExhausted({ recursive: false, maxCycles: 3, cycleCount: 3 })).toBe(false)
    expect(recursiveCycleExhausted({ recursive: true, maxCycles: 3 })).toBe(false)
  })
})

describe('배선 — 전략 파라미터 패널이 이 줄을 실제로 그린다', () => {
  const SRC = readFileSync(
    resolve(__dirname, '../components/trading/StrategyPanel.tsx'),
    'utf-8',
  )

  it('판정 한 벌을 불러 쓴다 — 화면에 문구를 베껴 적지 않는다', () => {
    // ★경로를 «import 처럼» 적지 않는다★ `scripts/check_all.py` 의 「import 누락」
    //   검사가 파일 글자에서 import 를 긁어 가는데, 시험이 남의 폴더 기준 경로를
    //   통째로 적어 두면 이 파일에서 풀리지 않아 깨진 import 로 잡힌다.
    expect(SRC).toContain("lib/recursiveCycleNote'")
    expect(SRC).toContain('recursiveCycleNote(cyc)')
    expect(SRC).toContain('recursiveCycleExhausted(cyc)')
    expect(SRC).not.toContain('회 더 재진입합니다')
  })

  it('서버가 보내는 세 칸을 그대로 넘긴다', () => {
    // ★한 벌만 있어야 한다★ 두 판정이 같은 값을 따로 적으면 한쪽만 고쳐져
    //   문구와 색이 서로 다른 전략을 가리킨다 — 그래서 **정확히 한 번**을 센다.
    for (const field of [
      'recursive: selected.recursive,',
      'maxCycles: selected.recursive_max_cycles,',
      'cycleCount: selected.cycle_count,',
    ]) {
      expect(SRC.split(field).length - 1).toBe(1)
    }
  })

  it('적을 것이 없으면 아무것도 안 그린다', () => {
    expect(SRC).toContain('if (!note) return null')
  })

  it('★끝난 전략에는 안 그린다(§178)★ 문이 같은 패널 이웃 세 줄과 한 벌이다', () => {
    // 「몇 회 더 도는가」는 앞날의 이야기라 청산·만료·취소된 줄에는 거짓이 된다.
    // 이 패널은 종료된 전략도 고른다(바로 아래 「… — 종료된 전략」 자리가 그 증거다).
    expect(SRC).toContain('{!TERMINAL_STATUS.has(selected.status) && (() => {')
    // 같은 뜻의 문이 이 파일에 **여러 벌** 생기지 않게 못박는다 — 종료 판정은
    // `TERMINAL_STATUS` 한 집합뿐이고 청산·만료·취소 셋만 들어 있다.
    expect(SRC).toContain("const TERMINAL_STATUS = new Set(['exited', 'expired', 'cancelled'])")
    // ★`paused` 는 막지 않는다★ 되돌릴 수 있는 정지라 재개하면 다시 도는 전략이다.
    //   여기서 지우면 「반복 ON」 칸만 남아 이 결함이 그대로 되살아난다.
    expect(SRC).not.toContain("=== 'paused' && (() => {")
  })

  it('타입에 한도 칸이 있다 — 없으면 `undefined` 가 조용히 흘러 침묵만 남는다', () => {
    const DTO = readFileSync(resolve(__dirname, '../api/backend.ts'), 'utf-8')
    expect(DTO).toContain('recursive_max_cycles?: number')
  })
})

describe('recursiveTemplateRowVerdict — 전략마켓 상세 «반복매매» 행 (2026-10-14 · 조각 ㊀)', () => {
  it('★이 조각의 핵심★ 3바퀴 전략과 무제한 전략이 서로 다른 문장이 된다', () => {
    const capped = recursiveTemplateRowVerdict({ recursive: true, maxCycles: 3 })
    const unlimited = recursiveTemplateRowVerdict({ recursive: true, maxCycles: 0 })
    expect(capped.kind).toBe('capped')
    expect(unlimited.kind).toBe('unlimited')
    expect(capped.value).toContain('3회')
    expect(capped.value).toContain('3번째 청산에서 종료')
    expect(unlimited.value).toContain('횟수 제한 없음')
    expect(capped.value).not.toBe(unlimited.value)
    // 옛 두 글자로 되돌아가지 않는다.
    expect(capped.value).not.toBe('사용')
    expect(unlimited.value).not.toBe('사용')
  })

  it('한도 0 은 「반복 0회」가 아니라 ⟪만료까지 무제한⟫ 이라고 함께 적는다(§178)', () => {
    const r = recursiveTemplateRowVerdict({ recursive: true, maxCycles: 0 })
    expect(r.note).toContain('만료일까지')
    expect(r.note).toContain('0')
    // 「0회만 반복」 으로 읽히는 문장을 만들지 않는다.
    expect(r.value).not.toContain('0회')
  })

  it('한도 1회는 첫 청산에서 끝난다고 적는다 — 엔진이 `1 >= 1` 로 멈춘다', () => {
    const r = recursiveTemplateRowVerdict({ recursive: true, maxCycles: 1 })
    expect(r.kind).toBe('capped')
    expect(r.value).toContain('첫 청산에서 종료')
    expect(r.note).toContain('다시 진입하지 않습니다')
  })

  it('반복매매를 안 쓰면 종전 그대로 「사용안함」 한 글자다 — 없는 한도를 적지 않는다', () => {
    const r = recursiveTemplateRowVerdict({ recursive: false, maxCycles: 3 })
    expect(r.kind).toBe('off')
    expect(r.value).toBe('사용안함')
    expect(r.note).toBeNull()
  })

  it('칸이 아예 없는 게시본에는 행을 세우지 않는다(종전 `p.recursive != null` 게이트)', () => {
    for (const v of [undefined, null]) {
      const r = recursiveTemplateRowVerdict({ recursive: v as never, maxCycles: 3 })
      expect(r.kind).toBe('absent')
      expect(r.value).toBeNull()
      expect(r.note).toBeNull()
    }
  })

  it('한도를 모르는 옛 게시본(2026-10 이전)은 「사용」 그대로 두고 침묵한다', () => {
    for (const m of [undefined, null, 2.5, -1, 101, NaN]) {
      const r = recursiveTemplateRowVerdict({ recursive: true, maxCycles: m as never })
      expect(r.kind).toBe('unknown')
      expect(r.value).toBe('사용')
      expect(r.note).toBeNull()
    }
  })

  it('서버 상한 100 까지는 그 수를 그대로 적는다', () => {
    expect(recursiveTemplateRowVerdict({ recursive: true, maxCycles: 100 }).value).toContain('100회')
  })
})

describe('전략마켓 상세가 그 판정을 실제로 쓰고 있다 — PC', () => {
  const SRC = readFileSync(
    resolve(__dirname, '../components/marketplace/TemplateDetailModal.tsx'),
    'utf-8',
  )
  it('짝 모듈을 불러 행을 세운다 — 옛 ON/OFF 한 줄로 되돌아가지 않았다', () => {
    expect(SRC).toContain("recursiveTemplateRowVerdict")
    expect(SRC).toContain("maxCycles: p.recursive_max_cycles")
    expect(SRC).not.toContain("value: p.recursive ? '사용' : '사용안함'")
  })
  it('타입에 한도 칸이 있다 — 없으면 `undefined` 가 흘러 「사용」 두 글자로 돌아간다', () => {
    const DTO = readFileSync(resolve(__dirname, '../api/backend.ts'), 'utf-8')
    expect(DTO).toContain('recursive_max_cycles?: number | null')
  })
})
