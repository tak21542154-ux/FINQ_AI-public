import { describe, it, expect } from 'vitest'
import {
  scheduledVenueText,
  scheduledVenueLine,
  scheduledVenueChoiceLabel,
  SCHEDULED_VENUE_CHOICES,
  SCHEDULED_VENUE_DEFAULT,
  scheduledVenueEditChoices,
  scheduledVenueEditLabel,
  scheduledVenueFormChoices,
  SCHEDULED_VENUE_HOURS_SCOPE_NOTE,
} from './scheduledVenue'

describe('scheduledVenueText — 국내주식 예약 전략의 거래소·접수 시간대', () => {
  it('krx 는 09:00~15:30 이다 (app/core/venues.py 와 같은 값)', () => {
    expect(scheduledVenueText('stock', 'krx')).toEqual({
      label: '한국거래소(KRX)', hours: '09:00~15:30',
    })
  })

  it('nxt·auto 는 08:00~20:00 이다 — 15:30 뒤에도 주문이 나가는 바로 그 창이다', () => {
    expect(scheduledVenueText('stock', 'nxt')?.hours).toBe('08:00~20:00')
    expect(scheduledVenueText('stock', 'auto')?.hours).toBe('08:00~20:00')
  })

  it('null·빈 값은 auto 로 읽는다 — 엔진의 `venue or "auto"` 와 같은 규칙', () => {
    expect(scheduledVenueText('stock', null)?.label).toBe('자동 라우팅(SOR)')
    expect(scheduledVenueText('stock', '')?.label).toBe('자동 라우팅(SOR)')
    expect(scheduledVenueText('stock', '  ')?.label).toBe('자동 라우팅(SOR)')
  })

  it('필드가 없는 응답(구버전 서버)에는 아무 말도 하지 않는다 (§178)', () => {
    expect(scheduledVenueText('stock', undefined)).toBeNull()
  })

  it('표에 없는 값은 이름을 지어내지 않고 그대로 적고 시간표를 비운다 (§178)', () => {
    expect(scheduledVenueText('stock', 'kospi_night')).toEqual({
      label: 'kospi_night', hours: null,
    })
  })

  it('국내주식이 아닌 자산군에는 KRX·NXT 시간표를 옮겨 적지 않는다', () => {
    for (const ac of ['crypto', 'spot', 'futures', 'us_stock', 'kr_futures', 'kr_options', undefined]) {
      expect(scheduledVenueText(ac, 'auto')).toBeNull()
    }
  })
})

