// @vitest-environment node
/**
 * 분할매수가 ⟪하루 접수 창⟫ 을 넘는 설정을 등록 전에 말하는가 —
 * 계약 + 배선 시험 (2026-10-15 · BACKLOG `ᵈʳᵛ-ˢᵖˡᵇᵘʸˢᵉˢˢ`)
 *
 * ★왜 생겼나★ 랜딩(`_homepage_cafe24/finqai.php:8210`~ · `mark('분할 매수 시간')`)은
 * ⟪(횟수−1) × 간격⟫ 이 정규장보다 길면 「하루 장에 다 나가지 못합니다」 를 가입
 * 전부터 적는데, ★정작 전략을 거는 앱에는 그 셈이 0곳★ 이었다. 서버는
 * `split_buy_interval_sec ≤ 3600` · 횟수 ≤ 20 이라 ★19시간짜리 설정이 422 없이
 * 등록된다★ — 그리고 그 동안 전략은 `entering` 에 머물러 익절·손절이 평가조차
 * 안 된다(`scheduled_strategy_engine.py:4694` 가 언제나 `return`).
 *
 * ★이 시험이 지키는 것 셋★
 *   ⑴ 판정 — 넘을 때만 말하고, 모르면 한 글자도 안 적는다(§178)
 *   ⑵ 고치는 법이 ⟪실제로 들어맞는 수⟫ 인가(랜딩을 베끼면 안 듣는 수가 나온다)
 *   ⑶ 배선 — 등록 폼이 ⟪등록에 실리는 수⟫ 로 부르고 ⚠ 상자에 그리는가
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { scheduledSplitBuySessionNote } from './scheduledVenue'

/** KRX 평일 표 — 서버 `GET /api/venues` 가 주는 꼴 그대로. */
const KRX = { id: 'krx', open_time: '09:00', close_time: '15:30' }
/** NXT·SOR 는 08:00~20:00 이라 같은 설정이 안 걸릴 수 있다. */
const AUTO = { id: 'auto', open_time: '08:00', close_time: '20:00' }
const ROWS = [KRX, AUTO, { id: 'nxt', open_time: '08:00', close_time: '20:00' }]

describe('scheduledSplitBuySessionNote — 판정', () => {
  it('★KRX(6시간 30분)에 20회 × 1시간 = 19시간이면 말한다★', () => {
    const n = scheduledSplitBuySessionNote('stock', 'krx', ROWS, 20, 3600)
    expect(n).toBeTruthy()
    expect(n).toContain('19시간')
    expect(n).toContain('09:00~15:30')
    expect(n).toContain('6시간 30분')
    expect(n).toContain('다음 거래일로 넘어갑니다')
  })

  it('★그 동안 익절·손절이 평가되지 않는다는 사실을 적는다★ (엔진 `entering` 갈래)', () => {
    const n = scheduledSplitBuySessionNote('stock', 'krx', ROWS, 20, 3600)
    expect(n).toContain('익절·손절이 평가되지 않습니다')
    expect(n).toContain('진입중')
  })

  it('★같은 설정도 NXT·SOR(12시간) 에서는 ⟪걸리지 않는다⟫★ 19시간 > 12시간이라 선다', () => {
    // 12시간 = 43,200초. 20회 × 1시간 = 68,400초 ⇒ 여전히 넘는다.
    expect(scheduledSplitBuySessionNote('stock', 'auto', ROWS, 20, 3600)).toBeTruthy()
    // 12회 × 1시간 = 39,600초 ⇒ KRX 는 넘고 SOR 은 안 넘는다 — venue 로 갈린다.
    expect(scheduledSplitBuySessionNote('stock', 'krx', ROWS, 12, 3600)).toBeTruthy()
    expect(scheduledSplitBuySessionNote('stock', 'auto', ROWS, 12, 3600)).toBeNull()
  })

  it('★창 안에 다 나가는 설정에는 0글자★ (3회 × 30초)', () => {
    expect(scheduledSplitBuySessionNote('stock', 'krx', ROWS, 3, 30)).toBeNull()
  })

  it('★꼭 맞는 회(= 창과 같다)는 넘지 않았다 — 말하지 않는다★', () => {
    // 6시간 30분 = 23,400초. 2회 × 23,400초 간격은 상한(3600) 밖이므로
    // 상한 안에서 꼭 맞는 수로 센다: 7회 × 3,900초 = 23,400초.
    expect(scheduledSplitBuySessionNote('stock', 'krx', ROWS, 7, 3900)).toBeNull()
    // 한 조각 더 가면 넘는다.
    expect(scheduledSplitBuySessionNote('stock', 'krx', ROWS, 8, 3900)).toBeTruthy()
  })

  it('★횟수 1회·간격 0초는 셀 것이 없다★', () => {
    expect(scheduledSplitBuySessionNote('stock', 'krx', ROWS, 1, 3600)).toBeNull()
    expect(scheduledSplitBuySessionNote('stock', 'krx', ROWS, 20, 0)).toBeNull()
  })
})

