/**
 * 「하락 트리거 0 이라 2차 이후가 안 돈다」를 **회차를 그리는 PC 화면 전부**가
 * 말하는지 — 배선 시험 (2026-10-03 · 조각 ᵈʳᵛ-ᵈᶜᵃᵈʳᵖᵍᵃᵗᵉ)
 *
 * ★왜 소스를 읽어 재나★ 이 결함은 「문구는 있는데 부르는 곳이 모자랐다」 부류다 —
 * `dcaDropGateApplies`·`dcaDropGateListShort`·`dcaDropGateListNote` 는 PC 에
 * 진작부터 있었고 `ScheduledStrategyPanel` 하나만 불렀다. 그런데 회차를
 * `dca_max_tiers` 로 그리는 화면은 **둘**이다 — PC 매매화면 '전략' 탭 목록
 * (`StrategyRunList`)도 회차 점과 「1/3」 막대를 그리면서 그 사실을 한 글자도
 * 말하지 않았다. 순수 함수 시험만으로는 그 한 자리가 다시 빠져도 초록불이 뜬다
 * (형제 `scheduledCancelWiring.test.ts` 와 같은 꼴).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  dcaDropGateApplies,
  dcaDropGateListNote,
  dcaDropGateListShort,
} from './dcaPreviewText'

/** 회차(`dca_max_tiers`)를 그리는 PC 화면. 둘 다 같은 사실을 말해야 한다. */
const FILES = ['ScheduledStrategyPanel', 'StrategyRunList'] as const

const read = (n: string) =>
  readFileSync(resolve(__dirname, `../components/trading/${n}.tsx`), 'utf-8')

/** 주석을 뺀 본문 — 머리말이 근거로 함수 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

describe('하락 트리거 0 게이트 — 회차를 그리는 PC 두 화면이 한 벌을 쓴다', () => {
  for (const n of FILES) {
    it(`${n} 은 그 판정을 부른다`, () => {
      const b = body(read(n))
      //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
      //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
      expect(read(n)).toContain("/lib/dcaPreviewText'")
      expect(b).toContain('dcaDropGateApplies({ tiers: s.dca_max_tiers, dropPct: s.dca_drop_pct })')
    })

    it(`${n} 은 한 줄 요약을 띄우고 긴 안내를 title 로 단다`, () => {
      const b = body(read(n))
      expect(b).toContain('dcaDropGateListShort(')
      expect(b).toContain('title={dcaDropGateListNote(')
    })

    it(`${n} 은 그 문장을 여기서 다시 짓지 않는다`, () => {
      const b = body(read(n))
      expect(b).not.toContain('하락 트리거 0 —')
      expect(b).not.toContain('2차 이후는 실행되지 않습니다')
    })
  }

  it('StrategyRunList 는 회차 막대와 **같은 문** 아래에서만 말한다 — 끝난 전략엔 0픽셀', () => {
    const b = body(read('StrategyRunList'))
    // 회차 막대 자체가 `scheduledGroup(s.status) === 'active'` 로 걸려 있다.
    // 그 문 밖에서 말하면 청산·만료·취소된 전략에 「2차 이후는 안 돕니다」가 서서
    // 지나간 일을 지금 일처럼 적는다(§178).
    expect(b).toMatch(
      /scheduledGroup\(s\.status\) === 'active'\s*&&\s*dcaDropGateApplies\(/,
    )
  })

  it('두 화면이 넘기는 회차 값이 같다 — 같은 전략에 다른 숫자를 적지 않는다', () => {
    for (const n of FILES) {
      expect(body(read(n))).toContain('s.dca_max_tiers ?? 2')
    }
  })
})

/**
 * ★접힌 머리줄 — 펼치지 않은 고객(㊁)★
 *
 * 상세의 ⚠ 한 줄은 `expanded === s.id` 안에 있다 — 목록을 그냥 보는 고객에게는
 * 회차 점/배지만 보이고 그 점 2~n 번은 **영영 안 찬다.** 그 자리는 픽셀이
 * 빠듯해서(같은 파일 머리주석의 실측: 10차 + 뱃지 겹침에서 종목명 104px 잘림)
 * 글자를 더할 수 없으므로 `title` 과 **숫자 색**만 바꿨다 — 레이아웃 0px 이다.
 * 이 시험은 그 두 자리가 다시 빠지는 것을 센다.
 */
