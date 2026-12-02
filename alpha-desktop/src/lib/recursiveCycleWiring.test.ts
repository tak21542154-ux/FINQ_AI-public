/**
 * 「반복매매가 몇 바퀴째고 몇 바퀴 더 도는가」를 **그 전략을 그리는 PC 화면 전부**가
 * 말하는지 — 배선 시험 (2026-10-03 · 조각 ᵈʳᵛ-ʳᶜʸᶜˡˢᵗ)
 *
 * ★왜 소스를 읽어 재나★ 이 결함은 형제 `trailingSavedGateWiring.test.ts`·
 * `exitSavedGateWiring.test.ts`·`dcaDropGateWiring.test.ts` 와 **같은 부류**다 —
 * 「문구는 있는데 부르는 곳이 모자랐다」. `recursiveCycleNote`·`…Exhausted` 는
 * 2026-09-28 부터 PC 에 있었고 `StrategyPanel`(예약매매 패널) 하나만 불렀다.
 * 그런데 같은 전략을 그리는 PC 화면은 **둘**이다 — 매매화면 '전략' 탭 목록
 * (`StrategyRunList`)은 반복매매를 숫자로도 찍지 않아, 「감시중」 으로 선 줄이
 * 첫 바퀴인지 세 번째 바퀴인지 고객이 가릴 자리가 0곳이었다(폰 카드는 적고 있었다).
 * 순수 함수 시험만으로는 그 한 자리가 다시 빠져도 초록불이 뜬다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { recursiveCycleExhausted, recursiveCycleNote } from './recursiveCycleNote'

/**
 * 반복매매를 켠 전략을 그리는 PC 화면. **셋 다** 같은 사실을 말해야 한다.
 *
 * ★2026-10-03 에 하나가 더 있었다 (조각 ᵈʳᵛ-ʳᶜʸᶜᵖⁿˡ)★ 예약매매 패널
 * (`ScheduledStrategyPanel`)은 ⛔·⊘·🕒·⚠·종가청산·신용융자까지 적으면서
 * `recursive` grep **0건** 이었다 — 같은 전략을 폰 카드·「전략」 목록·전략 상세
 * 셋에서는 ↻/✓ 가 서는데 **그 예약매매 카드에서만 사라졌다.**
 */
const FILES = ['StrategyPanel', 'StrategyRunList', 'ScheduledStrategyPanel'] as const

const read = (n: string) =>
  readFileSync(resolve(__dirname, `../components/trading/${n}.tsx`), 'utf-8')

