/**
 * `batchDepositNote` — 「N개 전부 등록」이 ⟪이 계좌에 그 돈이 있는가⟫ 를 미리 말하는가.
 *
 * 수는 지어내지 않는다 — 1회 투입 기본값 500,000 은 `ImageProposeModal` 이 실제로
 * 싣는 수(`batchEntrySize`)고, 예수금은 브리지 `/balance` 가 스토어에 채우는 칸이다.
 * 거절 낱말은 수동 주문 쪽 한 벌(`CAPACITY_BUY_REJECT`)을 그대로 쓴다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  batchDepositNote,
  batchDepositShortfall,
  type BatchDepositInput,
} from './batchDepositNote'

/** 20개 종목 · 1회 투입 50만원 · 예수금 250만원 — 5개분까지만 들어간다. */
const BASE: BatchDepositInput = {
  count: 20,
  perTierAmount: 500_000,
  sizeType: 'krw',
  assetClass: 'stock',
  deposit: 2_500_000,
  depositLoaded: true,
  depositField: '주문가능금액',
  accountNo: '8012345611',
  bridgeAccountNo: '8012345611',
}

describe('batchDepositNote — 여러 종목의 1차가 같은 지갑을 쓴다', () => {
  it('예수금 250만원에 20개를 등록하면 ⟪5개분까지⟫ 라고 적는다', () => {
    const note = batchDepositNote(BASE)
    expect(note).toContain('1회 투입 500,000원 × 20개 종목')
    expect(note).toContain('10,000,000원이 필요한데')   // 500,000 × 20
    expect(note).toContain('예수금은 2,500,000원')
    expect(note).toContain('5개 종목분까지만 들어가고 나머지 15개')
    expect(note).toContain('주문가능금액 부족')
  })

  it('★1차만 센 사실을 숨기지 않는다 (§178)★', () => {
    expect(batchDepositNote(BASE)).toContain('각 종목 1차 기준')
    expect(batchDepositNote(BASE)).toContain('2차 이후 물타기는 이 셈에 넣지 않았습니다')
  })

  it('★어느 종목이 들어가는지는 단정하지 않는다★ — 엔진은 조건 순서로 보낸다', () => {
    const note = batchDepositNote(BASE) ?? ''
    expect(note).not.toContain('앞의')
    expect(note).not.toContain('첫 ')
  })

  it('한 종목도 못 들어가면 ⟪전부 한 주도⟫ 라고 적는다', () => {
    const note = batchDepositNote({ ...BASE, deposit: 300_000 })
    expect(note).toContain('1회 투입 금액 500,000원')
    expect(note).toContain('예수금 300,000원을 넘습니다')
    expect(note).toContain('20개 종목이 전부 한 주도 들어가지 않습니다')
    expect(batchDepositShortfall({ ...BASE, deposit: 300_000 })?.fitCount).toBe(0)
  })

  it('N개가 다 들어가면 침묵한다 — 「넉넉하다」 로 바꿔 적지 않는다', () => {
    expect(batchDepositNote({ ...BASE, count: 5 })).toBeNull()
    expect(batchDepositNote({ ...BASE, deposit: 10_000_000 })).toBeNull()
  })

  it('딱 맞는 회를 모자란다고 하지 않는다(형제 한 벌과 같은 여유)', () => {
    expect(batchDepositNote({ ...BASE, count: 5, deposit: 2_500_000 })).toBeNull()
    // 한 종목분이 더 필요한 회에는 말한다.
    expect(batchDepositNote({ ...BASE, count: 6, deposit: 2_500_000 })).toContain('5개 종목분까지만')
  })

  it('★종목 수를 줄이라고 같이 말한다★ — 이 창에서 고객이 고칠 수 있는 두 수다', () => {
    expect(batchDepositNote(BASE)).toContain('1회 투입금·종목 수를 줄여주세요')
  })
})

/**
 * ★§178 문턱은 형제 한 벌(`comparableDeposit`)과 ⟪같다⟫★ 사본 0줄이므로 여기서는
 * ⟪그 문턱이 이 축에서도 그대로 서는가⟫ 만 센다 — 문턱 자체의 갈래는
 * `strategyDepositNote.test.ts` 가 센다.
 */
