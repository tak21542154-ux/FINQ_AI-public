/**
 * 「이 호가 5단계는 지금 값이 아니다」를 **멀티호가 격자도** 말하는지
 * — 한 벌 시험 + 배선 시험 (2026-10-08 · 조각 ᵈʳᵛ-ᵐᵇᵏˢᵗᵃˡᵉ)
 *
 * ★왜 생겼나 — 소스로 셌다(추측 0건)★ 서버는 실호가가 한 단계도 없으면 마지막
 * 정규장 호가를 그대로 내려준다(`routes/market.py get_orderbook` — `stale: true` ·
 * `orderbook_source: 'snapshot'` · `orderbook_saved_at` ·
 * `orderbook_notice: '마지막 정규장 호가입니다 — 지금 값이 아닙니다.'`).
 * 넓은 호가창(`OrderBook.tsx`)은 2026-09-17 부터 그 칸을 읽어 밴드 머리에
 * 「지난 호가 · 지금 값이 아닙니다 · 9/16 15:20 기준」을 적는데,
 * `MultiOrderbook.tsx` 는 `stale`·`orderbook_saved_at` grep **0건** 이었다 —
 * 스냅샷 5단계가 **지금 호가와 똑같은 얼굴로** 격자에 떠 있었고, 그 격자는
 * 더블클릭으로 종목을 선택해 주문 폼의 지정가 첫 값까지 민다.
 * 같은 화면의 두 패널이 같은 원인에 다른 말을 하면 둘 중 하나는 거짓이다(§178) —
 * `MultiOrderbook.tsx` 머리말이 `stockOrderbookState` 를 한 벌로 묶은 그 사유다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import {
  stockStaleBookHead,
  STALE_BOOK_LABEL_MARKET_CLOSED,
  STALE_BOOK_LABEL_UNKNOWN,
} from './stockOrderbookState'

const read = (p: string) => readFileSync(resolve(__dirname, p), 'utf-8')

/** 주석을 뺀 본문 — 머리말이 근거로 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) =>
  s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

const PANELS = [
  { name: 'OrderBook', path: '../components/trading/OrderBook.tsx' },
  { name: 'MultiOrderbook', path: '../components/trading/MultiOrderbook.tsx' },
] as const

describe('stockStaleBookHead — 이름표와 시각을 잇는 자리가 한 벌이다', () => {
  it('마감을 직접 잰 회는 종전 문구 그대로이고 경고색이 아니다', () => {
    const h = stockStaleBookHead({ marketClosed: true, bridgeReason: null })
    expect(h.label).toBe(STALE_BOOK_LABEL_MARKET_CLOSED)
    expect(h.text).toBe(STALE_BOOK_LABEL_MARKET_CLOSED)
    expect(h.marketClosed).toBe(true)
  })

  it('마감인지 모르는 회는 「장마감」도 「정규장」도 말하지 않는다(§178)', () => {
    const h = stockStaleBookHead({ marketClosed: null, bridgeReason: null })
    expect(h.label).toBe(STALE_BOOK_LABEL_UNKNOWN)
    expect(h.text).not.toContain('장마감')
    expect(h.text).not.toContain('정규장')
    expect(h.marketClosed).toBe(false)
  })

  it('브리지가 죽은 회의 마감 표식은 믿지 않는다 — 마지막 `/balance` 의 것이다', () => {
    const h = stockStaleBookHead({ marketClosed: true, bridgeReason: 'bridge_down' })
    expect(h.label).toBe(STALE_BOOK_LABEL_UNKNOWN)
    expect(h.marketClosed).toBe(false)
  })

  it('시각을 알면 「· M/D HH:MM 기준」까지 이어 붙인다', () => {
    const now = new Date('2026-10-08T06:00:00Z').getTime()
    const savedAt = new Date('2026-10-08T05:20:00Z').toISOString()
    const h = stockStaleBookHead({ marketClosed: null, bridgeReason: null, savedAt, now })
    const d = new Date(savedAt)
    const hh = String(d.getHours()).padStart(2, '0')
    const mm = String(d.getMinutes()).padStart(2, '0')
    expect(h.text).toBe(
      `${STALE_BOOK_LABEL_UNKNOWN} · ${d.getMonth() + 1}/${d.getDate()} ${hh}:${mm} 기준`,
    )
  })

  it('시각을 모르면 한 글자도 안 붙인다 — 지어내지 않는다(§178)', () => {
    const now = Date.now()
    for (const savedAt of [null, undefined, '', '그런 날짜 없음']) {
      const h = stockStaleBookHead({ marketClosed: null, bridgeReason: null, savedAt, now })
      expect(h.text).toBe(STALE_BOOK_LABEL_UNKNOWN)
    }
  })

  it('서버 시계가 앞선 **미래** 시각도 안 붙인다 — 「내일 기준」은 거짓이다', () => {
    const now = Date.now()
    const savedAt = new Date(now + 6 * 60 * 60 * 1000).toISOString()
    const h = stockStaleBookHead({ marketClosed: null, bridgeReason: null, savedAt, now })
    expect(h.text).toBe(STALE_BOOK_LABEL_UNKNOWN)
  })
})

describe('배선 — 호가를 그리는 PC 패널 둘이 같은 한 벌로 말한다', () => {
  for (const { name, path } of PANELS) {
    it(`${name} 은 그 한 벌을 부른다`, () => {
      //: 경로를 «온전한 import 문» 으로 적지 않는다 — `scripts/check_all.py` 의
      //:   「import 누락」 검사가 시험 파일 안의 문자열도 진짜 import 로 센다.
      expect(read(path)).toContain("/lib/stockOrderbookState'")
      expect(body(read(path))).toContain('stockStaleBookHead({')
    })

    it(`${name} 은 문구를 여기서 다시 짓지 않는다`, () => {
      //: 두 벌로 적으면 같은 스냅샷을 두 패널로 본 고객이 서로 다른 말을 듣는다.
      expect(body(read(path))).not.toContain('지난 호가')
      expect(body(read(path))).not.toContain('마지막 정규장 호가')
    })

    it(`${name} 은 이름표와 시각을 손으로 다시 잇지 않는다`, () => {
      expect(body(read(path))).not.toContain('stockStaleBookAsOf')
      expect(body(read(path))).not.toContain('stockStaleBookLabel')
    })
  }

  it('MultiOrderbook 은 서버가 준 `stale`·`orderbook_saved_at` 을 실제로 읽는다', () => {
    const src = body(read('../components/trading/MultiOrderbook.tsx'))
    expect(src).toContain('staleBook: ob.stale')
    expect(src).toContain('savedAt: ob.orderbook_saved_at')
  })

  it('MultiOrderbook 은 마감 여부를 **호가 안내와 같은 두 근거**로 가른다', () => {
    //: 한 셀 안에서 「장 마감 후」와 「지난 호가」가 서로 다른 근거로 갈리면
    //: 둘 중 하나는 고객에게 거짓이다(§178) — `stockOrderbookState` 에 넘기는
    //: 그 둘(`bridge.marketClosed`·`bridge.reason`)을 같이 넘겨야 한다.
    const src = body(read('../components/trading/MultiOrderbook.tsx'))
    const i = src.indexOf('staleBook: ob.stale')
    const call = src.slice(i, i + 400)
    expect(call).toContain('marketClosed: bridge.marketClosed')
    expect(call).toContain('bridgeReason: bridge.reason')
  })

  it('MultiOrderbook 밴드는 경고색과 글자를 ★스냅샷 회에만★ 쓴다', () => {
    //: 지금 값인 회의 셀은 종전과 한 픽셀도 같아야 한다 — 그 회에는 `staleBook`
    //: 이 `undefined` 라 세 가지가 모두 종전 갈래로 간다.
    const src = body(read('../components/trading/MultiOrderbook.tsx'))
    //: 줄끝은 파일마다 다르다(이 패널은 CRLF) — 줄바꿈을 셈에서 뺀다.
    expect(src.replace(/\s+/g, ' ')).toContain("quote.staleBook ? 'bg-warn/10 border-warn/30'")
    expect(src).toContain('quote.staleBook.marketClosed')
    expect(src).toContain('quote.staleBook.text')
  })

  it('MultiOrderbook 밴드의 스냅샷 줄은 ★한 줄로 묶여 있다★ — 밴드가 두 줄이 되면 호가가 눌린다', () => {
    //: 이 파일이 재어 둔 실패다(밴드 23.8 → 43.59px). 30자 가까운 문장이라
    //: `truncate` 가 없으면 셀폭 219px(플로팅 창 기본 900 · 4열)에서 접힌다.
    const src = body(read('../components/trading/MultiOrderbook.tsx'))
    const i = src.indexOf('quote.staleBook ? (')
    const branch = src.slice(i, i + 700)
    expect(branch).toContain('multibook-band-label')
    expect(branch).toContain('truncate')
  })
})