describe('scheduledVenueLine', () => {
  it('시간표를 알면 함께 적는다', () => {
    expect(scheduledVenueLine({ label: '자동 라우팅(SOR)', hours: '08:00~20:00' }))
      .toBe('자동 라우팅(SOR) · 평일 08:00~20:00 접수 · 증시 휴장일 제외')
  })
  it('모르면 이름만 적는다', () => {
    expect(scheduledVenueLine({ label: 'kospi_night', hours: null })).toBe('kospi_night')
  })

  /* ★★이 줄이 휴장일에 거짓이 되던 자리다★★ 2026 국내주식 휴장일은 열일곱 날이고
     대부분 평일이다(한글날 10/9(금)·설날·추석·연말 폐장일). 그 날 엔진은
     `_kr_stock_closed` 로 주문을 한 건도 내지 않는데 이 줄만 「평일 08:00~20:00
     접수」라 적어, 등록 직후(🔍 점검 줄이 아직 0픽셀인) 전략의 고객은 오늘 주문이
     나갈 것으로 기다렸다. ★빈 상수로는 늘 참이 되는 짝이라 글자를 못박는다★ */
  it('★시간표가 있는 회에는 「증시 휴장일 제외」 가 글자까지 붙는다★', () => {
    expect(SCHEDULED_VENUE_HOURS_SCOPE_NOTE).toBe('증시 휴장일 제외')
    for (const venue of ['krx', 'nxt', 'auto', null, '']) {
      const v = scheduledVenueText('stock', venue)!
      expect(v.hours, `${venue} 는 시간표가 있어야 한다`).not.toBeNull()
      expect(scheduledVenueLine(v).endsWith(` · ${SCHEDULED_VENUE_HOURS_SCOPE_NOTE}`), String(venue))
        .toBe(true)
    }
  })

  it('★날짜를 단정하지 않는다 — 달력 진실원본은 백엔드 하나다(§178)★', () => {
    // 「10월 9일은 휴장입니다」 꼴로 적으면 해가 바뀔 때 이 사본만 낡는다.
    expect(/\d/.test(SCHEDULED_VENUE_HOURS_SCOPE_NOTE)).toBe(false)
    // 「공휴일」 로 좁히면 공휴일이 아닌 휴장일(12/31 연말 폐장일)을 빠뜨린 말이 된다.
    expect(SCHEDULED_VENUE_HOURS_SCOPE_NOTE).not.toContain('공휴일')
  })

  it('★시간표를 모르는 회에는 꼬리말도 안 붙는다★ 무엇이 제외되는지 모를 말이 된다', () => {
    const line = scheduledVenueLine({ label: 'kospi_night', hours: null })
    expect(line).not.toContain(SCHEDULED_VENUE_HOURS_SCOPE_NOTE)
    expect(line).toBe('kospi_night')
  })
})

/* ★이 한 벌은 이제 **AI 제안 경로 전용**이다 (2026-09-25 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹)★
   예약 전략 등록 폼 넷은 `scheduledVenueFormChoices()`(세 칸)를 쓴다. 여기만 좁은
   것은 취향이 아니라 **백엔드 제약**이다 — `ai_propose` 라우트는
   `PROPOSAL_VENUE_CHOICES = ("auto","krx")` 밖의 값을 400 으로 거절한다
   (`app/services/strategy_proposal_bot.py:95`). 그 표가 넓어지면 여기도 넓힌다. */
describe('SCHEDULED_VENUE_CHOICES — AI 제안 경로가 고르게 하는 값', () => {
  it('기본값은 auto 다 — 여태 폼이 안 보내서 백엔드가 넣던 값과 같다', () => {
    expect(SCHEDULED_VENUE_DEFAULT).toBe('auto')
    expect(SCHEDULED_VENUE_CHOICES[0]).toBe('auto')
  })

  it('nxt 는 고르게 하지 않는다 — ai_propose 라우트가 400 으로 거절한다', () => {
    expect(SCHEDULED_VENUE_CHOICES).not.toContain('nxt')
    expect(SCHEDULED_VENUE_CHOICES).toEqual(['auto', 'krx'])
  })

  it('고를 수 있는 값은 전부 백엔드 pattern(krx|nxt|auto) 안이고 시간표를 안다', () => {
    for (const c of SCHEDULED_VENUE_CHOICES) {
      expect(['krx', 'nxt', 'auto']).toContain(c)
      expect(scheduledVenueText('stock', c)?.hours).toBeTruthy()
    }
  })

  it('셀렉트 글은 «무엇이 달라지는가» 를 시간으로 말한다', () => {
    expect(scheduledVenueChoiceLabel('auto')).toBe('자동 라우팅(SOR) 평일 08:00~20:00 · 기본')
    expect(scheduledVenueChoiceLabel('krx')).toBe('한국거래소(KRX) 평일 09:00~15:30 · 정규장만')
  })

  it('두 글이 서로 다르다 — 같으면 고객이 무엇을 골랐는지 알 수 없다', () => {
    const labels = SCHEDULED_VENUE_CHOICES.map(scheduledVenueChoiceLabel)
    expect(new Set(labels).size).toBe(labels.length)
  })
})

