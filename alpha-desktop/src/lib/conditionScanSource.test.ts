// @vitest-environment node
// ↑ 이 시험은 소스 글자와 순수 함수만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { conditionScanSourceNote, conditionScanScopeNote } from './conditionScanSource'

describe('conditionScanSourceNote — 조건검색이 어느 거래소 일봉으로 돌았는지', () => {
  it('서버가 에코한 거래소를 한글 이름표로 적는다', () => {
    expect(conditionScanSourceNote('upbit')).toBe('업비트 일봉')
    expect(conditionScanSourceNote('bithumb')).toBe('빗썸 일봉')
    expect(conditionScanSourceNote('coinone')).toBe('코인원 일봉')
  })

  it('★없으면 지어내지 않는다★ — 구버전 서버·국내주식만 훑은 스캔은 줄을 안 그린다', () => {
    expect(conditionScanSourceNote(undefined)).toBeNull()
    expect(conditionScanSourceNote(null)).toBeNull()
    expect(conditionScanSourceNote('')).toBeNull()
    expect(conditionScanSourceNote('   ')).toBeNull()
  })

  it('대소문자·공백이 섞여 와도 같은 이름표다', () => {
    expect(conditionScanSourceNote(' UPBIT ')).toBe('업비트 일봉')
  })

  it('표에 없는 id 는 한글 이름을 만들어 내지 않고 그대로 적는다', () => {
    expect(conditionScanSourceNote('binance')).toBe('binance 일봉')
  })

  it('「캔들」이 아니라 「일봉」이다 — 조건검색은 /candles/days 고정이다', () => {
    expect(conditionScanSourceNote('upbit')).not.toContain('캔들')
  })
})

describe('conditionScanScopeNote — 0건 화면에 덧붙이는 한 줄', () => {
  it('훑은 범위를 적는다', () => {
    expect(conditionScanScopeNote('upbit')).toBe(
      '코인은 업비트 일봉으로 훑었습니다 — 다른 거래소에만 있는 코인은 후보에 들지 않습니다.',
    )
  })

  it('모르면 null — 국내주식만 훑은 0건 화면에 코인 이야기를 붙이지 않는다', () => {
    expect(conditionScanScopeNote(undefined)).toBeNull()
    expect(conditionScanScopeNote('')).toBeNull()
  })

  it('★원인을 단정하지 않는다(§178)★ — 「때문」·「없습니다」 같은 단정이 없다', () => {
    const s = conditionScanScopeNote('upbit') as string
    expect(s).not.toContain('때문')
    expect(s).not.toContain('조건식이')
    expect(s).not.toContain('상장폐지')
  })
})

describe('배선 — 패널이 실제로 그 함수를 부른다', () => {
  const src = readFileSync(
    resolve(__dirname, '../components/condition/ConditionSearchPanel.tsx'),
    'utf-8',
  )

  it('결과 머리줄이 conditionScanSourceNote 를 부른다', () => {
    // ★경로를 통째로 적지 않는다★ `check_all.py` 의 「import 누락」 검사가 이
    //   문자열을 **이 파일의 import** 로 읽어 깨진 경로라고 보고한다.
    expect(src).toContain("lib/conditionScanSource'")
    expect(src).toContain('conditionScanSourceNote(result.coin_exchange)')
  })

  it('0건 화면이 conditionScanScopeNote 를 부른다', () => {
    expect(src).toContain('conditionScanScopeNote(result.coin_exchange)')
  })

  it('★화면이 거래소 이름을 상수로 베껴 적지 않는다★', () => {
    expect(src).not.toContain('업비트 일봉')
  })
})
