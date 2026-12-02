import { describe, it, expect } from 'vitest'
import { priceAlertMeasure } from './priceAlertMeasure'

// 「보유 종목 가격 변동 알림」이 무엇을 잰 값으로 낸 말인지 밝히는 규칙.
// ★핵심은 «오늘 움직인 폭이 아니다» 를 말이 스스로 드러내는 것이다★

describe('priceAlertMeasure', () => {
  it('★「상승·하락」이라 부르지 않는다★ 잰 값은 오늘 움직인 폭이 아니라 평가손익률이다', () => {
    for (const rate of [-12, -5, -2, 0, 2, 5, 12]) {
      const m = priceAlertMeasure(rate, 10)
      expect(m.headline).not.toContain('상승')
      expect(m.headline).not.toContain('하락')
    }
  })

  it('제목이 «무엇에 대한 %인가» 를 스스로 밝힌다 — 평단 대비다', () => {
    expect(priceAlertMeasure(-10.4, 10).headline).toBe('평단 대비 10% 손실')
    expect(priceAlertMeasure(10.4, 10).headline).toBe('평단 대비 10% 수익')
  })

  it('넘어선 임계값을 그대로 적는다(2·5·10 단계)', () => {
    expect(priceAlertMeasure(-2.3, 2).headline).toContain('2% 손실')
    expect(priceAlertMeasure(6.1, 5).headline).toContain('5% 수익')
  })

  it('★0 은 손실이라 부르지 않는다★ 종전 판정(profitRate >= 0)을 그대로 받는다', () => {
    const m = priceAlertMeasure(0, 2)
    expect(m.headline).toContain('수익')
    expect(m.emoji).toBe('📈')
  })

  it('부호에 따라 표식이 갈린다', () => {
    expect(priceAlertMeasure(-3, 2).emoji).toBe('📉')
    expect(priceAlertMeasure(3, 2).emoji).toBe('📈')
  })

  it('본문에는 이 %가 «무엇을 잰 값인가» 가 한 줄로 선다', () => {
    const m = priceAlertMeasure(-10, 10)
    expect(m.measuredLine).toContain('평균단가 대비')
    expect(m.measuredLine).toContain('오늘 오르내린 폭이 아닙니다')
  })

  it('★넓혀 말하지 않는다★ 팔라거나 사라는 말도, 앞으로 어떻게 된다는 말도 하지 않는다', () => {
    const all = Object.values(priceAlertMeasure(-10, 10)).join(' ')
    for (const word of ['매도', '매수', '팔', '손절', '추천', '예상', '전망']) {
      expect(all).not.toContain(word)
    }
  })

  it('본문 손익 줄 라벨은 화면(잔고 표)이 쓰는 낱말 그대로다', () => {
    expect(priceAlertMeasure(1, 2).profitLabel).toBe('평가손익')
  })
})
