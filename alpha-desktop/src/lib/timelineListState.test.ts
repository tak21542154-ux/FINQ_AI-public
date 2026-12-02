/**
 * 타임라인 빈 상태 — PC 「내 기록」 패널의 세 번째 탭(조각 ᵈʳᵛ-ᵗˡⁱⁿᵉ · 2026-09-27).
 *
 * ★이 파일이 지키는 것★ ⑴ '모른다' 를 '없다' 로 그리지 않는다 ⑵ 폰 사본과 **같은 말**을
 * 한다 ⑶ 그 판정으로 **실제로 화면이 그려진다**(배선) ⑷ PC 가 그 라우트를 **정말 부른다**.
 *
 * ⑶⑷ 가 없으면 판정만 맞고 화면은 종전처럼 비어 있을 수 있다 — 이 폴더가 여러 번
 * 겪은 일이라 화면 소스를 직접 읽어 잰다.
 */
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { join } from 'path'
import {
  timelineEmptyView, timelineEmptyFacts, timelineTypeCls, timelineTypeTone,
  filterTimelineItems, TIMELINE_SEARCH_PLACEHOLDER,
  TIMELINE_ASSET_FILTERS, timelineAssetParam, TIMELINE_DAYS_OPTIONS,
  timelineAssetFilters, timelineAssetChipsVisible,
  timelineDetailRows, TIMELINE_DETAIL_RAW_LABEL,
  TIMELINE_EVENT_FILTERS, timelineEventFilters, timelineEventSelectVisible,
  timelineEventParam, timelineEventLabel, timelineBlockedRow,
} from './timelineListState'

const PANEL = join(__dirname, '../components/logs/MyLogsPanel.tsx')
const BACKEND = join(__dirname, '../api/backend.ts')
const MOBILE_LIB = join(__dirname, '../../../alpha-mobile/src/lib/timelineListState.ts')
const MOBILE_SETTINGS = join(__dirname, '../../../alpha-mobile/app/settings.tsx')
const MOBILE_SCREEN = join(__dirname, '../../../alpha-mobile/app/timeline.tsx')
const AUDIT_ROUTE = join(__dirname, '../../../alpha-backend/app/api/routes/audit.py')

describe("'모른다' 를 '없다' 로 그리지 않는다", () => {
  it('조회가 실패하고 손에 든 것이 없으면 「확인하지 못했습니다」 다', () => {
    const v = timelineEmptyView({ attempted: true, fetched: false, received: 0, visible: 0, days: 7 })
    expect(v.tone).toBe('failed')
    expect(v.showEmpty).toBe(true)
    expect(v.title).toBe('타임라인을 불러오지 못했습니다')
    // ★'없다' 를 말하지 않는다★ 이 문장이 「이벤트가 없습니다」로 바뀌면 고객은 제
    //   예약매매 등록 기록이 지워진 줄 알고 같은 전략을 또 건다.
    expect(v.description).toContain('기록이 없는 것이 아니라')
    expect(v.description).not.toContain('이벤트가 없습니다')
    expect(v.showRetry).toBe(true)
    expect(v.showReason).toBe(true)
  })

  it('조회는 됐고 정말 0건이면 그때만 「없습니다」 라고 말한다', () => {
    const v = timelineEmptyView({ attempted: true, fetched: true, received: 0, visible: 0, days: 30 })
    expect(v.tone).toBe('empty')
    expect(v.title).toBe('최근 30일간 이벤트가 없습니다')
    expect(v.showRetry).toBe(false)
  })

  it('아직 첫 조회가 안 끝났으면 빈 상태를 그리지 않는다', () => {
    const v = timelineEmptyView({ attempted: false, fetched: false, days: 7 })
    expect(v.tone).toBe('loading')
    expect(v.showEmpty).toBe(false)
  })

  it('★손에 든 줄이 있으면 마지막 조회가 실패해도 목록을 덮지 않는다★', () => {
    const v = timelineEmptyView({ attempted: true, fetched: false, received: 12, visible: 12, days: 7 })
    expect(v.tone).toBe('ready')
    expect(v.showEmpty).toBe(false)
  })
})

describe('폰 사본과 같은 말을 한다', () => {
  const mobile = readFileSync(MOBILE_LIB, 'utf-8')

  it('실패 두 문장이 폰 소스에 **글자까지** 같이 있다', () => {
    // 글자를 한쪽만 고치면 여기가 먼저 빨개진다. 고칠 때는 두 파일을 같이 고쳐라
    // (`scripts/check_qty_text_parity.py` 도 같은 둘을 본다).
    expect(mobile).toContain("const FAILED_TITLE = '타임라인을 불러오지 못했습니다'")
    expect(mobile).toContain('기록이 없는 것이 아니라 확인하지 못했습니다')
  })

  it('「없다」 두 문장도 폰이 쓰는 그 한 벌에서 나온다', () => {
    expect(mobile).toContain('export function timelineEmptyFacts')
    const facts = timelineEmptyFacts(7, '')
    expect(mobile).toContain('최근 ${d}일간 이벤트가 없습니다')
    expect(facts.title).toBe('최근 7일간 이벤트가 없습니다')
    expect(mobile).toContain('예약매매를 등록하거나 모의투자를 시작하면 여기 표시됩니다.')
    expect(facts.description).toBe('예약매매를 등록하거나 모의투자를 시작하면 여기 표시됩니다.')
  })

  it('검색어가 걸린 회의 문장도 한 벌이다', () => {
    const facts = timelineEmptyFacts(7, '  삼성  ')
    expect(facts.title).toBe('"삼성" 검색 결과 없음')
    expect(facts.description).toBe('검색어를 지우거나 기간을 늘려보세요.')
  })
})

describe('PC 화면이 실제로 그 판정으로 그린다(배선)', () => {
  const panel = readFileSync(PANEL, 'utf-8')
  const backend = readFileSync(BACKEND, 'utf-8')

  it('패널이 `/api/audit/my-timeline` 을 부른다 — 여태 PC 0곳이었다', () => {
    expect(backend).toContain("/api/audit/my-timeline?")
    expect(backend).toContain('export async function fetchMyTimeline')
    expect(panel).toContain('fetchMyTimeline')
  })

  it('빈 상태 문구를 이 화면이 짓지 않고 한 벌에서 받는다', () => {
    expect(panel).toContain('timelineEmptyView')
    // 화면이 문장을 직접 적으면 두 기기가 갈라진다 — 그러니 여기에 literal 이 없어야 한다.
    expect(panel).not.toContain('이벤트가 없습니다')
    expect(panel).not.toContain('불러오지 못했습니다')
  })

  it('세 번째 탭이 실제로 서 있고 본문이 이어져 있다', () => {
    expect(panel).toContain("{ id: 'timeline', label: '🕒 전략 · 체결 타임라인' }")
    expect(panel).toContain("sub === 'timeline' && <TimelineTab")
  })

  it('★탭 이름이 폰 원문 그대로다★ 이 회차가 새 어휘를 짓지 않았다', () => {
    const settings = readFileSync(MOBILE_SETTINGS, 'utf-8')
    expect(settings).toContain('전략 · 체결 타임라인')
  })

  it('★서버가 `has_more` 를 말한 회에만 참이다★ 잘린 것을 전부라고 말하지 않는다', () => {
    // `r?.has_more === true` — `1`·`'true'` 는 참이 아니다(구버전 서버는 종전과 같다).
    expect(backend).toContain('has_more: r?.has_more === true')
  })
})

