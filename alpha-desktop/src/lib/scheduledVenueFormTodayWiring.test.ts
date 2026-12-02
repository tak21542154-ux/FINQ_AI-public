// @vitest-environment node
/**
 * 등록 폼 **넷**의 ⟪주문 접수⟫ 셀렉트도 **그 날만 다른 시간표**를 말하는가 —
 * 배선 시험 (2026-10-09 · BACKLOG `ᵈʳᵛ-ʰʳˢᵗᵈʸ` ㊀ᶜ)
 *
 * ★왜 생겼나 — 닫힌 넷은 «이미 등록된» 전략을 그리는 자리뿐이었다★
 * `ᵈʳᵛ-ʰʳˢᵗᵈʸ` 가 PC 화면 셋(`ScheduledStrategyPanel`·`StrategyRunList`·
 * `StrategyPanel`)과 폰 카드에 `scheduledVenueTodayNote` 를 달았다. 그런데 고객이
 * **고르는 순간**은 등록 폼이고, 그 셀렉트 글자는 `scheduledVenueChoiceLabel` —
 * 곧 `lib/scheduledVenue` 의 `VENUE` 표, **평소 표**다. 수능일(2026-11-19)에
 * KRX 는 10:00~16:30 · NXT·SOR 는 10:00~20:00 이라(`app/core/venues.py` `hours_on`)
 * 그 날 셀렉트만 읽고 등록한 고객은 ⑴ 08:00(또는 09:00)에 접수될 것으로 기다리고
 * ⑵ 「정규장만」 을 고르면 15:30 에 끝난 줄 알고 **실제로 열려 있는 한 시간**을
 * 안 쓴다 — 같은 전략을 등록한 뒤 「전략」 목록에서 보면 그 한 줄이 서는데,
 * 고르는 자리에서는 **0글자**였다.
 *
 * ★그리고 그 ⟪고르는 자리⟫ 는 하나가 아니라 넷이다★ 2026-10-09 의 첫 조각은
 * 「➕ 새 전략 등록」(`StrategyForm`) 하나만 닫았다. 같은 셀렉트를 그리는 폼이
 * 「조건검색 간편 등록」·「AI 포착종목」·「AI 이미지 배치」 로 셋 더 있고,
 * 셋 다 `GET /api/venues` 를 **이미 치고 있으면서** `venues[]` 를 버렸다.
 *
 * ★순수함수 시험만으로는 이 자리가 다시 빠져도 초록이다★ 그래서 소스를 읽어 센다
 * (형제 `scheduledVenueWiring.test.ts` 와 같은 부류).
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { scheduledVenueTodayNote } from './scheduledVenue'

/** ★줄끝을 LF 로 맞춘다★ 이 저장소는 `core.autocrlf=true` 라 워킹트리 소스가 CRLF 다 —
 *  여러 줄 토막을 찾는 잣대가 배선과 무관하게 빨개지는 자리다(BACKLOG `ᵈʳᵛ-ˡᶠᵍᵘᵃʳᵈ`). */
const read = (rel: string) =>
  readFileSync(resolve(__dirname, `../components/${rel}.tsx`), 'utf-8').replace(/\r\n/g, '\n')

/** 주석을 뺀 본문 — 머리말이 근거로 함수 이름을 인용하는 것을 «배선» 으로 세지 않는다. */
const body = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')

/**
 * ★이 셀렉트를 그리는 고객 폼 — 전수다★ `scheduledVenueChoiceLabel(` 호출부를 세었다.
 * 셋째 칸은 그 폼의 `useEffect` 의존 배열이다 — ⟪조회를 한 번으로 지키는⟫ 잣대다
 * (새 `useEffect` 를 달면 `GET /api/venues` 가 두 번 나간다 · 저사양 PC 규율).
 */
const FORMS: ReadonlyArray<readonly [string, string, string]> = [
  ['StrategyForm(새 전략 등록)', 'trading/StrategyForm', '[isStock, nxtMembers]'],
  ['RegisterConfirmModal(조건검색 간편 등록)', 'condition/RegisterConfirmModal', '[isStock, nxtMembers]'],
  ['AIRecommendations(AI 포착종목)', 'trading/AIRecommendations', '[isStock, confirmItem, nxtMembers]'],
  ['ImageProposeModal(AI 이미지 배치)', 'modals/ImageProposeModal', '[isStock, nxtMembers]'],
]

describe.each(FORMS)('등록 폼 — 셀렉트 아래 그 날 시간표 한 줄 :: %s', (_label, rel, deps) => {
  it('그 한 벌을 부른다 — 화면에서 날짜를 세지 않는다', () => {
    const b = body(read(rel))
    expect(read(rel)).toContain("/lib/scheduledVenue'")
    expect(b).toContain('scheduledVenueTodayNote(')
    //: 고른 값(`venuePick`)으로 물어야 한다 — state 에 남은 값으로 물으면
    //: 화면에 서 있지 않은 거래소의 시간표를 적는다.
    expect(b).toContain('scheduledVenueTodayNote(assetClass, venuePick, venueRows)')
  })

  it('조회를 늘리지 않는다 — `GET /api/venues` 한 번에서 두 칸을 꺼낸다', () => {
    const b = body(read(rel))
    expect(b).toContain('fetchVenuesMeta(')
    //: 종전 `fetchNxtMemberBrokers` 는 `venues[]` 를 버렸다. 그것이 남아 있으면
    //: 조회가 두 번이 되거나 시간표를 못 받는다.
    expect(b).not.toContain('fetchNxtMemberBrokers(')
    //: ★조회를 ⟪한 번⟫ 으로 지킨다★ 두 칸을 **같은** `useEffect` 가 꺼내므로
    //: 의존 배열이 종전 그대로여야 한다 — 새 effect 를 달면 조회가 두 번이 된다.
    expect(b).toContain(`}, ${deps})`)
  })

  it('못 받은 회를 빈 배열로 바꿔 적지 않는다(§178)', () => {
    const b = body(read(rel))
    //: `useState<VenueHoursRowDto[] | null>(null)` — `[]` 로 두면
    //: `scheduledVenueTodayNote` 가 「그 줄이 없다」로 읽어 조용히 0픽셀이 된다.
    expect(b).toContain('useState<VenueHoursRowDto[] | null>(null)')
  })

  it('시간표 칸은 회원 목록과 독립이다 — 한 칸이 반쯤 와도 버리지 않는다', () => {
    const b = body(read(rel))
    expect(b).toContain('setVenueRows(venues)')
  })

  it('그 한 줄은 ⟪경고⟫ 꼴로 선다 — 회색 안내문과 구별된다', () => {
    const b = body(read(rel))
    //: PC 전략 카드 셋이 쓰는 그 색·굵기다(`text-warn font-semibold`). 회색
    //: 안내문으로 적으면 바로 위 「평소 표」 와 같은 무게로 읽힌다.
    expect(b).toMatch(/text-warn font-semibold[^"]*">\{todayNote\}/)
  })
})

describe('그 날 시간표 한 줄 — 판정 한 벌', () => {
  it('국내주식이 아닌 폼에서는 0픽셀이다 — 판정이 그렇게 돌려준다', () => {
    const rows = [{ id: 'auto', open_time: '08:00', close_time: '20:00', hours_today: { open: '10:00', close: '20:00', reason: '수능' } }]
    expect(scheduledVenueTodayNote('crypto', 'auto', rows)).toBeNull()
    expect(scheduledVenueTodayNote('stock', 'auto', rows))
      .toBe('오늘은 수능이라 10:00~20:00만 주문이 접수됩니다. (평소 08:00~20:00)')
  })
})
