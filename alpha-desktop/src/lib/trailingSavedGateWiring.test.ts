/**
 * 「트레일링이 발동·거리 0(또는 음수)으로 저장돼 안 돈다/거꾸로 돈다」를 **저장된
 * 전략을 보여주는 PC 화면 전부**가 말하는지 — 배선 시험
 * (2026-10-03 · 조각 ᵈʳᵛ-ᵗʳˡˢᵛᵈᵍᵃᵗᵉ)
 *
 * ★왜 소스를 읽어 재나★ 이 결함은 형제 `exitSavedGateWiring.test.ts`·
 * `dcaDropGateWiring.test.ts` 와 **같은 부류**다 — 「문구는 있는데 부르는 곳이
 * 모자랐다」. `trailingSavedGateApplies`·`…Short`·`…Note` 는 PC 에 진작부터 있었고
 * `ScheduledStrategyPanel`(`TrailingGateBadge`) 하나만 불렀다. 저장된 예약매매
 * 전략을 청산 설정과 함께 보여주는 PC 화면은 **둘**이다 — 매매화면 '전략' 탭
 * 목록(`StrategyRunList`)도 「목표선/손절」을 찍으면서 트레일링은 숫자로도,
 * 경고로도 **한 글자도** 적지 않았다. 순수 함수 시험만으로는 그 한 자리가 다시
 * 빠져도 초록불이 뜬다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  trailingSavedGateApplies,
  trailingSavedGateNote,
  trailingSavedGateShort,
} from './trailingGate'

/** 저장된 전략의 청산 설정을 보여주는 PC 화면. 둘 다 같은 사실을 말해야 한다. */
const FILES = ['ScheduledStrategyPanel', 'StrategyRunList'] as const

const read = (n: string) =>
  readFileSync(resolve(__dirname, `../components/trading/${n}.tsx`), 'utf-8')

