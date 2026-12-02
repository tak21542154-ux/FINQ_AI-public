import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { scheduledAutoHoldMinOrderNote, scheduledExitMinOrderNote } from './scheduledEntry'

/**
 * `scheduledAutoHoldMinOrderNote` — ★자동보유선 ⟪계단⟫ 한 단계가 문턱 미만인 회★.
 *
 * ★무엇을 지키는 시험인가★ 이 줄이 사라지면 코인·글로벌 계좌의 고객이
 * ⟨사이즈 20,000원 × 자동보유선 기본값(3/3/30)⟩ 을 등록해 두고, 값이 +6% 에 닿는 날
 * ⟪2단계 매도 4,452원 이 거래소 문턱 5,000원 에 걸려 거부되는 것⟫ 을 아무 말도 없이
 * 겪는다 — 엔진은 `auto_hold_level` 을 늘리지 않으므로 값이 더 올라도 그 단계를
 * 넘어가지 못하고 ★이익 실현이 안 된다★.
 * 문턱 수는 백엔드 `paper_trading_service.MARKETS` 그대로고 6단계 되풀이는 랜딩
 * (`finqai.php:8178`~)과 같은 셈이다 — 어느 쪽이 바뀌면 이 시험이 먼저 빨강이 된다.
 */
describe('scheduledAutoHoldMinOrderNote — 계단이 문턱 미만이면 등록 자리에서 말한다', () => {
  it('코인 20,000원 × 기본값(3/3/30) — ⟪2단계 4,452원⟫ 이라 말한다', () => {
    const note = scheduledAutoHoldMinOrderNote('krw', '20000', 'crypto', true, 3, 3, 30) ?? ''
    expect(note).toContain('자동보유선 2단계')
    expect(note).toContain('4,452원')
    expect(note).toContain('5,000원')
    expect(note).toContain('거부')
  })

  it('계단이 ⟪그 단계에서 멈춘다⟫ 는 사실을 적는다 — 엔진이 레벨을 안 늘린다', () => {
    const note = scheduledAutoHoldMinOrderNote('krw', '20000', 'crypto', true, 3, 3, 30) ?? ''
    expect(note).toContain('2단계에서 멈춘 채')
    expect(note).toContain('다음 점검에서 다시 시도')
  })

  it('금액이 ⟪진입가 기준⟫ 임을 적는다 — 청산가는 등록 시점에 모른다(§178)', () => {
    expect(scheduledAutoHoldMinOrderNote('krw', '20000', 'crypto', true, 3, 3, 30)).toContain('진입가 기준')
  })

  it('사이즈 고치는 법은 ⟪6단계 전부⟫ 가 넘는 수다 — 2단계만 넘기는 수가 아니다', () => {
    // 가장 작은 단계는 6단계(남은 보유 0.7^5 × 30퍼센트)다 — 84,100원 이상이어야 전부 넘는다.
    const note = scheduledAutoHoldMinOrderNote('krw', '20000', 'crypto', true, 3, 3, 30) ?? ''
    expect(note).toContain('84,100원 이상')
    expect(scheduledAutoHoldMinOrderNote('krw', '84100', 'crypto', true, 3, 3, 30)).toBeNull()
  })

  it('비중은 ⟪실제로 6단계를 다 넘기는 값을 찾았을 때만⟫ 적는다', () => {
    // 비중 1퍼센트 — 1단계부터 걸리고, 6퍼센트로 올리면 6단계가 전부 넘는다.
    const low = scheduledAutoHoldMinOrderNote('krw', '100000', 'crypto', true, 3, 3, 1) ?? ''
    expect(low).toContain('자동보유선 1단계')
    expect(low).toContain('매도비중을 6% 로 올리거나')
    // 비중 30퍼센트 — 올려도 뒤 단계가 더 작아져 넘기는 값이 없다 ⇒ 그 고치는 법을 안 적는다.
    expect(scheduledAutoHoldMinOrderNote('krw', '20000', 'crypto', true, 3, 3, 30)).not.toContain('매도비중')
  })

  it('글로벌 현물(USDT)도 같은 셈이다 — 100 USDT × 30퍼센트는 5단계에서 걸린다', () => {
    const note = scheduledAutoHoldMinOrderNote('usdt', '100', 'spot', true, 3, 3, 30) ?? ''
    expect(note).toContain('자동보유선 5단계')
    expect(note).toContain('10USDT')
    expect(note).toContain('169USDT 이상')
  })

  it('자동보유선을 ★안 켠 회★ 는 0픽셀이다 — 그 갈래가 아예 안 돈다', () => {
    expect(scheduledAutoHoldMinOrderNote('krw', '20000', 'crypto', false, 3, 3, 30)).toBeNull()
  })

  it('문턱이 없는 자산군·수량 단위·처음 보는 자산군은 0픽셀이다', () => {
    expect(scheduledAutoHoldMinOrderNote('krw', '20000', 'stock', true, 3, 3, 30)).toBeNull()
    expect(scheduledAutoHoldMinOrderNote('shares', '20000', 'crypto', true, 3, 3, 30)).toBeNull()
    expect(scheduledAutoHoldMinOrderNote('usdt', '20000', 'crypto', true, 3, 3, 30)).toBeNull()
    expect(scheduledAutoHoldMinOrderNote('krw', '20000', 'wat', true, 3, 3, 30)).toBeNull()
  })

  it('사이즈가 문턱 미만인 회는 ★사는 쪽 앞문이 막는다★ — 두 마디를 하지 않는다', () => {
    expect(scheduledAutoHoldMinOrderNote('krw', '3000', 'crypto', true, 3, 3, 30)).toBeNull()
  })

  it('차수 물타기가 ⟪실제로 도는⟫ 회는 침묵한다 — 보유가 늘면 계단도 커진다', () => {
    expect(scheduledAutoHoldMinOrderNote('krw', '20000', 'crypto', true, 3, 3, 30, true)).toBeNull()
  })

  it('세 칸을 숫자로 못 읽거나 비중이 범위 밖이면 0픽셀이다 — 지어낸 값으로 말하지 않는다', () => {
    expect(scheduledAutoHoldMinOrderNote('krw', '20000', 'crypto', true, NaN, 3, 30)).toBeNull()
    expect(scheduledAutoHoldMinOrderNote('krw', '20000', 'crypto', true, 3, 'x', 30)).toBeNull()
    expect(scheduledAutoHoldMinOrderNote('krw', '20000', 'crypto', true, 3, 3, 0)).toBeNull()
    expect(scheduledAutoHoldMinOrderNote('krw', '20000', 'crypto', true, 3, 3, 150)).toBeNull()
    expect(scheduledAutoHoldMinOrderNote('krw', '', 'crypto', true, 3, 3, 30)).toBeNull()
  })

  it('비중 100퍼센트(첫 목표가에서 전량 매도)는 계단이 하나뿐이라 0픽셀이다', () => {
    expect(scheduledAutoHoldMinOrderNote('krw', '20000', 'crypto', true, 3, 3, 100)).toBeNull()
  })

  it('컴플라이언스 — 금지 표현이 없다', () => {
    const note = scheduledAutoHoldMinOrderNote('krw', '20000', 'crypto', true, 3, 3, 30) ?? ''
    for (const banned of ['자동매매', '수익보장', '투자자문', '일임']) expect(note).not.toContain(banned)
  })
})

describe('형제 ⟪분할매도⟫ 고지는 자동보유선을 켠 회에 침묵한다(§178)', () => {
  it('엔진이 정규 청산을 통째로 건너뛰므로 ⟪일어나지 않는 일⟫ 을 적지 않는다', () => {
    // 같은 값인데 자동보유선만 켠다 — 분할매도 조각은 그 회에 0건 나간다.
    expect(scheduledExitMinOrderNote('krw', '20000', 'crypto', 5, false, false)).toContain('분할매도 5회')
    expect(scheduledExitMinOrderNote('krw', '20000', 'crypto', 5, false, true)).toBeNull()
  })
})

describe('배선 — 등록 화면이 이 줄을 실제로 그린다', () => {
  it('PC 「➕ 새 전략 등록」 가 그 함수를 부른다', () => {
    const src = readFileSync(resolve(__dirname, '../components/trading/StrategyForm.tsx'), 'utf-8')
    expect(src).toContain('scheduledAutoHoldMinOrderNote')
    // ★부르기만 하고 ⟪그리지 않는⟫ 배선을 잡는다★ ⚠ 상자에 펼쳐 넣는 그 자리다.
    expect(src).toContain('...autoHoldMinOrderNotes')
  })
})
