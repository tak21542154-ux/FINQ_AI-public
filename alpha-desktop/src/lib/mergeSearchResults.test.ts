import { describe, it, expect } from 'vitest'
import { mergeSearchResults } from './mergeSearchResults'

const L = (code: string, name = code) => ({ code, name, meta: 'KOSPI' })
const R = (code: string, name = code) => ({ code, name, meta: 'KRX' })

/**
 * 검색 결과 병합 — 번들(즉시·오프라인)과 백엔드(전 종목)를 합치는 규칙.
 *
 * 규칙이 세 개(순서·중복·상한)라 조용히 깨지면 검색창이 이상해지고 알아채기 어렵다.
 */
describe('mergeSearchResults', () => {
  it('★번들이 먼저 온다★ 즉시 뜨고 별칭 검색이 붙어 있다', () => {
    const out = mergeSearchResults([L('005930')], [R('000660')])
    expect(out.map((i) => i.code)).toEqual(['005930', '000660'])
  })

  it('★코드가 겹치면 번들 쪽을 남긴다★ 별칭 정보가 더 낫다', () => {
    const out = mergeSearchResults([L('005930', '삼성전자')], [R('005930', 'Samsung')])
    expect(out).toHaveLength(1)
    expect(out[0].name).toBe('삼성전자')
    expect(out[0].meta).toBe('KOSPI')
  })

  it('원격끼리 중복도 한 번만 담는다', () => {
    const out = mergeSearchResults([], [R('000660'), R('000660'), R('035720')])
    expect(out.map((i) => i.code)).toEqual(['000660', '035720'])
  })

  it('상한을 넘기면 자른다 — 드롭다운이 화면을 다 먹으면 안 된다', () => {
    const local = Array.from({ length: 8 }, (_, i) => L(`L${i}`))
    const remote = Array.from({ length: 20 }, (_, i) => R(`R${i}`))
    expect(mergeSearchResults(local, remote, 12)).toHaveLength(12)
  })

  it('상한이 번들보다 작아도 번들이 우선 살아남는다', () => {
    const local = Array.from({ length: 5 }, (_, i) => L(`L${i}`))
    const out = mergeSearchResults(local, [R('R0')], 3)
    expect(out.map((i) => i.code)).toEqual(['L0', 'L1', 'L2'])
  })

  it('★백엔드가 실패해도 번들 결과는 남는다★ 검색이 죽지 않는다', () => {
    const out = mergeSearchResults([L('005930')], [])
    expect(out.map((i) => i.code)).toEqual(['005930'])
  })

  it('둘 다 비면 빈 목록 — 없는 결과를 지어내지 않는다', () => {
    expect(mergeSearchResults([], [])).toEqual([])
  })

  it('번들이 비어도 백엔드 결과만으로 동작한다', () => {
    const out = mergeSearchResults([], [R('000660'), R('035720')])
    expect(out.map((i) => i.code)).toEqual(['000660', '035720'])
  })

  it('입력 배열을 건드리지 않는다 — 호출부가 같은 배열을 다시 쓴다', () => {
    const local = [L('005930')]
    const remote = [R('000660')]
    mergeSearchResults(local, remote)
    expect(local).toHaveLength(1)
    expect(remote).toHaveLength(1)
  })
})
