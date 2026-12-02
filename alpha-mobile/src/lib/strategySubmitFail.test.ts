import { describe, it, expect } from 'vitest'
import {
  strategySubmitFailNote,
  STRATEGY_SUBMIT_LOGIN_NOTE,
  scheduledSymbolCheckFailNote,
  SCHEDULED_SYMBOL_CHECK_ROUTE,
  SCHEDULED_SYMBOL_CHECK_UNKNOWN_HEAD,
} from './strategySubmitFail'
import { NETWORK_FAIL_TEXT } from './apiErrorText'

describe('strategySubmitFailNote — 등록·미리보기 실패 문구', () => {
  it('PC 가 던지는 경로+상태+JSON 에서 서버의 한국어 사유만 남긴다', () => {
    // 실제로 화면에 뜨던 문자열이다(`api/backend.ts:248` + 백엔드 400).
    const err = new Error(
      '/api/strategies/scheduled → 400: {"detail":"진입 사이즈는 0보다 커야 합니다."}',
    )
    expect(strategySubmitFailNote(err)).toBe('진입 사이즈는 0보다 커야 합니다.')
  })

  it('경로·상태코드·중괄호를 고객 화면에 남기지 않는다', () => {
    const out = strategySubmitFailNote(
      new Error('/api/strategies/scheduled → 400: {"detail":"법적 사전 동의가 필요합니다 (consent_accepted=true)."}'),
    )
    expect(out).not.toContain('/api/')
    expect(out).not.toContain('{')
    expect(out).not.toContain('400')
  })

  it('폰 클라이언트의 `API Error: 400 — 사유` 는 접두사만 뗀다', () => {
    expect(strategySubmitFailNote(new Error('API Error: 400 — 종가매수와 종가매도는 함께 사용할 수 없습니다. 하나만 선택하세요.')))
      .toBe('종가매수와 종가매도는 함께 사용할 수 없습니다. 하나만 선택하세요.')
  })

  it('401 은 셋 다 같은 로그인 안내로 묶는다', () => {
    expect(strategySubmitFailNote(new Error('/api/strategies/scheduled → 401: {"detail":"Not authenticated"}')))
      .toBe(STRATEGY_SUBMIT_LOGIN_NOTE)
    expect(strategySubmitFailNote(new Error('인증 만료'))).toBe(STRATEGY_SUBMIT_LOGIN_NOTE)
    expect(strategySubmitFailNote(new Error('API Error: 401'))).toBe(STRATEGY_SUBMIT_LOGIN_NOTE)
  })

  it('404 는 서버가 준 사유를 그대로 싣는다 — 조건식 문장으로 바꾸지 않는다(§178)', () => {
    expect(strategySubmitFailNote(new Error('/api/strategies/scheduled → 404: {"detail":"인스턴스를 찾을 수 없습니다."}')))
      .toBe('인스턴스를 찾을 수 없습니다.')
  })

  // ★2026-09-20 이 시험은 «옛 동작» 을 못 박고 있었다★ 원문을 그대로 두면 고객은
  // `→ 422: {"detail":[{…}]}` 를 읽는다 — 어느 칸인지가 JSON 안에 묻힌다.
  // 이제 칸 이름과 서버가 준 규칙을 말한다(아래 `422 — 어느 칸을…` 묶음).
  it('422 의 detail 배열도 고객이 읽을 한 줄로 바꾼다 — 원문 JSON 은 남기지 않는다', () => {
    const raw = '/api/strategies/scheduled → 422: {"detail":[{"loc":["body","symbol"],"msg":"field required"}]}'
    const out = strategySubmitFailNote(new Error(raw))
    expect(out).toBe('「symbol」 칸의 값이 규칙에 맞지 않습니다.')
    expect(out).not.toContain('{')
  })

  it('메시지 없는 객체로 거절돼도 `[object Object]` 를 띄우지 않는다', () => {
    expect(strategySubmitFailNote({ status: 500 })).toBe('요청이 실패했습니다. 잠시 후 다시 시도해 주세요.')
    expect(strategySubmitFailNote(null)).toBe('요청이 실패했습니다. 잠시 후 다시 시도해 주세요.')
  })

  // ★옛 계약을 뒤집었다(조각 ⓜ-1ᵇ⁗)★ 「받은 말을 그대로」라는 이름으로 **서버가 준
  // 적 없는 말**을 못박고 있었다. `Failed to fetch`·`Network request failed` 는
  // 요청이 서버에 닿지도 못했을 때 런타임이 던지는 영어다 — 그대로 실으면
  // 「등록 실패 / Failed to fetch」가 고객 알림창에 뜬다.
  it('★서버에 닿지도 못한 갈래는 한국어로 바꾼다★ 그 영어는 서버가 준 말이 아니다', () => {
    expect(strategySubmitFailNote(new Error('Failed to fetch'))).toBe(NETWORK_FAIL_TEXT)
    expect(strategySubmitFailNote(new Error('Network request failed'))).toBe(NETWORK_FAIL_TEXT)
    expect(strategySubmitFailNote(new Error('TypeError: Network request failed'))).toBe(
      NETWORK_FAIL_TEXT,
    )
  })

  it('사유 없이 상태코드만 온 실패는 접두사를 빼고 코드만 남긴다', () => {
    const note = strategySubmitFailNote(new Error('API Error: 500'))
    expect(note).toBe('요청이 실패했습니다. 잠시 후 다시 시도해 주세요. (500)')
    expect(note).not.toContain('API Error')
  })

  it('서버가 준 사유는 여전히 그대로 싣는다 — 지어내지 않는다(§178)', () => {
    expect(strategySubmitFailNote(new Error('종가매수와 종가매도는 함께 사용할 수 없습니다.'))).toBe(
      '종가매수와 종가매도는 함께 사용할 수 없습니다.',
    )
  })
})

