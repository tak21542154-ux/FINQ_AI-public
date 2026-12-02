/**
 * 「이 예약은 붙을 수 없는 계좌에 걸려 있어 주문이 한 건도 안 나간다」를 **그 전략을
 * 그리는 PC 화면 전부**가 말하는지 — 배선 시험 (2026-10-03 · 조각 ᵈʳᵛ-ᵈᵉᵃᵈˡˢᵗ)
 *
 * ★왜 소스를 읽어 재나★ 이 결함은 형제 `recursiveCycleWiring.test.ts`·
 * `trailingSavedGateWiring.test.ts`·`exitSavedGateWiring.test.ts`·
 * `dcaDropGateWiring.test.ts` 와 **같은 부류**다 — 「판정·문구는 진작부터 PC 에
 * 있었고 부르는 곳이 모자랐다」. `scheduledRowDeadNotice` 는 2026-09-10 부터 있었고
 * 예약매매 패널(`ScheduledStrategyPanel`) 하나만 불렀다. 그런데 같은 전략을 그리는
 * PC 화면은 **둘**이고, 매매화면 '전략' 탭 목록(`StrategyRunList`)은 `dead` grep
 * **0건** 이라 그 줄이 초록 「감시중」 으로만 섰다 — 조건이 도달해도 주문은 0건이다.
 * 순수 함수 시험(`scheduledRowDead.test.ts`)만으로는 그 한 자리가 다시 빠져도
 * 초록불이 뜬다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { scheduledRowDeadNotice } from './scheduledRowDead'

/**
 * 그 고객의 예약 한 줄을 그리는 PC 화면. 셋 다 같은 사실을 말해야 한다.
 *
 * ★셋째가 2026-10-03 에 늘었다★ 전략매매 탭의 **전략 상세**(`StrategyPanel`)도 같은
 * 전략을 그리면서 배지·진입 현황·회차·목표선·🔍 점검 시각까지 적는데 `dead` grep
 * **0건** 이었다 — 같은 전략을 바로 옆 「전략」 목록에서 보면 ⛔ 가 서는데 종목 탭을
 * 눌러 상세로 보면 **사라졌다**(조각 ᵈʳᵛ-ᵈᵉᵃᵈᵈᵉᵗ). 형제 `scheduledRowLiveOrderWiring`
 * 의 ⚠ 가 같은 파일에서 같은 이유로 셋째를 늘린 것과 같은 꼴이다.
 */
const FILES = ['ScheduledStrategyPanel', 'StrategyRunList', 'StrategyPanel'] as const

const read = (n: string) =>
  readFileSync(resolve(__dirname, `../components/trading/${n}.tsx`), 'utf-8')

