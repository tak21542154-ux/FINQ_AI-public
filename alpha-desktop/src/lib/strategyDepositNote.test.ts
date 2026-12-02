/**
 * strategyDepositNote — 전략 등록 폼의 «예수금으로 차수를 못 채운다» 한 줄.
 *
 * 세는 것: ⑴ 판정(모자람·딱맞음·1차부터) ⑵ 모르면 침묵 ⑶ 계좌가 어긋나면 침묵
 *          ⑷ 폼 배선 ⑸ 안전(주문 경로 0줄)
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { strategyDepositNote, strategyDepositShortfall } from './strategyDepositNote'

/** 말이 되는 바닥 — 국내주식·원·이름 확인된 예수금·계좌 일치. */
const base = {
  amountKnown: true,
  sizeType: 'krw' as const,
  assetClass: 'stock',
  depositLoaded: true,
  depositField: '주문가능금액',
  accountNo: '8012345611',
  bridgeAccountNo: '8012345611',
}

describe('판정 — 같은 지갑에서 누계로 견준다', () => {
  it('3회차 누계(100+200+400=700만)가 예수금 500만을 넘으면 2차까지만', () => {
    const s = strategyDepositShortfall({ ...base, deposit: 5_000_000, tierAmounts: [1_000_000, 2_000_000, 4_000_000] })
    expect(s).not.toBeNull()
    expect(s!.fitTiers).toBe(2)
    expect(s!.total).toBe(7_000_000)
    expect(s!.tiers).toBe(3)
  })

  it('1차 자체가 예수금을 넘으면 fitTiers=0', () => {
    const s = strategyDepositShortfall({ ...base, deposit: 500_000, tierAmounts: [3_000_000] })
    expect(s!.fitTiers).toBe(0)
    expect(s!.firstAmount).toBe(3_000_000)
  })

  it('누계가 예수금 안에서 끝나면 침묵 — 「넉넉하다」로 바꿔 적지 않는다', () => {
    expect(strategyDepositShortfall({ ...base, deposit: 7_000_000, tierAmounts: [1_000_000, 2_000_000, 4_000_000] })).toBeNull()
  })

  it('딱 맞는 회는 모자란다고 하지 않는다(부동소수 여유)', () => {
    expect(strategyDepositShortfall({ ...base, deposit: 3_000_000, tierAmounts: [1_000_000, 2_000_000] })).toBeNull()
  })

  it('예수금 0원이어도 1차부터라고만 말한다(음수는 침묵)', () => {
    expect(strategyDepositShortfall({ ...base, deposit: 0, tierAmounts: [500_000] })!.fitTiers).toBe(0)
    expect(strategyDepositShortfall({ ...base, deposit: -1, tierAmounts: [500_000] })).toBeNull()
  })
})

describe('모르면 한 글자도 안 적는다(§178)', () => {
  const over = { deposit: 100_000, tierAmounts: [3_000_000] }
  it('금액을 모르는 회(계약 수 입력)', () => {
    expect(strategyDepositNote({ ...base, ...over, amountKnown: false })).toBeNull()
  })
  it('1회 투입이 원이 아닌 회(달러·주수)', () => {
    expect(strategyDepositNote({ ...base, ...over, sizeType: 'usdt' })).toBeNull()
    expect(strategyDepositNote({ ...base, ...over, sizeType: 'shares' })).toBeNull()
  })
  it('국내주식 계좌가 아닌 회', () => {
    for (const ac of ['us_stock', 'crypto', 'spot', 'futures', 'kr_futures', 'kr_options']) {
      expect(strategyDepositNote({ ...base, ...over, assetClass: ac })).toBeNull()
    }
  })
  it('예수금을 한 번도 못 받은 회 — 초기값 0 을 「0원」이라 부르지 않는다', () => {
    expect(strategyDepositNote({ ...base, ...over, depositLoaded: false, deposit: 0 })).toBeNull()
    expect(strategyDepositNote({ ...base, ...over, depositLoaded: null })).toBeNull()
  })
  it('★브리지가 칸 이름을 안 밝힌 회 — 옛 브리지는 계좌 총액을 싣는다★', () => {
    expect(strategyDepositNote({ ...base, ...over, depositField: null })).toBeNull()
    expect(strategyDepositNote({ ...base, ...over, depositField: '추정예탁자산' })).toBeNull()
  })
  it('회차 금액이 하나도 안 읽히는 회', () => {
    expect(strategyDepositNote({ ...base, deposit: 100_000, tierAmounts: [] })).toBeNull()
    expect(strategyDepositNote({ ...base, deposit: 100_000, tierAmounts: [0, -5, Number.NaN] })).toBeNull()
  })
})

