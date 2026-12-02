// @vitest-environment node
// ↑ 이 시험은 소스 글자만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
/**
 * 예약매매 패널이 **그 날 시간표를 실제로 받아 와 그리는지** 소스로 못박는다.
 * (2026-10-09 · BACKLOG `ᵈʳᵛ-ʰʳˢᵗᵈʸ` ㊀ᵇ — PC 몫)
 *
 * ★왜 소스를 읽나★ `ScheduledStrategyPanel.tsx` 는 vitest 렌더 대상이 아니다.
 * 그리고 여기서 깨지는 꼴은 **순수 함수가 아니다** — `scheduledVenueTodayNote` 는
 * 초록인데 화면이 그 함수를 안 부르거나, 부르면서 `venues[]` 를 버리는 것이다
 * (PC 가 2026-10-09 까지 바로 그랬다 — `fetchNxtMemberBrokers` 가 같은 응답의
 * `venues[]` 를 **버렸다**). 그 조용한 배선 누락을 잡으려면 이 방법뿐이다.
 *
 * ★못 재면 «통과» 로 넘기지 않는다(§178)★ 파일이 없으면 읽다가 깨진다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const PANEL = readFileSync(
  resolve(__dirname, '../components/trading/ScheduledStrategyPanel.tsx'),
  'utf-8',
)
const BACKEND = readFileSync(resolve(__dirname, '../api/backend.ts'), 'utf-8')

describe('예약매매 패널 — 그 날 시간표 배선', () => {
  it('같은 한 번의 조회에서 venues[] 를 함께 꺼낸다 — 새 라우트 0개', () => {
    expect(PANEL).toContain('fetchVenuesMeta(')
    expect(PANEL).toContain('if (venues) setVenueRows(venues)')
    // ★버리던 조회로 되돌아가지 않는다★ 그 함수는 `venues[]` 를 안 준다.
    expect(PANEL).not.toContain('fetchNxtMemberBrokers')
  })

  it('받은 줄을 state 로 들고 있다 — 손에 든 값은 안 비운다', () => {
    expect(PANEL).toContain('const [venueRows, setVenueRows] = useState<ScheduledVenueHoursRow[] | null>(null)')
  })

  it('한 벌이 판정한다 — 화면이 말을 짓지 않는다', () => {
    expect(PANEL).toContain('scheduledVenueTodayNote(s.asset_class, s.venue, venueRows)')
    // 글자를 화면에 손으로 적어 두면 폰과 갈린다(파리티 스크립트가 못 본다).
    expect(PANEL).not.toContain('만 주문이 접수됩니다')
    expect(PANEL).not.toContain('오늘은 수능')
  })

  it('그 줄을 그리는 자리가 있다 — 판정만 하고 안 그리면 0픽셀이다', () => {
    expect(PANEL).toContain('{todayNote}')
  })

  it('이 패널의 ⟪거래소 줄⟫ 두 자리 모두에 그 값을 들린다', () => {
    const calls = PANEL.match(/<VenueRow\b[^/]*\/>/g) ?? []
    expect(calls.length).toBe(2)
    for (const c of calls) expect(c).toContain('venueRows={venueRows}')
  })

  /* ★등록 폼도 그 줄을 읽는다 (2026-10-13 · 조각 `ᵈʳᵛ-ᵖⁿˡᶠʳᵐᵛⁿᵘᵗᵈʸ`)★
     저장된 전략 줄은 2026-10-09 부터 말하는데 **같은 패널의 「➕ 새 전략 등록」 폼만**
     그 값을 안 읽었다 — 형제 넷(`StrategyForm`·`RegisterConfirmModal`·
     `AIRecommendations`·`ImageProposeModal`)은 폼에서 이미 말하고 있었다. */
  it('등록 폼이 폼의 두 값으로 같은 한 벌에 되묻는다 — 저장된 줄과 다른 함수가 아니다', () => {
    expect(PANEL).toContain('scheduledVenueTodayNote(ac, venuePick, venueRows)')
  })

  it('그 줄이 ⟪셀렉트 다음·`nxtVenueNote` 앞⟫ 에 선다 — 형제 넷과 같은 순서다', () => {
    const sel = PANEL.indexOf('setVenue(e.target.value as ScheduledVenueFormChoice)')
    const today = PANEL.indexOf('scheduledVenueTodayNote(ac, venuePick, venueRows)')
    const nxt = PANEL.indexOf('nxtVenueNote({')
    expect(sel).toBeGreaterThan(-1)
    expect(today).toBeGreaterThan(sel)
    expect(nxt).toBeGreaterThan(today)
  })

  it('폼의 그 줄도 국내주식에서만 선다 — 코인·해외 계좌에는 0픽셀이다', () => {
    const today = PANEL.indexOf('scheduledVenueTodayNote(ac, venuePick, venueRows)')
    // ★없으면 «통과» 로 넘기지 않는다(§178)★ `indexOf` 가 -1 이면 아래 slice 는
    //   파일 머리를 읽어 엉뚱하게 초록이 된다.
    expect(today).toBeGreaterThan(-1)
    // 바로 위 줄이 자산군 문이다(형제 넷과 같은 꼴).
    expect(PANEL.slice(today - 120, today)).toContain("{ac === 'stock' && (() => {")
  })

  it('`GET /api/venues` 한 번이 두 칸을 같이 준다 — 조회가 늘지 않는다', () => {
    expect(BACKEND).toContain('export async function fetchVenuesMeta()')
    // 못 받으면 `null` 이다 — 빈 배열로 「거래소가 0곳」 이라 적지 않는다(§178).
    expect(BACKEND).toContain('venues: Array.isArray(venueRows) ? venueRows as VenueHoursRowDto[] : null,')
    expect(BACKEND).toContain('return { nxtMemberBrokers: null, venues: null }')
  })
})