describe('줄 색 — KRX 관례(매수 빨강 · 매도 파랑)', () => {
  it('매수·매도는 이 패널의 매매 로그 탭과 같은 쪽이다', () => {
    expect(timelineTypeCls('BUY')).toBe('text-profit')
    expect(timelineTypeCls('SELL')).toBe('text-loss')
  })

  it('★모르는 유형에 색을 지어내지 않는다★', () => {
    expect(timelineTypeCls('WHAT_IS_THIS')).toBe('text-slate-300')
    expect(timelineTypeCls(null)).toBe('text-slate-300')
  })
})

describe('★차단된 매수는 체결 색으로 서지 않는다★ (조각 ᵈʳᵛ-ᵇˡᵏᵈᵇᵘʸ¹ ㈑)', () => {
  // ★고치기 전에 있던 것(2026-10-02 · 소스로 셌다)★ `a3a630df3` 이 이 줄의 제목을
  // 「005930 매수 차단」·보충줄을 차단 사유로 고쳤는데, 색은 `it.type` 만 보고 골랐고
  // 그 값은 `BUY` 그대로라 ★`text-profit`(매수 체결과 같은 색)★ 이 걸렸다.
  // 글자는 「안 샀다」고 하고 색은 「샀다」고 하던 상태다.
  const blocked = { result: 'BLOCKED_LIMIT — 종목당 주문 한도 초과 (1,200,000원 > 1,000,000원)' }
  const blockedLicense = { result: 'BLOCKED_LICENSE' }

  it('매수 체결 줄과 색이 다르다', () => {
    expect(timelineTypeCls('BUY', blocked)).not.toBe(timelineTypeCls('BUY'))
    expect(timelineTypeCls('BUY', blocked)).not.toBe('text-profit')
    expect(timelineTypeCls('BUY', blockedLicense)).not.toBe('text-profit')
  })

  it('매수정지와 같은 갈래다 — 새 색을 0개 지었다', () => {
    expect(timelineTypeTone('BUY', blocked)).toBe('blocked')
    expect(timelineTypeCls('BUY', blocked)).toBe(timelineTypeCls('STRATEGY_BUY_HALT'))
    expect(timelineTypeCls('BUY', blocked)).toBe('text-warn')
  })

  it('★접두만 본다 — 뒷날 매도 쪽에 같은 문이 생겨도 체결 색이 아니다★', () => {
    expect(timelineTypeTone('SELL', blocked)).toBe('blocked')
    expect(timelineTypeCls('SELL', blocked)).not.toBe('text-loss')
  })

  it('★막히지 않은 줄의 색은 0픽셀도 안 움직인다★', () => {
    expect(timelineTypeCls('BUY', { result: 'FILLED' })).toBe('text-profit')
    expect(timelineTypeCls('BUY', { result: 'FAILED reason=limit' })).toBe('text-profit')
    expect(timelineTypeCls('BUY', {})).toBe('text-profit')
    expect(timelineTypeCls('BUY', null)).toBe('text-profit')
    expect(timelineTypeCls('BUY')).toBe('text-profit')
    expect(timelineTypeCls('SELL', { result: 'FILLED' })).toBe('text-loss')
  })

  it('★`raw` 가 이상한 것으로 와도 안 터진다★ 서버 원문을 그대로 받는 칸이다', () => {
    expect(timelineBlockedRow(undefined)).toBe(false)
    expect(timelineBlockedRow(null)).toBe(false)
    expect(timelineBlockedRow('BLOCKED_LIMIT')).toBe(false)
    expect(timelineBlockedRow(7)).toBe(false)
    expect(timelineBlockedRow({ result: null })).toBe(false)
    expect(timelineBlockedRow({ result: 'BLOCKED_SOMETHING_NEW' })).toBe(true)
  })

  it('★판정만 맞고 화면이 종전이면 고객에게 아무 변화가 없다 — 배선을 잰다★', () => {
    const panel = readFileSync(PANEL, 'utf-8')
    expect(panel).toContain('timelineTypeCls(it.type, it.raw)')
    expect(panel).toContain('timelineTypeCls(selectedItem.type, selectedItem.raw)')
    // 종전 꼴(`raw` 를 안 보던 호출)이 한 곳도 남아 있지 않다.
    expect(panel).not.toContain('timelineTypeCls(it.type)')
    expect(panel).not.toContain('timelineTypeCls(selectedItem.type)')
  })
})

describe('종목/이벤트 검색 — 폰에만 있던 손잡이를 PC 에도 세웠다(조각 ᵈʳᵛ-ᵗˡⁱⁿᵉ² ⑶)', () => {
  const rows = [
    { ts: '2026-09-20T01:00:00Z', type: 'BUY', symbol: '005930', title: '005930 매수 10주', subtitle: '체결 71,200원' },
    { ts: '2026-09-19T01:00:00Z', type: 'scheduled_register', symbol: '', title: '예약매매 등록', subtitle: '삼성전자 · 종가매수' },
    { ts: '2026-09-18T01:00:00Z', type: 'ai_copilot_call', symbol: '', title: 'AI 코파일럿 사용', subtitle: '' },
  ]

  it('빈 검색어는 손에 든 목록을 그대로 돌려준다(줄을 잃지 않는다)', () => {
    expect(filterTimelineItems(rows, '')).toBe(rows)
    expect(filterTimelineItems(rows, '   ')).toBe(rows)
    expect(filterTimelineItems(rows, null)).toBe(rows)
  })

  it('종목코드·유형·제목·부제 넷을 모두 뒤진다', () => {
    expect(filterTimelineItems(rows, '005930').map((r) => r.type)).toEqual(['BUY'])
    expect(filterTimelineItems(rows, '삼성전자').map((r) => r.type)).toEqual(['scheduled_register'])
    expect(filterTimelineItems(rows, '코파일럿').map((r) => r.type)).toEqual(['ai_copilot_call'])
    expect(filterTimelineItems(rows, 'ai_copilot_call').map((r) => r.type)).toEqual(['ai_copilot_call'])
  })

  it('대소문자를 가리지 않는다 — 안내문엔 안 적지만 `BUY` 로 쳐도 걸린다(type 칸)', () => {
    expect(filterTimelineItems(rows, 'buy').map((r) => r.type)).toEqual(['BUY'])
    expect(filterTimelineItems(rows, 'BUY').map((r) => r.type)).toEqual(['BUY'])
  })

  it("★빈 칸을 'undefined' 라는 글자로 만들지 않는다★", () => {
    expect(filterTimelineItems([{ type: 'X' }], 'undefined')).toEqual([])
  })

  it('안내문은 폰 원문 그대로다 — 이 회차가 새 문장을 짓지 않았다', () => {
    const mobile = readFileSync(MOBILE_LIB, 'utf-8')
    expect(TIMELINE_SEARCH_PLACEHOLDER).toBe('종목/이벤트 검색 (예: 005930, 매수)')
    expect(mobile).toContain(TIMELINE_SEARCH_PLACEHOLDER)
  })
})

