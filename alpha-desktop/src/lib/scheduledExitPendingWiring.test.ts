/**
 * 「이 실현손익은 아직 확정이 아니다」를 **그 수를 찍는 화면 전부**가 말하는지 —
 * 배선 시험 (2026-10-03 · 조각 ᵈʳᵛ-ᵉˣᵗᵖⁿˡˡˢᵗ)
 *
 * ★왜 소스를 읽어 재나★ 이 결함은 형제 `scheduledRowLiveOrderWiring.test.ts`·
 * `scheduledRowNxtWiring.test.ts`·`scheduledRowDeadWiring.test.ts` 와 **같은 부류**다 —
 * 「사실은 진작부터 서버가 내려주고 있었고 부르는 곳이 모자랐다」. 서버는
 * `exit_fill_confirmed` 를 조회마다 함께 내려주는데(`routes/scheduled_strategy.py:295`),
 * 청산 실현손익을 찍는 화면은 **셋**인데 매매화면 「전략」 탭 목록(`StrategyRunList`)만
 * 그 칸 grep **0건** 이라, 접수(ack)만 된 매도의 «가정 가격으로 계산된» 수가 확정된
 * 실현손익처럼 떠 있었다 — 나중에 되쓰이면 고객이 읽은 수가 말없이 바뀐다.
 * 순수 함수 시험(`scheduledExitPending.test.ts`)만으로는 그 한 자리가 다시 빠져도
 * 초록불이 뜬다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

/**
 * 청산 실현손익을 **수로 찍는** PC 화면들. 셋 다 같은 사실을 말해야 한다.
 * `recv` 는 그 화면이 줄을 쥔 이름이다 — 목록 둘은 `s`, 전략 상세는 `selected` 다.
 *
 * ★셋째가 2026-10-03 에 늘었다★ 전략매매 탭의 **전략 상세**(`StrategyPanel`)도
 * `status === 'exited'` 면 평가손익·수익률을 `realized_pnl`·`realized_pnl_pct` 로
 * 바꿔 찍는데(같은 파일 `profit`·`profitRate`), `exit_fill_confirmed` grep **0건**
 * 이었다 — 같은 전략을 「전략」 목록에서 보면 ⚠ 가 서고 상세를 열면 사라졌다.
 */
const SCREENS = [
  { name: 'ScheduledStrategyPanel', path: '../components/trading/ScheduledStrategyPanel.tsx', recv: 's' },
  { name: 'StrategyRunList', path: '../components/trading/StrategyRunList.tsx', recv: 's' },
  { name: 'StrategyPanel', path: '../components/trading/StrategyPanel.tsx', recv: 'selected' },
] as const

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf-8')

