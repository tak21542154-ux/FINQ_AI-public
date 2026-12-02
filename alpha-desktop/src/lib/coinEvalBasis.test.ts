import { describe, it, expect } from 'vitest'
import { coinEvalBasis, evalBasisMark, evalBasisNote } from './coinEvalBasis'

const h = (current_price: number, eval_krw: number) => ({ current_price, eval_krw })

describe('coinEvalBasis — 평가금액이 무엇으로 잰 값인지', () => {
  it('현재가가 전부 있으면 market — 종전과 같이 아무 표식도 안 붙는다', () => {
    const b = coinEvalBasis([h(100_000_000, 50_000_000), h(3_000_000, 6_000_000)])
    expect(b).toBe('market')
    expect(evalBasisMark(b)).toBeNull()
    expect(evalBasisNote(b)).toBeNull()
  })

  it('현재가를 하나도 못 가져오면 cost — 백엔드가 매수가로 폴백한 자리다', () => {
    // KRW 마켓에 없는 코인(에어드랍 토큰 등)은 `KRW-{코인}` 조회가 항상 실패한다.
    const b = coinEvalBasis([h(0, 1_200_000)])
    expect(b).toBe('cost')
    expect(evalBasisMark(b)).toBe('*')
    expect(evalBasisNote(b)).toContain('매수가로 평가')
  })

  it('거래소별로 갈리면 mixed — 합계 일부만 시세 평가라도 사유를 적는다', () => {
    const b = coinEvalBasis([h(100_000_000, 50_000_000), h(0, 1_200_000)])
    expect(b).toBe('mixed')
    expect(evalBasisMark(b)).toBe('*')
  })

  it('평가금액 0 인 건은 화면 숫자에 기여하지 않으므로 사유가 되지 않는다', () => {
    expect(coinEvalBasis([h(100_000_000, 50_000_000), h(0, 0)])).toBe('market')
  })

  it('보유가 없으면 market — 없는 각주를 만들지 않는다', () => {
    expect(coinEvalBasis([])).toBe('market')
    expect(evalBasisNote(coinEvalBasis([]))).toBeNull()
  })
})