describe('scheduledSymbolCheckFailNote — 대조 실패를 통과/거절로 옮기지 않는다', () => {
  it('첫 줄은 통과도 거절도 아니라고 말한다 — 등록을 막지 않는다는 것까지', () => {
    const note = scheduledSymbolCheckFailNote(new Error('인증 만료'))
    expect(note.split('\n')[0]).toBe(SCHEDULED_SYMBOL_CHECK_UNKNOWN_HEAD)
    expect(note).toContain('이대로 등록할 수 있지만')
    // ★'통과' 라고 읽힐 글자가 없어야 한다★
    expect(note).not.toContain('✓')
    expect(note).not.toContain('대조 통과')
  })

  it('사유는 strategySubmitFailNote 한 벌 그대로다 — 401 은 로그인 안내로 되돌린다', () => {
    const note = scheduledSymbolCheckFailNote(new Error('인증 만료'))
    expect(note.split('\n')[1]).toBe(STRATEGY_SUBMIT_LOGIN_NOTE)
  })

  it('폰 클라이언트의 `API Error: 400 — …` 접두사는 떼고 사유만 싣는다', () => {
    const note = scheduledSymbolCheckFailNote(new Error('API Error: 400 — 지원하지 않는 자산군입니다.'))
    expect(note.split('\n')[1]).toBe('지원하지 않는 자산군입니다.')
    expect(note).not.toContain('API Error')
  })

  it('절전 기상 타임아웃은 받은 말을 그대로 옮긴다 — 해석하지 않는다', () => {
    const raw = '서버가 응답하지 않습니다 (110초 대기). 절전에서 깨어나는 중일 수 있습니다.'
    expect(scheduledSymbolCheckFailNote(new Error(raw)).split('\n')[1]).toBe(raw)
  })

  it('마지막 줄은 어느 라우트가 막혔는지 못박는다', () => {
    const note = scheduledSymbolCheckFailNote(new Error('Network request failed'))
    expect(note.split('\n')[2]).toBe(SCHEDULED_SYMBOL_CHECK_ROUTE)
    expect(SCHEDULED_SYMBOL_CHECK_ROUTE).toContain('/api/strategies/scheduled/check-symbol')
  })

  it('사유를 한 마디도 못 얻어도 `[object Object]` 를 화면에 싣지 않는다', () => {
    const note = scheduledSymbolCheckFailNote({ status: 500 })
    expect(note).not.toContain('[object Object]')
    expect(note.split('\n')[1]).toBe('요청이 실패했습니다. 잠시 후 다시 시도해 주세요.')
  })

  it('세 줄이고, 각 줄이 비어 있지 않다', () => {
    const lines = scheduledSymbolCheckFailNote(new Error('API Error: 503 — 잠시 후')).split('\n')
    expect(lines).toHaveLength(3)
    lines.forEach((l: string) => expect(l.trim().length).toBeGreaterThan(0))
  })
})