describe('scheduledSplitBuySessionNote — 모르면 안 적는다(§178)', () => {
  it('★국내주식이 아니면 0글자★ 이 창은 KRX·NXT 의 것이다', () => {
    for (const ac of ['crypto', 'us_stock', 'spot', 'futures', 'kr_futures', undefined]) {
      expect(scheduledSplitBuySessionNote(ac, 'krx', ROWS, 20, 3600)).toBeNull()
    }
  })

  it('★`GET /api/venues` 를 아직 못 받았거나 그 줄이 없으면 0글자★', () => {
    expect(scheduledSplitBuySessionNote('stock', 'krx', null, 20, 3600)).toBeNull()
    expect(scheduledSplitBuySessionNote('stock', 'krx', [AUTO], 20, 3600)).toBeNull()
  })

  it('★시간표가 `HH:MM` 꼴이 아니거나 거꾸로면 0글자★', () => {
    const bad = [{ id: 'krx', open_time: '', close_time: '15:30' }]
    expect(scheduledSplitBuySessionNote('stock', 'krx', bad, 20, 3600)).toBeNull()
    const rev = [{ id: 'krx', open_time: '15:30', close_time: '09:00' }]
    expect(scheduledSplitBuySessionNote('stock', 'krx', rev, 20, 3600)).toBeNull()
  })

  it('★오늘이 통째로 휴장이면 0글자 — 형제가 이미 그 말을 한다★', () => {
    const off = [{ ...KRX, day_closed_reason: '한글날' }]
    expect(scheduledSplitBuySessionNote('stock', 'krx', off, 20, 3600)).toBeNull()
  })

  it('★그 날만 다른 시간표면 ⟪그 날 표⟫ 로 센다 — 평소 표를 베끼지 않는다★', () => {
    // 수능일 KRX 10:00~16:30 — 길이는 평소와 같은 6시간 30분이다.
    const sn = [{ ...KRX, hours_today: { open: '10:00', close: '16:30', reason: '수능' } }]
    const n = scheduledSplitBuySessionNote('stock', 'krx', sn, 20, 3600)
    expect(n).toContain('10:00~16:30')
    expect(n).not.toContain('09:00~15:30')
  })
})

describe('scheduledSplitBuySessionNote — 고치는 법이 실제로 듣는가', () => {
  it('★적어 준 간격·횟수를 그대로 넣으면 그 줄이 사라진다★ (랜딩을 베끼지 않았다)', () => {
    const cases: Array<[number, number]> = [[20, 3600], [8, 3900], [12, 3600], [20, 1800]]
    for (const [cnt, gap] of cases) {
      const n = scheduledSplitBuySessionNote('stock', 'krx', ROWS, cnt, gap)
      expect(n).toBeTruthy()
      const okGap = Number(/간격을 \*\*(\d+)초\*\*/.exec(n!)?.[1])
      const okCount = Number(/횟수를 \*\*(\d+)회\*\*/.exec(n!)?.[1])
      expect(okGap).toBeGreaterThanOrEqual(1)
      expect(okCount).toBeGreaterThanOrEqual(1)
      // 그 수로 바꾸면 ⟪둘 다⟫ 창 안이다.
      expect(scheduledSplitBuySessionNote('stock', 'krx', ROWS, cnt, okGap)).toBeNull()
      expect(scheduledSplitBuySessionNote('stock', 'krx', ROWS, okCount, gap)).toBeNull()
    }
  })

  it('★수를 지어내지 않는다 — 남는 초를 버리지 않는다★', () => {
    // 3회 × 11,701초 = 23,402초 = 6시간 30분 2초 ⇒ 「2초」 가 적힌다.
    const n = scheduledSplitBuySessionNote('stock', 'krx', ROWS, 3, 11701)
    expect(n).toContain('6시간 30분 2초')
  })
})

/** ★순수함수가 초록이어도 화면이 안 부르면 고객은 0글자다★ 소스를 읽어 센다. */
describe('배선 — 「➕ 새 전략 등록」 폼', () => {
  const src = readFileSync(
    resolve(__dirname, '../components/trading/StrategyForm.tsx'), 'utf-8',
  ).replace(/\r\n/g, '\n')
  const body = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

  it('★폼이 그 한 벌을 부른다★', () => {
    expect(body).toContain('scheduledSplitBuySessionNote(')
  })

  it('★⟪등록에 실리는 수⟫ 로 센다 — 입력칸 원값이 아니다★', () => {
    const call = /scheduledSplitBuySessionNote\(([\s\S]*?)\n  \)/.exec(body)?.[1] ?? ''
    expect(call).toContain('formSentSplitCount(bcnt)')
    expect(call).toContain('splitIntervalSentSec(bsec)')
    expect(call).toContain('venueRows')
    expect(call).toContain('venuePick')
  })

  it('★⚠ 상자에 그린다 — 두 자리(목록·지도) 다★', () => {
    const hits = body.match(/\.\.\.splitBuySessionNotes/g) ?? []
    expect(hits.length).toBe(2)
  })

  it('★막지 않는다 — 등록을 잠그는 자리에 0건★ (서버가 거절하는 값이 아니다)', () => {
    expect(body).not.toMatch(/submitGate[\s\S]{0,200}splitBuySession/)
    expect(body).not.toMatch(/splitBuySessionNote[^s][\s\S]{0,80}return/)
  })

  it('★새 조회를 만들지 않았다 — `GET /api/venues` 를 또 치지 않는다★', () => {
    const hits = body.match(/fetchVenuesMeta\(/g) ?? []
    expect(hits.length).toBe(1)
  })
})

/** ★실자금 주문 경로는 한 줄도 안 건드렸다★ */
describe('컴플라이언스·안전', () => {
  const lib = readFileSync(resolve(__dirname, './scheduledVenue.ts'), 'utf-8')

  it('★금지 표현 0건★ 자동매매·수익보장 류를 적지 않는다', () => {
    for (const bad of ['자동매매', '수익보장', '수익을 보장', '투자자문', '일임']) {
      expect(lib.includes(bad)).toBe(false)
    }
  })

  it('★주문을 보내는 코드가 0건인 순수 한 벌이다★', () => {
    for (const bad of ['_LIVE_ORDER_ENABLED', 'createScheduled', 'apiFetch', 'fetch(']) {
      expect(lib.includes(bad)).toBe(false)
    }
  })
})
