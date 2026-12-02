// @vitest-environment node
// ↑ 이 시험은 소스 글자와 순수 함수만 센다 — DOM 이 0곳이라 happy-dom 을 띄울 이유가 없다.
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { resolve } from 'path'
import { marketBadgeView, type LocalMarketState } from './marketSessionBadge'

const 평일오전: LocalMarketState = { state: 'regular', label: '장중', color: 'profit' }
const 시간외: LocalMarketState = { state: 'after', label: '시간외', color: 'loss' }
const 마감: LocalMarketState = { state: 'closed', label: '장 마감', color: 'muted' }

describe('marketBadgeView', () => {
  it('평일 공휴일에 장중이라고 적지 않는다 — 이 파일이 생긴 이유', () => {
    const v = marketBadgeView(
      {
        is_open: false,
        label: '휴장 — 삼일절 대체공휴일 (다음 개장 03/03 09:00)',
        schedule: '평일 09:00~15:30 (KST)',
      },
      평일오전,   // PC 시각으로는 '장중' 이다
    )
    expect(v.label).toBe('휴장')
    expect(v.color).toBe('muted')       // 초록 점이 깜빡이지 않는다
    expect(v.title).toContain('삼일절')  // 왜 닫혔는지 툴팁에 남는다
    expect(v.title).toContain('다음 개장 03/03')
  })

  it('휴장일에는 16~18시라도 시간외라고 적지 않는다', () => {
    const v = marketBadgeView(
      { is_open: false, label: '휴장 — 설날 (다음 개장 02/19 09:00)' },
      시간외,
    )
    expect(v.label).toBe('휴장')
  })

  it('열려 있으면 장중이라고 적는다', () => {
    const v = marketBadgeView(
      { is_open: true, label: '정규장', schedule: '평일 09:00~15:30 (KST)', caveat: '단서' },
      평일오전,
    )
    expect(v.label).toBe('장중')
    expect(v.color).toBe('profit')
    expect(v.title).toContain('평일 09:00~15:30 (KST)')
    expect(v.title).toContain('단서')   // 서버가 붙인 단서를 버리지 않는다(§178)
  })

  it('오늘만 시간표가 다르면 배지에 그 사정을 그대로 쓴다(수능일)', () => {
    const v = marketBadgeView(
      { is_open: true, label: '정규장 — 오늘은 수능일이라 16:30 마감' },
      평일오전,
    )
    expect(v.label).toBe('정규장 — 오늘은 수능일이라 16:30 마감')
    expect(v.color).toBe('profit')
  })

  it('개장이 늦는 날 아침에는 개장 전이라고 적는다', () => {
    const v = marketBadgeView(
      { is_open: false, label: '개장 지연 — 수능일이라 오늘은 10:00 개장 (다음 개장 11/18 10:00)' },
      평일오전,   // PC 시각으로는 09:30 도 '장중' 이다
    )
    expect(v.label).toBe('개장 전')
    expect(v.color).toBe('muted')
  })

  it('거래일 마감 뒤 시간외 단일가는 종전대로 남긴다 — 서버 모델에 없는 구간이다', () => {
    const v = marketBadgeView(
      { is_open: false, label: '장 마감 (다음 개장 08/31 09:00)' },
      시간외,
    )
    expect(v.label).toBe('시간외')
    expect(v.color).toBe('loss')
    expect(v.title).toContain('다음 개장')
  })

  it('마감이면 다음 개장 꼬리를 뗀 머리말을 배지에 쓴다', () => {
    const v = marketBadgeView({ is_open: false, label: '장 마감 (다음 개장 08/31 09:00)' }, 마감)
    expect(v.label).toBe('장 마감')
  })

  it('서버 판정을 못 받으면 PC 계산임을 밝힌다 — 조용히 단정하지 않는다', () => {
    const v = marketBadgeView(null, 평일오전)
    expect(v.label).toBe('장중')          // 지우지 않는다(지우면 아무것도 못 본다)
    expect(v.color).toBe('profit')
    expect(v.title).toContain('공휴일 휴장은 반영하지 못합니다')
  })

  it('빈 문구가 툴팁에 구분자만 남기지 않는다', () => {
    const v = marketBadgeView({ is_open: true, label: '정규장', schedule: '', caveat: '' }, 평일오전)
    expect(v.title).toBe('정규장')
  })
})

