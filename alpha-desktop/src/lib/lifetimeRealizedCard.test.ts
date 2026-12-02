import { describe, it, expect } from 'vitest'
import {
  lifetimeCardView, lifetimePaperNote, lifetimeUnconfirmedNote,
  LIFETIME_EMPTY_NOTE, LIFETIME_FX_NOTE, LIFETIME_FX_UNKNOWN_NOTE,
  LIFETIME_FAIL_NOTE,
} from './lifetimeRealizedCard'
import { REALIZED_SCOPE_NOTE } from './realizedProfitSummary'

describe('lifetimeCardView — 없는 값을 0 으로 말하지 않는다', () => {
  it('안 물어본 회는 카드 자체를 안 그린다 — 사유가 없으면 종전 그대로다', () => {
    expect(lifetimeCardView(null).state).toBe('absent')
    expect(lifetimeCardView(undefined).state).toBe('absent')
  })

  it('숫자가 아닌 realized 가 오면 그리지 않는다 — 0 으로 떨어뜨리지 않는다', () => {
    expect(lifetimeCardView({ realized: NaN, exit_count: 3 }).state).toBe('absent')
    // @ts-expect-error 서버가 규약을 어겼을 때를 못 박는다.
    expect(lifetimeCardView({ realized: null, exit_count: 3 }).state).toBe('absent')
  })

  it('청산이 한 건도 없으면 숫자 대신 사유다', () => {
    const v = lifetimeCardView({ realized: 0, exit_count: 0 })
    expect(v.state).toBe('empty')
    expect(v.note).toBe(LIFETIME_EMPTY_NOTE)
  })
})

describe('lifetimeCardView — 범위를 반드시 함께 밝힌다', () => {
  it('값이 있으면 집계 범위 문구가 늘 붙는다', () => {
    const v = lifetimeCardView({
      realized: 3_050_000, exit_count: 2,
      first_exit_date: '2025-06-01', last_exit_date: '2026-08-28',
    })
    expect(v.state).toBe('ready')
    expect(v.amount).toBe(3_050_000)
    expect(v.note).toContain('2025-06-01 ~ 2026-08-28 청산분')
    expect(v.note).toContain(REALIZED_SCOPE_NOTE)
  })

  it('청산이 하루뿐이면 같은 날을 두 번 적지 않는다', () => {
    const v = lifetimeCardView({
      realized: 50_000, exit_count: 1,
      first_exit_date: '2026-08-28', last_exit_date: '2026-08-28',
    })
    expect(v.note).toContain('2026-08-28 청산분')
    expect(v.note).not.toContain('~')
  })

  it('손실도 그대로 낸다 — 합계가 이익만 모은 값이 되면 거짓이다', () => {
    const v = lifetimeCardView({
      realized: -200_000, exit_count: 2,
      first_exit_date: '2026-08-01', last_exit_date: '2026-08-28',
    })
    expect(v.state).toBe('ready')
    expect(v.amount).toBe(-200_000)
  })
})

describe('lifetimeCardView — 구간 밖의 돈을 숨기지 않는다', () => {
  it('청산 시각이 없는 건수를 밝힌다(합계에는 들어 있다)', () => {
    const v = lifetimeCardView({
      realized: 100_000, exit_count: 2, undated_count: 1,
      first_exit_date: '2026-08-28', last_exit_date: '2026-08-28',
    })
    expect(v.note).toContain('청산 시각이 없는 1건 포함')
  })

  it('전부 시각이 없으면 구간을 말하지 않고 건수만 밝힌다', () => {
    const v = lifetimeCardView({
      realized: 60_000, exit_count: 1, undated_count: 1,
      first_exit_date: null, last_exit_date: null,
    })
    expect(v.state).toBe('ready')
    expect(v.note).toContain('청산 시각이 없는 1건 포함')
    expect(v.note).toContain(REALIZED_SCOPE_NOTE)
    expect(v.note).not.toContain('~')
  })

  it('시각이 없는 건이 없으면 그 문구를 붙이지 않는다', () => {
    const v = lifetimeCardView({
      realized: 40_000, exit_count: 1, undated_count: 0,
      first_exit_date: '2026-08-28', last_exit_date: '2026-08-28',
    })
    expect(v.note).not.toContain('청산 시각이 없는')
  })

  it('날짜 꼴이 규약과 다르면 구간을 지어내지 않는다', () => {
    const v = lifetimeCardView({
      realized: 40_000, exit_count: 1,
      first_exit_date: '2026/08/28', last_exit_date: '어제',
    })
    expect(v.state).toBe('ready')
    expect(v.note).toBe(REALIZED_SCOPE_NOTE)
  })
})

