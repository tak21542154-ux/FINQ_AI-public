/**
 * CRYPTO_KR — «고를 수 있는 줄»은 실제로 상장돼 있어야 한다.
 *
 * 검색 목록(`StockSearchModal`)이 이 표를 그대로 그린다. 2026-09-11 세 거래소
 * (업비트 288 · 빗썸 482 · 코인원 364) 공개 상장 목록 전수 대조에서 MATIC 은
 * POL 로 개명, LTC·FLOW 는 세 곳 모두 원화 마켓 상장폐지로 확인됐다.
 * 이 줄들이 다시 들어오면 고객은 눌러도 시세도 호가도 안 나오는 줄을 보게 된다.
 * (백엔드 `crypto.COIN_META` 에도 같은 자물쇠가 걸려 있다 — 표가 두 벌이다.)
 */
import { describe, it, expect } from 'vitest'
import { CRYPTO_KR } from '../data/symbols'

// 세 거래소 원화 마켓 어디에도 없는 심볼(2026-09-11 실측).
const DELISTED_KRW = ['MATIC', 'LTC', 'FLOW']

describe('CRYPTO_KR 상장 여부', () => {
  const codes = CRYPTO_KR.map((s) => s.code)

  it('상장폐지 심볼이 없다', () => {
    for (const sym of DELISTED_KRW) {
      expect(codes).not.toContain(`KRW-${sym}`)
    }
  })

  it('폴리곤은 KRW-POL 로 들어있다', () => {
    expect(codes).toContain('KRW-POL')
    expect(CRYPTO_KR.find((s) => s.code === 'KRW-POL')?.name).toBe('폴리곤')
  })
})