describe('422 — 어느 칸을 어떻게 고쳐야 하는지 말한다', () => {
  // ★실제 본문이다★ `auto_hold_first_pct` 에 150 을 적으면 FastAPI 가 이것을 돌려준다
  // (`scheduled_strategy.py:123` `Field(ge=0.1, le=100)`).
  const over100 = JSON.stringify({
    detail: [{
      type: 'less_than_equal',
      loc: ['body', 'auto_hold_first_pct'],
      msg: 'Input should be less than or equal to 100',
      input: 150,
      ctx: { le: 100 },
    }],
  })

  it('상한을 넘긴 칸은 이름과 서버가 준 상한을 말한다', () => {
    const out = strategySubmitFailNote(new Error(`/api/strategies/scheduled → 422: ${over100}`))
    expect(out).toBe('「첫 목표가」 칸은 100 이하여야 합니다.')
  })

  it('영어·JSON·경로·상태코드를 고객 화면에 남기지 않는다', () => {
    const out = strategySubmitFailNote(new Error(`/api/strategies/scheduled → 422: ${over100}`))
    expect(out).not.toContain('Input should be')
    expect(out).not.toContain('{')
    expect(out).not.toContain('/api/')
    expect(out).not.toContain('422')
  })

  it('칸을 비워 0 이 간 회는 하한을 말한다 — 폰은 `Number("")` 로 0 을 보낸다', () => {
    const body = JSON.stringify({
      detail: [{
        type: 'greater_than_equal',
        loc: ['body', 'hold_line_pct'],
        msg: 'Input should be greater than or equal to 0.1',
        ctx: { ge: 0.1 },
      }],
    })
    expect(strategySubmitFailNote(new Error(`API Error: 422 — ${body}`)))
      .toBe('「보유선」 칸은 0.1 이상이어야 합니다.')
  })

  // ★조각 ᵈʳᵛ-m²ᵇ★ 환경설정에 저장해 둔 「초 간격」 으로 등록하면 여기까지 온다
  // (조건검색식 등록·이미지 제안·AI 추천 세 화면은 전략 폼을 안 거친다).
  // 여태 이 칸 이름이 표에 없어서 `split_buy_interval_sec` 라는 영어가 그대로 떴다.
  it('분할 간격 칸도 한국어로 말한다 — 환경설정 값으로 등록하는 세 화면이 탄다', () => {
    const body = JSON.stringify({
      detail: [{
        type: 'less_than_equal',
        loc: ['body', 'split_buy_interval_sec'],
        msg: 'Input should be less than or equal to 3600',
        input: 7200,
        ctx: { le: 3600 },
      }],
    })
    const out = strategySubmitFailNote(new Error(`/api/strategies/scheduled → 422: ${body}`))
    expect(out).toBe('「분할매수 간격」 칸은 3600 이하여야 합니다.')
    expect(out).not.toContain('split_buy_interval_sec')
  })

  it('분할매도 간격도 같은 한 벌이다', () => {
    const body = JSON.stringify({
      detail: [{ type: 'less_than_equal', loc: ['body', 'split_sell_interval_sec'], ctx: { le: 3600 } }],
    })
    expect(strategySubmitFailNote(new Error(`API Error: 422 — ${body}`)))
      .toBe('「분할매도 간격」 칸은 3600 이하여야 합니다.')
  })

  it('여러 칸이 걸리면 첫 칸만 말하고 나머지는 개수만 센다', () => {
    const body = JSON.stringify({
      detail: [
        { type: 'less_than_equal', loc: ['body', 'auto_hold_first_pct'], ctx: { le: 100 } },
        { type: 'less_than_equal', loc: ['body', 'auto_hold_step_pct'], ctx: { le: 100 } },
      ],
    })
    expect(strategySubmitFailNote(new Error(`/api/strategies/scheduled → 422: ${body}`)))
      .toBe('「첫 목표가」 칸은 100 이하여야 합니다. (그 밖에 1칸이 더 있습니다.)')
  })

  it('★상한을 지어내지 않는다(§178)★ `ctx` 가 없으면 숫자를 말하지 않는다', () => {
    const body = JSON.stringify({ detail: [{ type: 'less_than_equal', loc: ['body', 'take_profit_pct'] }] })
    const out = strategySubmitFailNote(new Error(`/api/strategies/scheduled → 422: ${body}`))
    expect(out).toBe('「목표선」 칸의 값이 너무 큽니다.')
    expect(out).not.toMatch(/\d/)
  })

  it('표에 없는 칸은 서버가 준 이름 그대로 싣는다 — 번역하지 않는다', () => {
    const body = JSON.stringify({ detail: [{ type: 'missing', loc: ['body', 'entry_size_value'] }] })
    expect(strategySubmitFailNote(new Error(`/api/strategies/scheduled → 422: ${body}`)))
      .toContain('「entry_size_value」 칸이 비어 있습니다')
  })

  it('문자열 `detail` 은 종전 그대로 — 400 갈래가 바뀌지 않는다', () => {
    expect(strategySubmitFailNote(new Error('/api/strategies/scheduled → 400: {"detail":"진입 사이즈는 0보다 커야 합니다."}')))
      .toBe('진입 사이즈는 0보다 커야 합니다.')
  })
})

