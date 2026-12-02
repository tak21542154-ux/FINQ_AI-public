/**
 * 「이 전략은 조건이 맞아도 주문이 증권사로 전송되지 않는다」를 **그 전략을 그리는 PC
 * 화면 전부**가 말하는지 — 배선 시험 (2026-10-03 · 조각 ᵈʳᵛ-ˡᵛᵒˡˢᵗ)
 *
 * ★왜 소스를 읽어 재나★ 이 결함은 형제 `scheduledRowDeadWiring.test.ts`·
 * `scheduledRowNxtWiring.test.ts`·`recursiveCycleWiring.test.ts` 와 **같은 부류**다 —
 * 「사실은 진작부터 서버가 내려주고 있었고 부르는 곳이 모자랐다」. 서버는
 * `live_order_supported`·`live_order_notice` 를 조회마다 함께 내려주는데
 * (`routes/scheduled_strategy.py:302`), 같은 전략을 그리는 PC 화면은 **둘**이고
 * 매매화면 「전략」 탭 목록(`StrategyRunList`)은 `live_order` grep **0건** 이라
 * 초록 「감시중」 과 🔍 점검 시각만 섰다 — 조건이 도달해도 주문은 0건이다.
 * 순수 함수 시험만으로는 그 한 자리가 다시 빠져도 초록불이 뜬다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * 그 고객의 예약 한 줄을 그리는 PC 화면. 셋 다 같은 사실을 말해야 한다.
 *
 * ★셋째가 2026-10-03 에 늘었다★ 전략매매 탭의 **전략 상세**(`StrategyPanel`)도
 * 같은 전략을 그리면서 배지·진입 현황·목표선·🔍 점검 시각까지 적는데
 * `live_order` grep **0건** 이었다 — 같은 전략을 「전략」 목록에서 보면 ⚠ 가 서는데
 * 바로 위 종목 탭을 눌러 상세로 보면 **사라졌다**(조각 ᵈʳᵛ-ˡᵛᵒᵈᵉᵗ).
 */
const FILES = ['ScheduledStrategyPanel', 'StrategyRunList', 'StrategyPanel'] as const

const read = (n: string) =>
  readFileSync(resolve(__dirname, `../components/trading/${n}.tsx`), 'utf-8')

