/**
 * 「이 전략은 **지금 신규매수가 막혀 있다**(매수정지)」를 그 전략을 그리는 PC 화면이
 * 적는지 — 배선 시험 (2026-10-04 · 조각 ᵈʳᵛ-ᵇʰᵃˡᵗᵈᵉᵗ)
 *
 * ★왜 소스를 읽어 재나★ 순수 시험(`strategyRunPausedSummary.test.ts`)은 함수가
 * **옳은 글자를 내는지**만 본다. 그 함수를 **부르는 곳이 0곳**이어도 전부 초록이다 —
 * 이 조각이 고친 것이 바로 그 꼴이다: 백엔드는 목록 응답에 `buy_halted` 를 진작부터
 * 싣는데(`routes/scheduled_strategy.py:308`) 전략 상세(`StrategyPanel`)는 그 칸을
 * grep ★0건★ 이었다. 같은 전략을 바로 옆 「전략」 목록에서 보면 「⏸ 매수정지」가
 * 서는데, 종목 탭을 눌러 상세로 보면 그냥 「감시중」·「보유중」이었다.
 *
 * ★표시용 값이 아닌 근거★ 엔진이 이 칸을 보는 자리는 셋이다 ::
 * `pending_entry` 진입 보류(`scheduled_strategy_engine:4282`) · 남은 분할매수 조각
 * 보류(`:4474`) · `entered` 물타기 건너뛰기(`:4589`). **매도(청산)는 어느 갈래에서도
 * 막지 않는다** — 그래서 「신규매수만 차단」이라고 적는다. 즉 이 줄이 없는 상세는
 * 「진입 현황」·목표선·회차를 전부 「곧 산다」는 꼴로 그려 놓고 실제로는 한 주도
 * 안 사는 전략을 멀쩡한 전략처럼 보여준다(§178).
 *
 * ★`paused` 를 따로 세는 근거★ `/pause`(`scheduled_strategy.py:1444`)·`/resume`
 * (`:1495`)도, 복귀 규칙 한 벌인 `resume_strategy_row`(`:1957`)도 이 칸을 **안
 * 지운다** — `False` 로 되돌리는 곳은 `/resume-buy`(`:1557`) 하나뿐이다. 그래서 멈춘
 * 전략에는 「매도는 계속됩니다」가 거짓이고(그 전략은 매도까지 멈췄다), 대신
 * ⟪재개하면 매도는 돌아오지만 신규매수는 계속 막혀 있다⟫ 를 적는다.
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

describe('매수정지 고지 — PC 「전략」 목록·예약매매 패널·전략 상세가 한 벌을 쓴다', () => {
  for (const { name: n, recv } of WIRED) {
    it(`${n} 은 서버가 실어 준 그 칸을 읽는다`, () => {
      expect(body(read(n))).toContain(`${recv}.buy_halted`)
    })

    it(`${n} 은 판정·글자를 공통 한 벌에 되묻는다 — 사본을 만들지 않는다`, () => {
      //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
      //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
      expect(read(n)).toContain("/lib/strategyRunPausedSummary'")
      const b = flat(body(read(n)))
      //: 목록은 배지(`buyHaltedBadgeText` + `title`), 패널·상세는 보이는 한 줄
      //:   (`buyHaltedLineText`) — 어느 쪽이든 **그 한 벌**을 통과해야 한다.
      expect(/buyHalted(Line|Badge)Text\(/.test(b)).toBe(true)
    })

    it(`${n} 은 「신규매수만 차단」 문구를 화면에서 직접 짓지 않는다`, () => {
      const b = flat(body(read(n)))
      //: 글자가 두 벌이 되면 네 화면이 같은 전략을 서로 다르게 말한다.
      expect(b).not.toContain('신규매수만 차단, 매도')
      //: 멈춘 전략에 「매도는 계속됩니다」를 적으면 거짓이다 — 판정이 갈라 준다(§178).
      expect(b).not.toContain('재개하면 매도는 돌아오지만')
    })

    it(`${n} 은 끝난 전략·구버전 서버를 화면에서 따로 가리지 않는다 — 판정이 쥔다`, () => {
      const b = flat(body(read(n)))
      //: `buy_halted === true` 를 화면이 직접 세면 «끝난 셋에는 안 적는다» 규칙이
      //:   그 자리에서 빠진다(PC 가 2026-09-27 까지 실제로 그랬다).
      expect(b).not.toContain(`${recv}.buy_halted === true &&`)
      expect(b).not.toContain(`${recv}.buy_halted && <`)
    })
  }

  it('전략 상세는 그 줄을 「진입 현황」 **위**에 둔다 — 다른 두 화면과 같은 순서다', () => {
    const b = body(read('StrategyPanel'))
    const halt = b.indexOf('buyHaltedLineText(')
    const entry = b.indexOf('진입 현황')
    const live = b.indexOf('liveOrderNote &&')
    expect(halt).toBeGreaterThan(-1)
    expect(entry).toBeGreaterThan(-1)
    expect(live).toBeGreaterThan(-1)
    //: 「아예 한 건도 못 나간다」(⛔·⚠)가 먼저, 「지금 매수만 막아 뒀다」가 그 다음,
    //:   그 결과를 적는 「진입 현황」·🔍 점검 진단이 마지막 — 예약매매 패널과 같다.
    expect(halt).toBeGreaterThan(live)
    expect(halt).toBeLessThan(entry)
  })

  it('전략 상세는 매수정지를 **고치지 않는다** — 읽기 한 줄뿐이다', () => {
    const b = flat(body(read('StrategyPanel')))
    //: 이 상세에는 매수정지 손잡이가 없다. 저장된 값을 바꾸는 호출이 끼면
    //:   「사실만 적는다」가 깨지고 상세에서 실수로 매수가 풀린다.
    expect(b).not.toContain('halt-buy')
    expect(b).not.toContain('resume-buy')
    expect(b).not.toContain('haltBuy(')
  })

  it('전략 상세는 색을 새로 짓지 않는다 — 바로 위 ⚠ 줄이 쓰는 그 색이다', () => {
    const b = flat(body(read('StrategyPanel')))
    const i = b.indexOf('buyHaltedLineText(')
    //: ★먼저 그 줄이 **있는지**를 센다★ 없으면 `indexOf` 가 `-1` 이라 아래 `slice`
    //:   가 파일 머리부터 잘라 와 그냥 통과한다 — 배선을 지우고도 초록인 헐거운 잣대다.
    expect(i).toBeGreaterThan(-1)
    expect(b.slice(Math.max(0, i - 260), i)).toContain('text-warn')
  })
})