/** 주석을 뺀 본문 — 머리말이 근거로 함수 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('반복매매 진행·한도 — 그 전략을 그리는 PC 세 화면이 한 벌을 쓴다', () => {
  for (const n of FILES) {
    it(`${n} 은 그 판정을 부른다`, () => {
      const b = body(read(n))
      //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
      //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
      expect(read(n)).toContain("/lib/recursiveCycleNote'")
      expect(b).toContain('recursiveCycleNote(')
    })

    it(`${n} 은 끝난 반복과 도는 반복을 색으로 가른다 — 판정도 한 벌이다`, () => {
      const b = body(read(n))
      expect(b).toContain('recursiveCycleExhausted(')
      //: 문구를 다시 파싱해 색을 고르면 두 화면이 갈라진다.
      expect(b).toMatch(/done \? '✓ ' : '↻ '/)
    })

    it(`${n} 은 칸 셋을 한 번만 모아 두 판정에 같은 값을 넘긴다`, () => {
      const b = body(read(n))
      expect(b).toMatch(/maxCycles:\s*\w+\.recursive_max_cycles/)
      expect(b).toMatch(/cycleCount:\s*\w+\.cycle_count/)
    })

    it(`${n} 은 그 문장을 여기서 다시 짓지 않는다`, () => {
      const b = body(read(n))
      expect(b).not.toContain('다시 진입하지 않습니다')
      expect(b).not.toContain('회 더 재진입합니다')
      expect(b).not.toContain('횟수 제한이 없습니다')
    })
  }

  it('StrategyPanel 「반복」 칸은 한글 사용/사용안함 이다 — 영문 ON/OFF 가 아니다(ᵈʳᵛ-ʳᶜʸᶜᵒⁿᵒᶠᶠ)', () => {
    //: 이 칸은 바로 위 시험들이 잠그는 「반복매매 진행·한도」 줄과 다른 자리다 —
    //:   `selected.recursive` 를 **직접** 읽어 ON/OFF 두 글자만 적던 원래 칸이다.
    //:   같은 뜻을 전략마켓 「템플릿 상세」(`recursiveTemplateRowVerdict`)는 이미
    //:   한글 「사용」·「사용안함」으로 적고 있었다 — 고객이 같은 설정을 두 화면에서
    //:   다른 말로 읽었다.
    const b = body(read('StrategyPanel'))
    expect(b).toContain("label: '반복', value: selected.recursive ? '사용' : '사용안함'")
    expect(b).not.toMatch(/label:\s*'반복'[\s\S]{0,40}'ON'/)
  })

  it('StrategyRunList 는 이웃 ⚠ 줄들과 **같은 문** 아래에서만 말한다 — 끝난 전략엔 0픽셀', () => {
    const b = body(read('StrategyRunList'))
    //: 이 목록은 청산·만료된 전략도 실현손익과 함께 계속 보여준다. 그 문 밖에서
    //:   말하면 다시 돌 일이 없는 줄에 「몇 회 더 재진입합니다」가 서서 앞날의
    //:   이야기를 지금 일처럼 적는다(§178).
    expect(b).toMatch(/scheduledGroup\(s\.status\) === 'active' && \(\(\) => \{\s*\n\s*const cyc = \{/)
  })

  it('두 화면의 문은 **같은 다섯**이다 — `paused` 를 빼지 않는다', () => {
    //: 패널은 `!TERMINAL_STATUS`(exited·expired·cancelled), 목록은
    //:   `scheduledGroup(...) === 'active'`(pending_entry·entered·entering·exiting·paused).
    //:   상태가 여덟뿐이라 같은 집합이다. 한쪽이 `paused` 를 빼면 한도를 다 채운
    //:   전략을 멈춰 둔 고객이 화면마다 다른 말을 듣는다.
    const panel = body(read('StrategyPanel'))
    expect(panel).toContain('!TERMINAL_STATUS.has(selected.status)')
    const list = body(read('StrategyRunList'))
    expect(list).not.toMatch(/recursiveCycleNote[\s\S]{0,400}?s\.status !== 'paused'/)
  })

  it('ScheduledStrategyPanel 은 **두 카드 모두**에 걸었다 — 일시정지 카드도 센다', () => {
    const b = body(read('ScheduledStrategyPanel'))
    //: 이 패널은 「진행 중」·「일시정지」 두 목록을 따로 그린다. 한쪽만 걸면 멈춰 둔
    //:   전략을 보는 고객이 한도를 다 채웠는지 들을 자리가 다시 0곳이 된다 —
    //:   `paused` 는 되돌릴 수 있는 정지라 한도가 그대로 남아 재개하면 이어진다.
    expect(b.match(/<RecursiveCycleRowNote s=\{s\} \/>/g)?.length).toBe(2)
  })

  it('ScheduledStrategyPanel 의 문은 폰 카드와 **같은 다섯** — `paused` 를 빼지 않는다', () => {
    const b = body(read('ScheduledStrategyPanel'))
    expect(b).toMatch(/function RecursiveCycleRowNote[\s\S]{0,200}?scheduledGroup\(s\.status\) !== 'active'\) return null/)
    expect(b).not.toMatch(/function RecursiveCycleRowNote[\s\S]{0,400}?s\.status !== 'paused'/)
  })

  it('ScheduledStrategyPanel 은 이웃 줄을 한 줄도 밀어내지 않았다 — 덧붙였을 뿐이다', () => {
    const b = body(read('ScheduledStrategyPanel'))
    expect(b).toContain('<CreditRowNote s={s} />')
    expect(b).toContain('<AutoHoldBadge s={s} />')
  })

  it('StrategyRunList 는 이웃 줄을 한 줄도 밀어내지 않았다 — 덧붙였을 뿐이다', () => {
    const b = body(read('StrategyRunList'))
    expect(b).toContain('<AutoHoldBadge s={s} />')
    expect(b).toContain('{!!s.instance_notice && (')
  })
})

describe('판정 한 벌 — 이 배선이 참이 되는 조건', () => {
  it('한도가 남은 전략은 몇 회 더 도는지 적는다', () => {
    expect(recursiveCycleNote({ recursive: true, maxCycles: 3, cycleCount: 1 }))
      .toBe('반복매매 3회 중 1회 끝 — 2회 더 재진입합니다')
    expect(recursiveCycleExhausted({ recursive: true, maxCycles: 3, cycleCount: 1 })).toBe(false)
  })

  it('한도를 다 채운 전략은 다시 진입하지 않는다고 적는다', () => {
    expect(recursiveCycleNote({ recursive: true, maxCycles: 3, cycleCount: 3 }))
      .toBe('반복매매 3회를 다 채웠습니다 — 청산해도 다시 진입하지 않습니다')
    expect(recursiveCycleExhausted({ recursive: true, maxCycles: 3, cycleCount: 3 })).toBe(true)
  })

  it('무제한(한도 0)은 누적 횟수를 적는다 — 아직 0회면 침묵한다', () => {
    expect(recursiveCycleNote({ recursive: true, maxCycles: 0, cycleCount: 2 }))
      .toBe('반복매매 재진입 누적 2회 — 만료 전까지 횟수 제한이 없습니다')
    expect(recursiveCycleNote({ recursive: true, maxCycles: 0, cycleCount: 0 })).toBeNull()
  })

  it('반복매매를 안 쓴 전략은 한 글자도 안 적는다 — 그 화면은 0픽셀도 안 바뀐다', () => {
    expect(recursiveCycleNote({ recursive: false, maxCycles: 3, cycleCount: 1 })).toBeNull()
    expect(recursiveCycleNote({ maxCycles: 3, cycleCount: 1 })).toBeNull()
  })

  it('구버전 서버가 `cycle_count` 를 안 주면 침묵한다(§178)', () => {
    expect(recursiveCycleNote({ recursive: true, maxCycles: 3, cycleCount: undefined })).toBeNull()
    expect(recursiveCycleNote({ recursive: true, maxCycles: undefined, cycleCount: 1 })).toBeNull()
  })
})