// ── 이 원화가 «환산된 값» 이라는 것 (2026-09-03) ─────────────────────────────
// 창(30일) 고지는 창 밖의 과거를 못 덮는다. 이 카드는 창이 없으므로 자기 응답의
// 환율로 스스로 밝혀야 한다. 없는 환산을 밝히는 것도 거짓이다(§178).
describe('lifetimeCardView — 환산 사실과 적용 환율', () => {
  it('환산이 있었으면 그 사실과 적용 환율을 밝힌다', () => {
    const v = lifetimeCardView({
      realized: 1_200_000, exit_count: 4,
      first_exit_date: '2025-01-02', last_exit_date: '2026-08-30',
      fx_usd_krw: 1392.5,
    })
    expect(v.note).toContain(LIFETIME_FX_NOTE)
    expect(v.note).toContain('1 USD=1,392.5원')
  })

  it('국내주식만 굴린 고객에게는 한 글자도 안 낸다', () => {
    const base = {
      realized: 500_000, exit_count: 2,
      first_exit_date: '2026-08-01', last_exit_date: '2026-08-30',
    }
    for (const fx of [undefined, null]) {
      const v = lifetimeCardView({ ...base, fx_usd_krw: fx })
      expect(v.note).not.toContain('환산')
      expect(v.note).not.toContain('USD')
    }
  })

  it('환율 0 은 환산이 아니라 값이 빈 것이다 — 곱셈을 안내하지 않는다', () => {
    const v = lifetimeCardView({
      realized: 500_000, exit_count: 2,
      first_exit_date: '2026-08-01', last_exit_date: '2026-08-30',
      fx_usd_krw: 0,
    })
    expect(v.note).not.toContain('환산')
  })

  it('전 기간은 한 환율로 환산하므로 「N일치」 를 말하지 않는다', () => {
    const v = lifetimeCardView({
      realized: 1_200_000, exit_count: 4, undated_count: 1,
      first_exit_date: '2025-01-02', last_exit_date: '2026-08-30',
      fx_usd_krw: 1392.5,
    })
    expect(v.note).not.toMatch(/\d+일치/)
  })

  it('청산이 한 건도 없으면 환율이 와도 사유 한 줄뿐이다', () => {
    const v = lifetimeCardView({ realized: 0, exit_count: 0, fx_usd_krw: 1392.5 })
    expect(v.note).toBe(LIFETIME_EMPTY_NOTE)
  })

  it('범위 문구를 밀어내지 않는다 — 구간·건수·범위가 그대로 남는다', () => {
    const v = lifetimeCardView({
      realized: 1_200_000, exit_count: 4, undated_count: 2,
      first_exit_date: '2025-01-02', last_exit_date: '2026-08-30',
      fx_usd_krw: 1392.5,
    })
    expect(v.note).toContain('2025-01-02 ~ 2026-08-30 청산분')
    expect(v.note).toContain('청산 시각이 없는 2건 포함')
    expect(v.note).toContain(REALIZED_SCOPE_NOTE)
  })
})