/**
 * ★폰 클라이언트가 «칸에 따로» 실어 보내는 422 (2026-09-25 · BACKLOG ᵈʳᵛ-h⁴ᵐ⁶¹)★
 *
 * 폰 `src/api/client.ts` 는 `detail` 이 **문자열일 때만** 사유를 `message` 에 이어
 * 붙인다(접두사 `API Error: <코드>` 로 분기하는 화면들 때문이다). 그래서 FastAPI
 * 검증 거절(`detail` 이 **배열**)은 여태 통째로 버려졌고, 위 표가 폰에서는 한 번도
 * 안 닿았다 — 고객은 「… 잠시 후 다시 시도해 주세요. (422)」만 읽었다.
 * 이제 배열은 Error 의 `detail` 칸으로 온다.
 */
describe('strategySubmitFailNote — 폰 클라이언트의 422(배열은 `detail` 칸으로 온다)', () => {
  /** `client.ts` 가 실제로 던지는 모양 그대로 — `message` 에는 사유가 **없다**. */
  const thrown = (status: number, detail: unknown): Error => {
    const e = new Error(`API Error: ${status}`)
    ;(e as Error & { detail?: unknown }).detail = detail
    return e
  }

  it('칸을 비워 422 가 나면 **어느 칸인지** 말한다 (종전에는 상태코드만 말했다)', () => {
    expect(strategySubmitFailNote(thrown(422, [{ type: 'missing', loc: ['body', 'auto_hold_first_pct'] }])))
      .toBe('「첫 목표가」 칸이 비어 있습니다 — 값을 입력한 뒤 다시 등록해 주세요.')
  })

  it('상한을 넘기면 서버가 준 경계 그대로 말한다 — 지어내지 않는다(§178)', () => {
    const out = strategySubmitFailNote(
      thrown(422, [{ type: 'less_than_equal', loc: ['body', 'hold_line_pct'], ctx: { le: 90 } }]),
    )
    expect(out).toBe('「보유선」 칸은 90 이하여야 합니다.')
  })

  it('여러 칸이 걸리면 첫 칸만 말하고 나머지는 개수만 센다 — PC 와 같은 한 벌이다', () => {
    expect(
      strategySubmitFailNote(
        thrown(422, [
          { type: 'less_than_equal', loc: ['body', 'auto_hold_first_pct'], ctx: { le: 100 } },
          { type: 'missing', loc: ['body', 'auto_hold_step_pct'] },
        ]),
      ),
    ).toBe('「첫 목표가」 칸은 100 이하여야 합니다. (그 밖에 1칸이 더 있습니다.)')
  })

  it('★종전 갈래는 한 글자도 안 바뀐다★ `detail` 칸이 없으면 예전 문장 그대로다', () => {
    expect(strategySubmitFailNote(new Error('API Error: 422')))
      .toBe('요청이 실패했습니다. 잠시 후 다시 시도해 주세요. (422)')
  })

  it('★사유를 지어내지 않는다(§178)★ 읽을 수 없는 `detail` 이면 종전 문장 그대로다', () => {
    expect(strategySubmitFailNote(thrown(422, [{ loc: 'not-an-array' }])))
      .toBe('요청이 실패했습니다. 잠시 후 다시 시도해 주세요. (422)')
  })

  it('401 은 `detail` 칸이 있어도 로그인 안내가 먼저다', () => {
    expect(strategySubmitFailNote(thrown(401, [{ type: 'missing', loc: ['body', 'hold_line_pct'] }])))
      .toBe(STRATEGY_SUBMIT_LOGIN_NOTE)
  })
})