/** 주석을 뺀 본문 — 머리말이 근거로 함수 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/^\s*\/\/:.*$/gm, '')

describe('주문이 전송되지 않는 예약 — 그 전략을 그리는 PC 화면들이 한 벌을 쓴다', () => {
  for (const n of FILES) {
    it(`${n} 은 그 판정을 부른다`, () => {
      //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
      //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
      expect(read(n)).toContain("/lib/scheduledRowLiveOrder'")
      expect(body(read(n))).toContain('scheduledRowLiveOrderNote(')
    })

    it(`${n} 은 표식·문장을 여기서 다시 짓지 않는다`, () => {
      const b = body(read(n))
      //: 두 벌로 적으면 같은 전략을 두 화면으로 본 고객이 서로 다른 말을 듣는다.
      expect(b).toMatch(/\{\w+\.mark\} \{\w+\.text\}/)
      expect(b).not.toContain('실주문 전송 미지원')
    })

    it(`${n} 은 서버 플래그를 손으로 다시 보지 않는다 — 판정이 두 벌이 되는 길이다`, () => {
      //: `live_order_supported === false` 를 화면에서 또 쓰면, 백엔드가
      //:   `_LIVE_ORDER_ENABLED` 를 열 때 한 화면만 조용해지는 일이 다시 생긴다.
      expect(body(read(n))).not.toContain('live_order_supported')
    })
  }

  it('StrategyRunList 는 이웃 ⚠ 줄들과 **같은 문** 아래에서만 말한다 — 끝난 전략엔 0픽셀', () => {
    const b = body(read('StrategyRunList'))
    //: 이 목록은 청산·만료된 전략도 실현손익과 함께 계속 보여준다. 그 문 밖에서
    //:   말하면 이제 주문할 일이 없는 줄에 「주문이 나가지 않습니다」 가 현재형으로
    //:   서서, 지나간 일을 지금 일처럼 적는다(§178).
    expect(b).toMatch(
      /scheduledGroup\(s\.status\) === 'active' && \(\(\) => \{\s*\n\s*const lo = scheduledRowLiveOrderNote\(/,
    )
  })

  it('StrategyRunList 는 그 줄을 `instance_notice` **앞**에 둔다 — 패널의 순서와 같다', () => {
    const b = body(read('StrategyRunList'))
    const lo = b.indexOf('const lo = scheduledRowLiveOrderNote(')
    const inst = b.indexOf('s.instance_notice')
    expect(lo).toBeGreaterThan(-1)
    expect(inst).toBeGreaterThan(-1)
    //: 같은 전략을 두 화면으로 본 고객이 줄 순서까지 같은 것을 본다.
    expect(lo).toBeLessThan(inst)
  })

  it('StrategyRunList 는 ⛔·NXT ⚠ 줄 **뒤**에 둔다 — 더 센 사실을 먼저 말한다', () => {
    const b = body(read('StrategyRunList'))
    //: ⛔ 는 조건 감시조차 못 하는 것이고 NXT 는 전략이 영구 정지되는 것이다 —
    //:   둘이 이 줄보다 앞선다(패널의 순서와 같다).
    expect(b.indexOf('scheduledRowDeadNotice(')).toBeLessThan(
      b.indexOf('const lo = scheduledRowLiveOrderNote('),
    )
    expect(b.indexOf('scheduledRowNxtNote(')).toBeLessThan(
      b.indexOf('const lo = scheduledRowLiveOrderNote('),
    )
  })

  it('StrategyPanel 은 **끝나지 않은 전략에만** 말한다 — 청산·만료·취소엔 0픽셀', () => {
    const b = body(read('StrategyPanel'))
    //: 이 상세는 청산된 전략도 계속 열어 보여준다(평가손익이 실현손익으로 바뀐다).
    //:   그 회에 「주문이 나가지 않습니다」 를 현재형으로 적으면 지나간 일을 지금
    //:   일처럼 말하는 것이 된다(§178). 이 집합은 목록의
    //:   `scheduledGroup(...) === 'active'` 와 같은 다섯이다.
    const at = b.indexOf('const liveOrderNote =')
    expect(at).toBeGreaterThan(-1)
    const gate = b.slice(at, at + 160)
    expect(gate).toContain('TERMINAL_STATUS.has(selected.status)')
    expect(gate).toContain('scheduledRowLiveOrderNote(selected)')
  })

  it('StrategyPanel 은 그 줄을 매수 경고 셋 **앞**에 둔다 — 더 센 사실을 먼저 말한다', () => {
    const b = body(read('StrategyPanel'))
    const lo = b.indexOf('liveOrderNote && (')
    expect(lo).toBeGreaterThan(-1)
    //: 상한·하락 트리거·트레일링은 「얼마가/언제 나가는가」 이고 이 줄은 「애초에
    //:   한 건도 나가지 않는다」 다 — 패널·목록의 순서와 같게 먼저 선다.
    expect(lo).toBeLessThan(b.indexOf('{capOverrunNote && ('))
    expect(lo).toBeLessThan(b.indexOf('{trailGateNote && ('))
  })

  it('이 사실을 백엔드가 내려주고 있다 — 화면이 자산군을 손으로 세지 않는다', () => {
    const route = readFileSync(
      resolve(__dirname, '../../../alpha-backend/app/api/routes/scheduled_strategy.py'),
      'utf-8',
    )
    expect(route).toContain('"live_order_supported"')
    expect(route).toContain('"live_order_notice"')
    //: 목록이 `kr_futures` 를 직접 세면 백엔드가 어댑터를 열 때 낡는다.
    //: ★패널은 세지 않는다★ 그쪽 `CHECKABLE_ASSET_CLASSES` 는 **등록 폼이 받는
    //:   자산군** 목록이라 이 고지와 무관하다 — 그 줄까지 금지하면 없는 결함이 된다.
    expect(body(read('StrategyRunList'))).not.toContain("'kr_futures'")
  })
})