// ── 그 환율이 «시세» 였는가 (2026-09-04 조각 ㋿¹⁰³) ───────────────────────────
//
// 백엔드 `get_usd_krw()` 는 원/달러를 아무 데서도 못 구하면 하드코딩 상수
// (`FALLBACK_RATES.USD_KRW = 1350.0`)를 실측치와 **같은 모양**으로 돌려준다. 그래서
// 이 카드는 시세가 없던 시간에도 「1 USD=1,350원 으로 환산했습니다」라고 말했다 —
// 고객은 바로 그 문구로 증권사 명세와 검산한다(§178).
describe('lifetimeCardView — 적용 환율이 시세가 아닐 때', () => {
  const base = {
    realized: 1_200_000, exit_count: 4, undated_count: 2,
    first_exit_date: '2025-01-02', last_exit_date: '2026-08-30',
    fx_usd_krw: 1350,
  }

  it("source 가 'fallback' 이면 환율 숫자를 찍지 않고 사유를 낸다", () => {
    const v = lifetimeCardView({ ...base, fx_source: 'fallback' })
    expect(v.note).not.toContain('1 USD=')
    expect(v.note).toContain(LIFETIME_FX_UNKNOWN_NOTE)
  })

  it('환산 사실과 금액 자체는 그대로 남는다 — 청산은 실제로 있었다', () => {
    const v = lifetimeCardView({ ...base, fx_source: 'fallback' })
    expect(v.state).toBe('ready')
    expect(v.amount).toBe(1_200_000)
    expect(v.note).toContain(LIFETIME_FX_NOTE)
  })

  it('범위 문구를 밀어내지 않는다 — 구간·건수·범위가 그대로 남는다', () => {
    const v = lifetimeCardView({ ...base, fx_source: 'fallback' })
    expect(v.note).toContain('2025-01-02 ~ 2026-08-30 청산분')
    expect(v.note).toContain('청산 시각이 없는 2건 포함')
    expect(v.note).toContain(REALIZED_SCOPE_NOTE)
  })

  it('시세에서 온 값이면 종전 그대로 환율을 밝힌다', () => {
    for (const src of ['live', 'cache', 'env']) {
      const v = lifetimeCardView({ ...base, fx_usd_krw: 1392.5, fx_source: src })
      expect(v.note).toContain('1 USD=1,392.5원')
      expect(v.note).not.toContain(LIFETIME_FX_UNKNOWN_NOTE)
    }
  })

  it('★구버전 백엔드★ source 가 없으면 종전 그대로 값을 보여 준다 — 없는 근거로 지우지 않는다', () => {
    for (const src of [undefined, null]) {
      const v = lifetimeCardView({ ...base, fx_usd_krw: 1392.5, fx_source: src })
      expect(v.note).toContain('1 USD=1,392.5원')
      expect(v.note).not.toContain(LIFETIME_FX_UNKNOWN_NOTE)
    }
  })

  it('환산이 없으면 폴백이어도 한 글자도 안 낸다', () => {
    const v = lifetimeCardView({
      realized: 500_000, exit_count: 2,
      first_exit_date: '2026-08-01', last_exit_date: '2026-08-30',
      fx_usd_krw: null, fx_source: 'fallback',
    })
    expect(v.note).not.toContain('환산')
    expect(v.note).not.toContain('환율')
  })
})

describe('모의투자 몫 고지 (2026-09-17 · BACKLOG ᶜᵖⁿ-b⁵ᵃ)', () => {
  it('연습분이 있으면 건수와 금액을 함께 밝힌다 — 합계는 그대로다', () => {
    const v = lifetimeCardView({
      realized: 1_250_000,
      exit_count: 5,
      paper_realized: 1_000_000,
      paper_exit_count: 2,
    })
    // ★합계에서 빼지 않는다★ 모의투자도 고객이 한 일이다.
    expect(v.amount).toBe(1_250_000)
    expect(v.note).toContain('이 중 모의투자 청산 2건 · +1,000,000원 포함')
  })

  it('연습분이 손실이면 부호를 그대로 적는다', () => {
    const v = lifetimeCardView({
      realized: 0, exit_count: 3, paper_realized: -12_000, paper_exit_count: 1,
    })
    expect(v.note).toContain('이 중 모의투자 청산 1건 · -12,000원 포함')
  })

  it('연습분이 0건이면 한 글자도 안 낸다 — 실계좌만 굴린 고객의 카드는 종전과 같다', () => {
    const v = lifetimeCardView({
      realized: 500, exit_count: 3, paper_realized: 0, paper_exit_count: 0,
    })
    expect(v.note).toBe(REALIZED_SCOPE_NOTE)
    expect(v.note).not.toContain('모의투자')
  })

  it('★못 갈랐으면(null) 0건이라고 말하지 않는다 — 아무 말도 안 한다(§178)', () => {
    const v = lifetimeCardView({
      realized: 500, exit_count: 3, paper_realized: null, paper_exit_count: null,
    })
    expect(v.note).not.toContain('모의투자')
    // 구버전 백엔드(필드 자체가 없음)도 같다.
    expect(lifetimeCardView({ realized: 500, exit_count: 3 }).note).not.toContain('모의투자')
  })

  it('금액을 못 받았으면 건수만 적는다 — 0원이라 하지 않는다', () => {
    expect(lifetimePaperNote({ realized: 1, exit_count: 2, paper_exit_count: 1 }))
      .toBe('이 중 모의투자 청산 1건 포함')
  })

  it('범위 고지 바로 뒤에 온다 — 같은 성격의 말이다', () => {
    const v = lifetimeCardView({
      realized: 10, exit_count: 2, paper_realized: 10, paper_exit_count: 1,
    })
    expect(v.note.indexOf(REALIZED_SCOPE_NOTE)).toBeLessThan(v.note.indexOf('모의투자'))
  })
})