describe('그 예수금이 ⟪이 계좌⟫ 의 것일 때만 말한다', () => {
  const over = { deposit: 100_000, tierAmounts: [3_000_000] }
  it('브리지가 다른 계좌에 로그인해 있으면 침묵', () => {
    expect(strategyDepositNote({ ...base, ...over, bridgeAccountNo: '5099999999' })).toBeNull()
  })
  it('어느 쪽 계좌번호든 모르면 침묵', () => {
    expect(strategyDepositNote({ ...base, ...over, accountNo: null })).toBeNull()
    expect(strategyDepositNote({ ...base, ...over, bridgeAccountNo: null })).toBeNull()
  })
  it('계좌번호 꼴이 달라도(하이픈·끝자리) 같은 계좌면 말한다', () => {
    expect(strategyDepositNote({ ...base, ...over, accountNo: '80123456-11' })).not.toBeNull()
  })
})

describe('문장 — 고객이 고칠 값까지 적는다', () => {
  it('누계 회는 필요액·예수금·채워지는 차수를 다 적는다', () => {
    const note = strategyDepositNote({ ...base, deposit: 5_000_000, tierAmounts: [1_000_000, 2_000_000, 4_000_000] })!
    expect(note).toContain('7,000,000원')
    expect(note).toContain('5,000,000원')
    expect(note).toContain('2차까지만')
    expect(note).toContain('주문가능금액 부족')
    expect(note).toContain('예수금을 채우거나')
  })
  it('1차부터 막히는 회는 「한 주도」 라고 말한다', () => {
    const note = strategyDepositNote({ ...base, deposit: 500_000, tierAmounts: [3_000_000] })!
    expect(note).toContain('1차 투입 금액 3,000,000원')
    expect(note).toContain('한 주도 들어가지 않습니다')
    expect(note).toContain('1회 투입금을 줄여')
  })
  it('컴플라이언스 — 「자동매매」·수익 보장 낱말이 0글자다', () => {
    const notes = [
      strategyDepositNote({ ...base, deposit: 5_000_000, tierAmounts: [1_000_000, 2_000_000, 4_000_000] })!,
      strategyDepositNote({ ...base, deposit: 500_000, tierAmounts: [3_000_000] })!,
    ]
    for (const n of notes) {
      expect(n).not.toContain('자동매매')
      expect(n).not.toContain('보장')
      expect(n).not.toContain('수익률')
    }
  })
})

describe('배선·안전 — 폼이 실제로 이 줄을 세우고, 주문 경로는 0줄이다', () => {
  const lib = readFileSync(resolve(__dirname, './strategyDepositNote.ts'), 'utf-8')
  const form = readFileSync(resolve(__dirname, '../components/trading/StrategyForm.tsx'), 'utf-8')

  it('이 한 벌은 서버를 0번 부른다(순수 함수)', () => {
    expect(lib).not.toContain('fetch(')
    expect(lib).not.toContain('apiFetch')
    expect(lib).not.toContain('createScheduled')
  })

  it('폼이 이 한 벌을 불러 쓴다', () => {
    expect(form).toContain("from '../../lib/strategyDepositNote'")
    expect(form).toContain('strategyDepositNote(')
  })

  it('폼이 그 줄을 화면에 세운다(계산만 하고 버리지 않는다)', () => {
    expect(form).toContain('{depositNote && (')
  })

  it('폼은 그 줄로 등록을 막지 않는다 — 판정은 증권사가 한다', () => {
    expect(form).not.toContain('if (depositNote)')
    expect(form).not.toContain('depositNote) return')
  })
})

/**
 * ★두 번째 화면 — PC 「AI 포착」 간편등록 확인창 (조각 `ᵈʳᵛ-ᵃⁱᵖᵏᵈᵉᵖ`)★
 *   폼은 2026-10-16(`3eea2d9b4`)부터 이 줄을 세웠는데 ⟪같은 앱의 간편등록 창⟫ 은
 *   0픽셀이었다 — 폼으로 등록하면 말해 주고 AI 포착으로 등록하면 안 말해 주는
 *   어긋남이다(엔진은 등록한 화면을 안 본다). 아래는 ⟪같은 한 벌·같은 객체·같은
 *   자리⟫ 를 센다 — 사본이 생기면 두 화면이 같은 전략에 다른 설명을 낸다.
 */
