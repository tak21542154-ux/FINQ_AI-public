// Q-179 — 지수 조회는 로그인 필수 라우트라 토큰을 싣는다(종전: 토큰 없이 → 운영 403 → 상태바 「--」).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const src = readFileSync(join(__dirname, '..', 'api', 'backend.ts'), 'utf8')
const fn = src.slice(src.indexOf('export async function fetchMarketIndices'), src.indexOf('export async function fetchMarketIndices') + 900)

describe('fetchMarketIndices', () => {
  it('Authorization 헤더를 싣는다', () => {
    expect(fn).toContain('getAuthToken()')
    expect(fn).toMatch(/Authorization: `Bearer \$\{token\}`/)
  })
  it('재발급·로그아웃 연쇄(authedFetch)를 걸지 않는다 — 장식 칸이다', () => {
    expect(fn).not.toContain('authedFetch(')
  })
})

// Q-179 후속 — 백엔드는 `value` 를 보낸다(실측 응답 그대로). `price` 를 읽으면 화면이 죽었다.
import { indexQuoteFromResponse } from '../api/backend'
describe('indexQuoteFromResponse', () => {
  it('운영 실측 응답 모양(value)을 읽는다', () => {
    expect(indexQuoteFromResponse({ value: 5638.34, change: 168.87, change_rate: 3.09 } as never))
      .toEqual({ value: 5638.34, change: 168.87 })
  })
  it('옛 price 칸도 받는다', () => {
    expect(indexQuoteFromResponse({ price: 100, change: -1 })).toEqual({ value: 100, change: -1 })
  })
  it('숫자가 아니면 null — 지어내지도, 죽지도 않는다', () => {
    expect(indexQuoteFromResponse({ change: 1 } as never)).toBeNull()
    expect(indexQuoteFromResponse({ value: NaN, change: 1 })).toBeNull()
    expect(indexQuoteFromResponse(undefined)).toBeNull()
  })
  it('StatusBar 가 price 를 직접 읽지 않는다', () => {
    const sb = readFileSync(join(__dirname, '..', 'components', 'trading', 'StatusBar.tsx'), 'utf8')
    expect(sb).not.toMatch(/data\.kos(pi|daq)\.price/)
    expect(sb).toContain('indexQuoteFromResponse(data.kospi)')
  })
})
