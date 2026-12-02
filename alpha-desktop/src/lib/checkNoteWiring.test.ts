/**
 * 「엔진이 **지금 무엇을 하고 있는가**」를 그 전략을 그리는 PC 화면이 적는지 —
 * 배선 시험 (2026-10-04 · 조각 ᵈʳᵛ-ᶜʰᵏᵈᵉᵗ)
 *
 * ★왜 소스를 읽어 재나★ 순수 시험(`enginePulse.test.ts`·`scheduledFailAt.test.ts`)은
 * 함수가 **옳은 글자를 내는지**만 본다. 그 함수를 **부르는 곳이 0곳**이어도 전부
 * 초록이다 — 이 조각이 고친 것이 바로 그 꼴이다: 서버는 조회마다 `last_check_note`·
 * `last_check_at`·`engine_poll_age_sec` 를 다 싣는데
 * (`routes/scheduled_strategy.py` `_to_dict` · `_with_engine_pulse:507`)
 * 전략 상세(`StrategyPanel`)는 세 칸 전부 grep ★0건★ 이었다.
 *
 * ★표시용 값이 아닌 근거★ 「휴장 — … 부터 이어집니다」·「조건 충족 대기」·「시세를
 * 가져오지 못해 이번 점검을 건너뛰었습니다」는 엔진이 그 회차에 무엇을 했는지 제 손으로
 * 적은 문장이다(`scheduled_strategy_engine._record_check`). 그 줄이 없으면 상세는
 * 「감시중」 한 마디뿐이라 ⟪조건이 아직 안 맞았다⟫ 와 ⟪엔진이 멈췄다⟫ 가 구별되지
 * 않는다(§178 — 화면이 답을 못 하는 것도 정직 문제다).
 *
 * ★생존을 따로 묻는 근거★ `last_check_at` 은 throttle 때문에 장외에 최대 5분
 * 뒤처진다(글자까지 같은 문장은 5분 동안 다시 쓰지 않는다 — `throttle_sec=300`).
 * 그것만 보면 멀쩡히 도는 엔진을 죽은 줄 알고 고객이 전략을 껐다 켠다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const read = (n: string) =>
  readFileSync(resolve(__dirname, `../components/trading/${n}.tsx`), 'utf-8')

/** 주석을 뺀 본문 — 머리말이 근거로 칸 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

/**
 * 이 줄을 그리는 PC 화면 셋 — 그리고 각 화면이 전략 객체를 받는 **변수 이름**.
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

describe('엔진 점검 줄 — PC 「전략」 목록·예약매매 패널·전략 상세가 적는다', () => {
  for (const { name: n, recv } of WIRED) {
    it(`${n} 은 엔진이 쓴 문장을 그대로 그린다(새 문장을 짓지 않는다)`, () => {
      const b = body(read(n))
      expect(b).toContain(`${recv}.last_check_note`)
      expect(b).toContain('🔍')
    })

    it(`${n} 은 시각을 공통 한 벌(kstTimeLabel)로 찍는다 — 기기 시간대로 찍지 않는다`, () => {
      //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
      //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
      expect(read(n)).toContain("/lib/scheduledFailAt'")
      const b = body(read(n))
      expect(b).toContain(`kstTimeLabel(${recv}.last_check_at)`)
      //: 사본을 만들지 않는다 — `toLocaleTimeString` 은 **기기 시간대**로 찍는다.
      expect(b).not.toContain('last_check_at).toLocaleTimeString')
    })

    it(`${n} 은 생존을 공통 한 벌(enginePulseText)에 되묻는다`, () => {
      expect(read(n)).toContain("/lib/enginePulse'")
      expect(body(read(n))).toContain(`enginePulseText(${recv}.engine_poll_age_sec)`)
    })

    it(`${n} 은 멈춘 엔진에만 경고색을 쓴다 — 새 색을 짓지 않는다`, () => {
      const b = body(read(n))
      expect(b).toContain('pulse.stale')
      expect(b).toContain('text-warn')
    })

    it(`${n} 은 서버가 침묵한 회에 0픽셀이다(「정상」으로 바꿔 적지 않는다)`, () => {
      const b = body(read(n))
      //: 문장이 없으면 줄 전체를 그리지 않는다.
      expect(b).toMatch(new RegExp(`(!${recv}\.last_check_note|${recv}\.last_check_note &&)`))
      //: 나이 칸이 없으면 `enginePulseText` 가 `null` 을 주고, 화면은 그 `null` 을 보고
      //:   토막을 걷어낸다 — 기본 문장을 꽂지 않는다.
      expect(b).toMatch(/!pulse|pulse &&/)
    })
  }

  it('전략 상세는 「감시중」 한 마디로 끝나지 않는다 — 이 조각이 닫은 자리다', () => {
    const b = body(read('StrategyPanel'))
    expect(b).toContain('감시중')
    //: 종전에는 이 셋이 전부 0건이었다. 되돌리면 이 줄이 빨강으로 알려 준다.
    expect(b).toContain('selected.last_check_note')
    expect(b).toContain('selected.last_check_at')
    expect(b).toContain('selected.engine_poll_age_sec')
  })
})
