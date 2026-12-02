/**
 * 「인스턴스를 멈췄는데 **이 전략은 계속 감시·주문한다**」를 그 전략을 그리는 PC 화면
 * 셋이 다 적는지 — 배선 시험 (2026-10-07 · 조각 ᵈʳᵛ-ⁱⁿˢⁿᵗᵈᵉᵗ)
 *
 * ★왜 소스를 읽어 재나★ 이 사실의 문장은 ★서버가 쓴다★ — 화면에 판정 함수가 없어서
 * 순수 시험으로 잡을 것이 0개다. 그래서 「그 칸을 **읽는 곳이 있는가**」 를 소스로
 * 센다. 이 조각이 고친 것이 바로 그 꼴이다: 서버 DTO 가 「비어 있지 않으면 반드시
 * 보여줄 것 · 안 보여주면 고객은 아무 주문도 안 나간다고 믿는다」 고 적어 둔 칸인데
 * (`api/backend.ts` `instance_notice`) 전략 상세(`StrategyPanel`)만 grep ★0건★ 이었다.
 *
 * ★표시용 값이 아닌 근거★ [정지] 를 손수 누른 회에는 전략도 함께 일시정지된다.
 * 하지만 백엔드 재시작 뒤 상태 정정으로 `stopped` 가 된 회에는 전략이 그대로 살아
 * 있고, 서버는 ★그때만★ 이 문장을 내려보낸다. 즉 이 줄이 없는 상세는 조건이 맞으면
 * 실제로 주문을 내는 전략을 「감시중」 석 자로 그려 놓는다(§178).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * 이 사실을 적는 PC 화면 셋 — 그리고 각 화면이 전략 객체를 받는 **변수 이름**.
 *
 * ★왜 변수 이름을 함께 적나★ 목록·패널은 `map((s) => …)` 안이라 `s` 지만, 상세는
 * **한 번에 한 전략**만 그려서 `selected` 다. 칸 이름을 `s.` 로 박아 두면 상세가
 * 배선돼도 빨강이라 「배선 안 됨」과 「변수 이름이 다름」이 구별되지 않는다.
 */
const WIRED = [
  { name: 'StrategyRunList', recv: 's' },
  { name: 'ScheduledStrategyPanel', recv: 's' },
  { name: 'StrategyPanel', recv: 'selected' },
] as const

const read = (n: string) =>
  readFileSync(resolve(__dirname, `../components/trading/${n}.tsx`), 'utf-8')

/** 주석을 뺀 본문 — 머리말이 근거로 칸 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

const flat = (s: string) => s.replace(/\s+/g, ' ')

describe('인스턴스 정지 고지 — PC 「전략」 목록·예약매매 패널·전략 상세가 서버 문장 한 벌을 쓴다', () => {
  for (const { name: n, recv } of WIRED) {
    it(`${n} 은 서버가 실어 준 그 칸을 읽는다`, () => {
      expect(body(read(n))).toContain(`${recv}.instance_notice`)
    })

    it(`${n} 은 그 칸이 비면 0픽셀이다 — 「가동중」 으로 바꿔 적지 않는다`, () => {
      const b = flat(body(read(n)))
      //: `!!` 로 빈 문자열·`undefined`(구버전 서버)를 함께 걸러야 한다. 빈 문자열을
      //:   그리면 ⚠ 표식만 덩그러니 선 줄이 뜬다.
      expect(b).toContain(`{!!${recv}.instance_notice && (`)
    })

    it(`${n} 은 문장을 화면에서 짓지 않는다 — 서버 문구를 그대로 그린다`, () => {
      const b = flat(body(read(n)))
      //: 글자가 두 벌이 되면 네 화면이 같은 전략을 서로 다르게 말한다.
      expect(b).toContain(`⚠ {${recv}.instance_notice}`)
      expect(b).not.toContain('계속 감시·주문합니다')
      //: `instance_status` 로 화면이 직접 판정하면 「[정지] 를 손수 누른 회」와
      //:   「상태 정정으로 stopped 가 된 회」가 뭉개진다 — 그 구분은 서버만 안다.
      expect(b).not.toContain(`${recv}.instance_status === 'stopped' &&`)
    })
  }

  it('전략 상세는 그 줄을 ⚠(실주문 미전송) **아래**, 매수정지 ⏸ **위**에 둔다 — 두 화면과 같은 순서다', () => {
    const b = body(read('StrategyPanel'))
    const live = b.indexOf('liveOrderNote &&')
    const inst = b.indexOf('selected.instance_notice')
    const halt = b.indexOf('buyHaltedLineText(')
    const entry = b.indexOf('진입 현황')
    //: ★먼저 셋이 **다 있는지** 센다★ 없으면 `indexOf` 가 `-1` 이라 그냥 «위» 로
    //:   통과한다 — 배선을 지우고도 초록인 헐거운 잣대다.
    expect(live).toBeGreaterThan(-1)
    expect(inst).toBeGreaterThan(-1)
    expect(halt).toBeGreaterThan(-1)
    expect(entry).toBeGreaterThan(-1)
    expect(inst).toBeGreaterThan(live)
    expect(inst).toBeLessThan(halt)
    expect(inst).toBeLessThan(entry)
  })

  it('예약매매 패널도 그 순서다 — 상세가 베낀 자리가 거기다', () => {
    const b = body(read('ScheduledStrategyPanel'))
    const inst = b.indexOf('s.instance_notice')
    const halt = b.indexOf('buyHaltedLineText(')
    expect(inst).toBeGreaterThan(-1)
    expect(halt).toBeGreaterThan(-1)
    expect(inst).toBeLessThan(halt)
  })

  it('전략 상세는 인스턴스를 **건드리지 않는다** — 읽기 한 줄뿐이다', () => {
    const b = flat(body(read('StrategyPanel')))
    //: 이 상세에는 인스턴스 손잡이가 없다. 상태를 바꾸는 호출이 끼면 「사실만
    //:   적는다」가 깨지고 상세에서 실수로 인스턴스가 기동·정지된다.
    expect(b).not.toContain('startInstance(')
    expect(b).not.toContain('stopInstance(')
  })

  it('전략 상세는 색을 새로 짓지 않는다 — 바로 위 ⚠ 줄이 쓰는 그 색이다', () => {
    const b = flat(body(read('StrategyPanel')))
    const i = b.indexOf('selected.instance_notice')
    expect(i).toBeGreaterThan(-1)
    expect(b.slice(Math.max(0, i - 300), i)).toContain('text-warn')
  })
})