describe('배선 — PC 「AI 포착」 간편등록 창도 같은 한 벌을 세운다', () => {
  const ai = readFileSync(resolve(__dirname, '../components/trading/AIRecommendations.tsx'), 'utf-8')

  it('그 창이 이 한 벌을 불러 쓴다(사본 0줄)', () => {
    expect(ai).toContain("from '../../lib/strategyDepositNote'")
    expect(ai).toContain('strategyDepositNote(')
  })

  it('그 창이 그 줄을 화면에 세운다(계산만 하고 버리지 않는다)', () => {
    expect(ai).toContain('{depositNote && (')
  })

  it('차수 금액·단위를 한도 두 줄과 ⟪같은 객체⟫ 에서 읽는다(한 화면이 두 수로 셈하지 않는다)', () => {
    expect(ai).toContain('tierAmounts: limitNoteInput.tierAmounts')
    expect(ai).toContain('amountKnown: limitNoteInput.amountKnown')
    expect(ai).toContain('sizeType: limitNoteInput.sizeType')
  })

  it('예수금 넷을 등록 폼과 같은 스토어 칸에서 읽는다(새 조회 0회)', () => {
    for (const k of ['s.deposit', 's.depositLoaded', 's.depositField', 's.bridgeAccountNo']) {
      expect(ai).toContain(`useAppStore((s) => ${k})`)
    }
    // ★이 줄을 위해 새 라우트를 두드리지 않는다★ — 브리지 `/balance` 가 채워 둔 값이다.
    expect(ai).not.toContain('stock-balance')
  })

  it('예수금 줄이 ⟪한도 두 줄 아래⟫ 에 선다(등록 폼과 같은 순서)', () => {
    const perStock = ai.indexOf('{orderLimitNote && (')
    const daily = ai.indexOf('{dailyLimitNote && (')
    const dep = ai.indexOf('{depositNote && (')
    expect(perStock).toBeGreaterThan(-1)
    expect(daily).toBeGreaterThan(perStock)
    expect(dep).toBeGreaterThan(daily)
  })

  it('한도 줄과 같은 상자 꼴이다(새 줄높이·새 색 0개)', () => {
    const box = 'bg-warn/10 border border-warn/30 rounded-md px-2.5 py-1.5 text-[0.625rem] text-warn leading-relaxed'
    const at = ai.indexOf('{depositNote && (')
    expect(ai.slice(at, at + 400)).toContain(box)
  })

  it('그 창도 이 줄로 등록을 막지 않는다 — 판정은 증권사가 한다', () => {
    expect(ai).not.toContain('if (depositNote)')
    expect(ai).not.toContain('depositNote) return')
    expect(ai).not.toContain('depositNote &&  !')
    // 제출 경로(`handleRegister`)가 이 줄을 보지 않는다 — 보내는 본문 0글자 변동.
    const sub = ai.indexOf('const handleRegister')
    const end = ai.indexOf('const sizeUnit', sub)
    expect(sub).toBeGreaterThan(-1)
    expect(end).toBeGreaterThan(sub)
    expect(ai.slice(sub, end)).not.toContain('depositNote')
  })

  it('실자금 주문 경로를 0줄 건드리지 않았다', () => {
    expect(ai).not.toContain('_LIVE_ORDER_ENABLED')
    expect(ai).not.toContain('placeInstanceOrder')
  })
})

/**
 * ★세 번째 화면 — PC 「조건검색」 결과 행의 [예/아니오] 간편등록 (조각 `ᵈʳᵛ-ᶜⁿᵈᵈᵉᵖ`)★
 *
 * 등록 폼(`3eea2d9b4`)·AI 포착 창(`7fd105ad5`)은 그 줄을 세우는데 이 창만 0픽셀이었다 —
 * `deposit|예수금|buyable|available_cash` grep ⇒ ★0건★. 한도 두 줄
 * (`strategyOrderLimitNote`·`strategyDailyOrderLimitNote`)은 서 있었다. 한도는 보고
 * 지갑은 안 봤다. 엔진은 등록한 화면을 안 보므로 ⟪폼으로 걸면 말해 주고 조건검색에서
 * 걸면 안 말해 주는⟫ 어긋남이었다.
 *
 * ★이 창만의 자리 — 견주는 계좌가 ⟪활성 계좌가 아니다⟫★ 이 모달은 종목의 시장에 맞는
 * 계좌를 `pickLiveRegisterTarget` 으로 따로 골라 등록한다(`switchedInst`). 그래서
 * `accountNo` 는 ★`targetInst`★ 의 것이어야 한다 — 활성 계좌로 재면 등록되지도 않을
 * 계좌의 예수금을 보고 말하게 된다. 아래가 그 한 자리를 센다.
 */