describe('lifetimeCardView — 「못 물어봤다」를 「없다」로 말하지 않는다(조각 ᵈʳᵛ-h⁴ᵐ¹ˡᶠ)', () => {
  const err = (msg: string) => new Error(msg)

  it('★조회가 터진 회는 `failed` 다 — `absent` 로 접지 않는다★', () => {
    const v = lifetimeCardView(null, err('/api/account/profit/lifetime → 500: Internal Server Error'))
    expect(v.state).toBe('failed')
    expect(v.retry).toBe(true)
  })

  it('★「청산이 없다는 뜻이 아니다」를 못 박는다(§178)★', () => {
    const v = lifetimeCardView(null, err('/api/account/profit/lifetime → 500: Internal Server Error'))
    expect(v.note).toContain(LIFETIME_FAIL_NOTE)
    expect(v.note).not.toContain(LIFETIME_EMPTY_NOTE)
    // 금액을 지어내지 않는다 — 카드는 `-` 를 그린다.
    expect(v.amount).toBe(0)
  })

  it('서버가 준 한국어 사유는 그대로 싣는다', () => {
    const v = lifetimeCardView(null, err('/api/account/profit/lifetime → 503: {"detail":"데이터베이스에 연결하지 못했습니다."}'))
    expect(v.note).toContain('데이터베이스에 연결하지 못했습니다.')
  })

  it('★영어 표준 문구는 안 싣는다 — `apiErrorText` 한 벌을 쓴다(판정 두 벌 아님)★', () => {
    const v = lifetimeCardView(null, err('/api/account/profit/lifetime → 500: Internal Server Error'))
    expect(v.note).not.toContain('Internal Server Error')
    expect(v.note).toContain('(500)')
  })

  it('★404 는 실패로 안 적는다 — 구버전 백엔드라 다시 눌러도 같다★', () => {
    const v = lifetimeCardView(null, err('/api/account/profit/lifetime → 404: Not Found'))
    expect(v.state).toBe('absent')
    expect(v.retry).toBe(false)
    expect(v.note).toBe('')
  })

  it('서버에 닿지도 못한 회도 실패다 — 상태코드가 없다고 404 로 읽지 않는다', () => {
    const v = lifetimeCardView(null, err('Failed to fetch'))
    expect(v.state).toBe('failed')
    expect(v.retry).toBe(true)
  })

  it('★값을 받은 회는 사유를 봐도 한 글자도 안 바뀐다★', () => {
    const ok = lifetimeCardView({ realized: 500, exit_count: 3 })
    const same = lifetimeCardView({ realized: 500, exit_count: 3 }, err('→ 500: x'))
    expect(same).toEqual(ok)
    expect(same.state).toBe('ready')
    // 청산 0건도 같다 — 그 회는 정말 「없다」를 쟀다.
    expect(lifetimeCardView({ realized: 0, exit_count: 0 }, err('→ 500: x')).state).toBe('empty')
  })

  it('★화면이 그 갈래를 실제로 잇는다 — 「아직 실현손익이 없습니다」를 단언하지 않는다★', async () => {
    const src = await import('node:fs').then((fs) =>
      fs.readFileSync('src/components/trading/ProfitTrendChart.tsx', 'utf-8'))
    expect(src).toContain('lifetimeCardView(lifetime, lifetimeErr)')
    expect(src).toContain("life.state === 'failed'")
    // 실패 갈래가 종전 단언보다 **먼저** 걸린다.
    expect(src.indexOf("life.state === 'failed'")).toBeLessThan(src.indexOf('아직 실현손익이 없습니다.'))
  })
})

// ── 증권사가 체결을 아직 확인해 주지 않은 청산 (2026-10-08) ───────────────────
//
// 실전 엔진은 매도 주문이 **접수(ack)만 된** 회에도 행을 청산으로 닫고
// `realized_pnl` 을 ⟪그 시점 현재가⟫ 로 계산해 넣는다 — 뒤에 재폴링·대사가
// 진짜 체결가로 되쓰면 그 수가 말없이 바뀐다. 폰 「통합 포트폴리오」·텔레그램
// `/잔고`·`/수익`·AI 코파일럿 넷은 2026-10-08 부터 그것을 적는데, PC 「누적
// 실현손익」 카드만 0글자였다.