/** 주석을 뺀 본문 — 머리말이 근거로 함수 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('죽은 계좌에 걸린 예약 — 그 전략을 그리는 PC 화면들이 한 벌을 쓴다', () => {
  for (const n of FILES) {
    it(`${n} 은 그 판정을 부른다`, () => {
      //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
      //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
      expect(read(n)).toContain("/lib/scheduledRowDead'")
      expect(body(read(n))).toContain('scheduledRowDeadNotice(')
    })

    it(`${n} 은 줄마다 제 \`instance_id\` 로 센다 — 지금 고른 계좌 하나로 세지 않는다`, () => {
      //: 목록은 `GET /api/strategies/scheduled` 가 계좌와 무관하게 내려주므로
      //:   (필터는 `user_id`) 활성 계좌 하나만 보면 다른 계좌의 죽은 줄을 놓친다.
      expect(body(read(n))).toMatch(/scheduledRowDeadNotice\(\s*\w+\.instance_id\s*,/)
    })

    it(`${n} 은 표식·문장을 여기서 다시 짓지 않는다`, () => {
      const b = body(read(n))
      //: 두 벌로 적으면 같은 전략을 두 화면으로 본 고객이 서로 다른 말을 듣는다.
      expect(b).toMatch(/\w+\.mark\}? \{?\w+\.text/)
      expect(b).not.toContain('연동되면 다시 열립니다')
      expect(b).not.toContain('연결이 없어 점검할 수 없습니다')
    })
  }

  it('StrategyRunList 는 이웃 ⚠ 줄들과 **같은 문** 아래에서만 말한다 — 끝난 전략엔 0픽셀', () => {
    const b = body(read('StrategyRunList'))
    //: 이 목록은 청산·만료된 전략도 실현손익과 함께 계속 보여준다. 그 문 밖에서
    //:   말하면 이제 주문할 일이 없는 줄에 「주문이 안 나간다」가 서서, 지나간 일을
    //:   지금 일처럼 적는다(§178). 패널은 「진행 중」·「일시정지」 두 목록에서만
    //:   그리므로 같은 집합이다.
    expect(b).toMatch(
      /scheduledGroup\(s\.status\) === 'active' && \(\(\) => \{\s*\n\s*const dead = scheduledRowDeadNotice\(/,
    )
  })

  it('StrategyRunList 는 그 줄을 **맨 위에** 둔다 — 아래 칸들이 전부 거짓이 되는 경우다', () => {
    const b = body(read('StrategyRunList'))
    const dead = b.indexOf('const dead = scheduledRowDeadNotice(')
    const entry = b.indexOf('진입 현황')
    expect(dead).toBeGreaterThan(-1)
    expect(entry).toBeGreaterThan(-1)
    //: 조건감시조차 못 하는 줄이다 — 진입 현황·회차 막대·목표선보다 먼저 말한다.
    expect(dead).toBeLessThan(entry)
  })

  it('StrategyPanel 은 **끝나지 않은 전략에만** 말한다 — 청산·만료·취소엔 0픽셀', () => {
    const b = body(read('StrategyPanel'))
    //: 이 상세는 청산된 전략도 계속 열어 보여준다(평가손익이 실현손익으로 바뀐다).
    //:   그 회에 「조건 감시조차 못 한다」 를 현재형으로 적으면 지나간 일을 지금
    //:   일처럼 말하는 것이 된다(§178). 이 집합은 목록이 쓰는
    //:   `scheduledGroup(...) === 'active'` 와 같은 다섯이고, 바로 위 ⚠ 줄
    //:   (`liveOrderNote`)이 쓰는 문과도 **같은 하나**다.
    const at = b.indexOf('const deadNote =')
    expect(at).toBeGreaterThan(-1)
    const gate = b.slice(at, at + 180)
    expect(gate).toContain('TERMINAL_STATUS.has(selected.status)')
    expect(gate).toContain('scheduledRowDeadNotice(selected.instance_id, instances)')
  })

  it('StrategyPanel 은 그 줄을 ⚠ 줄들보다 **먼저** 둔다 — 아래 칸이 전부 거짓이 되는 경우다', () => {
    const b = body(read('StrategyPanel'))
    const dead = b.indexOf('deadNote && (')
    expect(dead).toBeGreaterThan(-1)
    //: ⚠ 들은 「broker 는 붙었는데 주문이 어떻게 되는가」 이고 이 줄은 broker 가
    //:   아예 안 붙어 감시가 돌지 않는다는 뜻이다 — 패널·목록의 순서와 같다.
    expect(dead).toBeLessThan(b.indexOf('{liveOrderNote && ('))
    expect(dead).toBeLessThan(b.indexOf('{capOverrunNote && ('))
    //: 진입 현황·회차·목표선보다도 앞선다.
    expect(dead).toBeLessThan(b.indexOf('진입 현황'))
  })

  it('세 화면이 같은 전략에 같은 답을 낸다 — 판정이 한 벌이라서', () => {
    //: 어댑터가 없는 증권사(유안타)로 만든 계좌에 걸린 예약.
    const instances = [{ backendId: 7, brokerType: 'yuanta', brokerName: '유안타증권' }]
    const n = scheduledRowDeadNotice(7, instances)
    expect(n).not.toBeNull()
    expect(n?.mark).toBe('⛔')
    expect(n?.text.length).toBeGreaterThan(0)
  })

  it('모르면 세 화면 다 침묵한다 — 계좌를 못 읽은 회·남의 계좌 id', () => {
    expect(scheduledRowDeadNotice(7, [])).toBeNull()
    expect(scheduledRowDeadNotice(7, null)).toBeNull()
    expect(scheduledRowDeadNotice(undefined, [{ backendId: 7, brokerType: 'yuanta' }])).toBeNull()
    //: 붙을 수 있는 증권사는 아무 말도 하지 않는다(종전 화면 0글자 바뀜).
    expect(scheduledRowDeadNotice(7, [{ backendId: 7, brokerType: 'kiwoom' }])).toBeNull()
  })
})