describe('모르면 한 글자도 안 적는다 (§178)', () => {
  it('원이 아닌 단위·국내주식 아님·예수금 미수신·칸 이름 모름은 전부 0픽셀이다', () => {
    expect(batchDepositNote({ ...BASE, sizeType: 'usdt' })).toBeNull()
    expect(batchDepositNote({ ...BASE, sizeType: 'shares' })).toBeNull()
    expect(batchDepositNote({ ...BASE, assetClass: 'crypto' })).toBeNull()
    expect(batchDepositNote({ ...BASE, assetClass: 'us_stock' })).toBeNull()
    expect(batchDepositNote({ ...BASE, depositLoaded: false })).toBeNull()
    expect(batchDepositNote({ ...BASE, depositField: null })).toBeNull()
    expect(batchDepositNote({ ...BASE, depositField: '계좌총액' })).toBeNull()
  })

  it('★브리지가 다른 계좌에 로그인해 있으면 0픽셀이다★', () => {
    expect(batchDepositNote({ ...BASE, bridgeAccountNo: '8012345699' })).toBeNull()
    expect(batchDepositNote({ ...BASE, bridgeAccountNo: null })).toBeNull()
    expect(batchDepositNote({ ...BASE, accountNo: null })).toBeNull()
  })

  it('종목 수·1회 투입금을 모르면 0픽셀이다', () => {
    expect(batchDepositNote({ ...BASE, count: 0 })).toBeNull()
    expect(batchDepositNote({ ...BASE, perTierAmount: null })).toBeNull()
    expect(batchDepositNote({ ...BASE, perTierAmount: 0 })).toBeNull()
  })
})

/**
 * ★배선 — PC 「이미지 전략등록」 창이 이 한 벌을 세운다★
 *
 * PC 에서 예약전략을 만드는 창은 넷이고(등록 폼 · AI 포착 · 조건검색 · 이 창) 앞의 셋은
 * 2026-10-16 에 예수금 줄을 세웠다. 이 창만 `deposit` grep 0건이었다 — 그런데 ⟪N개가
 * 같은 1회 투입금을 돌려 쓰는⟫ 이 창이 예수금이 가장 잘 모자란다.
 */
describe('배선 — PC 「이미지 전략등록」 창도 예수금을 견준다', () => {
  const img = readFileSync(resolve(__dirname, '../components/modals/ImageProposeModal.tsx'), 'utf-8')

  it('그 창이 이 한 벌을 불러 쓴다(사본 0줄)', () => {
    expect(img).toContain("from '../../lib/batchDepositNote'")
    expect(img).toContain('batchDepositNote(')
  })

  it('그 창이 그 줄을 화면에 세운다(계산만 하고 버리지 않는다)', () => {
    expect(img).toContain('{canRegister && depositNote && (')
  })

  it('금액·종목 수·단위를 한도 두 줄과 ⟪같은 객체⟫ 에서 읽는다(한 화면이 두 수로 셈하지 않는다)', () => {
    expect(img).toContain('count: batchLimitInput.count')
    expect(img).toContain('perTierAmount: batchLimitInput.perTierAmount')
    expect(img).toContain('sizeType: batchLimitInput.sizeType')
  })

  it('★등록되는 그 계좌(`targetInst`)로 견준다 — 활성 계좌로 재지 않는다★', () => {
    expect(img).toContain('accountNo: targetInst?.accountNo ?? null')
    expect(img).not.toContain('accountNo: activeInst?.accountNo')
  })

  it('예수금 넷을 형제 세 창과 같은 스토어 칸에서 읽는다(새 조회 0회)', () => {
    for (const k of ['s.deposit', 's.depositLoaded', 's.depositField', 's.bridgeAccountNo']) {
      expect(img).toContain(`useAppStore((s) => ${k})`)
    }
    expect(img).not.toContain('stock-balance')
  })

  it('예수금 줄이 ⟪한도 두 줄 아래⟫ 에 선다(형제 셋과 같은 순서)', () => {
    const perStock = img.indexOf('{canRegister && orderLimitNote && (')
    const daily = img.indexOf('{canRegister && dailyLimitNote && (')
    const dep = img.indexOf('{canRegister && depositNote && (')
    expect(perStock).toBeGreaterThan(-1)
    expect(daily).toBeGreaterThan(perStock)
    expect(dep).toBeGreaterThan(daily)
  })

  it('한도 줄과 같은 상자 꼴이다(새 줄높이·새 색 0개)', () => {
    const box = 'rounded-lg bg-warn/10 border border-warn/30 px-2.5 py-1.5 text-[0.625rem] text-warn leading-relaxed'
    const at = img.indexOf('{canRegister && depositNote && (')
    expect(img.slice(at, at + 400)).toContain(box)
  })

  it('그 창도 이 줄로 등록을 막지 않는다 — 판정은 증권사가 한다', () => {
    expect(img).not.toContain('if (depositNote)')
    expect(img).not.toContain('depositNote) return')
    // 제출 경로(`handleRegisterBatch`)가 이 줄을 보지 않는다 — 보내는 본문 0글자 변동.
    const sub = img.indexOf('const handleRegisterBatch')
    const end = img.indexOf('\n  const items = ', sub)
    expect(sub).toBeGreaterThan(-1)
    expect(end).toBeGreaterThan(sub)
    expect(img.slice(sub, end)).not.toContain('depositNote')
    // 등록 단추의 잠금 조건이 이 줄로 늘어나지 않았다.
    expect(img).toContain('const canRegister = !!getAuthToken() && !!targetInst?.backendId')
  })

  it('실자금 주문 경로를 0줄 건드리지 않았다', () => {
    expect(img).not.toContain('_LIVE_ORDER_ENABLED')
    expect(img).not.toContain('placeInstanceOrder')
  })
})