describe('lifetimeUnconfirmedNote — 서버 문장을 글자 그대로 쓴다', () => {
  it('서버가 보낸 문장에 글머리만 붙인다 — 화면이 글자를 짓지 않는다', () => {
    expect(lifetimeUnconfirmedNote({
      realized: 500_000, exit_count: 3,
      unconfirmed_exits: 2,
      realized_confirmed: false,
      realized_notice: '청산 체결 확인 중인 2건이 포함된 수 — 확정되면 이 실현손익이 바뀔 수 있습니다.',
    })).toBe('⚠ 청산 체결 확인 중인 2건이 포함된 수 — 확정되면 이 실현손익이 바뀔 수 있습니다.')
  })

  it('0건이면 한 글자도 안 낸다 — 멀쩡한 고객의 카드는 종전 그대로다', () => {
    expect(lifetimeUnconfirmedNote({
      realized: 500_000, exit_count: 3,
      unconfirmed_exits: 0, realized_confirmed: true, realized_notice: '',
    })).toBe('')
  })

  it('구버전 백엔드(칸 0개)도 한 글자도 안 낸다 — 「확정됐습니다」로 바꿔 적지 않는다', () => {
    expect(lifetimeUnconfirmedNote({ realized: 500_000, exit_count: 3 })).toBe('')
    expect(lifetimeUnconfirmedNote(null)).toBe('')
    expect(lifetimeUnconfirmedNote(undefined)).toBe('')
  })

  it('꼴을 모르는 값으로 「확인 중이다」 를 단정하지 않는다', () => {
    // @ts-expect-error 서버가 규약을 어겼을 때를 못 박는다.
    expect(lifetimeUnconfirmedNote({ realized: 1, exit_count: 1, realized_notice: 7 })).toBe('')
    expect(lifetimeUnconfirmedNote({ realized: 1, exit_count: 1, realized_notice: '   ' })).toBe('')
  })

  it('★건수만 오고 문장이 없으면 화면이 짓지 않는다★ 봇과 갈리는 자리다', () => {
    expect(lifetimeUnconfirmedNote({
      realized: 1, exit_count: 1, unconfirmed_exits: 5, realized_confirmed: false,
    })).toBe('')
  })
})

describe('lifetimeCardView — 확정 전 청산을 카드가 함께 적는다', () => {
  const NOTE = '청산 체결 확인 중인 1건이 포함된 수 — 확정되면 이 실현손익이 바뀔 수 있습니다.'

  it('합계 줄 아래에 서고 범위 문구도 그대로 남는다', () => {
    const v = lifetimeCardView({
      realized: 500_000, exit_count: 2,
      first_exit_date: '2026-10-01', last_exit_date: '2026-10-08',
      unconfirmed_exits: 1, realized_confirmed: false, realized_notice: NOTE,
    })
    expect(v.state).toBe('ready')
    expect(v.note).toContain(`⚠ ${NOTE}`)
    expect(v.note).toContain(REALIZED_SCOPE_NOTE)
    expect(v.note).toContain('2026-10-01 ~ 2026-10-08 청산분')
  })

  it('★합계는 한 원도 바뀌지 않는다★ 확정 전 손익을 빼 버리는 것도 거짓이다', () => {
    const v = lifetimeCardView({
      realized: 500_000, exit_count: 2,
      unconfirmed_exits: 1, realized_confirmed: false, realized_notice: NOTE,
    })
    expect(v.amount).toBe(500_000)
  })

  it('연습분 줄과 같이 서면 둘 다 보인다 — 하나가 다른 하나를 밀어내지 않는다', () => {
    const v = lifetimeCardView({
      realized: 500_000, exit_count: 3,
      paper_realized: 100_000, paper_exit_count: 1,
      unconfirmed_exits: 1, realized_confirmed: false, realized_notice: NOTE,
    })
    expect(v.note).toContain('이 중 모의투자 청산 1건')
    expect(v.note).toContain(`⚠ ${NOTE}`)
  })

  it('청산이 0건인 회는 빈 상태 그대로다 — 빈 카드에 경고를 세우지 않는다', () => {
    const v = lifetimeCardView({
      realized: 0, exit_count: 0,
      unconfirmed_exits: 0, realized_confirmed: true, realized_notice: '',
    })
    expect(v.state).toBe('empty')
    expect(v.note).toBe(LIFETIME_EMPTY_NOTE)
  })

  it('확정뿐인 고객의 카드는 ★한 글자도★ 달라지지 않는다', () => {
    const before = lifetimeCardView({
      realized: 500_000, exit_count: 2,
      first_exit_date: '2026-10-01', last_exit_date: '2026-10-08',
    })
    const after = lifetimeCardView({
      realized: 500_000, exit_count: 2,
      first_exit_date: '2026-10-01', last_exit_date: '2026-10-08',
      unconfirmed_exits: 0, realized_confirmed: true, realized_notice: '',
    })
    expect(after.note).toBe(before.note)
  })
})