describe('scheduledVenueEditChoices — 등록 뒤에 접수 시간대를 바꿀 수 있는가', () => {
  /* ★이제 «언제나 세 칸» 이다 (2026-09-25 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹)★ 종전에는 지금 값이
     `nxt` 가 아니면 그 칸이 안 섰고, 그 뒤 「회원 계좌일 때만」으로 한 번 넓혔다.
     그런데 회원 목록은 백엔드가 «정보용» 이라 적어 둔 것이라 그것으로 칸을 숨기면
     실제 회원과 조회 실패 고객까지 막는다 — 등록 폼과 **같은 한 벌**에서 받는다. */
  it('auto 전략도 nxt 로 옮길 수 있다 — 취소하고 다시 등록할 필요가 없다', () => {
    expect(scheduledVenueEditChoices('stock', 'auto')).toEqual(['auto', 'krx', 'nxt'])
    expect(scheduledVenueEditChoices('stock', 'krx')).toEqual(['auto', 'krx', 'nxt'])
  })

  it('서버가 빈 값을 줘도 auto 로 읽는다 (엔진과 같은 규칙)', () => {
    expect(scheduledVenueEditChoices('stock', null)).toEqual(['auto', 'krx', 'nxt'])
    expect(scheduledVenueEditChoices('stock', '')).toEqual(['auto', 'krx', 'nxt'])
  })

  it('폰에서 nxt 로 만든 전략은 nxt 를 목록에 남긴다 — 빼면 셀렉트가 다른 값을 가리킨다', () => {
    expect(scheduledVenueEditChoices('stock', 'nxt')).toEqual(['auto', 'krx', 'nxt'])
  })

  it('고를 값이 등록 폼과 한 벌이다 — 갈리면 「만들 땐 되는데 바꾸진 못한다」가 된다', () => {
    expect(scheduledVenueEditChoices('stock', 'auto')).toEqual(scheduledVenueFormChoices())
  })

  it('국내주식이 아니면 못 바꾼다 — 엔진이 이 값을 안 보고 백엔드도 400 이다', () => {
    for (const ac of ['crypto', 'us_stock', 'kr_futures', undefined]) {
      expect(scheduledVenueEditChoices(ac, 'auto')).toBeNull()
    }
  })

  it('구버전 서버(필드 없음)는 못 바꾼다 — 지금 값을 모르면 바꾼다고 말하지 않는다', () => {
    expect(scheduledVenueEditChoices('stock', undefined)).toBeNull()
  })

  it('표에 없는 값이면 바꾸기 칸을 안 준다 — 서버 pattern 도 거절한다', () => {
    expect(scheduledVenueEditChoices('stock', 'kospi')).toBeNull()
    expect(scheduledVenueEditChoices('stock', 'KRX')).toBeNull()
  })

  it('지금 값은 언제나 목록 안에 있다 — 없으면 손도 안 댄 전략이 조용히 바뀐다', () => {
    for (const v of ['auto', 'krx', 'nxt']) {
      expect(scheduledVenueEditChoices('stock', v)).toContain(v)
    }
  })
})

describe('scheduledVenueEditLabel — 무엇이 달라지는지 시간으로 말한다', () => {
  it('이름만 적지 않고 접수 시간대를 함께 적는다', () => {
    expect(scheduledVenueEditLabel('krx')).toBe('한국거래소(KRX) · 평일 09:00~15:30')
    expect(scheduledVenueEditLabel('auto')).toBe('자동 라우팅(SOR) · 평일 08:00~20:00')
    expect(scheduledVenueEditLabel('nxt')).toBe('넥스트레이드(NXT) · 평일 08:00~20:00')
  })

  it('세 글이 서로 다르다 — 같으면 고객이 무엇을 골랐는지 알 수 없다', () => {
    const labels = (['auto', 'krx', 'nxt'] as const).map(scheduledVenueEditLabel)
    expect(new Set(labels).size).toBe(labels.length)
  })
})
