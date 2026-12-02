// @vitest-environment node
// ↑ 이 시험은 소스 글자만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
/**
 * coinChartLiveCandle.test.ts — `CoinChart.tsx`(코인 캔들 모달)가 헤더에 적은
 * "실시간 캔들"(§178 라벨-동작 일치)을 실제로 지키는지 소스 그렙으로 못박는다
 * (2026-11-02, 토니 지시 2단계 — "모의투자/차트/호가가 약하다").
 *
 * ★종전 버그★ `tf`·`symbol` 이 바뀔 때 `api.upbit.com` 에 REST 1회성 fetch 만 하고
 * 끝났다 — 모달을 열어 둬도 마지막 캔들이 안 자랐다. 정답 패턴은 형제
 * `ChartPanel.tsx`(주식)가 이미 쓰고 있다 — `lastCandleRef`/`candleSeriesRef` 로
 * 마지막 캔들만 들고 있다가 틱이 올 때마다 `series.update(...)` 로 반영한다.
 * 이 저장소 관례대로 — 배선이 실제로 있는지 소스 그렙으로 확인한다
 * (`cryptoQuotePollerWiring.test.ts`·`toolTabsFold.test.ts` 와 같은 스타일).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const SRC = readFileSync(resolve(__dirname, './CoinChart.tsx'), 'utf-8')
/** 주석은 판정에서 뺀다 — 설명 글 자체가 그렙을 통과시키면 안 된다(§178). */
const CODE = SRC.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '')

describe('CoinChart.tsx — 틱 소스는 useKrTicker 공유 폴러다 (WS 아님, 과장 금지)', () => {
  it('useKrTicker 를 useCryptoQuote 훅에서 import 한다', () => {
    expect(CODE).toContain("from '../../hooks/useCryptoQuote'")
    expect(CODE).toContain('useKrTicker(')
  })

  it("헤더 라벨은 '실시간'까지만 말한다 — WS·즉시반영 같은 과장 문구를 더하지 않는다", () => {
    expect(SRC).toContain('실시간 캔들')
    expect(CODE).not.toMatch(/웹소켓|WebSocket|즉시\s*반영/)
  })
})

describe('CoinChart.tsx — 마지막 캔들만 series.update(...) 로 실시간 갱신한다', () => {
  it('candleSeriesRef·lastCandleRef 를 들고 있다 (ChartPanel.tsx 와 같은 틀)', () => {
    expect(CODE).toContain('candleSeriesRef')
    expect(CODE).toContain('lastCandleRef')
  })

  it('캔들 로딩 성공 직후 두 ref 를 모두 채운다', () => {
    const idx = CODE.indexOf('series.setData(')
    expect(idx, 'series.setData 호출이 없다').toBeGreaterThan(-1)
    const after = CODE.slice(idx, idx + 400)
    expect(after).toContain('candleSeriesRef.current = series')
    expect(after).toContain('lastCandleRef.current')
  })

  it('틱 효과가 series.setData 를 다시 부르지 않고 series.update(...) 만 부른다', () => {
    expect(CODE).toContain('candleSeriesRef.current.update(')
    // 틱 effect 블록 — useKrTicker( 호출부터 다음 return ( 전까지.
    const start = CODE.indexOf('useKrTicker(')
    const end = CODE.indexOf('return (', start)
    const tickBlock = CODE.slice(start, end)
    expect(tickBlock).not.toContain('.setData(')
  })

  it('틱 적용 전 심볼 일치를 확인한다 (ChartPanel.tsx 의 stockCode 가드와 같은 잣대)', () => {
    const start = CODE.indexOf('useKrTicker(')
    const end = CODE.indexOf('return (', start)
    const tickBlock = CODE.slice(start, end)
    expect(tickBlock).toMatch(/ticker\.symbol\s*!==\s*symbol/)
  })

  it('틱 적용은 high=max·low=min·close=price 로 OHLC 를 지킨다(시가는 그대로)', () => {
    const start = CODE.indexOf('useKrTicker(')
    const end = CODE.indexOf('return (', start)
    const tickBlock = CODE.slice(start, end)
    expect(tickBlock).toMatch(/high:\s*Math\.max\(/)
    expect(tickBlock).toMatch(/low:\s*Math\.min\(/)
    expect(tickBlock).toMatch(/close:\s*price/)
    expect(tickBlock).toMatch(/open:\s*cur\.open/)
  })
})