/** 주석을 뺀 본문 — 머리말이 근거로 함수 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('확정 전 실현손익 — 그 수를 찍는 화면들이 같은 한 벌을 쓴다', () => {
  for (const { name, path, recv } of SCREENS) {
    it(`${name} 은 그 판정을 부른다`, () => {
      //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
      //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
      expect(read(path)).toContain("/lib/scheduledExitPending'")
      expect(body(read(path))).toContain(
        `exitPnlUnconfirmedNote(${recv}.exit_fill_confirmed, ${recv}.exit_fill_source)`,
      )
    })

    it(`${name} 은 문장을 여기서 다시 짓지 않는다`, () => {
      //: 두 벌로 적으면 같은 청산을 두 화면으로 본 고객이 서로 다른 말을 듣는다.
      expect(body(read(path))).not.toContain('청산 체결 확인 중')
    })

    it(`${name} 은 서버 칸을 손으로 다시 보지 않는다 — 판정이 두 벌이 되는 길이다`, () => {
      //: `exit_fill_confirmed === false` 를 화면에서 또 쓰면, 판정이 갈라진다.
      expect(body(read(path))).not.toMatch(/exit_fill_confirmed\s*===/)
    })
  }

  it('StrategyRunList 는 **실현손익을 찍는 그 문 안에서만** 말한다', () => {
    const b = body(read('../components/trading/StrategyRunList.tsx'))
    //: 이 목록은 청산된 전략만 실현손익 두 칸을 그린다. 그 문 밖에서 말하면
    //:   아직 감시 중인 줄에 「청산 체결 확인 중」 이 서서, 있지도 않은 청산을
    //:   현재형으로 적는다(§178).
    const gate = b.indexOf("s.status === 'exited' && (")
    const note = b.indexOf('exitPnlUnconfirmedNote(s.exit_fill_confirmed, s.exit_fill_source)')
    expect(gate).toBeGreaterThan(-1)
    expect(note).toBeGreaterThan(gate)
  })

  it('StrategyRunList 는 그 줄을 **수익률 다음**에 둔다 — 꾸미는 수 바로 아래다', () => {
    const b = body(read('../components/trading/StrategyRunList.tsx'))
    expect(b.indexOf('realized_pnl_pct.toFixed(2)')).toBeLessThan(
      b.indexOf('exitPnlUnconfirmedNote(s.exit_fill_confirmed, s.exit_fill_source)'),
    )
  })

  it('StrategyRunList 의 그 줄은 2열 격자에서 **한 줄을 통째로** 쓴다', () => {
    const b = body(read('../components/trading/StrategyRunList.tsx'))
    //: 그 자리는 `grid grid-cols-2` 안이다 — `col-span-2` 가 없으면 한 칸(반폭)에
    //:   갇혀 문장이 세로로 토막난다.
    expect(b).toMatch(/className="col-span-2 text-warn text-xxs mt-1 leading-relaxed"/)
  })

  it('StrategyPanel 은 **청산된 회에만** 말한다 — 감시·보유 중인 줄에는 0픽셀이다', () => {
    const b = body(read('../components/trading/StrategyPanel.tsx'))
    //: 이 상세의 평가손익 칸은 `exited` 가 아니면 **실시세로 계산한 평가손익**을
    //:   찍는다 — 체결 확인과 아무 상관이 없다. 문을 떼면 아직 진입도 안 한 전략에
    //:   「청산 체결 확인 중」 이 서서 있지도 않은 청산을 현재형으로 적는다(§178).
    expect(b).toMatch(
      /selected\.status === 'exited'\s*\?\s*exitPnlUnconfirmedNote\(selected\.exit_fill_confirmed,\s*selected\.exit_fill_source\)\s*:\s*null/,
    )
  })

  it('StrategyPanel 은 그 줄을 **평가손익 바로 아래**에 둔다 — 꾸미는 수 아래다', () => {
    const b = body(read('../components/trading/StrategyPanel.tsx'))
    //: 이 상세는 금액(평가손익)과 수익률을 서로 다른 줄에 찍는다. 그 줄을 금액
    //:   아래에 두면 두 수 **사이**에 서서 둘 다에 닿는다 — 패널·목록과 같은 순서다.
    const amount = b.indexOf('scheduledPnlText(profit, selected.asset_class)')
    const note = b.indexOf('{exitPnlNote && (')
    expect(amount).toBeGreaterThan(-1)
    expect(note).toBeGreaterThan(amount)
    expect(note).toBeLessThan(b.indexOf('profitRate.toFixed(2)'))
  })

  it('폰 예약 카드도 같은 한 벌을 부른다 — 같은 청산을 두 기기로 본다', () => {
    const phone = read('../../../alpha-mobile/app/(tabs)/scheduled.tsx')
    expect(phone).toContain("/lib/scheduledExitPending'")
    expect(body(phone)).toContain(
      'exitPnlUnconfirmedNote(s.exit_fill_confirmed, s.exit_fill_source)',
    )
  })

  it('이 사실을 백엔드가 내려주고 있다 — 화면이 체결 여부를 손으로 짐작하지 않는다', () => {
    const route = read('../../../alpha-backend/app/api/routes/scheduled_strategy.py')
    expect(route).toContain('"exit_fill_confirmed"')
  })
})