describe('marketBadgeView — 자산군 (미국주식 인스턴스)', () => {
  it('미국장이 열려 있으면 어느 장인지 밝힌다 — 지수 옆의 이름 없는 「장중」은 KRX 로 읽힌다', () => {
    const v = marketBadgeView(
      { is_open: true, label: '정규장', schedule: '평일 09:30~16:00 (미 동부)' },
      마감,                       // 우리는 밤이라 PC 판정은 '장 마감'
      'us_stock',
    )
    expect(v.label).toBe('미국장 장중')
    expect(v.color).toBe('profit')
    expect(v.title).toContain('미 동부')
  })

  it('우리 낮에 미국장을 「장중」이라 적지 않는다 — 이 조각이 생긴 이유', () => {
    const v = marketBadgeView(
      { is_open: false, label: '장 마감 (다음 개장 한국시간 08/29 22:30)' },
      평일오전,                   // PC 시각(KST)으로는 '장중' 이다
      'us_stock',
    )
    expect(v.label).toBe('미국장 장 마감')
    expect(v.color).toBe('muted')
    expect(v.title).toContain('다음 개장')
  })

  it('KST 16~18시를 미국장 「시간외」로 옮기지 않는다 — 없는 장을 열어 주는 셈이다', () => {
    const v = marketBadgeView(
      { is_open: false, label: '장 마감 (다음 개장 한국시간 08/29 22:30)' },
      시간외,
      'us_stock',
    )
    expect(v.label).toBe('미국장 장 마감')
    expect(v.color).not.toBe('loss')
  })

  it('미국 휴장일(추수감사절 등)은 서버 판정 그대로 휴장이라 적는다', () => {
    const v = marketBadgeView(
      { is_open: false, label: '휴장 — Thanksgiving Day (다음 개장 한국시간 11/27 23:30)' },
      평일오전,
      'us_stock',
    )
    expect(v.label).toBe('미국장 휴장')
    expect(v.color).toBe('muted')
    expect(v.title).toContain('Thanksgiving Day')
  })

  it('서버 판정을 못 받으면 PC 판정을 옮기지 않고 확인 불가라고 적는다', () => {
    const v = marketBadgeView(null, 평일오전, 'us_stock')
    expect(v.label).toBe('미국장 확인 불가')   // '장중' 이라고 적지 않는다
    expect(v.color).toBe('muted')
    expect(v.title).toContain('KRX 기준')
  })

  it('서버 문구가 비어도 시장 이름만 남지 않는다', () => {
    const v = marketBadgeView({ is_open: false, label: '' }, 마감, 'us_stock')
    expect(v.label).toBe('미국장 장 마감')
  })

  it('국내주식은 종전과 한 글자도 다르지 않다 — 이름표를 붙이지 않는다', () => {
    const server = { is_open: true, label: '정규장', schedule: '평일 09:00~15:30 (KST)' }
    expect(marketBadgeView(server, 평일오전, 'kr_stock')).toEqual(marketBadgeView(server, 평일오전))
    expect(marketBadgeView(null, 시간외, 'kr_stock')).toEqual(marketBadgeView(null, 시간외))
  })
})

// ── 국내 선물·옵션 — 주식과 15분 다른 시간표 ────────────────────────────────
describe('marketBadgeView — 국내 선물·옵션(KRX 파생)', () => {
  it('15:30~15:45 · 주식은 닫혔지만 파생은 열려 있다 — 서버 판정을 그대로 옮긴다', () => {
    const v = marketBadgeView(
      { is_open: true, label: '정규장', schedule: '평일 09:00~15:45 (KST)' },
      마감,   // PC 시각(주식 시간표)으로는 이미 '장 마감' 이다
      'kr_futures',
    )
    expect(v.label).toBe('선물 장중')
    expect(v.color).toBe('profit')
    expect(v.title).toContain('15:45')
  })

  it('PC 폴백(주식 시간표)을 파생에 옮겨 적지 않는다 — 15분을 잘못 말하게 된다', () => {
    const v = marketBadgeView(null, 마감, 'kr_futures')
    expect(v.label).toBe('선물 확인 불가')
    expect(v.color).toBe('muted')
    expect(v.title).toContain('KRX 기준')
  })

  it('파생에는 시간외 단일가가 없다 — KST 16~18시를 「시간외」로 옮기지 않는다', () => {
    const v = marketBadgeView(
      { is_open: false, label: '장 마감 (다음 개장 09/17 09:00)' },
      시간외,
      'kr_options',
    )
    expect(v.label).toBe('옵션 장 마감')
    expect(v.color).not.toBe('loss')
  })

  it('이름표를 붙인다 — 지수 옆의 이름 없는 「장중」은 주식으로 읽힌다', () => {
    expect(marketBadgeView({ is_open: true, label: '정규장' }, 마감, 'kr_options').label)
      .toBe('옵션 장중')
    expect(marketBadgeView({ is_open: false, label: '' }, 마감, 'kr_futures').label)
      .toBe('선물 장 마감')
  })
})

// 상태바가 파생 인스턴스에서 **파생 시장을** 묻는지 — 물어보지 않으면 위 판정이 오지 않는다.
describe('StatusBar.badgeMarketOf — 파생은 파생을 묻는다', () => {
  it('kr_futures·kr_options 를 kr_stock 으로 뭉개지 않는다', () => {
    const src = readFileSync(
      resolve(__dirname, '../components/trading/StatusBar.tsx'), 'utf-8')
    expect(src).toContain("if (ac === 'kr_futures') return 'kr_futures'")
    expect(src).toContain("if (ac === 'kr_options') return 'kr_options'")
  })
})