describe('하락 트리거 0 게이트 — 접힌 머리줄의 회차 점·배지', () => {
  const b = body(read('StrategyRunList'))

  it('판정을 머리줄에서도 한 번만 세어 둔다 — 점과 배지가 다른 답을 쓰지 않는다', () => {
    expect(b).toContain(
      "const dcaDropGated = dcaDropGateApplies({ tiers: s.dca_max_tiers, dropPct: s.dca_drop_pct })",
    )
  })

  it('점 묶음에 긴 안내를 title 로 단다 — 걸리지 않은 회는 종전대로 title 0개', () => {
    expect(b).toMatch(
      /title=\{dcaDropGated \? dcaDropGateListNote\(s\.dca_max_tiers \?\? 2\) : undefined\}/,
    )
  })

  it('6차 이상 숫자 배지는 종전 title 을 잃지 않는다 — 걸린 회만 안내로 바뀐다', () => {
    expect(b).toMatch(
      /title=\{dcaDropGated[\s\S]*?\? dcaDropGateListNote\(s\.dca_max_tiers \?\? 2\)[\s\S]*?: `물타기 회차 /,
    )
    //: 종전 문장은 0글자 바뀌지 않았다.
    expect(b).toContain('회차가 6차 이상이면 점 대신 숫자로 적습니다')
  })

  it('안 찰 점은 상세 ⚠ 줄과 **같은 색 토큰**이다 — 새 색 0개', () => {
    expect(b).toContain("'bg-navy-700 text-warn'")
    expect(b).toContain("dcaDropGated ? 'text-warn' : 'text-slate-300'")
    //: 상세의 그 줄도 같은 토큰을 쓴다.
    expect(b).toContain('text-warn text-xxs mt-1 leading-relaxed')
  })

  it('★픽셀 0px★ 점 상자·간격·배지 여백 클래스는 한 글자도 안 바뀐다', () => {
    //: 이 칸은 고정폭이라 한 글자만 늘어도 종목명이 잘린다(머리주석 실측).
    expect(b).toContain('w-4 h-4 rounded-sm text-xxs flex items-center justify-center font-bold')
    expect(b).toContain('className="flex gap-0.5 shrink-0"')
    expect(b).toContain('shrink-0 text-xxs font-mono font-bold px-1.5 py-0.5 rounded-sm bg-navy-700')
    //: 머리줄에 **글자를 더하지 않았다** — 한 줄 요약은 상세에서만 렌더한다.
    expect(b.match(/dcaDropGateListShort\(/g) ?? []).toHaveLength(1)
  })

  it('머리줄 점도 회차 막대와 **같은 문** 안이다 — 끝난 전략엔 0픽셀', () => {
    expect(b).toMatch(/scheduledGroup\(s\.status\) === 'active' && \(tiers <= 5 \?/)
  })
})

describe('판정 한 벌 — 이 배선이 참이 되는 조건', () => {
  it('하락 트리거가 0 이고 회차가 2 이상이면 말한다', () => {
    expect(dcaDropGateApplies({ tiers: 3, dropPct: 0 })).toBe(true)
    expect(dcaDropGateListShort(3)).toBe('3회차로 등록됐지만 하락 트리거 0 — 실행되는 것은 1차뿐')
    expect(dcaDropGateListNote(3)).toContain('취소하고 하락 트리거를 0보다 크게 넣어 다시 등록')
  })

  it('하락 트리거가 0보다 크거나 회차가 1 이면 침묵한다 — 멀쩡한 전략에 경고하지 않는다', () => {
    expect(dcaDropGateApplies({ tiers: 3, dropPct: 2 })).toBe(false)
    expect(dcaDropGateApplies({ tiers: 1, dropPct: 0 })).toBe(false)
  })

  it('구버전 서버가 하락 트리거를 안 주면 침묵한다(§178)', () => {
    expect(dcaDropGateApplies({ tiers: 3, dropPct: undefined })).toBe(false)
    expect(dcaDropGateApplies({ tiers: 3, dropPct: null })).toBe(false)
  })
})