describe('배선 — PC 「조건검색」 간편등록 창도 같은 한 벌을 세운다', () => {
  const cnd = readFileSync(resolve(__dirname, '../components/condition/RegisterConfirmModal.tsx'), 'utf-8')

  it('그 창이 이 한 벌을 불러 쓴다(사본 0줄)', () => {
    expect(cnd).toContain("from '../../lib/strategyDepositNote'")
    expect(cnd).toContain('strategyDepositNote(')
  })

  it('그 창이 그 줄을 화면에 세운다(계산만 하고 버리지 않는다)', () => {
    expect(cnd).toContain('{depositNote && (')
  })

  it('차수 금액·단위를 한도 두 줄과 ⟪같은 객체⟫ 에서 읽는다(한 화면이 두 수로 셈하지 않는다)', () => {
    expect(cnd).toContain('tierAmounts: limitNoteInput.tierAmounts')
    expect(cnd).toContain('amountKnown: limitNoteInput.amountKnown')
    expect(cnd).toContain('sizeType: limitNoteInput.sizeType')
  })

  it('★등록되는 그 계좌(`targetInst`)로 견준다 — 활성 계좌로 재지 않는다★', () => {
    expect(cnd).toContain('accountNo: targetInst?.accountNo ?? null')
    // 활성 계좌번호를 이 줄에 갖다 대면 ⟪등록되지도 않을 계좌⟫ 의 예수금을 보는 셈이다.
    expect(cnd).not.toContain('accountNo: activeInst?.accountNo')
  })

  it('예수금 넷을 등록 폼과 같은 스토어 칸에서 읽는다(새 조회 0회)', () => {
    for (const k of ['s.deposit', 's.depositLoaded', 's.depositField', 's.bridgeAccountNo']) {
      expect(cnd).toContain(`useAppStore((s) => ${k})`)
    }
    // ★이 줄을 위해 새 라우트를 두드리지 않는다★ — 브리지 `/balance` 가 채워 둔 값이다.
    expect(cnd).not.toContain('stock-balance')
  })

  it('예수금 줄이 ⟪한도 두 줄 아래⟫ 에 선다(등록 폼·AI 포착과 같은 순서)', () => {
    const perStock = cnd.indexOf('{orderLimitNote && (')
    const daily = cnd.indexOf('{dailyLimitNote && (')
    const dep = cnd.indexOf('{depositNote && (')
    expect(perStock).toBeGreaterThan(-1)
    expect(daily).toBeGreaterThan(perStock)
    expect(dep).toBeGreaterThan(daily)
  })

  it('한도 줄과 같은 상자 꼴이다(새 줄높이·새 색 0개)', () => {
    const box = 'bg-warn/10 border border-warn/30 rounded-md px-2.5 py-1.5 text-[0.625rem] text-warn leading-relaxed'
    const at = cnd.indexOf('{depositNote && (')
    expect(cnd.slice(at, at + 400)).toContain(box)
  })

  it('그 창도 이 줄로 등록을 막지 않는다 — 판정은 증권사가 한다', () => {
    expect(cnd).not.toContain('if (depositNote)')
    expect(cnd).not.toContain('depositNote) return')
    // 제출 경로(`handleRegister`)가 이 줄을 보지 않는다 — 보내는 본문 0글자 변동.
    const sub = cnd.indexOf('const handleRegister')
    const end = cnd.indexOf('\n  return (', sub)
    expect(sub).toBeGreaterThan(-1)
    expect(end).toBeGreaterThan(sub)
    expect(cnd.slice(sub, end)).not.toContain('depositNote')
    // 등록 단추의 잠금 조건이 이 줄로 늘어나지 않았다.
    expect(cnd).toContain('const canRegister = !!getAuthToken() && !!targetInst?.backendId')
  })

  it('실자금 주문 경로를 0줄 건드리지 않았다', () => {
    expect(cnd).not.toContain('_LIVE_ORDER_ENABLED')
    expect(cnd).not.toContain('placeInstanceOrder')
  })
})