/** 주석을 뺀 본문 — 머리말이 근거로 함수 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('트레일링 저장 게이트 — 저장된 전략을 보여주는 PC 두 화면이 한 벌을 쓴다', () => {
  for (const n of FILES) {
    it(`${n} 은 그 판정을 부른다`, () => {
      const b = body(read(n))
      //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
      //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
      expect(read(n)).toContain("/lib/trailingGate'")
      //: 두 화면이 «무엇으로» 거르는지는 다르다 — 패널은 `…Short` 가 `null` 이면
      //:   배지를 안 그리고(`TrailingGateBadge`), 목록은 형제 ⚠ 줄과 같은 꼴로
      //:   `…Applies` 를 문에 건다. 판정 한 벌을 쓴다는 사실만 센다.
      expect(b).toMatch(/trailingSavedGate(Applies|Short)\(/)
    })

    it(`${n} 은 한 줄 요약을 띄우고 긴 안내를 title 로 단다`, () => {
      const b = body(read(n))
      expect(b).toContain('trailingSavedGateShort(')
      expect(b).toContain('title={trailingSavedGateNote(')
    })

    it(`${n} 은 저장된 두 값을 그대로 넘긴다`, () => {
      const b = body(read(n))
      expect(b).toMatch(/armPct:\s*s\.trailing_arm_pct/)
      expect(b).toMatch(/distancePct:\s*s\.trailing_distance_pct/)
    })

    it(`${n} 은 그 문장을 여기서 다시 짓지 않는다`, () => {
      const b = body(read(n))
      expect(b).not.toContain('발동·거리 중 0 이 있어 실행되지 않음')
      expect(b).not.toContain('발동하는 순간 곧바로 청산됨')
      expect(b).not.toContain('진입 직후부터 고점 대비 손절로 돎')
    })
  }

  it('StrategyRunList 는 형제 ⚠ 줄과 **같은 문** 아래에서만 말한다 — 끝난 전략엔 0픽셀', () => {
    const b = body(read('StrategyRunList'))
    // 이 목록은 청산·만료된 전략도 실현손익과 함께 계속 보여준다(`s.status === 'exited'`
    // 갈래가 같은 격자 안에 있다). 그 문 밖에서 말하면 이미 끝난 전략에
    // 「곧바로 청산됩니다」가 서서 지나간 일을 지금 일처럼 적는다(§178).
    expect(b).toMatch(
      /scheduledGroup\(s\.status\) === 'active'\s*&&\s*trailingSavedGateApplies\(/,
    )
    expect(b).toContain('text-warn text-xxs mt-1 leading-relaxed')
  })

  it('두 화면 다 자동보유선을 **판정 한 벌에** 넘긴다 — 화면마다 다른 문을 짓지 않는다', () => {
    //: (2026-10-03 · 조각 ㈡) 종전엔 이 목록만 JSX 에 `!s.auto_hold_enabled` 를
    //:   손으로 달았고 예약매매 패널·폰 카드는 ★그 값을 0줄도 안 봤다★ ⇒ 같은
    //:   전략이 패널에서는 「발동하는 순간 곧바로 청산됨」, 목록에서는 침묵이었다.
    //:   엔진은 자동보유선 가지 끝에서 `return` 으로 정규 매도 로직을 건너뛰므로
    //:   (`scheduled_strategy_engine.py:4684`) 그 문장은 ★거짓★ 이다. 이제 판정이
    //:   `trailingSavedGateReason` 첫 줄 한 곳에 있다 — 화면은 값만 넘긴다.
    for (const n of FILES) {
      const b = body(read(n))
      expect(b).toMatch(/autoHoldEnabled:\s*s\.auto_hold_enabled/)
      //: 그 판정을 화면에서 손으로 다시 짓지 않는다.
      expect(b).not.toContain('!s.auto_hold_enabled')
    }
  })

  it('두 화면 다 그 전략에 실제로 도는 로직을 같은 배지로 적는다', () => {
    for (const n of FILES) {
      expect(body(read(n))).toContain('<AutoHoldBadge s={s} />')
    }
  })

  it('StrategyRunList 는 목표·손절 ⚠ 줄을 대신하지 않는다 — 두 줄은 서로 다른 사실이다', () => {
    const b = body(read('StrategyRunList'))
    //: 「저장된 TP/SL 숫자가 0 이라 안 걸린다」와 「트레일링이 안 돈다」는 서로를
    //:   대신하지 못한다. 패널도 두 배지를 따로 띄운다.
    expect(b).toContain('exitSavedGateApplies(')
  })

  it('StrategyRunList 는 트레일링 값을 숫자 칸으로 새로 그리지 않았다 — 한 줄만 덧붙였다', () => {
    const b = body(read('StrategyRunList'))
    //: 이 조각은 새 칸을 만들지 않는다(§178) — 격자는 0줄 바뀌었다.
    expect(b).not.toContain('<span className="text-slate-500">트레일링</span>')
  })
})

describe('판정 한 벌 — 이 배선이 참이 되는 조건', () => {
  it('발동이 0 이면 말한다 — 엔진의 `and` 게이트가 통째로 끈다', () => {
    expect(trailingSavedGateApplies({ armPct: 0, distancePct: 0.3 })).toBe(true)
    expect(trailingSavedGateShort({ armPct: 0, distancePct: 0.3 }))
      .toBe('트레일링 켜짐 — 발동·거리 중 0 이 있어 실행되지 않음')
    expect(trailingSavedGateNote({ armPct: 0, distancePct: 0.3 }))
      .toContain('취소하고')
  })

  it('거리가 0 이어도 말한다', () => {
    expect(trailingSavedGateApplies({ armPct: 0.5, distancePct: 0 })).toBe(true)
  })

  it('거리가 음수면 「발동하는 순간 곧바로 청산」 이라고 말한다', () => {
    expect(trailingSavedGateShort({ armPct: 0.5, distancePct: -0.3 }))
      .toBe('트레일링 거리가 음수 — 발동하는 순간 곧바로 청산됨')
  })

  it('발동만 음수면 「진입 직후부터 고점 대비 손절」 이라고 말한다', () => {
    expect(trailingSavedGateShort({ armPct: -0.5, distancePct: 0.3 }))
      .toBe('트레일링 발동이 음수 — 진입 직후부터 고점 대비 손절로 돎')
  })

  it('한쪽만 저장된 전략도 말한다 — 그때도 엔진에서는 안 돈다', () => {
    expect(trailingSavedGateApplies({ armPct: 0.5, distancePct: null })).toBe(true)
  })

  it('제대로 등록한 기본값(0.5/0.3)은 침묵한다 — 멀쩡한 전략에 경고하지 않는다', () => {
    expect(trailingSavedGateApplies({ armPct: 0.5, distancePct: 0.3 })).toBe(false)
    expect(trailingSavedGateShort({ armPct: 0.5, distancePct: 0.3 })).toBeNull()
  })

  it('트레일링을 안 쓰는 전략(둘 다 null)은 침묵한다', () => {
    expect(trailingSavedGateApplies({ armPct: null, distancePct: null })).toBe(false)
  })

  it('자동보유선을 켠 전략은 침묵한다 — 엔진이 트레일링 문을 한 번도 안 읽는다', () => {
    //: `scheduled_strategy_engine.py:4684` 의 `return` ⇒ `_check_exit_condition:796`
    //:   이 불리지 않는다. 서버 그물 `scheduled_inverted_trailing_reason` 첫 줄과
    //:   ★같은 잣대★ 다 — 세 자리가 다른 말을 하면 어느 하나는 거짓이다.
    for (const g of [
      { armPct: 0, distancePct: 0.3 },
      { armPct: 0.5, distancePct: 0 },
      { armPct: 0.5, distancePct: -0.3 },
      { armPct: -0.5, distancePct: 0.3 },
      { armPct: 0.5, distancePct: null },
    ]) {
      expect(trailingSavedGateApplies({ ...g, autoHoldEnabled: true })).toBe(false)
      expect(trailingSavedGateShort({ ...g, autoHoldEnabled: true })).toBeNull()
      expect(trailingSavedGateNote({ ...g, autoHoldEnabled: true })).toBeNull()
      //: ★끄거나 안 준 회는 종전 그대로★ 한 글자도 바뀌지 않는다.
      expect(trailingSavedGateApplies({ ...g, autoHoldEnabled: false })).toBe(true)
      expect(trailingSavedGateApplies(g)).toBe(true)
    }
  })

  it('자동보유선을 켜도 제대로 등록한 전략은 종전 그대로 침묵한다', () => {
    expect(trailingSavedGateApplies({ armPct: 0.5, distancePct: 0.3, autoHoldEnabled: true })).toBe(false)
  })

  it('구버전 서버가 자동보유선 값을 안 주면 종전 잣대로 센다 — 서버 기본값도 `False` 다', () => {
    //: `auto_hold_enabled?: boolean` 는 선택 필드다(`api/backend.ts:1921`). 안 오면
    //:   `undefined` 이고, 서버 그물도 `Optional[bool] = False` 로 같게 읽는다.
    expect(trailingSavedGateApplies({ armPct: 0, distancePct: 0.3, autoHoldEnabled: undefined })).toBe(true)
    expect(trailingSavedGateApplies({ armPct: 0, distancePct: 0.3, autoHoldEnabled: null })).toBe(true)
  })

  it('구버전 서버가 값을 안 주면 침묵한다(§178)', () => {
    expect(trailingSavedGateApplies({ armPct: undefined, distancePct: undefined })).toBe(false)
  })
})