describe('배선 — 판정만 맞고 화면이 종전처럼 안 거르는 것을 막는다', () => {
  const panel = readFileSync(PANEL, 'utf-8')

  it('★`noMatch` 갈래가 이제 닿는다★ 종전에는 빈 문자열을 넘겨 죽은 판정이었다', () => {
    // 고치기 전: `visible: st.items.length, searchQuery: ''` — 받은 줄과 그릴 줄이 늘
    // 같아 `noMatch` 로 갈 길이 없었다.
    expect(panel).not.toContain("searchQuery: ''")
    expect(panel).toContain('visible: shown.length')
    expect(panel).toContain('searchQuery: query')
  })

  it('표는 거른 목록을 그린다 — 검색칸이 렌더에 실제로 닿는다', () => {
    expect(panel).toContain('const shown = filterTimelineItems(st.items, query)')
    expect(panel).toContain('{shown.map((it, i) => (')
    expect(panel).not.toContain('{st.items.map((it, i) => (')
  })

  it('검색칸이 실제로 서고 안내문은 한 벌에서 온다(글자를 또 적지 않았다)', () => {
    expect(panel).toContain('placeholder={TIMELINE_SEARCH_PLACEHOLDER}')
    expect(panel).toContain('setQuery(e.target.value)')
    expect(panel).toContain("aria-label=\"검색어 지우기\"")
  })

  it('★거른 뒤의 수가 프레임까지 간다★ 안 그리면 「검색 결과 없음」이 0픽셀이다', () => {
    // 프레임은 `state.items.length === 0` 으로 빈 상태를 가르고 그 수로 「N건을 보고
    // 있습니다」를 적는다 — 거르기 전 목록을 넘기면 ⓐ 표만 비고 문장이 안 뜨고
    // ⓑ 두 줄 그려 놓고 50건이라고 적는다(§178).
    expect(panel).toContain('state={{ ...st, items: shown }}')
  })

  it('★[더보기] 는 검색 중에도 남는다★ 서버가 더 있다고 한 것은 검색어와 무관한 사실이다', () => {
    // `hasMore` 를 거른 수로 덮어쓰지 않았는지 — 덮어쓰면 첫 50건에 없는 종목을
    // 찾는 고객이 다음 쪽을 받을 길이 사라진다.
    expect(panel).not.toContain('hasMore: shown.length')
  })

  it('★검색은 서버에 다시 묻지 않는다★ `load` 의 의존성에 검색어가 없다', () => {
    // 들어 있으면 한 글자마다 조회가 나가고, 화면이 비워졌다가 다시 채워진다.
    // ★자산군 칩·[구분] 셀렉트는 반대다★ 둘은 서버에 다시 물어야 하므로 의존성에
    //   **있어야** 한다(아래 두 describe 가 그 쪽을 잰다).
    // ★기대값을 바꿨다(2026-09-30 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵉᵛᵖʳᵉˢ) — 시험을 지우지 않았다★
    //   `eventFilter` 가 더해졌다. 검색어가 안 들어 있는 것이 이 시험의 몫이고,
    //   그것은 아래 두 줄이 그대로 못 박는다.
    expect(panel).toContain('}, [days, assetFilter, eventFilter, loggedIn])')
    expect(panel).not.toContain('}, [days, query')
    expect(panel).not.toContain('query, loggedIn])')
  })
})

/**
 * 자산군 칩 여섯 — 조각 ᵈʳᵛ-ᵗˡⁱⁿᵉ² ⑶ⁱⁱ (2026-09-27).
 *
 * ★고치기 전에 있던 것★ 칩은 폰 화면에만 있었고, PC 타임라인 탭은 기간 셋과 검색칸뿐이라
 * 코인과 국내주식을 같이 돌리는 고객이 **국내주식 체결만** 보는 길이 0곳이었다.
 *
 * ★이 시험이 잡는 두 가지★ ⑴ 칩을 손에 든 50건 위에서 거르면 「국내주식 3건」이라 적고도
 * 90일 안에 40건이 있는 회가 생긴다(§178) — 그래서 **서버에 다시 묻는지**를 잰다.
 * ⑵ 깃발·기호만 그려 두면 그게 무엇인지 알 길이 0곳이다 — 읽는 이름이 붙는지 잰다.
 */
describe('자산군 칩 — 두 기기가 같은 표를 쓰고, PC 는 서버에 다시 묻는다', () => {
  const panel = readFileSync(PANEL, 'utf-8')
  const backend = readFileSync(BACKEND, 'utf-8')
  const mobileLib = readFileSync(MOBILE_LIB, 'utf-8')
  const mobileScreen = readFileSync(MOBILE_SCREEN, 'utf-8')

  it('칩 여섯의 id 와 글자는 폰이 쓰던 그대로다(새로 짓지 않았다)', () => {
    expect(TIMELINE_ASSET_FILTERS.map((f) => f.id)).toEqual(
      ['all', 'stock', 'us_stock', 'crypto', 'spot', 'futures', 'kr_futures', 'kr_options'],
    )
    // ★뒤 둘의 글자도 새로 짓지 않았다★ 인스턴스 탭줄이 **그 두 자산군에** 쓰는 기호다
    //   (`components/trading/InstanceTabBar.tsx` `ASSET_ICON`).
    expect(TIMELINE_ASSET_FILTERS.map((f) => f.label)).toEqual(
      ['전체', '🇰🇷', '🇺🇸', '🪙', '₿', '⚡', '📊', '📈'],
    )
  })

  it('★라우트 pattern 밖의 값을 서버로 보내지 않는다★ 보내면 422 라 화면이 빈다', () => {
    expect(timelineAssetParam('all')).toBeUndefined()
    expect(timelineAssetParam('')).toBeUndefined()
    expect(timelineAssetParam(null)).toBeUndefined()
    expect(timelineAssetParam(' ')).toBeUndefined()
    // ★국내 선물·옵션은 이제 라우트 pattern «안» 이다(조각 ᵈʳᵛ-ᵗˡⁱⁿᵃᶜ⁷)★ 그 두 값은
    //   타임라인에 실제로 쌓이는데 여기서 걸러 버리던 동안 그 고객은 좁힐 길이 0곳이었다.
    expect(timelineAssetParam('kr_futures')).toBe('kr_futures')
    expect(timelineAssetParam('kr_options')).toBe('kr_options')
    // 표 밖의 값은 여전히 안 보낸다 — 보내면 422 라 화면이 빈다.
    expect(timelineAssetParam('bond_kr')).toBeUndefined()
    expect(timelineAssetParam('stock')).toBe('stock')
    expect(timelineAssetParam('futures')).toBe('futures')
  })

  it('★PC 는 서버에 다시 묻는다★ 손에 든 목록 위에서 거르면 건수를 틀리게 센다(§178)', () => {
    expect(panel).toContain('asset_class: timelineAssetParam(assetFilter),')
    // ★기대값을 바꿨다(조각 ᵈʳᵛ-ᵗˡⁱⁿᵉᵛᵖʳᵉˢ) — 시험을 지우지 않았다★ `eventFilter` 가 더해졌다.
    expect(panel).toContain('}, [days, assetFilter, eventFilter, loggedIn])')
    // 쿼리에 실려 나가는지 — 클라이언트가 칸을 안 실으면 칩이 아무 일도 안 한다.
    expect(backend).toContain("q.set('asset_class', params.asset_class)")
    expect(backend).toContain('asset_class?: string')
  })

  it('칩이 실제로 서고, 표·글자를 화면이 또 적지 않는다', () => {
    // ★기대값을 바꿨다(2026-09-30 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵃᶜᵖʳᵉˢ) — 시험을 지우지 않았다★
    //   화면은 이제 표를 직접 돌리지 않고 `timelineAssetFilters` 가 고른 것만 돌린다
    //   (여섯을 통째로 세우면 코인만 돌리는 고객에게 반드시 0건인 칩이 생긴다).
    //   ★표·글자가 여전히 그 표 한 벌이라는 것은 아래 두 줄이 그대로 잰다.★
    expect(panel).toContain('assetChips.map((f) => {')
    expect(panel).toContain('setAssetFilter(f.id)')
    // 화면이 표를 베껴 적으면 두 기기가 갈라진다 — 깃발 literal 이 없어야 한다.
    expect(panel).not.toContain("label: '🇰🇷'")
  })

  it('★깃발만 그려 두지 않는다★ 읽는 이름은 PC 자산군 한 벌이 정한다', () => {
    expect(panel).toContain('marketAssetLabel(f.id)')
    expect(panel).toContain('aria-label={name}')
    expect(panel).toContain('aria-pressed={assetFilter === f.id}')
    // 이름을 이 화면이 지으면 자산군 표기가 또 갈라진다.
    expect(panel).not.toContain("'국내주식'")
  })

  it('폰도 같은 한 벌을 쓴다 — 제 손으로 적던 표를 지웠다', () => {
    expect(mobileLib).toContain('export const TIMELINE_ASSET_FILTERS')
    // ★기대값을 바꿨다(2026-09-30 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵃᶜᵖʳᵉˢ¹) — 시험을 지우지 않았다★
    //   폰 화면도 PC 와 같이 표를 직접 안 돌리고 `timelineAssetFilters` 가 고른 것만
    //   돌린다. 표·글자가 여전히 그 표 한 벌이라는 것은 아래 `not.toContain` 이 잰다.
    expect(mobileScreen).toContain('assetChips.map((f) => (')
    expect(mobileScreen).toContain('asset_class: timelineAssetParam(assetFilter),')
    // 고치기 전 폰 화면이 갖고 있던 표와 삼항 — 되살아나면 두 기기가 갈라진다.
    expect(mobileScreen).not.toContain('const ASSET_FILTERS')
    expect(mobileScreen).not.toContain("assetFilter === 'all' ? undefined : assetFilter")
  })
})

describe('상세 모달 — 폰에만 있던 마지막 손잡이를 PC 에도 세웠다(조각 ᵈʳᵛ-ᵗˡⁱⁿᵉ² ⑶ⁱⁱⁱ)', () => {
  const panel = readFileSync(PANEL, 'utf-8')
  const mobileLib = readFileSync(MOBILE_LIB, 'utf-8')
  const mobileScreen = readFileSync(MOBILE_SCREEN, 'utf-8')

  const full = {
    ts: '2026-09-25T00:05:07Z', type: 'BUY', symbol: '005930', asset_class: 'stock',
    instance_id: 12, title: '005930 매수 10주', subtitle: '체결 71,200원',
  }

  it('폰 원문 그대로의 칸 이름·순서다 — 여섯 줄', () => {
    expect(timelineDetailRows(full, '2026-09-25 09:05:07 KST').map((r) => r.label)).toEqual(
      ['시간', '요약', '종목', '자산군', '인스턴스 ID', '이벤트 타입'],
    )
    expect(TIMELINE_DETAIL_RAW_LABEL).toBe('원본 데이터')
  })

  it('★시각 글자는 화면이 넘긴 그대로다★ 여기서 한 꼴로 못 박으면 표와 어긋난다', () => {
    const rows = timelineDetailRows(full, '2026-09-25 09:05:07 KST')
    expect(rows[0]).toEqual({ label: '시간', value: '2026-09-25 09:05:07 KST' })
  })

  it('★빈 칸은 줄을 만들지 않는다★ 「요약」 자리에 빈 값을 세우지 않는다', () => {
    const bare = { ...full, subtitle: '', symbol: '', asset_class: null, instance_id: null }
    expect(timelineDetailRows(bare, '-').map((r) => r.label)).toEqual(['시간', '이벤트 타입'])
  })

  it('인스턴스 0 번은 «없음» 이 아니다 — `!= null` 로 가른다', () => {
    const zero = { ...full, instance_id: 0 }
    expect(timelineDetailRows(zero, '-').find((r) => r.label === '인스턴스 ID')?.value).toBe('0')
  })

  it('PC 표의 줄이 실제로 눌리고, 마우스 없이도 열린다', () => {
    expect(panel).toContain('onClick={() => setSelectedItem(it)}')
    expect(panel).toContain('tabIndex={0}')
    expect(panel).toContain("if (e.key === 'Enter' || e.key === ' ')")
  })

  it('모달이 서랍 위에 뜨고(fixed · 서랍보다 높은 층) 줄 표를 화면이 또 적지 않는다', () => {
    expect(panel).toContain("className=\"fixed inset-0 z-[60] flex items-center justify-center")
    expect(panel).toContain('aria-modal="true"')
    expect(panel).toContain('timelineDetailRows(selectedItem, fmtTime(selectedItem.ts))')
    // 칸 이름을 이 화면이 지으면 두 기기가 갈라진다.
    expect(panel).not.toContain("'인스턴스 ID'")
  })

  it('★모달 시각은 표·옆 두 탭과 같은 KST 한 벌이다★ 같은 줄을 두 번 다르게 말하지 않는다', () => {
    expect(panel).toContain('fmtTime(selectedItem.ts)')
    // 서버 원문을 그대로 박으면 표에는 KST, 모달에는 UTC 가 서서 고객이 두 시각을 읽는다.
    expect(panel).not.toContain("selectedItem.ts ?? '-'")
  })

  it('★서버에 다시 묻지 않는다★ 줄을 누를 때 조회가 나가면 목록이 비워졌다 다시 찬다', () => {
    expect(panel.match(/fetchMyTimeline\(/g)?.length).toBe(1)
  })

  it('★없는 원본을 빈 상자로 그리지 않는다(§178)★ 서버가 `raw` 를 싣는 갈래는 일부다', () => {
    expect(panel).toContain('selectedItem.raw !== undefined && selectedItem.raw !== null')
  })

  it('★프레임을 건드리지 않았다★ 접속 기록·매매 로그 탭의 줄은 0줄 바뀐다', () => {
    expect(panel).not.toContain('onRowClick')
    // 줄 클릭을 여는 자리는 타임라인 탭 하나뿐이다(state 선언 1 · 줄 1 · 키보드 1 · 닫기 3).
    expect(panel.match(/setSelectedItem\(it\)/g)?.length).toBe(2)
  })

  it('폰도 같은 한 벌을 쓴다 — 제 손으로 적던 조건들을 지웠다', () => {
    expect(mobileLib).toContain('export function timelineDetailRows')
    expect(mobileScreen).toContain("timelineDetailRows(selectedItem, selectedItem.ts ?? '-')")
    expect(mobileScreen).toContain('{TIMELINE_DETAIL_RAW_LABEL}')
    // 고치기 전 폰 화면이 인라인으로 적던 줄들 — 되살아나면 두 기기가 갈라진다.
    expect(mobileScreen).not.toContain('<DetailRow label="인스턴스 ID"')
    expect(mobileScreen).not.toContain('<DetailRow label="이벤트 타입"')
    expect(mobileScreen).not.toContain('<Text style={styles.rawLabel}>원본 데이터</Text>')
  })
})

describe('자산군을 영문 원문으로 내밀지 않는다 (조각 ᵈʳᵛ-ᵗˡᵃᶜ)', () => {
  const panel = readFileSync(PANEL, 'utf-8')
  const mobileLib = readFileSync(MOBILE_LIB, 'utf-8')
  const mobileScreen = readFileSync(MOBILE_SCREEN, 'utf-8')

  const base = {
    ts: '2026-09-25T00:05:07Z', type: 'BUY', symbol: 'TSLA',
    instance_id: 12, title: 'TSLA 매수', subtitle: '',
  }
  const assetRow = (ac: string | null) =>
    timelineDetailRows({ ...base, asset_class: ac }, '-').find((r) => r.label === '자산군')?.value

  it('★고치는 자리★ 상세 모달의 「자산군」 줄이 한국어 이름이다 — 영문 코드가 아니다', () => {
    expect(assetRow('us_stock')).toBe('해외주식')
    expect(assetRow('stock')).toBe('국내주식')
    expect(assetRow('spot')).toBe('코인 현물')
    expect(assetRow('futures')).toBe('코인 선물')
  })

  it('★칩이 고르지 못하는 값도 이름을 갖는다★ PC 에서 만든 국내선물·국내옵션 계좌', () => {
    // 라우트는 다섯 코드만 필터로 받지만(`audit.py:39`), 목록에 실려 오는 값은
    // 감사 meta 원문이라 일곱 코드가 다 올 수 있다.
    expect(assetRow('kr_futures')).toBe('국내 선물')
    expect(assetRow('kr_options')).toBe('국내 옵션')
  })

  it('★표에 없는 값은 지어내지 않는다(§178)★ 원문을 그대로 적는다', () => {
    expect(assetRow('bond_kr')).toBe('bond_kr')
  })

  it('★대소문자가 섞여 와도 이름을 찾는다★ 감사 meta 는 서버 원문이다', () => {
    expect(assetRow('US_STOCK')).toBe('해외주식')
  })

  it('★빈 칸은 종전처럼 줄을 만들지 않는다★ 이름을 붙이려고 없는 줄을 세우지 않는다', () => {
    expect(assetRow(null)).toBeUndefined()
    expect(assetRow('')).toBeUndefined()
    expect(assetRow('   ')).toBeUndefined()
  })

  it('PC 표의 「자산군」 칸도 같은 한 벌을 쓴다 — 칩과 표가 한 말을 한다', () => {
    expect(panel).toContain('{marketAssetLabel(it.asset_class)}')
    // 종전 배선이 되살아나면 표에 영문이 다시 선다.
    expect(panel).not.toContain("{it.asset_class || '-'}")
  })

  it('폰도 같이 고쳤다 — 한쪽만 고치면 두 기기가 같은 줄을 다르게 부른다', () => {
    expect(mobileLib).toContain('const assetName = assetClassLabel(item.asset_class)')
    expect(mobileLib).toContain("value: assetName")
    // ★배선이 한 줄 위로 올라갔다(`d4e3bd676` — 알약 두 개를 갈랐다)★ 화면은
    //   `assetClassLabel` 을 알약 안에서 부르지 않고 줄 맨 위에서 한 번 불러
    //   `assetName` 으로 쓴다(`app/timeline.tsx:202`) — 그 이름이 알약을 세울지
    //   말지도 정하기 때문이다. 즉 «한 벌을 쓰는가» 는 그대로이고 부르는 자리만
    //   옮겼다. 글자 그대로 찾으면 그 이사에 시험이 빨개진다.
    expect(mobileScreen).toContain('const assetName = assetClassLabel(item.asset_class)')
    expect(mobileScreen).toContain('{assetName}</Text>')
    // 종전 배선이 되살아나면 폰 알약에 영문이 다시 선다.
    expect(mobileScreen).not.toContain('{item.asset_class}</Text>')
  })
})

describe('줄 갈래 — 매수정지가 두 기기에서 회색으로 떨어졌다 (조각 ᵈʳᵛ-ʳᶜʸᶜ¹ ⓞ³)', () => {
  it('★고치기 전에 있던 것★ 백엔드가 내보내는 새 유형 둘이 «모르는 유형» 으로 떨어졌다', () => {
    // `audit_service._event_title` 이 「매수정지」·「매수정지 해제」로 이름은 지어 주는데
    // 색은 아무도 안 정해, 가입·AI 질문 같은 잡다한 회색 줄과 한 덩이로 섞였다.
    expect(timelineTypeTone('STRATEGY_BUY_HALT')).not.toBe('none')
    expect(timelineTypeTone('STRATEGY_BUY_RESUME')).not.toBe('none')
  })

  it('멈춤·재개 갈래에 함께 둔다 — 끄는 쪽은 경고색, 다시 여는 쪽은 확정색', () => {
    expect(timelineTypeCls('STRATEGY_BUY_HALT')).toBe(timelineTypeCls('STRATEGY_PAUSE'))
    expect(timelineTypeCls('STRATEGY_BUY_RESUME')).toBe(timelineTypeCls('STRATEGY_RESUME'))
    expect(timelineTypeCls('STRATEGY_BUY_HALT')).toBe('text-warn')
    expect(timelineTypeCls('STRATEGY_BUY_RESUME')).toBe('text-success')
  })

  it('★매수 체결 줄과 같은 색이 되지 않는다★ 매수정지는 매수가 아니다', () => {
    expect(timelineTypeCls('STRATEGY_BUY_HALT')).not.toBe(timelineTypeCls('BUY'))
    expect(timelineTypeCls('STRATEGY_BUY_RESUME')).not.toBe(timelineTypeCls('BUY'))
  })

  it('갈래 이름은 일시정지와 갈라 둔다 — 뒷 회차가 한쪽만 바꿀 수 있다', () => {
    expect(timelineTypeTone('STRATEGY_BUY_HALT')).toBe('stopBuy')
    expect(timelineTypeTone('STRATEGY_PAUSE')).toBe('stop')
    expect(timelineTypeTone('STRATEGY_BUY_RESUME')).toBe('resumeBuy')
    expect(timelineTypeTone('STRATEGY_RESUME')).toBe('resume')
  })

  it('★모르는 유형에 갈래를 지어내지 않는다★', () => {
    expect(timelineTypeTone('WHAT_IS_THIS')).toBe('none')
    expect(timelineTypeTone(null)).toBe('none')
    expect(timelineTypeTone(undefined)).toBe('none')
  })
})

/* ── 기간 칩 「오늘」(조각 ᵈʳᵛ-ᵃᶜˡᵈᵃʸˢ² · 2026-09-28) ────────────────────────────
   ★고치기 전에 있던 것★ 같은 서랍의 세 탭 중 [📈 매매일지](`TRADE_DAYS_OPTIONS`)와
   [🔐 접속 기록](`ACCESS_DAYS_OPTIONS`)은 `[1,7,30,90]` 인데 [🕒 타임라인]만
   `[7,30,90]` 이었다 — 「오늘 내 전략이 뭘 했나」를 보는 자리가 **두 기기 다 0곳**.
   목록이 세 곳(PC 로컬 상수 · 폰 타입 · 폰 인라인 배열)에 흩어져 있던 것이 원인이라
   한 벌로 묶고 그 한 벌을 여기서 못 박는다. */
describe('타임라인 기간 칩 — 「오늘」', () => {
  it('★세 탭이 같은 넷을 준다★ 이웃 두 탭과 같은 목록이다', () => {
    expect([...TIMELINE_DAYS_OPTIONS]).toEqual([1, 7, 30, 90])
  })

  it('★라우트가 그 하한을 정말 받는다★ `1` 을 보내 422 가 되면 화면은 그냥 빈다', () => {
    const py = readFileSync(AUDIT_ROUTE, 'utf-8')
    const sig = py.slice(py.indexOf('def my_timeline'))
    // `days: int = Query(7, ge=1, le=90)` — 하한이 1 이어야 「오늘」이 통한다
    const m = sig.match(/days:\s*int\s*=\s*Query\(\s*\d+\s*,\s*ge=(\d+)\s*,\s*le=(\d+)/)
    expect(m).not.toBeNull()
    const lo = Number(m![1]), hi = Number(m![2])
    for (const d of TIMELINE_DAYS_OPTIONS) {
      expect(d).toBeGreaterThanOrEqual(lo)
      expect(d).toBeLessThanOrEqual(hi)
    }
  })

  it('★PC 가 그 한 벌로 칩을 그린다★ 제 손으로 적은 목록이 남아 있으면 갈라진다', () => {
    const src = readFileSync(PANEL, 'utf-8')
    expect(src).toContain('TIMELINE_DAYS_OPTIONS.map((d) => (')
    // 타임라인 탭이 쓰던 로컬 상수는 사라졌다(이름째 없어야 뒷 회차가 되살리지 않는다)
    expect(src).not.toMatch(/^const DAYS_OPTIONS\s*=/m)
  })

  it('★폰도 같은 한 벌로 그린다★ 인라인 `[7, 30, 90]` 이 남아 있으면 폰만 「오늘」이 없다', () => {
    const src = readFileSync(MOBILE_SCREEN, 'utf-8')
    expect(src).toContain('TIMELINE_DAYS_OPTIONS')
    expect(src).not.toContain('[7, 30, 90] as DaysOpt[]')
  })

  it('폰 사본이 같은 목록을 갖는다 — `check_qty_text_parity.py` 와 같은 자리를 잰다', () => {
    const src = readFileSync(MOBILE_LIB, 'utf-8')
    expect(src).toContain('export const TIMELINE_DAYS_OPTIONS = [1, 7, 30, 90] as const')
  })

  it('★「오늘」에 0건인 회의 문장이 지킬 수 있는 말이다★ 없는 말을 짓지 않는다(§178)', () => {
    const f = timelineEmptyFacts(1, '')
    expect(f.title).toBe('최근 1일간 이벤트가 없습니다')
    // 「기간을 늘려보세요」는 1일 위에 7·30·90 이 실제로 있어야 지킬 수 있는 말이다
    expect(TIMELINE_DAYS_OPTIONS.filter((d) => d > 1).length).toBeGreaterThan(0)
  })
})

/**
 * ★칩은 «내 기록에 있는 갈래» 만 선다★ (2026-09-30 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵃᶜᵖʳᵉˢ)
 *
 * 고치기 전에는 화면이 `TIMELINE_ASSET_FILTERS` 여섯을 통째로 박아 세웠고, 코인만
 * 돌리는 고객은 🇰🇷·🇺🇸·⚡ 를 누를 때마다 반드시 0건이었다.
 */
describe('타임라인 자산군 칩 — 있는 갈래만 세운다', () => {
  it('★코인만 돌리는 고객은 [전체]+🪙 둘뿐이다★ 반드시 0건인 칩이 사라진다', () => {
    const opts = timelineAssetFilters(['crypto'])
    expect(opts.map((o) => o.id)).toEqual(['all', 'crypto'])
  })

  it('차례는 서버가 아니라 표가 정한다 — 가나다순으로 와도 표 차례로 선다', () => {
    // 서버는 `sorted()` 로 준다: crypto < futures < stock < us_stock
    const opts = timelineAssetFilters(['us_stock', 'crypto', 'stock', 'futures'])
    expect(opts.map((o) => o.id)).toEqual(['all', 'stock', 'us_stock', 'crypto', 'futures'])
  })

  it('★«모른다» 를 «없다» 로 읽지 않는다(§178)★ 옛 백엔드면 여섯을 종전과 같게 세운다', () => {
    expect(timelineAssetFilters(undefined)).toEqual([...TIMELINE_ASSET_FILTERS])
  })

  it('★빈 배열은 «모른다» 와 다르다★ 한 건도 없다고 말해 준 회는 [전체] 하나뿐이다', () => {
    expect(timelineAssetFilters([]).map((o) => o.id)).toEqual(['all'])
  })

  it('★고른 칩은 반드시 남긴다★ 기간을 줄여 그 갈래가 빠져도 되돌아갈 길이 있다', () => {
    // 30일에 🪙 를 누른 뒤 1일로 줄이면 서버 목록에 crypto 가 없을 수 있다.
    const opts = timelineAssetFilters(['stock'], 'crypto')
    expect(opts.map((o) => o.id)).toEqual(['all', 'stock', 'crypto'])
  })

  it('표 밖의 값으로는 칩을 세우지 않는다 — 누르면 필터가 안 걸려 거짓이 된다(§178)', () => {
    // ★`kr_futures` 는 조각 ᵈʳᵛ-ᵗˡⁱⁿᵃᶜ⁷ 이후 표 «안» 이다 — 이제 칩이 서고 서버로 나간다★
    expect(timelineAssetParam('kr_futures')).toBe('kr_futures')
    expect(timelineAssetFilters(['crypto', 'kr_futures']).map((o) => o.id))
      .toEqual(['all', 'crypto', 'kr_futures'])
    // 표 밖의 값은 **여전히** 안 세운다(누르면 필터가 안 걸려 거짓이 된다).
    expect(timelineAssetParam('bond_kr')).toBeUndefined()
    expect(timelineAssetFilters(['crypto', 'bond_kr']).map((o) => o.id)).toEqual(['all', 'crypto'])
  })

  it('세운 칩은 전부 서버로 나가는 값이다 — 「좁힌 줄 알았는데 전체」가 0건이다', () => {
    for (const o of timelineAssetFilters(
      ['stock', 'us_stock', 'crypto', 'spot', 'futures', 'kr_futures', 'kr_options'],
    )) {
      if (o.id === 'all') continue
      expect(timelineAssetParam(o.id)).toBe(o.id)
    }
  })

  // ── 국내 선물·옵션 고객(2026-09-30 · 조각 ᵈʳᵛ-ᵗˡⁱⁿᵃᶜ⁷) ─────────────────────────
  // ★고치기 전에 있던 것(소스로 셌다 · 추측 0건)★ 표가 여섯이고 라우트 pattern 이
  // 다섯이라, `kr_futures`·`kr_options` 는 칩이 서지도 않고 서버로 나가지도 않았다.
  // 그런데 그 두 값은 타임라인에 **실제로 쌓인다**(`scheduled_register` 의
  // `metadata.asset_class` · `record_audit` 여섯 호출부의 `s.asset_class` — 둘 다
  // pattern 이 일곱이다). 국내 선물·옵션만 돌리는 고객은 제 기록을 좁힐 칩이 0개였다.

  it('★국내 선물만 돌리는 고객에게 그 칩이 선다 — 여태 0개였다★', () => {
    const opts = timelineAssetFilters(['kr_futures'])
    expect(opts.map((o) => o.id)).toEqual(['all', 'kr_futures'])
    // 좁힐 것이 하나뿐이면 줄 자체를 안 그린다 — 이웃 [접속] 탭과 같은 판정이다.
    expect(timelineAssetChipsVisible(opts)).toBe(false)
  })

  it('국내주식과 국내 선물·옵션을 같이 돌리면 셋이 서고 줄이 뜬다', () => {
    const opts = timelineAssetFilters(['kr_options', 'stock', 'kr_futures'])
    // 차례는 서버가 준 순서가 아니라 표가 정한다.
    expect(opts.map((o) => o.id)).toEqual(['all', 'stock', 'kr_futures', 'kr_options'])
    expect(timelineAssetChipsVisible(opts)).toBe(true)
  })

  it('★그 칩을 누르면 서버로 «나간다»★ 안 나가면 좁힌 줄 알고 전체를 읽는다(§178)', () => {
    for (const id of ['kr_futures', 'kr_options']) {
      expect(timelineAssetParam(id)).toBe(id)
    }
  })

  it('★옛 백엔드(`asset_classes` 를 안 주는 회)에서는 여덟을 그대로 세운다★', () => {
    // 「모른다(undefined)」를 「없다」로 읽지 않는다 — 폰은 옛 서버에 붙는 회가 많다.
    expect(timelineAssetFilters(undefined).map((o) => o.id))
      .toEqual(TIMELINE_ASSET_FILTERS.map((f) => f.id))
    expect(timelineAssetFilters(undefined)).toHaveLength(8)
  })


  it('★줄을 그릴지는 이웃 [접속] 탭과 같은 함수가 든다★ 좁힐 것이 하나뿐이면 안 그린다', () => {
    expect(timelineAssetChipsVisible(timelineAssetFilters(['crypto']))).toBe(false)
    expect(timelineAssetChipsVisible(timelineAssetFilters([]))).toBe(false)
    expect(timelineAssetChipsVisible(timelineAssetFilters(['crypto', 'stock']))).toBe(true)
    expect(timelineAssetChipsVisible(timelineAssetFilters(undefined))).toBe(true)
  })

  it('★좁혀 둔 회에는 반드시 그린다★ 칩 하나만 남아도 [전체] 로 되돌아갈 길이 있어야 한다', () => {
    const opts = timelineAssetFilters(['crypto'], 'crypto')
    expect(timelineAssetChipsVisible(opts, 'crypto')).toBe(true)
  })

  it("`'all'` 은 «좁히지 않았다» 다 — 접속 탭의 빈 문자열과 같은 뜻으로 넘긴다", () => {
    // 여기서 갈리면 전체를 보는 고객에게 칩 하나짜리 줄이 뜬다.
    expect(timelineAssetChipsVisible(timelineAssetFilters(['crypto']), 'all')).toBe(false)
  })

  it('★화면이 실제로 그 한 벌을 쓴다(배선)★ 표를 직접 돌리면 칩이 다시 여섯이 된다', () => {
    const src = readFileSync(PANEL, 'utf-8')
    expect(src).toContain('timelineAssetFilters(assetPresent, assetFilter)')
    expect(src).toContain('assetChipsVisible && assetChips.map((f) => {')
    // 종전 꼴이 남아 있으면 안 된다 — 남아 있으면 고침이 닿지 않은 것이다.
    expect(src).not.toContain('TIMELINE_ASSET_FILTERS.map((f) => {')
  })

  it('★서버가 안 준 회를 «없다» 로 만들지 않는다(배선)★ `?? []` 가 있으면 칩이 사라진다', () => {
    const api = readFileSync(join(__dirname, '../api/backend.ts'), 'utf-8')
    expect(api).toContain('asset_classes?: string[]')
    expect(api).toContain('asset_classes: Array.isArray(r?.asset_classes)')
    expect(api).not.toContain('asset_classes: r?.asset_classes ?? []')
  })

  it('★[더 보기] 가 칩 줄을 움직이지 않는다★ 첫 쪽에서만 담는다', () => {
    const src = readFileSync(PANEL, 'utf-8')
    expect(src).toContain('if (!before) setAssetPresent(resp.asset_classes)')
  })
})

// ── 구분(이벤트)으로 좁히기 ──────────────────────────────────────────────────
// 조각 ᵈʳᵛ-ᵗˡⁱⁿᵉᵛᵖʳᵉˢ — 라우트 `event_types` 를 보내는 화면이 두 기기에 0곳이었다.
describe('타임라인 [구분] 셀렉트', () => {
  it('★이름표는 백엔드가 줄 제목에 쓰는 글자 그대로다(새 어휘 0글자)★', () => {
    // `audit_service._action_label` · `_event_title` 의 표와 갈리면 같은 줄이 두 이름으로 불린다.
    expect(timelineEventLabel('BUY')).toBe('매수')
    expect(timelineEventLabel('CANCEL')).toBe('주문 취소')
    expect(timelineEventLabel('STRATEGY_BUY_HALT')).toBe('매수정지')
    expect(timelineEventLabel('STRATEGY_BUY_RESUME')).toBe('매수정지 해제')
    expect(timelineEventLabel('scheduled_register')).toBe('예약매매 등록')
    expect(timelineEventLabel('INSTANCE_RESUME_STRATEGIES')).toBe('예약매매 일괄 재개')
    expect(timelineEventLabel('ai_copilot_call')).toBe('AI 코파일럿 질문')
  })

  it('★모르는 유형은 원문 그대로다 — 지어내지 않는다(§178)★', () => {
    expect(timelineEventLabel('SOMETHING_NEW')).toBe('SOMETHING_NEW')
    expect(timelineEventLabel('')).toBe('-')
  })

  // ★영문 내부 이름이 고객 기록에 그대로 섰던 자리(2026-10-02)★
  //   백엔드 `log_order_audit` 을 부르는 자리는 둘이고 그 둘이 적는 `action` 은 넷인데
  //   (`_audit_real_order` → BUY/SELL/CANCEL · `futures_strategy.py:116` → 이 넷째)
  //   백엔드 `_action_label` 도 이 표도 넷째가 없어 원문이 그대로 나갔다.
  //   실파일로 셌다 :: `logs/audit/*.jsonl` 4,889줄 중 **27줄**이 이 action 이다.
  it('★선물 실거래 사전동의가 한글 이름을 가진다★ 백엔드 표와 글자가 같아야 한다', () => {
    expect(timelineEventLabel('FUTURES_STRATEGY_LIVE_CONSENT')).toBe('선물 실거래 사전동의')
  })

  it('★[구분] 표에도 그 갈래가 선다★ 이름표만 있고 표에 없으면 고를 수가 없다', () => {
    expect(TIMELINE_EVENT_FILTERS.map((f) => f.value)).toContain('FUTURES_STRATEGY_LIVE_CONSENT')
  })

  // ★백엔드가 적기 시작했는데 이 표만 모르던 자리(2026-10-02 · 조각 ᵈʳᵛ-ᵇᵏᵗˡᵃᵇᵉˡ)★
  //   `services/backtest_usage.record_backtest_run` 이 2026-09-30 부터 `backtest_run` 을
  //   실제로 적는다(부르는 자리 셋 — `backtest_engine.py:356`·`:439`·`crypto_backtest.py:538`).
  //   백엔드 `_event_title` 에는 「백테스트 실행」이 있는데 이 표에는 없어, 백테스트를 한 번
  //   이라도 돌린 고객의 [구분] 칸에 ★`backtest_run`★ 이라는 영문 원문이 섰다.
  it('★백테스트 실행이 한글 이름을 가진다★ 백엔드 표와 글자가 같아야 한다', () => {
    expect(timelineEventLabel('backtest_run')).toBe('백테스트 실행')
    expect(TIMELINE_EVENT_FILTERS.map((f) => f.value)).toContain('backtest_run')
  })

  it('★그 고객의 [구분] 칸에 영문이 0건이다★ 서버가 그 갈래만 말해 준 회', () => {
    const opts = timelineEventFilters(['backtest_run'])
    expect(opts.map((o) => o.value)).toEqual(['', 'backtest_run'])
    expect(opts.map((o) => o.label)).toEqual(['구분 전체', '백테스트 실행'])
  })

  it('표의 첫 갈래는 [구분 전체] 이고 값이 빈 문자열이다 — 이웃 [매매] 탭 원문이다', () => {
    expect(TIMELINE_EVENT_FILTERS[0]).toEqual({ value: '', label: '구분 전체' })
  })

  it('★표의 모든 갈래에 이름표가 있다★ 표와 이름표 함수가 갈리면 셀렉트에 영문이 뜬다', () => {
    for (const f of TIMELINE_EVENT_FILTERS) {
      if (!f.value) continue
      expect(timelineEventLabel(f.value)).toBe(f.label)
    }
  })

  it('★«모른다» 를 «없다» 로 읽지 않는다★ 옛 백엔드(`undefined`)면 열여덟을 그대로 세운다', () => {
    expect(timelineEventFilters(undefined)).toEqual([...TIMELINE_EVENT_FILTERS])
  })

  it('★서버가 「한 건도 없다」고 말해 준 회(`[]`)는 [구분 전체] 하나뿐이다★', () => {
    expect(timelineEventFilters([])).toEqual([TIMELINE_EVENT_FILTERS[0]])
  })

  it('★내 기록에 있는 것만 세운다★ 수동 주문만 낸 고객에게 열넷이 0건이던 자리다', () => {
    const opts = timelineEventFilters(['SELL', 'BUY'])
    expect(opts.map((o) => o.value)).toEqual(['', 'BUY', 'SELL'])
  })

  it('★차례는 서버가 아니라 이 표가 쥔다★ 서버는 가나다순으로만 준다', () => {
    // 서버가 준 차례(가나다)는 `BUY · STRATEGY_PAUSE · scheduled_register` 다.
    const opts = timelineEventFilters(['scheduled_register', 'STRATEGY_PAUSE', 'BUY'])
    expect(opts.map((o) => o.value)).toEqual(['', 'BUY', 'STRATEGY_PAUSE', 'scheduled_register'])
  })

  it('★고른 갈래는 반드시 남긴다★ 기간을 줄여 목록에서 빠져도 되돌아갈 길이 있어야 한다', () => {
    const opts = timelineEventFilters(['BUY'], 'STRATEGY_BUY_HALT')
    expect(opts.map((o) => o.value)).toEqual(['', 'BUY', 'STRATEGY_BUY_HALT'])
  })

  it('★표 밖의 값도 세운다 — 자산군 칩과 여기만 다르다★ `event_types` 에는 pattern 이 없다', () => {
    const opts = timelineEventFilters(['BUY', 'brand_new_type'])
    expect(opts.map((o) => o.value)).toEqual(['', 'BUY', 'brand_new_type'])
    // 이름표는 원문 그대로다(지어내지 않는다).
    expect(opts[2].label).toBe('brand_new_type')
  })

  it('★칸을 그릴지는 자산군 칩과 같은 함수가 든다★ 좁힐 것이 하나뿐이면 안 그린다', () => {
    expect(timelineEventSelectVisible(timelineEventFilters(['BUY']))).toBe(false)
    expect(timelineEventSelectVisible(timelineEventFilters([]))).toBe(false)
    expect(timelineEventSelectVisible(timelineEventFilters(['BUY', 'SELL']))).toBe(true)
    expect(timelineEventSelectVisible(timelineEventFilters(undefined))).toBe(true)
  })

  it('★좁혀 둔 회에는 반드시 그린다★ 갈래 하나만 남아도 [구분 전체] 로 되돌아가야 한다', () => {
    const opts = timelineEventFilters(['BUY'], 'BUY')
    expect(timelineEventSelectVisible(opts, 'BUY')).toBe(true)
  })

  it('★전체는 안 보낸다★ 빈 값을 실으면 서버가 빈 문자열 하나로 쪼개 모든 줄이 걸러진다', () => {
    expect(timelineEventParam('')).toBeUndefined()
    expect(timelineEventParam(null)).toBeUndefined()
    expect(timelineEventParam('   ')).toBeUndefined()
  })

  it('★표 밖의 값도 그대로 보낸다 — 라우트가 pattern 으로 막지 않는다★', () => {
    expect(timelineEventParam('BUY')).toBe('BUY')
    expect(timelineEventParam(' brand_new_type ')).toBe('brand_new_type')
  })

  it('★화면이 실제로 그 한 벌을 쓴다(배선)★ 표를 직접 돌리면 열여덟이 통째로 선다', () => {
    const src = readFileSync(PANEL, 'utf-8')
    expect(src).toContain('timelineEventFilters(eventPresent, eventFilter)')
    expect(src).toContain('timelineEventSelectVisible(eventOptions, eventFilter)')
    expect(src).toContain('{eventSelectVisible && (')
    expect(src).not.toContain('TIMELINE_EVENT_FILTERS.map((f)')
  })

  it('★고른 갈래를 서버로 보낸다(배선)★ 손에 든 쪽 위에서 거르면 다음 쪽이 거짓이 된다', () => {
    const src = readFileSync(PANEL, 'utf-8')
    expect(src).toContain('event_types: timelineEventParam(eventFilter)')
    // 서버에 다시 묻지 않으면 고른 갈래가 첫 쪽에만 걸린다.
    expect(src).toContain('}, [days, assetFilter, eventFilter, loggedIn])')
  })

  it('★서버가 안 준 회를 «없다» 로 만들지 않는다(배선)★ `?? []` 면 칸이 사라진다', () => {
    const api = readFileSync(join(__dirname, '../api/backend.ts'), 'utf-8')
    expect(api).toContain('events?: string[]')
    expect(api).toContain('events: Array.isArray(r?.events)')
    expect(api).not.toContain('events: r?.events ?? []')
    // 빈 값을 실으면 서버가 모든 줄을 걸러낸다.
    expect(api).toContain("if (params?.event_types) q.set('event_types', params.event_types)")
  })

  it('★[더 보기] 가 칸의 갈래를 움직이지 않는다★ 첫 쪽에서만 담는다', () => {
    const src = readFileSync(PANEL, 'utf-8')
    expect(src).toContain('if (!before) setEventPresent(resp.events)')
  })
})

describe('★상세의 [구분] 도 고르기와 같은 말을 한다★ (조각 ᵈʳᵛ-ᵗˡᵈᵗʸᵖ)', () => {
  it('★PC 상세가 영문 원문을 그대로 적지 않는다★ 되살아나면 고르기와 다시 갈린다', () => {
    const src = readFileSync(PANEL, 'utf-8')
    expect(src).toContain('{timelineEventLabel(selectedItem.type)}')
    // ★원문을 그대로 적는 자리가 돌아오면 여기서 깨진다★
    expect(src).not.toContain('text-slate-500">{selectedItem.type}<')
  })

  it('구분 글자는 고르기와 **한 벌**이다 — 상세가 제 표를 갖지 않는다', () => {
    expect(timelineEventLabel('onboarding_broker_added')).toBe('증권사 연결')
    const opt = TIMELINE_EVENT_FILTERS.find((o) => o.value === 'onboarding_broker_added')
    expect(opt?.label).toBe(timelineEventLabel('onboarding_broker_added'))
  })

  it('★제목 칸은 한 글자도 안 바뀌었다★ 이 조각은 그 아래 한 줄만 고쳤다', () => {
    const src = readFileSync(PANEL, 'utf-8')
    expect(src).toContain("{selectedItem.title || '-'}")
  })

  it('★폰 상세도 같은 한 벌을 부른다★ 한쪽만 고치면 다시 갈린다', () => {
    const mob = readFileSync(MOBILE_SCREEN, 'utf-8')
    expect(mob).toContain('{timelineEventLabel(selectedItem.type)}')
    expect(mob).not.toContain('{selectedItem.type}</Text>')
  })
})
